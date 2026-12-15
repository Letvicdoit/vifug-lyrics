/**
 * Updating Vifug from inside Vifug.
 *
 * People found updating hard because the installer met a running copy of
 * Vifug: Windows asked them to close it, they did not know how, or a copy
 * hidden behind another window kept its files locked. Now "Update now"
 * downloads the new installer here, with progress, and when the operator says
 * so Vifug closes itself, the update installs, and Vifug opens again on its
 * own.
 *
 *   Windows - the NSIS installer runs silently with --updated --force-run:
 *             it waits for this copy to close, installs, and starts the app.
 *   macOS   - a small script waits for this copy to close, copies Vifug.app
 *             out of the new disk image over the old one, and opens it.
 *   Linux   - the same, replacing the AppImage file.
 *
 * Only the fixed installer names from Vifug's own GitHub releases are ever
 * downloaded, and only over HTTPS from GitHub.
 */
import { app, BrowserWindow } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const RELEASES_REPO = "abahvictor360-sketch/vifug-lyrics";

const ASSETS: Partial<Record<NodeJS.Platform, string>> = {
  win32: "VifugLyrics-Windows-Setup.exe",
  darwin: "VifugLyrics-Mac-Installer.dmg",
  linux: "VifugLyrics-Linux.AppImage",
};

export type UpdateProgress =
  | { phase: "downloading"; received: number; total: number | null }
  | { phase: "ready"; tag: string }
  | { phase: "installing" }
  | { phase: "error"; message: string };

/** The .app bundle this copy runs from (macOS), from .../Vifug.app/Contents/MacOS/Vifug. */
function macBundle(): string {
  return path.resolve(path.dirname(app.getPath("exe")), "..", "..");
}

function writable(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Whether this copy can update itself, and if not, why (shown to the operator). */
export function selfUpdateSupport(): { ok: true } | { ok: false; reason: string } {
  if (!app.isPackaged) return { ok: false, reason: "This is a development build." };
  if (!ASSETS[process.platform]) return { ok: false, reason: "Not available on this system." };
  if (process.platform === "linux") {
    const image = process.env.APPIMAGE;
    if (!image) return { ok: false, reason: "Only the AppImage can update itself." };
    if (!writable(path.dirname(image)) || !writable(image)) {
      return { ok: false, reason: "The folder Vifug is in cannot be written to." };
    }
  }
  if (process.platform === "darwin") {
    const bundle = macBundle();
    if (!bundle.endsWith(".app")) return { ok: false, reason: "Vifug is not running from its app bundle." };
    // Run straight from the disk image, or from a read-only place: the
    // operator has to drag it to Applications first.
    if (bundle.startsWith("/Volumes/")) return { ok: false, reason: "Vifug is running from the disk image. Drag it to Applications first." };
    if (!writable(path.dirname(bundle)) || !writable(bundle)) {
      return { ok: false, reason: "The Applications folder cannot be written to by this user." };
    }
  }
  return { ok: true };
}

let downloaded: { tag: string; file: string } | null = null;
let busy = false;

function send(p: UpdateProgress) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send("update:progress", p);
  }
}

function allowedHost(u: string): boolean {
  try {
    const h = new URL(u).hostname;
    return h === "github.com" || h.endsWith(".githubusercontent.com");
  } catch {
    return false;
  }
}

