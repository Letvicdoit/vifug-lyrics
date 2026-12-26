/**
 * "What's new" after an update.
 *
 * The notes come from CHANGELOG.md, read when the app is built (vite.config.ts
 * puts the newest sections in __RECENT_CHANGES__), so they are there with no
 * internet. The pop-up shows once per update, with every version newer than
 * the one used last, so someone who skipped a few releases sees them all.
 */

export type ChangeSection = { version: string; date: string; notes: string };

/** "## [1.59.10] — 2026-12-26" sections of a changelog, newest first, without [Unreleased]. */
export function parseChangelog(text: string, max = 8): ChangeSection[] {
  const out: ChangeSection[] = [];
  const parts = text.replace(/\r\n?/g, "\n").split(/^## /m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf("\n");
    const head = nl < 0 ? part : part.slice(0, nl);
    const m = /^\[?v?(\d+\.\d+\.\d+)\]?\s*(?:[—–-]\s*(.+))?$/.exec(head.trim());
    if (!m) continue;
    const notes = (nl < 0 ? "" : part.slice(nl + 1))
      .split("\n")
      // "Tablet 2.17.9: the same changes in the tablet and phone apps." says nothing new.
      .filter((l) => !/^\s*-\s*Tablet \d+\.\d+\.\d+: the same changes/i.test(l))
      .join("\n")
      .trim();
    out.push({ version: m[1]!, date: (m[2] ?? "").trim(), notes });
    if (out.length >= max) break;
  }
  return out;
}

function ver(v: string): number[] | null {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
export function compareVersions(a: string, b: string): number {
  const x = ver(a);
  const y = ver(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

/**
 * The sections to show after moving from `from` to `to`: those newer than
 * `from` and not newer than `to`. The tablet has its own version numbers, so
 * when no section matches `to` the newest one is shown alone.
 */
export function changesSince(sections: ChangeSection[], from: string | null, to: string): ChangeSection[] {
  const inRange = sections.filter(
    (s) => compareVersions(s.version, to) <= 0 && (!from || compareVersions(s.version, from) > 0) && s.notes,
  );
  if (inRange.length) return inRange.slice(0, 5);
  return sections.filter((s) => s.notes).slice(0, 1);
}

export const SEEN_KEY = "vifug:whats-new-seen";

/**
 * What to do on launch with this version: null when nothing (a first install,
 * or this version already seen), else the version used before (may be null
 * for someone updating from a build older than this pop-up).
 */
export function updatedFrom(current: string, storage: Pick<Storage, "getItem" | "length" | "key">): { from: string | null } | null {
  const seen = storage.getItem(SEEN_KEY);
  if (seen) return compareVersions(current, seen) > 0 ? { from: seen } : null;
  // Nothing stored: a fresh install has no other Vifug keys either; someone who
  // used an older build without this pop-up does.
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i) ?? "";
    if (k !== SEEN_KEY && /^vifug[-:.]/.test(k)) return { from: null };
  }
  return null;
}
