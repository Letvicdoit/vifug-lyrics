import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Loader2, Wind, Headphones, AudioLines } from "lucide-react";
import { isMixerFeed, openMic, openPhoneMic, type MixerFeed } from "../lib/mic-input";
import { PHONE_MIC_WAITING } from "../lib/phone-mic";
import { castRelayReachable } from "../lib/cast";
import { SpeakerPicker } from "./speaker-picker";
import type { AudioOutputDevice } from "../lib/audio-output";

export type MicDevice = { deviceId: string; label: string };

/** The phone microphone (Settings > AI > Use my phone as the microphone), offered as one more mic. */
export type PhoneMicChoice = { selected: boolean; connected: boolean; onSelect: () => void };
const PHONE = "__vifug-phone__";

/**
 * Microphone chooser with a live level meter.
 *
 * The meter is the point of this panel. Auto-Follow's usual failure isn't a
 * bad transcript - it's the browser picking a system-default input (often a
 * webcam mic facing away from the room) and hearing nothing, which looks
 * identical to "the AI isn't working". Seeing the bar move before the service
 * turns that into a five-second check.
 */
export function MicPicker({
  deviceId,
  onChange,
  noiseSuppression = false,
  onNoiseSuppressionChange,
  echoCancellation = false,
  onEchoCancellationChange,
  mixerFeed = "auto",
  onMixerFeedChange,
  listenDeviceId = null,
  onListenDeviceChange,
  phone,
}: {
  deviceId: string | null;
  onChange: (device: MicDevice | null) => void;
  /** RNNoise noise reduction (lib/mic-input.ts), applied to the Test and
   * Listen preview and to Auto-Follow's real listening stream. Off unless chosen. */
  noiseSuppression?: boolean;
  onNoiseSuppressionChange?: (v: boolean) => void;
  /** The browser's echo canceller. Off unless chosen. */
  echoCancellation?: boolean;
  onEchoCancellationChange?: (v: boolean) => void;
  /** Mixer or microphone: "auto" decides from the device's name. */
  mixerFeed?: MixerFeed;
  onMixerFeedChange?: (v: MixerFeed) => void;
  /** Where Listen plays the mic: a headset, ideally. null = the system default output. */
  listenDeviceId?: string | null;
  /** Offer Listen (hear what the app hears). */
  onListenDeviceChange?: (device: AudioOutputDevice | null) => void;
  /** Offer "My phone" in the list. Choosing any other mic turns the phone off (the caller does that in onChange). */
  phone?: PhoneMicChoice;
}) {
  const [devices, setDevices] = useState<MicDevice[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [listening, setListening] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // The phone is chosen but has not connected: is the pairing service there at all?
  const phoneWaiting = !!phone?.selected && !phone.connected;
  const [relayDown, setRelayDown] = useState(false);
  useEffect(() => {
    if (!phoneWaiting) {
      setRelayDown(false);
      return;
    }
    const check = () => setRelayDown(castRelayReachable() === false);
    check();
    const t = setInterval(check, 2000);
    return () => clearInterval(t);
  }, [phoneWaiting]);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  // Device labels are blank until the user has granted mic permission at least
  // once, so a bare enumerate would show "Microphone 1, Microphone 2". Ask for
  // access first, then enumerate, then drop the probe stream immediately.
  const loadDevices = useCallback(async () => {
    setError(null);
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      probe.getTracks().forEach((t) => t.stop());
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(
        all
          .filter((d) => d.kind === "audioinput")
          .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` })),
      );
    } catch {
      setError("Microphone access was blocked. Allow it, then try again.");
      setDevices([]);
    }
  }, []);

  const stopTest = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
      audioRef.current = null;
    }
    setListening(false);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close();
    ctxRef.current = null;
    setTesting(false);
    setLevel(0);
  }, []);

  /** Open the mic as Auto-Follow does and meter it; with `listen`, also play it to the chosen headset. */
  const startTest = useCallback(async (listen = false) => {
    setError(null);
    try {
      // The phone, when it is the microphone: what it sends, cleaned here as Auto-Follow cleans it.
      const stream = phone?.selected
        ? await openPhoneMic({ noiseReduction: noiseSuppression })
        : await openMic(deviceId, { noiseReduction: noiseSuppression, echoCancellation, mixer: mixerFeed });
      streamRef.current = stream;
      if (listen) {
        // The same cleaned stream Auto-Follow gets: what you hear is what the app hears.
        const el = new Audio();
        el.srcObject = stream;
        const sink = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
        if (listenDeviceId && sink.setSinkId) await sink.setSinkId(listenDeviceId).catch(() => {});
        await el.play().catch(() => {});
        audioRef.current = el;
        setListening(true);
      }
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      setTesting(true);

      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        // Peak deviation from silence (128) - responds to speech far more
        // legibly than an RMS average, which barely moves at speaking volume.
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(Math.min(1, peak / 96));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      // Permission denial and a busy/missing device need different fixes, and
      // "it's in use by another app" sends people hunting for the wrong thing
      // when the real answer is a blocked permission prompt.
      const name = e instanceof DOMException ? e.name : "";
      setError(
        e instanceof Error && e.message === PHONE_MIC_WAITING
          ? "The phone has not connected yet. Open the link on the phone and press Send my microphone."
          : name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access was blocked. Allow it for this app, then try again."
          : name === "NotFoundError"
            ? "No microphone found. Check it’s plugged in and enabled in system settings."
            : "Could not open that microphone. It may be in use by another app.",
      );
      setTesting(false);
    }
  }, [deviceId, noiseSuppression, echoCancellation, mixerFeed, listenDeviceId, phone?.selected]);

  /** A clean-up switch changed: reopen the preview so the change is heard at once. */
  const reopen = () => {
    if (!testing) return;
    const listen = listening;
    stopTest();
    setTimeout(() => void startTest(listen), 50);
  };

  // Never leave the mic hot - an abandoned stream keeps the OS recording
  // indicator lit and holds an exclusive handle some drivers won't share.
  useEffect(() => stopTest, [stopTest]);

  /*
   * Re-read the list when microphones come and go.
   *
   * A USB mic plugged in after the app opened used to be invisible until the
   * operator thought to reopen the panel - and plugging the mic in IS the
   * moment they go looking for it. Only refreshed once the list has been
   * loaded at all, so this never provokes a permission prompt on its own.
   */
  useEffect(() => {
    if (devices === null || !navigator.mediaDevices?.addEventListener) return;
    const onChange = () => {
      void navigator.mediaDevices.enumerateDevices().then((all) =>
        setDevices(
          all
            .filter((d) => d.kind === "audioinput")
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` })),
        ),
      );
    };
    navigator.mediaDevices.addEventListener("devicechange", onChange);
    return () => navigator.mediaDevices.removeEventListener("devicechange", onChange);
  }, [devices]);

  /*
   * Name the mic that is actually in use, before anyone asks for the list.
   *
   * Until the list is loaded the select can only show "System default
   * microphone", which is the one state where the operator most wants to
   * know WHICH microphone that is. The saved label covers it.
   */
  useEffect(() => {
    if (devices !== null || !deviceId || !navigator.mediaDevices?.enumerateDevices) return;
    void navigator.mediaDevices.enumerateDevices().then((all) => {
      const named = all.filter((d) => d.kind === "audioinput" && d.label);
      if (named.length) {
        setDevices(named.map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` })));
      }
    });
  }, [devices, deviceId]);

  return (
    <div>
      {/* On a phone, or in the narrow settings column, the device name and the
          Test button cannot both fit on one line - the select was collapsing to
          about 18px wide, too narrow to read or tap. Let the row wrap and hold
          the select to a readable width instead of letting flex crush it. */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={phone?.selected ? PHONE : deviceId ?? ""}
          onFocus={() => devices === null && loadDevices()}
          onChange={(e) => {
            const id = e.target.value;
            if (testing) stopTest();
            if (id === PHONE) {
              phone?.onSelect();
              return;
            }
            const dev = devices?.find((d) => d.deviceId === id);
            onChange(id ? { deviceId: id, label: dev?.label ?? "Microphone" } : null);
            if (testing) stopTest();
          }}
          aria-label="Microphone"
          className="h-8 min-w-[11rem] flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 text-xs outline-none focus:border-[var(--v-accent)]"
        >
          <option value="">System default microphone</option>
          {devices?.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
          {phone && (
            <option value={PHONE}>
              My phone (Vifug phone microphone){phone.selected ? (phone.connected ? " - connected" : " - waiting for the phone") : ""}
            </option>
          )}
        </select>
        <button
          onClick={() => (testing ? stopTest() : startTest())}
          hidden={listening}
          disabled={phone?.selected && !phone.connected}
          title={phone?.selected && !phone.connected ? "Waiting for the phone: open the link on the phone and press Send my microphone" : undefined}
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--v-border)] px-2.5 py-1.5 text-[12px] hover:bg-[var(--v-surface)] disabled:opacity-40"
        >
          {testing ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          {testing ? "Stop" : "Test"}
        </button>
        {onListenDeviceChange && (!phone?.selected || phone.connected) && (
          <button
            onClick={() => (listening ? stopTest() : (testing && stopTest(), void startTest(true)))}
            hidden={testing && !listening}
            aria-pressed={listening}
            title="Hear what the app is getting from this microphone, after noise reduction. Use headphones."
            className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] ${listening ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface)]"}`}
          >
            <Headphones className="h-3.5 w-3.5" />
            {listening ? "Stop listening" : "Listen"}
          </button>
        )}
        {devices === null && (
          <button
            onClick={loadDevices}
            className="shrink-0 rounded-md border border-[var(--v-border)] px-2 py-1.5 text-[12px] hover:bg-[var(--v-surface)]"
            title="Show microphone names (asks for permission)"
          >
            <Loader2 className="hidden h-3.5 w-3.5" />
            List mics
          </button>
        )}
      </div>

      {/* Both off until somebody turns them on: a mic is left exactly as it
          sounds unless the operator chooses otherwise. */}
      {(onNoiseSuppressionChange || onEchoCancellationChange) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {onNoiseSuppressionChange && (
            <button
              onClick={() => {
                onNoiseSuppressionChange(!noiseSuppression);
                reopen();
              }}
              aria-pressed={noiseSuppression}
              title="RNNoise: removes fans, air conditioning, hum, crowd murmur and hiss and keeps the voice"
              className={chip(noiseSuppression)}
            >
              <Wind className="h-3.5 w-3.5" /> Noise reduction {noiseSuppression ? "on" : "off"}
            </button>
          )}
          {onEchoCancellationChange && !phone?.selected && (
            <button
              onClick={() => {
                onEchoCancellationChange(!echoCancellation);
                reopen();
              }}
              aria-pressed={echoCancellation}
              title="Removes the app's own sound coming back into the mic from the speakers"
              className={chip(echoCancellation)}
            >
              <AudioLines className="h-3.5 w-3.5" /> Echo cancellation {echoCancellation ? "on" : "off"}
            </button>
          )}
        </div>
      )}

      {onMixerFeedChange && !phone?.selected && (
        <MixerFeedChoice
          value={mixerFeed}
          detected={isMixerFeed(
            (devices?.find((d) => d.deviceId === (deviceId ?? "default")) ?? (deviceId ? null : devices?.[0]))?.label,
            "auto",
          )}
          onChange={(v) => {
            onMixerFeedChange(v);
            reopen();
          }}
        />
      )}

      {phoneWaiting && (
        <p className={`mt-1.5 text-[11px] ${relayDown ? "text-amber-500" : "text-[var(--v-text-faint)]"}`}>
          {relayDown
            ? "The phone cannot connect: Vifug's pairing service is not answering. Choose the computer's microphone for now."
            : "Waiting for the phone. Open the link on the phone and press Send my microphone."}
        </p>
      )}

      {onListenDeviceChange && (listening || listenDeviceId) && (
        <div className="mt-2 flex items-center gap-2">
          <span className="shrink-0 text-[11px] text-[var(--v-text-faint)]">Listen on</span>
          <div className="min-w-0 flex-1">
            <SpeakerPicker
              compact
              deviceId={listenDeviceId}
              onChange={(dev) => {
                onListenDeviceChange(dev);
                if (listening) {
                  const sink = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
                  void sink?.setSinkId?.(dev?.deviceId ?? "").catch(() => {});
                }
              }}
            />
          </div>
        </div>
      )}
      {listening && (
        <p className="mt-1 text-[11px] text-amber-500">Use headphones: through the room speakers the mic will howl.</p>
      )}

      {testing && (
        <div className="mt-2">
          <div className="h-2 overflow-hidden rounded-full bg-[var(--v-surface-3)]">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${Math.round(level * 100)}%`,
                background: level > 0.85 ? "#ef4444" : "var(--v-accent)",
              }}
            />
          </div>
          <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
            {level < 0.04
              ? "No sound yet - speak toward the mic."
              : level > 0.85
                ? "Very loud - the mic may clip."
                : "Hearing you."}
          </p>
        </div>
      )}

      {error && <p className="mt-1.5 text-[12px] text-amber-500">{error}</p>}
    </div>
  );
}

/** An on/off chip for a mic clean-up switch. */
function chip(on: boolean): string {
  return `flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] transition-colors ${
    on
      ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
      : "border-[var(--v-border)] text-[var(--v-text-faint)] hover:bg-[var(--v-surface)]"
  }`;
}

/**
 * Microphone or mixer. A mixer's sound is sent as it comes - stereo, with no
 * automatic gain - because whoever runs the desk has already set the level,
 * and the gain control would make the music rise and fall. A mic keeps the
 * gain, which a quiet laptop mic needs. Vifug guesses from the device's name;
 * this is where the operator says otherwise.
 */
function MixerFeedChoice({
  value,
  detected,
  onChange,
}: {
  value: MixerFeed;
  detected: boolean;
  onChange: (v: MixerFeed) => void;
}) {
  const mixer = value === "on" || (value === "auto" && detected);
  return (
    <label className="mt-2 block">
      <span className="mb-1 block text-[11px] text-[var(--v-text-faint)]">Sound comes from</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as MixerFeed)}
        title={
          mixer
            ? "Sent as the desk gives it: stereo, no automatic level"
            : "Sent with automatic level, so a quiet mic is still heard"
        }
        className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-xs text-[var(--v-text)] focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none"
      >
        <option value="auto">{detected ? "Automatic: a mixer" : "Automatic: a microphone"}</option>
        <option value="on">A mixer or audio interface</option>
        <option value="off">A microphone</option>
      </select>
    </label>
  );
}
