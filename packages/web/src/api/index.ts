/**
 * Vifug - free, offline-first live presentation software.
 * Created by Victor Abah.
 */
import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { v4 as uuid } from "uuid";
import fsp from "node:fs/promises";
import nodePath from "node:path";
import { eq, asc, desc } from "drizzle-orm";
import mammoth from "mammoth";
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  s3Client,
  S3_BUCKET,
  s3Configured,
  missingS3Vars,
  s3EndpointHost,
  s3UsesPathStyle,
} from "./lib/s3";
import { db } from "./database";
import * as schema from "./database/schema";
import { parseStructure, guessTitle } from "./lib/structure";
import { parseProPresenter } from "./lib/propresenter";
import { publicDomainSongs } from "./seed-data/public-domain";
import { htmlToLyrics, extractSongMeta, decodeEntities } from "./lib/html-to-lyrics";
import { vetLyrics, parseSongSearch } from "./lib/lyrics-vet";
import { addBundledSongsOnce } from "./lib/bundled-songs";
import { commonWords, identifySong, indexSong, pickOnline, titleQueries, withoutSong, titleHeardTimes, lyricsSearchUrl, type IndexedSong } from "./lib/song-finder";
import { castPut, castGet, castList, ROOM_RE, KEY_RE } from "./lib/cast-store";
import { insertThemeIfMissing, ensureMediaRow, findRedundantThemes } from "./lib/theme-seed";
import { loadPolicy, savePolicy, sanitisePolicy, publicPolicy, verifyLicence, isAdmin } from "./lib/entitlement";
import { getLiveState, setLiveState, subscribeLive } from "./lib/live-store";
import {
  getStage, setStage, subscribeStage,
  sendRemote, subscribeRemote,
} from "./lib/channels";
import { isServerlessRuntime, readSnapshot, writeSnapshot, appendRemoteCommand, readRemoteCommandsAfter, latestRemoteSeq, pruneRemoteCommands, type ChannelId } from "./lib/channel-store";
import {
  createSongWithSections,
  buildDefaultArrangement,
  getFullSong,
} from "./lib/songs";
import {
  createPresentation,
  getFullPresentation,
  replacePresentation,
  deletePresentation,
} from "./lib/presentations";
import { parsePptx } from "./lib/pptx";
import { validator } from "hono/validator";

/**
 * Declares that a route takes a JSON body, so the typed client (hc) accepts
 * `json:` on routes whose path has a :param. It checks nothing: each handler
 * still reads the body with c.req.json() and checks it itself.
 */
const jsonBody = () => validator("json", (v) => v as object);


/**
 * How long a long-poll request holds the connection open. Comfortably inside
 * a serverless invocation's ceiling, and long enough that an idle surface
 * makes a handful of requests a minute rather than one a second.
 */
/** The languages Settings offers for Deepgram (AUTOFOLLOW_LANGS in settings-page.tsx). */
const DEEPGRAM_LANGS = new Set(["multi", "en", "es", "fr", "pt", "de", "it", "nl", "sw", "hi", "id", "ru", "uk", "zh", "ja", "ko"]);

const HOLD_MS = 20_000;
/** How often a held request re-checks the database. */
const POLL_INTERVAL_MS = 400;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Resolve with the snapshot once its rev passes `since`, or with null at the
 * deadline. A caller with no rev (-1) gets the current state immediately, so a
 * surface that has just loaded is in sync without waiting for the next change.
 */
async function holdForSnapshot(
  id: ChannelId,
  since: number,
): Promise<Record<string, unknown> | null> {
  const deadline = Date.now() + HOLD_MS;
  for (;;) {
    const state = await readSnapshot(id);
    const rev = typeof state.rev === "number" ? state.rev : 0;
    if (!Number.isFinite(since) || since < 0 || rev > since) return state;
    if (Date.now() >= deadline) return null;
    await sleep(POLL_INTERVAL_MS);
  }
}


/**
 * Recognise an anti-bot interstitial rather than importing it as a song.
 *
 * Matched on phrases these pages use about themselves, not on "this does not
 * look like lyrics" - a vaguer test would reject real songs, and a verse is
 * allowed to contain any words at all. Two hits are required for the same
 * reason: "access denied" alone could be a lyric, but it does not appear
 * beside "checking your browser" in one.
 */
const BOT_WALL_MARKERS = [
  "unusual activity",
  "checking your browser",
  "request for access",
  "verify you are human",
  "are you a robot",
  "please check the box",
  "enable javascript and cookies",
  "attention required",
  "ddos protection",
  "ray id",
  "access denied",
  "captcha",
];

function looksLikeBotWall(html: string): boolean {
  /**
   * Read from the page itself, not from what the extractor produced.
   *
   * A challenge page has no song in it, so once extraction correctly returns
   * nothing there is nothing left to test - and this check silently stopped
   * firing, handing back the generic "not enough text" instead of naming the
   * block. The evidence is in the page, so that is where to look for it.
   */
  const text = decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
  // Only the top of the page: a long lyric could coincidentally contain one of
  // these words, but a challenge page leads with them.
  const head = text.replace(/\s+/g, " ").slice(0, 1200).toLowerCase();
  const hits = BOT_WALL_MARKERS.filter((m) => head.includes(m));
  return hits.length >= 2;
}


/** image/video/audio from a MIME type, defaulting to image. */
function mediaKindFor(mimeType: string): "image" | "video" | "audio" {
  if (mimeType.startsWith("video")) return "video";
  if (mimeType.startsWith("audio")) return "audio";
  return "image";
}


/**
 * Recognise a page whose content is assembled in the browser.
 *
 * Checked only once extraction has already come up short, because these
 * markers appear on plenty of server-rendered pages too - a Next.js site can
 * perfectly well deliver its text in the HTML. It is the combination that
 * means anything: framework scaffolding present, and almost no words with it.
 */
