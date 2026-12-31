/**
 * Vifug - free, offline-first live presentation software.
 * Created by Victor Abah.
 */
import {
  app, BrowserWindow, ipcMain, dialog, Notification, screen, shell, Menu, desktopCapturer, session, webContents, systemPreferences,
} from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import { startEmbeddedServer } from "./server";
import { lanAddresses, lanAddressDetails, firewallState, allowThroughFirewall } from "./network";
import { startBeacon, stopBeacon } from "./beacon";
import { ndiStatus, ndiStart, ndiStop, ndiRebind } from "./ndi";
import { streamStart, streamChunk, streamStop, streamStatus, onStreamState, type StreamStartOptions, type StreamChannel } from "./stream";
import { tvDiscover, tvCastStart, tvCastChunk, tvCastStop, tvCastStatus, onTvCastState, type TvCastOptions } from "./tvcast";
import { findEasyWorshipLibraries, readEasyWorshipLibrary } from "./easyworship";
import { selfUpdateSupport, downloadUpdate, installUpdateAndRestart } from "./updater";
import { beginStartupLog, logStartup, logStartupError, startupLogPath } from "./startup-log";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Must run before 'ready': Electron's default getName() - and therefore the
// whole userData path - is keyed off this. The app was originally shipped as
// "Vifug Lyrics" and is now just "Vifug"; migrateLegacyUserData() below
// carries an existing install's database and media across from either older
// name so nobody's library appears to vanish on the upgrade that renames it.
app.setName("Vifug");

const isDev = !app.isPackaged && process.env.NODE_ENV !== "production";
const WEB_DEV_URL = process.env.WEBSITE_URL ?? "http://localhost:3000";
const WEB_DIST = path.join(__dirname, "../web-dist");

let baseUrl = WEB_DEV_URL;
let win: BrowserWindow | null;
/**
 * One projector window per output screen, keyed by screen id.
 *
 * "main" is the screen every install has and the one everything that predates
 * multiple screens still means: NDI captures it, recording falls back to it,
 * and the operator's projector toggle drives it. The extra screens an operator
 * adds in Settings get a window each, on a monitor each, showing their own
 * live state - the stage screen on a timer while the auditorium has the words.
 */
const MAIN_SCREEN = "main";
const projectors = new Map<string, BrowserWindow>();

/**
 * Whether each projector's next close is the operator's own doing - Esc,
 * Alt+F4, the window manager - rather than the app closing it on request.
 *
 * The operator window auto-opens the projector whenever a second screen is
 * present, so it has to be able to tell those apart: a close it did not ask
 * for is an instruction to stay closed, not a state to correct.
 */
const closedByUser = new Map<string, boolean>();

/** The live window for a screen, or null once it has closed. */
function projectorFor(screenId: string): BrowserWindow | null {
  const w = projectors.get(screenId);
  if (!w || w.isDestroyed()) return null;
  return w;
}

/**
 * The main screen's window, under the name the rest of this file has always
 * used for it. NDI and recording capture this one and only this one.
 */
function mainProjector(): BrowserWindow | null {
  return projectorFor(MAIN_SCREEN);
}

function loadRoute(target: BrowserWindow, route: string) {
  // Hash routing: the web app uses wouter's useHashLocation so routes live
  // after the '#'. Root is "/#/", projector is "/#/projector".
  target.loadURL(`${baseUrl}/#${route}`);
}

/** Documents/Vifug/Media - the user-visible library folder. */
function mediaFolder(): string {
  /*
   * Documents is the right home for this - the operator can browse, add and
   * back up files in Explorer without opening the app. But it is not always
   * reachable: OneDrive's Known Folder Move can point Documents at a synced
   * folder that is offline, a corporate profile can redirect it to a network
   * share that is not mounted, and getPath itself can throw. That used to take
   * the whole launch down, because the very next thing the app did was mkdir
   * it. A media folder inside userData is a worse place to keep files and a
   * far better outcome than an app that will not open.
   */
  try {
    return path.join(app.getPath("documents"), "Vifug", "Media");
  } catch {
    return path.join(app.getPath("userData"), "Media");
  }
}

/**
 * Media used to live in userData/media, invisible to the user, and later
 * under Documents/"Vifug Lyrics"/Media before the app's name shortened to
 * "Vifug". Move any files from either old location into today's folder on
 * first launch after upgrading; the DB stores bare filenames (`local:<name>`),
 * so the records keep resolving regardless of which folder they end up in.
 */
async function migrateLegacyMedia(target: string) {
  const legacySources = [
    path.join(app.getPath("userData"), "media"),
    path.join(app.getPath("documents"), "Vifug Lyrics", "Media"),
  ];
  for (const legacy of legacySources) {
    if (!fsSync.existsSync(legacy) || legacy === target) continue;
    for (const name of await fs.readdir(legacy)) {
      const to = path.join(target, name);
      if (fsSync.existsSync(to)) continue;
      await fs.rename(path.join(legacy, name), to).catch(() => {});
    }
  }
}

/**
 * Copy an existing profile's database (and legacy media, if not already
 * moved to Documents) from an older userData path this app has answered to
 * before - "@template/desktop" (the scaffold's original, never-renamed
 * package name) and "Vifug Lyrics" (this app's own name before it shortened
 * to "Vifug") - to the current, properly-branded one. Runs once, on the
 * first launch after whichever rename applies.
 *
 * Checked by the DATABASE FILE, not the folder: by the time this runs,
 * Electron has already created the new userData directory itself (session
 * partition, "Local State", etc.), so testing for the folder's existence
 * would treat every fresh profile as "already migrated" and silently skip
 * real migrations - which is exactly what shipped once. For the same reason,
 * a whole-directory rename onto the new path would fail (destination already
 * exists and is non-empty), so this copies just the two things that matter
 * rather than attempting one.
 */
async function migrateLegacyUserData(newUserData: string) {
  const newDbFile = path.join(newUserData, "vifug.db");
  if (fsSync.existsSync(newDbFile)) return; // already migrated, or a genuinely new database of its own

  const oldCandidates = [
    path.join(app.getPath("appData"), "Vifug Lyrics"),
    path.join(app.getPath("appData"), "@template", "desktop"),
  ];
  for (const oldUserData of oldCandidates) {
    if (!fsSync.existsSync(oldUserData)) continue; // nothing here to migrate - try the next candidate

    await fs.mkdir(newUserData, { recursive: true });
    const oldDbFile = path.join(oldUserData, "vifug.db");
    if (fsSync.existsSync(oldDbFile)) await fs.copyFile(oldDbFile, newDbFile);

    const oldMedia = path.join(oldUserData, "media");
    const newMedia = path.join(newUserData, "media");
    if (fsSync.existsSync(oldMedia) && !fsSync.existsSync(newMedia)) {
      await fs.cp(oldMedia, newMedia, { recursive: true }).catch(() => {});
    }
    if (fsSync.existsSync(newDbFile)) return; // migrated from this candidate - done
  }
}

/** The live database path, remembered so backup/restore can reach it. */
function dbPath(): string {
  return path.join(app.getPath("userData"), "vifug.db");
}