/** Download the installer for release `tag`. Resolves once it is saved; progress goes to every window. */
export async function downloadUpdate(tag: string): Promise<void> {
  if (!/^v?\d+\.\d+\.\d+$/.test(tag)) throw new Error("That is not a version number.");
  const support = selfUpdateSupport();
  if (!support.ok) throw new Error(support.reason);
  if (downloaded?.tag === tag && fs.existsSync(downloaded.file)) {
    send({ phase: "ready", tag });
    return;
  }
  if (busy) return;
  busy = true;
  const asset = ASSETS[process.platform]!;
  const url = `https://github.com/${RELEASES_REPO}/releases/download/${encodeURIComponent(tag)}/${asset}`;
  const dir = path.join(os.tmpdir(), `vifug-update-${tag.replace(/^v/, "")}`);
  const file = path.join(dir, asset);
  const part = `${file}.part`;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const res = await fetch(url, { redirect: "follow" });
    if (!allowedHost(res.url)) throw new Error("The download was sent somewhere unexpected, so it was stopped.");
    if (!res.ok || !res.body) {
      throw new Error(res.status === 404 ? "This update has no installer for this computer yet." : `The download failed (${res.status}).`);
    }
    const len = Number(res.headers.get("content-length"));
    const total = Number.isFinite(len) && len > 0 ? len : null;
    const out = fs.createWriteStream(part);
    let received = 0;
    let lastSent = 0;
    send({ phase: "downloading", received: 0, total });
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (!out.write(value)) await new Promise<void>((r) => out.once("drain", () => r()));
      const now = Date.now();
      if (now - lastSent > 250) {
        lastSent = now;
        send({ phase: "downloading", received, total });
      }
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
    if (total !== null && received !== total) throw new Error("The download was cut short. Try again.");
    if (received < 1_000_000) throw new Error("The download was too small to be an installer.");
    fs.renameSync(part, file);
    if (process.platform !== "win32") fs.chmodSync(file, 0o755);
    downloaded = { tag, file };
    send({ phase: "ready", tag });
  } catch (e) {
    try {
      fs.rmSync(part, { force: true });
    } catch {
      /* nothing to tidy */
    }
    const message = (e as Error).message || "The download failed.";
    send({ phase: "error", message });
    throw new Error(message);
  } finally {
    busy = false;
  }
}

/** Single-quote for sh. */
function sq(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

function runDetachedScript(lines: string[]) {
  const dir = path.dirname(downloaded!.file);
  const script = path.join(dir, "install.sh");
  const log = path.join(dir, "install.log");
  fs.writeFileSync(script, ["#!/bin/sh", `exec >>${sq(log)} 2>&1`, "set -x", ...lines, ""].join("\n"), { mode: 0o755 });
  spawn("/bin/sh", [script], { detached: true, stdio: "ignore" }).unref();
}

/**
 * Close Vifug, install the downloaded update and open Vifug again.
 * Quits this process; returns only if it could not start.
 */
export function installUpdateAndRestart(): void {
  if (!downloaded || !fs.existsSync(downloaded.file)) throw new Error("Download the update first.");
  const file = downloaded.file;
  send({ phase: "installing" });
  const pid = process.pid;
  const waitForExit = `while kill -0 ${pid} 2>/dev/null; do sleep 0.5; done`;

  if (process.platform === "win32") {
    // --updated: the installer knows this copy is closing by itself and waits
    // for it. --force-run: it opens Vifug again when it is done. /S: no pages.
    spawn(file, ["/S", "--updated", "--force-run"], { detached: true, stdio: "ignore", windowsHide: false }).unref();
  } else if (process.platform === "darwin") {
    const bundle = macBundle();
    const mnt = path.join(path.dirname(file), "mnt");
    runDetachedScript([
      waitForExit,
      `mkdir -p ${sq(mnt)}`,
      `hdiutil attach -nobrowse -noautoopen -quiet -mountpoint ${sq(mnt)} ${sq(file)} || { open ${sq(bundle)}; exit 1; }`,
      `NEW=$(ls -d ${sq(mnt)}/*.app | head -n 1)`,
      `if [ -n "$NEW" ] && ditto "$NEW" ${sq(bundle + ".new")}; then rm -rf ${sq(bundle)} && mv ${sq(bundle + ".new")} ${sq(bundle)}; fi`,
      `rm -rf ${sq(bundle + ".new")}`,
      `xattr -dr com.apple.quarantine ${sq(bundle)} 2>/dev/null`,
      `hdiutil detach -quiet ${sq(mnt)}`,
      `open ${sq(bundle)}`,
    ]);
  } else {
    const image = process.env.APPIMAGE!;
    const staged = `${image}.new`;
    runDetachedScript([
      waitForExit,
      `cp ${sq(file)} ${sq(staged)} && chmod 755 ${sq(staged)} && mv -f ${sq(staged)} ${sq(image)}`,
      `nohup ${sq(image)} >/dev/null 2>&1 &`,
    ]);
  }
  // Give the installer a moment to start before this copy goes away.
  setTimeout(() => app.quit(), 400);
}