const APP_SHELL_MARKERS: RegExp[] = [
  /__NEXT_DATA__/,
  /id=["']__next["']/i,
  /id=["']__nuxt["']/i,
  /window\.__NUXT__/,
  /data-reactroot/i,
  /\bng-version\b/i,
  /data-server-rendered/i,
  /id=["'](?:root|app)["'][^>]*>\s*<\/div>/i,
];

function looksLikeAppShell(html: string): boolean {
  return APP_SHELL_MARKERS.some((re) => re.test(html));
}


/**
 * What an S3 error actually means for someone holding a Cloudflare dashboard.
 *
 * The SDK's own message names the operation, not the fix. These are the three
 * failures a first-time bucket produces, and each has a different remedy in a
 * different place.
 */
function writeFailureHint(code: string | undefined, status: number | null | undefined): string {
  if (code === "AccessDenied" || status === 403) {
    return (
      "The credentials reached the bucket and were refused. On R2 that is the API token: it needs " +
      "Object Read & Write rather than read-only, and it must be scoped to this bucket - a token " +
      "scoped to a different one fails exactly like this. Check too that the account id in the " +
      "endpoint belongs to the same account as the token."
    );
  }
  if (code === "NoSuchBucket" || status === 404) {
    return "The endpoint answered but has no bucket by that name. Check S3_BUCKET for a typo, and that the bucket lives in the account the endpoint names.";
  }
  if (code === "InvalidAccessKeyId" || code === "SignatureDoesNotMatch") {
    return "The key or secret is wrong. Regenerate the API token and set both values again - the secret is shown only once.";
  }
  return "Check the endpoint, the bucket name, and that the access key may write to it.";
}

const nowIso = () => new Date().toISOString();

/**
 * Built-in themes guaranteed to exist (inserted lazily by GET /themes).
 * Matched by name - renaming one in the DB effectively forks it.
 */
/**
 * Screen id off a query string, defaulting to the main output.
 *
 * Validated rather than trusted: the id becomes part of a channel name and a
 * database key, and these routes are reachable by anything that can hit the
 * API. Anything unrecognised falls back to "main", which is the safe reading
 * of a malformed request from a projector - show the main output rather than
 * open a channel nobody publishes to.
 */
function screenParam(raw: string | undefined): string {
  return raw && /^[a-z0-9][a-z0-9-]{0,31}$/.test(raw) ? raw : "main";
}

/** Matches web/lib/screens.ts: main keeps the unsuffixed channel name. */
function liveChannel(screenId: string): "live" | `live:${string}` {
  return screenId === "main" ? "live" : `live:${screenId}`;
}

const BUILTIN_THEMES: Omit<typeof schema.themes.$inferInsert, "id">[] = [
  {
    name: "Navy Blue",
    fontSize: null,
    fontWeight: 600,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: JSON.stringify({ color: "rgba(0,0,0,0.6)", width: 2 }),
    bgColor: "#0b1f3f",
    overlayScrim: 0,
    displayMode: "fullscreen",
    maxLines: 2,
    verticalPos: "center",
    safeMargin: 8,
    transition: "fade",
    transitionMs: 300,
  },
  {
    name: "Emerald Green",
    fontSize: null,
    fontWeight: 600,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: JSON.stringify({ color: "rgba(0,0,0,0.6)", width: 2 }),
    bgColor: "#064e3b",
    overlayScrim: 0,
    displayMode: "fullscreen",
    maxLines: 2,
    verticalPos: "center",
    safeMargin: 8,
    transition: "fade",
    transitionMs: 300,
  },
  {
    /*
     * Two short lines of small capitals at the top centre, leaving the
     * picture or video behind them clear: for an LED wall whose lower half is
     * hidden by the band, or a screen where the motion background is the show.
     * Pick it for just that screen under Streaming & output.
     */
    name: "Top Line",
    fontSize: null,
    fontWeight: 800,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: null,
    textShadow: JSON.stringify({ color: "rgba(0,0,0,0.7)", blur: 8, x: 0, y: 2 }),
    textFrame: JSON.stringify({ x: 25, y: 3, w: 50, h: 11 }),
    textCase: "upper",
    bgColor: "#05060a",
    overlayScrim: 0,
    displayMode: "fullscreen",
    maxLines: 2,
    verticalPos: "top",
    safeMargin: 3,
    transition: "fade",
    transitionMs: 300,
    purpose: "lyrics",
  },
  {
    /**
     * VLyrics looks: a song a few words at a time, like a lyric video. They
     * only play that way while VLyrics is switched on (Settings › VLyrics);
     * otherwise they show the whole slide in big centred type.
     */
    name: "VLyrics Bold",
    fontSize: null,
    fontWeight: 900,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: null,
    textShadow: JSON.stringify({ color: "rgba(0,0,0,0.6)", blur: 12, x: 0, y: 3 }),
    bgColor: "#0b0d1a",
    overlayScrim: 0,
    displayMode: "fullscreen",
    transition: "fade",
    transitionMs: 250,
    purpose: "lyrics",
    vlyrics: JSON.stringify({ pack: "bold", showLine: true, accent: null }),
  },
  {
    name: "VLyrics Layers",
    fontSize: null,
    fontWeight: 800,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: null,
    textShadow: null,
    bgColor: "#1a0b2e",
    overlayScrim: 0,
    displayMode: "fullscreen",
    transition: "fade",
    transitionMs: 250,
    purpose: "lyrics",
    vlyrics: JSON.stringify({ pack: "layers", showLine: true, accent: "#f5b8ff" }),
  },  {
    name: "VLyrics Build",
    fontSize: null,
    fontWeight: 900,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: null,
    textShadow: JSON.stringify({ color: "rgba(0,0,0,0.45)", blur: 10, x: 0, y: 2 }),
    bgColor: "#1d0f6e",
    overlayScrim: 0,
    displayMode: "fullscreen",
    transition: "fade",
    transitionMs: 250,
    purpose: "lyrics",
    vlyrics: JSON.stringify({ pack: "build", showLine: true, accent: null }),
  },
  {
    name: "VLyrics Headline",
    fontSize: null,
    fontWeight: 900,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: null,
    textShadow: JSON.stringify({ color: "rgba(0,0,0,0.45)", blur: 10, x: 0, y: 2 }),
    bgColor: "#5a1420",
    overlayScrim: 0,
    displayMode: "fullscreen",
    transition: "fade",
    transitionMs: 250,
    purpose: "lyrics",
    vlyrics: JSON.stringify({ pack: "headline", showLine: false, accent: "#ffd166" }),
  },
  {
    name: "VLyrics Minimal",
    fontSize: null,
    fontWeight: 400,
    textColor: "#FFFFFF",
    textAlign: "center",
    textOutline: null,
    textShadow: JSON.stringify({ color: "rgba(0,0,0,0.45)", blur: 10, x: 0, y: 2 }),
    bgColor: "#07071f",
    overlayScrim: 0,
    displayMode: "fullscreen",
    transition: "fade",
    transitionMs: 250,
    purpose: "lyrics",
    vlyrics: JSON.stringify({ pack: "minimal", showLine: true, accent: "#f3efc4" }),
  },
];

/**
 * Themes that ship with a picture of their own.
 *
 * The files live in the web app's public/backgrounds folder, so they are served
 * from the app itself - nothing to upload, nothing to download, and they work
 * with no internet. Each one is also added to the media library (once) so it
 * can be picked as a plain background anywhere a background is chosen, and the
 * theme points at that library row. Picking one of these themes in Settings
 * also puts its picture behind the words.
 */
const BUILTIN_IMAGE_THEMES: { name: string; file: string; bgColor: string; scrim: number }[] = [
  // bgColor is the picture's own average tone: what shows for the instant
  // before it loads, and if the file is ever missing.
  { name: "Violet Haze", file: "violet-haze.jpg", bgColor: "#2c003d", scrim: 0 },
  { name: "Plum Studio", file: "plum-studio.jpg", bgColor: "#380222", scrim: 0 },
  { name: "Rose Nebula", file: "rose-nebula.jpg", bgColor: "#240d39", scrim: 15 },
  { name: "Blue Halftone", file: "blue-halftone.jpg", bgColor: "#011886", scrim: 15 },
  { name: "Emerald Room", file: "emerald-room.jpg", bgColor: "#043437", scrim: 0 },
  { name: "Wine Glow", file: "wine-glow.jpg", bgColor: "#76373d", scrim: 10 },
  { name: "Deep Indigo", file: "deep-indigo.jpg", bgColor: "#340468", scrim: 0 },
  { name: "Magenta Glow", file: "magenta-glow.jpg", bgColor: "#ba1285", scrim: 20 },
  { name: "Teal Concrete", file: "teal-concrete.jpg", bgColor: "#023c4c", scrim: 0 },
  { name: "Midnight Navy", file: "midnight-navy.jpg", bgColor: "#032035", scrim: 0 },
  { name: "Ink Teal", file: "ink-teal.jpg", bgColor: "#0e2831", scrim: 0 },
  { name: "Deep Sea", file: "deep-sea.jpg", bgColor: "#163743", scrim: 0 },
];

/** The media-library row for a bundled picture, created the first time it is needed. */
async function ensureBundledBackground(file: string): Promise<string> {
  // One statement that adds the row only if it is not there, so overlapping
  // requests cannot each add their own (see lib/theme-seed.ts).
  return ensureMediaRow(`/backgrounds/${file}`, uuid());
}

/**
 * Built-in themes the operator has deleted on purpose.
 *
 * GET /themes re-inserts any built-in that is missing, so that installs seeded
 * before a theme existed still pick it up. Without a record of intent that
 * self-heal also undoes a delete: the row goes, the next fetch puts it back,
 * and the theme appears un-deletable for no visible reason. The names live in
 * the settings blob because that is the one row guaranteed to exist.
 */
const DELETED_BUILTINS_KEY = "deletedBuiltinThemes";

async function readDeletedBuiltins(): Promise<string[]> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
  if (!row) return [];
  try {
    const cfg = JSON.parse(row.config) as Record<string, unknown>;
    const list = cfg[DELETED_BUILTINS_KEY];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

async function rememberDeletedBuiltin(name: string): Promise<void> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
  if (!row) return;
  try {
    const cfg = JSON.parse(row.config) as Record<string, unknown>;
    const prev = Array.isArray(cfg[DELETED_BUILTINS_KEY]) ? (cfg[DELETED_BUILTINS_KEY] as string[]) : [];
    if (prev.includes(name)) return;
    cfg[DELETED_BUILTINS_KEY] = [...prev, name];
    await db.update(schema.settings).set({ config: JSON.stringify(cfg) }).where(eq(schema.settings.id, "app"));
  } catch {
    // An unparseable settings blob is not worth failing the delete over.
  }
}

/**
 * Whether a newly added video should carry its sound (Settings > Presentations
 * > "New videos play with sound"). On unless the operator has turned it off:
 * a video that plays silently with no hint why is the single most common
 * "the app has no sound" report, and a background loop that is meant to be
 * silent is one click on its thumbnail away.
 */
async function newVideoMuted(): Promise<0 | 1> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
  if (!row) return 0;
  try {
    const cfg = JSON.parse(row.config) as { mediaDefaults?: { videoSound?: boolean } };
    return cfg.mediaDefaults?.videoSound === false ? 1 : 0;
  } catch {
    return 0;
  }
}


/*
 * Every library song's words, for finding the one being sung. Rebuilt when a
 * song is added, removed or edited (the newest updatedAt and the count
 * change), and at most once every few seconds otherwise.
 */
let songIndex: { key: string; at: number; songs: IndexedSong[]; common: Set<string> } | null = null;
async function librarySongIndex(): Promise<{ songs: IndexedSong[]; common: Set<string> }> {
  if (songIndex && Date.now() - songIndex.at < 5000) return songIndex;
  const rows = await db.select({ id: schema.songs.id, title: schema.songs.title, updatedAt: schema.songs.updatedAt }).from(schema.songs);
  const key = `${rows.length}|${rows.reduce((m, r) => (r.updatedAt > m ? r.updatedAt : m), "")}`;
  if (songIndex && songIndex.key === key) {
    songIndex.at = Date.now();
    return songIndex;
  }
  const secs = await db
    .select({ songId: schema.sections.songId, lyrics: schema.sections.lyrics, orderIndex: schema.sections.orderIndex })
    .from(schema.sections)
    .orderBy(asc(schema.sections.orderIndex));
  const text = new Map<string, string[]>();
  for (const s of secs) {
    const list = text.get(s.songId) ?? [];
    list.push(s.lyrics);
    text.set(s.songId, list);
  }
  const songs = rows.map((r) => indexSong({ id: r.id, title: r.title, text: (text.get(r.id) ?? []).join("\n") }));
  songIndex = { key, at: Date.now(), songs, common: commonWords(songs) };
  return songIndex;
}

// Songs bundled after a library was installed are added to it once, a few
// seconds after start, when the schema is surely in place (lib/bundled-songs.ts).
if (process.env.NODE_ENV !== "test") setTimeout(() => void addBundledSongsOnce(), 3000);

/** The Genius access token saved in Settings → AI auto-follow, if any. */
async function geniusToken(): Promise<string | null> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
  if (!row) return null;
  try {
    return (JSON.parse(row.config) as { geniusToken?: string | null }).geniusToken?.trim() || null;
  } catch {
    return null;
  }
}

const app = new Hono()
  .basePath("api")
  .use(cors({ origin: (origin) => origin ?? "*", credentials: true, exposeHeaders: ["set-auth-token"] }))
  .get("/health", (c) => c.json({ status: "ok" }, 200))

  // ---------- SONGS ----------
  .get("/songs", async (c) => {
    const q = (c.req.query("q") ?? "").trim().toLowerCase();
    const rows = await db.select().from(schema.songs).orderBy(asc(schema.songs.title));
    const list = rows
      .map((s) => ({
        id: s.id,
        title: s.title,
        authors: s.authors ? (JSON.parse(s.authors) as string[]) : [],
        tags: s.tags ? (JSON.parse(s.tags) as string[]) : [],
        defaultLang: s.defaultLang,
        source: s.source,
        ccliNumber: s.ccliNumber,
        copyright: s.copyright,
        updatedAt: s.updatedAt,
      }))
      .filter((s) =>
        q
          ? s.title.toLowerCase().includes(q) ||
            s.authors.some((a) => a.toLowerCase().includes(q)) ||
            s.tags.some((t) => t.toLowerCase().includes(q))
          : true,
      );
    return c.json({ songs: list }, 200);
  })

  .get("/songs/:id", async (c) => {
    const full = await getFullSong(c.req.param("id"));
    if (!full) return c.json({ error: "not found" }, 404);
    return c.json(full, 200);
  })

  .post("/songs", async (c) => {
    const body = await c.req.json<{
      title?: string;
      defaultLang?: string;
      authors?: string[];
      copyright?: string;
      ccliNumber?: string;
      tags?: string[];
      themeId?: string | null;
      backgroundId?: string | null;
      textColor?: string | null;
      sections?: {
        type: string; label: string; number?: number | null; lyrics: string;
        format?: string | null; textAlign?: string | null;
      }[];
    }>();
    const sections = (body.sections ?? []).map((s) => ({
      type: s.type || "verse",
      label: s.label || "Verse",
      number: s.number ?? null,
      lyrics: s.lyrics ?? "",
      format: s.format ?? null,
      textAlign: s.textAlign ?? null,
    }));
    const id = await createSongWithSections({
      title: body.title?.trim() || "Untitled Song",
      defaultLang: body.defaultLang,
      authors: body.authors,
      copyright: body.copyright,
      ccliNumber: body.ccliNumber,
      tags: body.tags,
      themeId: body.themeId,
      backgroundId: body.backgroundId,
      textColor: body.textColor,
      sections,
      source: "manual",
    });
    return c.json({ id }, 201);
  })

  // Full replace of a song's meta + sections; rebuilds default arrangement.
  .put("/songs/:id", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<{
      title?: string;
      defaultLang?: string;
      authors?: string[];
      copyright?: string;
      ccliNumber?: string;
      tags?: string[];
      themeId?: string | null;
      backgroundId?: string | null;
      textColor?: string | null;
      sections?: {
        type: string; label: string; number?: number | null; lyrics: string;
        manualBreaks?: number[] | null; format?: string | null; textAlign?: string | null;
      }[];
    }>();
    const [existing] = await db.select().from(schema.songs).where(eq(schema.songs.id, id));
    if (!existing) return c.json({ error: "not found" }, 404);

    await db
      .update(schema.songs)
      .set({
        title: body.title?.trim() || existing.title,
        defaultLang: body.defaultLang ?? existing.defaultLang,
        authors: body.authors ? JSON.stringify(body.authors) : existing.authors,
        copyright: body.copyright ?? existing.copyright,
        ccliNumber: body.ccliNumber ?? existing.ccliNumber,
        tags: body.tags ? JSON.stringify(body.tags) : existing.tags,
        themeId: body.themeId !== undefined ? body.themeId : existing.themeId,
        backgroundId: body.backgroundId !== undefined ? body.backgroundId : existing.backgroundId,
        textColor: body.textColor !== undefined ? body.textColor : existing.textColor,
        updatedAt: nowIso(),
      })
      .where(eq(schema.songs.id, id));

    if (body.sections) {
      await db.delete(schema.sections).where(eq(schema.sections.songId, id));
      const rows = body.sections.map((s, i) => ({
        id: uuid(),
        songId: id,
        type: s.type || "verse",
        label: s.label || "Verse",
        number: s.number ?? null,
        lang: body.defaultLang ?? existing.defaultLang,
        lyrics: s.lyrics ?? "",
        manualBreaks: s.manualBreaks && s.manualBreaks.length ? JSON.stringify(s.manualBreaks) : null,
        format: s.format ?? null,
        textAlign: s.textAlign ?? null,
        orderIndex: i,
      }));
      if (rows.length) await db.insert(schema.sections).values(rows);
      await buildDefaultArrangement(id, rows.map((r) => r.id));
    }
    return c.json({ ok: true }, 200);
  })

  .delete("/songs/:id", async (c) => {
    const id = c.req.param("id");
    const arrs = await db.select().from(schema.arrangements).where(eq(schema.arrangements.songId, id));
    for (const a of arrs) {
      await db.delete(schema.arrangementItems).where(eq(schema.arrangementItems.arrangementId, a.id));
    }
    await db.delete(schema.arrangements).where(eq(schema.arrangements.songId, id));
    await db.delete(schema.sections).where(eq(schema.sections.songId, id));
    await db.delete(schema.songs).where(eq(schema.songs.id, id));
    return c.json({ ok: true }, 200);
  })

  // ---------- ARRANGEMENT (default: reorder + repeats) ----------
  // Save the ordered list of sectionIds (repeats allowed) for the default arrangement.
  // A song's own look (a theme), or null to follow the lyric theme in use.
  .patch("/songs/:id/look", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<{ themeId?: string | null }>();
    await db.update(schema.songs).set({ themeId: body.themeId ?? null, updatedAt: nowIso() }).where(eq(schema.songs.id, id));
    return c.json({ ok: true }, 200);
  })
  .put("/songs/:id/arrangement", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<{ sectionIds: string[] }>();
    const [song] = await db.select().from(schema.songs).where(eq(schema.songs.id, id));
    if (!song) return c.json({ error: "not found" }, 404);

    const existing = await db.select().from(schema.arrangements).where(eq(schema.arrangements.songId, id));
    let arr = existing.find((a) => a.isDefault);
    if (!arr) {
      const arrId = uuid();
      await db.insert(schema.arrangements).values({ id: arrId, songId: id, name: "Default", isDefault: 1 });
      arr = { id: arrId, songId: id, name: "Default", isDefault: 1 };
    }
    await db.delete(schema.arrangementItems).where(eq(schema.arrangementItems.arrangementId, arr.id));
    if (body.sectionIds.length) {
      await db.insert(schema.arrangementItems).values(
        body.sectionIds.map((sectionId, i) => ({
          id: uuid(),
          arrangementId: arr!.id,
          sectionId,
          orderIndex: i,
        })),
      );
    }
    return c.json({ ok: true }, 200);
  })

  // ---------- IMPORT ----------
  // Accepts plain text OR uploaded file (.txt/.docx) via multipart.
  .post("/import", async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    let raw = "";
    let title = "";
    let source = "import_txt";
    let authors: string[] = [];

    if (contentType.includes("multipart/form-data")) {
      const form = await c.req.formData();
      const file = form.get("file");
      const givenTitle = form.get("title");
      if (file && file instanceof File) {
        const name = file.name.toLowerCase();
        if (name.endsWith(".pro6") || name.endsWith(".pro")) {
          // ProPresenter document → parse straight to sections (skip text parser).
          const buf = Buffer.from(await file.arrayBuffer());
          const givenName = (givenTitle as string) || file.name.replace(/\.(pro6?|)$/i, "");
          const parsed = parseProPresenter(file.name, buf);
          const finalTitle = (givenName || parsed.title).trim() || "Imported Song";
          if (!parsed.sections.length) return c.json({ error: "no lyrics found in ProPresenter file" }, 400);
          const id = await createSongWithSections({
            title: finalTitle,
            sections: parsed.sections,
            source: "import_propresenter",
          });
          return c.json({ id, sectionCount: parsed.sections.length }, 201);
        }
        if (name.endsWith(".docx")) {
          const buf = Buffer.from(await file.arrayBuffer());
          const result = await mammoth.extractRawText({ buffer: buf });
          raw = result.value;
          source = "import_docx";
        } else {
          raw = await file.text();
          source = "import_txt";
        }
        title = (givenTitle as string) || file.name.replace(/\.(txt|docx)$/i, "");
      }
    } else {
      const body = await c.req.json<{ text?: string; title?: string; authors?: string[] }>();
      raw = body.text ?? "";
      title = body.title ?? "";
      authors = body.authors ?? [];
    }

    if (!raw.trim()) return c.json({ error: "no content to import" }, 400);
    const finalTitle = (title || guessTitle(raw)).trim() || "Untitled Song";
    const sections = parseStructure(raw, finalTitle);
    const id = await createSongWithSections({
      title: finalTitle,
      sections,
      source,
      // Credits found on the page travel with the song, so an import from a
      // link files itself under its writer instead of arriving anonymous.
      authors: authors.length ? authors : undefined,
    });
    return c.json({ id, sectionCount: sections.length }, 201);
  })

  // Preview parse without saving.
  .post("/import/preview", async (c) => {
    const body = await c.req.json<{ text?: string; title?: string }>();
    const raw = body.text ?? "";
    const finalTitle = (body.title || guessTitle(raw)).trim();
    const sections = parseStructure(raw, finalTitle);
    return c.json({ title: finalTitle, sections }, 200);
  })

  // Fetch a lyrics webpage and hand back plain text + a guessed title - the
  // SAME shape the paste-text box already produces, so the existing
  // preview/save flow in ImportModal handles the rest unchanged. Nothing is
  // saved here; the operator still reviews before importing, same as every
  // other import path.
  .post("/import/from-url", async (c) => {
    const body = await c.req.json<{ url?: string }>();
    const url = (body.url ?? "").trim();
    if (!url) return c.json({ error: "no url given" }, 400);
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return c.json({ error: "that doesn't look like a valid link" }, 400);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return c.json({ error: "only http/https links are supported" }, 400);
    }
    let html: string;
    try {
      const res = await fetch(parsed.toString(), {
        headers: {
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return c.json({ error: `the page returned an error (${res.status})` }, 502);
      html = await res.text();
    } catch {
      return c.json({ error: "couldn't reach that link - check it and the network" }, 502);
    }
    const text = htmlToLyrics(html);

    /**
     * A blocked fetch does not look like a failure. Lyrics sites answer a
     * server-side request with a bot check - a captcha, an "unusual activity"
     * notice, a Cloudflare interstitial - and they answer it with 200 and a
     * page full of prose, so res.ok is true and the length gate below is
     * comfortably cleared. The result was a song whose words were "We're
     * checking your browser, please wait...", filed in the library under the
     * title the operator expected.
     */
    if (looksLikeBotWall(html)) {
      return c.json(
        {
          error: `${parsed.hostname} blocked the fetch and returned a bot check instead of the song.`,
          hint:
            "Sites that do this cannot be read from a server, and working around the check is not something this app will do. " +
            "Open the page yourself and paste the words into New song, or import a .txt, .docx or ProPresenter file.",
        },
        422,
      );
    }

    if (text.replace(/\s/g, "").length < 40) {
      /**
       * "Not enough text" is true but rarely the reason, and it sends people
       * looking at the wrong thing. A page built with React, Next, Nuxt or
       * Angular ships a near-empty shell and fills it in the browser, so a
       * server fetch receives the scaffolding and none of the words. Saying so
       * is the difference between "this app is broken" and "this page cannot
       * be read this way".
       */
      if (looksLikeAppShell(html)) {
        return c.json(
          {
            error: `${parsed.hostname} builds its pages in the browser, so the fetch received an empty shell with no words in it.`,
            hint:
              "Nothing on the server can read a page like this, and this app will not pretend to be a browser to get around that. " +
              "Open it yourself and paste the words into New song, or import a .txt, .docx or ProPresenter file.",
          },
          422,
        );
      }
      return c.json({ error: "couldn't find enough lyric text on that page" }, 422);
    }
    const meta = extractSongMeta(html, parsed.toString());
    const title = meta.title || guessTitle(text) || "";
    // A last look, the way a person would read what they copied before
    // keeping it: chord lines, timestamps and a doubled page are removed, and
    // anything that does not look like a song is flagged instead of trusted.
    const vet = vetLyrics(text, { title });
    // Credits come back alongside the words so the song is filed under its
    // writer rather than needing it typed in from the page afterwards.
    return c.json(
      { text: vet.text, title, authors: meta.artists, vet: { verdict: vet.verdict, changes: vet.changes, warnings: vet.warnings } },
      200,
    );
  })

  // Which library song is being sung, from the words auto-follow heard.
  .post("/songs/identify", async (c) => {
    const body = await c.req.json<{ heard?: string }>().catch(() => ({}) as { heard?: string });
    const heard = (body.heard ?? "").slice(-600);
    const lib = await librarySongIndex();
    const found = identifySong(heard, lib.songs, lib.common);
    return c.json({ found }, 200);
  })

  // Not in the library: look the song up by name in the open lyrics database,
  // using phrases from what was sung, and offer only a result whose lyrics
  // hold the sung words. Nothing is saved here; the operator is asked first.
  .post("/songs/identify-online", async (c) => {
    type Body = { heard?: string; tried?: string[]; liveSongId?: string | null };
    const body = await c.req.json<Body>().catch(() => ({}) as Body);
    const live = body.liveSongId ? (await librarySongIndex()).songs.find((s) => s.id === body.liveSongId) : undefined;
    const heard = withoutSong((body.heard ?? "").slice(-600), live);
    const queries = titleQueries(heard, body.tried ?? [], 3);
    for (const q of queries) {
      let json: unknown;
      try {
        const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
          headers: { "user-agent": "Vifug (https://vifug.com)" },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) continue;
        json = await res.json();
      } catch {
        return c.json({ found: null, tried: queries, offline: true }, 200);
      }
      const hit = pickOnline(heard, parseSongSearch(json, 12));
      if (hit) {
        return c.json(
          { found: { title: hit.title, artist: hit.artist, text: hit.text, line: hit.line, source: "LRCLIB (lrclib.net)" }, tried: queries },
          200,
        );
      }
    }

    // Not found by name. With a Genius access token, ask Genius which song
    // has these words - its search reads lyrics, LRCLIB's does not - and
    // fetch that song's words from LRCLIB by its name. Genius gives names
    // only: its API does not hand out lyrics, and its pages are not read.
    const token = process.env.GENIUS_ACCESS_TOKEN?.trim() || (await geniusToken());
    if (!token) return c.json({ found: null, tried: queries }, 200);
    const words = heard.split(" ").slice(-16).join(" ");
    let named: { title: string; artist: string; url: string }[] = [];
    try {
      const res = await fetch(`https://api.genius.com/search?q=${encodeURIComponent(words)}`, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const d = (await res.json()) as { response?: { hits?: { type?: string; result?: { title?: string; url?: string; primary_artist?: { name?: string } } }[] } };
        named = (d.response?.hits ?? [])
          .filter((h) => h.type === "song" && h.result?.title)
          .slice(0, 5)
          .map((h) => ({ title: h.result!.title!, artist: h.result!.primary_artist?.name ?? "", url: h.result!.url ?? "" }))
          // Believed only when the song's name was sung.
          .filter((n) => titleHeardTimes(n.title, heard) > 0);
      }
    } catch {
      /* Genius unreachable: nothing more to try */
    }
    for (const n of named) {
      try {
        const res = await fetch(
          `https://lrclib.net/api/search?track_name=${encodeURIComponent(n.title.replace(/\(.*?\)|\[.*?\]/g, "").trim())}&artist_name=${encodeURIComponent(n.artist)}`,
          { headers: { "user-agent": "Vifug (https://vifug.com)" }, signal: AbortSignal.timeout(8000) },
        );
        if (!res.ok) continue;
        const hit = pickOnline(heard, parseSongSearch(await res.json(), 12));
        if (hit) {
          return c.json(
            {
              found: { title: hit.title, artist: hit.artist || n.artist, text: hit.text, line: hit.line, source: "LRCLIB (lrclib.net), named by Genius" },
              tried: queries,
            },
            200,
          );
        }
      } catch {
        /* try the next name */
      }
    }
    // Named, but no free lyrics to import. Only offered when the name came
    // round twice, as a chorus does: a preacher saying "Abba Father" once is
    // not a song starting.
    const sure = named.find((n) => titleHeardTimes(n.title, heard) >= 2);
    if (sure) {
      return c.json(
        { found: null, identified: { title: sure.title, artist: sure.artist, genius: sure.url, search: lyricsSearchUrl(sure.title, sure.artist) }, tried: queries },
        200,
      );
    }
    return c.json({ found: null, tried: queries }, 200);
  })

  // Search for a song by name and get back candidate lyrics from an open
  // lyrics database (LRCLIB). Nothing is saved: the operator picks a result,
  // it fills the same import box as a pasted song, and they review it.
  .post("/import/search", async (c) => {
    const body = await c.req.json<{ q?: string }>();
    const q = (body.q ?? "").trim().slice(0, 120);
    if (q.length < 2) return c.json({ error: "type a song name to search" }, 400);
    let json: unknown;
    try {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
        headers: { "user-agent": "Vifug (https://vifug.com)" },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return c.json({ error: `the song database returned an error (${res.status})` }, 502);
      json = await res.json();
    } catch {
      return c.json({ error: "couldn't reach the song database - check the network and try again" }, 502);
    }
    return c.json({ results: parseSongSearch(json), source: "LRCLIB (lrclib.net)" }, 200);
  })

  // ---------- SUBSCRIPTION / LICENCE SWITCH ----------
  // What every copy of Vifug asks on start: is a paid plan being required yet?
  // "off" until the owner flips it. Public (clients need it before anyone has
  // signed in) and never includes licence-key hashes.
  .get("/entitlement", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ policy: publicPolicy(await loadPolicy()), now: Date.now() }, 200);
  })
  // Check a licence key someone typed in. Rate-limit friendly: one cheap hash.
  .post("/entitlement/verify", async (c) => {
    const body = await c.req.json<{ key?: string }>().catch(() => ({}) as { key?: string });
    const key = typeof body.key === "string" ? body.key.slice(0, 200) : "";
    const { valid } = verifyLicence(key, await loadPolicy());
    return c.json({ valid }, 200);
  })
  // Owner-only: change the policy without shipping an app. Disabled unless
  // ENTITLEMENT_ADMIN_TOKEN (16+ characters) is set on the server.
  .put("/entitlement", async (c) => {
    if (!isAdmin(c.req.header("x-admin-token"), process.env.ENTITLEMENT_ADMIN_TOKEN)) {
      return c.json({ error: "not allowed" }, 403);
    }
    const body = await c.req.json<unknown>().catch(() => null);
    const next = sanitisePolicy(body, await loadPolicy());
    if ("error" in next) return c.json({ error: next.error }, 400);
    await savePolicy(next.policy);
    return c.json({ policy: publicPolicy(next.policy) }, 200);
  })

  // ---------- PHONE CAMERA / SCREEN CAST HANDSHAKE ----------
  // The picture itself goes device to device (WebRTC); these only carry the
  // small "here is how to reach me" messages between the sender and the screens.
  // Each key has one writer, so nothing can overwrite anything else.
  .put("/cast/:room/:key", async (c) => {
    const { room, key } = c.req.param();
    if (!ROOM_RE.test(room) || !KEY_RE.test(key)) return c.json({ error: "bad cast key" }, 400);
    const body = await c.req.json<unknown>().catch(() => null);
    const ok = await castPut(room, key, body);
    return ok ? c.json({ ok: true }, 200) : c.json({ error: "too large" }, 413);
  })
  .get("/cast/:room/list/:prefix", async (c) => {
    const { room, prefix } = c.req.param();
    if (!ROOM_RE.test(room) || !/^(hello|p|v):$|^(hello|p|v)$/.test(prefix)) return c.json({ error: "bad cast key" }, 400);
    return c.json({ entries: await castList(room, prefix.endsWith(":") ? prefix : `${prefix}:`), now: Date.now() }, 200);
  })
  .get("/cast/:room/:key", async (c) => {
    const { room, key } = c.req.param();
    if (!ROOM_RE.test(room) || !KEY_RE.test(key)) return c.json({ error: "bad cast key" }, 400);
    const e = await castGet(room, key);
    return c.json({ payload: e?.payload ?? null, at: e?.at ?? 0, now: Date.now() }, 200);
  })

  // ---------- PRESENTATIONS ----------
  // "Store words, not slide images" applied to freeform decks: build slides
  // in-app, or import a .pptx (best-effort text + first image per slide -
  // not a pixel-exact PowerPoint renderer).
  .get("/presentations", async (c) => {
    const rows = await db.select().from(schema.presentations).orderBy(desc(schema.presentations.updatedAt));
    const withCounts = await Promise.all(
      rows.map(async (p) => {
        const slides = await db
          .select()
          .from(schema.presentationSlides)
          .where(eq(schema.presentationSlides.presentationId, p.id));
        return { ...p, slideCount: slides.length };
      }),
    );
    return c.json({ presentations: withCounts }, 200);
  })
  .get("/presentations/:id", async (c) => {
    const full = await getFullPresentation(c.req.param("id"));
    if (!full) return c.json({ error: "not found" }, 404);
    const slidesWithUrls = await Promise.all(
      full.slides.map(async (s) => {
        let backgroundUrl: string | null = null;
        if (s.backgroundId) {
          const [m] = await db.select().from(schema.media).where(eq(schema.media.id, s.backgroundId));
          if (m) backgroundUrl = await resolveMediaUrl(m.uri);
        }
        return { ...s, backgroundUrl };
      }),
    );
    // Resolved here for the same reason a slide's is: an imported deck page
    // is deliberately absent from the media listing, so the client cannot
    // look it up itself.
    let deckBackgroundUrl: string | null = null;
    if (full.presentation.backgroundId) {
      const [m] = await db
        .select()
        .from(schema.media)
        .where(eq(schema.media.id, full.presentation.backgroundId));
      if (m) deckBackgroundUrl = await resolveMediaUrl(m.uri);
    }
    return c.json(
      { presentation: { ...full.presentation, backgroundUrl: deckBackgroundUrl }, slides: slidesWithUrls },
      200,
    );
  })
  .post("/presentations", async (c) => {
    const body = await c.req.json<{
      title?: string;
      backgroundId?: string | null;
      slides?: {
        heading?: string; body?: string; backgroundId?: string | null;
        bgColor?: string | null; textColor?: string | null;
        format?: string | null; textAlign?: string | null;
      }[];
    }>();
    const id = await createPresentation({
      title: body.title?.trim() || "Untitled Presentation",
      backgroundId: body.backgroundId ?? null,
      slides: body.slides ?? [],
    });
    return c.json({ id }, 201);
  })
  .put("/presentations/:id", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<{
      title?: string;
      backgroundId?: string | null;
      slides?: {
        heading?: string; body?: string; backgroundId?: string | null;
        bgColor?: string | null; textColor?: string | null;
        format?: string | null; textAlign?: string | null;
      }[];
    }>();
    const ok = await replacePresentation(id, body);
    if (!ok) return c.json({ error: "not found" }, 404);
    return c.json({ ok: true }, 200);
  })
  .delete("/presentations/:id", async (c) => {
    await deletePresentation(c.req.param("id"));
    return c.json({ ok: true }, 200);
  })
  // Import a .pptx file: extracted text becomes heading/body, the first
  // embedded image per slide becomes its background (stored like any other
  // local media item, so it works fully offline).
  .post("/presentations/import-pptx", async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) return c.json({ error: "no file" }, 400);
    const buf = Buffer.from(await file.arrayBuffer());
    const fallbackTitle = (typeof body.title === "string" && body.title) || file.name.replace(/\.pptx$/i, "");

    let parsed: Awaited<ReturnType<typeof parsePptx>>;
    try {
      parsed = await parsePptx(buf, fallbackTitle);
    } catch {
      return c.json({ error: "Couldn't read this .pptx file - it may be corrupted or password-protected." }, 400);
    }
    if (!parsed.slides.length) return c.json({ error: "No readable slides found in this file." }, 400);

    await fsp.mkdir(mediaDir(), { recursive: true });
    const slideInputs: {
      heading: string; body: string; backgroundId: string | null;
      bgColor: string | null; textColor: string | null; notes: string | null;
    }[] = [];
    for (const s of parsed.slides) {
      let backgroundId: string | null = null;
      if (s.image) {
        const name = `${Date.now()}-${uuid().slice(0, 8)}.${s.image.ext}`;
        await fsp.writeFile(nodePath.join(mediaDir(), name), s.image.data);
        const mediaId = uuid();
        // fit: null explicitly - omitting it lets the column DEFAULT 'cover' win.
        await db.insert(schema.media).values({
          id: mediaId, type: "image", uri: `local:${name}`, loop: 1, fit: null,
        });
        backgroundId = mediaId;
      }
      slideInputs.push({
        heading: s.heading,
        body: s.body,
        backgroundId,
        bgColor: s.bgColor,
        textColor: s.textColor,
        notes: s.notes || null,
      });
    }

    const id = await createPresentation({ title: parsed.title, source: "import_pptx", slides: slideInputs });
    return c.json({ id, slideCount: slideInputs.length }, 201);
  })

  // ---------- THEMES ----------
  /**
   * The server's own clock, so every surface can agree on one.
   *
   * The service timer is stored as an absolute instant, which only works if
   * the projector, the stage laptop and the operator all measure "now" the
   * same way. They frequently do not - a machine whose clock drifted would
   * show a countdown that is wrong by exactly that drift. Each surface reads
   * this once and applies the offset.
   */
  .get("/time", (c) => c.json({ now: Date.now() }, 200))

  .get("/themes", async (c) => {
    let rows = await db.select().from(schema.themes);
    // Self-heal the built-in palette themes so existing installs (whose DB was
    // seeded before these were added) pick them up without a migration.
    const deleted = await readDeletedBuiltins();
    const missing = BUILTIN_THEMES.filter(
      (b) => !rows.some((r) => r.name === b.name) && !deleted.includes(b.name),
    );
    const missingPictured = BUILTIN_IMAGE_THEMES.filter(
      (b) => !rows.some((r) => r.name === b.name) && !deleted.includes(b.name),
    );
    if (missing.length || missingPictured.length) {
      for (const t of missing) await insertThemeIfMissing({ ...t, id: uuid() });
      for (const t of missingPictured) {
        await insertThemeIfMissing({
          id: uuid(),
          name: t.name,
          fontSize: null,
          fontWeight: 600,
          textColor: "#FFFFFF",
          textAlign: "center",
          textOutline: JSON.stringify({ color: "rgba(0,0,0,0.6)", width: 2 }),
          backgroundId: await ensureBundledBackground(t.file),
          bgColor: t.bgColor,
          overlayScrim: t.scrim,
          displayMode: "fullscreen",
          maxLines: 2,
          verticalPos: "center",
          safeMargin: 8,
          transition: "fade",
          transitionMs: 300,
        });
      }
      rows = await db.select().from(schema.themes);
    }

    // Copies of a built-in that an earlier race left behind: removed only when
    // unused and identical to the one kept (see findRedundantThemes).
    const builtinNames = [...BUILTIN_THEMES.map((b) => b.name), ...BUILTIN_IMAGE_THEMES.map((b) => b.name)];
    if (builtinNames.some((n) => rows.filter((r) => r.name === n).length > 1)) {
      const referenced = new Set<string>();
      const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
      try {
        const active = (JSON.parse(cfg?.config ?? "{}") as { activeThemeId?: string | null }).activeThemeId;
        if (active) referenced.add(active);
      } catch {
        /* unreadable settings: nothing extra is protected, the song check below still is */
      }
      for (const s of await db.select({ themeId: schema.songs.themeId }).from(schema.songs)) if (s.themeId) referenced.add(s.themeId);
      const mediaRows = await db.select({ id: schema.media.id, uri: schema.media.uri }).from(schema.media);
      const redundant = findRedundantThemes(
        rows as unknown as Parameters<typeof findRedundantThemes>[0],
        builtinNames,
        new Map(mediaRows.map((m) => [m.id, m.uri])),
        referenced,
      );
      if (redundant.length) {
        for (const id of redundant) await db.delete(schema.themes).where(eq(schema.themes.id, id));
        rows = rows.filter((r) => !redundant.includes(r.id));
      }
    }
    return c.json({ themes: rows }, 200);
  })
  // ---------- FONTS (the operator's own font files) ----------
  // Kept in the database, base64, rather than on disk: a font is small, and
  // this way it is in every backup and reaches the hosted app and every
  // companion screen without a file store.
  .get("/fonts", async (c) => {
    const rows = await db
      .select({ id: schema.fonts.id, name: schema.fonts.name })
      .from(schema.fonts)
      .where(eq(schema.fonts.source, "uploaded"));
    return c.json({ fonts: rows }, 200);
  })
  .post("/fonts", async (c) => {
    const body = await c.req.json<{ name?: string; mime?: string; data?: string }>();
    const name = (body.name ?? "").replace(/["\\<>]/g, "").trim().slice(0, 60);
    const data = body.data ?? "";
    if (!name || !data) return c.json({ error: "A font needs a name and a file." }, 400);
    // ~6 MB of file. Bigger than any ordinary font; small enough for one row.
    if (data.length > 8_500_000) return c.json({ error: "That font file is too large (the limit is about 6 MB)." }, 413);
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) return c.json({ error: "The font file could not be read." }, 400);
    const mime = /^font\/(ttf|otf|woff2?)$/.test(body.mime ?? "") ? body.mime! : "font/ttf";
    const id = uuid();
    await db.insert(schema.fonts).values({ id, name, source: "uploaded", data, mime });
    return c.json({ id, name }, 201);
  })
  .get("/fonts/:id/file", async (c) => {
    const [row] = await db.select().from(schema.fonts).where(eq(schema.fonts.id, c.req.param("id")));
    if (!row?.data) return c.json({ error: "not found" }, 404);
    const bytes = Uint8Array.from(atob(row.data), (ch) => ch.charCodeAt(0));
    return new Response(bytes, {
      status: 200,
      headers: { "content-type": row.mime || "font/ttf", "cache-control": "public, max-age=31536000, immutable" },
    });
  })
  .delete("/fonts/:id", async (c) => {
    await db.delete(schema.fonts).where(eq(schema.fonts.id, c.req.param("id")));
    return c.json({ ok: true }, 200);
  })
  .post("/themes", async (c) => {
    const body = await c.req.json<Partial<typeof schema.themes.$inferInsert>>();
    const id = uuid();
    await db.insert(schema.themes).values({ ...body, id, name: body.name || "Untitled Theme" });
    return c.json({ id }, 201);
  })
  .put("/themes/:id", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<Partial<typeof schema.themes.$inferInsert>>();
    await db.update(schema.themes).set(body).where(eq(schema.themes.id, id));
    return c.json({ ok: true }, 200);
  })
  /**
   * Deleting a theme is refused rather than cascaded.
   *
   * Songs and playlist items reference a theme by id, and settings holds the
   * active one. Dropping the row would leave those pointing at nothing, and the
   * symptom - a song that silently renders with app defaults - looks like a bug
   * in the renderer rather than the consequence of a delete. Refusing while it
   * is still in use, and saying what is using it, keeps the cause visible.
   *
   * The last theme is never deletable: with none left, every lookup falls back
   * to defaults and the theme picker has nothing to show.
   */
  .delete("/themes/:id", async (c) => {
    const id = c.req.param("id");

    const all = await db.select().from(schema.themes);
    if (!all.some((t) => t.id === id)) return c.json({ error: "theme not found" }, 404);
    if (all.length <= 1) {
      return c.json({ error: "This is the only theme left - create another one first." }, 409);
    }

    const usedBySongs = await db.select({ id: schema.songs.id }).from(schema.songs).where(eq(schema.songs.themeId, id));
    if (usedBySongs.length) {
      const n = usedBySongs.length;
      const subject = n === 1 ? "1 song still uses" : `${n} songs still use`;
      return c.json({ error: `${subject} this theme. Point them at another one first.` }, 409);
    }

    const [cfg] = await db.select().from(schema.settings);
    if (cfg) {
      try {
        const parsed = JSON.parse(cfg.config) as { activeThemeId?: string | null };
        if (parsed.activeThemeId === id) {
          return c.json({ error: "This is the active theme. Switch to another one first." }, 409);
        }
      } catch {
        // A settings blob we cannot parse is not a reason to block the delete.
      }
    }

    const row = all.find((t) => t.id === id)!;
    await db.delete(schema.themes).where(eq(schema.themes.id, id));
    // Deleting a built-in has to be remembered, or the self-heal above brings
    // it straight back on the next fetch.
    if (BUILTIN_THEMES.some((b) => b.name === row.name)) await rememberDeletedBuiltin(row.name);
    return c.json({ ok: true }, 200);
  })

  // ---------- PICTURE DESCRIPTIONS (opt-in vision AI) ----------
  // Describes one picture so "look for the picture of the cross" can find it.
  // Off unless the operator switched it on and gave a key: pictures leave this
  // computer only then. The browser sends a small JPEG copy, not the original.
  .post("/media/describe", async (c) => {
    let key = process.env.ANTHROPIC_API_KEY;
    let enabled = false;
    const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
    if (row) {
      try {
        const cfg = JSON.parse(row.config) as { anthropicApiKey?: string | null; visionSearch?: boolean };
        enabled = !!cfg.visionSearch;
        if (!key) key = cfg.anthropicApiKey?.trim() || undefined;
      } catch { /* ignore malformed config */ }
    }
    if (!enabled) return c.json({ error: "off" }, 403);
    if (!key) return c.json({ error: "no_key" }, 400);
    const body = (await c.req.json().catch(() => null)) as { image?: string } | null;
    const image = body?.image;
    if (!image || typeof image !== "string" || image.length > 4_000_000) return c.json({ error: "bad_image" }, 400);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: "claude-haiku-5-5",
          max_tokens: 120,
          messages: [{
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
              { type: "text", text: "Describe this picture for a church media library search, in under 30 words: the main subjects, scene, colours and mood, plus the occasion if obvious (Easter, Christmas, baptism, worship). Plain words only, no sentences about what you cannot see." },
            ],
          }],
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) return c.json({ error: res.status === 401 ? "bad_key" : "upstream" }, 502);
      const data = (await res.json()) as { content?: { type: string; text?: string }[] };
      const description = data.content?.find((b) => b.type === "text")?.text?.trim() ?? "";
      return c.json({ description }, 200);
    } catch {
      return c.json({ error: "upstream" }, 502);
    }
  })

  // ---------- CAMERA / VIDEO LINKS ----------
  // Fetches a camera's stream for the page, because cameras seldom send the
  // headers a page needs to read their pictures. Only for cameras on this
  // computer or its own network (private addresses), and never on the hosted
  // deployment, so it cannot be used to reach anything else.
  .get("/stream-proxy", async (c) => {
    if (process.env.VERCEL) return c.json({ error: "not_available" }, 404);
    let target: URL;
    try { target = new URL(c.req.query("url") ?? ""); } catch { return c.json({ error: "bad_url" }, 400); }
    if (target.protocol !== "http:" && target.protocol !== "https:") return c.json({ error: "bad_url" }, 400);
    const h = target.hostname.toLowerCase();
    const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    const a = v4 ? Number(v4[1]) : -1;
    const b = v4 ? Number(v4[2]) : -1;
    const isPrivate =
      h === "localhost" || h.endsWith(".local") ||
      (v4 && (a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)));
    if (!isPrivate) return c.json({ error: "private_only" }, 403);
    try {
      const range = c.req.header("range");
      const upstream = await fetch(target.toString(), {
        headers: range ? { range } : undefined,
        signal: c.req.raw.signal,
      });
      if (!upstream.ok && upstream.status !== 206) return c.json({ error: "upstream" }, 502);
      const headers = new Headers();
      for (const k of ["content-type", "content-length", "content-range", "accept-ranges"]) {
        const val = upstream.headers.get(k);
        if (val) headers.set(k, val);
      }
      headers.set("cache-control", "no-store");
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch {
      return c.json({ error: "unreachable" }, 502);
    }
  })

  // ---------- MEDIA / BACKGROUNDS ----------
  // List all backgrounds (images/videos/colors) in the library.
  .get("/media", async (c) => {
    const all = await db.select().from(schema.media).orderBy(desc(schema.media.createdAt));
    // Pages rendered out of an imported deck belong to their presentation, not
    // to the library. Listing them would bury the operator's own backgrounds
    // under a page-per-slide of every deck ever imported, and offer each one
    // as a background for songs and scripture, which is never what is wanted.
    const rows = all.filter((m) => m.role !== "slide");
    // Refresh presigned GET URLs for S3-hosted media so previews never expire.
    const withUrls = await Promise.all(
      rows.map(async (m) => ({ ...m, url: await resolveMediaUrl(m.uri) })),
    );
    return c.json({ media: withUrls }, 200);
  })
  // Direct upload to LOCAL storage - the offline path used by the desktop app
  // (and any deployment without S3 creds). Files land in MEDIA_DIR (defaults
  // to ./media next to the process cwd; the Electron server points it at
  // userData/media) and are served back from /media/file/:name below.
  .post("/media/upload", async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) return c.json({ error: "no file" }, 400);
    const safe = (file.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
    const name = `${Date.now()}-${uuid().slice(0, 8)}-${safe}`;

    /**
     * With a bucket configured, put the file there from here rather than on
     * disk.
     *
     * The presigned route is still the better path for anything large - the
     * browser uploads straight to the bucket with no size ceiling - but it
     * requires a CORS rule on the bucket, and until someone adds one every
     * upload fails. Sending the bytes through the server needs no CORS at all,
     * because the browser is only ever talking to this origin. So the two are
     * complementary: presign when the bucket allows it, this when it does not.
     *
     * The ceiling here is the platform's request body limit (~4.5 MB on
     * Vercel), which is why this is the fallback and not the default.
     */
    if (s3Configured()) {
      const key = `backgrounds/${name}`;
      try {
        await s3Client().send(
          new PutObjectCommand({
            Bucket: S3_BUCKET,
            Key: key,
            Body: new Uint8Array(await file.arrayBuffer()),
            ContentType: file.type || "application/octet-stream",
          }),
          // Bounded, because an endpoint that never answers otherwise hangs
          // until the platform kills the request - and a killed request tells
          // the operator nothing, while this returns a sentence naming the
          // bucket. Generous enough for a real upload over a slow line.
          { abortSignal: AbortSignal.timeout(25_000) },
        );
      } catch (err) {
        // Logged as well as returned. The SDK's message is the only thing that
        // distinguishes a wrong key from an unreachable host from a name the
        // certificate does not cover, and a 502 in the access log says none of
        // them.
        console.error("[media] bucket upload failed", { key, error: err });
        const e = err as { name?: string; message?: string; $metadata?: { httpStatusCode?: number } };
        return c.json(
          {
            error: "the storage bucket rejected the upload",
            detail: e.message ?? String(err),
            // The same reading the storage probe gives, so the operator is not
            // told one thing at upload time and another when they go looking.
            hint: writeFailureHint(e.name, e.$metadata?.httpStatusCode),
          },
          502,
        );
      }
      const type = mediaKindFor(file.type);
      const id = uuid();
      const role = typeof body.role === "string" && body.role === "slide" ? "slide" : null;
      await db.insert(schema.media).values({
        id, type, uri: key, loop: 1, fit: "cover", role,
        // An upload arrives with no playback options of its own, so the column
        // default (silent) used to win regardless of the media defaults - the
        // "New videos play with sound" setting only ever reached media added
        // by URL. Anything that isn't a video is silent either way.
        muted: type === "video" ? await newVideoMuted() : 1,
      });
      const [row] = await db.select().from(schema.media).where(eq(schema.media.id, id));
      return c.json({ media: { ...row, url: await resolveMediaUrl(row!.uri) } }, 201);
    }

    try {
      await fsp.mkdir(mediaDir(), { recursive: true });
      await fsp.writeFile(nodePath.join(mediaDir(), name), new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      // The offline path needs somewhere to write. Serverless has nowhere, and
      // this is where an unconfigured deployment lands after presign fails.
      return c.json(
        {
          error: "local media storage is not writable",
          detail: (err as Error).message,
          hint: s3Configured()
            ? "MEDIA_DIR is not writable. On a read-only filesystem, uploads must go to object storage."
            : `Object storage is not configured (missing ${missingS3Vars().join(", ")}) and the local disk is not writable.`,
        },
        503,
      );
    }
    const mimeType = file.type || "";
    const type = mimeType.startsWith("video")
      ? "video"
      : mimeType.startsWith("audio")
        ? "audio"
        : "image";
    const id = uuid();
    // "slide" marks a deck page: stored and served like any other file, but
    // kept out of the library listing.
    const role = typeof body.role === "string" && body.role === "slide" ? "slide" : null;
    // fit: null explicitly - see above.
    await db.insert(schema.media).values({
      id, type, uri: `local:${name}`, loop: 1, fit: null, role,
      muted: type === "video" ? await newVideoMuted() : 1,
    });
    const [row] = await db.select().from(schema.media).where(eq(schema.media.id, id));
    return c.json({ media: { ...row, url: await resolveMediaUrl(row!.uri) } }, 201);
  })
  // Serve a locally stored background. Same-origin, so the operator preview,
  // projector window and stream overlay can all load it.
  .get("/media/file/:name", async (c) => {
    const name = nodePath.basename(c.req.param("name")); // no traversal
    const file = nodePath.join(mediaDir(), name);
    let size: number;
    try {
      size = (await fsp.stat(file)).size;
    } catch {
      return c.json({ error: "not found" }, 404);
    }
    const ext = nodePath.extname(name).toLowerCase();
    const mime: Record<string, string> = {
      ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
      ".webp": "image/webp", ".svg": "image/svg+xml", ".bmp": "image/bmp", ".avif": "image/avif",
      ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".m4v": "video/mp4",
      ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4",
      ".aac": "audio/aac", ".flac": "audio/flac",
    };
    const headers = {
      "Content-Type": mime[ext] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
    };
    /*
     * Byte ranges. A phone, an iPad, an Android TV and the tablet's own web view
     * will not start a video unless the server can answer "send me these bytes",
     * and a browser that can play it anyway wants to skip around without loading
     * the whole file first.
     *
     * The whole range asked for is sent, read from disk a piece at a time, so a
     * long service video never sits in memory and the player is never handed a
     * short answer it would have to come back for (some players do not, and the
     * picture simply stops).
     */
    const m = /^bytes=(\d*)-(\d*)$/.exec(c.req.header("range")?.trim() ?? "");
    let start = 0;
    let end = size - 1;
    let partial = false;
    if (m && (m[1] || m[2])) {
      if (m[1] === "") {
        start = Math.max(0, size - Number(m[2]));
      } else {
        start = Number(m[1]);
        end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      }
      if (start >= size || start > end) return c.body(null, 416, { "Content-Range": `bytes */${size}` });
      partial = true;
    }
    try {
      const fh = await fsp.open(file, "r");
      let pos = start;
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          const want = Math.min(512 * 1024, end - pos + 1);
          if (want <= 0) {
            await fh.close().catch(() => {});
            controller.close();
            return;
          }
          const buf = new Uint8Array(want);
          const { bytesRead } = await fh.read(buf, 0, want, pos);
          if (bytesRead === 0) {
            await fh.close().catch(() => {});
            controller.close();
            return;
          }
          pos += bytesRead;
          controller.enqueue(buf.subarray(0, bytesRead));
        },
        async cancel() {
          await fh.close().catch(() => {});
        },
      });
      return c.body(stream, partial ? 206 : 200, {
        ...headers,
        "Content-Length": String(end - start + 1),
        ...(partial ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
      });
    } catch {
      return c.json({ error: "not found" }, 404);
    }
  })
  // Presign an upload target on Tigris/S3. Client PUTs the file directly.
  .post("/media/presign", async (c) => {
    // The client falls back to local disk when this fails, which on a
    // serverless deployment fails again on a read-only filesystem - so an
    // unhelpful error here surfaces as an upload that just does not work.
    const missing = missingS3Vars();
    if (missing.length) {
      return c.json(
        {
          error: "object storage is not configured",
          missing,
          hint: "Set these in the deployment's environment. A hosted deployment has no writable disk, so uploads need a bucket (Cloudflare R2, Tigris or S3). The bucket also needs a CORS rule allowing PUT from this origin.",
        },
        503,
      );
    }
    const { filename, contentType } = await c.req.json<{ filename: string; contentType: string }>();
    const safe = (filename || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `backgrounds/${Date.now()}-${uuid().slice(0, 8)}-${safe}`;
    const url = await getSignedUrl(
      s3Client(),
      new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, ContentType: contentType }),
      { expiresIn: 600 },
    );
    return c.json({ url, key }, 200);
  })
  // Register a media record (from an uploaded S3 key OR a direct external URL).
  .post("/media", async (c) => {
    const body = await c.req.json<{
      type: "image" | "video" | "audio" | "color";
      uri: string; // s3 key, external url, or hex color
      loop?: boolean;
      fit?: "cover" | "contain" | "fill";
      /** Video only: true = plays silently (the usual "background" case). */
      muted?: boolean;
    }>();
    const id = uuid();
    await db.insert(schema.media).values({
      id,
      type: body.type,
      uri: body.uri,
      loop: body.loop === false ? 0 : 1,
      // Left unset unless the caller names one: an image shown as its own
      // slide and a photo used behind lyrics want opposite things, and only
      // the place it is being shown knows which this is (see resolveFit).
      fit: body.fit ?? null,
      // Unstated follows the media default rather than assuming silence.
      muted: body.muted === undefined ? (body.type === "video" ? await newVideoMuted() : 1) : body.muted ? 1 : 0,
    });
    const [row] = await db.select().from(schema.media).where(eq(schema.media.id, id));
    if (!row) return c.json({ error: "media not found after insert" }, 500);
    return c.json({ media: { ...row, url: await resolveMediaUrl(row.uri) } }, 201);
  })
  // Edit an existing item's playback (loop / fit / sound) without re-uploading.
  .put("/media/:id", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<{
      loop?: boolean; fit?: "cover" | "contain" | "fill"; muted?: boolean;
      colorFilter?: string | null;
      /** Which part of the Media tab it sits in: "flyer", "background" or a made category ("c:" + id). null = decided by what is on it. */
      role?: string | null;
    }>();
    const patch: Partial<typeof schema.media.$inferInsert> = {};
    if (body.role === "flyer" || body.role === "background" || body.role === null) patch.role = body.role;
    else if (typeof body.role === "string" && /^c:[a-z0-9-]{1,40}$/.test(body.role)) patch.role = body.role;
    if (body.loop !== undefined) patch.loop = body.loop ? 1 : 0;
    if (body.fit !== undefined) patch.fit = body.fit;
    if (body.muted !== undefined) patch.muted = body.muted ? 1 : 0;
    if (body.colorFilter !== undefined) patch.colorFilter = body.colorFilter;
    if (!Object.keys(patch).length) return c.json({ error: "nothing to change" }, 400);
    await db.update(schema.media).set(patch).where(eq(schema.media.id, id));
    const [row] = await db.select().from(schema.media).where(eq(schema.media.id, id));
    if (!row) return c.json({ error: "not found" }, 404);
    return c.json({ media: { ...row, url: await resolveMediaUrl(row.uri) } }, 200);
  })
  /**
   * Turn sound on (or off) for every video already in the library.
   *
   * The per-item toggle and the media default only ever reach one item, or
   * items added from now on - so a library built before the sound default
   * changed stays silent item by item, which reads as the setting not working.
   * One call fixes the whole library; it is deliberately explicit rather than
   * a migration, because silencing every background loop mid-service is
   * exactly what a well-meaning automatic backfill would do.
   */
  .post("/media/sound", async (c) => {
    const { muted } = await c.req.json<{ muted: boolean }>();
    await db
      .update(schema.media)
      .set({ muted: muted ? 1 : 0 })
      .where(eq(schema.media.type, "video"));
    const rows = await db.select().from(schema.media).where(eq(schema.media.type, "video"));
    return c.json({ ok: true, updated: rows.length }, 200);
  })
  .delete("/media/:id", async (c) => {
    const id = c.req.param("id");
    await db.delete(schema.media).where(eq(schema.media.id, id));
    return c.json({ ok: true }, 200);
  })

  // ---------- RECORDINGS ----------
  // A recording of the live output, saved beside the media library rather
  // than into it: it is an artefact of a service that already happened, not
  // something to pick as a background, so listing it among backgrounds would
  // only bury them.
  .post("/recordings/save", async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) return c.json({ error: "no file" }, 400);
    const dir = recordingsDir();
    await fsp.mkdir(dir, { recursive: true });
    const given = typeof body.name === "string" ? body.name : "";
    const safe = (given || file.name || "recording.webm").replace(/[^a-zA-Z0-9._-]/g, "_");
    const name = /\.webm$/i.test(safe) ? safe : `${safe}.webm`;
    await fsp.writeFile(nodePath.join(dir, name), new Uint8Array(await file.arrayBuffer()));
    return c.json({ name, folder: dir }, 201);
  })

  // ---------- LUTS (uploaded .cube 3D color-grading tables) ----------
  // List is deliberately light (no `cube` body) - the picker just needs
  // names; the actual table is fetched once a LUT is selected and parsed/
  // cached client-side, since re-parsing thousands of rows on every render
  // of a list nobody scrolls through would be wasted work.
  .get("/luts", async (c) => {
    const rows = await db
      .select({ id: schema.luts.id, name: schema.luts.name, createdAt: schema.luts.createdAt })
      .from(schema.luts)
      .orderBy(desc(schema.luts.createdAt));
    return c.json({ luts: rows }, 200);
  })
  .post("/luts/upload", async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) return c.json({ error: "no file" }, 400);
    const text = await file.text();
    // Cheap sanity check rather than a full parse - a real .cube always
    // declares its size, and this catches "wrong file entirely" without
    // needing the parser (which lives client-side) duplicated here.
    if (!/LUT_3D_SIZE/i.test(text)) {
      return c.json({ error: "That doesn't look like a .cube LUT file (no LUT_3D_SIZE found)." }, 400);
    }
    const id = uuid();
    const name = file.name.replace(/\.cube$/i, "") || "Untitled LUT";
    await db.insert(schema.luts).values({ id, name, cube: text });
    return c.json({ lut: { id, name } }, 201);
  })
  .get("/luts/:id", async (c) => {
    const [row] = await db.select().from(schema.luts).where(eq(schema.luts.id, c.req.param("id")));
    if (!row) return c.json({ error: "not found" }, 404);
    return c.json({ lut: row }, 200);
  })
  .delete("/luts/:id", async (c) => {
    await db.delete(schema.luts).where(eq(schema.luts.id, c.req.param("id")));
    return c.json({ ok: true }, 200);
  })

  // ---------- TRANSLATIONS (multi-language) ----------
  // Get all translations for a song (grouped by sectionId).
  .get("/songs/:id/translations", async (c) => {
    const songId = c.req.param("id");
    const secs = await db.select().from(schema.sections).where(eq(schema.sections.songId, songId));
    const secIds = new Set(secs.map((s) => s.id));
    const all = await db.select().from(schema.translations);
    const rows = all.filter((t) => secIds.has(t.sectionId));
    return c.json({ translations: rows }, 200);
  })
  // Upsert a translation for a section+lang.
  .put("/sections/:sectionId/translations/:lang", jsonBody(), async (c) => {
    const sectionId = c.req.param("sectionId");
    const lang = c.req.param("lang");
    const { lyrics, source } = await c.req.json<{ lyrics: string; source?: string }>();
    const existing = (await db.select().from(schema.translations)).find(
      (t) => t.sectionId === sectionId && t.lang === lang,
    );
    if (!lyrics?.trim()) {
      if (existing) await db.delete(schema.translations).where(eq(schema.translations.id, existing.id));
      return c.json({ ok: true, deleted: true }, 200);
    }
    if (existing) {
      await db
        .update(schema.translations)
        .set({ lyrics, source: source ?? "human" })
        .where(eq(schema.translations.id, existing.id));
      return c.json({ id: existing.id }, 200);
    }
    const id = uuid();
    await db.insert(schema.translations).values({ id, sectionId, lang, lyrics, source: source ?? "human" });
    return c.json({ id }, 201);
  })

  // ---------- LIVE SYNC (server) for streaming / OBS / NDI bridge ----------
  // Operator pushes the current live state; server keeps latest + fans out via SSE.
  .get("/live/state", async (c) => {
    const screen = screenParam(c.req.query("screen"));
    return c.json(
      { state: isServerlessRuntime() ? await readSnapshot(liveChannel(screen)) : getLiveState(screen) },
      200,
    );
  })
  .post("/live/state", async (c) => {
    const screen = screenParam(c.req.query("screen"));
    const state = await c.req.json<Record<string, unknown>>();
    // In-memory too even when serverless: within a single warm instance it
    // still serves the SSE feed, and it costs one assignment.
    setLiveState(state, screen);
    if (isServerlessRuntime()) await writeSnapshot(liveChannel(screen), state);
    return c.json({ ok: true }, 200);
  })
  // Server-Sent Events feed consumed by the browser-source / stream page.
  .get("/live/stream", (c) => {
    const screen = screenParam(c.req.query("screen"));
    return streamSSE(c, async (stream) => {
      // Send current state immediately so a fresh client is in sync.
      await stream.writeSSE({ event: "live", data: JSON.stringify(getLiveState(screen)) });
      const unsub = subscribeLive((s) => {
        stream.writeSSE({ event: "live", data: JSON.stringify(s) }).catch(() => {});
      }, screen);
      // Heartbeat keeps proxies from closing the connection.
      let alive = true;
      stream.onAbort(() => {
        alive = false;
        unsub();
      });
      while (alive) {
        await stream.sleep(15000);
        if (!alive) break;
        await stream.writeSSE({ event: "ping", data: String(Date.now()) });
      }
    });
  })

  // ---------- STAGE DISPLAY (operator -> worship team screen) ----------
  // Operator pushes the current + next slide + notes; /stage renders it.
  .get("/stage/state", async (c) =>
    c.json({ state: isServerlessRuntime() ? await readSnapshot("stage") : getStage() }, 200),
  )
  .post("/stage/state", async (c) => {
    const state = await c.req.json<Record<string, unknown>>();
    setStage(state);
    if (isServerlessRuntime()) await writeSnapshot("stage", state);
    return c.json({ ok: true }, 200);
  })
  .get("/stage/stream", (c) => {
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({ event: "stage", data: JSON.stringify(getStage()) });
      const unsub = subscribeStage((s) => {
        stream.writeSSE({ event: "stage", data: JSON.stringify(s) }).catch(() => {});
      });
      let alive = true;
      stream.onAbort(() => {
        alive = false;
        unsub();
      });
      while (alive) {
        await stream.sleep(15000);
        if (!alive) break;
        await stream.writeSSE({ event: "ping", data: String(Date.now()) });
      }
    });
  })

  // ---------- REMOTE CONTROL (phone/tablet -> operator) ----------
  // Remote POSTs a command; operator listens on the SSE feed and executes it.
  // Manual override still wins: the operator app is the single source of truth.
  // Tells the Remote page whether it must ask for a PIN before showing
  // controls. Never returns the PIN itself - only whether one is required.
  .get("/remote/auth", async (c) => {
    const { requirePin } = await remoteAuthConfig();
    return c.json({ requirePin }, 200);
  })
  // Exchange a PIN for permission to drive the service. Returns ok:false
  // rather than an error code so a wrong PIN is a normal UI state.
  .post("/remote/auth", async (c) => {
    const { pin } = await c.req.json<{ pin?: string }>();
    const cfg = await remoteAuthConfig();
    if (!cfg.requirePin) return c.json({ ok: true }, 200);
    return c.json({ ok: !!cfg.pin && pin === cfg.pin }, 200);
  })
  // The pairing code for "use my phone as the microphone", for a phone that has
  // the PIN. Behind the PIN like every other thing the remote can do, because
  // whoever holds the code can speak into the auto-follow microphone.
  .post("/remote/phone-mic", async (c) => {
    const { pin } = await c.req.json<{ pin?: string }>().catch(() => ({ pin: undefined }));
    const auth = await remoteAuthConfig();
    if (auth.requirePin && (!auth.pin || pin !== auth.pin)) return c.json({ ok: false, room: null }, 401);
    const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
    let cfg: { autoFollowPhoneMic?: boolean; autoFollowPhoneMicRoom?: string | null } = {};
    try {
      cfg = row ? JSON.parse(row.config) : {};
    } catch {
      /* unreadable settings: nothing is on offer */
    }
    const room = cfg.autoFollowPhoneMic && typeof cfg.autoFollowPhoneMicRoom === "string" ? cfg.autoFollowPhoneMicRoom : null;
    return c.json({ ok: true, room }, 200);
  })
  .post("/remote/command", async (c) => {
    const cmd = await c.req.json<{
      action: string;
      index?: number;
      pin?: string;
      songId?: string;
      ref?: string;
      versionId?: string;
      presentationId?: string;
      mediaId?: string;
    }>();
    if (!cmd?.action) return c.json({ error: "no action" }, 400);
    // The server listens on 0.0.0.0 so phones on the Wi-Fi can reach it, which
    // also means an unauthenticated command endpoint would let anyone on the
    // network blank the screen mid-service. Every command carries the PIN.
    const cfg = await remoteAuthConfig();
    if (cfg.requirePin && (!cfg.pin || cmd.pin !== cfg.pin)) {
      return c.json({ error: "unauthorized" }, 401);
    }
    const command = {
      action: cmd.action,
      index: cmd.index,
      songId: cmd.songId,
      ref: cmd.ref,
      versionId: cmd.versionId,
      presentationId: cmd.presentationId,
      mediaId: cmd.mediaId,
    };
    sendRemote(command);
    if (isServerlessRuntime()) {
      await appendRemoteCommand(command);
      void pruneRemoteCommands();
    }
    return c.json({ ok: true }, 200);
  })
  .get("/remote/stream", (c) => {
    return streamSSE(c, async (stream) => {
      const unsub = subscribeRemote((cmd) => {
        stream.writeSSE({ event: "command", data: JSON.stringify(cmd) }).catch(() => {});
      });
      let alive = true;
      stream.onAbort(() => {
        alive = false;
        unsub();
      });
      while (alive) {
        await stream.sleep(15000);
        if (!alive) break;
        await stream.writeSSE({ event: "ping", data: String(Date.now()) });
      }
    });
  })

  /**
   * Every live channel a page wants, on ONE connection.
   *
   * A browser keeps at most six connections open to one address, and every
   * window of the desktop app shares them. The operator window held three
   * feeds (its screen, the visuals mix, the remote) and the projector three
   * more, so plugging in a second screen - which opens the projector - used
   * all six, and every request after that waited forever: a song clicked in
   * the library stayed on "Loading song...". Here a page asks for all of its
   * channels at once (?ch=live&ch=live:vfx-mix&ch=remote&ch=stage), and the
   * desktop app shares even that one between its windows (web/lib/realtime-hub.ts).
   *
   * Each message is event "m" with {ch, d}: the channel and its state (or, for
   * "remote", the command). State channels start with their current state.
   */
  .get("/events", (c) => {
    const wanted = [...new Set(c.req.queries("ch") ?? [])].slice(0, 32);
    return streamSSE(c, async (stream) => {
      const send = (ch: string, d: unknown) => stream.writeSSE({ event: "m", data: JSON.stringify({ ch, d }) }).catch(() => {});
      const unsubs: (() => void)[] = [];
      for (const ch of wanted) {
        if (ch === "remote") {
          unsubs.push(subscribeRemote((cmd) => void send(ch, cmd)));
        } else if (ch === "stage") {
          await send(ch, getStage());
          unsubs.push(subscribeStage((st) => void send(ch, st)));
        } else if (ch === "live" || ch.startsWith("live:")) {
          const screen = ch === "live" ? "main" : screenParam(ch.slice("live:".length));
          if (liveChannel(screen) !== ch) continue; // not a channel name this server makes
          await send(ch, getLiveState(screen));
          unsubs.push(subscribeLive((st) => void send(ch, st), screen));
        }
      }
      let alive = true;
      stream.onAbort(() => {
        alive = false;
        for (const u of unsubs) u();
      });
      while (alive) {
        await stream.sleep(15000);
        if (!alive) break;
        await stream.writeSSE({ event: "ping", data: String(Date.now()) });
      }
    });
  })

  /**
   * Whether uploads can work here, without having to attempt one to find out.
   * Reports only which variable names are absent - never a value, an endpoint
   * or a bucket - so it is safe on a public deployment.
   */
  .get("/media/storage", async (c) => {
    const missing = missingS3Vars();
    const state = {
      objectStorage: missing.length ? "unconfigured" : "configured",
      missing,
      // Enough to spot a wrong account id or the wrong addressing style at a
      // glance. Host and bucket only - never a key, never a secret.
      endpointHost: s3EndpointHost(),
      bucket: process.env.S3_BUCKET ?? null,
      addressing: s3UsesPathStyle() ? "path" : "virtual-hosted",
    };

    /**
     * ?check=1 actually writes, because nothing short of writing proves a
     * token may write.
     *
     * "Configured" only ever meant four variables are present. It cannot tell
     * a correct setup from a read-only token, a bucket the token is not scoped
     * to, or an account id that does not match - all of which arrive as the
     * same "Access Denied" at the end of an upload, long after the operator
     * has stopped thinking about credentials. This puts the answer one request
     * away from whoever is configuring it.
     */
    if (c.req.query("check") === undefined || missing.length) return c.json(state, 200);

    const key = `.vifug-write-test-${uuid().slice(0, 8)}`;
    try {
      await s3Client().send(
        new PutObjectCommand({
          Bucket: S3_BUCKET,
          Key: key,
          Body: new Uint8Array([0]),
          ContentType: "application/octet-stream",
        }),
        { abortSignal: AbortSignal.timeout(20_000) },
      );
    } catch (err) {
      const e = err as { name?: string; message?: string; $metadata?: { httpStatusCode?: number } };
      return c.json(
        {
          ...state,
          canWrite: false,
          code: e.name ?? "Error",
          status: e.$metadata?.httpStatusCode ?? null,
          detail: e.message ?? String(err),
          hint: writeFailureHint(e.name, e.$metadata?.httpStatusCode),
        },
        200,
      );
    }

    // Best effort: a stray zero-byte probe object is untidy, not harmful, and
    // a token allowed to write but not delete should still report success.
    try {
      await s3Client().send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key }));
    } catch {
      /* ignore */
    }
    return c.json({ ...state, canWrite: true }, 200);
  })

  // ---------- LONG-POLL TRANSPORT (serverless / over the internet) ----------
  /**
   * Which transport the client should use for the three channels.
   *
   * SSE needs one process holding every connection. Serverless has none, so a
   * stream opened there is attached to whichever instance answered and sees
   * nothing the operator does on another - which is precisely why the remote
   * worked on the same Wi-Fi and not over the internet. Long-poll is the
   * transport that survives that, and the client asks rather than guesses so
   * the desktop and Bun builds keep using SSE unchanged.
   */
  .get("/realtime", (c) =>
    c.json({ transport: isServerlessRuntime() ? "poll" : "sse", holdMs: HOLD_MS }, 200),
  )
  /**
   * Hold the request open until the snapshot's rev passes the caller's, or
   * until HOLD_MS. Returning 204 on no-change lets the client re-poll straight
   * away with no payload, so an idle service costs one small request every
   * HOLD_MS per surface rather than a busy loop.
   */
  .get("/live/poll", async (c) => {
    const since = Number(c.req.query("rev") ?? -1);
    const state = await holdForSnapshot(liveChannel(screenParam(c.req.query("screen"))), since);
    return state ? c.json({ state }, 200) : c.body(null, 204);
  })
  .get("/stage/poll", async (c) => {
    const since = Number(c.req.query("rev") ?? -1);
    const state = await holdForSnapshot("stage", since);
    return state ? c.json({ state }, 200) : c.body(null, 204);
  })
  /**
   * Commands after `seq`. A caller with no seq gets the current head and no
   * backlog: joining should not replay a service's worth of "next" presses.
   */
  .get("/remote/poll", async (c) => {
    const raw = c.req.query("seq");
    if (raw === undefined) return c.json({ commands: [], seq: await latestRemoteSeq() }, 200);
    const after = Number(raw);
    const deadline = Date.now() + HOLD_MS;
    for (;;) {
      const batch = await readRemoteCommandsAfter(after);
      if (batch.commands.length) return c.json(batch, 200);
      if (Date.now() >= deadline) return c.json({ commands: [], seq: after }, 200);
      await sleep(POLL_INTERVAL_MS);
    }
  })

  // ---------- AI AUTO-FOLLOW (Deepgram) ----------
  // Returns a short-lived config for the client to open a Deepgram live WS.
  // Key stays server-side; we hand the browser a temporary token when possible.
  .get("/autofollow/config", async (c) => {
    // Server env key wins; otherwise use the key saved in app Settings → AI.
    let key = process.env.DEEPGRAM_API_KEY;
    let language = "en";
    // Always read settings: env key wins for the key, but the language always
    // comes from app Settings → AI.
    const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
    if (row) {
      try {
        const cfg = JSON.parse(row.config) as { deepgramApiKey?: string | null; autoFollowLang?: string | null };
        if (!key) key = cfg.deepgramApiKey?.trim() || undefined;
        if (cfg.autoFollowLang) language = cfg.autoFollowLang;
      } catch { /* ignore malformed config */ }
    }
    if (!key) return c.json({ enabled: false, reason: "no_key" }, 200);
    // A language picked for the on-device engine that Deepgram's list does not
    // offer (Yoruba, Hausa...): auto-detect rather than ask for one it lacks.
    if (!DEEPGRAM_LANGS.has(language)) language = "multi";
    // Deepgram's auto language detection ("multi") requires nova-3; single
    // languages run on nova-2 (broadest per-language coverage).
    const model = language === "multi" ? "nova-3" : "nova-2";
    return c.json({ enabled: true, key, model, language, provider: "deepgram" }, 200);
  })

  // ---------- LIBRARY RESET (first-run "start empty") ----------
  // Wipes the song library only. Backgrounds, themes, fonts and settings are
  // left alone - someone choosing "build my own" still wants their look.
  // Presentations are kept too: they aren't part of the bundled hymn set.
  .post("/library/clear", async (c) => {
    await db.delete(schema.arrangementItems);
    await db.delete(schema.arrangements);
    await db.delete(schema.translations);
    await db.delete(schema.sections);
    await db.delete(schema.playlistItems);
    await db.delete(schema.songs);
    return c.json({ ok: true }, 200);
  })

  /**
   * A small library of public-domain songs for a Vifug that is not being used
   * for worship (see web/lib/app-mode.ts). Idempotent: a title already in the
   * library is left alone, so choosing the mode twice, or after adding one of
   * these by hand, never doubles anything.
   */
  .post("/songs/starter-pack", async (c) => {
    const existing = await db.select({ title: schema.songs.title }).from(schema.songs);
    const have = new Set(existing.map((s) => s.title.trim().toLowerCase()));
    let added = 0;
    for (const s of publicDomainSongs) {
      if (have.has(s.title.trim().toLowerCase())) continue;
      const sections = parseStructure(s.raw, s.title);
      if (!sections.length) continue;
      await createSongWithSections({
        title: s.title,
        authors: s.authors,
        copyright: "Public domain",
        tags: ["public-domain", "starter"],
        sections,
        source: "starter",
      });
      added++;
    }
    return c.json({ added, total: publicDomainSongs.length }, 200);
  })

  // ---------- SETTINGS (single row) ----------
  .get("/settings", async (c) => {
    let [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
    if (!row) {
      const def = defaultSettings();
      await db.insert(schema.settings).values({ id: "app", config: JSON.stringify(def) });
      [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
    }
    const config = JSON.parse(row!.config) as Record<string, unknown>;

    /**
     * Make sure a PIN exists before handing Settings something to display.
     *
     * remoteAuthConfig() creates one on first read, but only /remote/auth and
     * /remote/command ever called it - so an operator who opened Settings
     * before any phone had connected saw an empty PIN and no way to produce
     * one, on the panel whose whole job is to show it. Ordered after the
     * defaults insert on purpose: remoteAuthConfig writes a config of its own
     * when no row exists, which would leave the settings row holding nothing
     * but a remote block.
     *
     * Costs an extra round trip only on the read that generates it; once a PIN
     * is stored this is the same single query it always was, which matters
     * because the projector and stream pages poll this every four seconds.
     */
    const remote = (config.remote ?? {}) as { requirePin?: boolean; pin?: string | null };
    if (remote.requirePin !== false && !remote.pin) {
      await remoteAuthConfig();
      const [fresh] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
      if (fresh) return c.json({ config: JSON.parse(fresh.config) }, 200);
    }
    return c.json({ config }, 200);
  })
  .put("/settings", async (c) => {
    const body = await c.req.json<{ config: Record<string, unknown> }>();
    const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
    const config = JSON.stringify(body.config ?? {});
    if (!row) await db.insert(schema.settings).values({ id: "app", config });
    else await db.update(schema.settings).set({ config }).where(eq(schema.settings.id, "app"));
    return c.json({ ok: true }, 200);
  })

  // ---------- IMPORT ANOTHER LIBRARY (desktop app only) ----------
  // Takes a path on this machine, so it answers only to the desktop app's own
  // main process: it sets a one-time token in the environment the embedded
  // server shares with it, and nothing on the network can know that token.
  // On a hosted server the variable is never set and this always refuses.
  .post("/library/merge", async (c) => {
    const token = process.env.VIFUG_IMPORT_TOKEN;
    if (!token || c.req.header("x-vifug-import-token") !== token) {
      return c.json({ error: "Importing a library is done from the desktop app." }, 403);
    }
    const body = await c.req.json<{ path?: string }>();
    if (!body.path) return c.json({ error: "No library was chosen." }, 400);
    try {
      const { mergeLibrary } = await import("./lib/library-merge");
      return c.json({ ok: true, result: await mergeLibrary(body.path) }, 200);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : "The library could not be read." }, 500);
    }
  })

  // ---------- PLAYLISTS ----------
  .get("/playlists", async (c) => {
    const rows = await db.select().from(schema.playlists).orderBy(desc(schema.playlists.createdAt));
    return c.json({ playlists: rows }, 200);
  })
  .post("/playlists", async (c) => {
    const body = await c.req.json<{ name?: string; serviceDate?: string }>();
    const id = uuid();
    await db.insert(schema.playlists).values({
      id,
      name: body.name?.trim() || "Untitled Service",
      serviceDate: body.serviceDate ?? null,
      createdAt: nowIso(),
    });
    return c.json({ id }, 201);
  })
  .get("/playlists/:id", async (c) => {
    const id = c.req.param("id");
    const [pl] = await db.select().from(schema.playlists).where(eq(schema.playlists.id, id));
    if (!pl) return c.json({ error: "not found" }, 404);
    const items = await db
      .select()
      .from(schema.playlistItems)
      .where(eq(schema.playlistItems.playlistId, id))
      .orderBy(asc(schema.playlistItems.orderIndex));
    return c.json({ playlist: pl, items }, 200);
  })
  // Replace the full ordered item list. Accepts rich items (song/scripture/
  // blank/header). Back-compat: a `songIds` array is treated as song items.
  .put("/playlists/:id/items", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<{
      songIds?: string[];
      items?: {
        itemType: string;
        songId?: string | null;
        scriptureRef?: string | null;
        scriptureVersion?: string | null;
        label?: string | null;
      }[];
    }>();
    await db.delete(schema.playlistItems).where(eq(schema.playlistItems.playlistId, id));

    const rows =
      body.items?.map((it, i) => ({
        id: uuid(),
        playlistId: id,
        itemType: it.itemType || "song",
        songId: it.songId ?? null,
        scriptureRef: it.scriptureRef ?? null,
        scriptureVersion: it.scriptureVersion ?? null,
        label: it.label ?? null,
        orderIndex: i,
      })) ??
      body.songIds?.map((songId, i) => ({
        id: uuid(),
        playlistId: id,
        itemType: "song",
        songId,
        scriptureRef: null,
        scriptureVersion: null,
        label: null,
        orderIndex: i,
      })) ??
      [];

    if (rows.length) await db.insert(schema.playlistItems).values(rows);
    return c.json({ ok: true }, 200);
  })
  // Rename / re-date a service plan.
  .patch("/playlists/:id", jsonBody(), async (c) => {
    const id = c.req.param("id");
    const body = await c.req.json<{ name?: string; serviceDate?: string | null }>();
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name.trim() || "Untitled Service";
    if (body.serviceDate !== undefined) patch.serviceDate = body.serviceDate;
    if (Object.keys(patch).length) {
      await db.update(schema.playlists).set(patch).where(eq(schema.playlists.id, id));
    }
    return c.json({ ok: true }, 200);
  })
  // Delete a service plan and its items.
  .delete("/playlists/:id", async (c) => {
    const id = c.req.param("id");
    await db.delete(schema.playlistItems).where(eq(schema.playlistItems.playlistId, id));
    await db.delete(schema.playlists).where(eq(schema.playlists.id, id));
    return c.json({ ok: true }, 200);
  });

