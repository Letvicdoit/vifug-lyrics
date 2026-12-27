import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AutopilotEngine,
  describeAction,
  readAutopilot,
  type Action,
  type AutoEvent,
  type AutopilotConfig,
  type Firing,
} from "../lib/autopilot";
import { ReadingTracker } from "../lib/reading-tracker";
import type { LiveState } from "../lib/live-bus";

/**
 * Runs the autopilot during a service (see lib/autopilot.ts for the rules
 * themselves). It hears what Auto-Follow hears, watches what goes on the
 * screen to tell when a reading is finished or a song has ended, and does
 * what the rules and the schedule say:
 *
 * - supervised: each firing waits `countdown` seconds in a banner, to be
 *   cancelled or done at once;
 * - auto: done straight away;
 * - rehearse: nothing is done, only written to the log, to try the rules
 *   during a practice.
 */

export type AutoLogEntry = { at: number; label: string; why: string; did: string; outcome: "done" | "cancelled" | "rehearsed" | "failed" | "info" };
export type PendingFiring = Firing & { dueAt: number };

const LOG_KEY = "vifug:autopilot-log";
const LOG_MAX = 150;

function loadLog(): AutoLogEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]");
    return Array.isArray(v) ? v.slice(0, LOG_MAX) : [];
  } catch {
    return [];
  }
}