async function ensureProductionServer() {
  if (isDev) return;
  const userData = app.getPath("userData");
  await migrateLegacyUserData(userData);
  const dbFile = dbPath();
  if (!fsSync.existsSync(dbFile)) {
    // First run: install the bundled, pre-seeded library database.
    const seed = path.join(process.resourcesPath, "seed.db");
    if (fsSync.existsSync(seed)) await fs.copyFile(seed, dbFile);
  }
  let media = mediaFolder();
  try {
    await fs.mkdir(media, { recursive: true });
  } catch (err) {
    // Documents exists as a path but cannot be written to - offline OneDrive,
    // a disconnected redirect, a permissions rule. Same reasoning as above.
    logStartupError("creating the media folder", err);
    media = path.join(app.getPath("userData"), "Media");
    logStartup(`falling back to media folder ${media}`);
    await fs.mkdir(media, { recursive: true });
  }
  logStartup(`media folder ${media}`);
  await migrateLegacyMedia(media).catch((err) => logStartupError("migrating legacy media", err));
  logStartup("starting the embedded server");
  const port = await startEmbeddedServer(WEB_DIST, dbFile, media, {
    onBound: (b) => logStartup(`server listening on ${b.hostname}:${b.port}`),
    onAttemptFailed: (a, err) =>
      logStartupError(`binding ${a.hostname}:${a.port || "auto"}`, err),
  });
  baseUrl = `http://127.0.0.1:${port}`;
  // Lets the Vifug Receiver on another computer find this one.
  startBeacon(port, app.getVersion());
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#0a0a0c",
    title: "Vifug",
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // Links that open in a new tab (target="_blank") - e.g. the Help menu's
  // links to the landing-page guides - should open in the system browser,
  // not a bare chromeless Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  // The operator window IS Vifug: closing it quits, on every platform, so
  // nothing is left on a projector or a stage monitor with no way to drive it.
  // (A Mac would otherwise keep the app, and its output windows, running.)
  win.on("closed", () => {
    win = null;
    app.quit();
  });
  /*
   * A window that opens on a blank page is the same silent failure wearing a
   * frame - the server answered on the port, or did not, and either way the
   * operator is looking at nothing with no idea why. Retried once, because the
   * very first request can land in the moment between the listener binding and
   * the handler being ready; a second failure is real and gets said out loud.
   */
  let retriedLoad = false;
  win.webContents.on("did-fail-load", (_e, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted, usually our own navigation */) return;
    logStartup(`page failed to load (${code} ${description}) ${url}`);
    if (!retriedLoad) {
      retriedLoad = true;
      setTimeout(() => win && !win.isDestroyed() && loadRoute(win, "/"), 600);
      return;
    }
    /*
     * showMessageBox, not showErrorBox.
     *
     * showErrorBox is synchronous: it blocks the main thread for as long as it
     * is up. That is fine for the fatal case below, which quits immediately
     * afterwards, but here the app lives on - and a blocked main thread also
     * stops answering the single-instance handshake, so every later
     * double-click hangs instead of focusing this window. Measured exactly
     * that while testing: a second launch sat there for twenty seconds and
     * never returned.
     */
    const opts: Electron.MessageBoxOptions = {
      type: "error",
      title: "Vifug could not load",
      message: "Vifug started but its own page would not load.",
      detail:
        `${description}\n\nAddress: ${url}\n` +
        `A log of this launch is at:\n${startupLogPath()}\n\n` +
        "This is almost always antivirus or a VPN blocking Vifug's local " +
        "connection. Allowing Vifug through, then restarting it, fixes it.",
      buttons: ["OK"],
    };
    void (win && !win.isDestroyed()
      ? dialog.showMessageBox(win, opts)
      : dialog.showMessageBox(opts));
  });

  loadRoute(win, "/");
}

// --- Application menu (File / Edit / View / Window / Help) ---
// Sends an action name to the renderer, which owns the actual UI state
// (opening the New Song editor, Import modal, Settings, etc.) - mirrors the
// existing deep-link pattern rather than main.ts reaching into app state.
function sendMenuAction(action: string) {
  win?.webContents.send("menu:action", action);
}

/*
 * The add-on apps: VLyrics (songs a few words at a time), VTheme (Vifug Studio:
 * themes, lyric looks and styled songs) and Vlume (live visuals). Each is the
 * same app on the same local server - so the same library and the same screens
 * - opened at its own page in a window of its own.
 *
 * They reach here three ways: from inside Vifug (the top bar, the Window
 * menu), from a launch flag (`Vifug --vlyrics`, `--vtheme`, `--vlume`, or the
 * older `--studio`; the taskbar and Dock menus use these), or as an installed
 * add-on. An add-on installer is this same app built with its own name and
 * icon and `vifugAddon` in its package.json. It still calls itself "Vifug"
 * (setName above), so it shares Vifug's library folder and its single-instance
 * lock: with Vifug running, launching the add-on just opens that window in
 * Vifug; without it, the add-on runs Vifug's server itself and shows only its
 * own window.
 */
type AddonId = "vlyrics" | "vtheme" | "vlume";
const ADDONS: Record<AddonId, { title: string; route: string; width: number; height: number }> = {
  vlyrics: { title: "VLyrics", route: "/vlyrics", width: 1280, height: 820 },
  vtheme: { title: "VTheme - Vifug Studio", route: "/vtheme", width: 1440, height: 920 },
  vlume: { title: "Vlume", route: "/vlume", width: 1440, height: 920 },
};
const isAddonId = (v: unknown): v is AddonId => typeof v === "string" && v in ADDONS;