/**
 * Resolve a media `uri` to a usable browser URL.
 * - hex color (e.g. "#112233") → returned as-is (the client treats it as a color)
 * - external http(s) URL → returned as-is
 * - anything else is treated as an S3 key → presigned GET URL (7-day expiry)
 */
/** Directory for locally stored background media (offline / desktop mode). */
function mediaDir(): string {
  /**
   * cwd through a structural cast, not the ambient type.
   *
   * packages/mobile imports AppType from this package, so this file is also
   * compiled under Expo's tsconfig - where `process` is React Native's
   * { env: ProcessEnv } with no cwd. That is why `bun run typecheck` fails on
   * the mobile package on a clean checkout, and it has nothing to do with
   * mobile: it is this line, seen through a different tsconfig. Same value at
   * runtime either way.
   */
  const cwd = (process as unknown as { cwd?: () => string }).cwd?.() ?? ".";
  return process.env.MEDIA_DIR || nodePath.join(cwd, "media");
}

/**
 * Where recordings of the live output go - a sibling of the media folder
 * (Documents/Vifug/Recordings next to .../Media), so both sit together
 * somewhere the operator can actually find them in Explorer.
 */
function recordingsDir(): string {
  return nodePath.join(nodePath.dirname(mediaDir()), "Recordings");
}

