import { useCallback, useEffect, useRef, useState } from "react";
import { openMic as openCleanMic, openPhoneMic } from "../lib/mic-input";
import { peakLevel, publishMicLevel } from "../lib/audio-taps";
import { castRelayReachable } from "../lib/cast";
import { deepgramUrl, redialDelay, SPEECH_BITRATE, uploadBehind } from "../lib/deepgram";
import { parseSpokenReference, spokenRefToQuery } from "../lib/spoken-ref";
import { SwitchGuard, type SwitchCare } from "../lib/switch-guard";
import { parseAppCommands, type AppCommand } from "../lib/app-commands";
import { commandTarget, findSpokenSlide, parseSlideCommands, tokens as slideTokensOf } from "../lib/slide-follow";
import { PHONE_MIC_WAITING } from "../lib/phone-mic";
import { LocalRecogniser, effectiveModel, pcmFromStream, DEFAULT_WHISPER_MODEL } from "../lib/local-stt";
import { parseSpokenVersion } from "../lib/spoken-version";
import { ParaphraseTracker } from "../lib/follow-detect";
import type { VerseCandidate } from "../lib/verse-rank";
import { api } from "../lib/api";
import { decideLyricMove } from "../lib/lyric-follow";

/** "john 3:16" is how the parser speaks; "John 3:16" is how a person reads. */
function titleCase(ref: string): string {
  return ref.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Minimal slide shape auto-follow needs (satisfied by lyric & bible slides). */
type FollowSlide = { sourceLines: string[]; translationLines: string[]; notes?: string[] };

/**
 * AI auto-follow via Deepgram live transcription.
 *
 * Captures the room mic, streams PCM to Deepgram's realtime WS, and matches the
 * rolling transcript against the words of upcoming slides. When a later slide's
 * text is confidently heard, it advances. MANUAL OVERRIDE ALWAYS WINS: the
 * operator's own next/prev/goLive updates `currentIndex` and auto-follow simply
 * continues from wherever the operator left it.
 */

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

// Longest contiguous token overlap between transcript tail and a slide.
function matchScore(transcriptTokens: string[], slideTokens: string[]): number {
  if (!slideTokens.length || !transcriptTokens.length) return 0;
  const tail = transcriptTokens.slice(-14);
  const set = new Set(tail);
  let hits = 0;
  for (const w of slideTokens) if (set.has(w)) hits++;
  return hits / slideTokens.length;
}

export type AutoFollowStatus = "off" | "connecting" | "listening" | "error" | "unavailable";

/**
 * Something auto-follow just did, for the operator to watch.
 *
 * Handing the service over to a machine is only comfortable if you can see
 * what it is doing - without this, a slide that moves on its own is
 * indistinguishable from a slide that moved because somebody leant on the
 * keyboard. `why` matters as much as `what`: "it heard the reference" and
 * "it recognised the quotation" are different amounts of trust.
 */
export type FollowEvent = {
  id: number;
  at: number;
  kind: "slide" | "scripture" | "app";
  /** The slide's first line, or the reference. */
  what: string;
  why: "sung" | "reference" | "quoted" | "paraphrased" | "version" | "command" | "spoken";
  /** Scripture only: what to cue to present it again, and in which version. */
  query?: string;
  versionId?: string;
  /** 0-100. A cited reference is 100; a quotation is as sure as its match. */
  confidence?: number;
  /** Scripture only: it went straight to the live screen (false = Preview). */
  live?: boolean;
  /** Paraphrase only: the next-best candidates, for the operator to pick from. */
  alternatives?: { query: string; confidence: number }[];
};

/** Where a heard passage goes, decided separately for each kind of detection. */
export type ScriptureSuggestion = {
  query: string;
  versionId?: string;
  why: "quoted" | "paraphrased";
  confidence: number;
  at: number;
};
export type ScriptureGoesLive = { reference: boolean; quoted: boolean; paraphrased: boolean };

/** Enough to see the last minute of a service, not enough to grow forever. */
const EVENT_LIMIT = 12;

export function useAutoFollow(opts: {
  slides: FollowSlide[];
  currentIndex: number;
  onAdvanceTo: (index: number) => void;
  /** Fraction of a slide's words that must be heard to advance (0.15–0.6). */
  threshold?: number;
  /** How many upcoming slides to scan for a match. */
  lookahead?: number;
  /** Microphone to listen on; null/undefined = system default input. */
  inputDeviceId?: string | null;
  /** Browser-level noise suppression on the listening stream. Default on. */
  /** RNNoise noise reduction on the mic (off unless chosen). */
  noiseSuppression?: boolean;
  /** The browser's echo canceller on the mic (off unless chosen). */
  echoCancellation?: boolean;
  /**
   * Lowercased canon book names. Given these, a scripture reference spoken
   * out loud is cued through `onScripture`; without them that is off.
   */
  bookNames?: string[];
  /**
   * A passage the preacher just called for, as "john 3:16", with the version
   * they named if they named one.
   */
  onScripture?: (
    query: string,
    versionId: string | undefined,
    info: { why: "reference" | "quoted" | "paraphrased"; confidence: number; live: boolean },
  ) => void;
  /**
   * Which kinds of detection go straight to the live screen and which wait in
   * Preview. Absent = both wait.
   */
  scriptureLive?: ScriptureGoesLive;
  /**
   * The most likely verses for a stretch of speech, best first. Supplied
   * rather than done here for the same reason matchQuote is: it needs the Bible
   * text loaded. Absent = paraphrases are not followed.
   */
  rankVerses?: (text: string) => VerseCandidate[] | Promise<VerseCandidate[]>;
  /**
   * The preacher asked for a different wording of what is already up -
   * "read that again in the Message" - without naming a reference.
   */
  onVersion?: (versionId: string) => void;
  /** Version ids installed and switched on, for hearing one named out loud. */
  versionIds?: string[];
  /**
   * Find the verse a finished sentence is quoting, if it is quoting one.
   * Supplied rather than done here because it needs the Bible text loaded,
   * which is the app's business and not this hook's.
   */
  matchQuote?: (sentence: string) => { query: string; confidence: number } | null;
  /**
   * The passage already on screen. A preacher names the book once and then
   * walks it - "verse eighteen", "and nineteen", "turn over to chapter four"
   * - so without this the following stops exactly when the reading starts.
   */
  scriptureContext?: { book: string; chapter: number } | null;
  /** "deepgram" (default) or "local" - Whisper running on this machine. */
  engine?: "deepgram" | "local";
  /** Which Whisper to download and run, when engine is "local". */
  localModel?: string | null;
  /** Where to fetch that model from. null/empty = Hugging Face's own CDN. */
  localModelHost?: string | null;
  /** The room speaks accented English - see effectiveModel(). */
  accentedEnglish?: boolean;
  /** Spoken language code, or "multi". Used by the local engine. */
  language?: string | null;
  /**
   * Listen to a phone's microphone (sent over the phone pairing) instead of one
   * on this computer. `phoneStream` is the stream that fills when it connects.
   * While the phone has not connected, listening waits rather than quietly
   * falling back to the laptop's microphone, which is not the one in the room.
   */
  usePhoneMic?: boolean;
  phoneStream?: MediaStream | null;
  /**
   * "careful" (the default): leaving the chapter on screen for another one
   * needs real evidence - an instruction to turn there, a long quotation, or
   * the passage heard again - so a passing mention does not throw the screen
   * away. "quick" switches on the first sign, as before.
   */
  switchCare?: SwitchCare;
  /** The chapter that is LIVE right now (book, chapter), if a Bible passage is on air. */
  liveChapter?: { book: string; chapter: number } | null;
  /**
   * A presentation is up: obey "next slide", "go back", "slide five", and jump
   * to the slide whose words are being said. Replaces the lyric matcher, which
   * only looks a few slides ahead.
   */
  slideMode?: boolean;
  /**
   * Obey spoken commands for the app itself ("go to the Bible tab", "look for
   * Amazing Grace"). The handler does it and returns a short description of
   * what it did, or null when it could not (nothing matched, tab not allowed).
   */
  onAppCommand?: (command: AppCommand, final: boolean) => string | null;
  /**
   * Every finished sentence that was not a command, for things said in
   * passing ("next week is our Night of Glory"). Not while a song is being
   * followed. Returns a description of what it did, or null.
   */
  onHeard?: (sentence: string) => string | null;
  /** Every finished line heard, sung or said, for finding the song being sung (hooks/use-song-finder). */
  onSung?: (text: string) => void;
}) {
  const {
    slides, currentIndex, onAdvanceTo, threshold = 0.34, lookahead = 3,
    inputDeviceId, noiseSuppression = false, echoCancellation = false, bookNames, onScripture,
    scriptureContext, engine = "deepgram", localModel, language,
    onVersion, versionIds, matchQuote, localModelHost, accentedEnglish = false,
    scriptureLive,
    rankVerses,
    usePhoneMic = false,
    phoneStream = null,
    switchCare = "careful",
    liveChapter = null,
    slideMode = false,
    onAppCommand,
    onHeard,
    onSung,
  } = opts;
  const [status, setStatus] = useState<AutoFollowStatus>("off");
  const [heard, setHeard] = useState("");
  const [events, setEvents] = useState<FollowEvent[]>([]);
  const eventSeq = useRef(0);
  const note = useCallback(
    (kind: FollowEvent["kind"], what: string, why: FollowEvent["why"], extra?: Partial<FollowEvent>) => {
      setEvents((prev) => [
        { id: eventSeq.current++, at: Date.now(), kind, what, why, ...extra },
        ...prev,
      ].slice(0, EVENT_LIMIT));
    },
    [],
  );

  /** Model download progress, 0-1, while a local model is being fetched. */
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  /**
   * What actually went wrong, when something did. "error" on its own sends
   * an operator hunting through microphone settings for what is usually a
   * blocked download.
   */
  const [errorText, setErrorText] = useState<string | null>(null);
  /**
   * Which backend the local engine ended up on. Worth showing: the gap
   * between a graphics card and plain CPU is the difference between keeping
   * up with a preacher and falling a sentence behind, and the operator
   * cannot otherwise tell which they got.
   */
  const [localDevice, setLocalDevice] = useState<string | null>(null);

  const bookNamesRef = useRef(bookNames);
  bookNamesRef.current = bookNames;
  const onScriptureRef = useRef(onScripture);
  onScriptureRef.current = onScripture;
  const onVersionRef = useRef(onVersion);
  onVersionRef.current = onVersion;
  const versionIdsRef = useRef(versionIds);
  versionIdsRef.current = versionIds;
  const matchQuoteRef = useRef(matchQuote);
  matchQuoteRef.current = matchQuote;
  const liveForRef = useRef<ScriptureGoesLive>(scriptureLive ?? { reference: false, quoted: false, paraphrased: false });
  liveForRef.current = scriptureLive ?? { reference: false, quoted: false, paraphrased: false };

  /*
   * A verse the preacher quoted or alluded to WITHOUT naming where it is. These
   * never go to the screen on their own: the operator is asked, and only a Yes
   * cues it. A cited reference ("John 3:16") still goes straight through.
   */
  const [suggestion, setSuggestion] = useState<ScriptureSuggestion | null>(null);
  const suggestionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emitScripture = useCallback(
    (query: string, versionId: string | undefined, info: { why: "reference" | "quoted" | "paraphrased"; confidence: number; live: boolean }) => {
      if (info.why === "reference") {
        onScriptureRef.current?.(query, versionId, info);
        return;
      }
      if (suggestionTimer.current) clearTimeout(suggestionTimer.current);
      setSuggestion({ query, versionId, why: info.why, confidence: info.confidence, at: Date.now() });
      // Left unanswered for a while, it goes away rather than piling up.
      suggestionTimer.current = setTimeout(() => setSuggestion(null), 45_000);
    },
    [],
  );
  const acceptSuggestion = useCallback(() => {
    setSuggestion((s) => {
      if (s) onScriptureRef.current?.(s.query, s.versionId, { why: s.why, confidence: s.confidence, live: false });
      return null;
    });
  }, []);
  const dismissSuggestion = useCallback(() => setSuggestion(null), []);
  const rankRef = useRef(rankVerses);
  rankRef.current = rankVerses;
  const trackerRef = useRef(new ParaphraseTracker());
  const guardRef = useRef(new SwitchGuard());
  const appCmdRef = useRef(onAppCommand);
  appCmdRef.current = onAppCommand;
  const heardRef = useRef(onHeard);
  heardRef.current = onHeard;
  const sungRef = useRef(onSung);
  sungRef.current = onSung;
  const slideModeRef = useRef(slideMode);
  slideModeRef.current = slideMode;
  const liveChapterRef = useRef(liveChapter);
  liveChapterRef.current = liveChapter;
  const careRef = useRef<SwitchCare>(switchCare);
  careRef.current = switchCare;
  /** Words in the stretch of speech the latest paraphrase ranking was made on. */
  const windowWordsRef = useRef(0);
  const contextRef = useRef(scriptureContext ?? null);
  contextRef.current = scriptureContext ?? null;
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const localModelRef = useRef(localModel ?? null);
  localModelRef.current = localModel ?? null;
  const languageRef = useRef(language ?? null);
  languageRef.current = language ?? null;
  const localHostRef = useRef(localModelHost ?? null);
  localHostRef.current = localModelHost?.trim() || null;
  const accentedRef = useRef(accentedEnglish);
  accentedRef.current = accentedEnglish;

  const wsRef = useRef<WebSocket | null>(null);
  const redialRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Bumped by stop(), so a start() still waiting on the network knows it is no longer wanted. */
  const runRef = useRef(0);
  const mediaRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const transcriptRef = useRef<string[]>([]);
  const idxRef = useRef(currentIndex);
  const slidesRef = useRef(slides);
  const lastAdvanceRef = useRef(0);
  const lastSeenIdxRef = useRef(currentIndex);
  const cameFromRef = useRef(-1);
  const wordsRef = useRef<string[][] & { src?: unknown }>([]);
  const tuningRef = useRef({ threshold, lookahead });
  // Read through a ref: start() is a stable callback, so changing the mic in
  // Settings must not tear down and restart a listening session mid-song.
  const inputDeviceIdRef = useRef(inputDeviceId ?? null);
  const noiseSuppressionRef = useRef(noiseSuppression);
  const echoCancellationRef = useRef(echoCancellation);
  idxRef.current = currentIndex;
  slidesRef.current = slides;
  tuningRef.current = { threshold, lookahead };
  inputDeviceIdRef.current = inputDeviceId ?? null;
  noiseSuppressionRef.current = noiseSuppression;
  echoCancellationRef.current = echoCancellation;

  const slideTokens = useCallback((i: number) => {
    const s = slidesRef.current[i];
    if (!s) return [];
    return tokenize([...s.sourceLines, ...s.translationLines].join(" "));
  }, []);

  const evaluate = useCallback((interimTokens: string[] = []) => {
    // Interim words are what is being said RIGHT NOW. Counting them lets a slide
    // advance as its last line is sung rather than a pause after it, which is the
    // difference between keeping up with a song and trailing it. They are only
    // ever looked at, never kept: the next final result replaces them.
    const tokens = interimTokens.length ? [...transcriptRef.current, ...interimTokens] : transcriptRef.current;
    const cur = idxRef.current;
    const { threshold: thr, lookahead: look } = tuningRef.current;
    // Moved by hand since we last looked: that counts as a move, so nothing
    // pulls it straight back.
    if (cur !== lastSeenIdxRef.current) {
      cameFromRef.current = lastSeenIdxRef.current;
      lastSeenIdxRef.current = cur;
      lastAdvanceRef.current = Date.now();
    }
    // Word by word first: on the last words of this slide, the first words of
    // a coming one, or a run from anywhere else in the song (verse to chorus).
    const n = slidesRef.current.length;
    if (wordsRef.current.length !== n || wordsRef.current.src !== slidesRef.current) {
      const w = Object.assign(
        slidesRef.current.map((_, i) => slideTokens(i)),
        { src: slidesRef.current },
      );
      wordsRef.current = w;
    }
    const move = decideLyricMove({
      slides: wordsRef.current,
      current: cur,
      heard: tokens,
      lookahead: Math.max(look, 3),
      aheadWords: (wordsRef.current[cur]?.length ?? 0) >= 9 ? 3 : 2,
      sinceMove: Date.now() - lastAdvanceRef.current,
      cameFrom: cameFromRef.current,
    });
    if (move) {
      lastAdvanceRef.current = Date.now();
      cameFromRef.current = cur;
      lastSeenIdxRef.current = move.to;
      const slide = slidesRef.current[move.to];
      const first = slide?.sourceLines.find((l) => l.trim()) ?? `Slide ${move.to + 1}`;
      note("slide", first.length > 42 ? `${first.slice(0, 42)}…` : first, "sung");
      onAdvanceTo(move.to);
      return;
    }
    // Look at the next few slides; advance to the furthest confident match.
    let best = -1;
    let bestScore = thr; // threshold
    for (let i = cur + 1; i <= Math.min(cur + look, slidesRef.current.length - 1); i++) {
      const sc = matchScore(tokens, slideTokens(i));
      if (sc >= bestScore) {
        best = i;
        bestScore = sc;
      }
    }
    if (best >= 0 && Date.now() - lastAdvanceRef.current > 800) {
      lastAdvanceRef.current = Date.now();
      cameFromRef.current = cur;
      lastSeenIdxRef.current = best;
      const slide = slidesRef.current[best];
      const first = slide?.sourceLines.find((l) => l.trim()) ?? `Slide ${best + 1}`;
      note("slide", first.length > 42 ? `${first.slice(0, 42)}…` : first, "sung");
      onAdvanceTo(best);
    }
  }, [onAdvanceTo, slideTokens, note]);

  /*
   * The level the mixer's Microphone meter shows while Auto-Follow listens.
   *
   * Tapped off the stream that is already open rather than a second one -
   * two streams on one microphone means two recording indicators, and some
   * drivers will not hand the device out twice.
   */
  const meterRef = useRef<{ ctx: AudioContext; timer: ReturnType<typeof setInterval> } | null>(null);

  const stopMeter = useCallback(() => {
    const m = meterRef.current;
    meterRef.current = null;
    if (!m) return;
    clearInterval(m.timer);
    void m.ctx.close().catch(() => {});
    publishMicLevel(null);
  }, []);

  const startMeter = useCallback(
    (stream: MediaStream) => {
      stopMeter();
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        // Not connected to the destination: the room mic through the room
        // speakers is feedback, not monitoring.
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        meterRef.current = {
          ctx,
          timer: setInterval(() => publishMicLevel(peakLevel(analyser, buf)), 80),
        };
      } catch {
        // No meter, but Auto-Follow itself carries on listening.
      }
    },
    [stopMeter],
  );

  const localRef = useRef<LocalRecogniser | null>(null);
  const pcmStopRef = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    runRef.current++;
    if (redialRef.current) clearTimeout(redialRef.current);
    redialRef.current = null;
    recorderRef.current?.stop();
    recorderRef.current = null;
    wsRef.current?.close();
    wsRef.current = null;
    pcmStopRef.current?.();
    pcmStopRef.current = null;
    localRef.current?.stop();
    localRef.current = null;
    stopMeter();
    mediaRef.current?.getTracks().forEach((t) => t.stop());
    mediaRef.current = null;
    transcriptRef.current = [];
    trackerRef.current.reset();
    guardRef.current.reset();
    setEvents([]);
    setModelProgress(null);
    setErrorText(null);
    setLocalDevice(null);
    setStatus("off");
  }, [stopMeter]);

  /*
   * A reference read out loud, cued once.
   *
   * Only the sentence just finished is looked at, not the rolling window the
   * lyric matcher uses: a preacher who says "John three sixteen" and then
   * preaches on it for ten minutes should not have the verse re-cued every
   * time the window happens to still contain those words. Saying it again
   * deliberately does cue it again, once enough has been said in between for
   * it to leave the last-seen slot.
   */
  const lastRefRef = useRef<string | null>(null);
  const listenForScripture = useCallback(
    (sentence: string, final: boolean): boolean => {
      if (!bookNamesRef.current?.length || !onScriptureRef.current) return false;

      // "...in the New Living Translation." Said with a reference most of the
      // time, occasionally on its own about whatever is already up.
      const version = versionIdsRef.current?.length
        ? parseSpokenVersion(sentence, versionIdsRef.current)
        : null;

      const ref = parseSpokenReference(sentence, bookNamesRef.current, contextRef.current);
      let query = ref ? spokenRefToQuery(ref) : null;

      /*
       * Nothing cited - but the preacher may be QUOTING.
       *
       * Only on a finished sentence. A half-heard interim is exactly the
       * input this must not act on, because the matcher works on a long
       * exact run of words and a truncated one would land on whichever
       * verse happens to share the fragment.
       */
      let quoted = false;
      let confidence = 100; // a cited reference is unmistakable
      if (!query && final && matchQuoteRef.current) {
        const hit = matchQuoteRef.current(sentence);
        query = hit?.query ?? null;
        confidence = hit?.confidence ?? 0;
        quoted = hit !== null;
      }

      if (!query) {
        // A version named with nothing else: change the wording of what is
        // already on the screen and leave the passage alone.
        if (version && final && onVersionRef.current) {
          if (lastRefRef.current !== `version:${version}`) {
            lastRefRef.current = `version:${version}`;
            note("scripture", version.toUpperCase(), "version");
            onVersionRef.current(version);
          }
        }
        return false;
      }

      // Keyed on both, so "John three sixteen" and then "the same verse in
      // the Message" is two different things rather than a repeat.
      const key = `${query}|${version ?? ""}`;
      if (key === lastRefRef.current) return true; // already handled: still a reference, not a paraphrase
      const why = quoted ? "quoted" : "reference";
      // Leaving the chapter on screen has to be earned. A hold is not logged
      // and not remembered as handled, so hearing it again can still count.
      const verdict = guardRef.current.decide(
        {
          why,
          query,
          // A quotation's confidence is its run length; a reference is judged by the sentence.
          words: quoted ? Math.round(6 + ((confidence - 68) / 30) * 6) : sentence.trim().split(/\s+/).length,
          confidence,
          sentence,
        },
        liveChapterRef.current,
        careRef.current,
        Date.now(),
      );
      if (!verdict.go) return true;
      lastRefRef.current = key;
      // Decided here, once, so the screen and the log can never disagree about
      // whether this one went out: the log says what the cue was told.
      const live = liveForRef.current[why];
      note(
        "scripture",
        version ? `${titleCase(query)} (${version.toUpperCase()})` : titleCase(query),
        why,
        { query, versionId: version ?? undefined, confidence, live },
      );
      emitScripture(query, version ?? undefined, { why, confidence, live });
      return true;
    },
    [note, emitScripture],
  );

  /*
   * A paraphrase: the verse is not cited and not read out, but the sentence is
   * plainly about it. Ranked on a rolling window of the last few seconds of
   * speech - the committed words plus whatever is still being spoken - so it
   * can fire mid-sentence, as soon as the same verse has stayed on top for two
   * updates. See lib/verse-rank.ts and lib/follow-detect.ts.
   */
  const lastRankAt = useRef(0);
  const interimEvalAt = useRef(0);
  const listenForParaphrase = useCallback(
    (interimText: string, final: boolean) => {
      const rank = rankRef.current;
      if (!rank || !onScriptureRef.current) return;
      const now = Date.now();
      // Interim results arrive several times a second; a ranking takes a
      // fraction of a millisecond but the answer only changes with new words.
      if (!final && now - lastRankAt.current < 300) return;
      lastRankAt.current = now;

      // The sentence being spoken, ranked on its own words. Mixing in the
      // sentence before it dilutes the match - half the words would be about
      // something else - so a previous sentence is only borrowed when this one is
      // too short to rank, which is a preacher pausing mid-thought.
      const own = tokenize(interimText);
      const tail = transcriptRef.current;
      const window = (
        own.length >= 8 ? own : final ? tail.slice(-12) : [...tail.slice(-(10 - own.length)), ...own]
      ).join(" ");
      if (window.split(" ").length < 5) return;
      windowWordsRef.current = own.length >= 8 ? own.length : window.split(" ").length;

      const ranked = rank(window);
      if (Array.isArray(ranked)) handleRanked(ranked, final, now);
      else {
        // The meaning model answers a few milliseconds later. Only the newest
        // question is acted on, so a slow answer never overrides a fresher one.
        const seq = ++rankSeq.current;
        void ranked.then((r) => {
          if (seq === rankSeq.current) handleRanked(r, final, Date.now());
        });
      }
    },
    [note],
  );
  const rankSeq = useRef(0);
  const handleRanked = useCallback(
    (candidates: VerseCandidate[], final: boolean, now: number) => {
      const hit = trackerRef.current.feed(candidates, final, now);
      if (!hit) return;
      const query = `${hit.cue.name} ${hit.cue.chapter}:${hit.cue.verse}`;
      // The same verse just handled as a reference or a quotation is not news.
      if (lastRefRef.current?.startsWith(`${query}|`)) return;
      const verdict = guardRef.current.decide(
        { why: "paraphrased", query, words: windowWordsRef.current, confidence: hit.cue.confidence },
        liveChapterRef.current,
        careRef.current,
        now,
      );
      if (!verdict.go) {
        // Let the same verse be offered again, so a second sighting can confirm it.
        trackerRef.current.reset();
        return;
      }
      const live = liveForRef.current.paraphrased;
      lastRefRef.current = `${query}|`;
      note("scripture", titleCase(query), "paraphrased", {
        query,
        confidence: hit.cue.confidence,
        live,
        alternatives: hit.alternatives.slice(0, 3).map((c) => ({
          query: `${c.name} ${c.chapter}:${c.verse}`,
          confidence: c.confidence,
        })),
      });
      emitScripture(query, undefined, { why: "paraphrased", confidence: hit.cue.confidence, live });
    },
    [note, emitScripture],
  );

  /*
   * Act on what is being said, not on what has been said.
   *
   * Deepgram finalises an utterance only once the speaker pauses, which for a
   * preacher mid-flow can be ten or fifteen seconds after the reference left
   * their mouth. Reading the interim results instead puts the verse up while
   * the sentence is still being spoken - which is the whole point, since the
   * congregation is already turning there.
   *
   * It is safe here in a way it would not be for the lyric matcher: a
   * reference is only acted on when the shape is unmistakable, and the same
   * reference arriving again as the interim firms up is swallowed by the
   * dedupe above. The worst case is a correction - "John three" and then
   * "John three sixteen" a moment later - which lands on the right verse one
   * step late rather than on the wrong one.
   */
  /*
   * A presentation, followed by voice: spoken commands first ("next slide",
   * "go back", "slide five"), then the words of a slide said anywhere in the
   * deck. Returns true when it acted, so the same sentence is not also tried
   * as a Bible reference.
   */
  const firedCommands = useRef(new Map<string, number>());
  const firedApp = useRef(new Map<string, number>());
  /** "Go to the Bible tab", "look for Amazing Grace". True when one was carried out. */
  const listenForApp = useCallback(
    (sentence: string, final: boolean): boolean => {
      const handler = appCmdRef.current;
      if (!handler) return false;
      const now = Date.now();
      let acted = false;
      for (const { id, command } of parseAppCommands(sentence, { final })) {
        // A search is only trusted on a finished sentence; the name may not all be in yet.
        if (command.kind === "find" && !final) continue;
        const seen = firedApp.current.get(id);
        if (seen !== undefined && now - seen < 15_000) continue;
        firedApp.current.set(id, now);
        for (const [k, t] of firedApp.current) if (now - t > 60_000) firedApp.current.delete(k);
        const did = handler(command, final);
        if (!did) continue;
        acted = true;
        note("app", did, "command");
      }
      return acted;
    },
    [note],
  );
  /** Said in passing: only on a finished sentence, and not while a song is being followed. */
  const listenInPassing = useCallback(
    (sentence: string) => {
      const h = heardRef.current;
      if (!h) return;
      const live = slidesRef.current[idxRef.current] as { kind?: string } | undefined;
      if (live?.kind === "lyric" && Date.now() - lastAdvanceRef.current < 30_000) return;
      const did = h(sentence);
      if (did) note("app", did, "spoken");
    },
    [note],
  );
  const spokenJump = useRef({ idx: -1, n: 0 });
  const listenForSlide = useCallback(
    (sentence: string, final: boolean): boolean => {
      if (!slideModeRef.current) return false;
      const now = Date.now();
      let cursor = idxRef.current;
      let acted = false;
      for (const { id, command } of parseSlideCommands(sentence)) {
        const seen = firedCommands.current.get(id);
        if (seen !== undefined && now - seen < 15_000) continue;
        firedCommands.current.set(id, now);
        for (const [k, t] of firedCommands.current) if (now - t > 60_000) firedCommands.current.delete(k);
        const to = commandTarget(command, cursor, slidesRef.current.length);
        if (to < 0) continue;
        cursor = to;
        acted = true;
        lastAdvanceRef.current = now;
        note("slide", `Slide ${to + 1}`, "command");
        onAdvanceTo(to);
      }
      if (acted) return true;

      // The presenter saying what is written on a slide, in any order of slides.
      if (now - lastAdvanceRef.current < 1500) return false;
      const spoken = final ? transcriptRef.current : [...transcriptRef.current, ...slideTokensOf(sentence)];
      const at = findSpokenSlide(spoken, slidesRef.current, idxRef.current);
      if (at < 0) {
        spokenJump.current = { idx: -1, n: 0 };
        return false;
      }
      // Heard on a finished sentence, or on two updates in a row of a live one.
      spokenJump.current = spokenJump.current.idx === at ? { idx: at, n: spokenJump.current.n + 1 } : { idx: at, n: 1 };
      if (!final && spokenJump.current.n < 2) return false;
      spokenJump.current = { idx: -1, n: 0 };
      lastAdvanceRef.current = now;
      const first = slidesRef.current[at]?.sourceLines.find((l) => l.trim()) ?? `Slide ${at + 1}`;
      note("slide", first.length > 42 ? `${first.slice(0, 42)}…` : first, "spoken");
      onAdvanceTo(at);
      return true;
    },
    [note, onAdvanceTo],
  );

  const interimRef = useRef({ at: 0 });
  const listenForScriptureInterim = useCallback(
    (sentence: string) => {
      // Interim messages arrive several times a second. Parsing is cheap, but
      // there is no sense doing it on every keystroke-sized update.
      const now = Date.now();
      if (now - interimRef.current.at < 250) return;
      interimRef.current.at = now;
      // A cited reference wins; only an unexplained sentence is tried as a paraphrase.
      if (listenForApp(sentence, false)) return;
      if (listenForSlide(sentence, false)) return;
      // Only a cited reference is acted on mid-sentence. A quotation or paraphrase waits for the finished sentence and then asks.
      listenForScripture(sentence, false);
    },
    [listenForScripture, listenForParaphrase, listenForSlide, listenForApp],
  );

  /** The one place the room mic is opened, whichever engine is listening. */
  const phoneRef = useRef({ on: usePhoneMic, stream: phoneStream });
  phoneRef.current = { on: usePhoneMic, stream: phoneStream };

  const openMic = useCallback(async () => {
    if (phoneRef.current.on) {
      // Throws PHONE_MIC_WAITING until the phone connects. Noise reduction, when chosen, runs here.
      const used = await openPhoneMic({ noiseReduction: noiseSuppressionRef.current }, phoneRef.current.stream);
      mediaRef.current = used;
      startMeter(used);
      return used;
    }
    // Use the microphone chosen in Settings → AI. Without this the browser
    // picks the system default, which on Windows is often a webcam mic
    // pointed away from the room - Auto-Follow then "works" but hears
    // nothing. `ideal` (not `exact`) so a mic unplugged since it was chosen
    // falls back to the default instead of throwing mid-service.
    const deviceId = inputDeviceIdRef.current;
    const stream = await openCleanMic(deviceId, {
      noiseReduction: noiseSuppressionRef.current,
      echoCancellation: echoCancellationRef.current,
    });
    mediaRef.current = stream;
    // While Auto-Follow is listening it IS the microphone, so it reports the
    // level too: the mixer's meter then costs nothing extra, and nothing
    // opens the device a second time to draw it.
    startMeter(stream);
    return stream;
  }, [startMeter]);

  /**
   * The phone microphone has not connected yet. Not an error: the page that
   * owns this hook restarts listening when the phone's audio arrives, so all
   * this does is say what it is waiting for.
   */
  const waitForPhone = useCallback((e: unknown) => {
    if (!(e instanceof Error) || e.message !== PHONE_MIC_WAITING) return false;
    setErrorText(
      castRelayReachable() === false
        ? "The phone cannot connect: Vifug's pairing service is not answering. Choose the computer's microphone for now."
        : "Waiting for your phone. Open the link on the phone and press Send my microphone.",
    );
    setStatus("connecting");
    return true;
  }, []);

  /**
   * Whisper on this machine - no key, no account, no uplink.
   *
   * Everything downstream is the same as Deepgram's: whole utterances in,
   * the lyric matcher and the scripture listener fed exactly as before. The
   * only honest difference is latency, which is why the heavier models carry
   * a warning rather than being hidden.
   */
  const startLocal = useCallback(async () => {
    setErrorText(null);
    setStatus("connecting");
    try {
      const stream = await openMic();
      const rec = new LocalRecogniser(
        // Not necessarily the model in the dropdown: a non-English language,
        // or accented English, needs the all-languages build of it.
        effectiveModel(
          localModelRef.current || DEFAULT_WHISPER_MODEL,
          languageRef.current,
          accentedRef.current,
        ),
        languageRef.current,
        (ev) => {
          if (ev.type === "progress") {
            setModelProgress(ev.total ? ev.loaded / ev.total : null);
            return;
          }
          if (ev.type === "ready") {
            setModelProgress(null);
            setLocalDevice(ev.device);
            setStatus("listening");
            return;
          }
          if (ev.type === "error") {
            setErrorText(ev.message);
            setStatus("error");
            return;
          }
          const toks = tokenize(ev.text);
          if (!toks.length) return;
          transcriptRef.current = [...transcriptRef.current, ...toks].slice(-40);
          setHeard(transcriptRef.current.slice(-10).join(" "));
          sungRef.current?.(ev.text);
          if (listenForApp(ev.text, true)) return;
          listenInPassing(ev.text);
          if (listenForSlide(ev.text, true)) return;
          if (!listenForScripture(ev.text, true)) listenForParaphrase(ev.text, true);
          if (!slideModeRef.current) evaluate();
        },
        localHostRef.current,
      );
      localRef.current = rec;
      rec.start();
      // Audio starts flowing straight away: the worker buffers it while the
      // model downloads, so the first thing said is not lost to the wait.
      pcmStopRef.current = pcmFromStream(stream, (pcm) => rec.push(pcm));
    } catch (e) {
      if (waitForPhone(e)) return;
      setStatus("error");
      mediaRef.current?.getTracks().forEach((t) => t.stop());
    }
  }, [openMic, evaluate, listenForScripture, listenForParaphrase, waitForPhone]);

  const start = useCallback(async () => {
    if (engineRef.current === "local") return startLocal();
    setErrorText(null);
    const run = runRef.current;
    setStatus("connecting");
    try {
      const cfgRes = await api.autofollow.config.$get();
      const cfg = (await cfgRes.json()) as
        | { enabled: false; reason?: string }
        | { enabled: true; key: string; model: string; language?: string; provider: string };
      if (run !== runRef.current) return;
      if (!cfg.enabled) {
        setStatus("unavailable");
        return;
      }

      const stream = await openMic();
      // Stopped while the microphone was opening: let it go and leave the newer run alone.
      if (run !== runRef.current) return stream.getTracks().forEach((t) => t.stop());

      // No `encoding` param: MediaRecorder sends containerized WebM/Opus and
      // Deepgram auto-detects containers; forcing encoding=opus (raw packets)
      // makes transcription silently fail.
      const url = deepgramUrl(cfg, bookNamesRef.current);
      /*
       * The line to Deepgram drops now and then: Wi-Fi hiccups, a router
       * swaps, the service closes it. Nothing used to dial again, so the panel
       * went on saying "Listening" and heard nothing for the rest of the
       * service. The microphone stays open; only the line is replaced.
       */
      let tries = 0;
      const dial = () => {
        const ws = new WebSocket(url, ["token", cfg.key]);
        wsRef.current = ws;

        ws.onopen = () => {
          if (run !== runRef.current) return ws.close();
          setStatus("listening");
          setErrorText(null);
          const rec = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: SPEECH_BITRATE });
          recorderRef.current = rec;
          rec.ondataavailable = (ev) => {
            if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) ws.send(ev.data);
            // Following words said seconds ago is worse than missing a few: start afresh at "now".
            if (uploadBehind(ws.bufferedAmount)) {
              lineLost();
              ws.onmessage = null;
              ws.close();
            }
          };
          // 100 ms, not 250: every chunk waits in the recorder until it is full
          // before it is sent, so the chunk length is a floor on how soon any
          // word can reach the recogniser.
          rec.start(100);
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            tries = 0; // it is really working, not just connecting and being dropped
            const alt = msg.channel?.alternatives?.[0];
            const text: string = alt?.transcript ?? "";
            if (text && !msg.is_final) {
              listenForScriptureInterim(text);
              const now = Date.now();
              // Not with a deck up: the song matcher would move a presentation
              // on by words that only resemble a slide's, as finished speech
              // already does not.
              if (!slideModeRef.current && now - interimEvalAt.current > 150) {
                interimEvalAt.current = now;
                evaluate(tokenize(text));
              }
            }
            if (text && msg.is_final) {
              const toks = tokenize(text);
              if (toks.length) {
                transcriptRef.current = [...transcriptRef.current, ...toks].slice(-40);
                setHeard(transcriptRef.current.slice(-10).join(" "));
                sungRef.current?.(text);
                if (listenForApp(text, true)) return;
                listenInPassing(text);
                if (listenForSlide(text, true)) return;
                if (!listenForScripture(text, true)) listenForParaphrase(text, true);
                if (!slideModeRef.current) evaluate();
              }
            }
          } catch {
            /* ignore */
          }
        };

        const lineLost = () => {
          if (run !== runRef.current || wsRef.current !== ws) return; // stopped on purpose
          recorderRef.current?.stop();
          recorderRef.current = null;
          wsRef.current = null;
          // Refused again and again from the start: a bad key or no internet. Say so, and keep trying slowly.
          if (tries >= 3) {
            setStatus("error");
            setErrorText("The speech service is not answering. Check the internet and the Deepgram key. Still trying.");
          } else setStatus("connecting");
          redialRef.current = setTimeout(dial, redialDelay(tries++));
        };
        ws.onclose = lineLost;
      };
      dial();
    } catch (e) {
      if (waitForPhone(e)) return;
      setStatus("error");
      mediaRef.current?.getTracks().forEach((t) => t.stop());
    }
  }, [evaluate, openMic, startLocal, listenForScripture, listenForScriptureInterim, listenForParaphrase, waitForPhone]);

  useEffect(() => stop, [stop]);

  return { status, heard, start, stop, modelProgress, errorText, events, localDevice, suggestion, acceptSuggestion, dismissSuggestion };
}
