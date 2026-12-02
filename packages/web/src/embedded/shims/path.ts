/** `node:path` (POSIX flavour) for the tablet build. */
export const sep = "/";

function normalizeParts(parts: string[], absolute: boolean): string[] {
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else if (!absolute) out.push("..");
    } else out.push(p);
  }
  return out;
}

export function join(...segments: string[]): string {
  const joined = segments.filter(Boolean).join("/");
  if (!joined) return ".";
  const absolute = joined.startsWith("/");
  const out = normalizeParts(joined.split("/"), absolute).join("/");
  return (absolute ? "/" : "") + out || (absolute ? "/" : ".");
}

export function resolve(...segments: string[]): string {
  let acc = "";
  for (let i = segments.length - 1; i >= 0 && !acc.startsWith("/"); i--) {
    if (segments[i]) acc = acc ? `${segments[i]}/${acc}` : segments[i];
  }
  if (!acc.startsWith("/")) acc = `/${acc}`;
  return "/" + normalizeParts(acc.split("/"), true).join("/");
}

export function basename(p: string, ext?: string): string {
  const base = p.replace(/\/+$/, "").split("/").pop() ?? "";
  return ext && base.endsWith(ext) ? base.slice(0, -ext.length) : base;
}

export function extname(p: string): string {
  const base = basename(p);
  const i = base.lastIndexOf(".");
  return i <= 0 ? "" : base.slice(i);
}

export function dirname(p: string): string {
  const trimmed = p.replace(/\/+$/, "");
  const i = trimmed.lastIndexOf("/");
  if (i === -1) return ".";
  return i === 0 ? "/" : trimmed.slice(0, i);
}

export default { sep, join, resolve, basename, extname, dirname };
