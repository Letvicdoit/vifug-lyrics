import { useEffect, useRef, useState } from "react";
import { publishBeat, publishDeck, subscribeVisuals, visualsNow, visualsSnapshot } from "../lib/visuals-bus";
import { BeatDetector, applyMidi, autoClipAt, beatAt, tapTempo, type VisualDeck } from "../lib/visuals";
import { listenMidi } from "../lib/midi";

/**
 * What keeps the visuals moving while the operator is on another tab:
 * layers on autopilot change clip on the beat, and with the beat coming from
 * the microphone, the tempo and the moment of each beat follow the music.
 *
 * Every Vifug window on this computer mounts it (the operator screen, each
 * projector window, Studio), and they take turns: one window holds a lock and
 * runs it, and when that window closes the next one takes over. So closing
 * the operator window does not stop the beat or the autopilot while a
 * projector is still showing them. There is always exactly one clock deciding
 * when clips change; every screen simply draws what it is sent.
 */
export function VisualsEngine({ micDeviceId }: { micDeviceId: string | null | undefined }) {
  const leader = useEngineLock();
  return leader ? <EngineRun micDeviceId={micDeviceId} /> : null;
}

/** Whether this window is the one that runs the engine. */
function useEngineLock(): boolean {
  const [leader, setLeader] = useState(false);
  useEffect(() => {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks) {
      // No Web Locks (very old browser): run here, as before.
      setLeader(true);
      return;
    }
    let release: (() => void) | null = null;
    let cancelled = false;
    const ac = new AbortController();
    locks
      .request("vifug-visuals-engine", { signal: ac.signal }, () => {
        if (cancelled) return Promise.resolve();
        setLeader(true);
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      })
      .catch(() => {
        /* aborted on the way out */
      });
    return () => {
      cancelled = true;
      ac.abort();
      release?.();
      setLeader(false);
    };
  }, []);
  return leader;
}

function EngineRun({ micDeviceId }: { micDeviceId: string | null | undefined }) {
  const deckRef = useRef<VisualDeck | null>(visualsSnapshot());
  const [source, setSource] = useState(deckRef.current?.beatSource ?? "tap");
  const [anyAuto, setAnyAuto] = useState(false);

  useEffect(
    () =>
      subscribeVisuals((d) => {
        deckRef.current = d;
        setSource(d.beatSource);
        setAnyAuto(d.layers.some((l) => !!l.auto));
      }),
    [],
  );

  // Autopilot: watch for each new beat and move the layers that are due.
  useEffect(() => {
    if (!anyAuto) return;
    let last = Number.NaN;
    const timer = setInterval(() => {
      const d = deckRef.current;
      if (!d) return;
      const { beat } = beatAt(d, visualsNow());
      if (beat === last) return;
      const first = Number.isNaN(last);
      last = beat;
      if (first) return;
      let changed = false;
      const layers = d.layers.map((l) => {
        const to = autoClipAt(l, beat);
        if (to === null || to === l.active) return l;
        changed = true;
        return { ...l, active: to };
      });
      if (changed) publishDeck({ ...d, layers });
    }, 20);
    return () => clearInterval(timer);
  }, [anyAuto]);

  // MIDI controllers: whatever has been linked in the Visuals tab.
  const hasMidi = useRef(false);
  const [midiOn, setMidiOn] = useState(() => !!visualsSnapshot()?.midi.length);
  useEffect(
    () =>
      subscribeVisuals((d) => {
        const on = d.midi.length > 0;
        if (on !== hasMidi.current) {
          hasMidi.current = on;
          setMidiOn(on);
        }
      }),
    [],
  );
  useEffect(() => {
    if (!midiOn && !(deckRef.current?.midi.length)) return;
    const taps: number[] = [];
    return listenMidi((m) => {
      const d = deckRef.current;
      if (!d) return;
      const r = applyMidi(d, m);
      const now = visualsNow();
      if (r.tap) {
        taps.push(now);
        if (taps.length > 16) taps.shift();
        publishBeat(tapTempo(taps) ?? d.bpm, now);
      } else if (r.beat1) {
        publishBeat(d.bpm, now);
      } else if (r.deck !== d) {
        publishDeck(r.deck);
      }
    });
  }, [midiOn]);

  // The beat from the microphone: low-frequency energy jumps are beats.
  useEffect(() => {
    if (source !== "mic" || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;
    let stopped = false;
    const det = new BeatDetector();
    void navigator.mediaDevices
      .getUserMedia({
        audio: {
          ...(micDeviceId ? { deviceId: { exact: micDeviceId } } : {}),
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.2;
        ctx.createMediaStreamSource(s).connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        // The bass: up to about 150 Hz, where a kick drum and a bass line sit.
        const top = Math.max(2, Math.round((150 / (ctx.sampleRate / 2)) * bins.length));
        const loop = () => {
          analyser.getByteFrequencyData(bins);
          let sum = 0;
          for (let i = 1; i < top; i++) sum += bins[i]!;
          const now = visualsNow();
          if (det.feed(sum / (top - 1) / 255, now)) {
            const d = deckRef.current;
            if (d) publishBeat(det.bpm ?? d.bpm, now);
          }
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      })
      .catch(() => {
        /* No microphone, or permission refused: the tapped tempo keeps going. */
      });
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
    };
  }, [source, micDeviceId]);

  return null;
}
