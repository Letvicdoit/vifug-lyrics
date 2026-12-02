/**
 * The Vifug tablet app (Android and iOS) is a thin native shell: a start page
 * bundled inside the app asks which Vifug to open, then the shell shows that
 * server full screen. The shell adds "VifugTablet/<version>" to the browser's
 * user agent, which is how the page knows it is inside it.
 */
export function isTabletShell(): boolean {
  return typeof navigator !== "undefined" && /VifugTablet\//.test(navigator.userAgent);
}

/**
 * Address of the shell's own start page, where the server and the screen to
 * open are chosen. Android serves the bundled page from https://localhost and
 * iOS from capacitor://localhost; `#change` stops it from reconnecting at once.
 */
export function tabletShellHome(): string {
  const android = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  return `${android ? "https" : "capacitor"}://localhost/#change`;
}
