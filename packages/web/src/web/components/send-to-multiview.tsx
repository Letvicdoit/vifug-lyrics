import { useEffect, useRef, useState } from "react";
import { LayoutGrid, Check } from "lucide-react";
import { useSettings } from "../hooks/use-settings";
import { MAIN_SCREEN } from "../lib/screens";
import { readLayout, readSlots, readItems, sendToMultiview, slotLabel, visibleSlotCount, type MultiviewItem } from "../lib/multiview-send";

/*
 * "Send to Multiview": put what is in hand (a capture source, the slide in
 * Preview) into one of the multiview's views. The menu lists the views the
 * current layout shows, with what each shows now, so the operator picks which
 * one to replace.
 */
export function SendToMultiview({
  item,
  disabled,
  compact,
  align = "right",
}: {
  /** Asked when a view is chosen, so it sends what is in hand at that moment. */
  item: () => MultiviewItem | null;
  disabled?: boolean;
  /** Icon only, for tight headers. */
  compact?: boolean;
  align?: "left" | "right";
}) {
  const settings = useSettings().data;
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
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

  useEffect(() => {
    if (sent === null) return;
    const t = setTimeout(() => setSent(null), 2200);
    return () => clearTimeout(t);
  }, [sent]);

  const screens = (settings?.screens ?? []).filter((sc) => sc.id !== MAIN_SCREEN);
  const screenIds = screens.map((sc) => sc.id);
  // Read fresh each time the menu opens: another window may have changed the views.
  const slots = open ? readSlots(screenIds).slice(0, visibleSlotCount(readLayout())) : [];
  const items = open ? readItems() : {};

  const choose = (i: number) => {
    const it = item();
    setOpen(false);
    if (!it) return;
    sendToMultiview(it, i, screenIds);
    setSent(i);
  };

  const label = sent !== null ? `Sent to view ${sent + 1}` : "Send to Multiview";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={disabled ? "Nothing to send yet" : "Show this in one of the Multiview views"}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--v-border)] px-2 py-1 text-[12px] font-medium text-[var(--v-text-muted)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {sent !== null ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <LayoutGrid className="h-3.5 w-3.5" />}
        {(!compact || sent !== null) && <span>{label}</span>}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Choose a Multiview view"
          className={`absolute ${align === "right" ? "right-0" : "left-0"} top-[calc(100%+6px)] z-50 max-h-80 w-64 overflow-y-auto rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-1.5 shadow-xl`}
        >
          <div className="px-2.5 pb-1 pt-1 text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Replace which view?</div>
          {slots.map((key, i) => (
            <button
              key={i}
              type="button"
              role="menuitem"
              onClick={() => choose(i)}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"
            >
              <span className="w-12 shrink-0 tabular-nums text-[var(--v-text-faint)]">View {i + 1}</span>
              <span className="truncate">{slotLabel(key, screens, items)}</span>
            </button>
          ))}
          <p className="mt-1 border-t border-[var(--v-border)] px-2.5 pt-2 text-[12px] text-[var(--v-text-faint)]">
            To see it, open Multiview from Menu, Window (in the desktop app, the Window menu).
          </p>
        </div>
      )}
    </div>
  );
}
