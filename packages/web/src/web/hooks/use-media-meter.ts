/**
 * The Audio Mixer's Media meter for sound that is not a background video:
 * a camera or capture card with its own sound, a clip shown as a capture, and
 * a YouTube or Vimeo link. Only the copy that is actually heard measures
 * (see lib/audio-taps.ts): the operator's previews are muted and would read
 * silence.
 */
import { useEffect } from "react";
import { levelTap, peakLevel, publishMediaLevel } from "../lib/audio-taps";
import { getDesktopAPI } from "../lib/desktop";

function meter(analyser: AnalyserNode): () => void {
  const buf = new Uint8Array(analyser.frequencyBinCount);
  // 12 a second reads the same to the eye as every frame, and crosses to another window.
  const timer = setInterval(() => publishMediaLevel(peakLevel(analyser, buf)), 80);
  return () => {
    clearInterval(timer);
    publishMediaLevel(null);
  };
}

/** A video element playing a file: measured once it is playing, when its sound exists. */
export function useMeterElement(el: HTMLVideoElement | null, audible: boolean) {
  useEffect(() => {
    if (!el || !audible) return;
    let stop: (() => void) | null = null;
    const start = () => {
      if (stop) return;
      const analyser = levelTap(el);
      if (analyser) stop = meter(analyser);
    };
    if (!el.paused && el.readyState >= 2) start();
    el.addEventListener("playing", start);
    return () => {
      el.removeEventListener("playing", start);
      stop?.();
    };
  }, [el, audible]);
}

/** A live stream (camera, capture card, phone): its sound read straight off the stream, which it does not reroute. */
export function useMeterStream(stream: MediaStream | null, audible: boolean) {
  useEffect(() => {
    if (!stream || !audible || !stream.getAudioTracks().length) return;
    let ctx: AudioContext | null = null;
    let stop: (() => void) | null = null;
    try {
      ctx = new AudioContext();
      void ctx.resume().catch(() => {});
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      // Not connected to the speakers: a copy to look at, not a second playback.
      ctx.createMediaStreamSource(stream).connect(analyser);
      stop = meter(analyser);
    } catch {
      /* no meter is better than no sound */
    }
    return () => {
      stop?.();
      void ctx?.close().catch(() => {});
    };
  }, [stream, audible]);
}

/**
 * A link from another site plays in a frame the page cannot listen to. The
 * desktop app lets a window hear its own sound, frames included, so the
 * output window measures itself. In a browser there is no such way, and the
 * meter stays still.
 */
export function useMeterOwnWindow(on: boolean) {
  useEffect(() => {
    const api = getDesktopAPI();
    if (!on || !api?.armOwnAudioTap || !navigator.mediaDevices?.getDisplayMedia) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let stop: (() => void) | null = null;
    void (async () => {
      await api.armOwnAudioTap!();
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (cancelled) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      // Only the sound is wanted; the picture of itself is let go at once.
      s.getVideoTracks().forEach((t) => t.stop());
      if (!s.getAudioTracks().length) return;
      ctx = new AudioContext();
      void ctx.resume().catch(() => {});
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(s).connect(analyser);
      stop = meter(analyser);
    })().catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
    };
  }, [on]);
}
