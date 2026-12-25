/**
 * "Is the main output open somewhere?" between windows of this app.
 *
 * Only one surface may play the sound of a video or a link: the same clip out
 * of two windows a moment apart is an echo, and a YouTube link heard twice
 * sounds thin and phasey. The operator window stays quiet while an output
 * window is open, but it only knew about one it had opened itself; one opened
 * from a bookmark, left over from before a reload, or opened in another way
 * went unnoticed, and both played. The output window now says it is there,
 * once a second, and the operator window listens.
 */
import { useEffect, useState } from "react";

const CHANNEL = "vifug.output-presence";
const EVERY_MS = 1000;
const GONE_AFTER_MS = 2500;

function channel(): BroadcastChannel | null {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
}

/** Said by the main output window (the projector) while it is open. */
export function useAnnounceOutput(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const ch = channel();
    if (!ch) return;
    const say = () => ch.postMessage({ type: "here" });
    say();
    const t = setInterval(say, EVERY_MS);
    const bye = () => ch.postMessage({ type: "gone" });
    window.addEventListener("pagehide", bye);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", bye);
      bye();
      ch.close();
    };
  }, [on]);
}

/** True while some window says the main output is open. */
export function useOutputOpenElsewhere(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ch = channel();
    if (!ch) return;
    let last = 0;
    ch.onmessage = (e: MessageEvent<{ type?: string }>) => {
      if (e.data?.type === "here") {
        last = Date.now();
        setOpen(true);
      } else if (e.data?.type === "gone") {
        last = 0;
        setOpen(false);
      }
    };
    const t = setInterval(() => {
      if (last && Date.now() - last > GONE_AFTER_MS) {
        last = 0;
        setOpen(false);
      }
    }, 500);
    return () => {
      clearInterval(t);
      ch.close();
    };
  }, []);
  return open;
}
