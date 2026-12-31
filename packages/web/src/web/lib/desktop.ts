/** Type definition for the Electron preload API exposed via contextBridge */
export interface ElectronAPI {
  platform: string;
  /** Installed app version, e.g. "1.3.1". Optional: older installs lack it. */
  getAppVersion?: () => Promise<string>;
  /** Open Vifug when the computer starts. With a value sets it; returns whether it is on. */
  openAtLogin?: (on?: boolean) => Promise<boolean>;
  /** Let the next getDisplayMedia from this window hear its own sound. */
  /** Mute or unmute everything this window plays. */
  setOwnAudioMuted?: (muted: boolean) => Promise<boolean>;
  /** The window that plays the output's sound (projector or recording surface). */
  outputSoundWhich?: () => Promise<{ key: number; muted: boolean } | null>;
  /** A tab-capture id for that window's sound. */
  outputSoundSource?: () => Promise<{ key: number; id: string } | null>;
  /** Updating from inside the app (newer desktop builds only). */
  updateSupport?: () => Promise<{ ok: true } | { ok: false; reason: string }>;
  downloadUpdate?: (tag: string) => Promise<void>;
  installUpdate?: () => Promise<void>;
  onUpdateProgress?: (cb: (p: UpdateProgress) => void) => () => void;

  // Dialog
  showOpenDialog: (opts: {
    title?: string;
    filters?: { name: string; extensions: string[] }[];
    properties?: string[];
  }) => Promise<string[]>;
  showSaveDialog: (opts: {
    title?: string;
    defaultPath?: string;
    filters?: { name: string; extensions: string[] }[];
  }) => Promise<string | null>;

