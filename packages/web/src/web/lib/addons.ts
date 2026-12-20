/**
 * The add-on apps: VLyrics, VTheme and Vlume.
 *
 * Each is a part of Vifug that also works as an app of its own, installed on
 * its own and opened from its own icon, while still being Vifug underneath:
 * the same library, the same screens, the same live output. On a computer the
 * add-on installer joins a running Vifug (or runs Vifug's server itself); in a
 * browser or on a phone each one installs from its own page (#/vlyrics,
 * #/vtheme, #/vlume) with its own name and icon - see index.html and the
 * manifest-*.webmanifest files.
 */
import { getDesktopAPI } from "./desktop";
import { isTabletShell } from "./tablet-shell";

export type AddonId = "vlyrics" | "vtheme" | "vlume";

export type Addon = {
  id: AddonId;
  name: string;
  /** What it does, in a few words. */
  tagline: string;
  /** A sentence or two for the Add-ons page. */
  blurb: string;
  route: string;
  /** The icon's colour, also used as the app's accent. */
  color: string;
  icon: string;
};

export const ADDONS: Addon[] = [
  {
    id: "vlyrics",
    name: "VLyrics",
    tagline: "Songs a few words at a time",
    blurb:
      "Play any song like a lyric video: the main word big, the words that lead into it beside it. Pick a song and a look, then tap along or let the tempo move it on.",
    route: "/vlyrics",
    color: "#f59e0b",
    icon: "/addon-vlyrics.svg",
  },
  {
    id: "vtheme",
    name: "VTheme",
    tagline: "Design themes and looks",
    blurb:
      "Vifug Studio as an app of its own: design themes, lyric looks and songs with their own look, and save them as .vtheme and .vsong files to carry to another computer.",
    route: "/vtheme",
    color: "#a78bfa",
    icon: "/addon-vtheme.svg",
  },
  {
    id: "vlume",
    name: "Vlume",
    tagline: "Live visuals on the beat",
    blurb:
      "The Visuals mixer as an app of its own: layers of clips and moving backgrounds, effects that hit on the beat, MIDI controllers, and each screen's own part of the picture.",
    route: "/vlume",
    color: "#22d3ee",
    icon: "/addon-vlume.svg",
  },
];

export const addonById = (id: AddonId): Addon => ADDONS.find((a) => a.id === id)!;

/** Whether this Vifug has an add-on (Settings → Add-ons). Missing means yes. */
export function addonOn(settings: { addons?: Partial<Record<AddonId, boolean>> | null } | undefined | null, id: AddonId): boolean {
  return settings?.addons?.[id] !== false;
}

/** Where the desktop installers are published (the latest GitHub Release). */
const RELEASES = "https://github.com/Letvicdoit/vifug-lyrics/releases/latest/download";

/** The installer for one add-on on one platform. Built by .github/workflows/desktop-build.yml. */
export function addonDownload(id: AddonId, os: "windows" | "mac" | "linux"): string {
  const name = addonById(id).name;
  if (os === "windows") return `${RELEASES}/${name}-Windows-Setup.exe`;
  if (os === "mac") return `${RELEASES}/${name}-Mac-Installer.dmg`;
  return `${RELEASES}/${name}-Linux.AppImage`;
}

/**
 * Open an add-on: its own window in the desktop app, its own tab in a browser,
 * and in the tablet and phone app (one web view, no second window) in place,
 * with "Open Vifug" at the top to come back.
 */
export function openAddon(id: AddonId) {
  if (isTabletShell()) {
    location.hash = addonById(id).route;
    return;
  }
  const desktop = getDesktopAPI();
  if (desktop?.openAddon) {
    void desktop.openAddon(id);
    return;
  }
  if (id === "vtheme" && desktop?.openStudio) {
    void desktop.openStudio();
    return;
  }
  window.open(`${location.origin}${location.pathname}#${addonById(id).route}`, `vifug-${id}`);
}

/** The add-on page this window is showing, if any. */
export function currentAddon(): AddonId | null {
  const m = /^#\/(vlyrics|vtheme|vlume)\b/.exec(location.hash);
  return m ? (m[1] as AddonId) : null;
}

/** Where a VTheme window should open: read by the Studio page. */
export const STUDIO_TAB_KEY = "vifug.studio.openTab";

/** Opens VTheme on its Lyric looks tab, where VLyrics styles are made. */
export function openLyricLooks() {
  try {
    localStorage.setItem(STUDIO_TAB_KEY, "looks");
  } catch {
    /* storage off: VTheme opens on its first tab */
  }
  openAddon("vtheme");
}
