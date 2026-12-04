/**
 * The Vifug tablet app (Android and iPad) is a native shell around the web
 * app. By default the app runs on the tablet itself: the Vifug server code
 * and the library are bundled into the page (src/embedded). It can instead
 * open a Vifug running on a computer or online, chosen on the shell's start
 * page. The shell adds "VifugTablet/<version>" to the user agent, which is how
 * a page knows it is inside it.
 */
export function isTabletShell(): boolean {
  return typeof navigator !== "undefined" && /VifugTablet\//.test(navigator.userAgent);
}


/**
 * A native plugin of the tablet app, or null in a browser.
 *
 * The app's pages do not bundle Capacitor's core library, and the native side
 * does not add `registerPlugin` or `isNativePlatform` to `window.Capacitor` by
 * itself. What it does inject is `Capacitor.Plugins.<Name>`: an object with one
 * promise-returning method per native method, and an `addListener`. So use
 * `registerPlugin` when something provided it, and that object when not.
 */
export function nativePlugin<T>(name: string): T | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: Record<string, any> }).Capacitor;
  if (!cap) return null;
  try {
    if (typeof cap.registerPlugin === "function") return cap.registerPlugin(name) as T;
  } catch {
    /* fall through to the injected object */
  }
  const injected = cap.Plugins?.[name];
  if (!injected) return null;
  return new Proxy(injected, {
    get(target, key) {
      const value = target[key];
      // The injected addListener hands back its handle directly; callers expect a promise.
      if (key === "addListener" && typeof value === "function") {
        return (ev: string, fn: unknown) => Promise.resolve(value.call(target, ev, fn));
      }
      return value;
    },
  }) as T;
}

/** True when the server is inside this page (the standalone tablet build). */
export function isEmbeddedApp(): boolean {
  return import.meta.env.VITE_EMBEDDED === "1";
}

/**
 * Address of the shell's own start page, where the server and the screen to
 * open are chosen. Android serves the bundled files from https://localhost and
 * iOS from capacitor://localhost; `#change` stops it from reconnecting at once.
 */
export function tabletShellHome(): string {
  if (isEmbeddedApp()) return new URL("connect.html#change", window.location.href).toString();
  const android = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  return `${android ? "https" : "capacitor"}://localhost/connect.html#change`;
}

/* ---- second screen (HDMI / USB-C / cast) ------------------------------- */

export type TabletDisplay = { external: boolean; width: number; height: number };

type DisplayPlugin = {
  getDisplays(): Promise<TabletDisplay>;
  show(o: { route: string }): Promise<{ shown: boolean }>;
  hide(): Promise<void>;
  addListener(ev: "displayChanged", fn: (e: TabletDisplay) => void): Promise<{ remove(): Promise<void> }>;
};

/** The native display plugin, or null in a browser and in older builds of the app. */
function plugin(): DisplayPlugin | null {
  return nativePlugin<DisplayPlugin>("VifugDisplay");
}

export function canUseExternalDisplay(): boolean {
  return !!plugin();
}

export async function getDisplays(): Promise<TabletDisplay | null> {
  try {
    return (await plugin()?.getDisplays()) ?? null;
  } catch {
    return null;
  }
}

/** Put the live output on the connected screen. */
export async function showProjector(): Promise<boolean> {
  try {
    return !!(await plugin()?.show({ route: "#/projector" }))?.shown;
  } catch {
    return false;
  }
}

export async function hideProjector(): Promise<void> {
  try {
    await plugin()?.hide();
  } catch {
    /* nothing was shown */
  }
}

export function onDisplayChanged(fn: (d: TabletDisplay) => void): () => void {
  const p = plugin();
  if (!p) return () => {};
  let handle: { remove(): Promise<void> } | null = null;
  let stopped = false;
  void p
    .addListener("displayChanged", fn)
    .then((h) => {
      if (stopped) void h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    stopped = true;
    void handle?.remove();
  };
}

const AUTO_KEY = "vifug.tablet.autoProjector";

/** Whether the projector opens by itself when a screen is plugged in. On unless switched off. */
export function autoProjectorEnabled(): boolean {
  try {
    return window.localStorage.getItem(AUTO_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setAutoProjector(on: boolean): void {
  try {
    window.localStorage.setItem(AUTO_KEY, on ? "1" : "0");
  } catch {
    /* storage blocked: stays on */
  }
}

/** The version of the tablet app this page belongs to (the standalone build only). */
export function tabletVersion(): string | null {
  const v = import.meta.env.VITE_TABLET_VERSION;
  return typeof v === "string" && v ? v : null;
}

/**
 * Open a web address outside the app.
 *
 * In the tablet app a plain link would load inside the same web view (the
 * shell lets it go anywhere, so a Vifug on another address can be opened), and
 * a download would go nowhere. The system browser handles both. Everywhere else
 * this is an ordinary new tab.
 */
/** Whether the system browser can be opened from here (the tablet app). */
export function canOpenExternally(): boolean {
  const b = nativePlugin<{ open?: unknown }>("Browser");
  return !!b && typeof b.open === "function";
}

/**
 * True on a TV, phone or other browser that opened the tablet's address over
 * the network. It reads everything from the tablet; it holds nothing itself.
 */
export function isLanClient(): boolean {
  if (typeof window === "undefined" || !isEmbeddedApp()) return false;
  const h = window.location;
  return h.protocol === "http:" && !/^(localhost|127\.|\[::1\])/.test(h.hostname);
}

export function openExternalUrl(url: string): void {
  const browser = nativePlugin<{ open(o: { url: string }): Promise<void> }>("Browser");
  if (browser && typeof browser.open === "function") {
    void browser.open({ url }).catch(() => window.open(url, "_blank", "noreferrer"));
    return;
  }
  window.open(url, "_blank", "noreferrer");
}

/* ---- the tablet on the network (TV, phone, another tablet) ------------- */

export type LanInfo = { running: boolean; port: number; addresses: string[] };

type LanPlugin = {
  lanStart(): Promise<LanInfo>;
  lanInfo(): Promise<LanInfo>;
};

/** Open this tablet to the network. Resolves null where the app cannot (older builds, iPad). */
export async function startNetworkServer(): Promise<LanInfo | null> {
  try {
    const p = plugin() as unknown as LanPlugin | null;
    if (!p || typeof p.lanStart !== "function") {
      networkProblem = "this app has no network feature";
      return null;
    }
    const info = await p.lanStart();
    networkProblem = info?.running ? (info.addresses?.length ? "" : "no Wi-Fi address was found") : "the server did not start";
    return info ?? null;
  } catch (e) {
    networkProblem = String((e as Error)?.message ?? e);
    return null;
  }
}

/** Why the last attempt to open the tablet to the network failed, for the screen to show. */
export let networkProblem = "";

/**
 * The address another device can open to reach this tablet's Vifug, such as
 * http://192.168.1.20:7373, or null when there is none (no Wi-Fi, an older app,
 * an iPad). A page that was itself opened over the network knows its own.
 */
export async function networkOrigin(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const here = window.location;
  if (here.protocol === "http:" && !/^(localhost|127\.)/.test(here.hostname)) return here.origin;
  const info = await startNetworkServer();
  if (!info?.running || !info.port || info.addresses.length === 0) return null;
  return `http://${info.addresses[0]}:${info.port}`;
}