  // File system
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, data: string) => Promise<void>;

  // Notifications
  showNotification: (title: string, body: string) => Promise<void>;

  // Window controls
  minimize: () => Promise<void>;
  maximize: () => Promise<void>;
  close: () => Promise<void>;

  // Displays + projector
  listDisplays: () => Promise<DisplayInfo[]>;
  /** Fires whenever a monitor is plugged/unplugged or its bounds change. */
  onDisplaysChanged: (cb: (displays: DisplayInfo[]) => void) => () => void;
  /** `screenId` picks which output screen's window; omitted means "main". */
  openProjector: (opts: {
    displayId?: number;
    fullscreen?: boolean;
    screenId?: string;
  }) => Promise<{ ok: boolean; displayId: number; screenId?: string }>;
  /**
   * Put the stage / confidence display on a monitor of this machine. Desktop
   * only: a browser cannot open a window on a chosen screen.
   */
  openStageDisplay?: (opts?: { displayId?: number; fullscreen?: boolean }) =>
    Promise<{ ok: boolean; displayId: number; screenId?: string }>;
  closeStageDisplay?: () => Promise<{ ok: boolean }>;
  /** The multiview (every output on one screen) on a monitor of this machine. */
  openMultiview?: (opts?: { displayId?: number; fullscreen?: boolean }) =>
    Promise<{ ok: boolean; displayId: number; screenId?: string }>;
  closeMultiview?: () => Promise<{ ok: boolean }>;
  /** `dismissed` marks a close the operator did at the projector itself. */
  closeProjector: (opts?: { dismissed?: boolean; screenId?: string }) => Promise<{ ok: boolean }>;
  /** `screens` lists every screen id with a projector window currently up. */
  projectorStatus: (opts?: { screenId?: string }) => Promise<{ open: boolean; screens?: string[] }>;
  /** `dismissed` marks a close the operator did at the projector window itself. */
  onProjectorState: (
    cb: (state: {
      open: boolean;
      displayId?: number;
      dismissed?: boolean;
      screenId?: string;
    }) => void,
  ) => () => void;

  /** Open (or bring forward) the Vifug Studio window. */
  openStudio?: () => Promise<void>;
  /** Open VLyrics, VTheme or Vlume in a window of its own. */
  openAddon?: (id: "vlyrics" | "vtheme" | "vlume") => Promise<void>;
  /** The add-ons chosen in the Windows installer; null when none was chosen there. */
  addonsInstallChoice?: () => Promise<Partial<Record<"vlyrics" | "vtheme" | "vlume", boolean>> | null>;
  /** Tell the app which add-ons this Vifug has, for its Window menu and taskbar / Dock menu. */
  setAddons?: (on: Partial<Record<"vlyrics" | "vtheme" | "vlume", boolean>>) => Promise<void>;
  /** Design files (.vtheme/.vsong) opened with Vifug from the system: their text, once each. */
  onOpenDesignFile?: (cb: (file: { name: string; text: string }) => void) => () => void;

  // NDI output (native, optional - resolves gracefully if unavailable)
  ndiStatus?: () => Promise<NdiStatus>;
  ndiStart?: (opts: { sourceName: string; frameRate: number }) => Promise<NdiStatus>;
  ndiStop?: () => Promise<NdiStatus>;

  /** Routable IPv4 addresses of this machine, best first, for companion links. */
  getLanIps?: () => Promise<string[]>;
  /** The same addresses with their adapter names, for the Settings picker. */
  getLanDetails?: () => Promise<LanAddress[]>;
  /** Whether the OS firewall is letting other devices reach this app. */
  firewallStatus?: () => Promise<FirewallState>;
  /** Ask the OS to allow inbound connections. Prompts for admin on Windows. */
  firewallAllow?: () => Promise<FirewallState>;

  /** Pickable screens and windows for live capture (desktop only). */
  listCaptureSources?: () => Promise<CaptureSource[]>;
  /** EasyWorship libraries (6/7, or 2007/2009 as "2009") found on this computer, newest first. */
  findEasyWorship?: () => Promise<{ dir: string; kind?: "6/7" | "2009"; profile: string; modified: number; size: number }[]>;
  /** The two files of a library findEasyWorship returned: SQLite for 6/7, Paradox table + memo for 2009. */
  readEasyWorship?: (dir: string) => Promise<
    | { kind?: "6/7"; songs: Uint8Array; words: Uint8Array }
    | { kind: "2009"; songs: Uint8Array; memo: Uint8Array }
  >;

  /**
   * Window title to record, standing up an offscreen 1080p surface first if
   * no projector is open. `temporary` says whether it was created for this
   * recording and should be released afterwards.
   */
  recorderSurface?: (
    size?: { width?: number; height?: number },
    /** Ignore the projector and make a surface of its own showing the same picture. */
    forceOwn?: boolean,
  ) => Promise<{ title: string; temporary: boolean }>;
  /** Tear down a surface created by recorderSurface(). */
  recorderRelease?: () => Promise<{ ok: boolean }>;
  /** A surface showing the online audience's picture (/broadcast), for the stream. */
  broadcastSurface?: (size?: { width?: number; height?: number }) => Promise<{ title: string; temporary: boolean }>;
  broadcastRelease?: () => Promise<{ ok: boolean }>;
  /** A surface showing the upright 9:16 picture (/portrait), for Instagram and TikTok. */
  portraitSurface?: (size?: { width?: number; height?: number }) => Promise<{ title: string; temporary: boolean }>;
  portraitRelease?: () => Promise<{ ok: boolean }>;

  /** Live streaming to RTMP servers. Absent on older desktop builds. */
  streamStatus?: () => Promise<{ running: boolean; error: string | null; available: boolean; encoders?: string[] }>;
  streamStart?: (opts: {
    urls: string[];
    /** "portrait": the upright picture's own stream (Instagram, TikTok). */
    channel?: "main" | "portrait";
    height: number;
    fps: number;
    videoKbps: number;
    hasAudio: boolean;
    encoder?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  streamStop?: (channel?: "main" | "portrait") => Promise<{ ok: boolean }>;
  streamChunk?: (data: ArrayBuffer, channel?: "main" | "portrait") => void;
  onStreamState?: (cb: (state: { running: boolean; error: string | null }) => void) => () => void;
  /** Casting the live screen to a smart TV on the same network (DLNA). */
  tvDiscover?: () => Promise<TvDevice[]>;
  tvCastStatus?: () => Promise<TvCastState>;
  tvCastStart?: (opts: {
    udn: string; height: number; fps: number; videoKbps: number; hasAudio: boolean; encoder?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  tvCastStop?: () => Promise<{ ok: boolean }>;
  tvCastChunk?: (data: ArrayBuffer) => void;
  onTvCastState?: (cb: (state: TvCastState) => void) => () => void;

  /** Copy the library (database + media) into a dated folder the user picks. */
  backupCreate?: () => Promise<{ ok: boolean; folder?: string; error?: string; canceled?: boolean }>;
  /** Replace the library from a backup folder, then relaunch. */
  backupRestore?: () => Promise<{ ok: boolean; error?: string; canceled?: boolean }>;
  /** Add another Vifug library (a backup folder) to this one, replacing nothing. */
  libraryImport?: () => Promise<{
    ok: boolean;
    error?: string;
    canceled?: boolean;
    filesCopied?: number;
    result?: Record<"songs" | "presentations" | "media" | "themes" | "fonts", { added: number; skipped: number }>;
  }>;

  // Events
  onDeepLink: (cb: (url: string) => void) => () => void;
  /** Menu actions ("new-song", "import", "settings", "about", "media", "media-add", "capture"). */
  onMenuAction?: (cb: (action: string) => void) => () => void;
}

export interface TvDevice {
  udn: string;
  name: string;
  manufacturer: string;
  model: string;
  ip: string;
}

export interface TvCastState {
  running: boolean;
  device: { udn: string; name: string } | null;
  viewers: number;
  error: string | null;
}

export interface LanAddress {
  address: string;
  /** Adapter name, so Wi-Fi can be told from Ethernet. */
  adapter: string;
  /** Higher means more likely to be reachable from another device. */
  score: number;
}

export interface FirewallState {
  status: "ok" | "blocked" | "unknown";
  /** True when the app can offer to fix it (Windows only). */
  fixable: boolean;
  detail: string;
}

export interface CaptureSource {
  /**
   * Desktop sources: the chromeMediaSourceId. Video inputs (webcams and HDMI
   * capture cards): the deviceId behind a "camera:" prefix.
   */
  id: string;
  name: string;
  kind: "screen" | "window" | "camera";
  /** Preview still as a data: URL; empty for video inputs, which have none. */
  thumbnail: string;
}

export interface NdiStatus {
  available: boolean;
  running: boolean;
  sourceName?: string;
  reason?: string;
}

export interface DisplayInfo {
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  size: { width: number; height: number };
  scaleFactor: number;
  isPrimary: boolean;
  internal: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export function getDesktopAPI(): ElectronAPI | null {
  return window.electronAPI ?? null;
}

export function isDesktop(): boolean {
  return getDesktopAPI() !== null;
}

export type UpdateProgress =
  | { phase: "downloading"; received: number; total: number | null }
  | { phase: "ready"; tag: string }
  | { phase: "installing" }
  | { phase: "error"; message: string };