async function resolveMediaUrl(uri: string): Promise<string> {
  if (!uri) return "";
  if (uri.startsWith("#") || uri.startsWith("http://") || uri.startsWith("https://")) return uri;
  // A file that ships inside the app itself (public/backgrounds/...): already a
  // URL on this origin, and not an object-storage key to be signed.
  if (uri.startsWith("/") && !uri.startsWith("//")) return uri;
  // Locally stored file → same-origin API route (works in every window).
  if (uri.startsWith("local:")) return `/api/media/file/${encodeURIComponent(uri.slice(6))}`;
  // An S3 key with no bucket configured cannot be signed; returning the raw
  // key lets the listing render with a broken image rather than 500 the whole
  // media library over one row.
  if (!s3Configured()) return uri;
  try {
    return await getSignedUrl(s3Client(), new GetObjectCommand({ Bucket: S3_BUCKET, Key: uri }), {
      expiresIn: 60 * 60 * 24 * 7,
    });
  } catch {
    return uri;
  }
}

/**
 * Remote-control PIN state, read fresh from settings on every command so
 * changing it in Settings takes effect immediately - no restart, and any
 * phone still holding the old PIN is locked out at once.
 *
 * A PIN is generated on first read rather than at install time, so existing
 * installs upgrading into this get one automatically instead of silently
 * staying open to the whole network.
 */
