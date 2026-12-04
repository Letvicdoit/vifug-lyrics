/**
 * Casting the live screen to a smart TV (DLNA / UPnP), no cable.
 *
 * The same way Vcast (the OBS plugin) does it, because that way is proven on
 * real TVs:
 *
 *   1. Scan. An SSDP search goes out on every network interface and the TVs
 *      answer with the address of their description. Each description is read
 *      and a device is kept only if it has an AVTransport service, which is
 *      what a TV that can play a network stream has.
 *   2. Serve. The live output is recorded in the renderer (as for streaming),
 *      handed to ffmpeg here, and re-encoded to H.264 + AAC in an MPEG-TS
 *      stream. A small HTTP server hands that stream to whoever asks.
 *   3. Tell the TV. A SOAP SetAVTransportURI with the stream's address, then
 *      Play. The TV connects and pulls the stream.
 *
 * Every new viewer is started at a PAT packet (ffmpeg repeats the PAT before
 * each keyframe, one a second), so a TV that connects late, or one that fell
 * behind and was skipped ahead, always begins on a picture it can decode.
 *
 * Plain Node, no Electron import, so it can be tested on its own.
 */
import dgram from "node:dgram";
import http from "node:http";
import os from "node:os";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { ENCODERS, HEIGHTS, ffmpegPath, type StreamEncoder } from "./stream";

export type TvDevice = {
  udn: string;
  name: string;
  manufacturer: string;
  model: string;
  ip: string;
  location: string;
  controlUrl: string;
  serviceType: string;
};

export type TvCastOptions = {
  /** The TV's UDN, from tvDiscover. */
  udn: string;
  height: number;
  fps: number;
  videoKbps: number;
  hasAudio: boolean;
  encoder?: StreamEncoder;
};

export type TvCastState = {
  running: boolean;
  /** The TV being cast to, while running. */
  device: { udn: string; name: string } | null;
  /** How many connections are pulling the stream (a TV is normally one). */
  viewers: number;
  /** Set when the cast ended on its own. */
  error: string | null;
};

const SSDP_PORT = 1900;
const SSDP_ADDRESS = "239.255.255.250";
const STREAM_PATH = "/stream.ts";
const STREAM_MIME = "video/mp2t";
/** No seeking (OP=00), live (FLAGS: streaming transfer mode). Same values Vcast sends. */
const DLNA_FEATURES = "DLNA.ORG_OP=00;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000";
/** A viewer with more than this waiting is skipped ahead to the next PAT instead of lagging. */
const MAX_BACKLOG = 6 * 1024 * 1024;
const TS_PACKET = 188;

/* ------------------------------------------------------------------ */
/* Small XML helpers (device descriptions are simple and well-formed)  */
/* ------------------------------------------------------------------ */

