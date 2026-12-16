import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings, useUpdateSettings } from "./use-settings";
import { publishDeck, useVisualsDeck } from "../lib/visuals-bus";
import { defaultDeck, type VisualDeck } from "../lib/visuals";

/**
 * The visuals deck for editing: what every screen is drawing, and a way to
 * change it.
 *
 * A change goes out to the screens at once and is saved to settings a moment
 * later, so dragging a slider updates the picture every frame without writing
 * to the database every frame.
 */
export function useVisualsEditor() {
  const settings = useSettings().data;
  const save = useUpdateSettings();
  const live = useVisualsDeck(settings?.visuals);
  const [fallback] = useState(defaultDeck);
  const deck = live ?? fallback;
  const ref = useRef(deck);
  ref.current = deck;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    timer.current = null;
    const s = settingsRef.current;
    if (s) save.mutate({ ...s, visuals: ref.current });
  }, [save]);

  const update = useCallback(
    (fn: (d: VisualDeck) => VisualDeck, opts?: { save?: boolean }) => {
      const next = fn(ref.current);
      ref.current = next;
      publishDeck(next);
      if (opts?.save === false) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 700);
    },
    [flush],
  );

  // A change still waiting to be saved is saved on the way out.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        flush();
      }
    },
    [flush],
  );

  return { deck, update, ready: !!settings };
}
