/** Type definition for the Electron preload API exposed via contextBridge */
export interface ElectronAPI {
  platform: string;
  /** Installed app version, e.g. "1.3.1". Optional: older installs lack it. */
  getAppVersion?: () => Promise<string>;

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

  // NDI output (native, optional - resolves gracefully if unavailable)
  ndiStatus?: () => Promise<NdiStatus>;
  ndiStart?: (opts: { sourceName: string; frameRate: number }) => Promise<NdiStatus>;
  ndiStop?: () => Promise<NdiStatus>;

  // Windows virtual camera (desktop + Windows only; absent everywhere else).
  vcamStatus?: () => Promise<VirtualCameraStatus>;
  vcamStart?: () => Promise<VirtualCameraStatus>;
  vcamStop?: () => Promise<VirtualCameraStatus>;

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

  /** Live streaming to RTMP servers. Absent on older desktop builds. */
  streamStatus?: () => Promise<{ running: boolean; error: string | null; available: boolean; encoders?: string[] }>;
  streamStart?: (opts: {
    urls: string[];
    height: number;
    fps: number;
    videoKbps: number;
    hasAudio: boolean;
    encoder?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  streamStop?: () => Promise<{ ok: boolean }>;
  streamChunk?: (data: ArrayBuffer) => void;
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

/**
 * The Windows virtual camera, as the operator panel needs to describe it.
 *
 * `available` is the driver being registered, not merely being on Windows:
 * the commonest failure is the app publishing perfectly to a pipe no camera
 * is reading, because the installer's registration step was undone. And
 * `consumers` is the one number that answers "is OBS actually getting this?"
 */
export interface VirtualCameraStatus {
  available: boolean;
  running: boolean;
  /** Hosts reading right now - OBS, vMix, ProPresenter. */
  consumers: number;
  width?: number;
  height?: number;
  fps?: number;
  framesSent?: number;
  lastFrameAgoMs?: number | null;
  /** The picture comes from an offscreen window, not a projector. */
  ownWindow?: boolean;
  /** "windows_only", "driver_not_registered", or a listen failure. */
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
