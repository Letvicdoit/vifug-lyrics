import { useEffect, useMemo, useRef, useState } from "react";
import { Search, BookOpen, Play, Eye, Columns2, X, History, Trash2 } from "lucide-react";
import { bibleHistory, useBibleHistory, whenLabel, type BibleHistoryEntry } from "../lib/bible-history";
import {
  useBibleManifest, useChapter, bookName, parseReference, searchVersion, versionAbbr,
  type BibleVersion, type SearchHit,
} from "../hooks/use-bible";
import type { StageSlide } from "../lib/stage";
import { Spinner } from "./bits";
import { FormattableText } from "./formattable-text";
import { useVerseFormats } from "../hooks/use-verse-formats";
import { toRunLines, type TextFormat } from "../lib/rich-text";
import { passageLines, verseRange, verseSpan } from "../lib/bible-passage";
import { rankVersions, resolveCountry, useLanguage, useT } from "../lib/i18n";
import { useSettings } from "../hooks/use-settings";

/** Build a bible StageSlide for a single verse. */
export function verseSlide(
  version: BibleVersion,
  code: string,
  name: string,
  chapter: number,
  verse: number,
  text: string,
  slideIndex: number,
  slideCount: number,
  formats: TextFormat[] = [],
  /** A second version shown under the first, for comparing wordings. */
  compare?: { version: BibleVersion; text: string } | null,
): StageSlide {
  const second = compare?.text.trim() ? compare : null;
  return {
    kind: "bible",
    sourceLines: [text],
    translationLines: second ? [second.text] : [],
    caption: `${name} ${chapter}:${verse}`,
    // Abbreviation, not the full label: this is what SlideRender puts in
    // brackets after the reference - "John 3:16 (MSG)".
    title: second ? `${versionAbbr(version)} / ${versionAbbr(second.version)}` : versionAbbr(version),
    slideId: `${version.id}-${code}-${chapter}-${verse}${second ? `+${second.version.id}` : ""}`,
    slideIndex,
    slideCount,
    bibleRef: { versionId: version.id, code, chapter, verses: [verse] },
    // A verse is one line, so its runs are a single-entry list. Omitted
    // entirely when unformatted so the output keeps rendering plain strings.
    ...(formats.length ? { sourceRuns: toRunLines(text, formats) } : {}),
  };
}

const NO_VERSES: string[] = [];

/** Several verses of a chapter as one slide ("1 Kings 1:1-3"), optionally with a second version under it. */
export function passageSlide(
  version: BibleVersion,
  code: string,
  name: string,
  chapter: number,
  nums: number[],
  texts: string[],
  slideIndex: number,
  slideCount: number,
  compare?: { version: BibleVersion; texts: string[] } | null,
): StageSlide {
  const second = compare ? passageLines(nums, compare.texts) : [];
  const span = verseSpan(nums);
  return {
    kind: "bible",
    sourceLines: passageLines(nums, texts),
    translationLines: second,
    caption: `${name} ${chapter}:${span}`,
    title: second.length && compare ? `${versionAbbr(version)} / ${versionAbbr(compare.version)}` : versionAbbr(version),
    slideId: `${version.id}-${code}-${chapter}-${span.replace(/,/g, "_")}${second.length && compare ? `+${compare.version.id}` : ""}`,
    slideIndex,
    slideCount,
    bibleRef: { versionId: version.id, code, chapter, verses: [...new Set(nums)].sort((a, b) => a - b) },
  };
}

/** Versions grouped by language, the groups in the order the versions come (the app language's first). */
function versionGroups(versions: BibleVersion[]): [string, BibleVersion[]][] {
  const groups = new Map<string, BibleVersion[]>();
  for (const v of versions) groups.set(v.language, [...(groups.get(v.language) ?? []), v]);
  return [...groups];
}

/**
 * Bible browser. Owns version / book / chapter / verse navigation and search.
 * It computes the "active" ordered slide list (a whole chapter, or search hits)
 * and lifts it to the operator via onSlidesChange so the shared stage can
 * preview/send exactly what is on screen. previewId/liveId drive highlighting.
 */
export type BibleLangToggles = { yor: boolean; hau: boolean; ibo: boolean };

