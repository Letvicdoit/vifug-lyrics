import { SHAPE_PRESETS } from "../lib/capture-shape";
import { isTabletShell } from "../lib/tablet-shell";
import { MediaImg, MediaVideo, VideoThumb } from "./media-el";
import { SendToScreen } from "./send-to-screen";
import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, Loader2, Trash2, Plus, Pencil, Check, X, Image as ImageIcon, Film, Frame, Repeat, Volume2, VolumeX } from "lucide-react";
import { useSessionMedia, useMedia, useUploadMedia, useDeleteMedia, useUpdateMedia, type MediaItem, type MediaShelf } from "../hooks/use-media";
import { categoryId, newestFirst, shelfOf } from "../lib/media-shelf";
import { indexImages, ocrTextOf, onMediaRead } from "../lib/media-text";
import { UploadError } from "./upload-error";
import { BandLimit, BandPresets, CapturePicker, plainColour, snapshotSource } from "./capture";
import { MyCaptures } from "./my-captures";
import { BackgroundPicture, BandBible, LogoAndTag, SideBySideStyle } from "./side-by-side-style";
import { useThemeLooks } from "../hooks/use-theme-looks";
import { captureList, useCaptureList } from "../lib/capture-list";
import type { CaptureSource } from "../lib/desktop";
import { useLiveState } from "../hooks/use-live";
import { liveBus, themeToLive, withThemeLook, type LiveCapture } from "../lib/live-bus";
import type { StageSlide } from "../lib/stage";
import type { LiveBackground } from "../lib/live-bus";
import { MEDIA_FITS, fitLabel, resolveFit } from "../lib/media-fit";
import { COLOR_FILTER_PRESETS } from "../lib/color-filters";
import { useLuts, useUploadLut, useDeleteLut } from "../hooks/use-luts";
import { useSettings, useUpdateSettings, type AppSettings } from "../hooks/use-settings";
import { CaptureScenes } from "./capture-scenes";
import { useThemes } from "../hooks/use-songs";
import { VButton } from "./bits";
import { OverlaySlider, TextPlacementGrid } from "./overlay-controls";

/** Audio has no screen representation, so this mode only offers what a
 * background can actually be - see LiveBackground's type union. */
/*
 * Flyers (welcome, offering, event posters: anything shown on its own), Videos
 * and Backgrounds (what goes behind the words) are kept apart, so opening the tab
 * does not mean scrolling past every background to find the flyer. Newest
 * first in each.
 */
type MediaTab = { key: MediaShelf | "all"; label: string; accept: string; add: string; empty: string };
const FLYERS: MediaTab = { key: "flyer", label: "Flyers", accept: "image/*,video/*", add: "Add flyer", empty: "No flyers yet" };
const VIDEOS: MediaTab = { key: "video", label: "Videos", accept: "video/*", add: "Add video", empty: "No videos yet" };
const BACKGROUNDS: MediaTab = { key: "background", label: "Backgrounds", accept: "image/*,video/*", add: "Add background", empty: "No backgrounds yet" };
const ALL_MEDIA: MediaTab = { key: "all", label: "All", accept: "image/*,video/*", add: "Add media", empty: "Nothing here yet" };

type Tab = MediaShelf | "all" | "capture";

/**
 * Media tab: images, videos and live capture all preview -> live through the
 * SAME stage as lyrics, Bible and presentations. Click cues it into Preview;
 * double-click or GO LIVE sends it to the screen - nothing reaches the
 * congregation just by adding, selecting, or choosing a capture source.
 *
 * Capture is architecturally its own thing (a MediaStream mirrored via
 * liveBus, not a StageSlide background), so it gets its own tab rather than
 * being folded into the image/video grid.
 */