/** The add-on this build is, when it was built as one (see electron-builder). */
const BUILT_AS: AddonId | null = (() => {
  try {
    const pkg = JSON.parse(fsSync.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8")) as { vifugAddon?: unknown };
    return isAddonId(pkg.vifugAddon) ? pkg.vifugAddon : null;
  } catch {
    return null;
  }
})();

/** Which add-on a launch asks for: a flag on the command line, else what this build is. */
function addonWanted(argv: readonly string[], data?: unknown): AddonId | null {
  const fromData = (data as { addon?: unknown } | null | undefined)?.addon;
  if (isAddonId(fromData)) return fromData;
  if (argv.includes("--studio")) return "vtheme";
  for (const a of argv) {
    const m = /^--(?:app=)?(vlyrics|vtheme|vlume)$/.exec(a);
    if (m) return m[1] as AddonId;
  }
  return null;
}

const addonWins = new Map<AddonId, BrowserWindow>();

/** Projector open/closed news, for the operator window and any add-on window (Vlume opens outputs too). */
function sendProjectorState(state: Record<string, unknown>) {
  for (const w of [win, ...addonWins.values()]) {
    if (w && !w.isDestroyed()) w.webContents.send("projector:state", state);
  }
}

function openAddonWindow(id: AddonId) {
  const open = addonWins.get(id);
  if (open && !open.isDestroyed()) {
    if (open.isMinimized()) open.restore();
    open.show();
    open.focus();
    return;
  }
  const a = ADDONS[id];
  const w = new BrowserWindow({
    width: a.width,
    height: a.height,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0a0a0c",
    title: a.title,
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  loadRoute(w, a.route);
  addonWins.set(id, w);
  w.on("closed", () => {
    addonWins.delete(id);
    // Opened on its own (an add-on, or its shortcut) and nothing else is open:
    // closing it is closing Vifug.
    if (!win && !addonWins.size) app.quit();
  });
}

function openStudioWindow() {
  openAddonWindow("vtheme");
}

ipcMain.handle("studio:open", () => {
  openStudioWindow();
});

ipcMain.handle("addon:open", (_e, id: unknown) => {
  if (isAddonId(id)) openAddonWindow(id);
});

/*
 * Which add-ons this Vifug has. Chosen in the Windows installer (written to
 * addons-choice.json beside Vifug.exe, see build/installer.nsh), on first run
 * elsewhere, and in Settings → Add-ons later; kept in the app's settings, which
 * report it here so the Window menu and the taskbar / Dock menu show only those.
 */
let enabledAddons: Record<AddonId, boolean> = { vlyrics: true, vtheme: true, vlume: true };

ipcMain.handle("addons:install-choice", () => {
  try {
    const raw = JSON.parse(fsSync.readFileSync(path.join(path.dirname(process.execPath), "addons-choice.json"), "utf8")) as Record<string, unknown>;
    const out: Partial<Record<AddonId, boolean>> = {};
    for (const id of Object.keys(ADDONS) as AddonId[]) if (typeof raw[id] === "boolean") out[id] = raw[id] as boolean;
    return Object.keys(out).length ? out : null;
  } catch {
    return null; // not chosen in an installer: a Mac, Linux, an update, or an older installer
  }
});

ipcMain.handle("addons:set", (_e, on: unknown) => {
  if (!on || typeof on !== "object") return;
  const next = { ...enabledAddons };
  for (const id of Object.keys(ADDONS) as AddonId[]) {
    const v = (on as Record<string, unknown>)[id];
    if (typeof v === "boolean") next[id] = v;
  }
  const first = !addonsReported;
  addonsReported = true;
  if ((Object.keys(next) as AddonId[]).every((id) => next[id] === enabledAddons[id])) return;
  enabledAddons = next;
  buildAppMenu();
  addStudioShortcuts();
  // Changed in Settings › Add-ons (not just reported at start-up): the
  // Start-menu icons the installer made follow it.
  if (!first) syncAddonStartIcons();
});

let addonsReported = false;

/** Start-menu icons for the add-ons (Windows, Vifug's own install): see build/installer.nsh. */
const START_ICONS: Record<AddonId, { name: string; flag: string }> = {
  vlyrics: { name: "Vifug VLyrics", flag: "--vlyrics" },
  vtheme: { name: "Vifug Studio", flag: "--studio" },
  vlume: { name: "Vifug Vlume", flag: "--vlume" },
};

function syncAddonStartIcons() {
  if (process.platform !== "win32" || !app.isPackaged || BUILT_AS || !process.env.APPDATA) return;
  const dir = path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs");
  for (const id of Object.keys(START_ICONS) as AddonId[]) {
    const file = path.join(dir, `${START_ICONS[id].name}.lnk`);
    try {
      if (enabledAddons[id]) {
        shell.writeShortcutLink(file, "create", { target: process.execPath, args: START_ICONS[id].flag, icon: process.execPath, iconIndex: 0 });
      } else if (fsSync.existsSync(file)) {
        fsSync.unlinkSync(file);
      }
    } catch {
      /* best effort: the menus inside Vifug follow the choice either way */
    }
  }
}

/*
 * .vtheme and .vsong files opened with Vifug - double-clicked in Explorer or a
 * file manager (they arrive on the command line), or in Finder (open-file,
 * which can come before the app is ready). Each is read and handed to the
 * operator window, which adds it to the library and offers what to do with it.
 */
const pendingDesignFiles: string[] = [];

function designFilesIn(argv: readonly string[]): string[] {
  return argv.filter((a) => /\.(vtheme|vsong)$/i.test(a) && fsSync.existsSync(a));
}

async function deliverDesignFiles() {
  if (!pendingDesignFiles.length || !baseUrl) return;
  if (!win || win.isDestroyed()) {
    createWindow();
  }
  const target = win!;
  const send = async () => {
    while (pendingDesignFiles.length) {
      const file = pendingDesignFiles.shift()!;
      try {
        const text = await fs.readFile(file, "utf8");
        target.webContents.send("design:open", { name: path.basename(file), text });
      } catch (err) {
        logStartupError(`could not read ${file}`, err);
      }
    }
    if (target.isMinimized()) target.restore();
    target.focus();
  };
  if (target.webContents.isLoading()) target.webContents.once("did-finish-load", () => setTimeout(() => void send(), 800));
  else await send();
}

app.on("open-file", (e, file) => {
  e.preventDefault();
  if (!/\.(vtheme|vsong)$/i.test(file)) return;
  pendingDesignFiles.push(file);
  if (app.isReady()) void deliverDesignFiles();
});

function buildAppMenu() {
  const isMac = process.platform === "darwin";
  const cmdOrCtrl = "CmdOrCtrl";

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "File",
      submenu: [
        { label: "New Song", accelerator: `${cmdOrCtrl}+N`, click: () => sendMenuAction("new-song") },
        { label: "Import…", accelerator: `${cmdOrCtrl}+I`, click: () => sendMenuAction("import") },
        { type: "separator" },
        { label: "Settings…", accelerator: `${cmdOrCtrl}+,`, click: () => sendMenuAction("settings") },
        { type: "separator" },
        isMac ? { role: "close" } : { label: "Quit", accelerator: `${cmdOrCtrl}+Q`, click: () => app.quit() },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "Media",
      submenu: [
        { label: "Media Library", accelerator: `${cmdOrCtrl}+M`, click: () => sendMenuAction("media") },
        { label: "Add Media…", click: () => sendMenuAction("media-add") },
        { type: "separator" },
        { label: "Screen / Window Capture…", click: () => sendMenuAction("capture") },
        { type: "separator" },
        { label: "Open Media Folder", click: () => shell.openPath(mediaFolder()) },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Window",
      submenu: [
        // Every output window in one place, the multiview first.
        {
          label: "Multiview",
          submenu: [
            {
              label: "Open in This Window",
              accelerator: `${cmdOrCtrl}+Shift+M`,
              click: () => sendMenuAction("multiview"),
            },
            { type: "separator" },
            ...serializeDisplays().map((d) => ({
              label: `Send to ${d.label}${d.isPrimary ? " (main)" : ""} - ${d.size.width}x${d.size.height}`,
              click: () => {
                openOutputWindow({ multiview: true, displayId: d.id, fullscreen: true });
              },
            })),
            { type: "separator" },
            {
              label: "Close Multiview Window",
              click: () => {
                projectorFor(MULTIVIEW_WINDOW)?.close();
                projectors.delete(MULTIVIEW_WINDOW);
              },
            },
          ],
        },
        // No accelerator: F9 already toggles it inside the app, and a menu key
        // as well would toggle it twice.
        { label: "Projector On / Off", click: () => sendMenuAction("projector") },
        {
          label: "Stage Display on a Monitor",
          click: () => {
            openOutputWindow({ stage: true, fullscreen: true });
          },
        },
        { label: "Cast to a TV or Device…", click: () => sendMenuAction("cast") },
        { type: "separator" },
        // The add-ons this Vifug has (Settings → Add-ons).
        ...(enabledAddons.vtheme
          ? [{ label: "VTheme (Vifug Studio)", accelerator: `${cmdOrCtrl}+Shift+D`, click: () => openStudioWindow() }]
          : []),
        ...(enabledAddons.vlyrics ? [{ label: "VLyrics", click: () => openAddonWindow("vlyrics") }] : []),
        ...(enabledAddons.vlume ? [{ label: "Vlume Visuals", click: () => openAddonWindow("vlume") }] : []),
        { type: "separator" },
        { role: "minimize" },
        { role: "close" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Guide",
          click: () => shell.openExternal("https://www.vifug.com/guide"),
        },
        {
          label: "Set Up AI Auto-Follow (Deepgram)",
          click: () => shell.openExternal("https://www.vifug.com/deepgram-api-key"),
        },
        {
          label: "Streaming and NDI Setup",
          click: () => shell.openExternal("https://www.vifug.com/guide#streaming"),
        },
        {
          label: "FAQ",
          click: () => shell.openExternal("https://www.vifug.com/#faq"),
        },
        { type: "separator" },
        {
          label: "Report a Bug or Contact Us",
          click: () => shell.openExternal("https://www.vifug.com/contact"),
        },
        { type: "separator" },
        { label: "Check for Updates…", click: () => sendMenuAction("check-updates") },
        { label: "About Vifug", click: () => sendMenuAction("about") },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// --- Reaching this machine from a phone or tablet on the same network. ---
ipcMain.handle("network:lan-ips", () => lanAddresses());
ipcMain.handle("network:lan-details", () => lanAddressDetails());
ipcMain.handle("network:firewall-status", () => firewallState());
ipcMain.handle("network:firewall-allow", () => allowThroughFirewall(app.getPath("exe")));

// --- Projector / second-monitor output ---
function serializeDisplays() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: d.label || `Display ${i + 1}`,
    bounds: d.bounds,
    size: d.size,
    scaleFactor: d.scaleFactor,
    isPrimary: d.id === primary.id,
    internal: (d as unknown as { internal?: boolean }).internal ?? false,
  }));
}

ipcMain.handle("displays:list", () => serializeDisplays());

// Live display detection - a monitor plugged/unplugged mid-service should
// show up (or drop out) in the Projector picker without an app restart.
/*
 * A window is never granted a capture of its own sound. The Media meter once
 * did that for links, but a captured window's audio is rerouted through a
 * second path to the speakers, and YouTube and Facebook streams came out
 * distorted. With no handler, getDisplayMedia is simply refused.
 */
// Mute a window's own sound - the mixer's Media mute for a link whose player cannot be told.
// A link page (an Instagram or TikTok live stream, or any page that refuses
// to be shown in a frame) is shown in a <webview>: a browser view of its own.
// Whatever it loads gets nothing of the app: no preload, no Node, its own
// sandbox, only web addresses, and its pop-ups open in the real browser.
app.on("web-contents-created", (_e, contents) => {
  contents.on("will-attach-webview", (ev, prefs, params) => {
    delete (prefs as { preload?: string }).preload;
    prefs.nodeIntegration = false;
    prefs.nodeIntegrationInSubFrames = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    if (!/^https?:\/\//i.test(params.src ?? "")) ev.preventDefault();
  });
  if (contents.getType() === "webview") {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: "deny" };
    });
  }
});

ipcMain.handle("audio:own-muted", (e, muted: boolean) => {
  e.sender.setAudioMuted(!!muted);
  return true;
});

/*
 * The output's sound, handed to the operator window.
 *
 * The window that is heard - the projector, or the recording surface when no
 * projector is open - plays videos and YouTube itself, and a YouTube player
 * cannot be sent to another speaker or into the stream from inside its page.
 * The operator window records that window's sound instead (tab capture of its
 * WebContents, iframes and all) and plays it on the speaker chosen in the
 * Audio Mixer, and the stream and recordings mix it in.
 *
 * Capturing a window takes its sound away from the room (Chromium mutes the
 * tab while it is captured, whatever the constraints say), so the operator
 * window must play it back; if the capture fails nothing is taken away and
 * the window goes on playing it itself. A window muted for the Audio Mixer
 * (setAudioMuted) is still captured at full level, so its mute travels with
 * the answer and the operator window applies it.
 */
function audibleOutputWindow(): BrowserWindow | null {
  const p = mainProjector();
  if (p && !p.isDestroyed()) return p;
  if (recordingWin && !recordingWin.isDestroyed()) return recordingWin;
  return null;
}
ipcMain.handle("output-sound:which", () => {
  const w = audibleOutputWindow();
  return w ? { key: w.webContents.id, muted: w.webContents.isAudioMuted() } : null;
});
ipcMain.handle("output-sound:source", (e) => {
  const w = audibleOutputWindow();
  if (!w) return null;
  try {
    return { key: w.webContents.id, id: w.webContents.getMediaSourceId(e.sender) };
  } catch {
    return null;
  }
});

// Registered from app.whenReady() below: the `screen` module throws if
// touched before Electron's 'ready' event fires.
function watchDisplays() {
  const broadcastDisplays = () => {
    win?.webContents.send("displays:changed", serializeDisplays());
    // The Window > Multiview menu lists the monitors by name.
    buildAppMenu();
  };
  screen.on("display-added", broadcastDisplays);
  screen.on("display-removed", broadcastDisplays);
  screen.on("display-metrics-changed", broadcastDisplays);
}

/**
 * Which display an extra screen should land on when the operator has not
 * pinned one: any monitor that is not the primary and is not already showing
 * another projector, so adding a second screen with three monitors plugged in
 * does the obvious thing instead of stacking two windows on one display.
 */
/*
 * The stage display's window is keyed by something no screen id can be.
 *
 * Screen ids come from screenIdFrom(), which only ever produces
 * [a-z0-9-] - so a church that adds an extra screen and calls it "Stage
 * display" gets the id "stage-display" and still cannot collide with this.
 */
const STAGE_WINDOW = "!stage";
/** The multiview window, keyed the same way so no screen id can collide. */
const MULTIVIEW_WINDOW = "!multiview";

function pickDisplay(screenId: string, displayId?: number) {
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  const pinned = displays.find((d) => d.id === displayId);
  if (pinned) return pinned;
  const taken = new Set<number>();
  for (const [id, w] of projectors) {
    if (id === screenId || w.isDestroyed()) continue;
    taken.add(screen.getDisplayMatching(w.getBounds()).id);
  }
  return (
    displays.find((d) => d.id !== primary.id && !taken.has(d.id)) ??
    displays.find((d) => d.id !== primary.id) ??
    primary
  );
}

type OpenOutputOpts = { displayId?: number; fullscreen?: boolean; screenId?: string; stage?: boolean; multiview?: boolean };

ipcMain.handle("projector:open", (_e, opts: OpenOutputOpts) => openOutputWindow(opts));

/*
 * Open (or move) an output window: a projector screen, the stage display or
 * the multiview. Named so the Window menu can call it as well as the renderer.
 */
function openOutputWindow(opts: OpenOutputOpts) {
  {
    // The confidence monitor is a window like any other here - same display
    // picking, same fullscreen dance, same Esc - and differs only in the
    // route it loads and the key it is remembered under.
    const isStage = !!opts?.stage;
    const isMultiview = !!opts?.multiview;
    const screenId = isMultiview ? MULTIVIEW_WINDOW : isStage ? STAGE_WINDOW : opts?.screenId || MAIN_SCREEN;
    const target = pickDisplay(screenId, opts?.displayId);
    const wantFullscreen = opts?.fullscreen ?? true;
    const existing = projectorFor(screenId);

    if (existing) {
      // A fullscreen window ignores setBounds - drop out of fullscreen first,
      // move to the target display, show it THERE, then restore fullscreen.
      // setFullScreen on a hidden/other-display window fullscreens the wrong
      // monitor on Windows, so the order is: position → show → fullscreen.
      if (existing.isFullScreen()) existing.setFullScreen(false);
      existing.setBounds(target.bounds);
      existing.show();
      if (wantFullscreen) existing.setFullScreen(true);
      existing.focus();
      if (screenId === MAIN_SCREEN) ndiRebind(existing);
      sendProjectorState({ open: true, displayId: target.id, screenId });
      return { ok: true, displayId: target.id, screenId };
    }

    // Do NOT pass fullscreen:true to the constructor: on Windows the window can
    // fullscreen onto the primary display before the x/y bounds are applied.
    // Create hidden on the target display, then fullscreen + show once ready.
    const projectorWin = new BrowserWindow({
      x: target.bounds.x,
      y: target.bounds.y,
      width: target.bounds.width,
      height: target.bounds.height,
      show: false,
      frame: false,
      backgroundColor: "#000000",
      title: screenId === MAIN_SCREEN ? "Vifug Projector" : `Vifug Projector - ${screenId}`,
      autoHideMenuBar: true,
      skipTaskbar: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.mjs"),
        webviewTag: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    projectors.set(screenId, projectorWin);
    let shown = false;
    const reveal = () => {
      if (projectorWin.isDestroyed()) return;
      if (shown) return;
      shown = true;
      // Order matters on Windows: position on the target display, make the
      // window visible THERE, and only then fullscreen it. Fullscreening a
      // hidden window snaps it to the primary display.
      projectorWin.setBounds(target.bounds);
      projectorWin.show();
      projectorWin.setBounds(target.bounds);
      if (wantFullscreen) projectorWin.setFullScreen(true);
      projectorWin.moveTop();
    };
    projectorWin.once("ready-to-show", reveal);
    // Safety net: some GPU/driver combos never emit ready-to-show.
    setTimeout(reveal, 2000);
    // Esc closes the projection (reliable even for a frameless fullscreen window,
    // where the renderer keydown can be swallowed).
    //
    // `dismissed` travels with the state message because the operator side
    // auto-opens the projector whenever a second screen is present. Without it,
    // Esc closed the window, the renderer saw "not open", and auto-open put it
    // straight back - so Esc appeared to do nothing at all.
    closedByUser.set(screenId, true);
    projectorWin.webContents.on("before-input-event", (_e2, input) => {
      if (input.type === "keyDown" && input.key === "Escape") {
        if (!projectorWin.isDestroyed()) projectorWin.close();
      }
    });
    // Each screen's window loads its own live state; "main" keeps the bare
    // route it has always had so an older bookmark or window still resolves.
    loadRoute(
      projectorWin,
      isMultiview
        ? "/multiview"
        : isStage
        ? "/stage"
        : screenId === MAIN_SCREEN
          ? "/projector"
          : `/projector?screen=${encodeURIComponent(screenId)}`,
    );
    projectorWin.on("closed", () => {
      if (projectors.get(screenId) === projectorWin) projectors.delete(screenId);
      if (screenId === MAIN_SCREEN) ndiRebind(null);
      sendProjectorState({
        open: false,
        screenId,
        dismissed: closedByUser.get(screenId) ?? true,
      });
    });
    // Once the projector is up, point any running NDI sender at it.
    if (screenId === MAIN_SCREEN) {
      projectorWin.webContents.on("did-finish-load", () => ndiRebind(mainProjector()));
    }
    sendProjectorState({ open: true, displayId: target.id, screenId });
    return { ok: true, displayId: target.id, screenId };
  }
}

ipcMain.handle("projector:close", (_e, opts?: { dismissed?: boolean; screenId?: string }) => {
  // The operator page closing it already knows it did, so the default is not a
  // dismissal. The projector window's own Esc handler passes dismissed:true,
  // because from the operator page's point of view that close came out of
  // nowhere and must not be auto-corrected.
  const screenId = opts?.screenId || MAIN_SCREEN;
  closedByUser.set(screenId, opts?.dismissed ?? false);
  projectorFor(screenId)?.close();
  projectors.delete(screenId);
  if (screenId === MAIN_SCREEN) ndiRebind(null);
  return { ok: true };
});

ipcMain.handle("projector:status", (_e, opts?: { screenId?: string }) => ({
  open: !!projectorFor(opts?.screenId || MAIN_SCREEN),
  // Every screen with a window up, so the operator UI can show at a glance
  // which of its screens are actually on a monitor.
  screens: [...projectors.keys()].filter((id) => projectorFor(id)),
}));

// --- NDI output (native, optional) ---
// The projector window is the capture source, so NDI mirrors exactly what the
// second monitor shows. If the projector isn't open yet, the sender waits and
// picks it up on the next projector:open.
ipcMain.handle("ndi:status", () => ndiStatus());
ipcMain.handle("ndi:start", (_e, opts: { sourceName: string; frameRate: number }) =>
  ndiStart(mainProjector(), opts, ndiSourceWindow),
);

/**
 * The window NDI renders when there is no projector to capture.
 *
 * Offscreen, so it paints without a monitor to put it on - which is the whole
 * point: a church sending its output to a switcher over the network should
 * not have to plug a second screen into the laptop to make NDI produce a
 * picture. 1920x1080 because that is what the receiving end expects; the
 * projector route lays out in percentages, so it composes the same as it
 * would on a real screen.
 */
function ndiSourceWindow(): BrowserWindow {
  const w = new BrowserWindow({
    show: false,
    width: 1920,
    height: 1080,
    backgroundColor: "#000000",
    webPreferences: {
      offscreen: true,
      preload: path.join(__dirname, "preload.mjs"),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Offscreen windows are background windows as far as Chromium is
      // concerned, and a throttled one paints a few frames a minute.
      backgroundThrottling: false,
    },
  });
  loadRoute(w, "/projector");
  return w;
}
ipcMain.handle("ndi:stop", () => ndiStop());

// --- Screen / window capture ---
// Only enumerates sources and hands back their ids; the actual stream is
// acquired in the renderer that will display it (a MediaStream can't be passed
// across windows), so the projector grabs its own feed from the same id.
// EasyWorship library: found on this computer and read here, so the import is one click.
ipcMain.handle("easyworship:find", () => findEasyWorshipLibraries());
ipcMain.handle("easyworship:read", (_e, dir: string) => readEasyWorshipLibrary(dir));
ipcMain.handle("capture:sources", async () => {
  const sources = await desktopCapturer.getSources({
    types: ["screen", "window"],
    thumbnailSize: { width: 320, height: 180 },
  });
  return sources.map((s) => ({
    id: s.id,
    name: s.name,
    kind: s.id.startsWith("screen:") ? "screen" : "window",
    thumbnail: s.thumbnail.toDataURL(),
  }));
});

/**
 * A full-resolution surface to record.
 *
 * The projector window is the only place the live output exists at its real
 * size, so recording used to refuse unless one was open. That is a poor
 * trade: an operator running a single screen, or streaming only to OBS, has
 * something live and every reason to record it. When no projector is open
 * this stands one up at 1080p just past the right-hand edge of the desktop -
 * present and composited (so it can be captured) but not on any screen
 * anyone is looking at - and tears it down when the recording stops.
 */
const RECORDING_WINDOW_TITLE = "Vifug Recording Surface";
let recordingWin: BrowserWindow | null = null;

/*
 * Recording and streaming both capture this surface and either can stop
 * first, so it is counted: the window only closes when the last user lets go.
 */
let recordingSurfaceUsers = 0;

/**
 * Just past the right-hand edge of EVERY display, not only the primary one.
 * With a projector plugged in to the right of the main screen, "past the
 * primary" is on the projector - where an off-screen surface is neither off
 * screen nor safe from showing through.
 */
function beyondAllDisplays(): { x: number; y: number } {
  const all = screen.getAllDisplays();
  const right = Math.max(...all.map((d) => d.bounds.x + d.bounds.width));
  const top = Math.min(...all.map((d) => d.bounds.y));
  return { x: right + 40, y: top };
}

ipcMain.handle("recorder:surface", async (_e, size?: { width?: number; height?: number }, forceOwn?: boolean) => {
  // Streaming above 1080p asks for a bigger surface, so the picture is drawn
  // at that size rather than stretched up to it. Recording asks for nothing
  // and gets 1080p, as before.
  const wantW = Math.min(7680, Math.max(1280, Math.round(size?.width ?? 1920)));
  const wantH = Math.min(4320, Math.max(720, Math.round(size?.height ?? 1080)));
  // Normally the projector itself is what gets captured. If the renderer found
  // it could not be (forceOwn), the recording gets a surface of its own showing
  // the same live picture, the way it does when no projector is open at all.
  if (mainProjector() && !forceOwn) {
    return { title: "Vifug Projector", temporary: false };
  }
  recordingSurfaceUsers++;
  if (recordingWin && !recordingWin.isDestroyed()) {
    // Grow, never shrink: something else may already be capturing it.
    const [w, h] = recordingWin.getSize();
    if (wantW > (w ?? 0) || wantH > (h ?? 0)) recordingWin.setSize(Math.max(w ?? 0, wantW), Math.max(h ?? 0, wantH));
    return { title: RECORDING_WINDOW_TITLE, temporary: true };
  }

  recordingWin = new BrowserWindow({
    width: wantW,
    height: wantH,
    // Windows and Linux allow a window bigger than the screen; macOS needs
    // to be told. Where the system still clamps it, the stream is scaled up.
    enableLargerThanScreen: true,
    // Just off the right edge: still inside the desktop's coordinate space, so
    // the compositor keeps drawing it and desktopCapturer can see it, but not
    // over anything the operator is using.
    ...beyondAllDisplays(),
    frame: false,
    show: true,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: "#000000",
    title: RECORDING_WINDOW_TITLE,
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  recordingWin.setMenuBarVisibility(false);
  loadRoute(recordingWin, "/projector");
  recordingWin.on("closed", () => { recordingWin = null; });

  // Give it a moment to paint, or the first frames of the recording are black.
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    recordingWin?.webContents.once("did-finish-load", () => setTimeout(done, 600));
    setTimeout(done, 2500); // safety net if did-finish-load never fires
  });
  return { title: RECORDING_WINDOW_TITLE, temporary: true };
});

ipcMain.handle("recorder:release", () => {
  recordingSurfaceUsers = Math.max(0, recordingSurfaceUsers - 1);
  if (recordingSurfaceUsers > 0) return { ok: true };
  if (recordingWin && !recordingWin.isDestroyed()) recordingWin.close();
  recordingWin = null;
  return { ok: true };
});

/*
 * The picture for the online audience, when it differs from the room's.
 *
 * With "lower third over the camera" chosen, the stream cannot capture the
 * projector: that is the room's picture, full-screen words and all. It gets
 * a window of its own showing /broadcast - the camera with the words as a
 * lower third - parked off-screen like the recording surface.
 */
const BROADCAST_WINDOW_TITLE = "Vifug Broadcast Surface";
let broadcastWin: BrowserWindow | null = null;

ipcMain.handle("broadcast:surface", async (_e, size?: { width?: number; height?: number }) => {
  const wantW = Math.min(7680, Math.max(1280, Math.round(size?.width ?? 1920)));
  const wantH = Math.min(4320, Math.max(720, Math.round(size?.height ?? 1080)));
  if (broadcastWin && !broadcastWin.isDestroyed()) {
    broadcastWin.setSize(wantW, wantH);
    return { title: BROADCAST_WINDOW_TITLE, temporary: true };
  }
  broadcastWin = new BrowserWindow({
    width: wantW,
    height: wantH,
    enableLargerThanScreen: true,
    ...beyondAllDisplays(),
    frame: false,
    show: true,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: "#000000",
    title: BROADCAST_WINDOW_TITLE,
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  broadcastWin.setMenuBarVisibility(false);
  loadRoute(broadcastWin, "/broadcast");
  // The page sets its own title; keep ours, which is how the capture finds it.
  broadcastWin.on("page-title-updated", (e) => e.preventDefault());
  broadcastWin.on("closed", () => { broadcastWin = null; });
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    // Longer than the recording surface: the camera has to open as well.
    broadcastWin?.webContents.once("did-finish-load", () => setTimeout(done, 1500));
    setTimeout(done, 4000);
  });
  return { title: BROADCAST_WINDOW_TITLE, temporary: true };
});

ipcMain.handle("broadcast:release", () => {
  if (broadcastWin && !broadcastWin.isDestroyed()) broadcastWin.close();
  broadcastWin = null;
  return { ok: true };
});

/*
 * The upright 9:16 picture for Instagram and TikTok (/portrait): the camera
 * following the person, the words laid out for a narrow screen. Parked
 * off-screen like the broadcast surface and captured by the "portrait" stream.
 */
const PORTRAIT_WINDOW_TITLE = "Vifug Portrait Surface";
let portraitWin: BrowserWindow | null = null;

ipcMain.handle("portrait:surface", async (_e, size?: { width?: number; height?: number }) => {
  const wantW = Math.min(4320, Math.max(360, Math.round(size?.width ?? 720)));
  const wantH = Math.min(7680, Math.max(640, Math.round(size?.height ?? 1280)));
  if (portraitWin && !portraitWin.isDestroyed()) {
    portraitWin.setSize(wantW, wantH);
    return { title: PORTRAIT_WINDOW_TITLE, temporary: true };
  }
  portraitWin = new BrowserWindow({
    width: wantW,
    height: wantH,
    enableLargerThanScreen: true,
    ...beyondAllDisplays(),
    frame: false,
    show: true,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: "#000000",
    title: PORTRAIT_WINDOW_TITLE,
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  portraitWin.setMenuBarVisibility(false);
  loadRoute(portraitWin, "/portrait");
  portraitWin.on("page-title-updated", (e) => e.preventDefault());
  portraitWin.on("closed", () => { portraitWin = null; });
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    portraitWin?.webContents.once("did-finish-load", () => setTimeout(done, 1500));
    setTimeout(done, 4000);
  });
  return { title: PORTRAIT_WINDOW_TITLE, temporary: true };
});

ipcMain.handle("portrait:release", () => {
  if (portraitWin && !portraitWin.isDestroyed()) portraitWin.close();
  portraitWin = null;
  return { ok: true };
});

// ---- Live streaming (RTMP via ffmpeg, see stream.ts) ----
onStreamState((state) => {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send("stream:state", state);
  }
});
ipcMain.handle("stream:status", () => streamStatus());
ipcMain.handle("stream:start", (_e, opts: StreamStartOptions) => streamStart(opts));
ipcMain.handle("stream:stop", (_e, channel?: StreamChannel) => streamStop(channel));
// send, not invoke: several chunks a second, and nothing to answer.
ipcMain.on("stream:chunk", (_e, data: ArrayBuffer, channel?: StreamChannel) => streamChunk(data, channel));
// ---- Casting the live screen to a smart TV (DLNA, see tvcast.ts) ----
onTvCastState((state) => {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send("tvcast:state", state);
  }
});
ipcMain.handle("tvcast:discover", () => tvDiscover());
ipcMain.handle("tvcast:status", () => tvCastStatus());
ipcMain.handle("tvcast:start", (_e, opts: TvCastOptions) => tvCastStart(opts));
ipcMain.handle("tvcast:stop", () => tvCastStop());
ipcMain.on("tvcast:chunk", (_e, data: ArrayBuffer) => tvCastChunk(data));
/*
 * Closing Vifug takes everything it is showing off every screen.
 *
 * Before this, closing the operator window left the projector, extra screens,
 * stage display and multiview windows up with the last slide still on the
 * wall - the app only quit once every window was gone, and on a Mac not even
 * then. Screens reached over the network (tablets, phones, TVs, the Vifug
 * Receiver, a browser projector page) kept the last frame too, because the
 * server simply stopped talking to them.
 *
 * So the first quit is held for a moment: the output windows on this
 * computer are closed at once, every screen on the network is sent a black
 * frame, then the quit goes ahead. Never longer than about two seconds, even
 * when nothing answers.
 */
let screensCleared = false;

const BLANK_FRAME = {
  status: "blank",
  sourceLines: [],
  translationLines: [],
  sectionLabel: "",
  songTitle: "",
  slideId: null,
  slideIndex: 0,
  slideCount: 0,
  origin: "vifug-shutdown",
};

async function blankNetworkScreens() {
  if (!baseUrl.startsWith("http://127.0.0.1")) return;
  const signal = AbortSignal.timeout(1800);
  const post = (url: string, body: unknown) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    }).catch(() => {});
  let screenIds: string[] = [];
  try {
    const res = await fetch(`${baseUrl}/api/settings`, { signal });
    const data = (await res.json()) as { config?: { screens?: { id?: string }[] } };
    screenIds = (data.config?.screens ?? [])
      .map((sc) => sc.id ?? "")
      .filter((id) => id && id !== MAIN_SCREEN);
  } catch {
    /* no settings: the main screen is still cleared */
  }
  const frame = { ...BLANK_FRAME, rev: Date.now() };
  await Promise.all([
    post(`${baseUrl}/api/live/state`, frame),
    ...screenIds.map((id) => post(`${baseUrl}/api/live/state?screen=${encodeURIComponent(id)}`, frame)),
    post(`${baseUrl}/api/stage/state`, {
      status: "idle",
      current: null,
      next: null,
      notes: "",
      mode: "lyrics",
      rev: Date.now(),
    }),
  ]);
}

