import { useEffect, useRef, useState } from "react";
import { publishBeat, publishDeck, subscribeVisuals, visualsSnapshot } from "../lib/visuals-bus";
import { BeatDetector, autoClipAt, beatAt, type VisualDeck } from "../lib/visuals";

/**
 * What keeps the visuals moving while the operator is on another tab:
 * layers on autopilot change clip on the beat, and with the beat coming from
 * the microphone, the tempo and the moment of each beat follow the music.
 *
 * Mounted once, on the operator screen, so there is one clock deciding when
 * clips change - every screen then simply draws what it is sent.
 */
export function VisualsEngine({ micDeviceId }: { micDeviceId: string | null | undefined }) {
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
      const { beat } = beatAt(d, Date.now());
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
          const now = Date.now();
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