export function BiblePanel({
  onSlidesChange,
  onPreview: previewSlide,
  onSendLive: sendSlide,
  previewId,
  liveId,
  langs,
  cue,
}: {
  onSlidesChange: (slides: StageSlide[]) => void;
  /** `slideId` names the slide meant, for a cue that crosses a list change. */
  onPreview: (index: number, slideId?: string | null) => void;
  onSendLive: (index: number, slideId?: string | null) => void;
  previewId: string | null;
  liveId: string | null;
  /** Language packs enabled in Settings → Bible. */
  /** Language packs switched on in Settings; missing means on. */
  langs: Record<string, boolean>;
  /** External navigation request (e.g. cued from a service plan). */
  cue?: { versionId?: string; ref: string; nonce: number; live?: boolean } | null;
}) {
  const manifest = useBibleManifest();
  const allVersions = manifest.data?.versions ?? [];
  // English core is always on; other language packs are gated by settings.
  // Version ids yor/hau/ibo map directly to the toggle keys.
  // The app language's Bibles first, then the country's own, then English.
  const lang = useLanguage();
  const t = useT();
  const country = resolveCountry(useSettings().data?.country);
  const versions = useMemo(
    () => rankVersions(allVersions.filter((v) => v.lang === "en" || langs[v.id] !== false), lang, country),
    [allVersions, langs, lang, country],
  );
  const [versionId, setVersionId] = useState<string>("");
  useEffect(() => {
    // Pick a default, and fall back to the first enabled version if the current
    // one was just toggled off.
    if (!versions.length) return;
    if (!versionId || !versions.some((v) => v.id === versionId)) {
      setVersionId(versions[0].id);
    }
  }, [versions, versionId]);
  // Changing the app's language changes the Bible to one in that language.
  const shownLang = useRef(lang);
  useEffect(() => {
    if (shownLang.current === lang || !versions.length) return;
    shownLang.current = lang;
    setVersionId(versions[0].id);
  }, [lang, versions]);
  const version = versions.find((v) => v.id === versionId);

  const [code, setCode] = useState("JHN");
  const [chapter, setChapter] = useState(3);

  const chapterCount = version?.chapterCounts[code] ?? 0;
  useEffect(() => {
    // Only clamp once the version manifest is loaded (chapterCount > 0),
    // otherwise the default chapter gets reset before counts are known.
    if (chapterCount > 0 && chapter > chapterCount) setChapter(1);
  }, [chapterCount, chapter]);

  const chapterQ = useChapter(versionId || null, code, chapter);
  const verses = chapterQ.data ?? [];

  /* ---- compare two versions / several verses on one slide ---- */
  const [compareId, setCompareId] = useState<string>("");
  const compareVersion = compareId && compareId !== versionId ? versions.find((v) => v.id === compareId) ?? null : null;
  const compareQ = useChapter(compareVersion ? compareVersion.id : null, code, chapter);
  const compareVerses = (compareVersion ? compareQ.data : undefined) ?? NO_VERSES;
  // Verses ticked to share one slide. Tied to the chapter they were ticked in.
  const chapterKey = `${code}-${chapter}`;
  const [pickedState, setPickedState] = useState<{ key: string; nums: number[] }>({ key: "", nums: [] });
  const picked = pickedState.key === chapterKey ? pickedState.nums : [];
  const anchor = useRef<number | null>(null);
  const setPicked = (nums: number[]) => setPickedState({ key: chapterKey, nums: [...new Set(nums)].sort((a, b) => a - b) });
  const togglePick = (n: number) => { anchor.current = n; setPicked(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n]); };
  const pickTo = (n: number) => {
    const from = anchor.current ?? n;
    setPicked(verseRange(from, n, verses.length));
  };
  const name = bookName(manifest.data, code, versionId);

  /* ---- search ---- */
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Verse a typed reference points at (e.g. "john 3 16" → 16). We scroll to it
  // and let Enter preview→send it without the operator hunting for the verse.
  const [targetVerse, setTargetVerse] = useState<number | null>(null);
  /**
   * A verse asked for from somewhere else - the phone remote or a service plan
   * - waiting for its chapter to load so it can be cued. Distinct from
   * targetVerse, which only scrolls: a reference sent deliberately from
   * another device is a request to put that verse in preview.
   */
  const [cuedVerse, setCuedVerse] = useState<number | null>(null);
  /**
   * Whether the cue in flight wants the screen or only Preview. Held beside
   * the verse rather than read off the cue when it lands, because the cue
   * object is cleared and re-sent while the chapter is still loading.
   */
  const cuedLive = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const { formatsFor, setFormatsFor } = useVerseFormats();

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!version || !manifest.data || query.trim().length < 2) {
      setHits(null);
      setSearching(false);
      setTargetVerse(null);
      return;
    }
    // Instant jump when the query is a reference like "John 3:16" / "john 3 16".
    const ref = parseReference(query, manifest.data);
    if (ref && version.books.includes(ref.code)) {
      setHits(null);
      setSearching(false);
      setCode(ref.code);
      setChapter(ref.chapter);
      // Remember the verse so we scroll to it (and Enter can preview/send it).
      setTargetVerse(ref.verse);
      // "1 kings 1:1-3": tick the whole run so it can go up as one slide.
      if (ref.endVerse && ref.endVerse > ref.verse) {
        anchor.current = ref.verse;
        setPickedState({ key: `${ref.code}-${ref.chapter}`, nums: verseRange(ref.verse, ref.endVerse, 200) });
      } else {
        setPickedState({ key: "", nums: [] });
      }
      return;
    }
    setTargetVerse(null);
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      const res = await searchVersion(version, manifest.data!, query);
      setHits(res);
      setSearching(false);
    }, 350);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query, version, manifest.data]);

  /*
   * React to an external cue - a service plan, or a reference sent from the
   * phone remote.
   *
   * The nonce of the cue this panel has already acted on. A cue can arrive
   * before there is any manifest to resolve it against: the remote switches
   * the operator to the Bible tab and sends the reference in the same breath,
   * so this panel mounts with the cue already in hand and the manifest still
   * in flight. This used to run once, bail on the missing manifest, and never
   * look again - "gen 2 4" from a phone opened the Bible tab on John 3 and
   * dropped the reference entirely. Remembering what has been handled, rather
   * than assuming one run per cue, lets the effect wait for the manifest and
   * still fire exactly once.
   */
  const handledCue = useRef<number | null>(null);
  useEffect(() => {
    if (!cue || !manifest.data) return;
    if (handledCue.current === cue.nonce) return;
    handledCue.current = cue.nonce;
    if (cue.versionId && versions.some((v) => v.id === cue.versionId)) {
      setVersionId(cue.versionId);
    }
    const ref = parseReference(cue.ref, manifest.data);
    if (ref) {
      setQuery("");
      setHits(null);
      setCode(ref.code);
      setChapter(ref.chapter);
      // The verse was being parsed and then dropped, so "Psalm 3 16" from the
      // phone opened Psalm 3 at verse 1. Whoever asked for a verse wants that
      // verse cued, not the top of its chapter - but the chapter has to load
      // first, so it is remembered and acted on once the verses arrive.
      setTargetVerse(ref.verse);
      if (ref.endVerse && ref.endVerse > ref.verse) {
        anchor.current = ref.verse;
        setPickedState({ key: `${ref.code}-${ref.chapter}`, nums: verseRange(ref.verse, ref.endVerse, 200) });
      } else {
        setPickedState({ key: "", nums: [] });
      }
      cuedLive.current = cue.live === true;
      setCuedVerse(ref.verse);
    } else {
      setQuery(cue.ref);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue?.nonce, manifest.data]);

  // The ordered slide list currently shown: search hits (if any) else chapter.
  const activeSlides = useMemo<StageSlide[]>(() => {
    if (!version) return [];
    if (hits) {
      return hits.map((h, i) =>
        verseSlide(
          version, h.code, h.name, h.chapter, h.verse, h.text, i, hits.length,
          formatsFor(`${version.id}-${h.code}-${h.chapter}-${h.verse}`),
        ),
      );
    }
    const withPassage = picked.length > 0 && verses.length > 0;
    const count = verses.length + (withPassage ? 1 : 0);
    const list = verses.map((text, i) =>
      verseSlide(
        version, code, name, chapter, i + 1, text, i, count,
        formatsFor(`${version.id}-${code}-${chapter}-${i + 1}`),
        compareVersion ? { version: compareVersion, text: compareVerses[i] ?? "" } : null,
      ),
    );
    // The ticked verses together, as one more slide at the end of the chapter.
    if (withPassage) {
      list.push(passageSlide(
        version, code, name, chapter, picked, verses, verses.length, count,
        compareVersion ? { version: compareVersion, texts: compareVerses } : null,
      ));
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, hits, verses, code, name, chapter, formatsFor, compareVersion, compareVerses, pickedState, chapterKey]);
  const passageIndex = !hits && picked.length > 0 && verses.length > 0 ? verses.length : -1;

  /*
   * Every verse or passage used here goes into the Bible history: what is
   * previewed, and what is sent to the screen. Recorded from the slide
   * itself, so search results and ticked ranges are written down as exactly
   * what was shown.
   */
  const remember = (i: number, live: boolean) => {
    const sl = activeSlides[i];
    const br = sl?.bibleRef;
    if (!sl || !br) return;
    const v = versions.find((x) => x.id === br.versionId);
    bibleHistory.record({
      versionId: br.versionId,
      version: v ? versionAbbr(v) : br.versionId.toUpperCase(),
      code: br.code,
      chapter: br.chapter,
      verses: br.verses,
      caption: sl.caption,
      snippet: (sl.sourceLines.join(" ").replace(/^\s*\d+\s*/, "").slice(0, 90)),
      live,
    });
  };
  const onPreview = (i: number, slideId?: string | null) => {
    remember(i, false);
    previewSlide(i, slideId);
  };
  const onSendLive = (i: number, slideId?: string | null) => {
    remember(i, true);
    sendSlide(i, slideId);
  };

  /* ---- history ---- */
  const history = useBibleHistory();
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Go back to a passage from the history and cue it in Preview. */
  const openFromHistory = (e: BibleHistoryEntry) => {
    if (versions.some((v) => v.id === e.versionId)) setVersionId(e.versionId);
    setQuery("");
    setHits(null);
    setCode(e.code);
    setChapter(e.chapter);
    const first = e.verses[0] ?? 1;
    setTargetVerse(first);
    if (e.verses.length > 1) {
      anchor.current = first;
      setPickedState({ key: `${e.code}-${e.chapter}`, nums: e.verses });
    } else {
      setPickedState({ key: "", nums: [] });
    }
    cuedLive.current = false;
    setCuedVerse(first);
    setHistoryOpen(false);
  };

  // Lift the visible slide list so the shared stage previews/sends the same set.
  useEffect(() => {
    onSlidesChange(activeSlides);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlides]);

  // Once the referenced chapter is loaded, scroll its target verse into view so
  // the operator never has to hunt for it.
  useEffect(() => {
    if (hits || targetVerse == null || !verses.length) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-verse="${targetVerse}"]`);
    if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [verses, targetVerse, hits]);

  // Cue the verse a remote or plan asked for, once its chapter has arrived.
  // Cleared immediately so it fires once and does not fight the operator if
  // they then move to another verse themselves.
  useEffect(() => {
    if (cuedVerse == null || hits || !verses.length) return;
    // A range (1:1-3) is cued as the one combined slide; a single verse as itself.
    const idx = passageIndex >= 0 && passageIndex < activeSlides.length
      ? passageIndex
      : Math.min(Math.max(cuedVerse - 1, 0), verses.length - 1);
    setCuedVerse(null);
    /*
     * Name the slide, not just its position.
     *
     * This runs in the same commit that lifts the new chapter's slides up,
     * so the stage is still holding the previous chapter for one render.
     * An index on its own would land on whatever sits at that position in
     * the chapter being left - the right number, the wrong verse. The id
     * lets the stage wait for the slide actually meant.
     */
    const wantedId = activeSlides[idx]?.slideId ?? null;
    // Auto-Follow can be told to put a heard reference straight on the
    // screen; everything else still lands in Preview for the operator.
    if (cuedLive.current) {
      cuedLive.current = false;
      onSendLive(idx, wantedId);
    } else {
      onPreview(idx, wantedId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verses, cuedVerse, hits, activeSlides]);

  // Enter in the search box drives Preview → Live for a typed reference:
  //   1st Enter → preview the referenced verse · 2nd Enter → send it live.
  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !version || !manifest.data) return;
    const ref = parseReference(query, manifest.data);
    if (!ref || !version.books.includes(ref.code) || hits) return;
    e.preventDefault();
    // The reference effect has already navigated to code/chapter, so the verse
    // list is (or will be) this chapter. Target index = verse number - 1.
    const idx = ref.endVerse && ref.endVerse > ref.verse && passageIndex >= 0
      ? passageIndex
      : Math.min(Math.max(ref.verse - 1, 0), Math.max(verses.length - 1, 0));
    const targetSlideId = activeSlides[idx]?.slideId ?? null;
    if (targetSlideId && previewId === targetSlideId) onSendLive(idx);
    else onPreview(idx);
  };

  if (manifest.isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 text-[var(--v-text-faint)]">
        <Spinner /> Loading Bible…
      </div>
    );
  }
  if (manifest.isError || !version) {
    return <div className="p-6 text-sm text-[var(--v-text-faint)]">{t("Bible data unavailable.")}</div>;
  }

  const books = manifest.data!.canon.filter((b) => version.books.includes(b.code));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Controls */}
      <div className="space-y-2 border-b border-[var(--v-border)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={versionId}
            onChange={(e) => setVersionId(e.target.value)}
            className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            {/*
              ~30 English versions - group by language so the list stays
              scannable. Abbreviations only: an operator picking a version
              mid-service scans a column of three- and four-letter codes far
              faster than a mixed list of full names. The full label rides
              along as a tooltip for anyone who does not recognise one.
            */}
            {versionGroups(versions).map(([language, list]) => (
              <optgroup key={language} label={language}>
                {list.map((v) => (
                  <option key={v.id} value={v.id} title={v.label}>{versionAbbr(v)}</option>
                ))}
              </optgroup>
            ))}
          </select>

          <select
            value={code}
            onChange={(e) => { setCode(e.target.value); setChapter(1); setQuery(""); setHits(null); }}
            className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            {books.map((b) => (
              <option key={b.code} value={b.code}>{version.bookNames?.[b.code] ?? b.name}</option>
            ))}
          </select>

          <select
            value={chapter}
            onChange={(e) => { setChapter(Number(e.target.value)); setQuery(""); setHits(null); }}
            className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            {Array.from({ length: chapterCount }, (_, i) => i + 1).map((c) => (
              <option key={c} value={c}>{t("Ch {c}", { c })}</option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 text-[12px] text-[var(--v-text-faint)]" title={t("Show a second version under the first")}>
            <Columns2 className="h-3.5 w-3.5" />
            {t("Compare")}
            <select
              value={compareVersion?.id ?? ""}
              onChange={(e) => setCompareId(e.target.value)}
              className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1.5 text-sm text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
            >
              <option value="">{t("Off")}</option>
              {versions.filter((v) => v.id !== versionId).map((v) => (
                <option key={v.id} value={v.id} title={v.label}>{versionAbbr(v)}</option>
              ))}
            </select>
          </label>

          <span className="ml-auto text-[12px] text-[var(--v-text-faint)]">
            {t("More versions in Settings → Bible")}
          </span>
          <button
            type="button"
            onClick={() => setHistoryOpen((o) => !o)}
            aria-expanded={historyOpen}
            title={t("Every passage previewed or shown on this page")}
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] transition-colors ${
              historyOpen
                ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                : "border-[var(--v-border)] text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"
            }`}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            {t("History")}
            {history.length > 0 && <span className="text-[var(--v-text-faint)]">({history.length})</span>}
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v-text-faint)]" />
          {searching && <Spinner className="absolute right-2.5 top-1/2 -translate-y-1/2" />}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder={t("Reference (john 3 16) or any sentence from the Bible - Enter to preview, Enter again to go live")}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] py-2 pl-8 pr-8 text-sm outline-none focus:border-[var(--v-accent)]"
          />
        </div>
      </div>

      {historyOpen && (
        <BibleHistoryList
          entries={history}
          currentVersion={versionId}
          onOpen={openFromHistory}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {/* Verse / result list */}
      <div ref={listRef} className={`v-scroll min-h-0 flex-1 overflow-y-auto p-4 ${historyOpen ? "hidden" : ""}`}>
        {passageIndex >= 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-[var(--v-accent)]/50 bg-[var(--v-accent-soft)]/50 px-3 py-2 text-sm">
            <span className="font-medium">
              {name} {chapter}:{verseSpan(picked)}
              <span className="ml-2 text-[12px] font-normal text-[var(--v-text-faint)]">
                {picked.length} verse{picked.length === 1 ? "" : "s"} on one slide
              </span>
            </span>
            <span className="ml-auto flex items-center gap-1">
              <button onClick={() => onPreview(passageIndex)} className="rounded px-2 py-1 text-[12px] hover:bg-[var(--v-surface-3)]">{t("Preview")}</button>
              <button onClick={() => onSendLive(passageIndex)} className="rounded px-2 py-1 text-[12px] text-[var(--v-live)] hover:bg-[var(--v-surface-3)]">{t("Send live")}</button>
              <button title={t("Clear selection")} onClick={() => setPicked([])} className="grid h-6 w-6 place-items-center rounded hover:bg-[var(--v-surface-3)]"><X className="h-3.5 w-3.5" /></button>
            </span>
          </div>
        )}
        {!hits && picked.length === 0 && verses.length > 1 && (
          <p className="mb-2 text-[11px] text-[var(--v-text-faint)]">
            {t("Tick verses (or Shift-click a range, or type “1 kings 1:1-3”) to show them together on one slide.")}
          </p>
        )}
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[var(--v-text-dim)]">
          <BookOpen className="h-4 w-4" />
          {hits
            ? hits.length === 1 ? t("1 result for “{q}”", { q: query.trim() }) : t("{n} results for “{q}”", { n: hits.length, q: query.trim() })
            : `${name} ${chapter}`}
          {chapterQ.isFetching && !hits && <Spinner />}
        </div>
        {hits && !hits.length ? (
          <p className="px-1 py-8 text-center text-sm text-[var(--v-text-faint)]">{t("No verses found.")}</p>
        ) : (
          <ul className="space-y-1">
            {activeSlides.map((s, i) => {
              if (i === passageIndex) return null; // shown above, in the selection bar
              const isLive = liveId === s.slideId;
              const isPreview = previewId === s.slideId;
              const isTarget = !hits && targetVerse === i + 1;
              return (
                <li key={s.slideId}>
                  <div
                    data-verse={hits ? undefined : i + 1}
                    className={`group flex items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors ${
                      isLive
                        ? "border-[var(--v-live)] bg-[var(--v-live-soft)]"
                        : isPreview
                          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]"
                          : isTarget
                            ? "border-[var(--v-accent)]/50 bg-[var(--v-accent-soft)]/50"
                            : "border-transparent hover:bg-[var(--v-surface-3)]"
                    }`}
                  >
                    {/* A div rather than a button: the verse text has to be
                        selectable so it can be marked up, and a drag inside a
                        button does not reliably produce a selection. Clicks
                        that ended a selection are ignored so highlighting a
                        phrase does not also cue the verse. */}
                    <div
                      role="button"
                      tabIndex={0}
                      className="flex flex-1 cursor-pointer items-start gap-2 text-left"
                      onClick={(e) => {
                        if (window.getSelection()?.toString()) return;
                        if (!hits && e.shiftKey) { pickTo(i + 1); return; }
                        if (!hits && (e.ctrlKey || e.metaKey)) { togglePick(i + 1); return; }
                        onPreview(i);
                      }}
                      onDoubleClick={() => onSendLive(i)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") onPreview(i);
                      }}
                    >
                      {!hits && (
                        <input
                          type="checkbox"
                          aria-label={`Select verse ${i + 1}`}
                          checked={picked.includes(i + 1)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => togglePick(i + 1)}
                          className="mt-1 shrink-0"
                        />
                      )}
                      <span className="mt-0.5 shrink-0 text-right text-[12px] font-semibold text-[var(--v-accent)]">
                        {hits ? `${s.caption}` : i + 1}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <FormattableText
                          text={s.sourceLines[0] ?? ""}
                          formats={formatsFor(s.slideId ?? "")}
                          onFormatsChange={(f) => setFormatsFor(s.slideId ?? "", f)}
                          emphasis={hits?.[i]?.spans}
                          className="font-lyric text-sm leading-snug text-[var(--v-text)]"
                        />
                        {!hits && s.translationLines[0] && (
                          <span className="text-[12px] leading-snug text-[var(--v-text-dim)]">
                            <b className="mr-1 text-[11px] text-[var(--v-text-faint)]">{compareVersion ? versionAbbr(compareVersion) : ""}</b>
                            {s.translationLines[0]}
                          </span>
                        )}
                        {hits?.[i]?.kind && hits[i]!.kind !== "phrase" && (
                          <span className="text-[11px] text-[var(--v-text-faint)]">
                            {hits[i]!.kind === "similar" ? "Close wording" : "Has all these words"}
                          </span>
                        )}
                        {hits?.[i]?.continues && (
                          <span className="text-[11px] text-[var(--v-text-faint)]">{t("Carries on into the next verse")}</span>
                        )}
                      </span>
                    </div>
                    {/* These are the primary actions on this screen, and they
                        were 22x22 - under the 24px minimum target size, and
                        genuinely fiddly to hit mid-service. The icon stays the
                        same size; the hit area around it grows. */}
                    <div className="v-row-action flex shrink-0 items-center gap-1">
                      <button
                        title={t("Preview")}
                        onClick={() => onPreview(i)}
                        className="grid h-7 w-7 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-accent)]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        title={t("Send live")}
                        onClick={() => onSendLive(i)}
                        className="grid h-7 w-7 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-live)]"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The Bible history, newest first: click one to go back to it. */
function BibleHistoryList({
  entries,
  currentVersion,
  onOpen,
  onClose,
}: {
  entries: BibleHistoryEntry[];
  currentVersion: string;
  onOpen: (e: BibleHistoryEntry) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [filter, setFilter] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const f = filter.trim().toLowerCase();
  const shown = f ? entries.filter((e) => `${e.caption} ${e.version} ${e.snippet}`.toLowerCase().includes(f)) : entries;
  return (
    <div className="v-scroll min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <History className="h-4 w-4 text-[var(--v-text-dim)]" aria-hidden="true" />
        <span className="text-sm font-medium text-[var(--v-text-dim)]">
          {entries.length ? t("{n} passages used", { n: entries.length }) : t("Bible history")}
        </span>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t("Find in history")}
          aria-label={t("Find in history")}
          className="ml-auto w-44 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1 text-[12px] outline-none focus:border-[var(--v-accent)]"
        />
        {entries.length > 0 &&
          (confirmClear ? (
            <span className="flex items-center gap-1 text-[12px]">
              {t("Clear all?")}
              <button onClick={() => { bibleHistory.clear(); setConfirmClear(false); }} className="rounded px-2 py-1 text-red-400 hover:bg-[var(--v-surface-3)]">{t("Clear")}</button>
              <button onClick={() => setConfirmClear(false)} className="rounded px-2 py-1 hover:bg-[var(--v-surface-3)]">{t("Keep")}</button>
            </span>
          ) : (
            <button onClick={() => setConfirmClear(true)} className="flex items-center gap-1 rounded px-2 py-1 text-[12px] text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)]">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> {t("Clear")}
            </button>
          ))}
        <button onClick={onClose} className="rounded px-2 py-1 text-[12px] text-[var(--v-accent)] hover:bg-[var(--v-surface-3)]">{t("Back to the Bible")}</button>
      </div>
      {!entries.length ? (
        <p className="px-1 py-8 text-center text-sm text-[var(--v-text-faint)]">
          {t("Nothing yet. Every verse or passage you preview or send live from this page is listed here.")}
        </p>
      ) : !shown.length ? (
        <p className="px-1 py-8 text-center text-sm text-[var(--v-text-faint)]">{t("No passages match.")}</p>
      ) : (
        <ul className="space-y-1">
          {shown.map((e) => (
            <li key={`${e.versionId}:${e.key}`} className="group flex items-center gap-2 rounded-md border border-transparent hover:bg-[var(--v-surface-3)]">
              <button
                type="button"
                onClick={() => onOpen(e)}
                title={t("Go back to this passage and preview it")}
                className="flex min-w-0 flex-1 items-start gap-3 px-3 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--v-text)]">
                    {e.caption}
                    <span className={`text-[11px] font-normal ${e.versionId === currentVersion ? "text-[var(--v-text-faint)]" : "text-[var(--v-accent)]"}`}>{e.version}</span>
                    {e.live && (
                      <span className="rounded bg-[var(--v-live)] px-1.5 py-px text-[10px] font-bold uppercase text-white">{t("Shown")}</span>
                    )}
                  </span>
                  <span className="block truncate text-[12px] text-[var(--v-text-faint)]">{e.snippet}</span>
                </span>
                <span className="shrink-0 pt-0.5 text-[11px] text-[var(--v-text-faint)]">{whenLabel(e.at)}</span>
              </button>
              <button
                type="button"
                onClick={() => bibleHistory.remove(e)}
                aria-label={t("Remove {ref} from history", { ref: e.caption })}
                className="mr-1 grid h-7 w-7 shrink-0 place-items-center rounded text-[var(--v-text-faint)] opacity-0 hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