export function MediaPanel({
  onSlidesChange,
  onPreview,
  onSendLive,
  previewId,
  liveId,
  pendingCapture,
  onCueCapture,
  cue,
  screens = [],
  onSendToScreen,
  onClearScreen,
}: {
  onSlidesChange: (slides: StageSlide[]) => void;
  onPreview: (index: number) => void;
  onSendLive: (index: number) => void;
  previewId: string | null;
  liveId: string | null;
  /** Capture cued into preview but not yet live (lives in the parent - GO LIVE commits it). */
  pendingCapture: LiveCapture;
  /** null clears a cued-but-not-live capture, so preview can be emptied again. */
  onCueCapture: (capture: LiveCapture) => void;
  /** Externally chosen media item (e.g. the phone remote's upload) - switches tab and previews it. */
  cue?: { mediaId: string; nonce: number; live?: boolean } | null;
  /** Output screens beyond the main one, for "Send to a screen". */
  screens?: { id: string; name: string }[];
  /** Put item `index` on one named screen, leaving every other screen alone. */
  onSendToScreen?: (index: number, screenId: string) => void;
  /** Clear one named screen, leaving every other screen alone. */
  onClearScreen?: (screenId: string) => void;
}) {
  const media = useMedia();
  const upload = useUploadMedia();
  const del = useDeleteMedia();
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<Tab>("flyer");
  // Categories the operator made sit between Backgrounds and All.
  const settings = useSettings().data;
  const updateSettings = useUpdateSettings();
  const update = useUpdateMedia();
  const categories = settings?.mediaCategories ?? [];
  const catIds = categories.map((c) => c.id);
  const mediaTabs: MediaTab[] = [
    FLYERS,
    VIDEOS,
    BACKGROUNDS,
    ...categories.map((c) => ({
      key: `c:${c.id}` as MediaShelf, label: c.name, accept: "image/*,video/*", add: "Add media",
      empty: "Nothing in this category yet",
    })),
    ALL_MEDIA,
  ];
  const saveCategories = (next: { id: string; name: string }[]) => {
    if (settings) updateSettings.mutate({ ...settings, mediaCategories: next });
  };
  /** The name box: a new category, or renaming the open one. */
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);
  const [confirmDeleteCat, setConfirmDeleteCat] = useState(false);
  const openCat = tab.startsWith("c:") ? categories.find((c) => `c:${c.id}` === tab) ?? null : null;
  const finishNaming = () => {
    const name = naming?.name.trim();
    if (naming && name) {
      if (naming.id) saveCategories(categories.map((c) => (c.id === naming.id ? { ...c, name } : c)));
      else {
        const id = categoryId(name);
        saveCategories([...categories, { id, name }]);
        setTab(`c:${id}` as MediaShelf);
      }
    }
    setNaming(null);
  };
  /** Its files go back to Flyers, Videos or Backgrounds; nothing is deleted from the library. */
  const deleteCategory = (id: string) => {
    for (const m of media.data ?? []) if (m.role === `c:${id}`) update.mutate({ id: m.id, role: null });
    saveCategories(categories.filter((c) => c.id !== id));
    setConfirmDeleteCat(false);
    setTab("flyer");
  };
  // Words are read off pictures in the background; each one read may move it to Flyers.
  const [readSeq, setReadSeq] = useState(0);
  useEffect(() => onMediaRead(() => setReadSeq((n) => n + 1)), []);
  const imageIds = (media.data ?? []).filter((m) => m.type === "image").map((m) => m.id).join(",");
  useEffect(() => {
    if (!imageIds) return;
    const t = setTimeout(() => {
      void indexImages((media.data ?? []).filter((m) => m.type === "image").map((m) => ({ id: m.id, url: m.url })));
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageIds]);
  /** Which item the properties panel is describing. Separate from what is
   *  cued in Preview: an operator adjusts the next clip while the current one
   *  is still on the screen. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [capturePickerOpen, setCapturePickerOpen] = useState(false);
  const live = useLiveState();
  const luts = useLuts();
  const uploadLut = useUploadLut();
  const deleteLut = useDeleteLut();
  const lutFileRef = useRef<HTMLInputElement>(null);

  // A cue names a media id, not an index - switch to its tab first, then
  // preview it once the item list has actually updated to reflect that tab
  // (a single effect keyed on the id would fire against the WRONG tab's list).
  const appliedCueNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!cue?.mediaId) return;
    const item = (media.data ?? []).find((m) => m.id === cue.mediaId);
    if (item) setTab(shelfOf(item, ocrTextOf(item.id), catIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue?.nonce]);

  // Whichever capture is on screen right now (live) or cued and awaiting GO
  // LIVE (pending) - overlay/nameplate controls edit this one. Live edits go
  // straight to the bus so the change shows immediately, mirroring how the
  // Stream panel's video-volume slider updates the projector without a resend.
  const rawCapture = live.capture ?? pendingCapture;
  // As it is drawn: the theme on screen designs the lower third and side by
  // side unless this capture has a look of its own.
  const themeLooks = useThemeLooks();
  const currentCapture = rawCapture ? withThemeLook(rawCapture, { ...live.theme, captureLooks: themeLooks }) : rawCapture;
  const speakerThemes = (useThemes().data ?? []).filter((t) => t.purpose === "speaker");
  const updateCapture = (patch: Partial<NonNullable<LiveCapture>>) => {
    if (!rawCapture || !currentCapture) return;
    // Changing the look by hand gives this capture its own, starting from
    // what it showed; anything else leaves the theme in charge of the look.
    const touchesLook = Object.keys(patch).some((k) => k.startsWith("overlay") || k.startsWith("pip") || k.startsWith("brand"));
    const updated = touchesLook ? { ...currentCapture, ...patch, ownLook: true } : { ...rawCapture, ...patch };
    if (live.capture) liveBus().setCapture(updated);
    else onCueCapture(updated);
    // Each saved capture keeps the set-up last used with it.
    captureList.remember(updated);
  };
  const captures = useCaptureList();
  const addCapture = (c: NonNullable<LiveCapture>, s: CaptureSource) => {
    const id = captureList.add(c);
    // A still for its tile, taken once the picker has let go of the device.
    setTimeout(() => {
      void snapshotSource(s).then((t) => t && captureList.setThumb(id, t));
    }, 400);
  };

  const items = useMemo<MediaItem[]>(
    () =>
      tab === "capture"
        ? []
        : newestFirst(
            (media.data ?? []).filter((m) =>
              // Audio has no picture to put on a screen, so it never belongs in
              // this grid whichever filter is on.
              (m.type === "image" || m.type === "video") && (tab === "all" || shelfOf(m, ocrTextOf(m.id), catIds) === tab),
            ),
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [media.data, tab, readSeq, catIds.join(",")],
  );

  useEffect(() => {
    if (!cue?.mediaId || appliedCueNonceRef.current === cue.nonce) return;
    const idx = items.findIndex((m) => m.id === cue.mediaId);
    if (idx < 0) return; // items hasn't caught up to the tab switch yet
    // "Display ..." by voice goes straight to the screen; "look for ..." only to Preview.
    if (cue.live) onSendLive(idx);
    else onPreview(idx);
    appliedCueNonceRef.current = cue.nonce;
  }, [items, cue?.mediaId, cue?.nonce, cue?.live, onPreview, onSendLive]);

  const slides = useMemo<StageSlide[]>(
    () =>
      items.map((m, i) => {
        const background: LiveBackground = {
          type: m.type === "video" ? "video" : "image",
          url: m.url,
          // The image IS the slide here, so it must not be cropped by default.
          fit: resolveFit(m.fit, "slide"),
          loop: !!m.loop,
          muted: m.muted !== 0,
          colorFilter: m.colorFilter,
        };
        return {
          kind: "media",
          sourceLines: [],
          translationLines: [],
          caption: "",
          title: "",
          slideId: m.id,
          slideIndex: i,
          slideCount: items.length,
          background,
        };
      }),
    [items],
  );

  useEffect(() => {
    onSlidesChange(slides);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides]);

  const activeMedia = mediaTabs.find((t) => t.key === tab);
  // The selected row, re-read from the query rather than held in state, so a
  // change made in the properties panel is reflected the moment it lands.
  const selected = useMemo(
    () => items.find((m) => m.id === selectedId) ?? null,
    [items, selectedId],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--v-border)] px-3 py-2">
        {mediaTabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
              tab === t.key
                ? "bg-[var(--v-surface-3)] text-[var(--v-accent)]"
                : "text-[var(--v-text-faint)] hover:text-[var(--v-text)]"
            }`}
          >
            {t.label}
          </button>
        ))}
        {naming && !naming.id ? (
          <CategoryName value={naming.name} onChange={(name) => setNaming({ ...naming, name })} onDone={finishNaming} onCancel={() => setNaming(null)} />
        ) : (
          <button
            onClick={() => setNaming({ id: null, name: "" })}
            title="New category"
            aria-label="New category"
            className="rounded-md p-1.5 text-[var(--v-text-faint)] transition-colors hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          onClick={() => setTab("capture")}
          className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
            tab === "capture"
              ? "bg-[var(--v-surface-3)] text-[var(--v-accent)]"
              : "text-[var(--v-text-faint)] hover:text-[var(--v-text)]"
          }`}
        >
          Capture
        </button>
        {openCat && (
          <span className="ml-auto flex items-center gap-1">
            {naming?.id === openCat.id ? (
              <CategoryName value={naming.name} onChange={(name) => setNaming({ ...naming, name })} onDone={finishNaming} onCancel={() => setNaming(null)} />
            ) : confirmDeleteCat ? (
              <>
                <span className="text-xs text-[var(--v-text-faint)]">Delete this category? Its files go back to Flyers, Videos or Backgrounds.</span>
                <button onClick={() => deleteCategory(openCat.id)} className="rounded-md bg-[var(--v-danger,#dc2626)] px-2 py-1 text-xs text-white">Delete</button>
                <button onClick={() => setConfirmDeleteCat(false)} className="rounded-md px-2 py-1 text-xs text-[var(--v-text-faint)] hover:text-[var(--v-text)]">Cancel</button>
              </>
            ) : (
              <>
                <button onClick={() => setNaming({ id: openCat.id, name: openCat.name })} title="Rename category" aria-label="Rename category" className="rounded-md p-1.5 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => setConfirmDeleteCat(true)} title="Delete category" aria-label="Delete category" className="rounded-md p-1.5 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-red-400">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </span>
        )}
        {activeMedia && (
          <>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={upload.isPending}
              className={`${openCat ? "" : "ml-auto "}flex items-center gap-1.5 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 py-1.5 text-xs hover:bg-[var(--v-surface)] disabled:opacity-50`}
            >
              {upload.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              {activeMedia.add}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept={activeMedia.accept}
              multiple
              className="hidden"
              onChange={(e) => {
                upload.reset();
                const shelf = activeMedia.key === "all" ? undefined : activeMedia.key;
                for (const f of Array.from(e.target.files ?? [])) upload.mutate({ file: f, shelf });
                e.target.value = "";
              }}
            />
          </>
        )}
      </div>

      <UploadError error={upload.error} />

      {tab === "capture" ? (
        /* Captures on the left, the chosen one's settings on the right - the
           same shape as the images and videos tabs. */
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="v-scroll min-h-[40vh] flex-1 overflow-y-auto p-5 lg:min-h-0">
            <MyCaptures
              live={live.capture}
              pending={pendingCapture}
              onCue={(c) => onCueCapture(c)}
              onAdd={() => setCapturePickerOpen(true)}
            />
          </div>

          <aside className="v-scroll flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-[var(--v-border)] bg-[var(--v-surface-2)] p-4 lg:w-80 lg:border-l lg:border-t-0 xl:w-96">
          {currentCapture ? (
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                Settings for {live.capture ? "the live capture" : "Preview"}
              </p>
              <p className="truncate font-display text-base font-semibold" title={currentCapture.name}>{currentCapture.name}</p>
              <p className="text-[12px] text-[var(--v-text-faint)]">
                {live.capture
                  ? "Changes show on the screen straight away."
                  : "Check the Preview panel, then press GO LIVE."}
              </p>
            </div>
          ) : (
            <p className="text-[13px] text-[var(--v-text-faint)]">
              Click a capture to cue it to Preview. Its sound, layout, name bar and green screen settings show here.
            </p>
          )}

          <CaptureScenes
            current={currentCapture}
            onRecall={(c) => {
              if (live.capture) liveBus().setCapture(c);
              else onCueCapture(c);
            }}
          />

          {currentCapture && (
            <div className="w-full space-y-3 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
              {/* Sound. A camera or capture card can use the room mic, since
                  the thing being filmed is usually speaking into a PA the
                  camera's own mic hears badly. A screen or window has no mic
                  of its own to offer - its "own audio" is the machine's
                  system sound - so the mic option is not shown for one. */}
              <div className="space-y-2 border-b border-[var(--v-border)] pb-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                  Sound
                </p>
                <div className="flex gap-1.5">
                  {([
                    { id: "none", label: "Silent" },
                    { id: "capture", label: currentCapture.kind === "camera" ? "From device" : "System sound" },
                    ...(currentCapture.kind === "camera" ? [{ id: "mic" as const, label: "Microphone" }] : []),
                  ] as { id: "none" | "capture" | "mic"; label: string }[]).map((o) => (
                    <button
                      key={o.id}
                      onClick={() => updateCapture({ audioSource: o.id })}
                      className={`flex-1 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${
                        (currentCapture.audioSource ?? "none") === o.id
                          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                          : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--v-text-faint)]">
                  {currentCapture.kind === "camera"
                    ? "Heard on the projector output. Not every capture card carries audio - if picking “From device” stays silent, yours doesn’t, so use the microphone instead."
                    : "System sound is the whole machine’s output, not just this window - Windows offers no way to capture one window’s audio on its own."}
                </p>
              </div>

              {currentCapture.layout === "overlay" && (
                <div className="space-y-2 border-b border-[var(--v-border)] pb-3">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                    Lyrics / Bible over video
                  </p>
                  <LookSource
                    own={!!rawCapture?.ownLook}
                    designed={!!themeLooks?.overlay}
                    onTheme={() => updateCapture({ ownLook: false })}
                  />
                  <div className="flex gap-1.5">
                    {(["fullscreen", "lower_third"] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => updateCapture({ overlayMode: m })}
                        className={`flex-1 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${
                          (currentCapture.overlayMode ?? "fullscreen") === m
                            ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                            : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
                        }`}
                      >
                        {m === "fullscreen" ? "Full screen" : "Lower third"}
                      </button>
                    ))}
                  </div>

                  {currentCapture.overlayMode === "lower_third" && (
                    <>
                      <BandPresets look={currentCapture} onChange={updateCapture} />
                      <OverlaySlider
                        label="Band height"
                        min={10}
                        max={80}
                        value={currentCapture.overlayHeightPct ?? 32}
                        onChange={(v) => updateCapture({ overlayHeightPct: v })}
                      />
                      <OverlaySlider
                        label="Band width"
                        min={20}
                        max={100}
                        value={currentCapture.overlayWidthPct ?? 100}
                        onChange={(v) => updateCapture({ overlayWidthPct: v })}
                      />
                      <BandLimit value={currentCapture.overlayMaxHeightPct} onChange={(v) => updateCapture({ overlayMaxHeightPct: v })} />
                      <TextPlacementGrid
                        vertical={currentCapture.overlayTextVerticalPos ?? "bottom"}
                        horizontal={currentCapture.overlayTextAlign ?? "center"}
                        onChange={(v, h) => updateCapture({ overlayTextVerticalPos: v, overlayTextAlign: h })}
                      />

                      <div className="flex gap-1.5">
                        {(["own", "theme", "none"] as const).map((kind) => {
                          const on = currentCapture.overlayBgEnabled ?? true;
                          const now = !on ? "none" : currentCapture.overlayBgTheme ? "theme" : "own";
                          return (
                            <button
                              key={kind}
                              onClick={() => updateCapture({ overlayBgEnabled: kind !== "none", overlayBgTheme: kind === "theme" })}
                              className={`flex-1 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${
                                now === kind
                                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                                  : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
                              }`}
                            >
                              {kind === "own" ? "With background" : kind === "theme" ? "Current background" : "No background"}
                            </button>
                          );
                        })}
                      </div>

                      {(currentCapture.overlayBgEnabled ?? true) && currentCapture.overlayBgTheme ? (
                        <p className="text-[11px] text-[var(--v-text-faint)]">
                          The band wears the background of the theme on screen - its colour, picture or moving background - and changes with it.
                        </p>
                      ) : (currentCapture.overlayBgEnabled ?? true) ? (
                        <>
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1.5 text-[12px] text-[var(--v-text-faint)]">
                              Background color
                              <input
                                type="color"
                                value={plainColour(currentCapture.overlayBgColor)}
                                onChange={(e) => updateCapture({ overlayBgColor: e.target.value, overlayBgImage: null, overlayBandStyle: null })}
                                className="h-6 w-8 cursor-pointer rounded border border-[var(--v-border)] bg-transparent p-0"
                              />
                            </label>
                          </div>
                          <BackgroundPicture moving value={currentCapture.overlayBgImage ?? null} onChange={(url, kind) => updateCapture({ overlayBgImage: url, overlayBgVideo: kind === "video" })} />
                        </>
                      ) : (
                        <p className="text-[11px] text-[var(--v-text-faint)]">
                          Words float directly over the video with a black shadow for contrast - no bar behind them.
                        </p>
                      )}
                    </>
                  )}
                  {currentCapture.overlayMode === "lower_third" && <BandBible look={currentCapture} onChange={updateCapture} />}
                  {currentCapture.overlayMode === "lower_third" && <LogoAndTag look={currentCapture} onChange={updateCapture} />}
                </div>
              )}

              <div className="space-y-2 border-b border-[var(--v-border)] pb-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">Layout</p>
                <div className="flex gap-1.5">
                  {(["full", "overlay", "pip"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => updateCapture({ layout: l })}
                      className={`flex-1 rounded-md border px-2 py-1.5 text-[12px] ${
                        (currentCapture.layout ?? "full") === l
                          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                          : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
                      }`}
                    >
                      {l === "full" ? "Video only" : l === "overlay" ? "Over video" : "Side by side"}
                    </button>
                  ))}
                </div>
                {currentCapture.layout === "pip" && (
                  <div className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2.5">
                    <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">How side by side looks</p>
                    <div className="mb-2">
                      <LookSource
                    own={!!rawCapture?.ownLook}
                    designed={!!themeLooks?.[currentCapture.layout === "pip" ? "pip" : "overlay"]}
                    onTheme={() => updateCapture({ ownLook: false })}
                  />
                    </div>
                    <SideBySideStyle look={currentCapture} onChange={updateCapture} />
                  </div>
                )}
              </div>

              <div className="space-y-2 border-b border-[var(--v-border)] pb-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                  Video shape &amp; size
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {SHAPE_PRESETS.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => updateCapture({ shape: { ...currentCapture.shape, aspect: sp.id } })}
                      className={`rounded-md border px-1 py-1.5 text-[11px] ${
                        (currentCapture.shape?.aspect ?? "source") === sp.id
                          ? "border-[var(--v-accent)] bg-[var(--v-accent)]/15"
                          : "border-[var(--v-border)] bg-[var(--v-surface-3)]"
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
                {currentCapture.shape?.aspect === "custom" && (
                  <label className="flex items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
                    Width : height
                    <input
                      type="number"
                      step="0.05"
                      min="0.25"
                      max="5"
                      value={currentCapture.shape?.ratio ?? 1.78}
                      onChange={(e) => updateCapture({ shape: { ...currentCapture.shape, aspect: "custom", ratio: Number(e.target.value) } })}
                      className="w-20 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-xs"
                    />
                  </label>
                )}
                <div className="flex gap-1.5">
                  {(["cover", "contain"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => updateCapture({ shape: { ...currentCapture.shape, fit: f } })}
                      className={`flex-1 rounded-md border px-2 py-1 text-[12px] ${
                        (currentCapture.shape?.fit ?? "cover") === f
                          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                          : "border-[var(--v-border)]"
                      }`}
                    >
                      {f === "cover" ? "Fill (crop edges)" : "Fit (show all)"}
                    </button>
                  ))}
                </div>
                {([
                  ["zoom", "Zoom", 100, 300, 100, 1],
                  ["panX", "Slide left / right", -50, 50, 0, 1],
                  ["panY", "Slide up / down", -50, 50, 0, 1],
                  ["radius", "Round corners", 0, 50, 0, 1],
                ] as const).map(([key, label, min, max, def]) => (
                  <label key={key} className="flex items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
                    <span className="w-28 shrink-0">{label}</span>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={key === "zoom" ? Math.round((currentCapture.shape?.zoom ?? 1) * 100) : (currentCapture.shape?.[key] ?? def)}
                      onChange={(e) =>
                        updateCapture({
                          shape: { ...currentCapture.shape, [key]: key === "zoom" ? Number(e.target.value) / 100 : Number(e.target.value) },
                        })
                      }
                      className="flex-1"
                    />
                  </label>
                ))}
                {currentCapture.shape && (
                  <button
                    type="button"
                    onClick={() => updateCapture({ shape: null })}
                    className="text-[11px] text-[var(--v-text-faint)] underline"
                  >
                    Reset shape
                  </button>
                )}
                <p className="text-[11px] text-[var(--v-text-faint)]">
                  Cuts the video to a shape: a square or portrait window for a camera beside the words, a circle for a
                  round speaker bubble. The Preview panel shows the result before you go live.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                  Preacher nameplate
                </p>
                <input
                  type="text"
                  placeholder="Name"
                  value={currentCapture.nameplate?.name ?? ""}
                  onChange={(e) => {
                    const name = e.target.value;
                    updateCapture({ nameplate: name ? { ...currentCapture.nameplate, name } : null });
                  }}
                  className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]"
                />
                {currentCapture.nameplate?.name && (
                  <>
                    <input
                      type="text"
                      placeholder={currentCapture.nameplate?.style === "brush" ? "Text after the stripe (default: Speaker)" : "Title (optional, e.g. Senior Pastor)"}
                      value={currentCapture.nameplate?.title ?? ""}
                      onChange={(e) => updateCapture({ nameplate: { ...currentCapture.nameplate!, title: e.target.value } })}
                      className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      {(["classic", "broadcast", "social", "pill", "minimal", "brush"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => updateCapture({ nameplate: { ...currentCapture.nameplate!, style: st } })}
                          className={`rounded-md border px-1 py-1.5 text-[10px] capitalize ${
                            (currentCapture.nameplate?.style ?? "classic") === st
                              ? "border-[var(--v-accent)] bg-[var(--v-accent)]/15"
                              : "border-[var(--v-border)] bg-[var(--v-surface-3)]"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-[var(--v-text-faint)]">
                      My design
                      <select
                        value={currentCapture.nameplate?.themeId ?? ""}
                        onChange={(e) => {
                          const row = speakerThemes.find((t) => t.id === e.target.value);
                          updateCapture({
                            nameplate: {
                              ...currentCapture.nameplate!,
                              themeId: row ? row.id : null,
                              theme: row ? themeToLive(row as unknown as Record<string, unknown>) : null,
                            },
                          });
                        }}
                        className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-xs outline-none focus:border-[var(--v-accent)]"
                      >
                        <option value="">Use a built-in style above</option>
                        {speakerThemes.map((t) => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    </label>
                    {speakerThemes.length === 0 && (
                      <p className="text-[11px] text-[var(--v-text-faint)]">
                        Design your own in Vifug Studio: make a theme and set "For" to Speaker name.
                      </p>
                    )}
                    {(currentCapture.nameplate?.style === "social" || currentCapture.nameplate?.style === "brush") && (
                      <input
                        type="text"
                        placeholder={currentCapture.nameplate?.style === "brush" ? "Text on the yellow stripe, e.g. THE NEW (repeats 4 times)" : "@handle (shown on the second bar)"}
                        value={currentCapture.nameplate?.handle ?? ""}
                        onChange={(e) => updateCapture({ nameplate: { ...currentCapture.nameplate!, handle: e.target.value } })}
                        className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]"
                      />
                    )}
                    {currentCapture.nameplate?.style === "pill" && (
                      <input
                        type="text"
                        placeholder="Logo / photo URL (optional)"
                        value={currentCapture.nameplate?.logo ?? ""}
                        onChange={(e) => updateCapture({ nameplate: { ...currentCapture.nameplate!, logo: e.target.value || undefined } })}
                        className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]"
                      />
                    )}
                    {(currentCapture.nameplate?.style ?? "classic") !== "classic" && (currentCapture.nameplate?.style ?? "") !== "minimal" && (
                      <label className="flex items-center justify-between text-[12px] text-[var(--v-text-faint)]">
                        Accent colour
                        <input
                          type="color"
                          value={currentCapture.nameplate?.accent ?? (currentCapture.nameplate?.style === "brush" ? "#b82a66" : "#1d4ed8")}
                          onChange={(e) => updateCapture({ nameplate: { ...currentCapture.nameplate!, accent: e.target.value } })}
                          className="h-6 w-10 cursor-pointer rounded border border-[var(--v-border)] bg-transparent"
                        />
                      </label>
                    )}
                  </>
                )}
                <p className="text-[11px] text-[var(--v-text-faint)]">
                  Shows over the video on every layout. Clear the name to hide it.
                </p>
              </div>

              <div className="space-y-2 border-t border-[var(--v-border)] pt-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                  Video filter
                </p>
                <label className="flex items-center justify-between gap-2 text-[12px] text-[var(--v-text-faint)]">
                  Look
                  <select
                    value={currentCapture.lutId ? `lut:${currentCapture.lutId}` : `preset:${currentCapture.colorFilter ?? "none"}`}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v.startsWith("lut:")) updateCapture({ lutId: v.slice(4), colorFilter: null });
                      else {
                        const id = v.slice(7);
                        updateCapture({ colorFilter: id === "none" ? null : id, lutId: null });
                      }
                    }}
                    className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
                  >
                    <optgroup label="Presets">
                      {COLOR_FILTER_PRESETS.map((p) => (
                        <option key={p.id} value={`preset:${p.id}`}>{p.label}</option>
                      ))}
                    </optgroup>
                    {luts.data && luts.data.length > 0 && (
                      <optgroup label="My LUTs">
                        {luts.data.map((l) => (
                          <option key={l.id} value={`lut:${l.id}`}>{l.name}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => lutFileRef.current?.click()}
                    disabled={uploadLut.isPending}
                    className="flex items-center gap-1.5 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-[12px] hover:bg-[var(--v-surface)] disabled:opacity-50"
                  >
                    {uploadLut.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                    Upload LUT (.cube)
                  </button>
                  {currentCapture.lutId && (
                    <button
                      onClick={() => {
                        const id = currentCapture.lutId!;
                        updateCapture({ lutId: null });
                        deleteLut.mutate(id);
                      }}
                      className="text-[12px] text-[var(--v-text-faint)] underline hover:text-[var(--v-text)]"
                    >
                      Remove this LUT
                    </button>
                  )}
                </div>
                <input
                  ref={lutFileRef}
                  type="file"
                  accept=".cube"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      uploadLut.mutate(f, {
                        onSuccess: (lut) => updateCapture({ lutId: lut.id, colorFilter: null }),
                      });
                    }
                    e.target.value = "";
                  }}
                />
                {uploadLut.isError && (
                  <p className="text-[11px] text-red-400">{(uploadLut.error as Error).message}</p>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[var(--v-text-faint)]">Chroma key (green screen)</span>
                  <button
                    onClick={() =>
                      updateCapture({
                        chromaKey: {
                          enabled: !(currentCapture.chromaKey?.enabled ?? false),
                          color: currentCapture.chromaKey?.color ?? "#00b140",
                          similarity: currentCapture.chromaKey?.similarity ?? 0.35,
                          smoothness: currentCapture.chromaKey?.smoothness ?? 0.15,
                        },
                      })
                    }
                    className={`rounded-md border px-2 py-1 text-[12px] transition-colors ${
                      currentCapture.chromaKey?.enabled
                        ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                        : "border-[var(--v-border)] text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)]"
                    }`}
                  >
                    {currentCapture.chromaKey?.enabled ? "On" : "Off"}
                  </button>
                </div>

                {currentCapture.chromaKey?.enabled && (
                  <>
                    <label className="flex items-center gap-1.5 text-[12px] text-[var(--v-text-faint)]">
                      Key color
                      <input
                        type="color"
                        value={currentCapture.chromaKey.color}
                        onChange={(e) => updateCapture({ chromaKey: { ...currentCapture.chromaKey!, color: e.target.value } })}
                        className="h-6 w-8 cursor-pointer rounded border border-[var(--v-border)] bg-transparent p-0"
                      />
                      <span className="text-[11px]">Match the actual backdrop, not just "green".</span>
                    </label>
                    <OverlaySlider
                      label="Tolerance"
                      min={5}
                      max={80}
                      value={Math.round(currentCapture.chromaKey.similarity * 100)}
                      onChange={(v) => updateCapture({ chromaKey: { ...currentCapture.chromaKey!, similarity: v / 100 } })}
                    />
                    <OverlaySlider
                      label="Edge softness"
                      min={0}
                      max={60}
                      value={Math.round(currentCapture.chromaKey.smoothness * 100)}
                      onChange={(v) => updateCapture({ chromaKey: { ...currentCapture.chromaKey!, smoothness: v / 100 } })}
                    />
                    <p className="text-[11px] text-[var(--v-text-faint)]">
                      Too little tolerance leaves a green fringe; too much eats into the subject. Raise edge
                      softness if the cutout looks jagged.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          </aside>

          {capturePickerOpen && (
            <CapturePicker
              onClose={() => setCapturePickerOpen(false)}
              addedIds={captures.map((c) => c.capture.sourceId)}
              onAdd={(s, layout, look) => addCapture({ sourceId: s.id, name: s.name, kind: s.kind, layout, ...look }, s)}
              onPick={(s, layout, look) => {
                // Cue it, don't broadcast it: GO LIVE commits the capture.
                const c = { sourceId: s.id, name: s.name, kind: s.kind, layout, ...look };
                addCapture(c, s);
                onCueCapture(c);
                setCapturePickerOpen(false);
              }}
            />
          )}
        </div>
      ) : (
        /* Browser on the left, properties on the right - the shape a media
           panel has in OBS, and the reason nothing here needs a hover to be
           found. Stacks on a narrow screen, where side by side would leave
           both halves too thin to use. */
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Stacked, the properties panel takes its own height and the grid
              takes the rest - which on a phone left the rest at about one
              cropped thumbnail. A floor keeps a row of media visible while
              its properties are open. */}
          <div className="v-scroll min-h-[40vh] flex-1 overflow-y-auto p-5 lg:min-h-0">
            {media.isLoading && <p className="text-xs text-[var(--v-text-faint)]">Loading…</p>}

            {!media.isLoading && !items.length && activeMedia && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <div className="grid h-16 w-16 place-items-center rounded-2xl bg-[var(--v-surface-2)]">
                  {tab !== "background" && tab !== "video" ? (
                    <ImageIcon className="h-8 w-8 text-[var(--v-text-faint)]" />
                  ) : (
                    <Film className="h-8 w-8 text-[var(--v-text-faint)]" />
                  )}
                </div>
                <div>
                  <p className="font-display text-lg font-semibold">
                    {activeMedia.empty}
                  </p>
                  <p className="text-sm text-[var(--v-text-faint)]">
                    {activeMedia.key === "flyer"
                      ? "Welcome, offering, event posters: pictures with words on them land here by themselves. Click one to preview it, double-click to put it on the screen."
                      : activeMedia.key === "video"
                        ? "Videos land here by themselves. Click one to preview it, double-click to put it on the screen."
                      : activeMedia.key === "background"
                        ? "Plain pictures to go behind lyrics and scripture land here, and any clip you keep under Background."
                        : "Add media, then click one to preview it before sending it live."}
                  </p>
                </div>
              </div>
            )}

            {items.length > 0 && <SessionMediaNote />}

            {items.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
                {items.map((m, i) => {
                  const slide = slides[i]!;
                  const isLive = liveId === slide.slideId;
                  const isPreview = previewId === slide.slideId && !isLive;
                  const isSelected = selectedId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(m.id);
                        onPreview(i);
                      }}
                      onDoubleClick={() => onSendLive(i)}
                      aria-pressed={isSelected}
                      title="Click to preview and edit, double-click to send live"
                      className={`group relative aspect-video cursor-pointer overflow-hidden rounded-xl border-2 bg-black text-left transition-[transform,border-color,box-shadow] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
                        isLive
                          ? "v-live-pulse border-[var(--v-live)] ring-2 ring-[var(--v-live)]/40"
                          : isPreview
                            ? "border-[var(--v-accent)] ring-2 ring-[var(--v-accent)]/30 shadow-[0_0_16px_var(--v-accent-glow)]"
                            : isSelected
                              ? "border-[var(--v-text-faint)]"
                              : "border-[var(--v-border)] hover:-translate-y-0.5 hover:border-[var(--v-accent)] hover:shadow-[0_4px_16px_rgba(0,0,0,0.5)]"
                      }`}
                    >
                      {m.type === "video" ? (
                        <VideoThumb src={m.url} className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <MediaImg src={m.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                      )}
                      {isLive && (
                        <span className="absolute left-1.5 top-1.5 rounded bg-[var(--v-live)] px-1.5 py-0.5 text-[11px] font-bold uppercase text-white">
                          Live
                        </span>
                      )}
                      {isPreview && (
                        <span className="absolute left-1.5 top-1.5 rounded bg-[var(--v-accent)] px-1.5 py-0.5 text-[11px] font-bold uppercase text-black">
                          Preview
                        </span>
                      )}
                      {m.sessionOnly && !isLive && !isPreview && (
                        <span
                          title="Kept in this browser only - never uploaded, and not visible to an OBS source or another device."
                          className="absolute left-1.5 top-1.5 rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-bold uppercase text-black"
                        >
                          This browser
                        </span>
                      )}
                      {/* What it is and how it sits, stated rather than
                          hovered for - the controls that change them are in
                          the properties panel beside the grid. */}
                      <span className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-4 text-[11px] text-white/90">
                        {m.type === "video" ? <Film className="h-3 w-3 shrink-0" /> : <ImageIcon className="h-3 w-3 shrink-0" />}
                        <span className="truncate">{m.name ?? (m.type === "video" ? "Video" : "Image")}</span>
                        <span className="ml-auto flex shrink-0 items-center gap-1 text-white/70">
                          {m.type === "video" && m.muted === 0 && <Volume2 className="h-3 w-3 text-[var(--v-accent)]" />}
                          <Frame className="h-3 w-3" /> {fitLabel(resolveFit(m.fit, "slide"))}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selected ? (
            <MediaInspector
              item={selected}
              isLive={liveId === selected.id}
              isPreview={previewId === selected.id}
              onPreview={() => { const i = items.findIndex((m) => m.id === selected.id); if (i >= 0) onPreview(i); }}
              onSendLive={() => { const i = items.findIndex((m) => m.id === selected.id); if (i >= 0) onSendLive(i); }}
              screens={screens}
              onSendToScreen={(screenId) => { const i = items.findIndex((m) => m.id === selected.id); if (i >= 0) onSendToScreen?.(i, screenId); }}
              onClearScreen={onClearScreen}
              onDelete={() => { del.mutate(selected.id); setSelectedId(null); }}
            />
          ) : (
            items.length > 0 && (
              <aside className="hidden w-72 shrink-0 items-center justify-center border-l border-[var(--v-border)] bg-[var(--v-surface-2)] p-6 text-center lg:flex xl:w-80">
                <p className="text-[12px] text-[var(--v-text-faint)]">
                  Pick something on the left to preview it and set how it plays - how it sits on the
                  screen, its sound, and whether it is the background behind lyrics, scripture or a deck.
                </p>
              </aside>
            )
          )}
        </div>
      )}
    </div>
  );
}

/** Which display a background applies to - the three the app can dress. */
const BACKGROUND_TARGETS = [
  { key: "lyrics", label: "Lyrics", setting: "activeBackgroundId" },
  { key: "bible", label: "Bible", setting: "bibleBackgroundId" },
  { key: "presentation", label: "Presentations", setting: "presentationBackgroundId" },
] as const;

/**
 * Properties for the selected item - the OBS pattern: a list of sources, and
 * one panel that says everything about whichever is selected.
 *
 * Before this, fit, sound, loop, the colour look and delete were chips that
 * only appeared while a mouse hovered a thumbnail. On a touch screen they
 * could not be reached at all, and on a desktop they could not be found
 * without knowing they were there. None of them are hidden now, and setting a
 * picture or a video as the background for lyrics, scripture or a deck - which
 * meant a trip into Settings, per display - is three buttons here.
 */
function MediaInspector({
  item,
  onPreview,
  onSendLive,
  isLive,
  isPreview,
  onDelete,
  screens,
  onSendToScreen,
  onClearScreen,
}: {
  item: MediaItem;
  onPreview: () => void;
  onSendLive: () => void;
  isLive: boolean;
  isPreview: boolean;
  onDelete: () => void;
  screens: { id: string; name: string }[];
  onSendToScreen: (screenId: string) => void;
  onClearScreen?: (screenId: string) => void;
}) {
  const update = useUpdateMedia();

  const settings = useSettings().data;
  const updateSettings = useUpdateSettings();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const patchSettings = (patch: Partial<AppSettings>) => {
    if (!settings) return;
    updateSettings.mutate({ ...settings, ...patch });
  };

  const isVideo = item.type === "video";
  const fit = resolveFit(item.fit, "slide");
  const look = item.colorFilter ?? "none";

  return (
    <aside className="v-scroll flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-t border-[var(--v-border)] bg-[var(--v-surface-2)] p-4 lg:w-72 lg:border-l lg:border-t-0 xl:w-80">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-[var(--v-border)] bg-black">
        {isVideo ? (
          <MediaVideo src={item.url} muted autoPlay loop className="h-full w-full object-cover" />
        ) : (
          <MediaImg src={item.url} alt="" className="h-full w-full object-cover" />
        )}
      </div>

      <ShelfSwitch item={item} categories={settings?.mediaCategories ?? []} onChange={(role) => update.mutate({ id: item.id, role })} />

      <div className="min-w-0">
        <p className="truncate text-sm font-medium" title={item.name ?? undefined}>
          {item.name ?? (isVideo ? "Video" : "Image")}
        </p>
        <p className="text-[12px] text-[var(--v-text-faint)]">
          {isVideo ? "Video" : "Image"}
          {isLive ? " · on screen now" : isPreview ? " · cued in preview" : ""}
        </p>
      </div>

      <div className="flex gap-2">
        <VButton variant="subtle" size="sm" className="flex-1" onClick={onPreview}>
          Preview
        </VButton>
        <VButton variant="primary" size="sm" className="flex-1" onClick={onSendLive}>
          Go live
        </VButton>
      </div>

      {/* Straight to one screen. Go live above is the main screen; each row
          here is another output, sent to on its own so the congregation's
          screen and, say, the stage or lobby monitor can show different things. */}
      <Field label="Send to a screen">
        <SendToScreen
          screens={screens}
          what={item.name ?? (isVideo ? "video" : "image")}
          onSend={onSendToScreen}
          onClear={onClearScreen}
          emptyHint="Go live puts this on the main screen. To send pictures and video to other screens as well, add them under Settings › Streaming & output."
        />
      </Field>

      <Field label="How it sits on the screen">
        <div className="flex gap-1.5">
          {MEDIA_FITS.map((f) => (
            <button
              key={f.id}
              onClick={() => update.mutate({ id: item.id, fit: f.id })}
              title={f.hint}
              className={`flex-1 rounded-md border py-1.5 text-[11px] transition-colors ${
                fit === f.id
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </Field>

      {isVideo && (
        <Field label="Playback">
          <div className="flex gap-1.5">
            <ToggleChip
              on={item.muted === 0}
              onClick={() => update.mutate({ id: item.id, muted: item.muted === 0 })}
              onIcon={<Volume2 className="h-3.5 w-3.5" />}
              offIcon={<VolumeX className="h-3.5 w-3.5" />}
              label={item.muted === 0 ? "Sound on" : "Silent"}
            />
            <ToggleChip
              on={item.loop !== 0}
              onClick={() => update.mutate({ id: item.id, loop: item.loop === 0 })}
              onIcon={<Repeat className="h-3.5 w-3.5" />}
              offIcon={<Repeat className="h-3.5 w-3.5" />}
              label={item.loop !== 0 ? "Loops" : "Plays once"}
            />
          </div>
        </Field>
      )}

      <Field label="Look">
        <select
          value={look}
          onChange={(e) => update.mutate({ id: item.id, colorFilter: e.target.value === "none" ? null : e.target.value })}
          className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]"
        >
          {COLOR_FILTER_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>{preset.label}</option>
          ))}
        </select>
      </Field>

      <Field label="Use as background for">
        <div className="flex flex-col gap-1.5">
          {BACKGROUND_TARGETS.map((t) => {
            const current = settings?.[t.setting];
            const on = current === item.id;
            return (
              <button
                key={t.key}
                onClick={() =>
                  patchSettings({ [t.setting]: on ? (t.key === "lyrics" ? null : undefined) : item.id })
                }
                aria-pressed={on}
                disabled={!settings}
                className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50 ${
                  on
                    ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                    : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
                }`}
              >
                {t.label}
                <span className="text-[11px]">{on ? "Background" : "Set"}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-[var(--v-text-faint)]">
          A video works the same as a picture here - it loops behind the words. Turn its sound off
          above unless the clip is the point.
        </p>
      </Field>

      <div className="mt-auto pt-2">
        {confirmDelete ? (
          <div className="rounded-md border border-[var(--v-live)]/50 bg-[var(--v-live-soft)] p-2.5">
            <p className="text-[12px] text-[var(--v-text-dim)]">Delete this item? It is used wherever it is set as a background.</p>
            <div className="mt-2 flex gap-1.5">
              <button
                onClick={() => { onDelete(); setConfirmDelete(false); }}
                className="flex-1 rounded-md border border-[var(--v-live)] px-2 py-1 text-[12px] text-[var(--v-live)] hover:bg-[var(--v-live-soft)]"
              >
                Delete
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="flex-1 rounded-md border border-[var(--v-border)] px-2 py-1 text-[12px] text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"
              >
                Keep
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--v-border)] px-2 py-1.5 text-[12px] text-[var(--v-text-faint)] hover:border-[var(--v-live)]/60 hover:text-[var(--v-live)]"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        )}
      </div>
    </aside>
  );
}

/** Label + control, the spacing the inspector's sections share. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">{label}</span>
      {children}
    </div>
  );
}

/** An on/off chip that says which state it is in, not just which colour. */
function ToggleChip({
  on,
  onClick,
  onIcon,
  offIcon,
  label,
}: {
  on: boolean;
  onClick: () => void;
  onIcon: React.ReactNode;
  offIcon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] transition-colors ${
        on
          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
          : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
      }`}
    >
      {on ? onIcon : offIcon} {label}
    </button>
  );
}

/**
 * A line above the grid when any of it is only in this browser.
 *
 * Silence would be the wrong default here. These files behave differently from
 * every other item beside them - they survive a click but not a reload, and
 * they reach the projector window without reaching an OBS source - and finding
 * that out during a service is the one time it must not be a surprise.
 */
function SessionMediaNote() {
  const held = useSessionMedia().length;
  if (!held) return null;
  if (isTabletShell()) {
    return (
      <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200/90">
        <b>{held} file{held === 1 ? " is" : "s are"} kept on this tablet.</b>{" "}
        {held === 1 ? "It survives" : "They survive"} closing the app and will be here next Sunday. {held === 1 ? "It" : "They"}{" "}
        {held === 1 ? "is" : "are"} not copied to a computer, so use the desktop app's backup if you need {held === 1 ? "it" : "them"} elsewhere.
      </p>
    );
  }
  return (
    <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200/90">
      <b>{held} file{held === 1 ? " is" : "s are"} kept in this browser.</b>{" "}
      Nothing is uploaded - {held === 1 ? "it lives" : "they live"} in this browser's own storage, so{" "}
      {held === 1 ? "it survives" : "they survive"} a reload and will be here next Sunday. What that cannot do is
      reach anything that is not this browser: an OBS source and a phone are separate browsers, so{" "}
      {held === 1 ? "it will not show" : "they will not show"} there. Install the desktop app if you need media
      every device can see.
    </p>
  );
}

/**
 * Whose look this capture wears: the theme's design (Settings > Themes) or its
 * own. Changing any look control below makes it its own; this takes it back.
 */
function LookSource({ own, designed, onTheme }: { own: boolean; designed: boolean; onTheme: () => void }) {
  if (own) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
        This capture has its own look.
        <button type="button" onClick={onTheme} className="min-h-7 rounded-md border border-[var(--v-border)] px-2 text-[12px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]">
          Use the theme&rsquo;s design
        </button>
      </p>
    );
  }
  return (
    <p className="text-[12px] text-[var(--v-text-faint)]">
      {designed
        ? "Using the design from the theme on screen. Change anything below to give this capture its own look."
        : "The theme on screen has no design for this yet (Settings, Themes). Change anything below to set this capture's own look."}
    </p>
  );
}

/**
 * Where a file is kept: Flyers, Videos, Backgrounds or a category the operator
 * made. One click moves it; it is only ever in one.
 */
function ShelfSwitch({
  item, categories, onChange,
}: { item: MediaItem; categories: { id: string; name: string }[]; onChange: (role: MediaShelf) => void }) {
  const shelf = shelfOf(item, ocrTextOf(item.id), categories.map((c) => c.id));
  const options: [MediaShelf, string][] = [
    ["flyer", "Flyer"],
    ...(item.type === "video" ? [["video", "Video"] as [MediaShelf, string]] : []),
    ["background", "Background"],
    ...categories.map((c) => [`c:${c.id}` as MediaShelf, c.name] as [MediaShelf, string]),
  ];
  // With categories of its own the list gets long: a dropdown keeps every name whole.
  if (categories.length)
    return (
      <label className="block">
        <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Kept under</span>
        <select
          value={shelf}
          onChange={(e) => onChange(e.target.value as MediaShelf)}
          className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
        >
          {options.map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </label>
    );
  return (
    <div className="flex gap-0.5 rounded-md border border-[var(--v-border)] p-0.5 text-xs" role="group" aria-label="Kept under">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={shelf === k}
          onClick={() => shelf !== k && onChange(k)}
          className={`flex-1 rounded px-2 py-1 transition-colors ${
            shelf === k ? "bg-[var(--v-surface-3)] text-[var(--v-accent)]" : "text-[var(--v-text-faint)] hover:text-[var(--v-text)]"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A small name box in the tab row: Enter keeps it, Esc lets it go. */
function CategoryName({
  value, onChange, onDone, onCancel,
}: { value: string; onChange: (v: string) => void; onDone: () => void; onCancel: () => void }) {
  return (
    <span className="flex items-center gap-1">
      <input
        autoFocus
        value={value}
        maxLength={40}
        placeholder="Category name"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onDone();
          if (e.key === "Escape") onCancel();
        }}
        className="w-36 rounded-md border border-[var(--v-accent)] bg-[var(--v-surface-3)] px-2 py-1 text-xs outline-none"
      />
      <button onClick={onDone} aria-label="Save" className="rounded-md p-1 text-[var(--v-accent)] hover:bg-[var(--v-surface-3)]"><Check className="h-3.5 w-3.5" /></button>
      <button onClick={onCancel} aria-label="Cancel" className="rounded-md p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)]"><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}
