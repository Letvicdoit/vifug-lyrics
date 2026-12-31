import { ipcRenderer, contextBridge } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke("app:version"),
  openAtLogin: (on?: boolean) => ipcRenderer.invoke("app:login-item", on),
  /** Let the next getDisplayMedia from this window hear its own sound (Audio Mixer meter). */
  /** Mute or unmute everything this window plays. */
  setOwnAudioMuted: (muted: boolean) => ipcRenderer.invoke("audio:own-muted", muted),
  /** Which window plays the output's sound now, and whether it is muted. */
  outputSoundWhich: () => ipcRenderer.invoke("output-sound:which"),
  /** A capture id for that window's sound, for this window to record. */
  outputSoundSource: () => ipcRenderer.invoke("output-sound:source"),
  updateSupport: () => ipcRenderer.invoke("update:support"),
  downloadUpdate: (tag: string) => ipcRenderer.invoke("update:download", tag),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  onUpdateProgress: (cb: (p: unknown) => void) => {
    const h = (_e: unknown, p: unknown) => cb(p);
    ipcRenderer.on("update:progress", h);
    return () => ipcRenderer.removeListener("update:progress", h);
  },

  // Dialog
  showOpenDialog: (opts: Electron.OpenDialogOptions) =>
    ipcRenderer.invoke("dialog:open", opts),
  showSaveDialog: (opts: Electron.SaveDialogOptions) =>
    ipcRenderer.invoke("dialog:save", opts),

  // File system
  readFile: (path: string) => ipcRenderer.invoke("fs:read", path),
  writeFile: (path: string, data: string) =>
    ipcRenderer.invoke("fs:write", path, data),

  // Notifications
  showNotification: (title: string, body: string) =>
    ipcRenderer.invoke("notification:show", title, body),

  // Window controls
  minimize: () => ipcRenderer.invoke("window:minimize"),
  maximize: () => ipcRenderer.invoke("window:maximize"),
  close: () => ipcRenderer.invoke("window:close"),

  // Displays + projector (second-monitor output)
  listDisplays: () => ipcRenderer.invoke("displays:list"),
  onDisplaysChanged: (cb: (displays: unknown[]) => void) => {
    const listener = (_: unknown, displays: unknown[]) => cb(displays);
    ipcRenderer.on("displays:changed", listener);
    return () => ipcRenderer.removeListener("displays:changed", listener);
  },
  openProjector: (opts: { displayId?: number; fullscreen?: boolean; screenId?: string }) =>
    ipcRenderer.invoke("projector:open", opts),
  // The stage/confidence display on a monitor of this machine, rather than
  // an address somebody has to open by hand on another device.
  openStageDisplay: (opts?: { displayId?: number; fullscreen?: boolean }) =>
    ipcRenderer.invoke("projector:open", { ...opts, stage: true }),
  closeStageDisplay: () => ipcRenderer.invoke("projector:close", { screenId: "!stage" }),
  // Every output on one screen, OBS-style, on a monitor of this machine.
  openMultiview: (opts?: { displayId?: number; fullscreen?: boolean }) =>
    ipcRenderer.invoke("projector:open", { ...opts, multiview: true }),
  closeMultiview: () => ipcRenderer.invoke("projector:close", { screenId: "!multiview" }),

  closeProjector: (opts?: { dismissed?: boolean; screenId?: string }) =>
    ipcRenderer.invoke("projector:close", opts),
  projectorStatus: (opts?: { screenId?: string }) => ipcRenderer.invoke("projector:status", opts),
  onProjectorState: (
    cb: (state: { open: boolean; displayId?: number; dismissed?: boolean; screenId?: string }) => void,
  ) => {
    const listener = (
      _: unknown,
      state: { open: boolean; displayId?: number; dismissed?: boolean; screenId?: string },
    ) => cb(state);
    ipcRenderer.on("projector:state", listener);
    return () => ipcRenderer.removeListener("projector:state", listener);
  },

  // Screen / window capture - returns pickable sources. The renderer that
  // shows the feed acquires the stream itself from the chosen id.
  listCaptureSources: () => ipcRenderer.invoke("capture:sources"),
  findEasyWorship: () => ipcRenderer.invoke("easyworship:find"),
  readEasyWorship: (dir: string) => ipcRenderer.invoke("easyworship:read", dir),
  recorderSurface: (size?: { width?: number; height?: number }, forceOwn?: boolean) =>
    ipcRenderer.invoke("recorder:surface", size, forceOwn),
  recorderRelease: () => ipcRenderer.invoke("recorder:release"),
  broadcastSurface: (size?: { width?: number; height?: number }) => ipcRenderer.invoke("broadcast:surface", size),
  broadcastRelease: () => ipcRenderer.invoke("broadcast:release"),
  portraitSurface: (size?: { width?: number; height?: number }) => ipcRenderer.invoke("portrait:surface", size),
  portraitRelease: () => ipcRenderer.invoke("portrait:release"),

  // Live streaming to RTMP servers (YouTube, Facebook, Twitch ...)
  streamStatus: () => ipcRenderer.invoke("stream:status"),
  streamStart: (opts: { urls: string[]; channel?: "main" | "portrait"; height: number; fps: number; videoKbps: number; hasAudio: boolean; encoder?: string }) =>
    ipcRenderer.invoke("stream:start", opts),
  streamStop: (channel?: "main" | "portrait") => ipcRenderer.invoke("stream:stop", channel),
  streamChunk: (data: ArrayBuffer, channel?: "main" | "portrait") => ipcRenderer.send("stream:chunk", data, channel),
  onStreamState: (cb: (state: { running: boolean; error: string | null }) => void) => {
    const listener = (_: unknown, state: { running: boolean; error: string | null }) => cb(state);
    ipcRenderer.on("stream:state", listener);
    return () => ipcRenderer.removeListener("stream:state", listener);
  },
  // Casting the live screen to a smart TV (DLNA)
  tvDiscover: () => ipcRenderer.invoke("tvcast:discover"),
  tvCastStatus: () => ipcRenderer.invoke("tvcast:status"),
  tvCastStart: (opts: { udn: string; height: number; fps: number; videoKbps: number; hasAudio: boolean; encoder?: string }) =>
    ipcRenderer.invoke("tvcast:start", opts),
  tvCastStop: () => ipcRenderer.invoke("tvcast:stop"),
  tvCastChunk: (data: ArrayBuffer) => ipcRenderer.send("tvcast:chunk", data),
  onTvCastState: (cb: (state: { running: boolean; device: { udn: string; name: string } | null; viewers: number; error: string | null }) => void) => {
    const listener = (_e: unknown, state: { running: boolean; device: { udn: string; name: string } | null; viewers: number; error: string | null }) => cb(state);
    ipcRenderer.on("tvcast:state", listener);
    return () => ipcRenderer.removeListener("tvcast:state", listener);
  },
  backupCreate: () => ipcRenderer.invoke("backup:create"),
  backupRestore: () => ipcRenderer.invoke("backup:restore"),
  libraryImport: () => ipcRenderer.invoke("library:import"),

  // NDI output (native, optional)
  ndiStatus: () => ipcRenderer.invoke("ndi:status"),
  ndiStart: (opts: { sourceName: string; frameRate: number }) =>
    ipcRenderer.invoke("ndi:start", opts),
  ndiStop: () => ipcRenderer.invoke("ndi:stop"),

  // LAN address(es) so companion screens (Stage/Remote/Stream) can be opened
  // from another device on the same network, not just this machine, plus the
  // firewall check that explains it when they cannot.
  getLanIps: () => ipcRenderer.invoke("network:lan-ips"),
  getLanDetails: () => ipcRenderer.invoke("network:lan-details"),
  firewallStatus: () => ipcRenderer.invoke("network:firewall-status"),
  firewallAllow: () => ipcRenderer.invoke("network:firewall-allow"),

  // Events from main → renderer
  onDeepLink: (cb: (url: string) => void) => {
    ipcRenderer.on("deep-link", (_, url) => cb(url));
    return () => ipcRenderer.removeAllListeners("deep-link");
  },
  // Vifug Studio, in a window of its own.
  openStudio: () => ipcRenderer.invoke("studio:open"),
  openAddon: (id: "vlyrics" | "vtheme" | "vlume") => ipcRenderer.invoke("addon:open", id),
  // Which add-ons this Vifug has: as chosen in the Windows installer, and the
  // choice in force (for the Window menu and the taskbar / Dock menu).
  addonsInstallChoice: () => ipcRenderer.invoke("addons:install-choice"),
  setAddons: (on: Partial<Record<"vlyrics" | "vtheme" | "vlume", boolean>>) => ipcRenderer.invoke("addons:set", on),
  // .vtheme / .vsong files opened with Vifug from the system.
  onOpenDesignFile: (cb: (file: { name: string; text: string }) => void) => {
    const listener = (_: unknown, file: { name: string; text: string }) => cb(file);
    ipcRenderer.on("design:open", listener);
    return () => ipcRenderer.removeListener("design:open", listener);
  },
  onMenuAction: (cb: (action: string) => void) => {
    const listener = (_: unknown, action: string) => cb(action);
    ipcRenderer.on("menu:action", listener);
    return () => ipcRenderer.removeListener("menu:action", listener);
  },
});
