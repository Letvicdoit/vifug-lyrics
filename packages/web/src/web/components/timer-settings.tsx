import { MediaPicker } from "./media-picker";
import { t as tr } from "../lib/i18n";
import { DEFAULT_TIMER, DEFAULT_TIMER_BG, TIMER_TEMPLATES, type ServiceTimer } from "../lib/timer";
import type { AppSettings } from "../hooks/use-settings";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { clockText, newItem, scheduleOf, scheduleTimes, totalSec } from "../lib/timer-schedule";
import { formatTimer } from "../lib/timer";

const card = "rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] p-4";
const label = "mb-1.5 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]";
const field =
  "w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]";

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex-1 rounded-md border px-2 py-2 text-[13px] leading-tight transition-colors ${
        on
          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
          : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Settings > Timer: everything about how the service timer looks and where it
 * shows. Starting it, its length and its position stay in the operator's
 * sidebar, since those are used mid-service; this is the set-and-forget part.
 */
export function TimerSettings({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const t: ServiceTimer = { ...DEFAULT_TIMER, ...(settings?.timer ?? {}) };
  const set = (patch: Partial<ServiceTimer>) => patchSettings({ timer: { ...t, ...patch } });
  const bg = t.bg ?? DEFAULT_TIMER_BG;
  const setBg = (patch: Partial<NonNullable<ServiceTimer["bg"]>>) => set({ bg: { ...bg, ...patch } });
  const centred = t.position === "center";
  const sched = scheduleOf(t);
  const setSched = (patch: Partial<typeof sched>) => set({ schedule: { ...sched, ...patch } });
  const setItem = (i: number, patch: Partial<(typeof sched.items)[number]>) =>
    setSched({ items: sched.items.map((it, n) => (n === i ? { ...it, ...patch } : it)) });
  const move = (i: number, d: number) => {
    const items = [...sched.items];
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    // Keep following the same item if it is the one being run.
    const index = sched.index === i ? j : sched.index === j ? i : sched.index;
    setSched({ items, index });
  };
  const times = scheduleTimes(sched.items, Date.now());
  const small = "rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]";

  return (
    <div className="space-y-4">
      <section className={card}>
        <span className={label}>Schedule</span>
        <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
          Write the whole service as a list - each item has a name and a length - and the timer runs
          them one after another. Press <b>Start schedule</b> in the Timer panel on the main screen.
          Give an item a start time to hold it until then: if the one before finishes early the timer
          counts down to that time, and if it runs late the item starts straight away.
        </p>
        {sched.items.length === 0 && (
          <p className="mb-3 rounded-md border border-dashed border-[var(--v-border)] p-3 text-center text-[12px] text-[var(--v-text-faint)]">
            No items yet.
          </p>
        )}
        <ol className="space-y-2">
          {sched.items.map((it, i) => {
            const mins = Math.floor(it.durationSec / 60);
            const secs = it.durationSec % 60;
            const running = sched.active && sched.index === i;
            return (
              <li
                key={it.id}
                className={`rounded-lg border p-2 ${running ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]" : "border-[var(--v-border)]"}`}
              >
                <div className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-center text-[12px] text-[var(--v-text-faint)]">{i + 1}</span>
                  <input
                    aria-label={`Item ${i + 1} name`}
                    value={it.title}
                    onChange={(e) => setItem(i, { title: e.target.value })}
                    placeholder="Name, e.g. Worship"
                    className={`${small} min-w-0 flex-1`}
                  />
                  <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-[var(--v-text-faint)] hover:text-[var(--v-text)] disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label="Move down" disabled={i === sched.items.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-[var(--v-text-faint)] hover:text-[var(--v-text)] disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                  <button
                    type="button"
                    aria-label="Remove item"
                    onClick={() => setSched({ items: sched.items.filter((_, n) => n !== i), index: Math.min(sched.index, Math.max(0, sched.items.length - 2)) })}
                    className="rounded p-1 text-[var(--v-text-faint)] hover:text-red-400"
                  ><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-7 text-[12px] text-[var(--v-text-dim)]">
                  <label className="flex items-center gap-1">
                    <input type="number" min={0} max={599} aria-label={`Item ${i + 1} minutes`} value={mins}
                      onChange={(e) => setItem(i, { durationSec: Math.max(0, Number(e.target.value) || 0) * 60 + secs })}
                      className={`${small} w-16 text-center tabular-nums`} /> min
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="number" min={0} max={59} aria-label={`Item ${i + 1} seconds`} value={secs}
                      onChange={(e) => setItem(i, { durationSec: mins * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0)) })}
                      className={`${small} w-16 text-center tabular-nums`} /> sec
                  </label>
                  <label className="flex items-center gap-1">
                    Start at
                    <input type="time" aria-label={`Item ${i + 1} start time`} value={it.startAt ?? ""}
                      onChange={(e) => setItem(i, { startAt: e.target.value || undefined })}
                      className={`${small} w-28`} />
                  </label>
                  {!sched.active && times[i] && (
                    <span className="text-[11px] text-[var(--v-text-faint)]">if started now: {clockText(times[i].start)}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSched({ items: [...sched.items, newItem(`Item ${sched.items.length + 1}`)] })}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-[13px] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
          ><Plus className="h-4 w-4" /> Add item</button>
          {sched.items.length > 0 && (
            <span className="text-[12px] text-[var(--v-text-faint)]">
              Total {formatTimer(totalSec(sched.items) * 1000)}
            </span>
          )}
          {sched.items.length > 0 && (
            <button
              type="button"
              onClick={() => setSched({ items: [], index: 0, active: false, waiting: false })}
              className="ml-auto text-[12px] text-[var(--v-text-faint)] hover:text-red-400"
            >Clear all</button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--v-text-dim)]">
          <span>Start the schedule by itself at</span>
          <span className="flex items-center gap-2">
            <input
              type="time"
              aria-label="Start the schedule at"
              value={sched.autoStartAt ?? ""}
              onChange={(e) => setSched({ autoStartAt: e.target.value || undefined, lastAutoDay: undefined })}
              className={`${small} w-28`}
            />
            {sched.autoStartAt && (
              <button type="button" onClick={() => setSched({ autoStartAt: undefined })} className="text-[12px] text-[var(--v-text-faint)] hover:text-[var(--v-text)]">Clear</button>
            )}
          </span>
        </div>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          Runs once a day at that time, with no button to press - for a service that starts at the same time every week.
          Vifug must be open on the operator screen then.
        </p>
        <label className="mt-3 flex items-center justify-between text-sm text-[var(--v-text-dim)]">
          Move on to the next item by itself
          <input type="checkbox" checked={sched.auto} onChange={(e) => setSched({ auto: e.target.checked })} className="accent-[var(--v-accent)]" />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          With this off, the timer runs over zero until you press Next in the Timer panel.
          The schedule advances while the Vifug operator screen is open.
        </p>
      </section>

      <p className="text-sm text-[var(--v-text-dim)]">
        Start, pause and reset the timer, set how long it runs and choose its position from the{" "}
        <b>Timer</b> panel on the main screen. Everything else is here.
      </p>

      <section className={card}>
        <span className={label}>Look</span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            aria-pressed={t.look !== "broadcast"}
            onClick={() => set({ look: "plain" })}
            className={`rounded-md border p-1.5 text-left text-[12px] transition-colors ${t.look !== "broadcast" ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"}`}
          >
            <span className="grid aspect-video place-items-center rounded-sm bg-[#101018] font-mono text-[15px] font-bold text-white" aria-hidden="true">04:58</span>
            <span className="mt-1 block font-medium">Plain digits</span>
          </button>
          {TIMER_TEMPLATES.map((tp) => {
            const words = { label: tr(tp.patch.label ?? ""), subLabel: tr(tp.patch.subLabel ?? "") };
            const on = t.look === "broadcast" && t.label === words.label && t.subLabel === words.subLabel;
            return (
              <button
                key={tp.id}
                type="button"
                aria-pressed={on}
                onClick={() => set({ ...tp.patch, ...words })}
                className={`rounded-md border p-1.5 text-left text-[12px] transition-colors ${on ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"}`}
              >
                <span className="flex aspect-video flex-col items-center justify-center rounded-sm leading-none" style={{ background: tp.patch.bg?.color }} aria-hidden="true">
                  <span className="text-[6px] font-bold uppercase text-white">{words.label}</span>
                  <span className="my-[2px] text-[15px] font-extrabold text-white" style={{ fontFamily: "Impact, Archivo, sans-serif" }}>04:58</span>
                  <span className="text-[5px] font-bold uppercase" style={{ color: tp.patch.subColor }}>{words.subLabel}</span>
                </span>
                <span className="mt-1 block font-medium">{tp.label}</span>
              </button>
            );
          })}
        </div>
        {t.look === "broadcast" && (
          <label className="mt-3 block">
            <span className={label}>Line under the digits</span>
            <div className="flex items-center gap-2">
              <input placeholder="e.g. Viewing will continue shortly" value={t.subLabel ?? ""} onChange={(e) => set({ subLabel: e.target.value })} className={field} />
              <input type="color" aria-label="Colour of the line under the digits" value={/^#[0-9a-f]{6}$/i.test(t.subColor ?? "") ? t.subColor : "#f6d43c"} onChange={(e) => set({ subColor: e.target.value })} className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]" />
            </div>
          </label>
        )}
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          A ready-made screen fills the whole screen with its background; pick a picture or video under Background to use your own.
        </p>
      </section>

      <section className={card}>
        <span className={label}>Show it on</span>
        <div className="flex gap-2">
          {([
            { k: "live" as const, l: "Main screen", hint: "The projector and any extra screens - what the congregation sees" },
            { k: "stage" as const, l: "Stage display", hint: "The stage display at /#/stage - the platform's own monitor" },
            { k: "stream" as const, l: "Stream", hint: "The OBS / vMix browser source at /#/stream" },
          ]).map((o) => (
            <button
              key={o.k}
              type="button"
              title={o.hint}
              aria-pressed={t.screens[o.k]}
              onClick={() => set({ screens: { ...t.screens, [o.k]: !t.screens[o.k] } })}
              className={`flex-1 rounded-md border px-2 py-2 text-[13px] leading-tight transition-colors ${
                t.screens[o.k]
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
              }`}
            >
              {o.l}
            </button>
          ))}
        </div>
        {!t.screens.live && !t.screens.stage && !t.screens.stream && (
          <p className="mt-2 text-[12px] text-amber-500">Not showing anywhere - pick a screen above.</p>
        )}
      </section>

      <section className={card}>
        <span className={label}>Counting</span>
        <div className="flex gap-2">
          {(["countdown", "countup"] as const).map((m) => (
            <Choice key={m} on={t.mode === m} onClick={() => set({ mode: m, running: false, frozenMs: null, anchor: null })}>
              {m === "countdown" ? "Count down" : "Count up"}
            </Choice>
          ))}
        </div>
        {t.mode === "countdown" && (
          <label className="mt-3 flex items-center justify-between text-sm text-[var(--v-text-dim)]">
            Keep counting past zero
            <input type="checkbox" checked={t.overrun} onChange={(e) => set({ overrun: e.target.checked })} className="accent-[var(--v-accent)]" />
          </label>
        )}
        <label className="mt-3 block">
          <span className={label}>Label above the digits (optional)</span>
          <input
            placeholder="e.g. Service starts in"
            value={t.label}
            onChange={(e) => set({ label: e.target.value })}
            className={field}
          />
        </label>
      </section>

      <section className={card}>
        <span className={label}>Size</span>
        {centred ? (
          <label className="block text-sm text-[var(--v-text-dim)]">
            {t.fillPct ?? 90}% of the screen width
            <input
              type="range" min={20} max={100} step={5}
              aria-label="Timer size"
              value={t.fillPct ?? 90}
              onChange={(e) => set({ fillPct: Number(e.target.value) })}
              className="w-full accent-[var(--v-accent)]"
            />
          </label>
        ) : (
          <div className="flex gap-2">
            {(["small", "medium", "large"] as const).map((z) => (
              <Choice key={z} on={t.size === z} onClick={() => set({ size: z })}>
                {z[0].toUpperCase() + z.slice(1)}
              </Choice>
            ))}
          </div>
        )}
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          {centred
            ? "In the centre the timer fills the screen. Make the digits bigger or smaller here."
            : "Small, medium and large apply in a corner. Choose Centre in the Timer panel to fill the screen."}
        </p>
      </section>

      <section className={card}>
        <span className={label}>Digit colour</span>
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label="Timer digit colour"
            value={/^#[0-9a-f]{6}$/i.test(t.color) ? t.color : "#ffffff"}
            onChange={(e) => set({ color: e.target.value })}
            className="h-10 w-16 shrink-0 cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]"
          />
          {/* Quick picks for the usual pairings with a dark, light or coloured backdrop. */}
          {["#FFFFFF", "#000000", "#FFD54A", "#7DD3FC", "#86EFAC", "#FCA5A5"].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Digit colour ${c}`}
              onClick={() => set({ color: c })}
              style={{ background: c }}
              className={`h-8 w-8 shrink-0 rounded-full border-2 ${t.color.toLowerCase() === c.toLowerCase() ? "border-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
            />
          ))}
        </div>
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          Pick whatever suits the background. The digits still turn amber for the last seconds of a
          countdown and red once it runs over, so that warning is not lost.
        </p>
      </section>

      <section className={card}>
        <span className={label}>Background</span>
        <div className="flex gap-2">
          {([
            { k: "none" as const, l: "None" },
            { k: "color" as const, l: "Colour" },
            { k: "media" as const, l: "Picture / video" },
          ]).map((o) => (
            <Choice key={o.k} on={bg.kind === o.k} onClick={() => setBg({ kind: o.k })}>
              {o.l}
            </Choice>
          ))}
        </div>
        {bg.kind === "color" && (
          <input
            type="color"
            aria-label="Timer background colour"
            value={/^#[0-9a-f]{6}$/i.test(bg.color) ? bg.color : "#101018"}
            onChange={(e) => setBg({ color: e.target.value })}
            className="mt-3 h-10 w-full cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]"
          />
        )}
        {bg.kind === "media" && (
          <div className="mt-3">
            <MediaPicker activeId={bg.mediaId} onSelect={(id) => setBg({ mediaId: id })} defaultMuted />
          </div>
        )}
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          {centred
            ? "In the centre the background fills the whole screen."
            : "In a corner the background is a small panel behind the digits."}
        </p>
      </section>
    </div>
  );
}
