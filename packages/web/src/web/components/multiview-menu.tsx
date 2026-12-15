import { useEffect, useRef, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { VButton } from "./bits";
import type { ElectronAPI, DisplayInfo } from "../lib/desktop";

/*
 * "Multiview" in the top bar: open it over this window, in a window of its
 * own, or straight onto another monitor.
 *
 * The desktop app can put a window on a chosen display. A browser can too,
 * where it offers the Window Management API (Chrome and Edge, after asking);
 * elsewhere the new window opens and is dragged to the other screen by hand.
 */

type ScreenDetailed = { label?: string; availLeft: number; availTop: number; availWidth: number; availHeight: number; isPrimary?: boolean };
type WindowWithScreens = Window & { getScreenDetails?: () => Promise<{ screens: ScreenDetailed[] }> };

const MULTIVIEW_PATH = "/#/multiview";

function openPopup(screen?: ScreenDetailed) {
  const features = screen
    ? `popup,left=${screen.availLeft},top=${screen.availTop},width=${screen.availWidth},height=${screen.availHeight}`
    : "popup,width=1280,height=720";
  window.open(MULTIVIEW_PATH, "vifug-multiview", features);
}

/**
 * The Multiview choices themselves: open here, in a window, or on a chosen
 * screen. Shown under the top bar's Multiview button, and in the browser's
 * Menu (the desktop app has them in its Window menu).
 */
export function MultiviewMenuItems({
  desktop,
  onOpenHere,
  onDone,
}: {
  desktop: ElectronAPI | null;
  onOpenHere: () => void;
  onDone: () => void;
}) {
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [browserScreens, setBrowserScreens] = useState<ScreenDetailed[] | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (desktop?.openMultiview) desktop.listDisplays().then(setDisplays).catch(() => {});
  }, [desktop]);

  const canPlaceInBrowser = !desktop && typeof (window as WindowWithScreens).getScreenDetails === "function";
  const askForScreens = async () => {
    try {
      const d = await (window as WindowWithScreens).getScreenDetails!();
      setBrowserScreens(d.screens);
    } catch {
      setBrowserScreens([]);
    }
  };

  const url = `${window.location.origin}${MULTIVIEW_PATH}`;
  const item =
    "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]";
  const done = onDone;

  return (
    <>
      <button role="menuitem" className={item} onClick={() => { onOpenHere(); done(); }}>
        Open Multiview in this window
      </button>

      {desktop?.openMultiview ? (
        <>
          <div className="mt-1 border-t border-[var(--v-border)] px-2.5 pb-1 pt-2 text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
            Send Multiview to a screen
          </div>
          {displays.map((d, i) => (
            <button
              key={d.id}
              role="menuitem"
              className={item}
              onClick={() => {
                void desktop.openMultiview?.({ displayId: d.id, fullscreen: true }).catch(() => {});
                done();
              }}
            >
              {displayName(d, i)}
            </button>
          ))}
          <button
            role="menuitem"
            className={item}
            onClick={() => {
              void desktop.closeMultiview?.().catch(() => {});
              done();
            }}
          >
            Close the multiview window
          </button>
        </>
      ) : (
        <>
          <button role="menuitem" className={item} onClick={() => { openPopup(); done(); }}>
            Open Multiview in a new window
          </button>
          {canPlaceInBrowser && browserScreens === null && (
            <button role="menuitem" className={item} onClick={() => void askForScreens()}>
              Send Multiview to another screen...
            </button>
          )}
          {browserScreens?.map((s, i) => (
            <button key={i} role="menuitem" className={item} onClick={() => { openPopup(s); done(); }}>
              {s.label || `Screen ${i + 1}`}
              {s.isPrimary ? " (this one)" : ""}
            </button>
          ))}
          {browserScreens?.length === 0 && (
            <p className="px-2.5 py-1.5 text-[12px] text-[var(--v-text-faint)]">
              The browser did not allow it. Open a new window and drag it to the other screen.
            </p>
          )}
        </>
      )}

      <div className="px-2.5 pt-1 text-[12px] text-[var(--v-text-faint)]">
        On another device, open
        <button
          className="mt-1 block w-full truncate rounded bg-[var(--v-surface-3)] px-2 py-1 text-left font-mono text-[11px] text-[var(--v-text)]"
          title="Copy the address"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "Copied" : url}
        </button>
        <span className="mt-1 block pb-1">Preview shows only on this computer; every live output shows anywhere.</span>
      </div>
    </>
  );
}

export function MultiviewMenu({ desktop, onOpenHere }: { desktop: ElectronAPI | null; onOpenHere: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <VButton
        variant="ghost"
        size="sm"
        onClick={() => setOpen((o) => !o)}
        aria-label="Multiview"
        aria-expanded={open}
        title="Multiview - Preview, Program and every output on one screen"
      >
        <LayoutGrid className="h-4 w-4" /> <span className="hidden lg:inline">Multiview</span>
      </VButton>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-72 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-1.5 shadow-xl"
        >
          <MultiviewMenuItems desktop={desktop} onOpenHere={onOpenHere} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

function displayName(d: DisplayInfo, i: number) {
  return `${d.label || `Display ${i + 1}`}${d.isPrimary ? " (main)" : ""} - ${d.size.width}x${d.size.height}`;
}