function xmlUnescape(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

export function xmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** The text of the first <tag>, ignoring any namespace prefix. */
function xmlText(xml: string, tag: string): string {
  const m = new RegExp(`<(?:[\\w.-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, "i").exec(xml);
  return m ? xmlUnescape(m[1]!.trim()) : "";
}

function xmlBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<(?:[\\w.-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, "gi");
  const out: string[] = [];
  for (let m = re.exec(xml); m; m = re.exec(xml)) out.push(m[1]!);
  return out;
}

/* ------------------------------------------------------------------ */
/* HTTP client with a timeout                                          */
/* ------------------------------------------------------------------ */

function httpCall(
  method: string,
  url: string,
  headers: Record<string, string>,
  body: string | null,
  timeoutMs: number,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      reject(new Error(`bad address ${url}`));
      return;
    }
    if (u.protocol !== "http:") {
      reject(new Error("only http addresses are supported"));
      return;
    }
    const req = http.request(
      { method, hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, headers, timeout: timeoutMs },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

/* ------------------------------------------------------------------ */
/* 1. Scan                                                             */
/* ------------------------------------------------------------------ */

function lanInterfaces(): { address: string; netmask: string; internal: boolean }[] {
  const out: { address: string; netmask: string; internal: boolean }[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) {
      if (i.family === "IPv4") out.push({ address: i.address, netmask: i.netmask, internal: i.internal });
    }
  }
  return out;
}

const known = new Map<string, TvDevice>();

/** Read a device description and turn it into a TV, or null if it cannot play a stream. */
async function describe(location: string): Promise<TvDevice | null> {
  let res: { status: number; body: string };
  try {
    res = await httpCall("GET", location, {}, null, 3000);
  } catch {
    return null;
  }
  if (res.status !== 200) return null;
  const xml = res.body;
  const base = xmlText(xml, "URLBase") || location;
  // Renderers are often embedded devices: walk every <service> in the tree.
  let controlUrl = "";
  let serviceType = "";
  for (const block of xmlBlocks(xml, "service")) {
    const type = xmlText(block, "serviceType");
    if (type.includes(":service:AVTransport:")) {
      serviceType = type;
      try {
        controlUrl = new URL(xmlText(block, "controlURL"), base).toString();
      } catch {
        controlUrl = "";
      }
      break;
    }
  }
  if (!controlUrl) return null;
  let ip = "";
  try {
    ip = new URL(location).hostname;
  } catch {
    /* kept empty */
  }
  const model = xmlText(xml, "modelName");
  return {
    udn: xmlText(xml, "UDN") || location,
    name: xmlText(xml, "friendlyName") || model || ip,
    manufacturer: xmlText(xml, "manufacturer"),
    model,
    ip,
    location,
    controlUrl,
    serviceType,
  };
}

/**
 * Look for TVs. `targets` replaces the multicast address (host:port strings)
 * and exists for tests; normally every interface searches the whole network.
 */
export async function tvDiscover(opts: { timeoutMs?: number; targets?: string[] } = {}): Promise<TvDevice[]> {
  const timeoutMs = opts.timeoutMs ?? 3500;
  const targets = (opts.targets ?? [`${SSDP_ADDRESS}:${SSDP_PORT}`]).map((t) => {
    const [host, port] = t.split(":");
    return { host: host!, port: Number(port ?? SSDP_PORT) };
  });
  const interfaces = lanInterfaces().filter((i) => !i.internal || opts.targets);
  const binds = interfaces.length ? interfaces.map((i) => i.address) : [undefined];

  const locations = new Set<string>();
  const sockets: dgram.Socket[] = [];
  const mx = Math.max(1, Math.min(3, Math.floor(timeoutMs / 1000) - 1));
  const sts = ["urn:schemas-upnp-org:device:MediaRenderer:1", "urn:schemas-upnp-org:service:AVTransport:1"];

  await Promise.all(
    binds.map(
      (addr) =>
        new Promise<void>((resolve) => {
          const s = dgram.createSocket({ type: "udp4", reuseAddr: true });
          s.on("error", () => {
            try {
              s.close();
            } catch {
              /* already closed */
            }
            resolve();
          });
          s.on("message", (msg) => {
            const m = /^location:\s*(\S+)/im.exec(msg.toString("utf8"));
            if (m) locations.add(m[1]!);
          });
          s.bind({ address: addr, port: 0 }, () => {
            try {
              s.setMulticastTTL(4);
              if (addr) s.setMulticastInterface(addr);
            } catch {
              /* a unicast test target does not need it */
            }
            sockets.push(s);
            resolve();
          });
        }),
    ),
  );

  const search = () => {
    for (const st of sts) {
      for (const t of targets) {
        const msg = Buffer.from(
          `M-SEARCH * HTTP/1.1\r\nHOST: ${t.host}:${t.port}\r\nMAN: "ssdp:discover"\r\nMX: ${mx}\r\nST: ${st}\r\nUSER-AGENT: Vifug/1.0 UPnP/1.1 DLNADOC/1.50\r\n\r\n`,
        );
        for (const s of sockets) s.send(msg, t.port, t.host, () => {});
      }
    }
  };
  search();
  // UDP is lossy, Wi-Fi especially: ask once more.
  const again = setTimeout(search, 700);
  await new Promise((r) => setTimeout(r, timeoutMs));
  clearTimeout(again);
  for (const s of sockets) {
    try {
      s.close();
    } catch {
      /* already closed */
    }
  }

  const found = await Promise.all([...locations].map((l) => describe(l)));
  const seen = new Set<string>();
  const devices: TvDevice[] = [];
  for (const d of found) {
    if (!d || seen.has(d.udn)) continue;
    seen.add(d.udn);
    known.set(d.udn, d);
    devices.push(d);
  }
  return devices.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

/* ------------------------------------------------------------------ */
/* 3. Tell the TV                                                      */
/* ------------------------------------------------------------------ */

async function soap(device: TvDevice, action: string, args: string): Promise<{ ok: boolean; error?: string }> {
  const body =
    `<?xml version="1.0" encoding="utf-8"?>\r\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ` +
    `s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${device.serviceType}">${args}</u:${action}></s:Body></s:Envelope>`;
  try {
    const res = await httpCall(
      "POST",
      device.controlUrl,
      {
        "Content-Type": 'text/xml; charset="utf-8"',
        SOAPAction: `"${device.serviceType}#${action}"`,
        "Content-Length": String(Buffer.byteLength(body)),
      },
      body,
      5000,
    );
    if (res.status === 200) return { ok: true };
    const code = xmlText(res.body, "errorCode");
    const desc = xmlText(res.body, "errorDescription");
    return { ok: false, error: `${action} failed (HTTP ${res.status}${code ? `, UPnP error ${code}` : ""}${desc ? `: ${desc}` : ""})` };
  } catch (e) {
    return { ok: false, error: `${action} failed: ${(e as Error).message}` };
  }
}

async function tvPlay(device: TvDevice, url: string, title: string): Promise<{ ok: boolean; error?: string }> {
  const didl =
    `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="vifug-live" parentID="0" restricted="1">` +
    `<dc:title>${xmlEscape(title)}</dc:title><upnp:class>object.item.videoItem</upnp:class>` +
    `<res protocolInfo="http-get:*:${STREAM_MIME}:${DLNA_FEATURES}">${xmlEscape(url)}</res></item></DIDL-Lite>`;
  const setUri = `<InstanceID>0</InstanceID><CurrentURI>${xmlEscape(url)}</CurrentURI><CurrentURIMetaData>${xmlEscape(didl)}</CurrentURIMetaData>`;
  let r = await soap(device, "SetAVTransportURI", setUri);
  if (!r.ok) {
    // Some TVs refuse a new address while something is playing.
    await soap(device, "Stop", "<InstanceID>0</InstanceID>");
    r = await soap(device, "SetAVTransportURI", setUri);
    if (!r.ok) return r;
  }
  // A few TVs start by themselves and refuse Play while they switch; not fatal.
  await soap(device, "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>");
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* 2. Serve                                                            */
/* ------------------------------------------------------------------ */

type Viewer = { res: http.ServerResponse; started: boolean };

function ipToInt(ip: string): number {
  return ip.split(".").reduce((n, p) => (n << 8) + Number(p), 0) >>> 0;
}

/** This computer's address on the TV's network: the interface that shares its subnet. */
function localAddressFor(deviceIp: string): string | null {
  const all = lanInterfaces();
  const target = ipToInt(deviceIp);
  const same = all.find((i) => (ipToInt(i.address) & ipToInt(i.netmask)) >>> 0 === (target & ipToInt(i.netmask)) >>> 0);
  return (same ?? all.find((i) => !i.internal) ?? all[0])?.address ?? null;
}

let child: ChildProcessWithoutNullStreams | null = null;
let server: http.Server | null = null;
let viewers = new Set<Viewer>();
let current: TvDevice | null = null;
let lastLog = "";
let tail: Buffer = Buffer.alloc(0);
let notify: (s: TvCastState) => void = () => {};

export function onTvCastState(cb: (s: TvCastState) => void) {
  notify = cb;
}

function state(error: string | null = null): TvCastState {
  return {
    running: child !== null,
    device: current ? { udn: current.udn, name: current.name } : null,
    viewers: viewers.size,
    error,
  };
}

/** Hand one piece of the stream to every viewer, beginning each at a PAT. */
function deliver(buf: Buffer, startsWithPat: boolean) {
  for (const v of viewers) {
    if (v.res.destroyed || v.res.writableEnded) {
      viewers.delete(v);
      continue;
    }
    if (!v.started) {
      if (!startsWithPat) continue;
      v.started = true;
    }
    if (v.res.writableLength > MAX_BACKLOG) {
      // Too far behind: drop the backlog by waiting for the next PAT rather
      // than slowing everyone or growing without end.
      v.started = false;
      continue;
    }
    v.res.write(buf);
  }
}

/** Cut ffmpeg's output into TS packets and split it where a PAT begins. */
function onStreamData(data: Buffer) {
  tail = tail.length ? Buffer.concat([tail, data]) : data;
  // Find sync.
  let start = 0;
  while (start < tail.length && tail[start] !== 0x47) start++;
  const usable = start + Math.floor((tail.length - start) / TS_PACKET) * TS_PACKET;
  if (usable <= start) {
    tail = tail.subarray(start);
    return;
  }
  let runStart = start;
  let runPat = false;
  for (let off = start; off < usable; off += TS_PACKET) {
    const pid = ((tail[off + 1]! & 0x1f) << 8) | tail[off + 2]!;
    const pusi = (tail[off + 1]! & 0x40) !== 0;
    if (pid === 0 && pusi && off > runStart) {
      deliver(tail.subarray(runStart, off), runPat);
      runStart = off;
      runPat = true;
    } else if (pid === 0 && pusi) {
      runPat = true;
    }
  }
  deliver(tail.subarray(runStart, usable), runPat);
  tail = Buffer.from(tail.subarray(usable));
}

function handleRequest(req: http.IncomingMessage, res: http.ServerResponse) {
  const path = (req.url ?? "/").split("?")[0];
  if (path !== STREAM_PATH && path !== "/live.ts" && path !== "/vifug.ts") {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found\n");
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end();
    return;
  }
  const headers: Record<string, string> = {
    Server: "Vifug",
    "Content-Type": STREAM_MIME,
    "Cache-Control": "no-cache, no-store",
    Pragma: "no-cache",
    "Accept-Ranges": "none",
    "transferMode.dlna.org": "Streaming",
    Connection: "close",
  };
  if (req.headers["getcontentfeatures.dlna.org"]) {
    headers["contentFeatures.dlna.org"] = `http-get:*:${STREAM_MIME}:${DLNA_FEATURES}`;
  }
  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const viewer: Viewer = { res, started: false };
  viewers.add(viewer);
  notify(state());
  const gone = () => {
    if (viewers.delete(viewer)) notify(state());
  };
  res.on("close", gone);
  res.on("error", gone);
}

/* ------------------------------------------------------------------ */
/* Start and stop                                                      */
/* ------------------------------------------------------------------ */

export function buildTvArgs(o: TvCastOptions): string[] {
  const fps = Math.min(60, Math.max(15, Math.round(o.fps)));
  const kbps = Math.min(20000, Math.max(800, Math.round(o.videoKbps)));
  const height = HEIGHTS.includes(o.height) ? o.height : 1080;
  const enc = ENCODERS[o.encoder ?? "x264"] ?? ENCODERS.x264;
  const args = ["-hide_banner", "-loglevel", "warning", "-fflags", "+genpts", "-thread_queue_size", "512", "-i", "pipe:0"];
  if (!o.hasAudio) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
  args.push("-map", "0:v:0", "-map", o.hasAudio ? "0:a:0" : "1:a:0");
  if (!o.hasAudio) args.push("-shortest");
  args.push(
    "-vf", `scale=-2:${height}:flags=lanczos`,
    "-c:v", enc.name, ...enc.args, "-pix_fmt", "yuv420p",
    // A keyframe every second, so a TV that joins late waits at most that long.
    "-r", String(fps), "-g", String(fps), "-keyint_min", String(fps), "-sc_threshold", "0", "-bf", "0",
    "-b:v", `${kbps}k`, "-maxrate", `${kbps}k`, "-bufsize", `${kbps}k`,
  );
  // Levels TVs reliably accept: 4.1 covers 1080p60, 3.1 covers 720p30.
  if (enc.name === "libx264") args.push("-profile:v", "high", "-level", height <= 720 ? "3.1" : "4.1");
  args.push(
    "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
    "-mpegts_flags", "+resend_headers", "-muxdelay", "0", "-muxpreload", "0", "-flush_packets", "1",
    "-f", "mpegts", "pipe:1",
  );
  return args;
}

async function cleanup(sendStop: boolean) {
  const dev = current;
  const proc = child;
  const srv = server;
  child = null;
  server = null;
  current = null;
  if (sendStop && dev) await soap(dev, "Stop", "<InstanceID>0</InstanceID>");
  for (const v of viewers) {
    try {
      v.res.end();
    } catch {
      /* gone */
    }
  }
  viewers = new Set();
  tail = Buffer.alloc(0);
  if (proc) {
    try {
      proc.stdin.end();
    } catch {
      /* already closed */
    }
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill();
    }, 3000);
  }
  srv?.close();
  srv?.closeAllConnections?.();
}

export async function tvCastStart(o: TvCastOptions): Promise<{ ok: boolean; error?: string }> {
  if (child) return { ok: false, error: "Already casting to a TV." };
  const device = known.get(o.udn);
  if (!device) return { ok: false, error: "That TV is not in the list any more. Scan for TVs again." };
  const bin = ffmpegPath();
  if (!bin) return { ok: false, error: "ffmpeg was not found. Reinstall Vifug, or install ffmpeg on this computer." };
  const me = localAddressFor(device.ip);
  if (!me) return { ok: false, error: "This computer has no network address the TV could reach." };

  lastLog = "";
  tail = Buffer.alloc(0);
  viewers = new Set();
  current = device;

  const srv = http.createServer(handleRequest);
  server = srv;
  const port = await new Promise<number>((resolve, reject) => {
    srv.once("error", reject);
    srv.listen(0, "0.0.0.0", () => resolve((srv.address() as { port: number }).port));
  }).catch((e: Error) => {
    void cleanup(false);
    throw e;
  });

  const proc = spawn(bin, buildTvArgs(o), { windowsHide: true });
  child = proc;
  proc.stdout.on("data", onStreamData);
  proc.stderr.on("data", (d: Buffer) => {
    lastLog = (lastLog + d.toString()).slice(-1200);
  });
  proc.stdin.on("error", () => {});
  proc.on("error", (e) => {
    if (child === proc) {
      void cleanup(false);
      notify(state(e.message));
    }
  });
  proc.on("exit", (code) => {
    if (child !== proc) return;
    const lines = lastLog.trim().split("\n").filter(Boolean);
    void cleanup(true);
    notify({ running: false, device: null, viewers: 0, error: code === 0 ? null : lines[lines.length - 1] ?? `The cast stopped (ffmpeg exit ${code}).` });
  });

  const url = `http://${me}:${port}${STREAM_PATH}`;
  const played = await tvPlay(device, url, "Vifug live screen");
  if (!played.ok) {
    await cleanup(false);
    return { ok: false, error: `${device.name} would not take the stream. ${played.error ?? ""}`.trim() };
  }
  notify(state());
  return { ok: true };
}

export function tvCastChunk(data: ArrayBuffer | Uint8Array) {
  if (!child || child.stdin.destroyed) return;
  child.stdin.write(Buffer.from(data as ArrayBuffer));
}

export async function tvCastStop(): Promise<{ ok: boolean }> {
  if (!child) return { ok: true };
  await cleanup(true);
  notify({ running: false, device: null, viewers: 0, error: null });
  return { ok: true };
}

export function tvCastStatus(): TvCastState {
  return state();
}
