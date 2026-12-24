import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LiveTheme } from "../lib/live-bus";
import { publishLive, stageToState, type StageSlide } from "../lib/stage";
import { MAIN_SCREEN, screenShows, type Screen } from "../lib/screens";
import { piecesOf } from "../lib/vlyrics";

/** VLyrics as the stage needs it: is it on, and does it step by itself. */
export type StageVLyrics = { enabled: boolean; tempoMs: number | null };

export type StageController = ReturnType<typeof useStage>;

/**
 * Owns preview + live pointers over a flat list of StageSlides.
 *
 * Preview vs Live (ProPresenter-style):
 *  - previewIndex: what the operator is looking at / cueing next.
 *  - liveIndex: what is actually on the projector/stream RIGHT NOW.
 *  - sendLive(): pushes the previewed slide to live.
 *
 * Manual override always wins - auto-follow and every button call goLive()
 * directly. Theme is resolved by the caller (lyrics vs bible overrides).
 */
/**
 * Where the currently-live slide has ended up in a rebuilt slide list, or -1
 * if it simply isn't there any more.
 *
 * Exact id match covers everything except one case worth keeping: a Bible
 * slide's id carries the version ("kjv-JHN-3-16"), so switching translation
 * while a verse is live re-keys it. Matching on the reference after the
 * version prefix lets the output follow to the SAME verse in the new
 * translation, which is the point of switching mid-service. Nothing else
 * falls back - see the caller.
 */
function locateLiveSlide(slides: StageSlide[], liveId: string): number {
  const exact = slides.findIndex((s) => s.slideId === liveId);
  if (exact >= 0) return exact;

  const ref = liveId.slice(liveId.indexOf("-") + 1); // "JHN-3-16"
  if (!ref || ref === liveId) return -1;
  return slides.findIndex(
    (s) => s.kind === "bible" && !!s.slideId && s.slideId.slice(s.slideId.indexOf("-") + 1) === ref,
  );
}

