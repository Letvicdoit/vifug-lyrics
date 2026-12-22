/**
 * Another computer running Vifug, shown as a capture.
 *
 * Every Vifug serves its live screen to the network at
 * `http://<its address>:<port>/#/projector` (the "Live view" in Settings), so
 * a second laptop's output can be put on this one's screen like any web page:
 * the words, background and video exactly as that laptop shows them. The
 * operator only needs to type the other laptop's address; this works out the
 * rest.
 */

export const VIFUG_LIVE_PATH = "/#/projector";

/** Is this link another Vifug's live screen? */
export function isVifugLiveUrl(u: URL): boolean {
  return u.hash.startsWith("#/projector");
}

/**
 * The live-screen address of the Vifug at `input`: a bare address
 * ("192.168.1.20"), one with a port ("192.168.1.20:5173"), or any link to
 * that Vifug ("http://192.168.1.20:5173/#/remote"). Without a port, this
 * Vifug's own port is used, since both run the same app.
 */
export function vifugLiveUrl(input: string, defaultPort: string): { url: string } | { error: string } {
  const raw = input.trim();
  if (!raw) return { error: "Type the other laptop's address, for example 192.168.1.20." };
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
  } catch {
    return { error: "That does not look like an address. It looks like 192.168.1.20 (four numbers with dots)." };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { error: "The address should start with http://" };
  if (!u.hostname) return { error: "Type the other laptop's address, for example 192.168.1.20." };
  const port = u.port || (/^https?:\/\/[^/]+:\d+/i.test(raw) ? "" : defaultPort);
  return { url: `${u.protocol}//${u.hostname}${port ? `:${port}` : ""}${VIFUG_LIVE_PATH}` };
}
