import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { type useUpdateCheck } from "../hooks/use-update-check";
import { DownloadBar, installText } from "./update-progress";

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
  const phase = update.install.phase;
  // A finished download always shows: it is waiting for the operator to say when.
  if (!release || update.dialogOpen) return null;
  if (hiddenTag === release.tag && phase !== "ready" && phase !== "error") return null;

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
      <span className="min-w-0 flex-1">
        {phase === "idle" ? (
          <>
            <strong className="font-semibold">Vifug {release.tag.replace(/^v/i, "")} is out.</strong>{" "}
            Update to get the new features and fixes.
          </>
        ) : (
          <span className={phase === "error" ? "text-amber-300" : undefined}>{installText(update.install)}</span>
        )}
        <DownloadBar install={update.install} className="mt-1 max-w-md" />
      </span>
      <span className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={update.openDialog}
          className="rounded-md px-2.5 py-1 text-[12px] font-medium text-[var(--v-accent)] hover:bg-[var(--v-accent)]/15"
        >
          See what&rsquo;s new
        </button>
        {phase === "ready" ? (
          <button
            type="button"
            onClick={update.restartAndInstall}
            className="rounded-md bg-[var(--v-accent)] px-3 py-1 text-[12px] font-semibold text-black hover:brightness-110"
          >
            Restart and update
          </button>
        ) : phase === "idle" || phase === "error" ? (
          <button
            type="button"
            onClick={update.startUpdate}
            title={update.canSelfUpdate ? "Downloads here, then Vifug closes, installs it and opens again" : "Opens the download page"}
            className="rounded-md bg-[var(--v-accent)] px-3 py-1 text-[12px] font-semibold text-black hover:brightness-110"
          >
            {phase === "error" ? "Try again" : "Update now"}
          </button>
        ) : null}
        {phase === "idle" && (
        <button
          type="button"
          onClick={hide}
          aria-label="Hide until the next launch"
          title="Hide until the next launch"
          className="grid h-6 w-6 place-items-center rounded-md text-[var(--v-text-muted)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        )}
      </span>
    </div>
  );
}
