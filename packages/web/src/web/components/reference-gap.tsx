import { Minus, Plus } from "lucide-react";
import { useT } from "../lib/i18n";

/** The gap the screen uses when none is set: 0.45 of the reference's own size, in verse sizes. */
export function usualReferenceGap(referenceSize: number | null | undefined): number {
  return Math.round(0.45 * (referenceSize ?? 55));
}

const MIN = 0;
const MAX = 150;
const STEP = 5;

/**
 * The space between a Bible reference and its verse, as a percentage of the
 * verse's size. Minus pulls the verse up towards the reference, plus pushes it
 * down. `compact` is the stepper on the Bible tab; the full one with a slider
 * lives in Settings.
 */
export function ReferenceGapControl({
  value,
  referenceSize,
  onChange,
  compact = false,
}: {
  value: number | null | undefined;
  referenceSize: number | null | undefined;
  onChange: (v: number | null) => void;
  compact?: boolean;
}) {
  const t = useT();
  const shown = value ?? usualReferenceGap(referenceSize);
  const set = (v: number) => onChange(Math.max(MIN, Math.min(MAX, Math.round(v / STEP) * STEP)));
  const btn =
    "grid h-7 w-7 place-items-center rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] text-[var(--v-text)] hover:border-[var(--v-accent)] disabled:opacity-40";
  const minus = (
    <button type="button" className={btn} onClick={() => set(shown - STEP)} disabled={shown <= MIN} aria-label={t("Move the verse closer to the reference")} title={t("Move the verse closer to the reference")}>
      <Minus className="h-3.5 w-3.5" />
    </button>
  );
  const plus = (
    <button type="button" className={btn} onClick={() => set(shown + STEP)} disabled={shown >= MAX} aria-label={t("Move the verse further from the reference")} title={t("Move the verse further from the reference")}>
      <Plus className="h-3.5 w-3.5" />
    </button>
  );
  if (compact) {
    return (
      <span className="flex items-center gap-1 text-[12px] text-[var(--v-text-faint)]" title={t("Space between the reference and the verse")}>
        {t("Gap")}
        {minus}
        <span className="w-7 text-center tabular-nums text-[var(--v-text)]">{shown}</span>
        {plus}
      </span>
    );
  }
  return (
    <div className="mb-4">
      <span className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
        <span>{t("Space between reference and verse · {n}% of the verse", { n: shown })}</span>
        {value != null && (
          <button type="button" onClick={() => onChange(null)} className="normal-case tracking-normal text-[var(--v-accent)] hover:underline">
            {t("Reset")}
          </button>
        )}
      </span>
      <div className="flex items-center gap-2">
        {minus}
        <input
          type="range"
          min={MIN}
          max={MAX}
          step={STEP}
          value={shown}
          aria-label={t("Space between reference and verse")}
          onChange={(e) => set(Number(e.target.value))}
          className="w-full accent-[var(--v-accent)]"
        />
        {plus}
      </div>
    </div>
  );
}
