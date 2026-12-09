/** Controls for how a lower third sits over video: shared by the capture picker and the Media tab. */

const V_POS = ["top", "center", "bottom"] as const;
const H_POS = ["left", "center", "right"] as const;

/** 3x3 anchor picker for where text sits inside the lower-third band. */
export function TextPlacementGrid({
  vertical,
  horizontal,
  onChange,
}: {
  vertical: "top" | "center" | "bottom";
  horizontal: "left" | "center" | "right";
  onChange: (v: "top" | "center" | "bottom", h: "left" | "center" | "right") => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[12px] text-[var(--v-text-faint)]">Text placement</span>
      <div className="grid w-[84px] grid-cols-3 gap-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] p-1">
        {V_POS.map((v) =>
          H_POS.map((h) => {
            const active = v === vertical && h === horizontal;
            return (
              <button
                key={`${v}-${h}`}
                onClick={() => onChange(v, h)}
                aria-label={`${v} ${h}`}
                className={`grid h-6 w-6 place-items-center rounded-sm transition-colors ${
                  active ? "bg-[var(--v-accent)]" : "bg-[var(--v-surface-2)] hover:bg-[var(--v-border)]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${active ? "bg-black" : "bg-[var(--v-text-faint)]"}`}
                />
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}

/** Small labeled slider, reused for the lower-third band's width/height. */
export function OverlaySlider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[12px] text-[var(--v-text-faint)]">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="text-[var(--v-text)]">{value}%</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-[var(--v-accent)]"
      />
    </label>
  );
}

