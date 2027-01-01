import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Bot, Check, ChevronRight, Copy, Pause, Play, Plus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { VButton } from "./bits";
import { useDialog } from "../hooks/use-dialog";
import { useMedia } from "../hooks/use-media";
import { useSongList } from "../hooks/use-songs";
import { usePresentationList } from "../hooks/use-presentations";
import { useT } from "../lib/i18n";
import { api } from "../lib/api";
import { getDesktopAPI } from "../lib/desktop";
import {
  DAY_NAMES,
  describeAction,
  describeStart,
  describeTrigger,
  newId,
  type Action,
  type ActionKind,
  type AutoRule,
  type AutopilotConfig,
  type ScheduleStep,
  type StepStart,
  type Trigger,
  type TriggerKind,
  needsHearing,
} from "../lib/autopilot";
import type { AutopilotController } from "../hooks/use-autopilot";

const field =
  "rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-[13px] outline-none focus:border-[var(--v-accent)]";
const label = "text-[11px] font-medium uppercase tracking-wide text-[var(--v-text-faint)]";

/* ------------------------------------------------------------------ */
/* The card in the operator's side column                              */
/* ------------------------------------------------------------------ */

export function AutopilotPanel({ ap, save, hearing, onHear }: { ap: AutopilotController; save: (c: AutopilotConfig) => void; hearing: boolean; onHear: () => void }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const c = ap.config;
  const step = c.schedule[ap.step];
  const next = c.schedule[ap.step + 1];
  const last = ap.log.find((l) => l.outcome !== "info");
  return (
    <div className="border-b border-[var(--v-border)] p-3" data-testid="autopilot-panel">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
          <Bot className="h-3.5 w-3.5" /> {tr("Autopilot")}
        </span>
        <button
          onClick={() => save({ ...c, enabled: !c.enabled })}
          aria-pressed={c.enabled}
          aria-label={tr("Autopilot")}
          className={`relative h-5 w-9 rounded-full transition-colors ${c.enabled ? "bg-[var(--v-accent)]" : "bg-[var(--v-surface-3)]"}`}
        >
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${c.enabled ? "left-[18px]" : "left-0.5"}`} />
        </button>
      </div>

      {c.enabled && (
        <div className="mb-2 grid grid-cols-3 gap-1" role="radiogroup" aria-label={tr("How autopilot acts")}>
          {(["supervised", "auto", "rehearse"] as const).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={c.mode === m}
              onClick={() => save({ ...c, mode: m })}
              className={`rounded-md border px-1 py-1 text-[11px] ${c.mode === m ? "border-[var(--v-accent)] bg-[var(--v-accent)]/15 text-[var(--v-text)]" : "border-[var(--v-border)] text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"}`}
              title={m === "supervised" ? tr("Each action waits a few seconds so you can stop it") : m === "auto" ? tr("Does everything at once, with nobody at the desk") : tr("Practice: only writes what it would do in the log")}
            >
              {m === "supervised" ? tr("Ask first") : m === "auto" ? tr("Full") : tr("Rehearse")}
            </button>
          ))}
        </div>
      )}

      {/* A warning box only when something switched on is waiting to hear the room; otherwise one quiet line. */}
      {c.enabled && !hearing && needsHearing(c) && (
        <div role="status" className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] leading-snug">
          {tr("Autopilot cannot hear: Auto-Follow is off or the mic is muted. Time, song and schedule steps still work.")}{" "}
          <button onClick={onHear} className="font-medium underline">{tr("Turn on Auto-Follow")}</button>
        </div>
      )}
      {c.enabled && !hearing && !needsHearing(c) && (
        <p className="mb-2 text-[11px] text-[var(--v-text-faint)]">
          {tr("Not listening.")}{" "}
          <button onClick={onHear} className="underline hover:text-[var(--v-text)]">{tr("Turn on Auto-Follow")}</button>
        </p>
      )}

      {/* What is about to happen, to stop or do now. */}
      {ap.pending.map((p) => (
        <PendingBanner key={p.source + p.dueAt} p={p} onCancel={() => ap.cancel(p.source)} onNow={() => ap.doNow(p.source)} />
      ))}

      {c.enabled && c.schedule.length > 0 && (
        <div className="mb-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">
              <span className="text-[var(--v-text-faint)]">{tr("Now")}: </span>
              {step ? step.label : tr("Not started")}
            </span>
            <span className="shrink-0 tabular-nums text-[var(--v-text-faint)]">{Math.max(0, ap.step + 1)}/{c.schedule.length}</span>
          </div>
          {next && (
            <div className="mt-0.5 truncate text-[11px] text-[var(--v-text-faint)]">
              {tr("Next")}: {next.label} · {describeStart(next.start, ap.step < 0)}
            </div>
          )}
          <div className="mt-1.5 flex gap-1">
            <VButton size="sm" variant="subtle" className="flex-1" disabled={!next} onClick={ap.advance}>
              <ChevronRight className="h-3.5 w-3.5" /> {tr("Next step")}
            </VButton>
            <VButton size="sm" variant="ghost" onClick={ap.restartSchedule} title={tr("Back to the first step")} aria-label={tr("Back to the first step")}>
              <RotateCcw className="h-3.5 w-3.5" />
            </VButton>
          </div>
        </div>
      )}

      {c.enabled && (
        <div className="mb-2 flex items-center gap-1.5 text-[11px] text-[var(--v-text-faint)]">
          <span className={`h-1.5 w-1.5 rounded-full ${ap.paused ? "bg-amber-400" : c.mode === "rehearse" ? "bg-sky-400" : "bg-[var(--v-ok)]"}`} />
          <span className="min-w-0 flex-1 truncate">
            {ap.paused ? tr("Paused: nothing will be done until you resume") : last ? `${last.label}: ${last.did}` : (hearing ? tr("Listening. Rules: {n}", { n: String(c.rules.filter((r) => r.enabled).length) }) : tr("Watching the screen and the clock"))}
          </span>
          <button onClick={() => ap.setPaused(!ap.paused)} className="rounded p-0.5 hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]" title={ap.paused ? tr("Resume") : tr("Pause")} aria-label={ap.paused ? tr("Resume") : tr("Pause")}>
            {ap.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}

      <VButton size="sm" variant="subtle" className="w-full" onClick={() => setOpen(true)}>
        {tr("Rules and schedule")}
      </VButton>
      {!c.enabled && (
        <p className="mt-1.5 text-[11px] leading-snug text-[var(--v-text-faint)]">
          {tr("Runs the service by itself from your rules: when the reading is done, when a flyer is mentioned, at a set time. Uses what Auto-Follow hears.")}
        </p>
      )}
      {open && <AutopilotEditor ap={ap} save={save} onClose={() => setOpen(false)} />}
    </div>
  );
}

function PendingBanner({ p, onCancel, onNow }: { p: AutopilotController["pending"][number]; onCancel: () => void; onNow: () => void }) {
  const tr = useT();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((p.dueAt - now) / 1000));
  return (
    <div className="mb-2 rounded-md border border-[var(--v-accent)] bg-[var(--v-accent)]/10 p-2 text-[12px]" role="status" data-testid="autopilot-pending">
      <div className="flex items-start gap-2">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--v-accent)] text-[11px] font-semibold tabular-nums text-black">{left}</span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{p.actions.map(describeAction).join(", ")}</div>
          <div className="truncate text-[11px] text-[var(--v-text-faint)]">{p.why}</div>
        </div>
      </div>
      <div className="mt-1.5 flex gap-1">
        <VButton size="sm" variant="subtle" className="flex-1" onClick={onCancel}>
          <X className="h-3.5 w-3.5" /> {tr("Cancel")}
        </VButton>
        <VButton size="sm" variant="primary" className="flex-1" onClick={onNow}>
          <Check className="h-3.5 w-3.5" /> {tr("Do it now")}
        </VButton>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The editor                                                          */
/* ------------------------------------------------------------------ */

type Tab = "rules" | "schedule" | "activity" | "try";

export function AutopilotEditor({ ap, save, onClose }: { ap: AutopilotController; save: (c: AutopilotConfig) => void; onClose: () => void }) {
  const tr = useT();
  const dialog = useDialog();
  const [tab, setTab] = useState<Tab>("rules");
  const c = ap.config;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const setRules = (rules: AutoRule[]) => save({ ...c, rules });
  const setSchedule = (schedule: ScheduleStep[]) => save({ ...c, schedule });

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div
        ref={dialog.ref}
        {...dialog.dialogProps}
        aria-labelledby="autopilot-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(86vh,760px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)] shadow-2xl focus:outline-none"
      >
        <div className="flex items-start gap-3 border-b border-[var(--v-border)] px-5 py-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--v-accent)] to-[var(--v-accent-2)] text-black">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="autopilot-title" className="font-display text-base font-semibold">{tr("Autopilot")}</h2>
            <p className="text-[12px] text-[var(--v-text-faint)]">
              {tr("Tell Vifug what to do and when, and it runs the service with nobody at the desk.")}
            </p>
          </div>
          <button onClick={onClose} aria-label={tr("Close")} className="shrink-0 rounded-md p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]">
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-[var(--v-border)] px-4 pt-2" role="tablist">
          {([
            ["rules", tr("Rules")],
            ["schedule", tr("Schedule")],
            ["try", tr("Try it")],
            ["activity", tr("Activity")],
          ] as const).map(([id, name]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`-mb-px rounded-t-md border-b-2 px-3 py-1.5 text-[13px] ${tab === id ? "border-[var(--v-accent)] text-[var(--v-text)]" : "border-transparent text-[var(--v-text-dim)] hover:text-[var(--v-text)]"}`}
            >
              {name}
              {id === "rules" && c.rules.length > 0 && <span className="ml-1 text-[var(--v-text-faint)]">{c.rules.length}</span>}
              {id === "schedule" && c.schedule.length > 0 && <span className="ml-1 text-[var(--v-text-faint)]">{c.schedule.length}</span>}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === "rules" && <RulesTab rules={c.rules} onChange={setRules} />}
          {tab === "schedule" && <ScheduleTab steps={c.schedule} current={ap.step} onChange={setSchedule} />}
          {tab === "try" && <TryTab ap={ap} />}
          {tab === "activity" && <ActivityTab ap={ap} />}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--v-border)] px-5 py-3 text-[12px]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={c.enabled} onChange={(e) => save({ ...c, enabled: e.target.checked })} />
            {tr("Autopilot on")}
          </label>
          <label className="flex items-center gap-1.5">
            {tr("Ask first, waiting")}
            <input
              type="number" min={0} max={30} value={c.countdown}
              onChange={(e) => save({ ...c, countdown: Math.min(30, Math.max(0, Number(e.target.value) || 0)) })}
              className={`${field} w-14 text-center`} aria-label={tr("Seconds to wait")}
            />
            {tr("seconds")}
          </label>
          <OpenAtLogin />
          <span className="flex-1" />
          <VButton size="sm" variant="primary" onClick={onClose}>{tr("Done")}</VButton>
        </div>
      </div>
    </div>
  );
}

/** Desktop only: open Vifug with the computer, so a computer on a timer runs the service by itself. */
function OpenAtLogin() {
  const tr = useT();
  const desktop = getDesktopAPI();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    desktop?.openAtLogin?.().then(setOn).catch(() => {});
  }, [desktop]);
  if (!desktop?.openAtLogin || on === null) return null;
  return (
    <label className="flex items-center gap-2" title={tr("With autopilot on, Vifug picks up the rules and schedule by itself when it opens.")}>
      <input type="checkbox" checked={on} onChange={(e) => desktop.openAtLogin!(e.target.checked).then(setOn).catch(() => {})} />
      {tr("Open Vifug when this computer starts")}
    </label>
  );
}

/* ---------------- Rules ---------------- */

const TRIGGER_KINDS: { kind: TriggerKind; name: string }[] = [
  { kind: "phrase", name: "Someone says…" },
  { kind: "scripture-end", name: "The Bible reading is finished" },
  { kind: "scripture-start", name: "A Bible passage goes on screen" },
  { kind: "song-end", name: "A song ends" },
  { kind: "song-start", name: "A song starts" },
  { kind: "silence", name: "Nobody speaks for a while" },
  { kind: "time", name: "At a time of day" },
];

function blankTrigger(kind: TriggerKind): Trigger {
  switch (kind) {
    case "phrase": return { kind, phrases: [] };
    case "silence": return { kind, seconds: 30 };
    case "time": return { kind, at: "10:00" };
    default: return { kind } as Trigger;
  }
}

function RulesTab({ rules, onChange }: { rules: AutoRule[]; onChange: (r: AutoRule[]) => void }) {
  const tr = useT();
  const add = (r?: Partial<AutoRule>) =>
    onChange([...rules, { id: newId(), enabled: true, when: { kind: "phrase", phrases: [] }, then: [], ...r }]);
  const put = (i: number, r: AutoRule) => onChange(rules.map((x, j) => (j === i ? r : x)));
  return (
    <div className="space-y-3">
      <AiRuleBox onRule={(r) => add(r)} />
      {rules.length === 0 && (
        <div className="rounded-lg border border-dashed border-[var(--v-border)] p-4 text-[13px] text-[var(--v-text-dim)]">
          <p className="mb-2">{tr("No rules yet. A rule is: when something happens, do something. For example:")}</p>
          <div className="flex flex-wrap gap-1.5">
            <VButton size="sm" variant="subtle" onClick={() => add({ name: tr("After the reading"), when: { kind: "scripture-end" }, then: [{ kind: "clear" }] })}>
              {tr("After the reading, clear the screen")}
            </VButton>
            <VButton size="sm" variant="subtle" onClick={() => add({ name: tr("Offering"), when: { kind: "phrase", phrases: ["offering", "tithes"] }, then: [] })}>
              {tr("When the offering is mentioned, show a flyer")}
            </VButton>
            <VButton size="sm" variant="subtle" onClick={() => add({ name: tr("Quiet"), when: { kind: "silence", seconds: 60 }, then: [{ kind: "clear" }] })}>
              {tr("After a minute of quiet, clear")}
            </VButton>
          </div>
        </div>
      )}
      {rules.map((r, i) => (
        <RuleCard
          key={r.id}
          rule={r}
          onChange={(x) => put(i, x)}
          onDelete={() => onChange(rules.filter((_, j) => j !== i))}
          onCopy={() => onChange([...rules.slice(0, i + 1), { ...r, id: newId(), name: r.name ? `${r.name} 2` : undefined }, ...rules.slice(i + 1)])}
        />
      ))}
      <VButton size="sm" variant="subtle" onClick={() => add()}>
        <Plus className="h-3.5 w-3.5" /> {tr("Add a rule")}
      </VButton>
    </div>
  );
}

function RuleCard({ rule, onChange, onDelete, onCopy }: { rule: AutoRule; onChange: (r: AutoRule) => void; onDelete: () => void; onCopy: () => void }) {
  const tr = useT();
  return (
    <div className={`rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3 ${rule.enabled ? "" : "opacity-60"}`} data-testid="autopilot-rule">
      <div className="mb-2 flex items-center gap-2">
        <input type="checkbox" checked={rule.enabled} onChange={(e) => onChange({ ...rule, enabled: e.target.checked })} aria-label={tr("Rule on")} />
        <input
          value={rule.name ?? ""}
          onChange={(e) => onChange({ ...rule, name: e.target.value || undefined })}
          placeholder={describeTrigger(rule.when)}
          className={`${field} min-w-0 flex-1 font-medium`}
          aria-label={tr("Rule name")}
        />
        <button onClick={onCopy} className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]" title={tr("Copy")} aria-label={tr("Copy")}>
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button onClick={onDelete} className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-live)]" title={tr("Delete")} aria-label={tr("Delete")}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <div className={`${label} mb-1`}>{tr("When")}</div>
          <TriggerEditor trigger={rule.when} kinds={TRIGGER_KINDS} onChange={(when) => onChange({ ...rule, when })} />
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[var(--v-text-dim)]">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!rule.once} onChange={(e) => onChange({ ...rule, once: e.target.checked || undefined })} />
              {tr("Only once per service")}
            </label>
            {rule.when.kind === "phrase" && (
              <label className="flex items-center gap-1">
                {tr("Not again for")}
                <input
                  type="number" min={0} max={3600} value={rule.cooldown ?? 60}
                  onChange={(e) => onChange({ ...rule, cooldown: Math.max(0, Number(e.target.value) || 0) })}
                  className={`${field} w-16 py-0.5 text-center`} aria-label={tr("Seconds before it can happen again")}
                />
                {tr("s")}
              </label>
            )}
          </div>
        </div>
        <div>
          <div className={`${label} mb-1`}>{tr("Then")}</div>
          <ActionList actions={rule.then} onChange={(then) => onChange({ ...rule, then })} />
        </div>
      </div>
    </div>
  );
}

function TriggerEditor({ trigger, kinds, onChange }: { trigger: Trigger; kinds: { kind: TriggerKind; name: string }[]; onChange: (t: Trigger) => void }) {
  const tr = useT();
  const [phraseText, setPhraseText] = useState(trigger.kind === "phrase" ? trigger.phrases.join(", ") : "");
  useEffect(() => {
    if (trigger.kind === "phrase" && trigger.phrases.join(", ") !== phraseText.split(",").map((x) => x.trim()).filter(Boolean).join(", ")) {
      setPhraseText(trigger.phrases.join(", "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);
  return (
    <div className="space-y-1.5">
      <select value={trigger.kind} onChange={(e) => onChange(blankTrigger(e.target.value as TriggerKind))} className={`${field} w-full`} aria-label={tr("When")}>
        {kinds.map((k) => <option key={k.kind} value={k.kind}>{tr(k.name)}</option>)}
      </select>
      {trigger.kind === "phrase" && (
        <input
          value={phraseText}
          onChange={(e) => {
            setPhraseText(e.target.value);
            onChange({ kind: "phrase", phrases: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) });
          }}
          placeholder={tr("Words, separated by commas: building fund, new building")}
          className={`${field} w-full`}
          aria-label={tr("Words to listen for")}
        />
      )}
      {trigger.kind === "silence" && (
        <label className="flex items-center gap-1.5 text-[12px]">
          <input type="number" min={5} max={3600} value={trigger.seconds} onChange={(e) => onChange({ ...trigger, seconds: Math.max(5, Number(e.target.value) || 5) })} className={`${field} w-20 text-center`} aria-label={tr("Seconds")} />
          {tr("seconds")}
        </label>
      )}
      {trigger.kind === "time" && (
        <div className="space-y-1.5">
          <input type="time" value={trigger.at} onChange={(e) => onChange({ ...trigger, at: e.target.value })} className={`${field} w-32`} aria-label={tr("Time")} />
          <div className="flex flex-wrap gap-1">
            {DAY_NAMES.map((d, i) => {
              const on = trigger.days?.includes(i) ?? false;
              return (
                <button
                  key={d}
                  onClick={() => {
                    const days = on ? (trigger.days ?? []).filter((x) => x !== i) : [...(trigger.days ?? []), i].sort();
                    onChange({ ...trigger, days: days.length ? days : undefined });
                  }}
                  aria-pressed={on}
                  className={`rounded px-1.5 py-0.5 text-[11px] ${on ? "bg-[var(--v-accent)] text-black" : "bg-[var(--v-surface-3)] text-[var(--v-text-dim)]"}`}
                >
                  {tr(d).slice(0, 3)}
                </button>
              );
            })}
            {!trigger.days?.length && <span className="text-[11px] text-[var(--v-text-faint)]">{tr("every day")}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Actions ---------------- */

const ACTION_KINDS: { kind: ActionKind; name: string }[] = [
  { kind: "media", name: "Show a picture or flyer" },
  { kind: "song", name: "Show a song" },
  { kind: "verse", name: "Show a Bible verse" },
  { kind: "deck", name: "Show a presentation" },
  { kind: "next-slide", name: "Next slide" },
  { kind: "camera", name: "Put a camera on" },
  { kind: "camera-off", name: "Take the camera off" },
  { kind: "clear", name: "Clear the screen" },
  { kind: "blank", name: "Blank the screen" },
  { kind: "timer", name: "Start a countdown" },
  { kind: "stream", name: "Live stream" },
  { kind: "record", name: "Recording" },
];

function blankAction(kind: ActionKind): Action {
  switch (kind) {
    case "media": return { kind, mediaId: "", name: "" };
    case "song": return { kind, songId: "", title: "" };
    case "verse": return { kind, ref: "" };
    case "deck": return { kind, deckId: "", title: "" };
    case "camera": return { kind, sourceId: "", name: "", layout: "full" };
    case "timer": return { kind, minutes: 5 };
    case "stream": return { kind, on: true };
    case "record": return { kind, on: true };
    default: return { kind } as Action;
  }
}

export function ActionList({ actions, onChange }: { actions: Action[]; onChange: (a: Action[]) => void }) {
  const tr = useT();
  return (
    <div className="space-y-1.5">
      {actions.map((a, i) => (
        <div key={i} className="flex items-start gap-1">
          <div className="min-w-0 flex-1"><ActionEditor action={a} onChange={(x) => onChange(actions.map((y, j) => (j === i ? x : y)))} /></div>
          <button onClick={() => onChange(actions.filter((_, j) => j !== i))} className="mt-1 rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-live)]" aria-label={tr("Remove")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <select
        value=""
        onChange={(e) => e.target.value && onChange([...actions, blankAction(e.target.value as ActionKind)])}
        className={`${field} w-full text-[var(--v-text-dim)]`}
        aria-label={tr("Add something to do")}
      >
        <option value="">{actions.length ? tr("+ and also…") : tr("+ Do this…")}</option>
        {ACTION_KINDS.map((k) => <option key={k.kind} value={k.kind}>{tr(k.name)}</option>)}
      </select>
    </div>
  );
}

function useCameras() {
  const [cams, setCams] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices?.().then((d) =>
      setCams(d.filter((x) => x.kind === "videoinput").map((x, i) => ({ id: x.deviceId, name: x.label || `Camera ${i + 1}` }))),
    ).catch(() => {});
  }, []);
  return cams;
}

function ActionEditor({ action: a, onChange }: { action: Action; onChange: (a: Action) => void }) {
  const tr = useT();
  const media = useMedia();
  const songs = useSongList("");
  const decks = usePresentationList();
  const cams = useCameras();
  const pics = useMemo(() => (media.data ?? []).filter((m) => m.type === "image" || m.type === "video"), [media.data]);
  const name = (m: { name?: string; uri: string }) => (m.name ?? m.uri.split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "");
  const head = <div className="mb-1 text-[12px] font-medium">{tr(ACTION_KINDS.find((k) => k.kind === a.kind)?.name ?? a.kind)}</div>;

  switch (a.kind) {
    case "media":
      return (
        <div className="rounded-md bg-[var(--v-surface-3)]/50 p-1.5">
          {head}
          <div className="flex gap-1">
            <select value={a.mediaId} onChange={(e) => { const m = pics.find((x) => x.id === e.target.value); if (m) onChange({ ...a, mediaId: m.id, name: name(m) }); }} className={`${field} min-w-0 flex-1`} aria-label={tr("Picture")}>
              <option value="">{tr("Choose…")}</option>
              {pics.map((m) => <option key={m.id} value={m.id}>{name(m)}{m.role === "flyer" ? " ★" : ""}</option>)}
            </select>
            <input
              type="number" min={0} max={3600} value={a.seconds ?? ""} placeholder={tr("stay")}
              onChange={(e) => onChange({ ...a, seconds: Number(e.target.value) > 0 ? Number(e.target.value) : undefined })}
              className={`${field} w-16 text-center`} title={tr("Seconds on screen, then back to what was there. Empty: it stays.")} aria-label={tr("Seconds on screen")}
            />
          </div>
          {a.mediaId && pics.find((x) => x.id === a.mediaId)?.type === "image" && (
            <img src={pics.find((x) => x.id === a.mediaId)!.url} alt="" className="mt-1 h-12 rounded object-cover" />
          )}
        </div>
      );
    case "song":
      return (
        <div className="rounded-md bg-[var(--v-surface-3)]/50 p-1.5">
          {head}
          <select value={a.songId} onChange={(e) => { const s = songs.data?.find((x) => x.id === e.target.value); if (s) onChange({ ...a, songId: s.id, title: s.title }); }} className={`${field} w-full`} aria-label={tr("Song")}>
            <option value="">{tr("Choose…")}</option>
            {(songs.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </div>
      );
    case "verse":
      return (
        <div className="rounded-md bg-[var(--v-surface-3)]/50 p-1.5">
          {head}
          <input value={a.ref} onChange={(e) => onChange({ ...a, ref: e.target.value })} placeholder="John 3:16-18" className={`${field} w-full`} aria-label={tr("Bible reference")} />
        </div>
      );
    case "deck":
      return (
        <div className="rounded-md bg-[var(--v-surface-3)]/50 p-1.5">
          {head}
          <div className="flex gap-1">
            <select value={a.deckId} onChange={(e) => { const d = decks.data?.find((x) => x.id === e.target.value); if (d) onChange({ ...a, deckId: d.id, title: d.title }); }} className={`${field} min-w-0 flex-1`} aria-label={tr("Presentation")}>
              <option value="">{tr("Choose…")}</option>
              {(decks.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
            <input type="number" min={1} value={a.slide ?? 1} onChange={(e) => onChange({ ...a, slide: Math.max(1, Number(e.target.value) || 1) })} className={`${field} w-14 text-center`} title={tr("Slide")} aria-label={tr("Slide")} />
          </div>
        </div>
      );
    case "camera":
      return (
        <div className="rounded-md bg-[var(--v-surface-3)]/50 p-1.5">
          {head}
          <div className="flex gap-1">
            <select value={a.sourceId} onChange={(e) => { const c = cams.find((x) => `camera:${x.id}` === e.target.value); if (c) onChange({ ...a, sourceId: `camera:${c.id}`, name: c.name }); }} className={`${field} min-w-0 flex-1`} aria-label={tr("Camera")}>
              <option value="">{cams.length ? tr("Choose…") : tr("No camera found")}</option>
              {cams.map((c) => <option key={c.id} value={`camera:${c.id}`}>{c.name}</option>)}
            </select>
            <select value={a.layout} onChange={(e) => onChange({ ...a, layout: e.target.value as "full" | "pip" | "overlay" })} className={field} aria-label={tr("Layout")}>
              <option value="full">{tr("Full screen")}</option>
              <option value="pip">{tr("Side by side")}</option>
              <option value="overlay">{tr("Words over it")}</option>
            </select>
          </div>
        </div>
      );
    case "timer":
      return (
        <div className="rounded-md bg-[var(--v-surface-3)]/50 p-1.5">
          {head}
          <div className="flex gap-1">
            <input type="number" min={1} max={599} value={a.minutes} onChange={(e) => onChange({ ...a, minutes: Math.max(1, Number(e.target.value) || 1) })} className={`${field} w-16 text-center`} aria-label={tr("Minutes")} />
            <input value={a.label ?? ""} onChange={(e) => onChange({ ...a, label: e.target.value || undefined })} placeholder={tr("Label (optional)")} className={`${field} min-w-0 flex-1`} aria-label={tr("Label")} />
          </div>
        </div>
      );
    case "stream":
    case "record":
      return (
        <div className="rounded-md bg-[var(--v-surface-3)]/50 p-1.5">
          {head}
          <select value={a.on ? "on" : "off"} onChange={(e) => onChange({ ...a, on: e.target.value === "on" })} className={`${field} w-full`} aria-label={a.kind === "stream" ? tr("Live stream") : tr("Recording")}>
            <option value="on">{a.kind === "stream" ? tr("Start the live stream") : tr("Start recording")}</option>
            <option value="off">{a.kind === "stream" ? tr("Stop the live stream") : tr("Stop recording")}</option>
          </select>
        </div>
      );
    default:
      return <div className="rounded-md bg-[var(--v-surface-3)]/50 px-2 py-1.5 text-[12px] font-medium">{tr(describeAction(a))}</div>;
  }
}

/* ---------------- Plain words → a rule ---------------- */

function AiRuleBox({ onRule }: { onRule: (r: Partial<AutoRule>) => void }) {
  const tr = useT();
  const media = useMedia();
  const songs = useSongList("");
  const decks = usePresentationList();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setErr("");
    try {
      const res = await api.autopilot.rule.$post({
        json: {
          text,
          media: (media.data ?? []).filter((m) => m.type === "image" || m.type === "video").slice(0, 200).map((m) => ({ id: m.id, name: (m.name ?? m.uri.split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "") })),
          songs: (songs.data ?? []).slice(0, 400).map((s) => ({ id: s.id, name: s.title })),
          decks: (decks.data ?? []).slice(0, 200).map((d) => ({ id: d.id, name: d.title })),
        },
      });
      const data = (await res.json()) as { rule?: Partial<AutoRule>; error?: string };
      if (!res.ok || !data.rule) throw new Error(data.error || tr("That could not be turned into a rule."));
      onRule(data.rule);
      setText("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium">
        <Sparkles className="h-4 w-4 text-[var(--v-accent)]" /> {tr("Say it in your own words")}
      </div>
      <div className="flex gap-1.5">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void go()}
          placeholder={tr("When the pastor says building fund, show the building flyer for 30 seconds")}
          className={`${field} min-w-0 flex-1`}
          aria-label={tr("Describe a rule")}
        />
        <VButton size="sm" variant="primary" disabled={busy || !text.trim()} onClick={() => void go()}>
          {busy ? tr("Working…") : tr("Make rule")}
        </VButton>
      </div>
      {err && <p className="mt-1.5 text-[12px] text-[var(--v-live)]">{err}</p>}
      <p className="mt-1.5 text-[11px] text-[var(--v-text-faint)]">{tr("Uses your Claude key from Settings. Check the rule it makes before the service.")}</p>
    </div>
  );
}

/* ---------------- Schedule ---------------- */

const STEP_EVENT_KINDS = TRIGGER_KINDS.filter((k) => k.kind !== "time");

function ScheduleTab({ steps, current, onChange }: { steps: ScheduleStep[]; current: number; onChange: (s: ScheduleStep[]) => void }) {
  const tr = useT();
  const put = (i: number, s: ScheduleStep) => onChange(steps.map((x, j) => (j === i ? s : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const n = [...steps];
    [n[i], n[j]] = [n[j]!, n[i]!];
    onChange(n);
  };
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-[var(--v-text-dim)]">
        {tr("The order of service, one step after another. Each step starts at a time, a while after the step before, when something happens, or when Next is pressed, and puts things on screen.")}
      </p>
      {steps.map((s, i) => (
        <div key={s.id} className={`rounded-lg border bg-[var(--v-surface-2)] p-3 ${i === current ? "border-[var(--v-accent)]" : "border-[var(--v-border)]"}`} data-testid="autopilot-step">
          <div className="mb-2 flex items-center gap-2">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--v-surface-3)] text-[11px] tabular-nums">{i + 1}</span>
            <input value={s.label} onChange={(e) => put(i, { ...s, label: e.target.value })} placeholder={tr("Step name, e.g. Opening song")} className={`${field} min-w-0 flex-1 font-medium`} aria-label={tr("Step name")} />
            <button onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] disabled:opacity-30" aria-label={tr("Move up")}><ArrowUp className="h-3.5 w-3.5" /></button>
            <button onClick={() => move(i, 1)} disabled={i === steps.length - 1} className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] disabled:opacity-30" aria-label={tr("Move down")}><ArrowDown className="h-3.5 w-3.5" /></button>
            <button onClick={() => onChange(steps.filter((_, j) => j !== i))} className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-live)]" aria-label={tr("Delete")}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <div className={`${label} mb-1`}>{tr("Starts")}</div>
              <StartEditor start={s.start} first={i === 0} onChange={(start) => put(i, { ...s, start })} />
            </div>
            <div>
              <div className={`${label} mb-1`}>{tr("Then")}</div>
              <ActionList actions={s.actions} onChange={(actions) => put(i, { ...s, actions })} />
            </div>
          </div>
        </div>
      ))}
      <VButton size="sm" variant="subtle" onClick={() => onChange([...steps, { id: newId(), label: "", start: steps.length ? { kind: "manual" } : { kind: "time", at: "10:00" }, actions: [] }])}>
        <Plus className="h-3.5 w-3.5" /> {tr("Add a step")}
      </VButton>
    </div>
  );
}

function StartEditor({ start, first, onChange }: { start: StepStart; first: boolean; onChange: (s: StepStart) => void }) {
  const tr = useT();
  const kinds: { id: StepStart["kind"]; name: string }[] = [
    { id: "manual", name: "When Next is pressed" },
    { id: "time", name: "At a time of day" },
    { id: "after", name: first ? "A while after the schedule starts" : "A while after the step before" },
    { id: "event", name: "When something happens" },
  ];
  return (
    <div className="space-y-1.5">
      <select
        value={start.kind}
        onChange={(e) => {
          const k = e.target.value as StepStart["kind"];
          onChange(k === "time" ? { kind: k, at: "10:00" } : k === "after" ? { kind: k, seconds: 300 } : k === "event" ? { kind: k, trigger: { kind: "scripture-end" } } : { kind: "manual" });
        }}
        className={`${field} w-full`}
        aria-label={tr("Starts")}
      >
        {kinds.map((k) => <option key={k.id} value={k.id}>{tr(k.name)}</option>)}
      </select>
      {start.kind === "time" && <input type="time" value={start.at} onChange={(e) => onChange({ ...start, at: e.target.value })} className={`${field} w-32`} aria-label={tr("Time")} />}
      {start.kind === "after" && (
        <label className="flex items-center gap-1.5 text-[12px]">
          <input type="number" min={0} max={600} value={Math.round(start.seconds / 60 * 10) / 10} onChange={(e) => onChange({ ...start, seconds: Math.max(0, Math.round((Number(e.target.value) || 0) * 60)) })} className={`${field} w-20 text-center`} step={0.5} aria-label={tr("Minutes")} />
          {tr("minutes")}
        </label>
      )}
      {start.kind === "event" && (
        <TriggerEditor trigger={start.trigger} kinds={STEP_EVENT_KINDS} onChange={(t) => t.kind !== "time" && onChange({ kind: "event", trigger: t })} />
      )}
    </div>
  );
}

/* ---------------- Try it / Activity ---------------- */

function TryTab({ ap }: { ap: AutopilotController }) {
  const tr = useT();
  const [text, setText] = useState("");
  const [result, setResult] = useState<ReturnType<AutopilotController["tryText"]> | null>(null);
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-[var(--v-text-dim)]">{tr("Type what someone might say to see which rules would act. Nothing goes on screen.")}</p>
      <div className="flex gap-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && setResult(ap.tryText(text))} placeholder={tr("We will now receive the offering")} className={`${field} min-w-0 flex-1`} aria-label={tr("A sentence to try")} />
        <VButton size="sm" variant="primary" onClick={() => setResult(ap.tryText(text))}>{tr("Try")}</VButton>
      </div>
      {result && (result.length === 0 ? (
        <p className="text-[13px] text-[var(--v-text-faint)]">{tr("No rule would act on that.")}</p>
      ) : (
        <ul className="space-y-1.5">
          {result.map((f) => (
            <li key={f.source} className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2 text-[13px]">
              <div className="font-medium">{f.label}</div>
              <div className="text-[12px] text-[var(--v-text-dim)]">{f.actions.map(describeAction).join(", ") || tr("(nothing to do yet)")}</div>
              <div className="text-[11px] text-[var(--v-text-faint)]">{f.why}</div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

function ActivityTab({ ap }: { ap: AutopilotController }) {
  const tr = useT();
  const color = { done: "text-[var(--v-ok)]", cancelled: "text-amber-400", rehearsed: "text-sky-400", failed: "text-[var(--v-live)]", info: "text-[var(--v-text-faint)]" } as const;
  const word = { done: tr("Done"), cancelled: tr("Cancelled"), rehearsed: tr("Rehearsed"), failed: tr("Failed"), info: "" } as const;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] text-[var(--v-text-dim)]">{tr("Everything autopilot did, newest first.")}</p>
        {ap.log.length > 0 && <VButton size="sm" variant="ghost" onClick={ap.clearLog}>{tr("Clear")}</VButton>}
      </div>
      {ap.log.length === 0 ? (
        <p className="text-[13px] text-[var(--v-text-faint)]">{tr("Nothing yet.")}</p>
      ) : (
        <ul className="divide-y divide-[var(--v-border)] text-[12px]">
          {ap.log.map((l, i) => (
            <li key={i} className="flex gap-2 py-1.5">
              <span className="w-[4.5rem] shrink-0 whitespace-nowrap tabular-nums text-[var(--v-text-faint)]">{new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{l.label}</span>
                {l.did && <span className="text-[var(--v-text-dim)]"> · {l.did}</span>}
                <span className="block text-[11px] text-[var(--v-text-faint)]">{l.why}</span>
              </span>
              <span className={`shrink-0 ${color[l.outcome]}`}>{word[l.outcome]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