export function useAutopilot(opts: {
  raw: unknown;
  live: LiveState;
  /** Does one action. Throws (or returns false) when it could not. */
  run: (a: Action) => Promise<boolean | void> | boolean | void;
  /** Move the passage on to its next verse when one slide of it has been read. */
  nextVerse: () => void;
  /** Whether the Bible slide on screen ends the passage that was asked for (absent: its last slide does). */
  passageEnd?: (live: LiveState) => boolean;
}) {
  const config: AutopilotConfig = useMemo(() => readAutopilot(opts.raw), [opts.raw]);
  const engineRef = useRef<AutopilotEngine | null>(null);
  const [log, setLog] = useState<AutoLogEntry[]>(loadLog);
  // Kept in a ref as well: actions must run once, outside React's state updaters
  // (which development mode runs twice on purpose).
  const [pending, setPendingState] = useState<PendingFiring[]>([]);
  const pendingRef = useRef<PendingFiring[]>([]);
  const setPending = useCallback((next: PendingFiring[] | ((p: PendingFiring[]) => PendingFiring[])) => {
    pendingRef.current = typeof next === "function" ? next(pendingRef.current) : next;
    setPendingState(pendingRef.current);
  }, []);
  const [step, setStep] = useState(-1);
  const [paused, setPaused] = useState(false);
  const runRef = useRef(opts.run);
  runRef.current = opts.run;
  const nextVerseRef = useRef(opts.nextVerse);
  nextVerseRef.current = opts.nextVerse;
  const passageEndRef = useRef(opts.passageEnd);
  passageEndRef.current = opts.passageEnd;
  const liveRef = useRef(opts.live);
  liveRef.current = opts.live;
  const configRef = useRef(config);
  configRef.current = config;
  const active = config.enabled && !paused;
  const activeRef = useRef(active);
  activeRef.current = active;

  const addLog = useCallback((e: Omit<AutoLogEntry, "at">) => {
    setLog((l) => {
      const next = [{ ...e, at: Date.now() }, ...l].slice(0, LOG_MAX);
      try { localStorage.setItem(LOG_KEY, JSON.stringify(next)); } catch { /* not kept */ }
      return next;
    });
  }, []);

  // A fresh engine each time autopilot is switched on: "once" rules and the schedule start over.
  useEffect(() => {
    if (!config.enabled) {
      engineRef.current = null;
      setStep(-1);
      setPending([]);
      return;
    }
    engineRef.current = new AutopilotEngine(configRef.current);
    setStep(-1);
    addLog({ label: "Autopilot on", why: configRef.current.mode === "rehearse" ? "rehearsal: nothing will go on screen" : configRef.current.mode, did: "", outcome: "info" });
  }, [config.enabled, addLog]);
  useEffect(() => {
    engineRef.current?.setConfig(config);
  }, [config]);

  const perform = useCallback(async (f: Firing) => {
    const did = f.actions.map(describeAction).join(", ");
    if (configRef.current.mode === "rehearse") {
      addLog({ label: f.label, why: f.why, did, outcome: "rehearsed" });
      return;
    }
    let ok = true;
    for (const a of f.actions) {
      try {
        if ((await runRef.current(a)) === false) ok = false;
      } catch {
        ok = false;
      }
    }
    addLog({ label: f.label, why: f.why, did, outcome: ok ? "done" : "failed" });
  }, [addLog]);

  const handle = useCallback((firings: Firing[]) => {
    for (const f of firings) {
      if (f.source.startsWith("step:")) setStep(engineRef.current?.step ?? -1);
      const wait = configRef.current.mode === "supervised" ? configRef.current.countdown : 0;
      if (wait > 0) setPending((p) => [...p, { ...f, dueAt: Date.now() + wait * 1000 }]);
      else void perform(f);
    }
  }, [perform, setPending]);

  /** Something happened. */
  const feed = useCallback((e: AutoEvent) => {
    const eng = engineRef.current;
    if (!eng || !activeRef.current) return;
    handle(eng.feed(e));
  }, [handle]);

  // Supervised firings run when their time comes, unless cancelled.
  useEffect(() => {
    if (!pending.length) return;
    const t = setInterval(() => {
      const now = Date.now();
      const due = pendingRef.current.filter((x) => x.dueAt <= now);
      if (!due.length) return;
      setPending((p) => p.filter((x) => x.dueAt > now));
      due.forEach((x) => void perform(x));
    }, 250);
    return () => clearInterval(t);
  }, [pending.length, perform, setPending]);

  const cancel = useCallback((source?: string) => {
    const gone = pendingRef.current.filter((x) => !source || x.source === source);
    setPending((p) => (source ? p.filter((x) => x.source !== source) : []));
    gone.forEach((x) => addLog({ label: x.label, why: x.why, did: x.actions.map(describeAction).join(", "), outcome: "cancelled" }));
  }, [addLog, setPending]);

  const doNow = useCallback((source: string) => {
    const f = pendingRef.current.find((x) => x.source === source);
    setPending((p) => p.filter((x) => x.source !== source));
    if (f) void perform(f);
  }, [perform, setPending]);

  /** The schedule's Next (here, or from the phone). */
  const advance = useCallback(() => {
    const f = engineRef.current?.advance();
    if (f) handle([f]);
  }, [handle]);

  const restartSchedule = useCallback(() => {
    engineRef.current?.resetSchedule();
    setStep(-1);
  }, []);

  /* ---------------- What goes on the screen ---------------- */

  const reading = useRef(new ReadingTracker());
  const lastHeardAt = useRef(Date.now());
  const prev = useRef<{ kind?: string; key: string; song: string; passage: string; last: boolean; songEndSent: boolean }>({ key: "", song: "", passage: "", last: false, songEndSent: false });
  const live = opts.live;
  const liveText = live.sourceLines.join(" ");
  const isLive = live.status === "live";
  const kind = isLive ? live.kind : undefined;
  const songName = kind === "lyric" ? live.songTitle || "the song" : "";
  const passage = kind === "bible" ? live.sectionLabel || "the passage" : "";
  const lastSlide = live.slideCount > 0 && live.slideIndex >= live.slideCount - 1;

  useEffect(() => {
    const p = prev.current;
    const key = `${kind}|${live.slideId ?? ""}|${liveText}`;
    if (key === p.key) return;
    // A song taken off (or replaced by something else) has ended.
    if (p.song && p.song !== songName && !p.songEndSent) feed({ kind: "song-end", title: p.song });
    if (songName && songName !== p.song) feed({ kind: "song-start", title: songName });
    if (kind === "bible") {
      if (p.kind !== "bible" || p.passage !== passage) feed({ kind: "scripture-start", ref: passage });
      reading.current.start(liveText);
    } else {
      reading.current.stop();
    }
    prev.current = { kind, key, song: songName, passage, last: lastSlide, songEndSent: songName === p.song ? p.songEndSent : false };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, live.slideId, liveText, songName, passage, lastSlide]);

  const readingDone = useCallback(() => {
    const end = passageEndRef.current ? passageEndRef.current(liveRef.current) : prev.current.last;
    if (!end) {
      // One slide of a longer passage: on to its next verse.
      if (activeRef.current && configRef.current.mode !== "rehearse") nextVerseRef.current();
      return;
    }
    feed({ kind: "scripture-end", ref: passage || undefined });
  }, [feed, passage]);

  /** Words heard by Auto-Follow (final lines). */
  const heard = useCallback((text: string) => {
    lastHeardAt.current = Date.now();
    if (reading.current.heard(text)) readingDone();
    feed({ kind: "heard", text });
  }, [feed, readingDone]);

  // The clock: time rules, silence, the end of a reading, the end of a song.
  useEffect(() => {
    if (!config.enabled) return;
    const t = setInterval(() => {
      const now = Date.now();
      if (reading.current.tick(now)) readingDone();
      const p = prev.current;
      // The last slide of a song up, and nobody singing for 8 seconds: the song is over.
      if (p.song && p.last && !p.songEndSent && now - lastHeardAt.current > 8000) {
        p.songEndSent = true;
        feed({ kind: "song-end", title: p.song });
      }
      feed({ kind: "tick" });
    }, 1000);
    return () => clearInterval(t);
  }, [config.enabled, feed, readingDone]);

  /** "Try it": what the rules would do with a sentence, without doing it. */
  const tryText = useCallback((text: string): Firing[] => {
    const eng = new AutopilotEngine({ ...configRef.current, schedule: [] });
    return eng.feed({ kind: "heard", text });
  }, []);

  const clearLog = useCallback(() => {
    setLog([]);
    try { localStorage.removeItem(LOG_KEY); } catch { /* fine */ }
  }, []);

  return {
    config,
    active,
    paused,
    setPaused,
    pending,
    cancel,
    doNow,
    log,
    clearLog,
    step,
    advance,
    restartSchedule,
    heard,
    feed,
    tryText,
    readingProgress: () => reading.current.progress,
  };
}

export type AutopilotController = ReturnType<typeof useAutopilot>;