app.on("before-quit", (e) => {
  if (screensCleared) return;
  e.preventDefault();
  screensCleared = true;
  // This computer's own screens go dark straight away.
  for (const [id, w] of projectors) {
    if (!w.isDestroyed()) w.destroy();
    projectors.delete(id);
  }
  ndiRebind(null);
  void blankNetworkScreens().finally(() => {
    streamStop();
    void tvCastStop();
    stopBeacon();
    app.quit();
  });
});

/**
 * Backup and restore.
 *
 * A library survives an update and even an uninstall today - the database
 * sits in userData, which the uninstaller is told to leave alone, and media
 * lives in the user's own Documents folder. But "should survive" is not the
 * same as "can be recovered": there was no copy of any of it anywhere, so a
 * failed disk, a new machine, or someone clearing out a folder took the
 * songs with it. These write a plain, dated folder - a database file and a
 * Media directory, nothing packed or proprietary - that can sit on a USB
 * stick and be read back by any version of the app, or by hand.
 */
const BACKUP_DB = "vifug.db";
const BACKUP_MEDIA = "Media";

ipcMain.handle("backup:create", async () => {
  const picked = await dialog.showOpenDialog({
    title: "Choose where to save the backup",
    properties: ["openDirectory", "createDirectory"],
  });
  if (picked.canceled || !picked.filePaths[0]) return { ok: false, canceled: true };

  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
  const dest = path.join(picked.filePaths[0], `Vifug-Backup-${stamp}`);

  try {
    await fs.mkdir(dest, { recursive: true });
    const db = dbPath();
    if (fsSync.existsSync(db)) await fs.copyFile(db, path.join(dest, BACKUP_DB));
    const media = mediaFolder();
    if (fsSync.existsSync(media)) {
      await fs.cp(media, path.join(dest, BACKUP_MEDIA), { recursive: true });
    }
    return { ok: true, folder: dest };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Backup failed." };
  }
});

