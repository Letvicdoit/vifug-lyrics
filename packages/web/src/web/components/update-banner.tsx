import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { DOWNLOAD_PAGE, type useUpdateCheck } from "../hooks/use-update-check";

/*
 * The strip across the top of the app when a newer Vifug is out.
 *
 * The launch dialog can be waved away for good, and the Update pill is easy
 * to miss, so churches kept running old builds for months. This stays in
 * sight on every launch until the app is updated. Closing it hides it until
 * the next launch; "Skip this version" in the dialog hides it for that
 * version.
 */
const HIDDEN_KEY = "vifug-update-banner-hidden";

export function UpdateBanner({ update }: { update: ReturnType<typeof useUpdateCheck> }) {
  const release = update.available;
  const [hiddenTag, setHiddenTag] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(HIDDEN_KEY);
    } catch {
      return null;
    }
  });
  if (!release || hiddenTag === release.tag || update.dialogOpen) return null;

  const hide = () => {
    try {
      sessionStorage.setItem(HIDDEN_KEY, release.tag);
    } catch {
      /* private mode: hidden for this render only */
    }
    setHiddenTag(release.tag);
  };

  return (
    <div
      aria-live="polite"
      className="relative z-30 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--v-accent)]/40 bg-[var(--v-accent-soft)] px-4 py-1.5 text-[13px] text-[var(--v-text)]"
    >
      <Sparkles className="h-4 w-4 shrink-0 text-[var(--v-accent)]" aria-hidden />
      <span className="min-w-0">
        <strong className="font-semibold">Vifug {release.tag.replace(/^v/i, "")} is out.</strong>{" "}
        Update to get the new features and fixes.
      </span>
      <span className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={update.openDialog}
          className="rounded-md px-2.5 py-1 text-[12px] font-medium text-[var(--v-accent)] hover:bg-[var(--v-accent)]/15"
        >
          See what&rsquo;s new
        </button>
        <a
          href={release.url || DOWNLOAD_PAGE}
          target="_blank"
          rel="noreferrer"
          className="rounded-md bg-[var(--v-accent)] px-3 py-1 text-[12px] font-semibold text-black hover:brightness-110"
        >
          Update now
        </a>
        <button
          type="button"
          onClick={hide}
          aria-label="Hide until the next launch"
          title="Hide until the next launch"
          className="grid h-6 w-6 place-items-center rounded-md text-[var(--v-text-muted)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </span>
    </div>
  );
}
