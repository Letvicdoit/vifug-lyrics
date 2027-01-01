import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Search, BookOpen, Play, Eye, Columns2, X } from "lucide-react";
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
import { useSettings, useUpdateSettings } from "../hooks/use-settings";
import { ReferenceGapControl } from "./reference-gap";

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
  onPreview,
  onSendLive,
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
  const settingsQ = useSettings();
  const settingsData = settingsQ.data;
  const updateSettings = useUpdateSettings();
  const country = resolveCountry(settingsData?.country);
  const versions = useMemo(
    () => rankVersions(allVersions.filter((v) => v.lang === "en" || langs[v.id] !== false), lang, country),
    [allVersions, langs, lang, country],
  );
  /*
   * The version stays the one last chosen until it is chosen again. It used
   * to live only in this panel, which is rebuilt every time the Bible tab
   * opens, so going to Lyrics and back - or restarting - put the first version
   * in the list back: someone reading NIV found KJV again. The choice is kept
   * in settings, and opening the tab starts on it.
   */
  const saved = settingsData?.bibleVersionId ?? null;
  const [versionId, setVersionIdState] = useState<string>(() =>
    saved && versions.some((v) => v.id === saved) ? saved : "",
  );
  const settingsRef = useRef(settingsData);
  settingsRef.current = settingsData;
  /** Show a version, and remember it as the one to come back to. */
  const setVersionId = (id: string) => {
    setVersionIdState(id);
    const cur = settingsRef.current;
    if (cur && cur.bibleVersionId !== id) updateSettings.mutate({ ...cur, bibleVersionId: id });
  };
  useEffect(() => {
    // Pick the remembered version, else the first enabled one - and fall back
    // to that if the current one was just toggled off. Waits for settings, or
    // the first version would be picked a moment before the remembered one
    // arrived - but only while they load: settings that fail must not leave
    // the tab with no version at all.
    if (!versions.length || settingsQ.isPending) return;
    if (!versionId || !versions.some((v) => v.id === versionId)) {
      setVersionIdState(saved && versions.some((v) => v.id === saved) ? saved : versions[0].id);
    }
  }, [versions, versionId, saved, settingsQ.isPending]);
  // Changing the app's language changes the Bible to one in that language.
  const shownLang = useRef(lang);
  useEffect(() => {
    if (shownLang.current === lang || !versions.length) return;
    shownLang.current = lang;
    setVersionId(versions[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Lift the visible slide list so the shared stage previews/sends the same set.
  useEffect(() => {
    onSlidesChange(activeSlides);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlides]);

  /*
   * Changing the version keeps the reader where they were. The book and
   * chapter already stay, but the new version's chapter has to load, and for
   * that moment the list is empty: the view collapsed to the top and came back
   * at verse 1, so someone on John 3:16 who switched KJV to NIV had to scroll
   * down to find their verse again. The verse at the top of the view, and how
   * far down it sat, are noted before the switch and put back once the new
   * verses are in.
   */
  const keepPlace = useRef<{ verse: number; offset: number } | null>(null);
  const changeVersion = (id: string) => {
    const box = listRef.current;
    keepPlace.current = null;
    if (box && !hits) {
      const top = box.getBoundingClientRect().top;
      const first = [...box.querySelectorAll<HTMLElement>("[data-verse]")]
        .find((el) => el.getBoundingClientRect().bottom > top);
      if (first && box.scrollTop > 0) {
        keepPlace.current = { verse: Number(first.dataset.verse), offset: first.getBoundingClientRect().top - top };
      }
    }
    setVersionId(id);
  };
  useLayoutEffect(() => {
    const want = keepPlace.current;
    const box = listRef.current;
    if (!want || !box || hits || !verses.length || chapterQ.isFetching) return;
    keepPlace.current = null;
    const el = box.querySelector<HTMLElement>(`[data-verse="${Math.min(want.verse, verses.length)}"]`);
    if (el) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - want.offset;
  }, [verses, hits, chapterQ.isFetching]);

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
    // Escape leaves the box, so the arrow keys and Space work the stage again.
    if (e.key === "Escape") {
      e.currentTarget.blur();
      return;
    }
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
            onChange={(e) => changeVersion(e.target.value)}
            aria-label={t("Bible version")}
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
            aria-label={t("Book")}
            className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            {books.map((b) => (
              <option key={b.code} value={b.code}>{version.bookNames?.[b.code] ?? b.name}</option>
            ))}
          </select>

          <select
            aria-label={t("Chapter")}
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

          {settingsData && (
            <ReferenceGapControl
              compact
              value={settingsData.bibleTheme?.referenceGap}
              referenceSize={settingsData.bibleTheme?.referenceSize}
              onChange={(v) => updateSettings.mutate({ ...settingsData, bibleTheme: { ...(settingsData.bibleTheme ?? {}), referenceGap: v } })}
            />
          )}

          <span className="ml-auto text-[12px] text-[var(--v-text-faint)]">
            {t("More versions in Settings → Bible")}
          </span>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v-text-faint)]" />
          {searching && <Spinner className="absolute right-2.5 top-1/2 -translate-y-1/2" />}
          <input
            /* Opening the Bible tab is almost always to type a reference, so
               the box is ready for it. Not on a touch screen, where focusing
               it would pull up the on-screen keyboard over the verses. */
            autoFocus={typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches}
            aria-label={t("Bible reference or words to search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder={t("Reference (john 3 16) or any sentence from the Bible - Enter to preview, Enter again to go live")}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] py-2 pl-8 pr-8 text-sm outline-none focus:border-[var(--v-accent)]"
          />
        </div>
      </div>

      {/* Verse / result list */}
      <div ref={listRef} className="v-scroll min-h-0 flex-1 overflow-y-auto p-4">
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
                            : !hits && picked.includes(i + 1)
                              ? "border-[var(--v-accent)]/40 bg-[var(--v-surface-2)]"
                              : "border-transparent hover:bg-[var(--v-surface-3)]"
                    }`}
                  >
                    {/* The tick box and the verse number are one big target,
                        outside the verse's own button: a checkbox was a 13px
                        square to hit on a touchscreen, and a control inside
                        another control is announced badly by screen readers. */}
                    {!hits && (
                      <label
                        className="-my-2 -ml-3 flex min-h-[44px] shrink-0 cursor-pointer select-none items-start gap-2 py-2 pl-3 pr-1"
                        // Shift would otherwise also highlight all the verse text between the two clicks.
                        onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}
                        title={t("Tick to show several verses together")}
                        onClick={(e) => {
                          // Shift-click ticks every verse from the last one ticked. Handled on the
                          // label, because a click on the number reaches the box without the Shift key.
                          if (e.shiftKey) { e.preventDefault(); pickTo(i + 1); }
                        }}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select verse ${i + 1}`}
                          checked={picked.includes(i + 1)}
                          onChange={() => togglePick(i + 1)}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--v-accent)]"
                        />
                        <span className="mt-0.5 min-w-[1.25rem] shrink-0 text-right text-[12px] font-semibold text-[var(--v-accent)]">{i + 1}</span>
                      </label>
                    )}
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
                      {hits && (
                        <span className="mt-0.5 shrink-0 text-right text-[12px] font-semibold text-[var(--v-accent)]">{s.caption}</span>
                      )}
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