/**
 * Import: add another Vifug library to this one.
 *
 * Takes the same folder a backup makes - so moving songs and media from one
 * computer to another is "Back up now" there, carry the folder across, and
 * "Import" here. Unlike restore, nothing already in this library is replaced
 * or removed, and the app does not restart: media files that are not already
 * here are copied in, then the embedded server merges the database rows
 * (see web/src/api/lib/library-merge.ts).
 */
ipcMain.handle("library:import", async () => {
  const picked = await dialog.showOpenDialog({
    title: "Choose the Vifug backup folder to import from",
    properties: ["openDirectory"],
  });
  if (picked.canceled || !picked.filePaths[0]) return { ok: false, canceled: true };
  const src = picked.filePaths[0];
  const srcDb = path.join(src, BACKUP_DB);
  if (!fsSync.existsSync(srcDb)) {
    return {
      ok: false,
      error: `That folder has no ${BACKUP_DB} in it. Choose the "Vifug-Backup-…" folder made by Back up now on the other computer.`,
    };
  }
  try {
    let filesCopied = 0;
    const srcMedia = path.join(src, BACKUP_MEDIA);
    if (fsSync.existsSync(srcMedia)) {
      const media = mediaFolder();
      await fs.mkdir(media, { recursive: true });
      for (const name of await fs.readdir(srcMedia)) {
        const to = path.join(media, name);
        if (!fsSync.existsSync(to)) {
          await fs.cp(path.join(srcMedia, name), to, { recursive: true });
          filesCopied++;
        }
      }
    }
    // Read a copy, never the folder's own file: opening a database can write
    // beside it, and a backup on a USB stick should stay exactly as it was.
    const tmp = path.join(app.getPath("temp"), `vifug-import-${Date.now()}.db`);
    await fs.copyFile(srcDb, tmp);
    const token = randomUUID();
    process.env.VIFUG_IMPORT_TOKEN = token;
    try {
      const res = await fetch(`${baseUrl}/api/library/merge`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-vifug-import-token": token },
        body: JSON.stringify({ path: tmp }),
      });
      const data = (await res.json()) as { ok?: boolean; result?: unknown; error?: string };
      if (!res.ok || !data.ok) return { ok: false, error: data.error ?? "The library could not be imported." };
      return { ok: true, result: data.result, filesCopied };
    } finally {
      delete process.env.VIFUG_IMPORT_TOKEN;
      await fs.rm(tmp, { force: true }).catch(() => {});
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Import failed." };
  }
});