async function remoteAuthConfig(): Promise<{ requirePin: boolean; pin: string | null }> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, "app"));
  let cfg: Record<string, unknown> = {};
  try {
    cfg = row ? (JSON.parse(row.config) as Record<string, unknown>) : {};
  } catch {
    /* malformed config - fall through to defaults, which lock the remote */
  }
  const remote = (cfg.remote ?? {}) as { requirePin?: boolean; pin?: string | null };
  const requirePin = remote.requirePin !== false;
  let pin = remote.pin ?? null;
  if (requirePin && !pin) {
    pin = String(Math.floor(1000 + Math.random() * 9000));
    const next = { ...cfg, remote: { requirePin: true, pin } };
    const config = JSON.stringify(next);
    if (row) await db.update(schema.settings).set({ config }).where(eq(schema.settings.id, "app"));
    else await db.insert(schema.settings).values({ id: "app", config });
  }
  return { requirePin, pin };
}

function defaultSettings() {
  return {
    activeThemeId: null as string | null,
    linesPerSlide: 2,
    paginatorMode: "fixed" as const,
    songDisplayLang: null as string | null,
    dualLanguage: false,
    secondaryLang: null as string | null,
    autoFollow: false,
    deepgramApiKey: null as string | null,
    geniusToken: null as string | null,
    autoFollowLang: "en" as string | null,
    autoFollowThreshold: 0.34,
    autoFollowLookahead: 3,
    ndi: { enabled: false, sourceName: "Vifug", frameRate: 30 },
    advanceGoesLive: true,
    bibleLangs: {} as Record<string, boolean>,
    lyricTheme: null as Record<string, unknown> | null,
    bibleTheme: null as Record<string, unknown> | null,
    presentationTheme: null as Record<string, unknown> | null,
    output: { displayId: null as number | null, resolution: "auto", autoProjector: true },
    ui: { language: "en" },
    announcement: { enabled: false, text: "", speed: 22, bgColor: null as string | null, textColor: null as string | null, position: "bottom" as "bottom" | "top" },
    mediaDefaults: { fit: "cover" as const, videoSound: true },
    // The companion Remote can drive the service from any phone on the Wi-Fi.
    // Locked by default: the embedded server listens on 0.0.0.0, so without a
    // PIN anyone on the same network could take over mid-service.
    remote: { requirePin: true, pin: null as string | null },
    // Microphone used by Auto-Follow (and any future audio feature). null =
    // the system default input.
    // Microphone used by Auto-Follow, and the speakers/interface every sound
    // the app makes plays out of. null on either = the system default device.
    audio: {
      inputDeviceId: null as string | null,
      inputLabel: null as string | null,
      outputDeviceId: null as string | null,
      outputLabel: null as string | null,
      /** Master mute for everything the app plays out loud. */
      outputMuted: false,
    },
    // Stream/browser-source output geometry and encoding hints. Read by the
    // /stream page and shown in the guide for matching OBS to the app.
    stream: {
      canvas: "1920x1080",
      fps: 30,
      bitrateKbps: 4500,
      encoder: "x264" as "x264" | "nvenc" | "qsv" | "amf" | "videotoolbox",
    },
    // Operator keyboard shortcuts (action -> KeyboardEvent.key). Empty object
    // = use the built-in defaults in DEFAULT_SHORTCUTS.
    shortcuts: {} as Record<string, string[]>,
    // Cleared once the welcome dialog has been answered on this install.
    firstRun: true,
  };
}

export type AppType = typeof app;
export default app;
