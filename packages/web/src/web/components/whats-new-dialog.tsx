import { useEffect, useState } from "react";
import { PartyPopper, X } from "lucide-react";
import type { useDesktop } from "../hooks/use-desktop";
import { useDialog } from "../hooks/use-dialog";
import { isEmbeddedApp, tabletVersion } from "../lib/tablet-shell";
import { changesSince, parseChangelog, SEEN_KEY, updatedFrom, type ChangeSection } from "../lib/whats-new";
import { useT } from "../lib/i18n";
import { ReleaseNotes } from "./update-dialog";

/**
 * Shown once, the first time the app opens after an update: what the new
 * version changed, so nobody has to find out on Sunday that the mixer moved.
 * Not on a fresh install (everything is new then), and not again for the
 * same version.
 */
export function useWhatsNew(desktop: ReturnType<typeof useDesktop>) {
  const [shown, setShown] = useState<{ version: string; sections: ChangeSection[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const fake = localStorage.getItem("vifug-fake-version");
      const current =
        fake ??
        (desktop?.getAppVersion ? await desktop.getAppVersion().catch(() => null) : null) ??
        (isEmbeddedApp() ? tabletVersion() : null);
      if (!current || cancelled) return;
      const from = updatedFrom(current, localStorage);
      localStorage.setItem(SEEN_KEY, current);
      if (!from) return;
      const all = parseChangelog(typeof __RECENT_CHANGES__ === "string" ? __RECENT_CHANGES__ : "");
      const sections = changesSince(all, from.from, current);
      if (sections.length) setShown({ version: current, sections });
    })();
    return () => {
      cancelled = true;
    };
  }, [desktop]);
  return { shown, close: () => setShown(null) };
}

export function WhatsNewDialog({ version, sections, onClose }: { version: string; sections: ChangeSection[]; onClose: () => void }) {
  const tr = useT();
  const dialog = useDialog();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div
        ref={dialog.ref}
        {...dialog.dialogProps}
        aria-labelledby="whats-new-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)] shadow-2xl focus:outline-none"
      >
        <div className="flex items-start gap-3 border-b border-[var(--v-border)] px-5 py-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--v-accent)] to-[var(--v-accent-2)] text-black">
            <PartyPopper className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="whats-new-title" className="font-display text-base font-semibold">
              {tr("Vifug is updated")} · {version.replace(/^v/, "")}
            </h2>
            <p className="text-[12px] text-[var(--v-text-faint)]">{tr("Here is what is new. Your songs, media and settings are as you left them.")}</p>
          </div>
          <button
            onClick={onClose}
            aria-label={tr("Close")}
            className="shrink-0 rounded-md p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="v-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4" data-no-translate>
          {sections.map((s) => (
            <section key={s.version}>
              <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                {s.version}
                {s.date && <span className="ml-2 font-normal normal-case tracking-normal">{s.date}</span>}
              </p>
              <ReleaseNotes markdown={s.notes} />
            </section>
          ))}
        </div>
        <div className="flex justify-end border-t border-[var(--v-border)] px-5 py-3">
          <button
            onClick={onClose}
            autoFocus
            className="rounded-md bg-[var(--v-accent)] px-4 py-2 text-[13px] font-semibold text-black hover:opacity-90"
          >
            {tr("Got it")}
          </button>
        </div>
      </div>
    </div>
  );
}