ipcMain.handle("backup:restore", async () => {
  const picked = await dialog.showOpenDialog({
    title: "Choose a Vifug backup folder",
    properties: ["openDirectory"],
  });
  if (picked.canceled || !picked.filePaths[0]) return { ok: false, canceled: true };
  const src = picked.filePaths[0];
  const srcDb = path.join(src, BACKUP_DB);
  if (!fsSync.existsSync(srcDb)) {
    return { ok: false, error: `That folder has no ${BACKUP_DB} in it, so it isn't a Vifug backup.` };
  }

  const confirmed = await dialog.showMessageBox({
    type: "warning",
    buttons: ["Replace library", "Cancel"],
    defaultId: 1,
    cancelId: 1,
    title: "Restore from backup",
    message: "Replace the current library with this backup?",
    detail:
      "Every song, deck and setting currently in the app is replaced by the backup's. " +
      "Media files are added alongside what is already there. The app restarts afterwards.",
  });
  if (confirmed.response !== 0) return { ok: false, canceled: true };

  try {
    // The database is in use by the embedded server, so it is swapped and the
    // app relaunched rather than being written under a live connection.
    await fs.copyFile(srcDb, dbPath());
    const srcMedia = path.join(src, BACKUP_MEDIA);
    if (fsSync.existsSync(srcMedia)) {
      const media = mediaFolder();
      await fs.mkdir(media, { recursive: true });
      for (const name of await fs.readdir(srcMedia)) {
        const to = path.join(media, name);
        if (!fsSync.existsSync(to)) await fs.cp(path.join(srcMedia, name), to, { recursive: true });
      }
    }
    app.relaunch();
    app.exit(0);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Restore failed." };
  }
});