export function useStage(opts: { slides: StageSlide[]; theme: LiveTheme; followScreens?: Screen[]; vlyrics?: StageVLyrics }) {
  const { slides, theme } = opts;
  const followRef = useRef<Screen[]>(opts.followScreens ?? []);
  followRef.current = opts.followScreens ?? [];
  const followKey = JSON.stringify((opts.followScreens ?? []).map((s) => [s.id, s.show]));
  const [previewIndex, setPreviewIndex] = useState(-1);
  const [liveIndex, setLiveIndex] = useState(-1);
  const [status, setStatus] = useState<"idle" | "live" | "blank" | "clear">("idle");
  const statusRef = useRef(status);
  statusRef.current = status;

  const liveRef = useRef(liveIndex);
  liveRef.current = liveIndex;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const slidesRef = useRef(slides);
  slidesRef.current = slides;
  // Identity of the live slide, so content edits / tab switches re-locate it by
  // id rather than by a positional index that may now point at other content.
  const liveIdRef = useRef<string | null>(null);

  /*
   * VLyrics: which piece of the live song slide is on. Every screen works the
   * pieces out from the slide itself; only this number travels with it.
   */
  const vlRef = useRef(opts.vlyrics ?? { enabled: false, tempoMs: null });
  vlRef.current = opts.vlyrics ?? { enabled: false, tempoMs: null };
  const pieceRef = useRef(0);
  const [piece, setPiece] = useState(0);
  /** Set just before goLive to land on a piece other than the first. */
  const landOnRef = useRef<"first" | "last">("first");
  const vlOn = (slide: StageSlide | null | undefined) => !!slide && vlRef.current.enabled && slide.kind === "lyric";

  const publishAt = useCallback((index: number, st: "live" | "blank" | "clear" | "idle") => {
    const list = slidesRef.current;
    const slide = index >= 0 && index < list.length ? list[index] : null;
    const base = stageToState(slide, st, themeRef.current);
    const state = vlOn(slide) && st === "live" ? { ...base, vlPiece: pieceRef.current } : base;
    publishLive(state);
    // Screens set to follow the live output get the same words; each one
    // dresses them in its own theme, so nothing has to be sent to them by hand.
    // A screen that leaves this kind of content off stays clear for it.
    for (const sc of followRef.current) {
      if (sc.id === MAIN_SCREEN) continue;
      if (slide && !screenShows(sc, slide.kind)) publishLive(stageToState(null, "clear", themeRef.current), sc.id);
      else publishLive(state, sc.id);
    }
  }, []);

  /**
   * A cue that arrived before the slides to satisfy it.
   *
   * Panels lift their slide list to us in an effect, so a cue that arrives in
   * the same commit as its own content runs while we still hold the previous
   * list - or none at all. A scripture reference sent from the phone remote
   * does exactly that: it opens the Bible tab and asks for a verse in one go,
   * and the verse was being dropped on the floor because the chapter's slides
   * were one render behind the request. Auto-Follow putting a heard passage
   * straight on the screen hits the same race.
   */
  type Cue = { index: number; slideId?: string | null; live: boolean };
  const pending = useRef<Cue | null>(null);

  /**
   * Where a cue points in a given list, or -1 if it is not in it yet.
   *
   * A cue may name the slide it means as well as its position, and when it
   * does the id is what counts. Position alone is not enough across a list
   * change: a cue for verse 12 of the chapter now loading, resolved against
   * the chapter still loaded, lands on somebody else's verse 12 - the right
   * index into the wrong content. Going live with that would put a verse
   * nobody asked for in front of the congregation.
   */
  const locate = (cue: Cue, list: StageSlide[]): number => {
    if (cue.slideId) return list.findIndex((s) => s.slideId === cue.slideId);
    return cue.index < list.length ? cue.index : -1;
  };

  /**
   * Send a slide to the screen. `slideId` names what is meant, when the
   * caller knows it, and is what makes a cue safe across a list change.
   */
  const goLive = useCallback((index: number, slideId?: string | null) => {
    if (index < 0) return;
    const at = locate({ index, slideId, live: true }, slidesRef.current);
    /*
     * The slides may not be here yet - see `pending` above. Going live is
     * exactly as prone to this as previewing, and used to simply drop the
     * request: Auto-Follow set to put a heard passage straight on the screen
     * asked for a verse in the same commit that its chapter was lifted up,
     * found a slide list one render behind, and did nothing at all. The
     * passage then appeared in Preview and never moved, which looked like
     * the Live setting being ignored.
     */
    if (at < 0) {
      pending.current = { index, slideId, live: true };
      return;
    }
    pending.current = null;
    liveIdRef.current = slidesRef.current[at].slideId;
    const land = landOnRef.current;
    landOnRef.current = "first";
    pieceRef.current = land === "last" ? Math.max(0, piecesOf(slidesRef.current[at].sourceLines).length - 1) : 0;
    setPiece(pieceRef.current);
    setLiveIndex(at);
    setPreviewIndex(at);
    setStatus("live");
    publishAt(at, "live");
  }, [publishAt]);

  /** Preview a slide without sending it live. */
  const preview = useCallback((index: number, slideId?: string | null) => {
    if (index < 0) return;
    const at = locate({ index, slideId, live: false }, slidesRef.current);
    if (at < 0) {
      pending.current = { index, slideId, live: false };
      return;
    }
    pending.current = null;
    setPreviewIndex(at);
  }, []);

  // `goLive` is declared above this, and re-reads it through a ref so the
  // drain below can call it without the two definitions chasing each other.
  const goLiveRef = useRef(goLive);
  goLiveRef.current = goLive;

  useEffect(() => {
    const want = pending.current;
    if (!want) return;
    const at = locate(want, slides);
    if (at >= 0) {
      pending.current = null;
      if (want.live) goLiveRef.current(at);
      else setPreviewIndex(at);
      return;
    }
    // A list has arrived and the cue is not in it: either too short, or it
    // holds different content entirely. Forget the request rather than leave
    // it armed to fire against whatever the operator opens next - a cue that
    // quietly goes missing is a far smaller fault than one that puts the
    // wrong slide on the screen a minute later.
    if (slides.length) pending.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides]);

  /** Send the currently previewed slide to live. */
  const sendLive = useCallback(() => {
    const i = previewIndex >= 0 ? previewIndex : 0;
    goLive(i);
  }, [previewIndex, goLive]);

  const next = useCallback(() => {
    const i = liveRef.current;
    goLive(i < 0 ? 0 : Math.min(i + 1, slidesRef.current.length - 1));
  }, [goLive]);

  const prev = useCallback(() => {
    const i = liveRef.current;
    goLive(i < 0 ? 0 : Math.max(i - 1, 0));
  }, [goLive]);

  /**
   * VLyrics: move to the next or previous piece of the live song slide.
   * Returns false when there is no piece that way (or VLyrics is off), so
   * the caller moves to the next slide as usual. Stepping back from the
   * first piece goes to the LAST piece of the slide before.
   */
  const stepPiece = useCallback((delta: 1 | -1): boolean => {
    const i = liveRef.current;
    const slide = i >= 0 ? slidesRef.current[i] : null;
    if (!vlOn(slide) || statusRef.current !== "live") return false;
    const count = piecesOf(slide!.sourceLines).length;
    const np = pieceRef.current + delta;
    if (np >= 0 && np < count) {
      pieceRef.current = np;
      setPiece(np);
      publishAt(i, "live");
      return true;
    }
    if (delta < 0 && i > 0 && vlOn(slidesRef.current[i - 1])) {
      landOnRef.current = "last";
      goLive(i - 1);
      return true;
    }
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goLive, publishAt]);

  const previewNext = useCallback(() => {
    setPreviewIndex((p) => Math.min((p < 0 ? -1 : p) + 1, slidesRef.current.length - 1));
  }, []);
  const previewPrev = useCallback(() => {
    setPreviewIndex((p) => Math.max((p < 0 ? 0 : p) - 1, 0));
  }, []);

  const blank = useCallback(() => {
    setStatus("blank");
    publishAt(liveRef.current, "blank");
  }, [publishAt]);

  const clear = useCallback(() => {
    liveIdRef.current = null;
    setStatus("clear");
    setLiveIndex(-1);
    publishAt(-1, "clear");
  }, [publishAt]);

  /**
   * Re-publish the live slide when its own content or the theme changes, so
   * editing lyrics or changing a background updates the screen without the
   * operator re-sending. The live slide is re-located BY ID.
   *
   * If that id is no longer in the list, the live slide is simply not part of
   * what is loaded any more - a different song was selected, or the operator
   * moved to another tab. There is deliberately nothing to publish then: the
   * output keeps showing what it was already showing until someone actually
   * sends something. Falling back to "whatever now sits at the old index"
   * (which this used to do) meant switching tab or picking another song
   * broadcast a slide nobody chose - clicking a song, image or deck put it
   * straight on the screen with no GO LIVE, which is precisely the mistake
   * the preview/live split exists to prevent.
   */
  useEffect(() => {
    if (status === "live" && liveIdRef.current) {
      const idx = locateLiveSlide(slides, liveIdRef.current);
      if (idx < 0) return;
      // Switching Bible version re-keys the slide, so keep the id in step or
      // the next change would no longer find it.
      liveIdRef.current = slides[idx].slideId;
      if (idx !== liveRef.current) setLiveIndex(idx);
      publishAt(idx, "live");
    } else if (status === "blank") {
      publishAt(liveRef.current, "blank");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides, theme]);

  // Turning "follow" on for a screen (or opening one) should bring it up to
  // date straight away rather than at the next change.
  useEffect(() => {
    if (!followKey) return;
    if (status === "live" && liveIdRef.current) publishAt(liveRef.current, "live");
    else if (status === "blank" || status === "clear") publishAt(status === "blank" ? liveRef.current : -1, status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followKey]);

  /*
   * VLyrics tempo: the pieces step on by themselves at the song's speed, and
   * wait on the last one; moving to the next slide stays with the operator
   * (or auto-follow). Restarted on every slide so each gets its full time.
   */
  const tempoMs = opts.vlyrics?.enabled ? opts.vlyrics.tempoMs : null;
  useEffect(() => {
    if (!tempoMs || status !== "live" || liveIndex < 0) return;
    const id = setInterval(() => stepPiece(1), tempoMs);
    return () => clearInterval(id);
  }, [tempoMs, status, liveIndex, stepPiece]);

  // Turning VLyrics on or off re-sends the live slide, so screens switch at once.
  const vlEnabled = !!opts.vlyrics?.enabled;
  useEffect(() => {
    if (status === "live" && liveRef.current >= 0) publishAt(liveRef.current, "live");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vlEnabled]);

  const previewSlide = useMemo(
    () => (previewIndex >= 0 && previewIndex < slides.length ? slides[previewIndex] : null),
    [previewIndex, slides],
  );

  /**
   * Send what is cued in Preview to a screen other than the main one.
   *
   * Deliberately separate from goLive: the operator's transport, the Live
   * column and the slide index all describe the MAIN output, and a second
   * screen showing a flyer should not move when they press Next. So this
   * publishes to that screen's channel and changes nothing else - the main
   * output, the stage display and the operator's own state are untouched.
   */
  const sendToScreen = useCallback((screenId: string, index?: number) => {
    const list = slidesRef.current;
    const i = index ?? previewIndex;
    const slide = i >= 0 && i < list.length ? list[i] : null;
    if (!slide) return false;
    publishLive(stageToState(slide, "live", themeRef.current), screenId);
    return true;
  }, [previewIndex]);

  /** Blank or clear one screen without touching the others. */
  const setScreenStatus = useCallback((screenId: string, st: "blank" | "clear") => {
    publishLive(stageToState(null, st, themeRef.current), screenId);
  }, []);

  /*
   * Something put on the screens for a while without becoming the live slide:
   * a flyer the announcer mentioned. The stage keeps its own live slide, so
   * `republish` puts back exactly what was there, and any button the operator
   * presses meanwhile simply takes over.
   */
  const showOver = useCallback((slide: StageSlide) => {
    const state = stageToState(slide, "live", themeRef.current);
    publishLive(state);
    for (const sc of followRef.current) {
      if (sc.id === MAIN_SCREEN) continue;
      publishLive(screenShows(sc, slide.kind) ? state : stageToState(null, "clear", themeRef.current), sc.id);
    }
  }, []);
  const republish = useCallback(() => {
    const st = statusRef.current;
    publishAt(st === "idle" || st === "clear" ? -1 : liveRef.current, st === "idle" ? "clear" : st);
  }, [publishAt]);

  return {
    showOver, republish,
    slides, previewIndex, liveIndex, status, previewSlide,
    preview, sendLive, goLive, next, prev, previewNext, previewPrev, blank, clear,
    sendToScreen, setScreenStatus, stepPiece, piece,
  };
}