// --- IPC Handlers ---

// Dialog
ipcMain.handle("dialog:open", async (_, opts) => {
  const result = await dialog.showOpenDialog(opts);
  return result.canceled ? [] : result.filePaths;
});

ipcMain.handle("dialog:save", async (_, opts) => {
  const result = await dialog.showSaveDialog(opts);
  return result.canceled ? null : result.filePath;
});

// File system
ipcMain.handle("fs:read", async (_, filePath: string) => {
  return fs.readFile(filePath, "utf-8");
});

ipcMain.handle("fs:write", async (_, filePath: string, data: string) => {
  await fs.writeFile(filePath, data, "utf-8");
});

// Notifications
ipcMain.handle("notification:show", (_, title: string, body: string) => {
  new Notification({ title, body }).show();
});

// App version - the renderer's update check compares this to the newest
// GitHub release tag.
ipcMain.handle("app:version", () => app.getVersion());
// Open with the computer: for a church that leaves it on a timer and lets autopilot run the service.
ipcMain.handle("app:login-item", (_e, on?: boolean) => {
  if (typeof on === "boolean") app.setLoginItemSettings({ openAtLogin: on });
  return app.getLoginItemSettings().openAtLogin;
});

// Updating from inside the app: download the new installer, then close,
// install and reopen. See updater.ts.
ipcMain.handle("update:support", () => selfUpdateSupport());
ipcMain.handle("update:download", (_e, tag: string) => downloadUpdate(String(tag)));
ipcMain.handle("update:install", () => installUpdateAndRestart());

// Window controls
ipcMain.handle("window:minimize", () => win?.minimize());
ipcMain.handle("window:maximize", () => {
  if (win?.isMaximized()) {
    win.unmaximize();
  } else {
    win?.maximize();
  }
});
ipcMain.handle("window:close", () => win?.close());

// --- App lifecycle ---

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
    win = null;
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

/**
 * Drop the HTTP cache when the app version changes.
 *
 * An update ships new files, but anything the previous build served with a
 * long max-age is still considered fresh, so the new build never even asks
 * for it - it just keeps using yesterday's copy. That is not hypothetical:
 * a day-long cache on the Bible manifest meant a freshly installed build
 * went on listing the previous set of translations while serving the new
 * one's files perfectly well, which looked exactly like the import having
 * failed. Clearing once per version costs one cold load after an update and
 * makes that whole class of problem self-healing.
 */
async function clearCacheOnUpgrade() {
  const marker = path.join(app.getPath("userData"), "cache-version");
  const current = app.getVersion();
  try {
    const seen = fsSync.existsSync(marker) ? (await fs.readFile(marker, "utf8")).trim() : "";
    if (seen === current) return;
    await session.defaultSession.clearCache();
    await fs.writeFile(marker, current, "utf8");
  } catch {
    /* a cache that cannot be cleared must not stop the app launching */
  }
}

/**
 * Tell the user what went wrong, instead of not opening.
 *
 * Everything between double-click and a window is asynchronous - migrating an
 * old profile, seeding the database, creating the media folder, binding a
 * port - and any one of them can fail on a machine we have never seen. All of
 * that used to sit in an unhandled promise: the rejection went nowhere,
 * createWindow was never reached, and the process exited without drawing a
 * pixel. From the outside that is indistinguishable from the installer not
 * having worked, which is exactly how it gets reported.
 *
 * A dialog naming the failure and the log file turns "it doesn't open" into
 * something a person can act on or send us.
 */
/**
 * Whether startup got far enough to have a window, so a second launch knows
 * what to do about the first.
 *
 * The danger of a single-instance lock is precisely the case that brought us
 * here: if the first copy is wedged with no window, every later double-click
 * quietly exits and the app looks even more broken than before. So the second
 * instance does not just bow out - it makes the first one account for itself.
 */
let startupFailure: { where: string; detail: string; advice: string | null } | null = null;

function showStartupFailure(where: string, detail: string, advice: string | null) {
  try {
    dialog.showErrorBox(
      "Vifug could not start",
      `Something failed while starting up:\n\n${detail}\n\n` +
        `Step: ${where}\n\n` +
        `A log of this launch was written to:\n${startupLogPath()}\n\n` +
        (advice
          ? `${advice}\n\nIf it still will not start, send that file to support@vifug.com.`
          : "Please send that file to support@vifug.com. Antivirus software and " +
            "VPN clients are the usual cause; allowing Vifug through them, then " +
            "starting it again, fixes most cases."),
    );
  } catch {
    /* if even the dialog fails there is nothing further to try */
  }
}

/*
 * A native module that will not load is not antivirus or a VPN, and the
 * generic advice below sent people looking in the wrong place. On Windows the
 * usual cause is the Visual C++ runtime being missing. It is bundled with the
 * app now, but a damaged install, or a policy that blocks DLLs outside
 * System32, can still end up here.
 */
function nativeLoadAdvice(e: Error & { code?: string }): string | null {
  if (e?.code !== "ERR_DLOPEN_FAILED") return null;
  return process.platform === "win32"
    ? "A part of Vifug that reads its database could not load. Install " +
        "Microsoft's Visual C++ Redistributable (x64) from " +
        "https://aka.ms/vs/17/release/vc_redist.x64.exe, then start Vifug " +
        "again. If that does not fix it, reinstall Vifug."
    : "A part of Vifug that reads its database could not load. Reinstalling Vifug usually fixes this.";
}

function reportFatalStartup(where: string, err: unknown) {
  logStartupError(where, err);
  const e = err as Error & { code?: string };
  const advice = nativeLoadAdvice(e);
  const detail = `${e?.code ? `[${e.code}] ` : ""}${e?.message ?? String(err)}`;
  // Remembered so a second double-click gets the same answer rather than
  // silently exiting against the single-instance lock.
  startupFailure = { where, detail, advice };
  showStartupFailure(where, detail, advice);
  app.quit();
}

/*
 * A throw anywhere outside the startup chain - in an IPC handler, a timer, a
 * stray promise - would otherwise kill the process just as quietly.
 */
process.on("uncaughtException", (err) => {
  logStartupError("uncaught exception", err);
  if (!win) reportFatalStartup("uncaught exception", err);
});
process.on("unhandledRejection", (err) => {
  logStartupError("unhandled rejection", err);
  if (!win) reportFatalStartup("unhandled rejection", err);
});

/**
 * One Vifug per machine.
 *
 * Double-clicking the icon while it is already running used to start a whole
 * second copy: a second embedded server, a second database connection to the
 * same file, and two windows that disagree about what is on the screen. On a
 * Sunday that is a genuinely bad failure - the operator drives one window
 * while the projector follows the other.
 *
 * It also matters for the launch bug this sits next to. A user whose first
 * launch failed silently will click the icon again, and again; without a lock
 * each click leaves another dead process behind.
 */
// A web page or YouTube service shown on the projector should start by itself,
// with sound, without anyone clicking inside that window.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

// Phone as microphone / phone camera: let WebRTC offer this computer's real
// network address. Chromium otherwise hides it behind a random ".local" name
// unless the page has used its own microphone, which the desktop app never
// does when the phone IS the microphone - and phones (and many Windows
// networks) cannot resolve those names, so the phone found Vifug but the
// connection never came up. The browser version worked only because a page on
// app.vifug.com usually has microphone permission, which lifts the hiding.
app.commandLine.appendSwitch("disable-features", "WebRtcHideLocalIpsWithMdns");

// What this launch is for travels with the lock, so a running Vifug knows to
// open VLyrics, VTheme or Vlume when one of those add-ons is started.
const gotTheLock = app.requestSingleInstanceLock({ addon: addonWanted(process.argv) ?? BUILT_AS });

if (!gotTheLock) {
  /*
   * exit(), not quit().
   *
   * This runs before 'ready', and app.quit() that early is ignored - Electron
   * has nothing to quit yet, so the process carries on and sits there doing
   * nothing forever. Measured: twenty seconds and still alive. That would have
   * made the lock worse than not having one, since every double-click on an
   * already-running Vifug would leave another wedged process behind. exit()
   * ends it immediately, which is right for an instance that has opened
   * nothing and has nothing to clean up.
   */
  app.exit(0);
} else {
  app.on("second-instance", (_e, argv, _cwd, data) => {
    logStartup("a second launch was folded into this one");
    const files = designFilesIn(argv);
    if (files.length && baseUrl) {
      pendingDesignFiles.push(...files);
      void deliverDesignFiles();
      return;
    }
    const addon = addonWanted(argv, data);
    if (addon && baseUrl) {
      openAddonWindow(addon);
      return;
    }
    if (win && !win.isDestroyed()) {
      // What the operator actually wanted: the window they already have.
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return;
    }
    // No window. Either the first launch failed - in which case say so again,
    // because the person clicking clearly did not see it the first time - or
    // it somehow lost its window, in which case give them one.
    if (startupFailure) {
      showStartupFailure(startupFailure.where, startupFailure.detail, startupFailure.advice);
    } else if (baseUrl) {
      createWindow();
    }
  });
}

/** VLyrics, VTheme and Vlume in the taskbar's right-click menu (Windows) and the Dock menu (Mac). */
function addStudioShortcuts() {
  const hints: Record<AddonId, string> = {
    vlyrics: "Play songs a few words at a time",
    vtheme: "Design themes, lyric looks and styled songs",
    vlume: "Live visuals on the beat",
  };
  try {
    if (process.platform === "win32") {
      app.setUserTasks(
        (Object.keys(ADDONS) as AddonId[]).filter((id) => enabledAddons[id]).map((id) => ({
          program: process.execPath,
          arguments: `--${id}`,
          iconPath: process.execPath,
          iconIndex: 0,
          title: ADDONS[id].title,
          description: hints[id],
        })),
      );
    } else if (process.platform === "darwin") {
      app.dock?.setMenu(
        Menu.buildFromTemplate(
          (Object.keys(ADDONS) as AddonId[]).filter((id) => enabledAddons[id]).map((id) => ({ label: ADDONS[id].title, click: () => openAddonWindow(id) })),
        ),
      );
    }
  } catch (err) {
    logStartupError("could not add the add-on shortcuts", err);
  }
}

app.whenReady().then(async () => {
  if (!gotTheLock) return;
  beginStartupLog();
  try {
    logStartup(`userData ${app.getPath("userData")}`);
    await clearCacheOnUpgrade();
    watchDisplays();
    buildAppMenu();
    // macOS asks once for the microphone and camera; until it is allowed the
    // app gets silence, which looks like a broken mic rather than a blocked one.
    if (process.platform === "darwin") {
      for (const kind of ["microphone", "camera"] as const) {
        if (systemPreferences.getMediaAccessStatus(kind) === "not-determined") {
          void systemPreferences.askForMediaAccess(kind).catch(() => false);
        }
      }
    }
    await ensureProductionServer();
    pendingDesignFiles.push(...designFilesIn(process.argv));
    const addon = addonWanted(process.argv) ?? BUILT_AS;
    if (addon && !pendingDesignFiles.length) {
      logStartup(`opening ${ADDONS[addon].title} on its own`);
      openAddonWindow(addon);
    } else {
      logStartup("opening the main window");
      createWindow();
      logStartup("main window created");
      void deliverDesignFiles();
    }
    addStudioShortcuts();
  } catch (err) {
    reportFatalStartup("starting Vifug's own server", err);
  }
});
