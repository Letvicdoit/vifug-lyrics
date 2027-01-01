import { SpeakerPicker } from "../components/speaker-picker";
import { useOutputOpenElsewhere } from "../lib/output-presence";
import { micCleanupKey, setPhoneMicStream } from "../lib/mic-input";
import type { AudioOutputDevice } from "../lib/audio-output";
import { isTabletShell } from "../lib/tablet-shell";
import { LiveShapeSwitch, LiveShapeView, useLiveShape } from "../components/live-shape";
import { AutopilotPanel } from "../components/autopilot-panel";
import { useAutopilot, type AutopilotController } from "../hooks/use-autopilot";
import type { Action as AutoAction, AutopilotConfig } from "../lib/autopilot";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Cast,
  Search, Plus, Upload, Music4, Pencil, Trash2, Monitor, MonitorX,
  ChevronLeft, ChevronRight, Square, Ban, Settings2, Repeat, X, Clapperboard,
  Image as ImageIcon, Radio, Languages, Ear, Check, Link2, Loader2, Rocket,
  BookOpen, SendHorizontal, Eye, Maximize, PictureInPicture2,
  ListChecks, ArrowUp, ArrowDown, CalendarDays, PlayCircle, GripVertical, History,
  Mic, MicOff, HelpCircle, Mail, Download, MonitorPlay, Volume2, VolumeX, SlidersHorizontal, Circle,
  Timer as TimerIcon,
  Frame, MonitorDown, Menu as MenuIcon, LayoutGrid, ChevronDown, Blocks,
} from "lucide-react";
import { api } from "../lib/api";
import { VButton, SectionChip, Spinner, VuMeter, dbLabel } from "../components/bits";
import { PresentationsPanel } from "../components/presentation-panel";
import { usePublishAudioOutput } from "../hooks/use-audio-output";
import { setOutputSoundRoom } from "../lib/output-sound";
import { useLayoutMode } from "../hooks/use-layout-mode";
import { createPortal } from "react-dom";
import { LiveOutput } from "../components/live-output";
import { Multiview } from "../components/multiview";
import { MultiviewMenuItems } from "../components/multiview-menu";
import { SendToMultiview } from "../components/send-to-multiview";
import { previewLabel } from "../lib/multiview-send";
import { publishPreview, subscribeTake, subscribeSide } from "../lib/preview-bus";
import { usePictureInPicture } from "../hooks/use-pip";
import { SongEditor } from "../components/song-editor";
import { ImportModal } from "../components/import-modal";
import { BiblePanel } from "../components/bible-panel";
import { useSongList, useFullSong, useThemes, type SongListItem } from "../hooks/use-songs";
import { useSettings, useUpdateSettings, type AppSettings, type ThemeOverride } from "../hooks/use-settings";
import { SettingsPage, type SectionId as SettingsSectionId } from "../components/settings-page";
import { MediaLibrary } from "../components/media-library";
import { WelcomeDialog } from "../components/welcome-dialog";
import { appModeOf } from "../lib/app-mode";
import { MediaPanel } from "../components/media-panel";
import { MicPicker, type PhoneMicChoice } from "../components/mic-picker";
import { newPhoneMicRoom } from "../lib/phone-mic";
import { matchAction, resolveShortcuts, formatCombo } from "../lib/shortcuts";
import { CapturePicker, rememberedLook } from "../components/capture";
import { captureList } from "../lib/capture-list";
import { CaptureStage } from "../components/capture-stage";
import { TimerOverlay } from "../components/timer-overlay";
import { useLiveController } from "../hooks/use-live-controller";
import { useStage, type StageController } from "../hooks/use-stage";
import { piecesOf, tempoStepMs, vsettingsOf } from "../lib/vlyrics";
import { useLiveState } from "../hooks/use-live";
import { chipClass } from "../lib/sections";
import { useStreamer, useStreamConfig } from "../hooks/use-streamer";
import { readyDestinations } from "../lib/stream-destinations";
import { useDesktop } from "../hooks/use-desktop";
import { useUpdateCheck, DOWNLOAD_PAGE } from "../hooks/use-update-check";
import { UpdateDialog } from "../components/update-dialog";
import { useWhatsNew, WhatsNewDialog } from "../components/whats-new-dialog";
import { UpdateBanner } from "../components/update-banner";
import { VisualsPanel } from "../components/visuals-panel";
import { ScreenPicture } from "../components/screen-picture";
import { VisualsEngine } from "../components/visuals-engine";
import { DesignImport } from "../components/design-import";
import { AddonsDialog } from "../components/addons-page";
import { CastDialog } from "../components/cast-dialog";
import { useMedia, useUpdateMedia } from "../hooks/use-media";
import { useTranslations, useSaveTranslation, LANGS, langLabel } from "../hooks/use-translations";
import { contextFromCaption } from "../lib/spoken-ref";
import { findQuotedVerse, quoteToQuery, quoteConfidence } from "../lib/quoted-verse";
import { rankVerses } from "../lib/verse-rank";
import { mergeCandidates } from "../lib/semantic-verse";
import { useSemanticIndex } from "../hooks/use-semantic-index";
import { useVerseCorpus } from "../hooks/use-verse-corpus";
import { useAutoFollow, type FollowEvent } from "../hooks/use-autofollow";
import { useSongFinder, type FoundSong } from "../hooks/use-song-finder";
import { SongFoundPrompt } from "../components/song-found-prompt";
import { bestByName, type AppCommand, type AppTab } from "../lib/app-commands";
import { bestByText, describeImages, fileWords, indexImages, mediaTextOf, ocrTextOf } from "../lib/media-text";
import { findMentioned, stillMentioned, timeToReturn } from "../lib/flyer-mention";
import { resolveFit } from "../lib/media-fit";
import { usePresentationList } from "../hooks/use-presentations";
import { useMediaLevel } from "../hooks/use-media-level";
import { useMicLevel, useMicMonitor } from "../hooks/use-mic-level";
import { useRecorder } from "../hooks/use-recorder";
import {
  usePlaylists, usePlaylist, useCreatePlaylist, useRenamePlaylist,
  useDeletePlaylist, useSavePlaylistItems,
  type DraftItem, type PlaylistItemType,
} from "../hooks/use-playlists";
import { useBibleManifest, parseReference, searchVersion, versionAbbr, type SearchHit } from "../hooks/use-bible";
import { useServerNow } from "../hooks/use-server-clock";
import { usePhoneMic } from "../hooks/use-phone-mic";
import {
  DEFAULT_TIMER, formatTimer, timerMs, timerPhase,
  startedTimer, resumedTimer, pausedTimer, resetTimer,
  type ServiceTimer,
} from "../lib/timer";
import { clockText, nextItem, prevItem, scheduleOf, scheduleTimes, startSchedule, stopSchedule, tickSchedule, enterItem } from "../lib/timer-schedule";
import { liveBus, themeToLive, type LiveTheme, type LiveBackground, type LiveState, type LiveCapture } from "../lib/live-bus";
import { publishCaptureTo, stageToState, type StageSlide } from "../lib/stage";
import { MEDIA_FITS, type MediaFit } from "../lib/media-fit";
import { mediaToBackground, mergeOverride, trimLyricFont } from "../lib/theme-resolve";
import { publishStageDisplay, STAGE_IDLE, type StageDisplayPayload } from "../lib/stage-display";
import { StagePeek } from "../components/stage-peek";
import { loadHistory, recordHistory, clearHistory, type LiveHistoryEntry } from "../lib/history";
import type { Slide } from "../lib/paginator";
import type { DisplayInfo } from "../lib/desktop";
import { subscribeRemoteCommands } from "../lib/realtime";
import { MAIN_SCREEN } from "../lib/screens";
import { canInstall, isInstalled, nativeAppLink, promptInstall, subscribeInstall, wantsNativeApp } from "../lib/pwa";
import {
  browserProjectorOpen, browserScreens, closeBrowserProjector, loadBrowserScreens,
  looksMultiScreen, openBrowserProjector, restoreBrowserScreens, screensGranted,
  subscribeBrowserScreens, subscribeScreenChange,
  supportsMultiScreen,
} from "../lib/browser-screens";
import { isModalOpen, useDialog } from "../hooks/use-dialog";
import { ResizeHandle } from "../components/resize-handle";
import { usePaneSize } from "../hooks/use-pane-size";
import { useElementWidth, useViewportSize } from "../hooks/use-element-width";
import { clampPane, MIN_CENTER_WIDTH, PANE_LIMITS } from "../lib/pane-sizes";
import { rankVersions, resolveCountry, useLanguage, useT } from "../lib/i18n";

/** Operator top-level content mode - the tabs shown in the top bar. */
type OperatorMode = "lyrics" | "bible" | "presentation" | "media" | "visuals" | "plans" | "history";


/**
 * Scripture and presentation slides get a tighter safe margin than lyrics.
 *
 * The margin is a percentage of the screen on every edge, so a lyric-sized
 * one costs a Bible verse or a slide of body text far more than it costs two
 * lines of a chorus: there is simply more to place, and what does not fit is
 * paid for by shrinking the type until the back row cannot read it. Lyrics
 * keep the roomier setting, where the space is what makes a short line look
 * deliberate rather than stranded.
 *
 * Applied only to an inherited lyric margin: a display whose own margin the
 * operator has set keeps exactly what they set (see below).
 */
const TIGHT_MARGIN_SCALE = 0.48;

function tightenMargin(theme: LiveTheme, override?: ThemeOverride | null): LiveTheme {
  // A margin the operator set for THIS display is the margin they want. The
  // scale below is a default for the inherited lyric value, so applying it
  // over a chosen number would answer "move the text in a bit" by moving it
  // half as far and leave them dragging a slider that lies.
  if (override?.safeMargin != null || override?.safeMarginEdges) return theme;
  return { ...theme, safeMargin: Number((theme.safeMargin * TIGHT_MARGIN_SCALE).toFixed(2)) };
}

/**
 * Shared projector open/close/status + live display list. Used by both the
 * Projector panel and the preview/live right-click menu so there's a single
 * IPC subscription instead of each caller managing its own.
 */
function useProjector(
  desktop: ReturnType<typeof useDesktop>,
  outputDisplayId: number | null | undefined,
  autoProjector: boolean,
) {
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [open, setOpen] = useState(false);
  /** Browser only: whether the output landed on a monitor of its own. */
  const [browserPlaced, setBrowserPlaced] = useState(false);
  const [justDetected, setJustDetected] = useState(false);
  const knownCountRef = useRef<number | null>(null);
  // Set when the operator closes the output themselves. Auto-open must not
  // fight them: having the projector reappear a moment after you deliberately
  // shut it off, mid-service, is worse than never opening it at all. Cleared
  // when the screens change, since plugging a projector back in is a fresh
  // instruction.
  const dismissedRef = useRef(false);

  useEffect(() => {
    if (!desktop) return;
    desktop.listDisplays().then((d) => {
      setDisplays(d);
      knownCountRef.current = d.length;
    }).catch(() => {});
    desktop.projectorStatus().then((s) => setOpen(s.open)).catch(() => {});
    const offState = desktop.onProjectorState((s) => {
      // Extra output screens report through the same channel; this hook only
      // tracks the main one, and letting an overflow window's close clear the
      // flag would have the operator UI say the projector is off while the
      // words are still on the wall.
      if (s.screenId && s.screenId !== MAIN_SCREEN) return;
      // A close the operator performed on the projector itself (Esc, Alt+F4)
      // counts as "I closed this on purpose" just as much as clicking the
      // button here does - otherwise auto-open reopens it immediately and Esc
      // looks broken. Only ever set: a later app-initiated close reports
      // dismissed:false and must not undo the operator's decision.
      if (!s.open && s.dismissed) dismissedRef.current = true;
      setOpen(s.open);
    });
    // A monitor plugged/unplugged mid-service updates the picker live - no
    // app restart needed. Flash a brief hint when the count grows.
    const offDisplays = desktop.onDisplaysChanged((next) => {
      if (knownCountRef.current !== null && next.length !== knownCountRef.current) {
        // Any change to what is plugged in resets the operator's "I closed
        // this on purpose" state, so a projector connected later still opens.
        dismissedRef.current = false;
        if (next.length > knownCountRef.current) {
          setJustDetected(true);
          setTimeout(() => setJustDetected(false), 4000);
        }
      }
      knownCountRef.current = next.length;
      setDisplays(next);
    });
    return () => {
      offState();
      offDisplays();
    };
  }, [desktop]);

  /**
   * Open the output. Pass a display id to send it to a specific screen,
   * overriding the one configured in Settings - that is what "send it to this
   * screen" in the projector settings does.
   */
  const openProjector = useCallback(
    async (displayId?: number) => {
      if (!desktop) {
        /*
         * In a browser this used to be a 960x540 window on whatever screen the
         * operator was already looking at, to be dragged across and
         * fullscreened by hand every service. Chrome and Edge can enumerate
         * the attached monitors and open a window on a chosen one, so the
         * hosted app now does what the desktop app does. Asking for the
         * permission here is deliberate: it is a click, which is the only
         * moment a browser will show the prompt.
         */
        dismissedRef.current = false;
        // Synchronous on purpose - see lib/browser-screens.ts. An await here
        // spends the click's activation and the popup is blocked.
        const { opened, placed } = openBrowserProjector({
          displayId: displayId ?? outputDisplayId ?? null,
        });
        // A window the operator has to move themselves is still a window; the
        // status line says which of the two they got.
        setBrowserPlaced(placed);
        setOpen(opened);
        return;
      }
      dismissedRef.current = false;
      await desktop.openProjector({
        displayId: displayId ?? outputDisplayId ?? undefined,
        fullscreen: true,
      });
      setOpen(true);
    },
    [desktop, outputDisplayId],
  );

  const closeProjector = useCallback(async () => {
    dismissedRef.current = true;
    if (desktop) await desktop.closeProjector();
    else closeBrowserProjector();
    setOpen(false);
  }, [desktop]);

  /**
   * The screen the output belongs on: the one chosen in Settings if it is
   * still plugged in, otherwise the first display that is not the operator's
   * own. Returns null when this machine has only one screen - putting the
   * output fullscreen over the operator's controls would be sabotage.
   */
  const targetDisplay = useMemo(() => {
    const chosen = outputDisplayId != null ? displays.find((d) => d.id === outputDisplayId) : undefined;
    return chosen ?? displays.find((d) => !d.isPrimary) ?? null;
  }, [displays, outputDisplayId]);

  // Put the output on a second screen as soon as one is there. A projector
  // plugged into a church laptop is always meant for projecting, so making
  // someone find a button first is a step that never had a reason to exist.
  useEffect(() => {
    if (!desktop || !autoProjector) return;
    if (open || dismissedRef.current || !targetDisplay) return;
    let cancelled = false;
    (async () => {
      try {
        await desktop.openProjector({ displayId: targetDisplay.id, fullscreen: true });
        if (!cancelled) setOpen(true);
      } catch {
        // A display can disappear between being listed and being opened on.
        // The next displays:changed will try again.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [desktop, autoProjector, open, targetDisplay]);

  // One keypress that both opens and closes the output - an operator hitting
  // the projector shortcut mid-service means "get it off/on screen now".
  const toggle = useCallback(async () => {
    if (open) await closeProjector();
    else await openProjector();
  }, [open, openProjector, closeProjector]);

  /*
   * A browser will not name the monitors until it has been asked, and it will
   * only be asked from a click. Until then all this hook can say is whether
   * more than one is attached - readable without a prompt - which is enough to
   * offer the button and to stop promising a picker that has nothing in it.
   */
  const multiScreenCapable = !desktop && supportsMultiScreen();

  /*
   * Whether a second monitor is attached, kept live.
   *
   * This used to be read straight during render, which froze it at whatever
   * was true when the component last happened to render - normally page load.
   * An operator who opened the app first and plugged the projector in second
   * (which is the usual order) was told "no second screen detected" for the
   * rest of the service, with no way to make the app look again short of a
   * reload.
   */
  const [extendedDesktop, setExtendedDesktop] = useState(() => !desktop && looksMultiScreen());
  useEffect(() => {
    if (desktop) return;
    const read = () => setExtendedDesktop(looksMultiScreen());
    read();
    return subscribeScreenChange(read);
  }, [desktop]);

  /** Whether asking for the monitor list would prompt, or is already allowed. */
  const [screensAllowed, setScreensAllowed] = useState(false);
  useEffect(() => {
    if (desktop) return;
    let alive = true;
    void screensGranted().then((ok) => alive && setScreensAllowed(ok));
    return () => {
      alive = false;
    };
  }, [desktop, extendedDesktop]);

  /*
   * A permission granted last Sunday is still granted, but the browser hands
   * back the monitor list only when asked - so this asks silently on load if
   * it will not prompt, and the operator gets their named screens straight
   * away instead of allowing the same thing every week.
   */
  useEffect(() => {
    if (desktop) return;
    let alive = true;
    void restoreBrowserScreens().then((d) => {
      if (!alive || !d.length) return;
      setDisplays(d);
      knownCountRef.current = d.length;
    });
    const off = subscribeBrowserScreens(() => {
      const d = browserScreens();
      setDisplays(d);
      knownCountRef.current = d.length;
    });
    return () => {
      alive = false;
      off();
    };
    // extendedDesktop is a dependency on purpose: a monitor plugged in after
    // load changes the answer, and the screenschange listener above only
    // exists once the list has been fetched at least once.
  }, [desktop, extendedDesktop]);

  /** Prompt for the monitor list, then open on the one that is not theirs. */
  const findScreens = useCallback(async () => {
    const d = await loadBrowserScreens();
    if (d.length) {
      setDisplays(d);
      knownCountRef.current = d.length;
    }
    // Opening here is a second step after an await, so the popup can be
    // blocked - but the monitors are now listed by name in the same menu, and
    // clicking one of those opens straight from that click.
    return d;
  }, []);

  // A browser popup can be closed at the window itself, and nothing tells us.
  useEffect(() => {
    if (desktop || !open) return;
    const id = setInterval(() => {
      if (!browserProjectorOpen()) setOpen(false);
    }, 1500);
    return () => clearInterval(id);
  }, [desktop, open]);

  return {
    displays, open, justDetected, targetDisplay, openProjector, closeProjector, toggle,
    multiScreenCapable, extendedDesktop, screensAllowed, browserPlaced, findScreens,
  };
}

export default function OperatorPage() {
  const tr = useT();
  const qc = useQueryClient();
  const desktop = useDesktop();
  /* Which shape this machine runs the operator screen in - see lib/layout-mode. */
  const layout = useLayoutMode();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState<false | "new" | "edit">(false);
  const [importOpen, setImportOpen] = useState<boolean | "link">(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>("lyrics");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [screenMenu, setScreenMenu] = useState<{ x: number; y: number } | null>(null);
  // The Live view: the wide picture, the upright one (Instagram, TikTok), or both.
  const liveShape = useLiveShape();
  /**
   * Live output covering the operator UI on this device. The answer to "send
   * it to that screen" when the only screen is the one in your hands - a
   * tablet, or a laptop plugged into the projector with no second display.
   */
  const [fullScreenOutput, setFullScreenOutput] = useState(false);
  // The multiview drawn over this window (it can also be a window of its own).
  const [multiviewOpen, setMultiviewOpen] = useState(false);
  const pip = usePictureInPicture();
  const updateMedia = useUpdateMedia();

  const songs = useSongList(search);
  const full = useFullSong(selectedId);
  const themes = useThemes();
  const settingsQ = useSettings();
  const updateSettings = useUpdateSettings();
  const settings = settingsQ.data;
  // An output window opened some other way (a bookmark, left over from before a reload) has the sound too.
  const outputElsewhere = useOutputOpenElsewhere();
  const projector = useProjector(
    desktop,
    settings?.output.displayId,
    settings?.output.autoProjector ?? true,
  );
  // Everything this window plays goes to the speakers chosen in Settings.
  usePublishAudioOutput(settings?.audio?.outputDeviceId, settings?.audio?.outputMuted);
  // Desktop app: the output window's sound (a YouTube clip included) goes to
  // the chosen speaker by way of this window (lib/output-sound.ts). Only the
  // operator window does this - the output window capturing itself would
  // silence it.
  useEffect(() => {
    setOutputSoundRoom(settings?.audio?.outputDeviceId ?? null, settings?.audio?.outputMuted ?? false);
  }, [settings?.audio?.outputDeviceId, settings?.audio?.outputMuted]);
  // The OBS/vMix browser-source address. Same-origin: OBS is usually on this
  // machine, and Settings lists the LAN addresses for a separate stream PC.
  const streamUrl = typeof window !== "undefined" ? `${window.location.origin}/#/stream` : "/#/stream";
  const stageUrl = typeof window !== "undefined" ? `${window.location.origin}/#/stage` : "/#/stage";
  /*
   * One click to put the stage display on a monitor.
   *
   * Setting it up used to mean copying an address out of Settings and opening
   * it by hand on the other machine - fine for a tablet on a stand, silly for
   * a monitor plugged into this very computer. Only the desktop app can do
   * it, so in a browser the button is simply not offered.
   */
  const openStageMonitor = desktop?.openStageDisplay
    ? () => {
        void desktop.openStageDisplay?.({ fullscreen: true }).catch(() => {});
      }
    : undefined;
  const update = useUpdateCheck(desktop);
  const whatsNew = useWhatsNew(desktop);
  // The menu listener is registered once against `desktop`, so it reads the
  // current handler through a ref rather than capturing a stale closure -
  // the same pattern the remote's command listener uses below.
  const checkUpdatesRef = useRef(update.checkNow);
  checkUpdatesRef.current = update.checkNow;
  const projectorRef = useRef(projector);
  projectorRef.current = projector;
  const shortcutMap = useMemo(() => resolveShortcuts(settings?.shortcuts), [settings?.shortcuts]);

  // File/Media/Window/Help menu actions (desktop app only) - main.ts owns the menu
  // bar itself, the renderer owns what each action actually does.
  useEffect(() => {
    if (!desktop?.onMenuAction) return;
    return desktop.onMenuAction((action) => {
      if (action === "new-song") setEditorOpen("new");
      else if (action === "import") setImportOpen(true);
      else if (action === "settings" || action === "about") {
        setSettingsSection(action === "about" ? "about" : "lyrics");
        setSettingsOpen(true);
      }
      else if (action === "media" || action === "media-add") setMediaOpen(true);
      else if (action === "capture") setCaptureOpen(true);
      else if (action === "check-updates") checkUpdatesRef.current();
      // Window menu
      else if (action === "multiview") setMultiviewOpen(true);
      else if (action === "projector") projectorRef.current.toggle();
      else if (action === "cast") setCastOpen(true);
    });
  }, [desktop]);

  // Phase 2 data
  const media = useMedia();
  const translationsQ = useTranslations(selectedId);

  // Arrangement order (section ids, repeats allowed) - starts from default arrangement.
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    if (full.data) {
      const def = full.data.arrangements.find((a) => a.arrangement.isDefault) ?? full.data.arrangements[0];
      const ids = def ? def.items.map((i) => i.sectionId) : full.data.sections.map((s) => s.id);
      setOrder(ids);
    }
  }, [full.data]);

  // A Bible or presentation theme of its own: that saved theme's look and its
  // own background picture. No id (or an id that no longer exists) follows the
  // lyric theme, so nothing changes for anyone who never picks one.
  const ownThemeBase = useCallback(
    (id: string | null | undefined, fallback: LiveTheme): LiveTheme => {
      const t = id ? themes.data?.find((x) => x.id === id) : undefined;
      if (!t) return fallback;
      const bgId = (t as { backgroundId?: string | null }).backgroundId;
      const own = bgId ? mediaToBackground(media.data?.find((x) => x.id === bgId)) : null;
      return { ...themeToLive(t as Record<string, unknown>), background: own ?? fallback.background };
    },
    [themes.data, media.data],
  );

  // Resolve the active background media into a LiveBackground for the theme.
  const activeBackground = useMemo<LiveBackground>(() => {
    const id = settings?.activeBackgroundId;
    if (!id) return null;
    return mediaToBackground(media.data?.find((x) => x.id === id));
  }, [settings?.activeBackgroundId, media.data]);

  const activeTheme = useMemo(() => {
    const t = themes.data?.find((x) => x.id === settings?.activeThemeId) ?? themes.data?.[0];
    const base = mergeOverride(themeToLive(t as Record<string, unknown> | undefined), settings?.lyricTheme);
    return { ...base, background: activeBackground };
  }, [themes.data, settings?.activeThemeId, settings?.lyricTheme, activeBackground]);

  // Per-song look: a song can carry its own theme/background/text color,
  // layered over the app theme the same way Bible/Presentation overrides
  // are - unset fields on the song still inherit app-wide settings. Only
  // affects the Lyrics tab; Bible and Presentations keep using activeTheme.
  const songTheme = useMemo<LiveTheme>(() => {
    const song = full.data?.song;
    // Applied here, on the lyric path only: Bible and Presentations build from
    // activeTheme, so they never pick the trim up.
    if (!song || (!song.themeId && !song.backgroundId && !song.textColor)) {
      return trimLyricFont(activeTheme);
    }
    let base = activeTheme;
    if (song.themeId) {
      const t = themes.data?.find((x) => x.id === song.themeId);
      if (t) {
        base = mergeOverride(themeToLive(t as Record<string, unknown>), settings?.lyricTheme);
        // A VLyrics style picked for the main screen plays every song: a song
        // whose own theme has no VLyrics look (most imported songs carry one)
        // keeps its background and colours but plays in that style.
        if (!base.vlyrics && activeTheme.vlyrics) base = { ...base, vlyrics: activeTheme.vlyrics };
      }
    }
    let background = base.background;
    if (song.backgroundId) {
      const own = mediaToBackground(media.data?.find((x) => x.id === song.backgroundId));
      if (own) background = own;
    }
    return trimLyricFont({ ...base, background, textColor: song.textColor || base.textColor });
  }, [full.data?.song, activeTheme, themes.data, settings?.lyricTheme, media.data]);

  const linesPerSlide = settings?.linesPerSlide ?? 2;
  const dualLanguage = settings?.dualLanguage ?? false;
  const secondaryLang = settings?.secondaryLang ?? null;

  // sectionId -> secondary-language lyrics for the current song.
  const translationMap = useMemo(() => {
    const m = new Map<string, string>();
    if (secondaryLang && translationsQ.data) {
      for (const tr of translationsQ.data) {
        if (tr.lang === secondaryLang && tr.lyrics.trim()) m.set(tr.sectionId, tr.lyrics);
      }
    }
    return m;
  }, [secondaryLang, translationsQ.data]);

  // Operator mode: drive the live output from song lyrics OR the Bible.
  // "plans" is a service-plan builder that cues songs/scripture into lyrics/bible.
  const [mode, setMode] = useState<OperatorMode>("lyrics");

  /* Pane sizes. Every divider on the operator screen can be dragged, and the
     size it was left at is remembered on this device. `room` is the width of
     the row the panes sit in, so a size saved on a big monitor can never leave
     the slides pane squeezed on a small window. */
  const rowRef = useRef<HTMLDivElement>(null);
  const rowWidth = useElementWidth(rowRef);
  const viewport = useViewportSize();
  const wide = viewport.w >= 1536;
  const room = rowWidth > 0 ? rowWidth : undefined;
  const HANDLES = 12; // the two dividers, 6px each
  const showLibrary = mode === "lyrics";

  const broadcastLibrary = usePaneSize("broadcastLibrary", 288);
  const broadcastControls = usePaneSize("broadcastControls", wide ? 384 : 336);
  const dockLibrary = showLibrary
    ? clampPane("broadcastLibrary", broadcastLibrary.size, room && room - MIN_CENTER_WIDTH - PANE_LIMITS.broadcastControls.min - HANDLES)
    : 0;
  const dockControls = clampPane("broadcastControls", broadcastControls.size, room && room - MIN_CENTER_WIDTH - dockLibrary - HANDLES);
  const dockLibraryMax = clampPane("broadcastLibrary", PANE_LIMITS.broadcastLibrary.max, room && room - MIN_CENTER_WIDTH - dockControls - HANDLES);
  const dockControlsMax = clampPane("broadcastControls", PANE_LIMITS.broadcastControls.max, room && room - MIN_CENTER_WIDTH - dockLibrary - HANDLES);

  const vifugLibrary = usePaneSize("vifugLibrary", 288);
  const vifugRail = usePaneSize("vifugRail", wide ? 640 : 512);
  const vifugLibraryPx = showLibrary
    ? clampPane("vifugLibrary", vifugLibrary.size, room && room - MIN_CENTER_WIDTH - PANE_LIMITS.vifugRail.min - HANDLES)
    : 0;
  const vifugRailPx = clampPane("vifugRail", vifugRail.size, room && room - MIN_CENTER_WIDTH - vifugLibraryPx - HANDLES);
  const vifugLibraryMax = clampPane("vifugLibrary", PANE_LIMITS.vifugLibrary.max, room && room - MIN_CENTER_WIDTH - vifugRailPx - HANDLES);
  const vifugRailMax = clampPane("vifugRail", PANE_LIMITS.vifugRail.max, room && room - MIN_CENTER_WIDTH - vifugLibraryPx - HANDLES);

  // The Preview / Live row is as tall as its width allows (they keep 16:9) and as
  // the docks beneath can spare; the old fixed 40% of the window is just the default.
  const screensRoom = Math.max(PANE_LIMITS.broadcastScreens.min, Math.min(viewport.h - 400, ((viewport.w - 36) * 9) / 32));
  // Default: 40% of the window, but never so much that the docks underneath (the
  // controls need about 380px to show GO LIVE, Prev/Next and Blank/Clear) are cut off.
  // The 556 is that 380 plus everything else fixed on the screen: the top bar, the
  // tab strip over the docks, the dock titles and the status bar.
  const screensDefault = Math.max(PANE_LIMITS.broadcastScreens.min, Math.min(Math.round(viewport.h * 0.4 - 44), viewport.h - 556));
  const screensHeight = usePaneSize("broadcastScreens", screensDefault, screensRoom);
  const screensHeightMax = clampPane("broadcastScreens", PANE_LIMITS.broadcastScreens.max, screensRoom);
  // If the tab being shown is not part of this kind of Vifug (the mode was just
  // changed, or this is a presentations-only install opening on Lyrics), move
  // to the first one that is.
  const allowedTabs = appModeOf(settingsQ.data).tabs;
  useEffect(() => {
    if (!allowedTabs.includes(mode)) setMode(allowedTabs[0] ?? "lyrics");
  }, [allowedTabs, mode]);
  // Bible cue: set when a plan item cues a scripture into the Bible panel.
  const [bibleCue, setBibleCue] = useState<{ versionId?: string; ref: string; nonce: number; live?: boolean } | null>(null);
  const bibleCueRef = useRef(bibleCue);
  bibleCueRef.current = bibleCue;
  // Presentation/media cues: the phone remote picking a deck or photo works
  // the same way - select it, don't broadcast it, so the operator still
  // confirms with GO LIVE before the congregation sees it.
  const [presentationCue, setPresentationCue] = useState<{ presentationId: string; nonce: number } | null>(null);
  const [mediaCue, setMediaCue] = useState<{ mediaId: string; nonce: number; live?: boolean } | null>(null);

  // Lyric slides come from the paginator (via the controller). We use it purely
  // as a slide *source* now; all live control flows through the shared stage.
  const ctrl = useLiveController({
    song: full.data ?? null,
    orderedSectionIds: order,
    linesPerSlide,
    mode: "fixed",
    dualLanguage: dualLanguage && !!secondaryLang,
    theme: songTheme,
    translations: translationMap,
  });

  const songTitle = full.data?.song.title ?? "";
  const lyricStageSlides = useMemo<StageSlide[]>(
    () =>
      ctrl.slides.map((s, i) => ({
        kind: "lyric",
        sourceLines: s.sourceLines,
        translationLines: s.translationLines,
        caption: s.sectionLabel,
        title: songTitle,
        slideId: s.id,
        slideIndex: i,
        slideCount: ctrl.slides.length,
        sourceRuns: s.sourceRuns,
        textAlign: s.textAlign,
      })),
    [ctrl.slides, songTitle],
  );

  // Bible slides are lifted up from the BiblePanel (current chapter or search).
  const [bibleSlides, setBibleSlides] = useState<StageSlide[]>([]);

  // Scripture-only background: undefined = share the lyric background,
  // null = explicitly plain, media id = that background.
  const bibleBackground = useMemo<LiveBackground>(() => {
    const id = settings?.bibleBackgroundId;
    if (!id) return null;
    return mediaToBackground(media.data?.find((x) => x.id === id));
  }, [settings?.bibleBackgroundId, media.data]);

  // Bible theme = active lyric theme with per-display Bible overrides merged in.
  // Bible slides always show the scripture reference caption on the output.
  const bibleBase = useMemo(() => ownThemeBase(settings?.bibleThemeId, activeTheme), [ownThemeBase, settings?.bibleThemeId, activeTheme]);
  const bibleTheme = useMemo<LiveTheme>(
    () => ({
      ...tightenMargin(mergeOverride(bibleBase, settings?.bibleTheme), settings?.bibleTheme),
      ...(settings?.bibleBackgroundId !== undefined ? { background: bibleBackground } : {}),
      showCaption: true,
    }),
    [bibleBase, settings?.bibleTheme, settings?.bibleBackgroundId, bibleBackground],
  );

  // Presentation background: same three states as the Bible's (see above).
  const presentationBackground = useMemo<LiveBackground>(() => {
    const id = settings?.presentationBackgroundId;
    if (!id) return null;
    return mediaToBackground(media.data?.find((x) => x.id === id));
  }, [settings?.presentationBackgroundId, media.data]);

  // Presentation slides are lifted up from PresentationsPanel; each slide
  // carries its OWN background (image/video/color), so the theme here only
  // supplies text look - stage.ts layers the per-slide background on top.
  const [presentationSlides, setPresentationSlides] = useState<StageSlide[]>([]);
  const [mediaSlides, setMediaSlides] = useState<StageSlide[]>([]);
  /** Camera/screen chosen but not yet sent out; shown in the preview column. */
  const [pendingCapture, setPendingCapture] = useState<LiveCapture>(null);
  /*
   * No trim on a presentation slide - auto-fit's size is the size.
   *
   * Deck slides used to be scaled down (to half, then 0.8) on the theory that
   * a heading with points under it is read rather than projected large. On a
   * real hall screen that just made slides small: the same words carried more
   * of the wall as lyrics than as a slide. Auto-fit already solves the type
   * against the real box and the real word wrap, and the tighter safe margin
   * below gives it the room to use, so letting it fill is what matches what
   * the operator sees in the preview.
   */
  const presentationBase = useMemo(() => ownThemeBase(settings?.presentationThemeId, activeTheme), [ownThemeBase, settings?.presentationThemeId, activeTheme]);
  const presentationTheme = useMemo<LiveTheme>(
    () => ({
      ...tightenMargin(mergeOverride(presentationBase, settings?.presentationTheme), settings?.presentationTheme),
      // Decks get a background of their own, the same three states as the
      // Bible's: unset inherits the lyric background, null is deliberately
      // plain, an id is that picture or video. A slide carrying its own
      // background still wins over it (see lib/stage.ts).
      ...(settings?.presentationBackgroundId !== undefined ? { background: presentationBackground } : {}),
    }),
    [presentationBase, settings?.presentationTheme, settings?.presentationBackgroundId, presentationBackground],
  );

  const stageSlides =
    mode === "bible" ? bibleSlides
    : mode === "presentation" ? presentationSlides
    : mode === "media" ? mediaSlides
    : lyricStageSlides;
  const stageThemeBase =
    mode === "bible" ? bibleTheme
    : mode === "presentation" || mode === "media" ? presentationTheme
    : songTheme;
  // Background-video volume (Stream / OBS panel) applies uniformly across
  // every mode, so it is layered on once here rather than in each branch
  // above - and re-publishes to a live output via useStage's theme-change
  // effect the moment the operator moves the slider.
  const stageTheme = useMemo<LiveTheme>(
    () => ({
      ...stageThemeBase,
      mediaVolume: settings?.stream?.mediaMuted ? 0 : settings?.stream?.mediaVolume ?? 100,
    }),
    [stageThemeBase, settings?.stream?.mediaVolume, settings?.stream?.mediaMuted],
  );
  const followScreens = useMemo(
    () => (settings?.screens ?? []).filter((sc) => sc.follow),
    [settings?.screens],
  );
  // VLyrics: songs played a few words at a time on screens whose theme has a
  // VLyrics look. On or off, and tap or tempo, are set once for the app.
  const vls = vsettingsOf(settings?.vlyrics);
  const stageVLyrics = useMemo(
    () => ({ enabled: vls.enabled, tempoMs: vls.advance === "tempo" ? tempoStepMs(vls) : null }),
    [vls.enabled, vls.advance, vls.bpm, vls.beatsPerPiece], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const stage = useStage({ slides: stageSlides, theme: stageTheme, followScreens, vlyrics: stageVLyrics });

  // Screens set to show the camera get the main screen's capture, lower third
  // included, now and whenever it changes; ones that stop asking lose it.
  const captureKey = (settings?.screens ?? [])
    .filter((sc) => sc.showCapture)
    .map((sc) => `${sc.id}:${sc.captureLook ?? "main"}`)
    .join(",");
  const prevCaptureScreens = useRef<string[]>([]);
  useEffect(() => {
    const want = (captureKey ? captureKey.split(",") : []).map((x) => {
      const [id, look] = x.split(":");
      return { id, look: look as "main" | "lower_third" | "fullscreen" };
    });
    const ids = want.map((w) => w.id);
    for (const id of prevCaptureScreens.current) if (!ids.includes(id)) publishCaptureTo(id, null);
    prevCaptureScreens.current = ids;
    if (!ids.length) return;
    const bus = liveBus();
    let last = JSON.stringify(bus.snapshot().capture ?? null);
    const apply = (c: LiveState["capture"] | null) => want.forEach((w) => publishCaptureTo(w.id, c, w.look));
    apply(bus.snapshot().capture ?? null);
    return bus.subscribe((s) => {
      const k = JSON.stringify(s.capture ?? null);
      if (k === last) return;
      last = k;
      apply(s.capture ?? null);
    });
  }, [captureKey]);

  const liveState = useLiveState();

  // A capture carries the main theme's lower-third and side-by-side design,
  // so it wears it even when no song or verse is on screen to bring a theme.
  const mainLooks = activeTheme.captureLooks ?? null;
  /*
   * Stamped on a capture that has no look yet, and again when THIS screen's
   * theme changes - never just because the capture arrived wearing another
   * look. Two operator screens (a laptop and the tablet it is paired with)
   * whose themes differ used to correct each other forever: each re-sent the
   * capture in its own look the moment it saw the other's. On the tablet,
   * whose server runs in the same page, the echo came back at once and the
   * screen stopped with "Vifug could not draw this screen" (React #185).
   */
  const stampedLooks = useRef<string | null>(null);
  useEffect(() => {
    const key = JSON.stringify(mainLooks);
    const themeChanged = stampedLooks.current !== null && stampedLooks.current !== key;
    stampedLooks.current = key;
    const needs = (c: NonNullable<LiveCapture>) =>
      c.themeLooks === undefined || (themeChanged && JSON.stringify(c.themeLooks ?? null) !== key);
    if (liveState.capture && needs(liveState.capture)) liveBus().setCapture({ ...liveState.capture, themeLooks: mainLooks });
    if (pendingCapture && needs(pendingCapture)) setPendingCapture({ ...pendingCapture, themeLooks: mainLooks });
  }, [mainLooks, liveState.capture, pendingCapture]);

  /**
   * The library row behind the picture currently on the live screen.
   *
   * Matched by url because that is all the live state carries - it is
   * published to the projector, the phone remote and OBS, none of which have
   * any use for a database id. The url is unique per file, so the lookup is
   * exact; a colour background has no row and resolves to null, which is
   * what hides the transform section of the context menu.
   */
  const liveMedia = useMemo(() => {
    const bg = liveState.theme.background;
    if (!bg || bg.type === "color") return null;
    return (media.data ?? []).find((m) => m.url === bg.url) ?? null;
  }, [liveState.theme.background, media.data]);

  // Service notes shown on the stage/confidence display.
  const [stageNotes, setStageNotes] = useState("");

  /*
   * The last thing sent to the stage monitor, kept so the operator can look
   * at it without walking round the front. Set from the publishing effect
   * rather than worked out again here: a preview derived separately is a
   * preview that can be wrong, which is worse than not having one.
   */
  const [stagePayload, setStagePayload] = useState<StageDisplayPayload>(STAGE_IDLE);

  // --- Stage display: mirror current + next slide + notes to /#/stage ---
  useEffect(() => {
    const current =
      stage.status === "live" && stage.liveIndex >= 0 ? stage.slides[stage.liveIndex] ?? null : null;
    const next =
      stage.liveIndex >= 0 && stage.liveIndex + 1 < stage.slides.length
        ? stage.slides[stage.liveIndex + 1]
        : null;
    setStagePayload(
      publishStageDisplay({
        status: stage.status,
        current,
        next,
        notes: stageNotes,
        // The stage display only tells Scripture apart from everything else.
        mode: mode === "bible" ? "bible" : "lyrics",
      }),
    );
  }, [stage.status, stage.liveIndex, stage.slides, stageNotes, mode]);

  // --- Remote control: execute commands from /#/remote over SSE ---
  const stageRef = useRef<StageController>(stage);
  stageRef.current = stage;

  // Next/Prev behavior: live-immediately (default) or cue-then-Enter.
  const advanceGoesLive = settings?.advanceGoesLive ?? true;
  const advanceGoesLiveRef = useRef(advanceGoesLive);
  advanceGoesLiveRef.current = advanceGoesLive;
  // With VLyrics on, Next and Prev walk the live song slide's pieces first.
  const advanceNext = () => {
    if (stageRef.current.stepPiece(1)) return;
    if (advanceGoesLiveRef.current) stageRef.current.next();
    else stageRef.current.previewNext();
  };
  const advancePrev = () => {
    if (stageRef.current.stepPiece(-1)) return;
    if (advanceGoesLiveRef.current) stageRef.current.prev();
    else stageRef.current.previewPrev();
  };
  useEffect(() => {
    return subscribeRemoteCommands((cmd) => {
      const s = stageRef.current;
      switch (cmd.action) {
        case "next": if (s.stepPiece(1)) break; if (advanceGoesLiveRef.current) s.next(); else s.previewNext(); break;
        case "prev": if (s.stepPiece(-1)) break; if (advanceGoesLiveRef.current) s.prev(); else s.previewPrev(); break;
        case "sendLive": sendLiveRef.current(); break;
        case "goLive": if (typeof cmd.index === "number") { const i = cmd.index; askBeforeCaptureRef.current(() => s.goLive(i)); } break;
        case "blank": s.blank(); break;
        case "clear": s.clear(); break;
        // Autopilot from the phone: stop it doing anything, let it go on, or move the schedule on.
        case "autopilotPause": autopilotRef.current?.setPaused(true); autopilotRef.current?.cancel(); break;
        case "autopilotResume": autopilotRef.current?.setPaused(false); break;
        case "autopilotNext": autopilotRef.current?.advance(); break;
        // The remote can pick a song, scripture, deck or photo just like
        // the operator's own library/plan pickers - it only SELECTS it
        // (cues into Preview), never broadcasts it. GO LIVE still decides.
        case "selectSong": if (cmd.songId) cueSong(cmd.songId); break;
        case "selectScripture": if (cmd.ref) cueScripture(cmd.ref, cmd.versionId); break;
        case "selectPresentation":
          if (cmd.presentationId) {
            setMode("presentation");
            setPresentationCue({ presentationId: cmd.presentationId, nonce: Date.now() });
          }
          break;
        case "cueMedia":
          if (cmd.mediaId) {
            setMode("media");
            setMediaCue({ mediaId: cmd.mediaId, nonce: Date.now() });
          }
          break;
      }
    });
  }, []);

  /**
   * Leaving full-screen output puts the operator back where they were. Esc is
   * the reflex, but the browser also spends that press leaving fullscreen, so
   * the overlay closes on either the key or the fullscreenchange that follows
   * a swipe or an F11 - otherwise the words vanish and the controls stay
   * hidden behind a black rectangle.
   */
  const exitFullScreenOutput = useCallback(() => {
    setFullScreenOutput(false);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  }, []);

  // Leaving fullscreen by any other route - the swipe, F11, the browser's own
  // Esc - must take the overlay with it, or the operator is left staring at a
  // black rectangle with the controls hidden behind it.
  useEffect(() => {
    if (!fullScreenOutput) return;
    const onFsChange = () => {
      if (!document.fullscreenElement) setFullScreenOutput(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, [fullScreenOutput]);

  // The preview monitor renders the CUED slide (not yet live) with its theme.
  // A chosen camera/screen is cued here too rather than going straight out:
  // pointing a capture card at the congregation before checking the framing is
  // exactly the mistake the preview column exists to prevent.
  const previewState = useMemo<LiveState>(
    () => ({
      ...stageToState(stage.previewSlide, stage.previewSlide ? "live" : "idle", stageTheme),
      // With VLyrics on, Preview plays the song slide in its style too, so it
      // looks like what the screens will show: the piece that is on if it is
      // the live slide, its first piece otherwise.
      ...(vls.enabled && stage.previewSlide?.kind === "lyric"
        ? { vlPiece: stage.status === "live" && stage.slides[stage.liveIndex]?.slideId === stage.previewSlide.slideId ? stage.piece : 0 }
        : {}),
      capture: pendingCapture,
      rev: 0,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stage.previewSlide, stageTheme, pendingCapture, vls.enabled, stage.piece, stage.status, stage.liveIndex],
  );

  // A multiview window shows Preview too, so the cued slide is shared with
  // the other windows on this computer.
  useEffect(() => {
    publishPreview(previewState);
  }, [previewState]);

  /**
   * Sending live also commits whatever capture is cued, so one action moves
   * both the words and the video. Clearing `pendingCapture` afterwards keeps
   * the preview column showing what is cued NEXT, not what just went out.
   */
  /*
   * Words sent while a camera fills the screen.
   *
   * A capture on "Video only" hides the slide, so a verse or a lyric sent
   * then went out to nobody: the operator saw it go live and the screen
   * kept showing the camera. Ask instead how the words should sit with the
   * video - a lower third over it, beside it, or in its place - and do that.
   * Once it is a lower third or side by side the question does not come up
   * again; the words just change in it.
   */
  const [captureAsk, setCaptureAsk] = useState<{ run: () => void } | null>(null);
  const askBeforeCapture = useCallback((run: () => void) => {
    const c = liveBus().snapshot().capture;
    if (c && (c.layout ?? "full") === "full") setCaptureAsk({ run });
    else run();
  }, []);
  const answerCaptureAsk = useCallback(
    (choice: "overlay" | "pip" | "replace" | null) => {
      const ask = captureAsk;
      setCaptureAsk(null);
      if (!ask || !choice) return;
      const c = liveBus().snapshot().capture;
      if (c && choice === "replace") liveBus().setCapture(null);
      else if (c && choice !== "replace") {
        // The theme's lower-third design when it has one; otherwise the look
        // last set up in the capture picker.
        const byTheme = !c.ownLook && !!mainLooks?.[choice];
        const next: NonNullable<LiveCapture> = byTheme || c.ownLook
          ? { ...c, layout: choice }
          : { ...c, ...rememberedLook(choice), layout: choice, ownLook: true };
        if (choice === "overlay" && next.ownLook) next.overlayMode = "lower_third";
        liveBus().setCapture(next);
        captureList.remember(next);
      }
      ask.run();
    },
    [captureAsk, mainLooks],
  );

  /*
   * A picture or video from Media replaces the camera or link on air.
   *
   * A capture sits on top of the slide, so a picture sent while a YouTube link
   * filled the screen went out to nobody, and the link's sound played on.
   * Taking the capture off makes the picture show and the sound stop; it stays
   * in the Capture tab, and double-clicking it there puts it, and its sound,
   * straight back.
   */
  const parkedCaptureRef = useRef<LiveCapture>(null);
  const parkCapture = useCallback((): boolean => {
    const c = liveBus().snapshot().capture;
    if (!c) return false;
    parkedCaptureRef.current = c;
    liveBus().setCapture(null);
    return true;
  }, []);

  const sendLive = useCallback(() => {
    if (!pendingCapture && stage.previewSlide?.kind === "media") {
      parkCapture();
      stage.sendLive();
      return;
    }
    if (pendingCapture) {
      liveBus().setCapture(pendingCapture);
      setPendingCapture(null);
      if (stage.previewSlide) stage.sendLive();
      return;
    }
    // Only when there is one. With a capture cued and no song selected,
    // stage.sendLive() falls back to slide 0 of an empty deck, which publishes
    // a live state for a slide that does not exist.
    if (stage.previewSlide) askBeforeCapture(() => stage.sendLive());
  }, [pendingCapture, stage, askBeforeCapture, parkCapture]);

  // The remote's command listener is registered once, so it reads the current
  // handler through a ref rather than capturing a stale closure.
  const sendLiveRef = useRef(sendLive);
  sendLiveRef.current = sendLive;
  const askBeforeCaptureRef = useRef(askBeforeCapture);
  askBeforeCaptureRef.current = askBeforeCapture;

  // TAKE pressed in a multiview window: the same as this window's GO LIVE.
  useEffect(() => subscribeTake(() => sendLiveRef.current()), []);

  // Guards the first-run welcome dialog against answering itself before an
  // operator could have possibly read and clicked it - a real click always
  // takes a real human at least this long, so anything faster is a bug
  // (a stray event, a race) rather than a genuine choice, and one extra
  // render of the prompt is a far smaller cost than silently losing it.
  const welcomeShownAtRef = useRef<number | null>(null);
  if (settings?.firstRun && welcomeShownAtRef.current === null) welcomeShownAtRef.current = Date.now();

  // AI auto-follow - advances the LIVE slide by listening to the room. Manual
  // override always wins: it calls the same stage.goLive the operator uses.
  /* Declared ahead of its definition further down, so the auto-follow hook
     can reach it without reordering the page. */
  const cueScriptureRef = useRef<(ref: string, versionId?: string, live?: boolean) => void>(() => {});

  /*
   * The canon's book names, for hearing a scripture reference read aloud.
   *
   * Only passed when the operator has asked for it, because this is the one
   * part of Auto-Follow that changes WHAT is on the screen rather than which
   * slide of it - a mis-heard reference jumps the output to a passage nobody
   * asked for, which is a louder mistake than a slide advancing early.
   */
  const bibleManifest = useBibleManifest();
  const appMode = appModeOf(settings);
  // No Bible outside church, so there is nothing for spoken Scripture to land on.
  const followScripture = appMode.bible && (settings?.autoFollowScripture ?? false);
  const canonNames = useMemo(
    () => (followScripture ? (bibleManifest.data?.canon ?? []).map((b) => b.name.toLowerCase()) : undefined),
    [followScripture, bibleManifest.data],
  );

  /*
   * The passage the operator is already sitting in.
   *
   * A preacher names the book once - "turn to Romans chapter eight" - and
   * then walks it for twenty minutes saying only "verse nine", "and verse
   * ten", "look over at chapter nine". None of those say the book, so
   * without somewhere to carry it the screen follows the first reference and
   * then stops dead, which is exactly when a congregation most wants it.
   *
   * Read off the live slide's caption where there is one, falling back to
   * whatever chapter the Bible panel is showing. That is the same thing the
   * operator is looking at, which is the right thing for "verse nine" to
   * mean.
   */
  const showingCaption = useMemo(() => {
    const live = stage.status === "live" && stage.liveIndex >= 0 ? stage.slides[stage.liveIndex] : null;
    return (live?.kind === "bible" ? live.caption : null) ?? bibleSlides[0]?.caption ?? null;
  }, [stage.status, stage.liveIndex, stage.slides, bibleSlides]);
  // The chapter actually on air, for the careful-switching guard: with nothing
  // from the Bible live there is no chapter to protect from a passing mention.
  const liveChapter = useMemo(() => {
    const live = stage.status === "live" && stage.liveIndex >= 0 ? stage.slides[stage.liveIndex] : null;
    return live?.kind === "bible" ? contextFromCaption(live.caption) : null;
  }, [stage.status, stage.liveIndex, stage.slides]);
  const scriptureContext = useMemo(
    () => (followScripture ? contextFromCaption(showingCaption) : null),
    [followScripture, showingCaption],
  );
  /* The same thing as a reference to re-cue, for "...in the Message". */
  const scriptureContextRef = useRef<string | null>(null);
  scriptureContextRef.current = showingCaption;

  /*
   * Which version the Bible panel is currently showing.
   *
   * Taken off a slide id ("kjv-JHN-3-16") rather than lifted out of the
   * panel, because that string is already the authority on it everywhere
   * else in this file - the live history reads it the same way.
   */
  /*
   * The version the Bible panel opens on when nobody has chosen one: the first
   * English version, or the first enabled one - the same pick the panel makes.
   * Without it the quotation index below was only ever built after the Bible
   * tab had been opened once, because the panel was the only thing that knew
   * a version. An operator who starts on Lyrics, with a song up, never opened
   * it, so a quoted or paraphrased verse was never recognised from any other
   * tab. A reference read out still worked, which hid the problem.
   */
  const uiLang = useLanguage();
  const defaultBibleVersionId = useMemo(() => {
    const langs = (settings?.bibleLangs ?? {}) as Record<string, boolean>;
    const enabled = (bibleManifest.data?.versions ?? []).filter((x) => x.lang === "en" || langs[x.id] !== false);
    // The version last chosen in the Bible tab, while it is still turned on.
    const chosen = settings?.bibleVersionId;
    if (chosen && enabled.some((x) => x.id === chosen)) return chosen;
    return rankVersions(enabled, uiLang, resolveCountry(settings?.country))[0]?.id ?? null;
  }, [settings?.bibleLangs, settings?.bibleVersionId, settings?.country, uiLang, bibleManifest.data]);
  const bibleVersionId = useMemo(
    () => bibleSlides[0]?.slideId?.split("-")[0] ?? defaultBibleVersionId,
    [bibleSlides, defaultBibleVersionId],
  );

  /** Versions installed AND switched on, so naming a disabled one does nothing. */
  const enabledVersionIds = useMemo(() => {
    if (!appMode.bible || !(settings?.autoFollowVersionByVoice ?? false)) return undefined;
    const langs = (settings?.bibleLangs ?? {}) as Record<string, boolean>;
    return (bibleManifest.data?.versions ?? [])
      .filter((v) => v.lang === "en" || langs[v.id] !== false)
      .map((v) => v.id);
  }, [appMode.bible, settings?.autoFollowVersionByVoice, settings?.bibleLangs, bibleManifest.data]);

  /*
   * The indexed Bible behind "the preacher is quoting this".
   *
   * Prepared for whichever version is on screen, and only while the feature
   * is on - it is a whole translation held in memory, which is not a thing
   * to do on the chance that somebody might switch it on later.
   */
  const quotesOn = followScripture && (settings?.autoFollowQuotes ?? false);
  const verseCorpus = useVerseCorpus(bibleVersionId, quotesOn);
  const matchQuote = useCallback(
    (sentence: string) => {
      const corpus = verseCorpus.corpusRef.current;
      if (!corpus) return null;
      const hit = findQuotedVerse(sentence, corpus);
      return hit ? { query: quoteToQuery(hit), confidence: quoteConfidence(hit.words) } : null;
    },
    [verseCorpus.corpusRef],
  );

  // Paraphrase ranking over the same indexed Bible the quotation matcher uses,
  // so it rides on "Follow quoted scripture" rather than needing a switch of its own.
  const semantic = useSemanticIndex(verseCorpus.corpus, quotesOn && (settings?.autoFollowSemantic ?? false));
  const semanticQuery = semantic.query;
  const semanticReady = semantic.status === "ready";
  const rank = useCallback(
    (text: string) => {
      const corpus = verseCorpus.corpusRef.current;
      if (!corpus) return [];
      const lexical = rankVerses(text, corpus);
      // With the meaning model ready, its answer is folded in a moment later;
      // without it, the word matcher answers at once as before.
      if (!semanticReady) return lexical;
      return semanticQuery(text).then((hits) => mergeCandidates(lexical, hits, corpus));
    },
    [verseCorpus.corpusRef, semanticReady, semanticQuery],
  );

  // A phone as the room microphone. Read here, once, because both the listener
  // below and the Settings panel need the same connection - a second one would
  // make the phone send everything twice.
  const phoneMic = usePhoneMic(settings?.autoFollowPhoneMicRoom, settings?.autoFollowPhoneMic ?? false);
  // The mixer's meter, Test and Listen hear the phone through this.
  useEffect(() => {
    setPhoneMicStream(phoneMic.stream);
    return () => setPhoneMicStream(null);
  }, [phoneMic.stream]);

  // Defined further down, where the library data it searches is loaded.
  const runAppCommandRef = useRef<(c: AppCommand) => string | null>(() => null);
  const heardInPassingRef = useRef<(s: string) => string | null>(() => null);
  const stageStatusRef = useRef(stage.status);
  stageStatusRef.current = stage.status;
  // Finding the song being sung (defined below, where the song cue is).
  const songFeedRef = useRef<(t: string) => void>(() => {});
  const autopilotRef = useRef<AutopilotController | null>(null);
  const autoFollow = useAutoFollow({
    onSung: (t) => { songFeedRef.current(t); autopilotRef.current?.heard(t); },
    usePhoneMic: settings?.autoFollowPhoneMic ?? false,
    phoneStream: phoneMic.stream,
    slides: stage.slides,
    currentIndex: stage.liveIndex,
    // Through the camera question too: a line auto-follow sends while a
    // camera fills the screen would otherwise go out hidden behind it.
    // Only while something is live: with nothing up, auto-follow may still be
    // listening for the song finder, and must not put slides up by itself.
    onAdvanceTo: (i) => { if (stageStatusRef.current === "live") askBeforeCaptureRef.current(() => stage.goLive(i)); },
    switchCare: settings?.autoFollowSwitchCare ?? "careful",
    liveChapter,
    onAppCommand: (settings?.autoFollowAppCommands ?? true) ? (c) => runAppCommandRef.current(c) : undefined,
    onHeard: (settings?.autoFollowAppCommands ?? true) && (settings?.autoFollowFlyers ?? true) ? (s) => heardInPassingRef.current(s) : undefined,
    slideMode: (settings?.autoFollowSlides ?? true) && (stage.slides[stage.liveIndex]?.kind === "presentation" || (stage.liveIndex < 0 && mode === "presentation")),
    threshold: settings?.autoFollowThreshold ?? 0.34,
    lookahead: settings?.autoFollowLookahead ?? 3,
    inputDeviceId: settings?.audio?.inputDeviceId ?? null,
    noiseSuppression: settings?.audio?.noiseSuppression ?? false,
    echoCancellation: settings?.audio?.echoCancellation ?? false,
    engine: settings?.autoFollowEngine ?? "deepgram",
    localModel: settings?.autoFollowLocalModel ?? null,
    localModelHost: settings?.autoFollowModelHost ?? null,
    accentedEnglish: settings?.autoFollowAccentedEnglish ?? false,
    language: settings?.autoFollowLang ?? null,
    bookNames: canonNames,
    scriptureContext,
    // Into Preview by default: the operator presses GO LIVE, so a reference
    // heard wrongly costs a glance rather than the congregation's attention.
    // Settings → AI can hand that over when nobody is at the desk.
    // Where it goes was decided by the hook, per kind of detection, and is in
    // the log it keeps - so this just carries it out.
    onScripture: (query, versionId, info) => cueScriptureRef.current(query, versionId, info.live),
    scriptureLive: {
      reference: settings?.autoFollowScriptureLive ?? false,
      quoted: settings?.autoFollowQuoteLive ?? false,
      paraphrased: settings?.autoFollowParaphraseLive ?? false,
    },
    rankVerses: quotesOn ? rank : undefined,
    // A version named on its own re-cues whatever is already up in that
    // wording, rather than moving the passage.
    onVersion: (versionId) => {
      const showing = scriptureContextRef.current;
      if (showing) cueScriptureRef.current(showing, versionId, settings?.autoFollowScriptureLive ?? false);
    },
    versionIds: enabledVersionIds,
    matchQuote: quotesOn ? matchQuote : undefined,
  });
  const autoFollowOn = settings?.autoFollow ?? false;
  const autopilotListens = !!settings?.autopilot?.enabled;
  const micMuted = settings?.audio?.muted ?? false;

  /*
   * The song being sung, found by ear. A library song goes on the screen at
   * the line the singing has reached; one only found online waits for the
   * operator to say yes (SongFoundPrompt). Lyrics only: not while a deck,
   * a picture or a passage is up.
   */
  const findSongsOn = autoFollowOn && (settings?.autoFollowFindSongs ?? true) && allowedTabs.includes("lyrics");
  const liveKind = stage.status === "live" ? stage.slides[stage.liveIndex]?.kind : undefined;
  const liveSongId = liveKind === "lyric" ? selectedId : null;
  const [songFoundCue, setSongFoundCue] = useState<{ id: string; line: string } | null>(null);
  const songFinder = useSongFinder({
    enabled: findSongsOn && (liveKind === undefined || liveKind === "lyric"),
    online: settings?.autoFollowFindOnline ?? true,
    liveSongId,
    onFound: (f: FoundSong) => {
      setSongFoundCue({ id: f.id, line: f.line });
      setSelectedId(f.id);
      setMode("lyrics");
    },
  });
  songFeedRef.current = songFinder.feed;
  // Once the found song's slides are loaded, put the line being sung live.
  useEffect(() => {
    if (!songFoundCue || mode !== "lyrics" || selectedId !== songFoundCue.id) return;
    if (full.data?.song.id !== songFoundCue.id || !lyricStageSlides.length) return;
    const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const want = norm(songFoundCue.line);
    let i = lyricStageSlides.findIndex((sl) => sl.sourceLines.some((l) => norm(l) === want));
    if (i < 0) i = lyricStageSlides.findIndex((sl) => norm(sl.sourceLines.join(" ")).includes(want));
    if (i < 0) i = 0;
    setSongFoundCue(null);
    stage.goLive(i, lyricStageSlides[i]?.slideId ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songFoundCue, mode, selectedId, full.data, lyricStageSlides]);
  // Which recogniser is wanted. start() reads these when it runs, so a change
  // here has to restart a session that is already listening - otherwise
  // switching Deepgram -> Whisper in Settings leaves the old engine running
  // and scripture/lyric following appears not to change at all.
  const recogniserKey = [
    settings?.autoFollowEngine ?? "deepgram",
    settings?.autoFollowLocalModel ?? "",
    settings?.autoFollowModelHost ?? "",
    settings?.autoFollowAccentedEnglish ? "1" : "0",
    settings?.autoFollowLang ?? "",
    // The phone's audio arriving, dropping or coming back restarts listening on the new track.
    settings?.autoFollowPhoneMic ? `phone:${phoneMic.trackKey}` : "",
  ].join("|");
  useEffect(() => {
    // stop() first: start() on a running session would open a second one.
    autoFollow.stop();
    // Listening with nothing up too when the song finder is on, so a song can
    // be found as it starts. Never on a blanked screen: the operator hid it.
    // With autopilot on it listens all the time: its rules wait for words with anything (or nothing) on screen.
    const listen = stage.status === "live" || (findSongsOn && (stage.status === "idle" || stage.status === "clear")) || autopilotListens;
    if (autoFollowOn && listen && !micMuted) autoFollow.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFollowOn, stage.status === "live" || (findSongsOn && stage.status !== "blank") || autopilotListens, micMuted, recogniserKey]);

  // Recording the live output. Read through a ref in the key handler so the
  // shortcut always calls the current toggle without re-registering the
  // listener every tick of the elapsed-time counter.
  const recorder = useRecorder(settings?.audio?.inputDeviceId ?? null, micCleanupKey(settings?.audio));
  const streamer = useStreamer(settings?.audio?.inputDeviceId ?? null, settings?.online?.mode === "lower_third", micCleanupKey(settings?.audio), settings?.portrait?.width ?? null);
  // Going live to Instagram or TikTok: the Live view shows the upright picture too.
  const showUpright = liveShape.showUpright;
  useEffect(() => {
    if (streamer.status === "live" && streamer.upright) showUpright();
  }, [streamer.status, streamer.upright, showUpright]);

  // --- Autopilot: the operator's rules and schedule, done with nobody at the desk ---
  // What a deck cue is waiting for: the deck's slides to arrive, then the slide to go live.
  const deckLiveRef = useRef<{ slide: number; before: StageSlide[]; at: number } | null>(null);
  const flyerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runAutoAction = async (a: AutoAction): Promise<boolean> => {
    switch (a.kind) {
      case "media": {
        const m = (media.data ?? []).find((x) => x.id === a.mediaId);
        if (!m) return false;
        if (a.seconds) {
          // Over what is live, then back to it - the same as a flyer heard in passing.
          const tookCapture = parkCapture();
          stage.showOver({
            kind: "media", sourceLines: [], translationLines: [], caption: "", title: "",
            slideId: m.id, slideIndex: 0, slideCount: 1,
            background: { type: m.type === "video" ? "video" : "image", url: m.url, fit: resolveFit(m.fit, "slide"), loop: !!m.loop, muted: m.muted !== 0, colorFilter: m.colorFilter },
          });
          if (flyerTimerRef.current) clearTimeout(flyerTimerRef.current);
          flyerTimerRef.current = setTimeout(() => {
            stage.republish();
            if (tookCapture && parkedCaptureRef.current && !liveBus().snapshot().capture) liveBus().setCapture(parkedCaptureRef.current);
          }, a.seconds * 1000);
        } else {
          parkCapture();
          setMode("media");
          setMediaCue({ mediaId: m.id, nonce: Date.now(), live: true });
        }
        return true;
      }
      case "song":
        setSongFoundCue({ id: a.songId, line: "" });
        setSelectedId(a.songId);
        setMode("lyrics");
        return true;
      case "verse":
        if (!a.ref.trim()) return false;
        cueScripture(a.ref, undefined, true);
        return true;
      case "deck":
        deckLiveRef.current = { slide: Math.max(0, (a.slide ?? 1) - 1), before: presentationSlides, at: Date.now() };
        setMode("presentation");
        setPresentationCue({ presentationId: a.deckId, nonce: Date.now() });
        return true;
      case "next-slide":
        stage.next();
        return true;
      case "camera": {
        if (!a.sourceId) return false;
        const look = a.layout === "full" ? {} : rememberedLook(a.layout);
        liveBus().setCapture({ sourceId: a.sourceId, name: a.name, kind: "camera", layout: a.layout, ...look } as LiveCapture);
        return true;
      }
      case "camera-off":
        liveBus().setCapture(null);
        return true;
      case "clear":
        stage.clear();
        return true;
      case "blank":
        stage.blank();
        return true;
      case "timer": {
        const t: ServiceTimer = { ...DEFAULT_TIMER, ...(settings?.timer ?? {}), enabled: true, mode: "countdown", durationSec: a.minutes * 60, label: a.label ?? settings?.timer?.label ?? "" };
        patchSettings({ timer: startedTimer(t, Date.now()) });
        return true;
      }
      case "stream":
        if (a.on && streamer.status !== "live" && streamer.status !== "starting") await streamer.start();
        if (!a.on && streamer.status !== "idle") streamer.stop();
        return true;
      case "record":
        if (a.on && recorder.status !== "recording") await recorder.start();
        if (!a.on && recorder.status === "recording") recorder.stop();
        return true;
    }
  };
  const runAutoActionRef = useRef(runAutoAction);
  runAutoActionRef.current = runAutoAction;
  // A deck the autopilot opened: its slide goes live once its slides are here.
  useEffect(() => {
    const d = deckLiveRef.current;
    if (!d || mode !== "presentation") return;
    const fresh = presentationSlides.length > 0 && presentationSlides !== d.before;
    if (!fresh && Date.now() - d.at < 1500) {
      // The same deck already open sends no new slides; try again shortly.
      const t = setTimeout(() => setPresentationSlides((x) => [...x]), 1600);
      return () => clearTimeout(t);
    }
    if (!presentationSlides.length) return;
    deckLiveRef.current = null;
    const i = Math.min(d.slide, presentationSlides.length - 1);
    stage.goLive(i, presentationSlides[i]?.slideId ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentationSlides, mode]);
  const autopilot = useAutopilot({
    raw: settings?.autopilot,
    live: liveState,
    run: (a) => runAutoActionRef.current(a),
    // The passage asked for ("John 3:16-18") is over once a slide holding its last verse has been read.
    passageEnd: (live) => {
      const verses = live.bibleRef?.verses ?? [];
      const cue = bibleCueRef.current;
      const ref = cue && bibleManifest.data ? parseReference(cue.ref, bibleManifest.data) : null;
      if (!ref || !verses.length || !live.bibleRef || ref.code !== live.bibleRef.code || ref.chapter !== live.bibleRef.chapter) return true;
      return Math.max(...verses) >= (ref.endVerse ?? ref.verse);
    },
    nextVerse: () => {
      // One slide of a longer reading was read: on to the next, unless something already moved it.
      const was = stageRef.current.liveIndex;
      setTimeout(() => {
        if (stageRef.current.status === "live" && stageRef.current.liveIndex === was && stageRef.current.slides[was]?.kind === "bible") stageRef.current.next();
      }, 400);
    },
  });
  autopilotRef.current = autopilot;
  // Tests have no microphone: in development they can hand autopilot words directly.
  if (import.meta.env.DEV) (window as unknown as { __autopilot?: AutopilotController }).__autopilot = autopilot;
  const saveAutopilot = (c: AutopilotConfig) => patchSettings({ autopilot: c });
  const streamConfig = useStreamConfig();
  const streamTargets = readyDestinations(streamConfig).length;
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  // --- Keyboard control (ProPresenter-style: preview then send) ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      /*
       * Typing must never drive the service - except for the arrows, which
       * drive it whenever they would otherwise do nothing where the caret is.
       *
       * The search and reference boxes keep focus after they have been used:
       * the Bible box deliberately, because Enter again is what sends the
       * verse live, and the song search simply because the operator clicked
       * back into it. An operator reaching for the arrows then found the
       * service would not move until they clicked somewhere else first,
       * which is not obvious and is an odd thing to have to do mid-service.
       *
       * Up and Down, and a clicker's PageUp/PageDown, never do anything
       * useful in a one-line box - Up and Down only jump the caret to the
       * start or end of what is already typed - so they always come through.
       *
       * Left and Right have to share with the caret, so they come through
       * only when the caret has nowhere left to go: Right at the end of the
       * text, Left at the start, either of them in an empty box, and neither
       * while part of the text is selected. Typing "Abide" leaves the caret
       * at the end, which is the state the box is in once the operator has
       * finished with it, so Right advances the service - but Left still
       * walks back into the word to fix a typo, and so does Right once it is
       * in there.
       *
       * Everything else still belongs to the box, so the spaces in
       * "john 3 16" type a space rather than blanking the screen. A textarea
       * is excluded entirely because Up and Down walk its lines, a select
       * because they change the chosen option, and any input that is not a
       * text box - a slider, a number, a date - because they adjust its
       * value.
       */
      const inputType =
        tag === "INPUT" ? ((e.target as HTMLInputElement).type || "text").toLowerCase() : "";
      const inTextBox = ["text", "search", "url", "tel", "password"].includes(inputType);
      const caretStuck = (towards: "start" | "end"): boolean => {
        const el = e.target as HTMLInputElement;
        try {
          const { selectionStart: from, selectionEnd: to, value } = el;
          if (from === null || to === null || from !== to) return false;
          return towards === "start" ? from === 0 : from === value.length;
        } catch {
          // Some input types refuse to report a selection at all; treat that
          // as "the caret might still move" and leave the key to the box.
          return false;
        }
      };
      const passesThrough =
        inTextBox &&
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "PageUp" ||
          e.key === "PageDown" ||
          (e.key === "ArrowLeft" && caretStuck("start")) ||
          (e.key === "ArrowRight" && caretStuck("end")));
      if (tag === "TEXTAREA" || tag === "SELECT") return;
      if (tag === "INPUT" && !passesThrough) return;
      if (editorOpen || importOpen || settingsOpen || translateOpen || screenMenu) return;
      if (mediaOpen || captureOpen || captureAsk) return;
      // Anything else drawn over the operator screen - the deck editor, the
      // welcome and update prompts, and whatever panel is added next - is
      // covered by its aria-modal marker instead of another flag in this list.
      // Without it, Escape pressed inside the deck editor cleared the live
      // output while the editor stayed open. See hooks/use-dialog.ts.
      if (isModalOpen()) return;
      // Escape is bound to Clear, and in full-screen output the operator means
      // "give me the controls back" - wiping the screen on the way out is the
      // opposite of that. Handled here rather than in a second listener,
      // because preventDefault does not stop another window keydown handler:
      // both would run, and the output would clear anyway.
      //
      // Only Escape is intercepted. A laptop driving the projector it is
      // plugged into is the reason this mode exists on a keyboard at all, so
      // next/prev/blank must keep working while the output is full screen.
      if (fullScreenOutput && e.key === "Escape") {
        e.preventDefault();
        exitFullScreenOutput();
        return;
      }
      // Same for the multiview over this window: Esc closes it, and never
      // clears the screen on the way.
      if (multiviewOpen && e.key === "Escape") {
        e.preventDefault();
        setMultiviewOpen(false);
        return;
      }
      const action = matchAction(e, shortcutMap);
      if (!action) return;
      // "Take" belongs to the multiview; with none open the key stays a plain key.
      if (action === "take" && !multiviewOpen) return;
      // Switching the multiview's layout is done by the multiview itself.
      if (action === "mviewLayout" || action === "mviewNext" || action === "mviewPrev") return;
      e.preventDefault();
      if (action === "next") advanceNext();
      else if (action === "prev") advancePrev();
      else if (action === "goLive" || action === "take") sendLive();
      else if (action === "blank") stage.blank();
      else if (action === "clear") stage.clear();
      else if (action === "projector") projector.toggle();
      else if (action === "record") recorderRef.current.toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, editorOpen, importOpen, settingsOpen, translateOpen, screenMenu, mediaOpen, captureOpen, captureAsk, shortcutMap, projector, fullScreenOutput, exitFullScreenOutput, multiviewOpen]);

  // Close the preview/live right-click menu on outside click or Escape.
  useEffect(() => {
    if (!screenMenu) return;
    const close = () => setScreenMenu(null);
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };

    // The pointer listeners are attached on the next tick, not immediately.
    // This effect runs as a result of the very right-click that opened the
    // menu, and that event is still on its way up to window - registering
    // synchronously means the opening click also closes it, so the menu never
    // appears at all. Escape has no such problem and is bound straight away.
    const armed = setTimeout(() => {
      window.addEventListener("click", close);
      window.addEventListener("contextmenu", close);
    }, 0);
    window.addEventListener("keydown", onEsc);

    return () => {
      clearTimeout(armed);
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
      window.removeEventListener("keydown", onEsc);
    };
  }, [screenMenu]);

  const patchSettings = (patch: Partial<AppSettings>) => {
    if (!settings) return;
    updateSettings.mutate({ ...settings, ...patch });
  };
  // Preview / Program chosen in a multiview: the same side becomes the active one here.
  const patchSettingsRef = useRef(patchSettings);
  patchSettingsRef.current = patchSettings;
  useEffect(() => subscribeSide((side) => patchSettingsRef.current({ advanceGoesLive: side === "live" })), []);

  // --- Service plan cueing: load an item into the correct tab, ready to send ---
  const cueSong = useCallback((songId: string) => {
    setSelectedId(songId);
    setMode("lyrics");
  }, []);
  const cueScripture = useCallback((ref: string, versionId?: string, live?: boolean) => {
    setMode("bible");
    setBibleCue({ ref, versionId, nonce: Date.now(), live });
  }, []);
  cueScriptureRef.current = cueScripture;

  // --- Voice commands for the app: "go to the Bible tab", "look for Amazing Grace" ---
  const allSongsForVoice = useSongList("");
  const presentationsForVoice = usePresentationList();
  const tabLabel: Record<OperatorMode, string> = {
    lyrics: "Lyrics", bible: "Bible", presentation: "Presentations", media: "Media", visuals: "Visuals", plans: "Service plan", history: "History",
  };
  // Read the words off pictures in the background so "look for the welcome flyer" can find one by what it says.
  const voiceOn = settings?.autoFollowAppCommands ?? true;
  const imageKey = (media.data ?? []).filter((x) => x.type === "image").map((x) => x.id).join(",");
  useEffect(() => {
    if (!voiceOn || !imageKey) return;
    const t = setTimeout(() => {
      void indexImages((media.data ?? []).filter((x) => x.type === "image").map((x) => ({ id: x.id, url: x.url })));
    }, 8000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceOn, imageKey]);
  // Opt-in: a vision AI describes pictures that have no words on them.
  const visionOn = voiceOn && !!settings?.visionSearch && !!settings?.anthropicApiKey;
  useEffect(() => {
    if (!visionOn || !imageKey) return;
    const t = setTimeout(() => {
      void describeImages((media.data ?? []).filter((x) => x.type === "image").map((x) => ({ id: x.id, url: x.url })));
    }, 12000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visionOn, imageKey]);
  // The pictures a presentation's slides are made of (imported decks are all
  // pictures), read and described the same way, so "display welcome to church"
  // finds the slide by the words on it.
  const slidePics = presentationSlides.map((s) => (s.background?.type === "image" ? s.background.url : null));
  const slidePicKey = slidePics.filter(Boolean).join(",");
  useEffect(() => {
    if (!voiceOn || !slidePicKey) return;
    const pics = [...new Set(slidePics.filter((u): u is string => !!u))].map((url) => ({ id: `slide:${url}`, url }));
    const t = setTimeout(() => {
      void indexImages(pics, { max: 80 }).then(() => (visionOn ? describeImages(pics, { max: 80 }) : undefined));
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceOn, visionOn, slidePicKey]);
  const runAppCommand = (cmd: AppCommand): string | null => {
    if (cmd.kind === "tab") {
      if (!allowedTabs.includes(cmd.tab)) return null;
      if (cmd.tab === mode) return null;
      setMode(cmd.tab);
      return `${tabLabel[cmd.tab]} tab`;
    }
    // In an open presentation, a slide of it said by what it says (or what its picture shows) first.
    if (mode === "presentation" && presentationSlides.length && (!cmd.hint || cmd.hint === "presentation" || cmd.hint === "media")) {
      const i = bestByText(
        presentationSlides.map((s, idx) => {
          const pic = s.background?.type === "image" ? mediaTextOf(`slide:${s.background.url}`) : "";
          return { t: idx, text: `${s.sourceLines.join(" ")} ${pic}` };
        }),
        cmd.query,
      );
      if (i != null) {
        if (cmd.live) askBeforeCapture(() => stage.goLive(i));
        else stage.preview(i);
        return `Slide ${i + 1}${cmd.live ? " on screen" : ""}`;
      }
    }
    // Look for something: the tab it was named for (or the one open) first, then the rest.
    // "Look for" lands in Preview; "display ..." / "... on the screen" goes live.
    const order: AppTab[] = [cmd.hint ?? mode, "lyrics", "presentation", "media", "bible"].filter(
      (t, i, a) => a.indexOf(t as AppTab) === i,
    ) as AppTab[];
    for (const tab of order) {
      if (!allowedTabs.includes(tab)) continue;
      if (cmd.hint && tab !== cmd.hint) continue;
      if (tab === "lyrics") {
        const song = bestByName(allSongsForVoice.data ?? [], (x) => x.title, cmd.query);
        if (song) { cueSong(song.id); return `Song: ${song.title}`; }
      } else if (tab === "presentation") {
        const deck = bestByName(presentationsForVoice.data ?? [], (x) => x.title, cmd.query);
        if (deck) {
          setMode("presentation");
          setPresentationCue({ presentationId: deck.id, nonce: Date.now() });
          return `Presentation: ${deck.title}`;
        }
      } else if (tab === "media") {
        const pics = (media.data ?? []).filter((x) => x.type === "image" || x.type === "video");
        const item =
          bestByName(pics, (x) => x.name ? fileWords(x.name) : fileWords(x.uri), cmd.query) ??
          bestByText(pics.map((t) => ({ t, text: mediaTextOf(t.id) })), cmd.query);
        if (item) {
          setMode("media");
          setMediaCue({ mediaId: item.id, nonce: Date.now(), live: cmd.live });
          return `Media: ${fileWords(item.name ?? item.uri)}${cmd.live ? " on screen" : ""}`;
        }
      } else if (tab === "bible") {
        // Only something that looks like a reference ("john 3 16"); the Bible tab says if it is not one.
        if (/\d/.test(cmd.query) && (cmd.hint === "bible" || mode === "bible")) {
          cueScripture(cmd.query);
          return `Verse: ${cmd.query}`;
        }
      }
    }
    return null;
  };
  runAppCommandRef.current = runAppCommand;

  /*
   * A flyer mentioned in passing ("next week is our Night of Glory") goes on
   * the screens over whatever is live, and comes off by itself once nothing
   * about it has been said for a while. The live slide underneath never
   * changes, so taking it off puts back exactly what was there; a button the
   * operator presses meanwhile takes over and the flyer is forgotten.
   */
  const flyerRef = useRef<{ id: string; run: string[]; shownAt: number; lastMention: number; live: string; capture?: boolean } | null>(null);
  const liveKey = `${stage.status}:${stage.liveIndex}:${stage.status === "live" ? stage.slides[stage.liveIndex]?.slideId ?? "" : ""}`;
  useEffect(() => {
    const f = flyerRef.current;
    if (f && f.live !== liveKey) flyerRef.current = null;
  }, [liveKey]);
  useEffect(() => {
    const timer = setInterval(() => {
      const f = flyerRef.current;
      if (!f || !timeToReturn(Date.now(), f.shownAt, f.lastMention)) return;
      flyerRef.current = null;
      stage.republish();
      // The camera or link the flyer took off comes back with it.
      if (f.capture && parkedCaptureRef.current && !liveBus().snapshot().capture) liveBus().setCapture(parkedCaptureRef.current);
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  heardInPassingRef.current = (sentence: string): string | null => {
    const now = Date.now();
    const f = flyerRef.current;
    if (f && stillMentioned(sentence, f.run)) f.lastMention = now;
    const pics = (media.data ?? []).filter((x) => x.type === "image" || x.type === "video");
    const hit = findMentioned(
      sentence,
      pics.map((t) => ({ t, text: `${ocrTextOf(t.id)} ${fileWords(t.name ?? t.uri)}` })),
    );
    if (!hit || hit.t.id === f?.id) return null;
    // What the operator put up by hand stays: the same picture already live is not news.
    if (stage.status === "live" && stage.slides[stage.liveIndex]?.slideId === hit.t.id) return null;
    const m = hit.t;
    const tookCapture = f?.capture || parkCapture();
    stage.showOver({
      kind: "media",
      sourceLines: [],
      translationLines: [],
      caption: "",
      title: "",
      slideId: m.id,
      slideIndex: 0,
      slideCount: 1,
      background: {
        type: m.type === "video" ? "video" : "image",
        url: m.url,
        fit: resolveFit(m.fit, "slide"),
        loop: !!m.loop,
        muted: m.muted !== 0,
        colorFilter: m.colorFilter,
      },
    });
    flyerRef.current = { id: m.id, run: hit.run, shownAt: now, lastMention: now, live: liveKey, capture: tookCapture };
    return `${fileWords(m.name ?? m.uri)} on screen`;
  };

  // --- Live history: every song / passage that reaches the live output ---
  const [history, setHistory] = useState<LiveHistoryEntry[]>(() => loadHistory());
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  useEffect(() => {
    if (stage.status !== "live" || stage.liveIndex < 0) return;
    const s = stage.slides[stage.liveIndex];
    if (!s) return;
    if (s.kind === "lyric") {
      const songId = selectedIdRef.current;
      if (!songId || !s.title) return;
      setHistory((h) => recordHistory(h, { kind: "lyric", title: s.title, caption: "", songId }));
    } else {
      // slideId is `${versionId}-${bookCode}-${chapter}-${verse}`
      const versionId = s.slideId?.split("-")[0];
      if (!s.caption) return;
      setHistory((h) =>
        recordHistory(h, { kind: "bible", title: s.title, caption: s.caption, ref: s.caption, versionId }),
      );
    }
  }, [stage.status, stage.liveIndex, stage.slides]);

  const recallHistory = useCallback(
    (e: LiveHistoryEntry) => {
      if (e.kind === "lyric" && e.songId) cueSong(e.songId);
      else if (e.kind === "bible" && e.ref) cueScripture(e.ref, e.versionId);
    },
    [cueSong, cueScripture],
  );

  const deleteSong = async (id: string) => {
    await api.songs[":id"].$delete({ param: { id } });
    if (selectedId === id) setSelectedId(null);
    qc.invalidateQueries({ queryKey: ["songs"] });
  };

  const saveArrangement = useCallback(
    async (ids: string[]) => {
      if (!selectedId) return;
      await api.songs[":id"].arrangement.$put({ param: { id: selectedId }, json: { sectionIds: ids } });
    },
    [selectedId],
  );

  // section repeat / remove from arrangement
  const repeatSection = (idx: number) => {
    setOrder((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, prev[idx]);
      saveArrangement(next);
      return next;
    });
  };
  const removeFromArrangement = (idx: number) => {
    setOrder((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      saveArrangement(next);
      return next;
    });
  };
  const moveInArrangement = (idx: number, dir: -1 | 1) => {
    setOrder((prev) => {
      const j = idx + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[j]] = [next[j], next[idx]];
      saveArrangement(next);
      return next;
    });
  };

  /*
   * The operator screen comes in two shapes, and the pieces below are the
   * same JSX in both - only their arrangement differs. Hoisting them out of
   * the return is what makes that possible: each one closes over the state it
   * needs, so neither layout has to thread forty props through a wrapper.
   *
   *   vifug     - library | slides | live rail, three columns across.
   *   broadcast - Preview and Live across the top at full size, then the same
   *               three panes as docks underneath.
   */

  /* LEFT: the song library, which belongs to Lyrics only. Every other mode
     carries its own list (decks, media, plans, history), so leaving this
     mounted showed songs you cannot use and stole 288px from the panel that
     actually needed the room. */
  const libraryPane = mode !== "lyrics" ? null : (
    <aside
      aria-label={tr("Song library")}
      className={`flex w-full shrink-0 flex-col bg-[var(--v-surface)] ${
        layout === "broadcast"
          ? "min-h-0 flex-1"
          : "max-h-[45vh] border-b border-[var(--v-border)] lg:max-h-none lg:w-[var(--pane-w)] lg:border-b-0"
      }`}
      style={layout === "broadcast" ? undefined : ({ "--pane-w": `${vifugLibraryPx}px` } as CSSProperties)}
    >
      <div className="border-b border-[var(--v-border)] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v-text-faint)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("Search library…")}
            aria-label={tr("Search library…")}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] py-2 pl-8 pr-3 text-sm outline-none focus:border-[var(--v-accent)] focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]/40"
          />
        </div>
        <div className="mt-2 flex gap-2">
          <VButton variant="subtle" size="sm" className="flex-1" onClick={() => setEditorOpen("new")}>
            <Plus className="h-4 w-4" /> {tr("New")}
          </VButton>
          <VButton variant="subtle" size="sm" className="flex-1" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" /> {tr("Import")}
          </VButton>
        </div>
      </div>

      <div className="v-scroll min-h-0 flex-1 overflow-y-auto p-2">
        {songs.isLoading && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--v-text-faint)]">
            <Spinner /> Loading…
          </div>
        )}
        {songs.isError && (
          /**
           * An unreachable API used to render as an empty library: no
           * songs, no error, nothing to distinguish a broken deployment
           * from a church that has not added any yet. Every other panel
           * fails the same way, so this says it once, where the operator
           * is already looking.
           */
          <div
            role="alert"
            className="m-2 rounded-md border border-[var(--v-live)]/40 bg-[var(--v-live-soft)] px-3 py-2.5 text-[12px] text-[var(--v-live)]"
          >
            <p className="font-semibold">Can&apos;t reach the server</p>
            <p className="mt-1 text-[var(--v-text-dim)]">
              {(songs.error as Error)?.message ?? "The request failed."} The library, media
              and settings all need it, so they will stay empty until it responds.
            </p>
            <button
              onClick={() => void songs.refetch()}
              className="mt-2 rounded border border-[var(--v-border)] px-2 py-1 text-[11px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"
            >
              Try again
            </button>
          </div>
        )}
        {!songs.isError && songs.data?.length === 0 && (
          <div className="px-3 py-8 text-center">
            <p className="text-sm text-[var(--v-text-dim)]">
              {search.trim() ? `No songs match "${search.trim()}".` : "Your library is empty."}
            </p>
            <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
              {search.trim() ? "Try fewer words, or part of the first line." : "Use New to type a song in, or Import to bring songs over."}
            </p>
          </div>
        )}
        <ul className="space-y-0.5">
          {songs.data?.map((s) => (
            <SongRow
              key={s.id}
              song={s}
              active={s.id === selectedId}
              onSelect={() => setSelectedId(s.id)}
              onDelete={() => deleteSong(s.id)}
            />
          ))}
        </ul>
      </div>
      {/* This counts what is ON SCREEN, which is the whole library only when
          nothing is typed in the search box. Saying "3 songs in library" to
          someone who has just searched for "grace" is simply false - and it
          said "1 songs" either way. */}
      <div className="border-t border-[var(--v-border)] px-3 py-2 text-[12px] text-[var(--v-text-faint)]">
        {(() => {
          const n = songs.data?.length ?? 0;
          if (search.trim()) return n === 1 ? tr("1 song found") : tr("{n} songs found", { n });
          return n === 1 ? tr("1 song in library") : tr("{n} songs in library", { n });
        })()}
      </div>
    </aside>
  );

  /* CENTRE: arrangement / slide grid, or whichever panel the active tab owns
     - the tabs themselves live in the top bar. */
  const centerPanel = (
    <main
      className={`flex min-w-0 flex-1 flex-col ${
        layout === "broadcast" ? "min-h-0" : "min-h-[60vh] lg:min-h-0"
      }`}
    >
      {mode === "visuals" ? (
        <VisualsPanel onOpenSettings={() => { setSettingsSection("visuals"); setSettingsOpen(true); }} />
      ) : mode === "history" ? (
        <HistoryPanel entries={history} onRecall={recallHistory} onClear={() => setHistory(clearHistory())} />
      ) : mode === "plans" ? (
        <PlansPanel onCueSong={cueSong} onCueScripture={cueScripture} />
      ) : mode === "bible" ? (
        <BiblePanel
          onSlidesChange={setBibleSlides}
          onPreview={(i, id) => stage.preview(i, id)}
          onSendLive={(i, id) => askBeforeCapture(() => stage.goLive(i, id))}
          previewId={stage.previewSlide?.slideId ?? null}
          liveId={stage.status === "live" && stage.liveIndex >= 0 ? stage.slides[stage.liveIndex]?.slideId ?? null : null}
          langs={settings?.bibleLangs ?? {}}
          cue={bibleCue}
        />
      ) : mode === "presentation" ? (
        <PresentationsPanel
          onSlidesChange={setPresentationSlides}
          onPreview={(i) => stage.preview(i)}
          onSendLive={(i) => askBeforeCapture(() => stage.goLive(i))}
          previewId={stage.previewSlide?.slideId ?? null}
          liveId={stage.status === "live" && stage.liveIndex >= 0 ? stage.slides[stage.liveIndex]?.slideId ?? null : null}
          cue={presentationCue}
          screens={settings?.screens ?? []}
          onSendToScreen={(i, screenId) => stage.sendToScreen(screenId, i)}
          onClearScreen={(screenId) => stage.setScreenStatus(screenId, "clear")}
        />
      ) : mode === "media" ? (
        <MediaPanel
          onSlidesChange={setMediaSlides}
          onPreview={(i) => stage.preview(i)}
          onSendLive={(i) => {
            parkCapture();
            stage.goLive(i);
          }}
          previewId={stage.previewSlide?.slideId ?? null}
          liveId={stage.status === "live" && stage.liveIndex >= 0 ? stage.slides[stage.liveIndex]?.slideId ?? null : null}
          pendingCapture={pendingCapture}
          onCueCapture={setPendingCapture}
          cue={mediaCue}
          screens={settings?.screens ?? []}
          onSendToScreen={(i, screenId) => stage.sendToScreen(screenId, i)}
          onClearScreen={(screenId) => stage.setScreenStatus(screenId, "clear")}
        />
      ) : (
        <>
          {!selectedId && <EmptyState />}
          {selectedId && full.isLoading && (
            <div className="flex flex-1 items-center justify-center gap-2 text-[var(--v-text-faint)]">
              <Spinner /> Loading song…
            </div>
          )}
          {selectedId && full.data && (
            <>
              {/* The title keeps at least 10rem; below that the buttons drop to a
                  second line instead of squeezing the song name to one letter. */}
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--v-border)] px-5 py-3">
                <div className="min-w-0 flex-1 basis-40">
                  <h1 className="truncate font-display text-lg font-semibold">{full.data.song.title}</h1>
                  <p className="truncate text-xs text-[var(--v-text-faint)]">
                    {full.data.song.authors ? (JSON.parse(full.data.song.authors) as string[]).join(", ") : "-"}
                    {full.data.song.ccliNumber ? ` · CCLI ${full.data.song.ccliNumber}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <VButton variant="subtle" size="sm" onClick={() => setTranslateOpen(true)}>
                    <Languages className="h-4 w-4" /> Translate
                  </VButton>
                  <VButton variant="subtle" size="sm" onClick={() => setEditorOpen("edit")}>
                    <Pencil className="h-4 w-4" /> Edit
                  </VButton>
                </div>
              </div>

              <div className="v-scroll min-h-0 flex-1 overflow-y-auto p-5">
                <SlideGrid
                  slides={lyricStageSlides}
                  stage={stage}
                  order={order}
                  onRepeat={repeatSection}
                  onRemove={removeFromArrangement}
                  onMove={moveInArrangement}
                  onGoLive={(i) => askBeforeCapture(() => stage.goLive(i))}
                  song={full.data}
                  rawSlides={ctrl.slides}
                />
              </div>
            </>
          )}
        </>
      )}
    </main>
  );

  /* The two screens an operator actually watches. In the vifug shape they sit
     at the top of the right rail; in the broadcast shape they ARE the top of
     the screen, which is the whole point of that shape. */
  const stageScreens = (
    <>
    <div className="grid grid-cols-2 gap-3">
      {/* PREVIEW (cue next) */}
      <div className="flex flex-col">
        <div className="flex h-7 items-center justify-between rounded-t-lg border-2 border-b-0 border-[var(--v-accent)]/50 bg-[var(--v-accent-soft)] px-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--v-accent)]">
            <Eye className="h-3.5 w-3.5" /> {tr("Preview")}
          </span>
          <span className="flex items-center gap-2 text-[11px] text-[var(--v-text-faint)]">
            {tr(mode === "bible" ? "Scripture" : mode === "presentation" ? "Slides" : mode === "media" ? "Media" : "Lyrics")}
            <SendToMultiview
              compact
              disabled={!pendingCapture && !stage.previewSlide}
              item={() =>
                pendingCapture
                  ? { kind: "capture", label: pendingCapture.name, sourceId: pendingCapture.sourceId }
                  : stage.previewSlide
                    ? { kind: "pin", label: previewLabel(previewState), state: { ...previewState, capture: null } }
                    : null
              }
            />
          </span>
        </div>
        <div
          className="relative aspect-video w-full overflow-hidden rounded-b-lg border-2 border-[var(--v-accent)]/50"
          style={{ background: "#000" }}
          onContextMenu={(e) => { e.preventDefault(); setScreenMenu({ x: e.clientX, y: e.clientY }); }}
        >
          <CaptureStage state={previewState} scale />
          {pendingCapture && (
            /* Un-cueing lived only in Media -> Capture, three clicks
               away from the pane the operator is staring at, so a
               source picked by mistake read as stuck in Preview with
               no way out. The control belongs on the thing it acts on. */
            <button
              onClick={() => setPendingCapture(null)}
              title={`Remove ${pendingCapture.name} from preview`}
              aria-label={`Remove ${pendingCapture.name} from preview`}
              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md border border-white/25 bg-black/65 text-white backdrop-blur transition-colors hover:bg-black/85"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* LIVE (on air) */}
      <div className="flex flex-col">
        {/* The LIVE label used to be the faintest thing in this row,
            which read as less important than the Preview beside it -
            backwards, for the one column a congregation can see. It
            now goes red with a lit dot while something is actually
            on screen, and stays quiet when nothing is. */}
        <div
          className={`flex h-7 items-center justify-between rounded-t-lg border-2 border-b-0 px-2 ${
            liveState.status === "live"
              ? "border-[var(--v-live)] bg-[var(--v-live)] [&_span]:!text-white"
              : "border-[var(--v-border)] bg-[var(--v-surface-3)]"
          }`}
        >
          <span
            className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${
              liveState.status === "live" ? "text-[var(--v-live)]" : "text-[var(--v-text-faint)]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                liveState.status === "live"
                  ? "bg-[var(--v-live)] shadow-[0_0_6px_var(--v-live)]"
                  : "bg-[var(--v-border)]"
              }`}
            />
            {tr("Live")}
          </span>
          {/* Only when it is NOT live.
              The label to the left of this already goes red with a lit
              dot the moment something is on air, and the thumbnail
              below it pulses red too - so a pill that also read LIVE
              was the same fact stated twice, side by side, in the one
              place an operator glances at under pressure. Blank and
              Idle were worth a pill because the label cannot say them:
              grey "Live" does not distinguish "nothing cued" from
              "deliberately blanked mid-sermon". Idle is now said only in
              the status bar, so only Blank gets a pill here. */}
          <span className="flex items-center gap-1.5">
            <LiveShapeSwitch shape={liveShape.shape} onPick={liveShape.pick} />
            {liveState.status === "blank" && <StatusPill status={liveState.status} />}
          </span>
        </div>
        <div
          className={`relative overflow-hidden rounded-b-lg border-2 ${
            // The box takes the shape of the picture it shows: upright for 9:16.
            liveShape.shape === "tall" || (liveShape.shape === "both" && liveShape.swapped)
              ? "mx-auto aspect-[9/16] w-[56%] max-w-full"
              : "aspect-video w-full"
          } ${
            liveState.status === "live"
              ? "v-live-pulse border-[var(--v-live)]"
              : "border-[var(--v-border)]"
          }`}
          style={{ background: "#000" }}
          onContextMenu={(e) => { e.preventDefault(); setScreenMenu({ x: e.clientX, y: e.clientY }); }}
        >
          {/*
            * The live thumbnail is a real output, not a preview: with
            * no projector window and no full-screen output open, it is
            * the only thing playing, so a video cued with sound has to
            * be heard from here. When one of those IS open, that
            * surface has the sound and this one stays quiet - the same
            * clip out of two windows a few frames apart is an echo.
            */}
          <LiveShapeView
            shape={liveShape.shape}
            swapped={liveShape.swapped}
            onSwap={liveShape.swap}
            wide={
              <>
                {/* With the main screen's visuals, as the projector draws them. */}
                <ScreenPicture
                  state={liveState}
                  screenId={MAIN_SCREEN}
                  scale
                  playAudio={!projector.open && !outputElsewhere && !fullScreenOutput}
                />
                {/* The timer as the projector draws it. Without this the
                    operator ticks "Main screen" and nothing here changes,
                    which reads as a setting that did not take - and the only
                    way to check was to walk round to the projector. */}
                <div style={{ position: "absolute", inset: 0, containerType: "size", pointerEvents: "none" }}>
                  <TimerOverlay timer={settings?.timer} screen="live" scale />
                </div>
              </>
            }
          />
          {liveState.capture && (
            /* Same reasoning on air, where it matters more: Clear and
               Blank deliberately leave a capture running - a slide
               going live must not knock the camera off - so without
               this the only stop button was inside the Media panel. */
            <button
              onClick={() => liveBus().setCapture(null)}
              title={`Stop ${liveState.capture.name}`}
              aria-label={`Stop ${liveState.capture.name}`}
              className="absolute right-1.5 top-1.5 flex h-7 items-center gap-1 rounded-md border border-white/25 bg-black/65 px-2 text-[11px] font-semibold text-white backdrop-blur transition-colors hover:bg-black/85"
            >
              <Square className="h-3 w-3" /> Stop
            </button>
          )}
        </div>
      </div>
    </div>

    {/* One line, not a panel: an operator needs to know at a glance
        whether anything is reaching the projector, but no longer has
        to do anything to put it there. */}
    <ProjectorStatusLine desktop={desktop} projector={projector} />
    </>
  );

  /* Fixed-position popup, so it does not care which layout is on screen. */
  const screenContextMenu = (
    <>
    {screenMenu && (
      <ScreenContextMenu
        x={screenMenu.x}
        y={screenMenu.y}
        projectorOpen={projector.open}
        displays={projector.displays}
        activeDisplayId={projector.targetDisplay?.id ?? null}
        streamUrl={streamUrl}
        obsConfigured={!!settings?.stream}
        extraScreens={settings?.screens ?? []}
        canSendPreview={stage.previewIndex >= 0}
        canFindScreens={projector.multiScreenCapable && projector.displays.length === 0}
        onFindScreens={() => {
          // The permission prompt only appears in response to a click,
          // so this is the click. It does not also open the window:
          // that would be a second step after an await, which the
          // popup blocker refuses. The monitors appear in this menu by
          // name instead, and clicking one opens from that click.
          void projector.findScreens();
        }}
        onSendToScreen={(id) => {
          stage.sendToScreen(id);
          setScreenMenu(null);
        }}
        onSendToDisplay={(id) => {
          // Sending from here also remembers the screen, so the next
          // service opens on the one that was actually used.
          patchSettings({
            output: {
              resolution: settings?.output.resolution ?? "auto",
              autoProjector: settings?.output.autoProjector ?? true,
              displayId: id,
            },
          });
          projector.openProjector(id);
          setScreenMenu(null);
        }}
        pipSupported={pip.supported}
        pipActive={pip.active}
        onTogglePip={() => {
          // Straight from the click: the API needs a user gesture.
          void pip.toggle();
          setScreenMenu(null);
        }}
        onFullScreenHere={() => {
          // Requested straight from the click, because the Fullscreen
          // API only grants it during a user gesture - opening the
          // overlay first and asking afterwards is refused.
          setFullScreenOutput(true);
          void document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
          setScreenMenu(null);
        }}
        onCloseProjection={() => { projector.closeProjector(); setScreenMenu(null); }}
        onSendToObs={() => {
          setSettingsSection("streaming");
          setSettingsOpen(true);
          setScreenMenu(null);
        }}
        onCopyStreamUrl={() => {
          navigator.clipboard?.writeText(streamUrl);
          setScreenMenu(null);
        }}
        liveFit={liveMedia ? liveState.theme.background?.fit ?? null : null}
        onSetFit={(fit) => {
          if (liveMedia) updateMedia.mutate({ id: liveMedia.id, fit });
          setScreenMenu(null);
        }}
        onBlank={() => { stage.blank(); setScreenMenu(null); }}
        onClear={() => { stage.clear(); setScreenMenu(null); }}
        onClose={() => setScreenMenu(null)}
      />
    )}
    </>
  );

  /* Send, stream, record: the three things done TO whatever is on the two
     screens, so they stay inside the screens' own padded block rather than
     becoming another section with another border above it. */
  const stageActions = (
    <>
    <VButton
      variant="ok"
      size="lg"
      className="mt-3 w-full text-base font-bold tracking-wide"
      onClick={sendLive}
      // A cued capture is something to send, so requiring a slide as
      // well left the camera stranded in Preview with the only button
      // that could move it greyed out - "it will not leave the preview
      // screen", exactly.
      disabled={!stage.previewSlide && !pendingCapture}
    >
      <SendHorizontal className="h-5 w-5" /> {tr("GO LIVE")} <kbd className="ml-1 rounded-md bg-black/20 px-1.5 text-[12px] font-medium">↵</kbd>
    </VButton>
    <p className="mt-1.5 text-center text-[12px] text-[var(--v-text-faint)]">
      {liveState.status === "live"
        ? `Live: ${liveState.sectionLabel} · ${liveState.slideCount ? `slide ${liveState.slideIndex + 1}/${liveState.slideCount}` : liveState.songTitle}`
        : liveState.status === "blank"
          ? "Live: blanked (black)"
          : liveState.capture
            ? // A capture is orthogonal to slide status, so status stays
              // "idle" while the camera is on air. Reporting "nothing
              // live" to an operator whose congregation is watching a
              // video feed is the one thing this line must never do.
              `Live: ${liveState.capture.name}`
            : tr("Nothing live yet")}
    </p>

    {/* Stream the live output to YouTube, Facebook, Twitch or any RTMP
        server. Same surface the recorder captures, so the two can run
        together. With nothing set up yet, the button is the way in. */}
    {/* Stream and Record share one row: both act on the live output, and two
        full-width bars stacked looked like two separate jobs. */}
    <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--v-border)] pt-2">
      <div className="min-w-0">
      <VButton
        variant={streamer.status === "live" ? "danger" : "subtle"}
        className="w-full"
        title={tr("Stream to YouTube, Facebook…")}
        disabled={streamer.status === "starting"}
        onClick={() => {
          if (streamer.status === "live") return streamer.stop();
          if (!streamer.supported || streamTargets === 0) {
            setSettingsSection("streaming");
            setSettingsOpen(true);
            return;
          }
          void streamer.start();
        }}
      >
        {streamer.status === "live" ? (
          <>
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" /> {tr("End stream")}
            <span className="tabular-nums">
              {String(Math.floor(streamer.seconds / 60)).padStart(2, "0")}:
              {String(streamer.seconds % 60).padStart(2, "0")}
            </span>
          </>
        ) : streamer.status === "starting" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {tr("Connecting…")}
          </>
        ) : (
          <>
            <Radio className="h-4 w-4" /> {streamTargets > 0 ? (streamTargets === 1 ? tr("Go live to 1 platform") : tr("Go live to {n} platforms", { n: streamTargets })) : tr("Stream")}
          </>
        )}
      </VButton>
      {streamer.error && <p className="mt-1 text-[12px] text-amber-500">{streamer.error}</p>}
      </div>

    {/* Record the live output - that exact surface, not the operator's screen. */}
      <div className="min-w-0">
      <VButton
        variant={recorder.status === "recording" ? "danger" : "subtle"}
        className="w-full"
        onClick={recorder.toggle}
        disabled={recorder.status === "saving"}
      >
        {recorder.status === "recording" ? (
          <>
            <Square className="h-4 w-4" /> {tr("Stop recording")}
            <span className="ml-1 tabular-nums">
              {String(Math.floor(recorder.seconds / 60)).padStart(2, "0")}:
              {String(recorder.seconds % 60).padStart(2, "0")}
            </span>
          </>
        ) : recorder.status === "saving" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Saving…
          </>
        ) : (
          <>
            <Circle className="h-4 w-4 fill-current" /> {tr("Record")}
            {shortcutMap.record?.[0] && (
              <kbd className="ml-1 rounded-md bg-black/20 px-1.5 text-[12px] font-medium">
                {formatCombo(shortcutMap.record[0])}
              </kbd>
            )}
          </>
        )}
      </VButton>
      {recorder.error && <p className="mt-1 text-[12px] text-amber-500">{recorder.error}</p>}
      {recorder.savedTo && (
        <p className="mt-1 text-[12px] text-[var(--v-ok)]">
          Saved {recorder.savedTo.name} to {recorder.savedTo.folder}
        </p>
      )}
      </div>
    </div>
    </>
  );

  /* The sections under the screens: step through the slides, blank, clear,
     then the panels that feed what goes out. Each draws its own border and
     padding, so these are full-bleed siblings in both shapes rather than
     something nested inside the screens' block. */
  const controlPanels = (
    <>
    {/* Transport */}
    <div className="border-b border-[var(--v-border)] p-3">
      <div className="grid grid-cols-2 gap-2">
        <VButton variant="subtle" onClick={advancePrev} disabled={!stage.slides.length}>
          <ChevronLeft className="h-4 w-4" /> {tr("Prev")}
        </VButton>
        <VButton variant="subtle" onClick={advanceNext} disabled={!stage.slides.length}>
          {tr("Next")} <ChevronRight className="h-4 w-4" />
        </VButton>
      </div>
      {vls.enabled && stage.liveIndex >= 0 && stage.slides[stage.liveIndex]?.kind === "lyric" && (() => {
        const n = piecesOf(stage.slides[stage.liveIndex]!.sourceLines).length;
        return n > 0 ? (
          <p className="mt-1.5 text-center text-[11px] text-[var(--v-text-faint)]" aria-live="polite">
            VLyrics: piece {Math.min(stage.piece + 1, n)} of {n}
            {vls.advance === "tempo" ? ` · steps every ${(tempoStepMs(vls) / 1000).toFixed(1)}s` : " · Next moves on"}
          </p>
        ) : null;
      })()}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <VButton size="lg" variant={liveState.status === "blank" ? "primary" : "subtle"} onClick={stage.blank}>
          <Square className="h-5 w-5" /> {tr("Blank")}
        </VButton>
        {/* Red only while there is something on the screen to clear: an idle
            rail with a glowing red button looks like something is wrong. */}
        <VButton
          size="lg"
          variant={liveState.status === "idle" && !liveState.capture ? "subtle" : "danger"}
          onClick={stage.clear}
        >
          <Ban className="h-5 w-5" /> {tr("Clear")}
        </VButton>
      </div>
      <p className="mt-2 text-center text-[12px] text-[var(--v-text-faint)]">
        {advanceGoesLive
          ? tr("← → go live · Space blank · Esc clear")
          : tr("← → cue · Enter send live · Space blank · Esc clear")}
      </p>
    </div>

    {/* The projector panel used to sit here. The output now opens by
        itself the moment a second screen is connected, so a permanent
        "Open projector" button was a control for something that no
        longer needs asking. What remains lives where it is actually
        wanted: a status line under the live preview, the right-click
        menu on either preview, the View menu, and the shortcut. */}

    {/* A verse the preacher quoted without saying where it is: ask, never assume. */}
    {autoFollow.suggestion && (
      <div
        role="alertdialog"
        aria-label="Put this verse on screen?"
        className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-xl"
      >
        <div className="text-sm">
          <div className="text-xs text-muted-foreground">
            {autoFollow.suggestion.why === "quoted" ? "The preacher quoted a verse" : "That sounded like a verse"}
          </div>
          <div className="font-medium">Put {autoFollow.suggestion.query.replace(/\b\w/g, (c) => c.toUpperCase())} on screen?</div>
        </div>
        <button
          type="button"
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          onClick={() => autoFollow.acceptSuggestion()}
        >
          Yes
        </button>
        <button
          type="button"
          className="rounded-md border border-border px-3 py-1.5 text-sm"
          onClick={() => autoFollow.dismissSuggestion()}
        >
          No
        </button>
      </div>
    )}

    {/* AI auto-follow */}
    <AutoFollowPanel
      enabled={autoFollowOn}
      status={autoFollow.status}
      heard={autoFollow.heard}
      events={autoFollow.events}
      live={ctrl.status === "live"}
      phoneWaiting={(settings?.autoFollowPhoneMic ?? false) && !phoneMic.connected}
      onToggle={(v) => patchSettings({ autoFollow: v })}
      onPasteLink={findSongsOn ? () => setImportOpen("link") : undefined}
      // No Bible outside church: the saved switches are left alone (so going
      // back to Church finds them as they were) but nothing here acts on or
      // shows them.
      scriptureOn={followScripture}
      quotesOn={followScripture && (settings?.autoFollowQuotes ?? false)}
      referenceLive={settings?.autoFollowScriptureLive ?? false}
      quoteLive={settings?.autoFollowQuoteLive ?? false}
      paraphraseLive={settings?.autoFollowParaphraseLive ?? false}
      onPolicy={(kind, live) =>
        patchSettings(
          kind === "reference"
            ? { autoFollowScriptureLive: live }
            : kind === "quoted"
              ? { autoFollowQuoteLive: live }
              : { autoFollowParaphraseLive: live },
        )
      }
      onPresent={(e) => {
        if (e.query) cueScriptureRef.current(e.query, e.versionId, true);
      }}
    />

    {/* Stream / OBS browser source */}
    <AutopilotPanel ap={autopilot} save={saveAutopilot} hearing={autoFollowOn && !micMuted} onHear={() => patchSettings({ autoFollow: true })} />
    <TimerPanel settings={settings} patchSettings={patchSettings} onOpenSettings={() => { setSettingsSection("timer"); setSettingsOpen(true); }} />
    <StreamPanel settings={settings} patchSettings={patchSettings} phoneConnected={phoneMic.connected} />
    </>
  );

  const topBar = (
    <TopBar
      // In the Broadcast shape the four content tabs move down to sit above the
      // docks they change (see ModeStrip); everything else stays up here.
      hide={layout === "broadcast" ? BROADCAST_STRIP_TABS : undefined}
      desktop={desktop}
      liveStatus={liveState.status}
      onSettings={() => {
        setSettingsSection("lyrics");
        setSettingsOpen(true);
      }}
      onMedia={() => setMediaOpen(true)}
      onCast={() => setCastOpen(true)}
      stagePayload={stagePayload}
      stageUrl={stageUrl}
      onOpenStageMonitor={openStageMonitor}
      onOpenMultiview={() => setMultiviewOpen(true)}
      stageParts={settings?.stageParts}
      update={update}
      mode={mode}
      onModeChange={setMode}
      tabs={appMode.tabs}
      plansLabel={appMode.plansLabel}
    />
  );

  return (
    <div className="flex h-screen flex-col overflow-x-hidden bg-[var(--v-bg)] text-[var(--v-text)]">
      {topBar}
      <UpdateBanner update={update} />
      <VisualsEngine micDeviceId={settings?.audio?.inputDeviceId} />
      <DesignImport
        currentSongId={selectedId}
        currentSongTitle={full.data?.song.title ?? null}
        patchSettings={patchSettings}
        onOpenSong={(id) => cueSong(id)}
      />

      {layout === "broadcast" ? (
        /*
         * Broadcast shape. Preview and Live go across the top at the size
         * someone who works at a streaming desk expects them, and everything
         * that feeds them becomes a dock underneath: the list, the slides,
         * the controls.
         *
         * The top half is capped by viewport HEIGHT rather than given a
         * width, because the screens keep a 16:9 ratio - left to fill a
         * 1900px row they would be 534px tall each and push every dock off
         * the bottom of the screen. The max-width below is that height budget
         * converted back into the width that produces it, so the pair grows
         * with the window up to the point where the docks start to suffer.
         */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-[var(--v-border)] bg-[var(--v-surface)] px-3 py-2.5">
            <div
              className="mx-auto w-full"
              style={{ maxWidth: `${Math.round((screensHeight.size * 32) / 9 + 12)}px` }}
            >
              {stageScreens}
            </div>
          </div>

          {/* Drag to give the screens or the docks more of the height. */}
          <ResizeHandle
            orientation="horizontal"
            direction={1}
            value={screensHeight.size}
            min={PANE_LIMITS.broadcastScreens.min}
            max={screensHeightMax}
            label="Resize the Preview and Live screens"
            onChange={screensHeight.set}
            onReset={screensHeight.reset}
            // z-50: the menu bar below is z-40, and would otherwise sit on top of
            // the lower half of this divider's grab area.
            className="relative z-50 -my-[3px]"
          />

          {/* Lyrics, Bible, Presentations and Media: the tabs that decide what the
              three docks below hold, so they sit directly above them. */}
          <ModeStrip tabs={appMode.tabs} mode={mode} onModeChange={setMode} />

          {/* The docks. Same stacking rule as the other shape: three columns
              is a desktop idea, so below `lg` they stack and this row
              scrolls rather than running off the side of a phone. */}
          <div
            ref={rowRef}
            className="v-scroll flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-y-hidden"
            style={{ "--lib-w": `${dockLibrary}px`, "--ctl-w": `${dockControls}px` } as CSSProperties}
          >
            {libraryPane && (
              <div className="flex max-h-[38vh] w-full shrink-0 flex-col border-b border-[var(--v-border)] lg:max-h-none lg:w-[var(--lib-w)] lg:border-b-0">
                <DockTitle>Library</DockTitle>
                {libraryPane}
              </div>
            )}
            {libraryPane && (
              <ResizeHandle
                orientation="vertical"
                direction={1}
                value={dockLibrary}
                min={PANE_LIMITS.broadcastLibrary.min}
                max={dockLibraryMax}
                label="Resize the library"
                onChange={broadcastLibrary.set}
                onReset={broadcastLibrary.reset}
                className="hidden lg:block"
              />
            )}

            <div className="flex min-h-[40vh] min-w-0 flex-1 flex-col lg:min-h-0">
              <DockTitle>
                {mode === "bible"
                  ? "Scripture"
                  : mode === "presentation"
                    ? "Presentations"
                    : mode === "media"
                      ? "Media"
                      : mode === "visuals"
                      ? "Visuals"
                      : mode === "plans"
                        ? "Plans"
                        : mode === "history"
                          ? "History"
                          : "Slides"}
              </DockTitle>
              {centerPanel}
            </div>

            <ResizeHandle
              orientation="vertical"
              direction={-1}
              value={dockControls}
              min={PANE_LIMITS.broadcastControls.min}
              max={dockControlsMax}
              label="Resize the controls"
              onChange={broadcastControls.set}
              onReset={broadcastControls.reset}
              className="hidden lg:block"
            />

            <aside className="flex w-full shrink-0 flex-col border-t border-[var(--v-border)] bg-[var(--v-surface)] lg:w-[var(--ctl-w)] lg:border-t-0">
              <DockTitle>Controls</DockTitle>
              <div className="v-scroll min-h-0 flex-1 overflow-y-auto">
                <div className="border-b border-[var(--v-border)] p-3">{stageActions}</div>
                {controlPanels}
              </div>
            </aside>
          </div>
        </div>
      ) : (
        /*
         * Vifug shape. Three columns side by side is the desktop form and the
         * wrong one on a phone: the library and the live rail alone are wider
         * than the screen, so the middle panel - and the top bar's own tabs -
         * were pushed off the right edge with no way to reach them. Below
         * `lg` the same three panes stack and this row scrolls; from `lg` up
         * nothing about the desktop layout changes.
         */
        <div
          ref={rowRef}
          className="v-scroll flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-y-hidden"
          style={{ "--rail-w": `${vifugRailPx}px` } as CSSProperties}
        >
          {libraryPane}
          {libraryPane && (
            <ResizeHandle
              orientation="vertical"
              direction={1}
              value={vifugLibraryPx}
              min={PANE_LIMITS.vifugLibrary.min}
              max={vifugLibraryMax}
              label="Resize the library"
              onChange={vifugLibrary.set}
              onReset={vifugLibrary.reset}
              className="hidden lg:block"
            />
          )}

          {centerPanel}

          <ResizeHandle
            orientation="vertical"
            direction={-1}
            value={vifugRailPx}
            min={PANE_LIMITS.vifugRail.min}
            max={vifugRailMax}
            label="Resize the live controls"
            onChange={vifugRail.set}
            onReset={vifugRail.reset}
            className="hidden lg:block"
          />

          {/* RIGHT: Preview -> Live stage + transport.
              Preview and live are the two things an operator actually
              watches, so the rail is sized for them rather than for the
              panels beneath. It widens on roomier displays instead of taking
              a fixed share, which would squeeze the library on a 1366-wide
              laptop. */}
          <aside className="v-scroll flex w-full shrink-0 flex-col border-t border-[var(--v-border)] bg-[var(--v-surface)] lg:w-[var(--rail-w)] lg:overflow-y-auto lg:border-t-0">
            <div className="border-b border-[var(--v-border)] p-3">
              {stageScreens}
              {stageActions}
            </div>
            {controlPanels}
          </aside>
        </div>
      )}

      {screenContextMenu}

      <StatusBar
        liveState={liveState}
        outputOpen={projector.open}
        outputLabel={projector.targetDisplay?.label ?? null}
        recording={recorder.status === "recording"}
        recordSeconds={recorder.seconds}
        streaming={streamer.status === "live"}
        streamSeconds={streamer.seconds}
        streamCount={streamer.count}
        autoFollow={!!settings?.autoFollow}
        themeName={themes.data?.find((t) => t.id === settings?.activeThemeId)?.name ?? themes.data?.[0]?.name ?? null}
      />
      <PhoneTabBar tabs={appMode.tabs} mode={mode} onModeChange={setMode} plansLabel={appMode.plansLabel} />

      {editorOpen && (
        <SongEditor
          song={editorOpen === "edit" ? full.data ?? null : null}
          onClose={(savedId) => {
            setEditorOpen(false);
            if (savedId) setSelectedId(savedId);
          }}
        />
      )}
      {songFinder.offer && (
        <SongFoundPrompt
          song={songFinder.offer}
          onDismiss={songFinder.dismiss}
          onImported={(id) => {
            const line = songFinder.offer?.line ?? "";
            songFinder.accepted();
            setSongFoundCue({ id, line });
            setSelectedId(id);
            setMode("lyrics");
          }}
        />
      )}
      {importOpen && (
        <ImportModal
          startWith={importOpen === "link" ? "link" : null}
          onClose={(savedId) => {
            setImportOpen(false);
            if (savedId) setSelectedId(savedId);
          }}
        />
      )}
      {settingsOpen && (
        <SettingsPage
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          patchSettings={patchSettings}
          themes={themes.data ?? []}
          desktop={desktop}
          lyricPreviewTheme={activeTheme}
          biblePreviewTheme={bibleTheme}
          presentationPreviewTheme={presentationTheme}
          autoFollowStatus={autoFollow.status}
          autoFollowHeard={autoFollow.heard}
          autoFollowProgress={autoFollow.modelProgress}
          autoFollowError={autoFollow.errorText}
          autoFollowDevice={autoFollow.localDevice}
          phoneMic={{ status: phoneMic.status, connected: phoneMic.connected }}
          initialSection={settingsSection}
          projector={projector}
          stageNotes={stageNotes}
          onStageNotes={setStageNotes}
        />
      )}
      {settings?.firstRun && (
        <WelcomeDialog
          onChoose={async (keepLibrary, linesPerSlide, chosenMode, addons) => {
            // See welcomeShownAtRef above - reject anything faster than a
            // human could actually read and click.
            const shownAt = welcomeShownAtRef.current;
            if (shownAt !== null && Date.now() - shownAt < 350) return;
            if (!keepLibrary) {
              await fetch("/api/library/clear", { method: "POST" });
              qc.invalidateQueries({ queryKey: ["songs"] });
              setSelectedId(null);
            }
            // Saved with the same click that dismisses the dialog, so there
            // is no window where firstRun is off but the choice was lost.
            // Outside church nobody asked for hymns, so a media install gets a
            // small public-domain starter library instead. Awaited, so the
            // songs are there when the dialog closes rather than a moment
            // after, and best-effort: an empty shelf is better than a stuck
            // welcome screen.
            if (chosenMode === "media") {
              await fetch("/api/songs/starter-pack", { method: "POST" }).catch(() => {});
              qc.invalidateQueries({ queryKey: ["songs"] });
            }
            patchSettings({ firstRun: false, linesPerSlide, appMode: chosenMode, addons });
          }}
        />
      )}
      {whatsNew.shown && !update.dialogOpen && (
        <WhatsNewDialog version={whatsNew.shown.version} sections={whatsNew.shown.sections} onClose={whatsNew.close} />
      )}
      {update.dialogOpen && (
        <UpdateDialog status={update.status} onDismiss={update.dismiss} onSkip={update.skip} onClose={update.close} update={update} />
      )}
      {castOpen && <CastDialog desktop={desktop} onClose={() => setCastOpen(false)} />}
      {mediaOpen && <MediaLibrary onClose={() => setMediaOpen(false)} onCueCapture={setPendingCapture} />}
      {captureAsk && liveState.capture && (
        <CaptureAskDialog name={liveState.capture.name} onAnswer={answerCaptureAsk} />
      )}
      {captureOpen && (
        <CapturePicker
          onClose={() => setCaptureOpen(false)}
          onPick={(s, layout, look) => {
            // Cue it, don't broadcast it: GO LIVE commits the capture.
            setPendingCapture({ sourceId: s.id, name: s.name, kind: s.kind, layout, ...look });
            setCaptureOpen(false);
          }}
        />
      )}
      {translateOpen && full.data && (
        <TranslateModal
          song={full.data}
          songId={selectedId}
          initialLang={settings?.secondaryLang ?? "ido"}
          onClose={() => setTranslateOpen(false)}
        />
      )}

      {pip.pipWindow &&
        createPortal(
          <LiveOutput playAudio={false} hideFullscreen onExit={pip.close} exitLabel="Close" />,
          pip.pipWindow.document.body,
        )}

      {multiviewOpen && <Multiview onExit={() => setMultiviewOpen(false)} exitLabel="Back to controls" onTake={sendLive} />}

      {fullScreenOutput && (
        <LiveOutput
          // The desktop projector window is already the audible surface; two
          // of them playing the same capture is an echo in the room.
          playAudio={!projector.open && !outputElsewhere}
          onExit={exitFullScreenOutput}
          exitLabel="Back to controls"
        />
      )}
    </div>
  );
}

/* ---------------- Sub-components ---------------- */

/**
 * One line along the bottom that answers "what is happening right now",
 * the way OBS's status bar does: what is on air, where the output is going,
 * whether it is being recorded, and the time. Everything in it is already on
 * screen somewhere else; this is where to look when there is no time to look.
 */
function StatusBar({
  liveState,
  outputOpen,
  outputLabel,
  recording,
  recordSeconds,
  streaming,
  streamSeconds,
  streamCount,
  autoFollow,
  themeName,
}: {
  streaming: boolean;
  streamSeconds: number;
  streamCount: number;
  liveState: LiveState;
  outputOpen: boolean;
  outputLabel: string | null;
  recording: boolean;
  recordSeconds: number;
  autoFollow: boolean;
  themeName: string | null;
}) {
  const tr = useT();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const live = liveState.status === "live";
  const what = [liveState.songTitle, liveState.sectionLabel].filter(Boolean).join(" - ");
  const mmss = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  const cell = "flex shrink-0 items-center gap-1.5 border-l border-[var(--v-border)] px-3";
  return (
    <footer
      aria-label="Status"
      className="hidden h-7 shrink-0 items-center border-t border-[var(--v-border)] bg-[var(--v-surface-2)] text-[11px] text-[var(--v-text-faint)] md:flex"
    >
      <span className={`flex min-w-0 flex-1 items-center gap-1.5 px-3 ${live ? "text-[var(--v-text)]" : ""}`}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${live ? "bg-[var(--v-live)]" : "bg-[var(--v-text-faint)]/50"}`} />
        <span className={`shrink-0 font-semibold uppercase tracking-wide ${live ? "text-[var(--v-live)]" : ""}`}>
          {live ? "On air" : liveState.status === "blank" ? "Blank" : "Idle"}
        </span>
        {live && what && <span className="min-w-0 truncate">{what}</span>}
        {live && liveState.slideCount > 0 && (
          <span className="shrink-0 tabular-nums">
            {liveState.slideIndex + 1}/{liveState.slideCount}
          </span>
        )}
      </span>
      <span className={cell}>
        <span className={`h-2 w-2 rounded-full ${outputOpen ? "bg-[var(--v-ok)]" : "bg-[var(--v-text-faint)]/50"}`} />
        {outputOpen ? tr("Output: {name}", { name: outputLabel ?? tr("open") }) : tr("Output: off")}
      </span>
      <span className={`${cell} ${recording ? "text-[var(--v-live)]" : ""}`}>
        <span className={`h-2 w-2 rounded-full ${recording ? "bg-[var(--v-live)]" : "bg-[var(--v-text-faint)]/50"}`} />
        <span className="tabular-nums">REC {recording ? mmss(recordSeconds) : tr("off")}</span>
      </span>
      <span className={`${cell} ${streaming ? "text-[var(--v-live)]" : ""}`}>
        <span className={`h-2 w-2 rounded-full ${streaming ? "animate-pulse bg-[var(--v-live)]" : "bg-[var(--v-text-faint)]/50"}`} />
        <span className="tabular-nums">
          STREAM {streaming ? `${mmss(streamSeconds)} · ${streamCount === 1 ? tr("1 platform") : tr("{n} platforms", { n: streamCount })}` : tr("off")}
        </span>
      </span>
      <span className={`${cell} hidden lg:flex`}>{autoFollow ? tr("Auto-follow: on") : tr("Auto-follow: off")}</span>
      {themeName && <span className={`${cell} hidden max-w-[220px] xl:flex`}><span className="truncate">{tr("Theme: {name}", { name: themeName })}</span></span>}
      <span className={`${cell} tabular-nums text-[var(--v-text-dim)]`}>
        {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
      </span>
    </footer>
  );
}



const MODE_TABS: { id: OperatorMode; label: string; short?: string; icon: typeof Music4 }[] = [
  { id: "lyrics", label: "Lyrics", icon: Music4 },
  { id: "bible", label: "Bible", icon: BookOpen },
  { id: "presentation", label: "Presentations", short: "Slides", icon: MonitorPlay },
  { id: "media", label: "Media", icon: ImageIcon },
  { id: "visuals", label: "Visuals", icon: Clapperboard },
  { id: "plans", label: "Plans", icon: ListChecks },
  { id: "history", label: "History", icon: History },
];

/**
 * Every tab as a bar along the bottom of a phone, the way phone apps do it:
 * all of them in view at once, an icon over a short name, each a full thumb
 * wide. Only below the small breakpoint; bigger screens keep the top bar.
 */
function PhoneTabBar({
  tabs,
  mode,
  onModeChange,
  plansLabel,
}: {
  tabs: OperatorMode[];
  mode: OperatorMode;
  onModeChange: (m: OperatorMode) => void;
  plansLabel: string;
}) {
  const tr = useT();
  const shown = MODE_TABS.filter((t) => tabs.includes(t.id));
  return (
    <nav
      aria-label="Screens"
      className="flex shrink-0 items-stretch border-t border-[var(--v-border)] bg-[var(--v-surface-2)] pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      {shown.map((t) => {
        const Icon = t.icon;
        const active = mode === t.id;
        const name = t.id === "plans" ? "Plans" : t.short ?? t.label;
        return (
          <button
            key={t.id}
            onClick={() => onModeChange(t.id)}
            aria-current={active ? "page" : undefined}
            aria-label={tr(t.id === "plans" ? plansLabel : t.label)}
            className={`flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium ${
              active ? "text-[var(--v-accent)]" : "text-[var(--v-text-faint)]"
            }`}
          >
            <span className={`grid h-7 w-11 place-items-center rounded-full ${active ? "bg-[var(--v-accent-soft)]" : ""}`}>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="w-full truncate text-center" aria-hidden="true">{tr(name)}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** The four tabs that choose what the operator screen's three panes hold. */
const BROADCAST_STRIP_TABS: OperatorMode[] = ["lyrics", "bible", "presentation", "media"];

function ModeTabButton({
  tab,
  active,
  label,
  onClick,
}: {
  tab: (typeof MODE_TABS)[number];
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  const Icon = tab.icon;
  const tr = useT();
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        active
          ? "bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
          : "text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"
      }`}
    >
      <Icon className="h-4 w-4" /> {tr(label)}
    </button>
  );
}

/**
 * Lyrics, Bible, Presentations and Media as a bar directly above the three
 * docks, in the Broadcast shape. They are the tabs that decide what the docks
 * below contain, so they belong next to the docks; the rest of the menu (the
 * logo, Plans, History, status, Help, Library and Settings) stays at the top.
 */
function ModeStrip({
  tabs,
  mode,
  onModeChange,
}: {
  tabs: OperatorMode[];
  mode: OperatorMode;
  onModeChange: (m: OperatorMode) => void;
}) {
  const shown = MODE_TABS.filter((t) => BROADCAST_STRIP_TABS.includes(t.id) && tabs.includes(t.id));
  if (!shown.length) return null;
  return (
    <nav
      aria-label="Lyrics, Bible, Presentations and Media"
      className="v-scroll hidden h-10 shrink-0 sm:flex items-center gap-1 overflow-x-auto border-b border-[var(--v-border)] bg-[var(--v-surface)] px-3"
    >
      {shown.map((t) => (
        <ModeTabButton key={t.id} tab={t} active={mode === t.id} label={t.label} onClick={() => onModeChange(t.id)} />
      ))}
    </nav>
  );
}

function TopBar({
  desktop,
  liveStatus,
  onSettings,
  onMedia,
  onCast,
  stagePayload,
  stageUrl,
  onOpenStageMonitor,
  onOpenMultiview,
  stageParts,
  mode,
  onModeChange,
  update,
  tabs,
  plansLabel,
  hide,
}: {
  /** Tabs to leave out of this bar because they are shown elsewhere. */
  hide?: OperatorMode[];
  desktop: ReturnType<typeof useDesktop>;
  liveStatus: string;
  onSettings: () => void;
  onMedia: () => void;
  onCast: () => void;
  /** The last payload sent to the stage monitor, for the preview of it. */
  stagePayload: StageDisplayPayload;
  stageUrl: string;
  onOpenStageMonitor?: () => void;
  onOpenMultiview: () => void;
  stageParts?: AppSettings["stageParts"];
  mode: OperatorMode;
  onModeChange: (m: OperatorMode) => void;
  update: ReturnType<typeof useUpdateCheck>;
  /** Which tabs this kind of Vifug offers (see lib/app-mode.ts). */
  tabs: OperatorMode[];
  /** What the run-of-service tab is called here. */
  plansLabel: string;
}) {
  const tr = useT();
  const [addonsOpen, setAddonsOpen] = useState(false);
  // z-40: v-glass's backdrop-filter makes the header a stacking context, so
  // the Menu dropdown's own z-index can't escape it - the header itself must
  // outrank the preview/live panels below.
  return (
    <header className="v-glass relative z-40 flex h-12 shrink-0 items-center gap-3 border-b px-4">
      <div className="flex shrink-0 items-center gap-2">
        <img src="/vifug-mark.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0" draggable={false} />
        <span className="hidden font-display text-sm font-bold tracking-tight lg:inline">Vifug</span>
        {/* The page's title for screen readers, which otherwise land on a page with no heading at all. */}
        <h1 className="sr-only">Vifug</h1>
      </div>

      {/* flex-1 so the tabs take the room the controls don't need, and scroll
          sideways within it rather than pushing anything off the screen. */}
      {/* On a phone the tabs live in a bar along the bottom (PhoneTabBar), where all of them fit;
          up here only Lyrics and half of "Bible" showed, the rest scrolled out of sight. */}
      <nav aria-label="Screens" className="v-scroll hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto sm:flex">
        {MODE_TABS.filter((t) => tabs.includes(t.id) && !hide?.includes(t.id)).map((t) => (
          <ModeTabButton
            key={t.id}
            tab={t}
            active={mode === t.id}
            label={t.id === "plans" ? plansLabel : t.label}
            onClick={() => onModeChange(t.id)}
          />
        ))}
      </nav>

      {/*
       * Shrinks rather than pushes. On a phone this cluster used to hold its
       * full width and shove the mode tabs off the right edge of the screen,
       * which is how "Presentations" became unreachable in a browser: the
       * only New button still on screen was the song library's. The download
       * and status extras drop out first, then the button labels, leaving
       * icons that still do the same thing.
       */}
      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-3">
        <UpdateNotice update={update} />
        <span className="hidden sm:contents">
          {/* Idle is said once, in the status bar; up here only what needs a glance: On air or Blank. */}
          {(liveStatus === "live" || liveStatus === "blank") && <StatusPill status={liveStatus} />}
        </span>
        {/* The one screen the operator cannot see, because it faces the other
            way. Here rather than in the rail: at the width the rail can spare
            the clock would be a few pixels tall. */}
        <StagePeek
          payload={stagePayload}
          stageUrl={stageUrl}
          onOpenOnMonitor={onOpenStageMonitor}
          parts={stageParts}
        />
        {/* The desktop app has Multiview, Cast, the media library and Help in
            its menu bar (Window, Media, Help), so they are not repeated here.
            Without a menu bar - a browser, the tablet - they are in Menu. */}
        {!desktop?.onMenuAction && (
          <AppMenu onCheckUpdates={update.checkNow} onOpenMultiview={onOpenMultiview} onCast={onCast} onMedia={onMedia} />
        )}
        <VButton
          variant="ghost"
          size="sm"
          onClick={() => setAddonsOpen(true)}
          aria-label="Add-ons"
          title="Add-ons: VLyrics, VTheme (Studio) and Vlume, each in a window of its own"
        >
          <Blocks className="h-4 w-4" /> <span className="hidden xl:inline">{tr("Add-ons")}</span>
        </VButton>
        {addonsOpen && <AddonsDialog onClose={() => setAddonsOpen(false)} />}
        <VButton variant="ghost" size="sm" onClick={onSettings} aria-label={tr("Settings")} title={tr("Settings")}>
          <Settings2 className="h-4 w-4" /> <span className="hidden xl:inline">{tr("Settings")}</span>
        </VButton>
      </div>
    </header>
  );
}

/**
 * "Update available" pill - shown when a newer release exists on GitHub.
 * Click opens the landing page's download section in the system browser;
 * the small × mutes the notice for that version.
 */
function UpdateNotice({ update }: { update: ReturnType<typeof useUpdateCheck> }) {
  if (!update.available) return null;
  return (
    <button
      onClick={update.openDialog}
      title="See what changed"
      className="flex items-center gap-1.5 rounded-full border border-[var(--v-accent)]/40 bg-[var(--v-accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--v-accent)] hover:bg-[var(--v-accent)]/20"
    >
      <Download className="h-3 w-3" /> Update {update.available.tag}
    </button>
  );
}


/** Help menu - everything routes to the guides hosted on the landing page. */
const HELP_BASE = "https://www.vifug.com";
const HELP_LINKS = [
  { icon: BookOpen, label: "How to use Vifug", href: `${HELP_BASE}/guide` },
  { icon: Mic, label: "Set up AI auto-follow (Deepgram)", href: `${HELP_BASE}/deepgram-api-key` },
  { icon: Radio, label: "Streaming & NDI setup", href: `${HELP_BASE}/guide#streaming` },
  { icon: HelpCircle, label: "FAQ", href: `${HELP_BASE}/#faq` },
  { icon: Mail, label: "Contact us", href: `${HELP_BASE}/contact` },
];

/**
 * "Menu" - in a browser or on the tablet, where there is no menu bar.
 *
 * The desktop app keeps Multiview, Cast, the media library and Help in its
 * own menu bar (Window, Media, Help), so its top bar shows none of them. A
 * browser has no such bar, so the same things sit here, grouped the same
 * way, instead of as a row of buttons fighting the tabs for room.
 */
function AppMenu({
  onCheckUpdates,
  onOpenMultiview,
  onCast,
  onMedia,
}: {
  onCheckUpdates: () => void;
  onOpenMultiview: () => void;
  onCast: () => void;
  onMedia: () => void;
}) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [mvOpen, setMvOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const installable = useSyncExternalStore(subscribeInstall, canInstall, () => false) && !isInstalled();
  const tablet = isTabletShell();

  useEffect(() => {
    if (!open) {
      setMvOpen(false);
      return;
    }
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const done = () => setOpen(false);
  const item =
    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] text-[var(--v-text)] transition-colors hover:bg-[var(--v-surface-3)]";
  const head = "px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]";

  return (
    <div className="relative" ref={ref}>
      <VButton
        variant="ghost"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Multiview, Cast, the media library, help and updates"
      >
        <MenuIcon className="h-4 w-4" /> <span className="hidden xl:inline">{tr("Menu")}</span>
      </VButton>
      {open && (
        <div
          role="menu"
          aria-label="Menu"
          className="v-scroll absolute right-0 top-[calc(100%+6px)] z-50 max-h-[80vh] w-72 overflow-y-auto rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-1.5 shadow-2xl"
        >
          <div className={head}>Window</div>
          {/* Multiview's own choices fold away under one row, so Window stays short. */}
          <button
            role="menuitem"
            aria-expanded={mvOpen}
            className={item}
            onClick={() => setMvOpen((v) => !v)}
          >
            <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> Multiview
            <ChevronDown className={`ml-auto h-4 w-4 text-[var(--v-text-faint)] transition-transform ${mvOpen ? "rotate-180" : ""}`} />
          </button>
          {mvOpen && (
            <div className="mb-1 ml-4 border-l border-[var(--v-border)] pl-1.5">
              <MultiviewMenuItems desktop={null} onOpenHere={onOpenMultiview} onDone={done} />
            </div>
          )}
          <button role="menuitem" className={item} onClick={() => { done(); onCast(); }}>
            <Cast className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> Cast to a TV or device
          </button>

          <div className={`${head} mt-1 border-t border-[var(--v-border)]`}>Media</div>
          <button role="menuitem" className={item} onClick={() => { done(); onMedia(); }}>
            <Clapperboard className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> Media library
          </button>

          <div className={`${head} mt-1 border-t border-[var(--v-border)]`}>Help</div>
          {HELP_LINKS.map((l) => (
            <a key={l.href} role="menuitem" href={l.href} target="_blank" rel="noreferrer" onClick={done} className={item}>
              <l.icon className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> {l.label}
            </a>
          ))}
          {tablet ? (
            <button role="menuitem" className={item} onClick={() => { done(); onCheckUpdates(); }}>
              <Download className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> Check for updates
            </button>
          ) : (
            <>
              {/* In a browser "Check for updates" can only ever answer "not
                  here", so the useful thing to offer is the install itself. */}
              {installable && (
                <button role="menuitem" className={item} onClick={() => { done(); void promptInstall(); }}>
                  <MonitorDown className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> Install Vifug on this device
                </button>
              )}
              {/* A phone on the Wi-Fi address can only add a shortcut; the app opens this computer full screen. */}
              {wantsNativeApp() && (
                <a role="menuitem" href={nativeAppLink().href} target="_blank" rel="noreferrer" onClick={done} className={item}>
                  <MonitorDown className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> {nativeAppLink().label}
                </a>
              )}
              <a role="menuitem" href={DOWNLOAD_PAGE} target="_blank" rel="noreferrer" onClick={done} className={item}>
                <Download className="h-4 w-4 shrink-0 text-[var(--v-accent)]" /> Download the desktop app
              </a>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  if (status === "live")
    return (
      <span className="flex items-center gap-1 rounded-full bg-[var(--v-live-soft)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--v-live)]">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--v-live)]" /> Live
      </span>
    );
  if (status === "blank")
    return <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase text-blue-300">Blank</span>;
  return <span className="rounded-full bg-[var(--v-surface-3)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--v-text-faint)]">Idle</span>;
}

/**
 * Right-click menu on the Preview/Live screens: where should this go?
 *
 * "Send it to that screen" is the question an operator actually has in front
 * of them, and the answer is different in every room - the projector, a
 * confidence monitor at the back, or straight into OBS for the stream. So the
 * menu lists the real destinations by name rather than offering a single
 * open/close toggle that assumes there is only one.
 */
function ScreenContextMenu({
  x,
  y,
  projectorOpen,
  displays,
  activeDisplayId,
  streamUrl,
  obsConfigured,
  onSendToDisplay,
  onFullScreenHere,
  pipSupported,
  pipActive,
  onTogglePip,
  onCloseProjection,
  onSendToObs,
  onCopyStreamUrl,
  liveFit,
  onSetFit,
  onBlank,
  onClear,
  onClose,
  extraScreens,
  canSendPreview,
  onSendToScreen,
  canFindScreens,
  onFindScreens,
}: {
  x: number;
  y: number;
  projectorOpen: boolean;
  displays: DisplayInfo[];
  activeDisplayId: number | null;
  streamUrl: string;
  obsConfigured: boolean;
  onSendToDisplay: (displayId: number) => void;
  onFullScreenHere: () => void;
  /** Browser can float the output in a small always-on-top window. */
  pipSupported: boolean;
  pipActive: boolean;
  onTogglePip: () => void;
  onCloseProjection: () => void;
  onSendToObs: () => void;
  onCopyStreamUrl: () => void;
  /** How the picture on the live screen sits, or null when none is showing. */
  liveFit: MediaFit | null;
  onSetFit: (fit: MediaFit) => void;
  onBlank: () => void;
  onClear: () => void;
  onClose: () => void;
  /** Output screens beyond the main one; empty hides the section. */
  extraScreens: { id: string; name: string }[];
  /** False when nothing is cued, so the items read as unavailable. */
  canSendPreview: boolean;
  onSendToScreen?: (id: string) => void;
  /** Browser only: this browser can place a window on a chosen monitor. */
  canFindScreens?: boolean;
  onFindScreens?: () => void;
}) {
  // Keep the menu on-screen near the cursor even close to the window edge.
  // The height grows with the number of screens, so the clamp has to as well.
  const MENU_W = 272;
  const estHeight = 248 + displays.length * 38 + (liveFit ? 132 : 0);
  const left = Math.min(x, window.innerWidth - MENU_W - 8);
  const top = Math.max(8, Math.min(y, window.innerHeight - estHeight - 8));

  const item = (
    icon: React.ReactNode,
    label: string,
    onClick: () => void,
    opts: { danger?: boolean; hint?: string; active?: boolean } = {},
  ) => (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors ${
        opts.danger
          ? "text-[var(--v-live)] hover:bg-[var(--v-live-soft)]"
          : opts.active
            ? "bg-[var(--v-ok)]/10 text-[var(--v-ok)]"
            : "text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"
      }`}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {opts.hint && <span className="shrink-0 text-[11px] text-[var(--v-text-faint)]">{opts.hint}</span>}
    </button>
  );

  const label = (text: string) => (
    <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
      {text}
    </p>
  );

  return (
    <div
      className="fixed z-50 w-[272px] rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-1.5 shadow-2xl"
      style={{ left, top }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); onClose(); }}
    >
      {/* Extra screens first: this is the only way to put something on one,
          whereas the monitor list below is a different question entirely -
          which physical display the MAIN output goes to. */}
      {extraScreens.length > 0 && (
        <>
          {label("Send preview to")}
          {extraScreens.map((sc) =>
            item(
              <MonitorPlay className="h-4 w-4 shrink-0" />,
              sc.name,
              () => onSendToScreen?.(sc.id),
              canSendPreview ? undefined : { hint: "nothing cued" },
            ),
          )}
          <div className="my-1 h-px bg-[var(--v-border)]" />
        </>
      )}
      {label("Send to screen")}
      {/* Browser only, and `displays` is the test rather than a separate
          platform check: it is populated from Electron's monitor list, so an
          empty one means there is no desktop app here to enumerate them.
          The desktop app keeps its real screens and does not need this - it
          opens a projector window on one of them. A browser cannot, and used
          to be told only that no screen was detected, which named the one
          thing this section could not do and offered nothing instead.

          No hint on the item: F11 would only maximise the operator UI, and
          Esc - which does leave it - belongs on the way out, not the way in. */}
      {displays.length === 0 &&
        item(
          <Maximize className="h-4 w-4 shrink-0" />,
          "Full screen on this device",
          onFullScreenHere,
        )}
      {pipSupported &&
        item(
          <PictureInPicture2 className="h-4 w-4 shrink-0" />,
          pipActive ? "Close picture-in-picture" : "Picture-in-picture",
          onTogglePip,
          { active: pipActive, hint: pipActive ? "floating" : undefined },
        )}
      {/* Chrome and Edge can open the output on a monitor of its own, but only
          once the operator has allowed it - and the browser will only ask in
          response to a click, which is what this is. After that the monitors
          are listed above like the desktop app's. */}
      {canFindScreens &&
        item(
          <MonitorPlay className="h-4 w-4 shrink-0" />,
          "Open on another monitor…",
          () => onFindScreens?.(),
          { hint: "allow once" },
        )}
      {displays.map((d) =>
        item(
          <Monitor className="h-4 w-4 shrink-0" />,
          d.label,
          () => onSendToDisplay(d.id),
          {
            active: projectorOpen && activeDisplayId === d.id,
            hint:
              projectorOpen && activeDisplayId === d.id
                ? "on air"
                : d.isPrimary
                  ? "yours"
                  : `${d.size.width}×${d.size.height}`,
          },
        ),
      )}
      {projectorOpen &&
        item(<MonitorX className="h-4 w-4 shrink-0" />, "Turn off projection", onCloseProjection)}

      <div className="my-1 h-px bg-[var(--v-border)]" />
      {label("Send to stream")}
      {item(<Rocket className="h-4 w-4 shrink-0" />, "Add to OBS", onSendToObs, {
        hint: obsConfigured ? undefined : "set up",
      })}
      {item(<Link2 className="h-4 w-4 shrink-0" />, "Copy browser source link", onCopyStreamUrl, {
        hint: streamUrl ? undefined : "",
      })}

      {/*
        Only when a picture is actually on the screen. An operator right-
        clicks the live panel because something there looks wrong, and the
        commonest wrong thing is a flyer with its edges cut off - so the fix
        belongs here, next to what it fixes, rather than only in the Media
        tab. With nothing showing there is nothing to transform, and a row
        that does nothing is worse than no row.
      */}
      {liveFit && (
        <>
          <div className="my-1 h-px bg-[var(--v-border)]" />
          {label("How it sits on screen")}
          {MEDIA_FITS.map((f) =>
            item(<Frame className="h-4 w-4 shrink-0" />, f.label, () => onSetFit(f.id), {
              active: liveFit === f.id,
            }),
          )}
        </>
      )}

      <div className="my-1 h-px bg-[var(--v-border)]" />
      {item(<Square className="h-4 w-4 shrink-0" />, "Blank screen", onBlank)}
      {item(<Ban className="h-4 w-4 shrink-0" />, "Clear", onClear, { danger: true })}
    </div>
  );
}

function SongRow({
  song,
  active,
  onSelect,
  onDelete,
}: {
  song: SongListItem;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <li>
      <div
        onClick={onSelect}
        className={`group flex cursor-pointer items-center gap-2 rounded-lg border-l-2 px-2.5 py-2 text-sm transition-colors ${
          active
            ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-text)]"
            : "border-transparent hover:bg-[var(--v-surface-3)]"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{song.title}</div>
          <div className="truncate text-[12px] text-[var(--v-text-faint)]">
            {song.authors.length ? song.authors.join(", ") : song.tags.slice(0, 2).join(" · ") || "-"}
          </div>
        </div>
        {confirm ? (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <button onClick={onDelete} className="grid h-8 place-items-center rounded px-2 text-[11px] font-semibold text-[var(--v-live)] hover:bg-[var(--v-live-soft)] focus-visible:ring-2 focus-visible:ring-[var(--v-live)] focus-visible:outline-none">
              Delete
            </button>
            <button
              onClick={() => setConfirm(false)}
              aria-label="Keep this song"
              className="grid h-8 w-8 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setConfirm(true);
            }}
            aria-label={`Delete ${song.title}`}
            className="v-row-action grid h-8 w-8 shrink-0 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-live)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-live)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </li>
  );
}

function EmptyState() {
  const tr = useT();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-[var(--v-surface-2)]">
        <Music4 className="h-8 w-8 text-[var(--v-text-faint)]" />
      </div>
      <div>
        <p className="font-display text-lg font-semibold">{tr("Select a song")}</p>
        <p className="text-sm text-[var(--v-text-faint)]">{tr("Pick from the library, or create / import a new one.")}</p>
      </div>
    </div>
  );
}

function SlideGrid({
  slides,
  rawSlides,
  stage,
  song,
  onRepeat,
  onRemove,
  onMove,
  onGoLive,
}: {
  slides: StageSlide[];
  rawSlides: Slide[];
  stage: StageController;
  /** Send a slide live: through the camera question when a capture fills the screen. */
  onGoLive: (idx: number) => void;
  order: string[];
  song: NonNullable<ReturnType<typeof useFullSong>["data"]>;
  onRepeat: (idx: number) => void;
  onRemove: (idx: number) => void;
  onMove: (idx: number, dir: -1 | 1) => void;
}) {
  // Map slides back to their arrangement item index (the "N:sectionId#i" prefix).
  const slidesByItem = useMemo(() => {
    const groups: { itemIdx: number; sectionId: string; slides: StageSlide[] }[] = [];
    slides.forEach((s, i) => {
      const raw = rawSlides[i];
      const itemIdx = Number((raw?.id ?? s.slideId ?? "0").split(":")[0]);
      const sectionId = raw?.sectionId ?? "";
      let g = groups.find((x) => x.itemIdx === itemIdx);
      if (!g) {
        g = { itemIdx, sectionId, slides: [] };
        groups.push(g);
      }
      g.slides.push(s);
    });
    return groups;
  }, [slides, rawSlides]);

  let flatIndex = -1;

  // Thumbnail size, remembered on this device. A big hall operator wants few
  // large slides; someone scanning a long hymn wants many small ones.
  const [thumb, setThumb] = useState(() => {
    try {
      const v = Number(localStorage.getItem("vifug:slide-thumb"));
      return v >= 140 && v <= 420 ? v : 220;
    } catch {
      return 220;
    }
  });
  const changeThumb = (v: number) => {
    setThumb(v);
    try {
      localStorage.setItem("vifug:slide-thumb", String(v));
    } catch {
      /* private window: the size just is not remembered */
    }
  };

  return (
    <div className="space-y-5">
      {slides.length > 0 && (
        <label className="flex items-center justify-end gap-2 text-[11px] text-[var(--v-text-faint)]">
          Slide size
          <input
            type="range"
            min={140}
            max={420}
            step={20}
            value={thumb}
            onChange={(e) => changeThumb(Number(e.target.value))}
            className="w-32"
            aria-label="Slide thumbnail size"
          />
        </label>
      )}
      {slidesByItem.map((group) => {
        const sec = song.sections.find((x) => x.id === group.sectionId);
        return (
          <div key={group.itemIdx}>
            <div className="mb-2 flex items-center gap-2">
              <SectionChip label={sec?.label ?? "Section"} type={sec?.type ?? "verse"} />
              <div className="ml-1 flex items-center gap-1">
                <button title="Move up" aria-label="Move this section earlier" onClick={() => onMove(group.itemIdx, -1)} className="grid h-7 w-7 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)] focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none">
                  <ChevronLeft className="h-3.5 w-3.5 rotate-90" />
                </button>
                <button title="Move down" aria-label="Move this section later" onClick={() => onMove(group.itemIdx, 1)} className="grid h-7 w-7 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)] focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none">
                  <ChevronRight className="h-3.5 w-3.5 rotate-90" />
                </button>
                <button title="Repeat section" aria-label="Repeat this section (sing it again)" onClick={() => onRepeat(group.itemIdx)} className="flex h-7 items-center gap-1 rounded px-2 text-[11px] text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)] focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none">
                  <Repeat className="h-3.5 w-3.5" /> repeat
                </button>
                <button title="Remove from order" aria-label="Remove this section from the order" onClick={() => onRemove(group.itemIdx)} className="grid h-7 w-7 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-live-soft)] hover:text-[var(--v-live)] focus-visible:ring-2 focus-visible:ring-[var(--v-live)] focus-visible:outline-none">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${thumb}px, 1fr))` }}>
              {group.slides.map((slide) => {
                flatIndex++;
                const idx = flatIndex;
                const isLive = stage.liveIndex === idx && stage.status === "live";
                const isPreview = stage.previewIndex === idx && !isLive;
                return (
                  <button
                    key={slide.slideId ?? idx}
                    onClick={() => stage.preview(idx)}
                    onDoubleClick={() => onGoLive(idx)}
                    className={`group relative flex aspect-video flex-col items-stretch overflow-hidden rounded-lg border-2 bg-black text-left transition-[transform,border-color,box-shadow] duration-150 ease-out ${
                      isLive
                        ? "v-live-pulse border-[var(--v-live)] ring-2 ring-[var(--v-live)]/40"
                        : isPreview
                          ? "border-[var(--v-accent)] ring-2 ring-[var(--v-accent)]/30 shadow-[0_0_16px_var(--v-accent-glow)]"
                          : "border-[var(--v-border)] hover:-translate-y-0.5 hover:border-[var(--v-accent)] hover:shadow-[0_4px_16px_rgba(0,0,0,0.5)]"
                    }`}
                  >
                    {/* The words, sized against the card so a bigger thumbnail
                        means bigger words rather than more empty black. */}
                    {/* items-stretch on the button and w-full here are not decoration: a <button> is
                        align-items:flex-start by default in the browser inside Electron 30, and a
                        size-contained box has no width of its own, so without them it shrank to its
                        padding and pushed the words into a sliver at the left edge. */}
                    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center px-2 text-center" style={{ containerType: "size" }}>
                      {slide.sourceLines.map((l, i) => (
                        <div key={i} className="font-lyric leading-tight text-white/90 line-clamp-2" style={{ fontSize: "clamp(11px, 5.2cqw, 22px)" }}>
                          {l}
                        </div>
                      ))}
                    </div>
                    {/* Label bar, the way ProPresenter draws one: the slide
                        number and its section, in the section's colour, so a
                        chorus is findable by colour from across the grid. */}
                    <div
                      className={`flex h-6 shrink-0 items-center gap-1.5 px-2 text-[11px] font-semibold ${
                        isLive ? "bg-[var(--v-live)] text-white" : isPreview ? "bg-[var(--v-accent)] text-black" : chipClass(sec?.type ?? "verse")
                      }`}
                    >
                      <span className="tabular-nums">{idx + 1}</span>
                      <span className="min-w-0 flex-1 truncate uppercase tracking-wide">{sec?.label ?? ""}</span>
                      {isLive && <span className="uppercase">Live</span>}
                      {isPreview && <span className="uppercase">Preview</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {!slides.length && (
        <p className="text-sm text-[var(--v-text-faint)]">This song has no lyrics yet. Click Edit to add sections.</p>
      )}
    </div>
  );
}

/**
 * Where the output currently is, in one line.
 *
 * This replaced a whole projector panel. Opening the output is no longer
 * something to be asked for, so the only thing left worth showing is whether
 * it is on a screen and which - plus a way back if it was closed on purpose,
 * since otherwise nothing short of unplugging the cable would bring it back.
 */
/**
 * The thin label above each dock in the broadcast shape.
 *
 * A streaming desk names every dock - Scenes, Sources, Audio Mixer, Controls
 * - and that naming is most of what makes such a layout readable at a glance:
 * three panes
 * of dense content in a row need to say which is which. It is deliberately
 * quiet, 28px of small caps, so it orients without competing with the content
 * underneath it.
 */
function DockTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-7 shrink-0 items-center border-b border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
      {children}
    </div>
  );
}

function ProjectorStatusLine({
  desktop,
  projector,
}: {
  desktop: ReturnType<typeof useDesktop>;
  projector: ReturnType<typeof useProjector>;
}) {
  const tr = useT();
  const { open, justDetected, targetDisplay, openProjector, closeProjector, displays } = projector;
  const { multiScreenCapable, extendedDesktop, screensAllowed, browserPlaced, findScreens } = projector;
  /*
   * A second monitor is attached but the browser has not been allowed to say
   * anything about it. Until now the only way to grant that was a menu item
   * behind a right-click on the preview - unfindable, and impossible on a
   * touch screen - so the app sat there insisting there was no second screen
   * while one was plugged in.
   */
  const needsScreenAccess = !desktop && multiScreenCapable && !screensAllowed && displays.length === 0;

  /*
   * The browser says something different from the desktop app, because it can
   * promise less. Chrome and Edge can put the window on a chosen monitor once
   * the operator allows it; every other browser opens a window they have to
   * drag across themselves. Saying "Projecting on DELL S2721" in a browser
   * that cannot know that would be a lie, and saying nothing would leave them
   * wondering whether the button worked.
   */
  const label = open
    ? targetDisplay
      ? `Projecting on ${targetDisplay.label}`
      : !desktop && !browserPlaced
        ? "Output open - drag it to your projector, then full screen"
        : "Projecting"
    : desktop && !targetDisplay
      ? "No second screen connected"
      : needsScreenAccess && extendedDesktop
        ? "Second screen found - allow access to open the output on it"
        : !desktop && targetDisplay
          // Naming it is the whole answer to "has it seen my projector?",
          // which a bare "Output closed" left the operator guessing at.
          ? `Output closed - ready on ${targetDisplay.label}`
          : !desktop && multiScreenCapable && !extendedDesktop
            ? tr("Output closed - no second screen detected")
            : "Output closed";

  return (
    <div className="mt-2.5 flex items-center gap-2 text-[12px]">
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
          open ? "bg-[var(--v-ok)]" : "bg-[var(--v-text-faint)]"
        }`}
      />
      <span className={`min-w-0 truncate ${justDetected ? "text-[var(--v-accent)]" : "text-[var(--v-text-faint)]"}`}>
        {justDetected ? "Screen detected - projecting" : label}
      </span>
      {open ? (
        <button
          onClick={closeProjector}
          className="ml-auto shrink-0 font-medium text-[var(--v-text-faint)] hover:text-[var(--v-live)]"
        >
          Close
        </button>
      ) : needsScreenAccess ? (
        /* The prompt only appears in response to a click, so this is the
           click. It lists the monitors by name; opening on one is the next
           click, which is also what the popup blocker requires. */
        <button
          onClick={() => void findScreens()}
          title="Lets this browser tell the app which monitors are attached, so the output can open on the projector instead of over your controls"
          className="ml-auto inline-flex h-6 shrink-0 items-center rounded px-1 font-medium text-[var(--v-accent)] hover:underline focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none"
        >
          {extendedDesktop ? tr("Allow screen access") : tr("Find my screens")}
        </button>
      ) : (
        (!desktop || targetDisplay) && (
          <button
            onClick={() => openProjector()}
            className="ml-auto inline-flex h-6 shrink-0 items-center rounded px-1 font-medium text-[var(--v-accent)] hover:underline focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none"
          >
            Project
          </button>
        )
      )}
    </div>
  );
}

/* ---------------- Phase 2: AI auto-follow ---------------- */

/**
 * Why it moved, in one word.
 *
 * Worth the space: "it heard the reference read out" and "it thinks that
 * sentence was a quotation" earn different amounts of trust from an
 * operator deciding whether to keep their hands off the keyboard.
 */
const WHY_LABEL: Record<FollowEvent["why"], string> = {
  command: "voice command",
  spoken: "slide words",
  sung: "sung",
  reference: "read out",
  quoted: "quoted",
  paraphrased: "paraphrase",
  version: "version",
};

function AutoFollowPanel({
  enabled,
  status,
  heard,
  events,
  live,
  phoneWaiting = false,
  onToggle,
  onPasteLink,
  scriptureOn,
  quotesOn,
  referenceLive,
  quoteLive,
  paraphraseLive,
  onPolicy,
  onPresent,
}: {
  enabled: boolean;
  status: string;
  heard: string;
  events: FollowEvent[];
  live: boolean;
  /** The phone is the microphone and has not connected yet. */
  phoneWaiting?: boolean;
  onToggle: (v: boolean) => void;
  /**
   * The song finder is on: a song it cannot find (a lyrics blog's song, say)
   * can still be brought in from a page the operator picks, by its link.
   */
  onPasteLink?: () => void;
  /** Following spoken Scripture is on - otherwise there is nothing to place. */
  scriptureOn: boolean;
  quotesOn: boolean;
  referenceLive: boolean;
  quoteLive: boolean;
  paraphraseLive: boolean;
  onPolicy: (kind: "reference" | "quoted" | "paraphrased", live: boolean) => void;
  /** Put a detection on the live screen now (it was waiting in Preview). */
  onPresent: (e: FollowEvent) => void;
}) {
  const tr = useT();
  const label = tr(
    status === "listening"
      ? "Listening…"
      : status === "connecting"
        ? phoneWaiting
          ? "Waiting for the phone's microphone…"
          : "Connecting…"
        : status === "unavailable"
          ? "No speech key set"
          : status === "error"
            ? "Could not start - see Settings"
            : enabled
              ? live
                ? "Ready"
                : "Waiting for live slide"
              : "Off",
  );
  return (
    <div className="border-b border-[var(--v-border)] p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
          <Ear className="h-3.5 w-3.5" /> {tr("AI auto-follow")}
        </span>
        <button
          onClick={() => onToggle(!enabled)}
          role="switch"
          aria-checked={enabled}
          aria-label="AI Auto-Follow"
          className={`relative h-5 w-9 rounded-full transition-colors after:absolute after:-inset-1.5 after:content-[''] focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--v-surface)] focus-visible:outline-none ${enabled ? "bg-[var(--v-accent)]" : "bg-[var(--v-surface-3)]"}`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-out ${enabled ? "translate-x-4" : "translate-x-0"}`}
          />
        </button>
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[var(--v-text-faint)]">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            status === "listening" ? "animate-pulse bg-[var(--v-ok)]" : status === "error" || status === "unavailable" ? "bg-[var(--v-live)]" : "bg-[var(--v-text-faint)]"
          }`}
        />
        {label}
      </p>
      {status === "listening" && heard && (
        <p className="mt-1 truncate rounded bg-[var(--v-surface-2)] px-2 py-1 text-[11px] italic text-[var(--v-text-dim)]">
          “…{heard}”
        </p>
      )}
      {status === "unavailable" && (
        <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
          Add your Deepgram key in Settings &rsaquo; AI auto-follow, or switch to the on-this-machine engine there.
        </p>
      )}

      {/* Where a heard passage goes, decided per kind of detection and put
          here, where the preacher can be watched, rather than in Settings.
          A reference read out is unmistakable and a quotation is a judgement,
          so they are set apart: the first can safely go straight out while
          the second waits for you, with its confidence beside it. */}
      {enabled && scriptureOn && (
        <div className="mt-2 space-y-1.5">
          {([
            ["reference", "Reference read out", referenceLive, true],
            ["quoted", "Verse quoted", quoteLive, quotesOn],
            ["paraphrased", "Verse paraphrased", paraphraseLive, quotesOn],
          ] as const)
            .filter(([, , , shown]) => shown)
            .map(([kind, label, isLive]) => (
              <div key={kind} className="flex items-center gap-2 text-[11px]">
                <span className="min-w-0 flex-1 truncate text-[var(--v-text-dim)]">{label}</span>
                <div role="group" aria-label={`${label}: where it goes`} className="flex shrink-0 overflow-hidden rounded-md border border-[var(--v-border)]">
                  {([
                    [false, "Preview"],
                    [true, "Live"],
                  ] as const).map(([v, text]) => (
                    <button
                      key={text}
                      type="button"
                      onClick={() => onPolicy(kind, v)}
                      aria-pressed={isLive === v}
                      className={`px-2 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
                        isLive === v
                          ? v
                            ? "bg-[var(--v-live)] font-semibold text-white"
                            : "bg-[var(--v-accent-soft)] font-semibold text-[var(--v-accent)]"
                          : "text-[var(--v-text-faint)] hover:bg-[var(--v-surface-2)]"
                      }`}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* What it has actually done, newest first.
          Handing the service to a machine is only comfortable if you can
          watch it work: without this, a slide moving on its own looks exactly
          like a slide moving because somebody leant on the keyboard. */}
      {events.length > 0 && (
        <ul className="mt-2 space-y-1">
          {events.slice(0, 4).map((e) => (
            <li key={e.id} className="flex items-center gap-1.5 text-[11px] leading-tight">
              {e.kind === "scripture" ? (
                <BookOpen className="h-3 w-3 shrink-0 text-[var(--v-accent)]" />
              ) : e.kind === "app" ? (
                <Mic className="h-3 w-3 shrink-0 text-[var(--v-accent)]" />
              ) : (
                <Music4 className="h-3 w-3 shrink-0 text-[var(--v-accent)]" />
              )}
              <span className="min-w-0 flex-1 truncate text-[var(--v-text-dim)]">{e.what}</span>
              {e.kind === "scripture" && e.confidence !== undefined && (
                <span
                  title="How sure the match is"
                  className={`shrink-0 tabular-nums ${e.confidence >= 90 ? "text-[var(--v-ok)]" : "text-amber-500"}`}
                >
                  {e.confidence}%
                </span>
              )}
              {e.kind === "scripture" && e.live === true && (
                <span className="shrink-0 rounded bg-[var(--v-live)] px-1 text-[10px] font-bold uppercase text-white">Live</span>
              )}
              {e.kind === "scripture" && e.live === false && e.query && (
                <button
                  type="button"
                  onClick={() => onPresent(e)}
                  aria-label={`Present ${e.what} now`}
                  className="shrink-0 rounded bg-[var(--v-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--v-accent)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
                >
                  Present
                </button>
              )}
              <span className="shrink-0 text-[10px] uppercase tracking-wide text-[var(--v-text-faint)]">
                {WHY_LABEL[e.why]}
              </span>
            </li>
          ))}
        </ul>
      )}

      {enabled && <p className="mt-1.5 text-[11px] text-[var(--v-text-faint)]">{tr("Manual next/prev always overrides.")}</p>}
      {enabled && onPasteLink && (
        <button onClick={onPasteLink} className="mt-1 text-[11px] text-[var(--v-accent)] hover:underline">
          {tr("Song not found? Paste a link to its lyrics")}
        </button>
      )}
    </div>
  );
}

/* ---------------- Service timer ---------------- */

/**
 * Operator control for the service timer.
 *
 * Lives in the sidebar rather than in Settings because it is used mid-service:
 * starting a countdown is a Sunday action, not a configuration one. The screen
 * tick-boxes are here too, so "put it on the stage monitor only" is one click
 * from where you start it.
 */
function TimerPanel({
  settings,
  patchSettings,
  onOpenSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  onOpenSettings: () => void;
}) {
  const tr = useT();
  const t: ServiceTimer = { ...DEFAULT_TIMER, ...(settings?.timer ?? {}) };
  const set = (patch: Partial<ServiceTimer>) => patchSettings({ timer: { ...t, ...patch } });

  // The panel is the one surface that needs a live reading while paused too,
  // so it ticks whenever the timer is on rather than only while running.
  const now = useServerNow(t.enabled || !!t.schedule?.autoStartAt);
  const ms = timerMs(t, now);
  const phase = timerPhase(t, ms);

  // Moving on when a scheduled item reaches zero. Only a page that is open can
  // do this, which is the operator's; every screen just draws what it finds.
  const sched = scheduleOf(t);
  useEffect(() => {
    const next = tickSchedule(t, now);
    if (next) patchSettings({ timer: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const mins = Math.floor(t.durationSec / 60);
  const secs = t.durationSec % 60;

  return (
    <div className="border-b border-[var(--v-border)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
          <TimerIcon className="h-3.5 w-3.5" /> {tr("Timer")}
        </span>
        <button
          onClick={() => set({ enabled: !t.enabled })}
          aria-pressed={t.enabled}
          title={tr("Countdown timer")}
          className={`inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none ${
            t.enabled
              ? "bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
              : "bg-[var(--v-surface-3)] text-[var(--v-text-faint)]"
          }`}
        >
          {t.enabled ? tr("On") : tr("Off")}
        </button>
      </div>

      {!t.enabled && sched.autoStartAt && sched.items.length > 0 && (
        <p className="mb-2 text-[12px] text-[var(--v-accent)]">
          Schedule starts by itself at {sched.autoStartAt}.
        </p>
      )}
      {t.enabled ? (
        <>
          <div
            className="mb-2 text-center font-mono text-3xl font-bold tabular-nums"
            style={{ color: phase === "over" ? "#ff5a5a" : phase === "warn" ? "#f4b740" : "var(--v-text)" }}
          >
            {formatTimer(ms)}
          </div>

          <div className="mb-2 flex gap-1.5">
            {t.running ? (
              <VButton variant="subtle" size="sm" className="flex-1" onClick={() => set(pausedTimer(t, now))}>
                Pause
              </VButton>
            ) : (
              <VButton
                variant="primary"
                size="sm"
                className="flex-1"
                onClick={() => set(t.frozenMs != null ? resumedTimer(t, now) : startedTimer(t, now))}
              >
                {t.frozenMs != null ? "Resume" : "Start"}
              </VButton>
            )}
            <VButton variant="subtle" size="sm" className="flex-1" onClick={() => set(resetTimer(t))}>
              Reset
            </VButton>
          </div>

          {/* How long. Countdown only - there is nothing to set for a count-up.
              This was behind "Set up" with everything else, which made the one
              control the feature is named after the hardest one to find. */}
          {t.mode === "countdown" && (
            <div className="mb-2">
              <div className="mb-1.5 flex items-center gap-1.5">
                <input
                  type="number" min={0} max={599} value={mins} aria-label="Minutes"
                  onChange={(e) => set({ ...resetTimer(t), durationSec: Math.max(0, Number(e.target.value) || 0) * 60 + secs })}
                  className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-center text-sm tabular-nums outline-none focus:border-[var(--v-accent)]"
                />
                <span className="text-[11px] text-[var(--v-text-faint)]">min</span>
                <input
                  type="number" min={0} max={59} value={secs} aria-label="Seconds"
                  onChange={(e) => set({ ...resetTimer(t), durationSec: mins * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0)) })}
                  className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-center text-sm tabular-nums outline-none focus:border-[var(--v-accent)]"
                />
                <span className="text-[11px] text-[var(--v-text-faint)]">sec</span>
              </div>
              {/* The lengths a service actually uses, one click each. */}
              <div className="flex gap-1">
                {[5, 10, 15, 30].map((m) => (
                  <button
                    key={m}
                    onClick={() => set({ ...resetTimer(t), durationSec: m * 60 })}
                    className={`flex-1 rounded-md border py-1 text-[11px] transition-colors ${
                      t.durationSec === m * 60
                        ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                        : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mb-2 flex items-center gap-1.5">
            <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Where</span>
            <select
              aria-label="Timer position"
              value={t.position}
              onChange={(e) => set({ position: e.target.value as ServiceTimer["position"] })}
              className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-[12px] outline-none focus:border-[var(--v-accent)]"
            >
              <option value="top-left">Top left</option>
              <option value="top-right">Top right</option>
              <option value="bottom-left">Bottom left</option>
              <option value="bottom-right">Bottom right</option>
              <option value="center">Centre (fills the screen)</option>
            </select>
          </div>
          {sched.items.length > 0 && (
            <div className="mb-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--v-text-faint)]">Schedule</span>
                <span className="text-[11px] text-[var(--v-text-faint)]">
                  {sched.active ? (sched.waiting ? "waiting for start time" : `${sched.index + 1} of ${sched.items.length}`) : `${sched.items.length} items`}
                </span>
              </div>
              <ol className="mb-2 max-h-40 space-y-0.5 overflow-y-auto">
                {(() => {
                  const times = scheduleTimes(sched.items, now);
                  return sched.items.map((it, i) => {
                    const cur = sched.active && i === sched.index;
                    return (
                      <li key={it.id}>
                        <button
                          onClick={() => patchSettings({ timer: enterItem(t, i, now) })}
                          title="Jump to this item"
                          className={`flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-[12px] ${
                            cur ? "bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"
                          }`}
                        >
                          <span className="min-w-0 truncate">{it.title}</span>
                          <span className="shrink-0 tabular-nums text-[11px] opacity-75">
                            {sched.active ? clockText(times[i].start) : formatTimer(it.durationSec * 1000)}
                          </span>
                        </button>
                      </li>
                    );
                  });
                })()}
              </ol>
              {sched.active ? (
                <div className="flex gap-1.5">
                  <VButton variant="subtle" size="sm" className="flex-1" onClick={() => set(prevItem(t, now))}>Back</VButton>
                  <VButton variant="subtle" size="sm" className="flex-1" disabled={sched.index + 1 >= sched.items.length} onClick={() => set(nextItem(t, now))}>Next</VButton>
                  <VButton variant="subtle" size="sm" className="flex-1" onClick={() => set(stopSchedule(t))}>Stop</VButton>
                </div>
              ) : (
                <>
                  <VButton variant="primary" size="sm" className="w-full" onClick={() => set(startSchedule(t, now))}>
                    Start schedule
                  </VButton>
                  {sched.autoStartAt && (
                    <p className="mt-1.5 text-[11px] text-[var(--v-text-faint)]">Starts by itself at {sched.autoStartAt}.</p>
                  )}
                </>
              )}
            </div>
          )}
          {/* Everything else about the timer lives in Settings > Timer, so this
              panel stays the few controls used mid-service. */}
          <button
            onClick={onOpenSettings}
            className="w-full text-left text-[12px] text-[var(--v-text-faint)] hover:text-[var(--v-text-dim)]"
          >
            More timer settings: schedule, screens, size, background...
          </button>
        </>
      ) : null}
    </div>
  );
}

/* ---------------- Audio mixer (the OBS source address moved to Settings) ---------------- */

function StreamPanel({
  settings,
  patchSettings,
  phoneConnected = false,
}: {
  phoneConnected?: boolean;
  settings: AppSettings | undefined;
  patchSettings: (patch: Partial<AppSettings>) => void;
}) {
  const tr = useT();
  const mediaVolume = settings?.stream?.mediaVolume ?? 100;

  const setStream = (patch: Partial<NonNullable<AppSettings["stream"]>>) =>
    patchSettings({
      stream: {
        // Spread the whole existing block first: a settings patch replaces
        // `stream` wholesale, so listing fields by hand meant every new one
        // silently reset whichever sibling the caller forgot.
        ...settings?.stream,
        canvas: settings?.stream?.canvas ?? "1920x1080",
        fps: settings?.stream?.fps ?? 30,
        bitrateKbps: settings?.stream?.bitrateKbps ?? 4500,
        encoder: settings?.stream?.encoder ?? "x264",
        ...patch,
      },
    });

  // Preserves sibling fields (device, mute, noise reduction) - a shallow
  // settings patch replaces the whole `audio` object, so any caller that
  // built one from scratch was silently dropping whichever fields it forgot.
  const setAudio = (patch: Partial<NonNullable<AppSettings["audio"]>>) =>
    patchSettings({
      audio: {
        inputDeviceId: settings?.audio?.inputDeviceId ?? null,
        inputLabel: settings?.audio?.inputLabel ?? null,
        muted: settings?.audio?.muted ?? false,
        // Spread the whole stored block, not a hand-listed copy of it: the
        // list is exactly what this comment warns about, and it had already
        // fallen behind - a mic change from the mixer wiped the chosen
        // output device with it.
        ...settings?.audio,
        ...patch,
      },
    });

  return (
    <div className="border-b border-[var(--v-border)] p-3">
      {/* Stream / OBS source: its address and layout moved to Settings > Streaming
          & output (see components/stream-source-card.tsx). Only the Audio Mixer,
          which is used during a service, stays here. */}
      {/* Audio Mixer: one channel strip per audio source the app actually
          has - the microphone Auto-Follow listens on, and whatever background
          video is currently playing. Muting a channel here is the same
          "mute", not two different ideas: the mic strip pauses Auto-Follow
          listening while muted, and the media strip remembers its volume so
          unmuting restores exactly where it was. */}
      <div>
        <span className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
          <SlidersHorizontal className="h-3.5 w-3.5" /> {tr("Audio mixer")}
        </span>
        <div className="grid grid-cols-2 gap-3">
          <MicChannel
            deviceId={settings?.audio?.inputDeviceId ?? null}
            deviceLabel={settings?.audio?.inputLabel ?? null}
            muted={settings?.audio?.muted ?? false}
            noiseSuppression={settings?.audio?.noiseSuppression ?? false}
            echoCancellation={settings?.audio?.echoCancellation ?? false}
            listenDeviceId={settings?.audio?.listenDeviceId ?? null}
            onChangeListenDevice={(dev) => setAudio({ listenDeviceId: dev?.deviceId ?? null })}
            onToggleEchoCancellation={(v) => setAudio({ echoCancellation: v })}
            mixerFeed={settings?.audio?.mixerFeed ?? "auto"}
            onChangeMixerFeed={(v) => setAudio({ mixerFeed: v })}
            onChangeDevice={(dev) =>
              patchSettings({
                autoFollowPhoneMic: false,
                audio: { ...settings?.audio, inputDeviceId: dev?.deviceId ?? null, inputLabel: dev?.label ?? null },
              })
            }
            phone={{
              selected: settings?.autoFollowPhoneMic ?? false,
              connected: phoneConnected,
              onSelect: () =>
                patchSettings({
                  autoFollowPhoneMic: true,
                  autoFollowPhoneMicRoom: settings?.autoFollowPhoneMicRoom ?? newPhoneMicRoom(),
                }),
            }}
            onToggleMute={() => setAudio({ muted: !(settings?.audio?.muted ?? false) })}
            onToggleNoiseSuppression={(v) => setAudio({ noiseSuppression: v })}
          />
          <MediaChannel
            volume={mediaVolume}
            muted={settings?.stream?.mediaMuted ?? false}
            onChangeVolume={(v) => setStream({ mediaVolume: v })}
            onToggleMute={() => setStream({ mediaMuted: !(settings?.stream?.mediaMuted ?? false) })}
            outputDeviceId={settings?.audio?.outputDeviceId ?? null}
            onChangeOutput={(dev) => setAudio({ outputDeviceId: dev?.deviceId ?? null, outputLabel: dev?.label ?? null })}
          />
        </div>
        {/* Master out. The two strips above are sources; this is the one
            switch that silences whatever is coming out of the speakers,
            wherever it started - the thing a desk reaches for when a video
            starts talking over the preacher. */}
        <OutputChannel
          muted={settings?.audio?.outputMuted ?? false}
          deviceLabel={settings?.audio?.outputLabel ?? null}
          onToggleMute={() => setAudio({ outputMuted: !(settings?.audio?.outputMuted ?? false) })}
        />
      </div>
    </div>
  );
}

/** Mixer strip: mic device, live meter (via "Test"), and a mute that pauses Auto-Follow. */
function MicChannel({
  deviceId,
  deviceLabel,
  muted,
  noiseSuppression,
  echoCancellation,
  listenDeviceId,
  onChangeListenDevice,
  onToggleEchoCancellation,
  mixerFeed,
  onChangeMixerFeed,
  onChangeDevice,
  onToggleMute,
  onToggleNoiseSuppression,
  phone,
}: {
  mixerFeed: "auto" | "on" | "off";
  onChangeMixerFeed: (v: "auto" | "on" | "off") => void;
  echoCancellation: boolean;
  listenDeviceId: string | null;
  onChangeListenDevice: (dev: AudioOutputDevice | null) => void;
  onToggleEchoCancellation: (v: boolean) => void;
  phone?: PhoneMicChoice;
  deviceId: string | null;
  deviceLabel: string | null;
  muted: boolean;
  noiseSuppression: boolean;
  onChangeDevice: (device: { deviceId: string; label: string } | null) => void;
  onToggleMute: () => void;
  onToggleNoiseSuppression: (v: boolean) => void;
}) {
  const tr = useT();
  const { level, active } = useMicLevel();
  /*
   * The mic is only opened while this strip is actually on screen.
   *
   * It sits at the bottom of a rail that scrolls, so "rendered" is not the
   * same as "being looked at", and holding the device the whole service to
   * draw a meter nobody can see would light the operating system's recording
   * indicator for no reason. Muting the channel lets go of it too - a muted
   * mic that is still open is exactly what a mute button is supposed to
   * prevent.
   */
  const stripRef = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const el = stripRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => setOnScreen(entries.some((e) => e.isIntersecting)), {
      threshold: 0.2,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [pageVisible, setPageVisible] = useState(() =>
    typeof document === "undefined" ? true : document.visibilityState === "visible",
  );
  useEffect(() => {
    const onVis = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  useMicMonitor({
    enabled: onScreen && pageVisible && !muted,
    phone: phone?.selected ?? false,
    deviceId,
    noiseSuppression,
    echoCancellation,
  });

  return (
    <div ref={stripRef} className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2.5">
      <div className="mb-1.5 flex items-center gap-2">
        {/* The device, not just the word "Microphone": on a desk with three
            inputs, which one this strip is metering is the thing worth
            knowing at a glance. */}
        <span
          className="min-w-0 truncate text-[12px] font-medium text-[var(--v-text-dim)]"
          title={phone?.selected ? tr("My phone") : deviceLabel ?? tr("System default microphone")}
        >
          {phone?.selected ? tr("My phone") : deviceLabel || tr("Microphone")}
        </span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--v-text-faint)]">
          {dbLabel(muted ? 0 : level)}
        </span>
        <span className="flex-1" />
        <button
          onClick={onToggleMute}
          title={muted ? tr("Unmute - resumes Auto-Follow") : tr("Mute - pauses Auto-Follow listening")}
          aria-label={muted ? tr("Unmute the microphone") : tr("Mute the microphone")}
          aria-pressed={muted}
          className={`grid h-7 w-7 place-items-center rounded-md focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none ${muted ? "text-[var(--v-live)]" : "text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"}`}
        >
          {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>
      </div>
      <VuMeter level={muted ? 0 : level} idle={!active || muted} />
      <div className={`mt-2 ${muted ? "pointer-events-none opacity-40" : ""}`}>
        <MicPicker
          deviceId={deviceId}
          onChange={onChangeDevice}
          noiseSuppression={noiseSuppression}
          onNoiseSuppressionChange={onToggleNoiseSuppression}
          echoCancellation={echoCancellation}
          onEchoCancellationChange={onToggleEchoCancellation}
          mixerFeed={mixerFeed}
          onMixerFeedChange={onChangeMixerFeed}
          listenDeviceId={listenDeviceId}
          onListenDeviceChange={onChangeListenDevice}
          phone={phone}
        />
      </div>
      {muted && <p className="mt-1.5 text-[11px] text-[var(--v-live)]">Muted - Auto-Follow is not listening.</p>}
    </div>
  );
}

/** Mixer strip: a real level meter tapped off whatever video is on air, plus its volume/mute. */
function MediaChannel({
  volume,
  muted,
  onChangeVolume,
  onToggleMute,
  outputDeviceId,
  onChangeOutput,
}: {
  volume: number;
  muted: boolean;
  onChangeVolume: (v: number) => void;
  onToggleMute: () => void;
  /** The speakers or headset media plays through - the same choice as Settings → General → Sound output. */
  outputDeviceId: string | null;
  onChangeOutput: (dev: AudioOutputDevice | null) => void;
}) {
  const tr = useT();
  const { level, active } = useMediaLevel();
  return (
    <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2.5">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="min-w-0 truncate text-[12px] font-medium text-[var(--v-text-dim)]">{tr("Media")}</span>
        {/* The reading, where a desk puts it: beside the name, above the
            meter it belongs to. */}
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--v-text-faint)]">
          {dbLabel(muted ? 0 : level)}
        </span>
        <span className="flex-1" />
        <button
          onClick={onToggleMute}
          title={muted ? tr("Unmute") : tr("Mute")}
          aria-label={muted ? tr("Unmute video sound") : tr("Mute video sound")}
          aria-pressed={muted}
          className={`grid h-7 w-7 place-items-center rounded-md focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none ${muted ? "text-[var(--v-live)]" : "text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"}`}
        >
          {muted || volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      </div>
      <VuMeter level={muted ? 0 : level} idle={!active || muted} />
      <input
        type="range"
        min={0}
        max={100}
        value={volume}
        disabled={muted}
        onChange={(e) => onChangeVolume(Number(e.target.value))}
        aria-label={tr("Volume")}
        className="mt-2 w-full accent-[var(--v-accent)] disabled:opacity-40"
      />
      <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
        {active ? tr("{volume}% - playing", { volume }) : tr("Nothing with sound is playing.")}
      </p>
      <div className="mt-2">
        <SpeakerPicker compact deviceId={outputDeviceId} onChange={onChangeOutput} />
      </div>
    </div>
  );
}

/**
 * Master output strip: which speakers the app is playing through, and one
 * button that silences all of it. Sits under the two source strips because
 * that is the order sound travels - mic and media in, one output out.
 */
function OutputChannel({
  muted,
  deviceLabel,
  onToggleMute,
}: {
  muted: boolean;
  deviceLabel: string | null;
  onToggleMute: () => void;
}) {
  const tr = useT();
  return (
    <div
      className={`mt-3 flex items-center gap-2.5 rounded-lg border p-2.5 ${
        muted ? "border-[var(--v-live)]/50 bg-[var(--v-live-soft)]" : "border-[var(--v-border)] bg-[var(--v-surface-2)]"
      }`}
    >
      <button
        onClick={onToggleMute}
        title={muted ? tr("Unmute the app's sound output") : tr("Mute everything the app plays")}
        aria-pressed={muted}
        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[12px] focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:outline-none ${
          muted
            ? "border-[var(--v-live)] text-[var(--v-live)]"
            : "border-[var(--v-border)] text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
        }`}
      >
        {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        {muted ? tr("Muted") : tr("Mute")}
      </button>
      <div className="min-w-0">
        <span className="block text-[12px] font-medium text-[var(--v-text-dim)]">Sound output</span>
        <span className="block truncate text-[11px] text-[var(--v-text-faint)]">
          {muted
            ? "Nothing the app plays is being heard."
            : deviceLabel ?? tr("System default device")}
        </span>
      </div>
    </div>
  );
}

/* ---------------- Live history ---------------- */

function HistoryPanel({
  entries,
  onRecall,
  onClear,
}: {
  entries: LiveHistoryEntry[];
  onRecall: (e: LiveHistoryEntry) => void;
  onClear: () => void;
}) {
  const fmt = (at: number) => {
    const d = new Date(at);
    const today = new Date().toDateString() === d.toDateString();
    return today
      ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleDateString([], { month: "short", day: "numeric" }) +
          " · " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-[var(--v-border)] px-5 py-3">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
          {entries.length ? `${entries.length} item${entries.length === 1 ? "" : "s"} shown live` : "Live history"}
        </span>
        {entries.length > 0 && (
          <button
            onClick={onClear}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear history
          </button>
        )}
      </div>
      {entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-[var(--v-text-faint)]">
          <History className="h-8 w-8" />
          <p className="text-sm">Nothing has gone live yet.</p>
          <p className="text-xs">Songs and Bible passages appear here as you present them.</p>
        </div>
      ) : (
        <div className="v-scroll flex-1 overflow-y-auto p-3">
          {entries.map((e) => (
            <button
              key={e.id}
              onClick={() => onRecall(e)}
              className="mb-1.5 flex w-full items-center gap-3 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 py-2.5 text-left transition-colors hover:border-[var(--v-accent)]/50 hover:bg-[var(--v-surface-3)]"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-[var(--v-accent-soft)] text-[var(--v-accent)]">
                {e.kind === "lyric" ? <Music4 className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {e.kind === "lyric" ? e.title : e.caption}
                </span>
                <span className="block truncate text-[12px] text-[var(--v-text-faint)]">
                  {e.kind === "lyric" ? "Song" : e.title}
                </span>
              </span>
              <span className="shrink-0 text-[12px] text-[var(--v-text-faint)]">{fmt(e.at)}</span>
              <PlayCircle className="h-4 w-4 shrink-0 text-[var(--v-text-faint)]" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Phase 4: Service plans (playlists) ---------------- */

function PlansPanel({
  onCueSong,
  onCueScripture,
}: {
  onCueSong: (songId: string) => void;
  onCueScripture: (ref: string, versionId?: string) => void;
}) {
  const plans = usePlaylists();
  const create = useCreatePlaylist();
  const rename = useRenamePlaylist();
  const del = useDeletePlaylist();
  const saveItems = useSavePlaylistItems();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const plan = usePlaylist(selectedId);
  const [songQuery, setSongQuery] = useState("");
  const songs = useSongList(songQuery);
  const allSongs = useSongList(""); // for resolving titles of already-added items, regardless of search
  const manifest = useBibleManifest();
  const versions = manifest.data?.versions ?? [];

  // Working copy of items (persist on change).
  const [items, setItems] = useState<DraftItem[]>([]);
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (plan.data && loadedFor.current !== selectedId) {
      loadedFor.current = selectedId;
      setItems(
        plan.data.items.map((it) => ({
          itemType: it.itemType as PlaylistItemType,
          songId: it.songId,
          scriptureRef: it.scriptureRef,
          scriptureVersion: it.scriptureVersion,
          label: it.label,
        })),
      );
    }
  }, [plan.data, selectedId]);

  const persist = useCallback(
    (next: DraftItem[]) => {
      setItems(next);
      if (selectedId) saveItems.mutate({ id: selectedId, items: next });
    },
    [selectedId, saveItems],
  );

  const songTitle = (id: string | null | undefined) =>
    allSongs.data?.find((s) => s.id === id)?.title ?? "Unknown song";

  const [newName, setNewName] = useState("");
  const [addSongOpen, setAddSongOpen] = useState(false);
  const [addScriptureOpen, setAddScriptureOpen] = useState(false);

  const addItem = (it: DraftItem) => persist([...items, it]);
  const removeItem = (i: number) => persist(items.filter((_, idx) => idx !== i));
  const moveItem = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    persist(next);
  };
  const cue = (it: DraftItem) => {
    if (it.itemType === "song" && it.songId) onCueSong(it.songId);
    else if (it.itemType === "scripture" && it.scriptureRef)
      onCueScripture(it.scriptureRef, it.scriptureVersion ?? undefined);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      {/* Plan list - above the plan itself on a narrow screen, beside it on a
          desktop (see the presentations panel for the same reasoning). */}
      <div className="flex max-h-[40vh] w-full shrink-0 flex-col border-b border-[var(--v-border)] md:max-h-none md:w-64 md:border-b-0 md:border-r">
        <div className="border-b border-[var(--v-border)] p-3">
          <div className="flex gap-1.5">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newName.trim()) {
                  create.mutate(
                    { name: newName.trim() },
                    { onSuccess: (d) => { setSelectedId(d.id); loadedFor.current = null; } },
                  );
                  setNewName("");
                }
              }}
              placeholder="New service plan…"
              aria-label="New service plan name"
              className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
            />
            <VButton
              variant="subtle"
              size="sm"
              aria-label="Create service plan"
              title="Create service plan"
              onClick={() => {
                if (!newName.trim()) return;
                create.mutate(
                  { name: newName.trim() },
                  { onSuccess: (d) => { setSelectedId(d.id); loadedFor.current = null; } },
                );
                setNewName("");
              }}
            >
              <Plus className="h-4 w-4" />
            </VButton>
          </div>
        </div>
        <div className="v-scroll min-h-0 flex-1 overflow-y-auto p-2">
          {plans.data?.length === 0 && (
            <p className="px-2 py-6 text-center text-xs text-[var(--v-text-faint)]">
              No service plans yet.
            </p>
          )}
          <ul className="space-y-0.5">
            {plans.data?.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => { setSelectedId(p.id); loadedFor.current = null; }}
                  className={`group flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                    p.id === selectedId
                      ? "bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                      : "hover:bg-[var(--v-surface-3)]"
                  }`}
                >
                  <ListChecks className="h-4 w-4 shrink-0 opacity-70" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <Trash2
                    className="hidden h-3.5 w-3.5 shrink-0 text-[var(--v-text-faint)] hover:text-[var(--v-danger)] group-hover:block"
                    onClick={(e) => {
                      e.stopPropagation();
                      del.mutate(p.id);
                      if (selectedId === p.id) setSelectedId(null);
                    }}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Plan editor */}
      <div className="flex min-w-0 flex-1 flex-col">
        {!selectedId || !plan.data ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-[var(--v-surface-2)]">
              <ListChecks className="h-8 w-8 text-[var(--v-text-faint)]" />
            </div>
            <div>
              <p className="font-display text-lg font-semibold">Select a plan</p>
              <p className="text-sm text-[var(--v-text-faint)]">Pick one on the left, or name a new one and press +.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-[var(--v-border)] px-5 py-3">
              <input
                defaultValue={plan.data.playlist.name}
                key={plan.data.playlist.id}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== plan.data!.playlist.name)
                    rename.mutate({ id: selectedId, name: v });
                }}
                className="min-w-0 flex-1 bg-transparent font-display text-lg font-semibold outline-none"
              />
              <label className="flex items-center gap-1.5 text-xs text-[var(--v-text-faint)]">
                <CalendarDays className="h-3.5 w-3.5" />
                <input
                  type="date"
                  defaultValue={plan.data.playlist.serviceDate ?? ""}
                  onChange={(e) => rename.mutate({ id: selectedId, serviceDate: e.target.value || null })}
                  className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1 text-xs outline-none focus:border-[var(--v-accent)]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--v-border)] px-5 py-2">
              <VButton variant="subtle" size="sm" onClick={() => setAddSongOpen((v) => !v)}>
                <Music4 className="h-4 w-4" /> Add song
              </VButton>
              <VButton variant="subtle" size="sm" onClick={() => setAddScriptureOpen((v) => !v)}>
                <BookOpen className="h-4 w-4" /> Add scripture
              </VButton>
              <VButton
                variant="subtle"
                size="sm"
                onClick={() => addItem({ itemType: "header", label: "Section" })}
              >
                <Plus className="h-4 w-4" /> Header
              </VButton>
              <VButton
                variant="subtle"
                size="sm"
                onClick={() => addItem({ itemType: "blank", label: "Blank" })}
              >
                <Square className="h-4 w-4" /> Blank
              </VButton>
            </div>

            {/* Song picker */}
            {addSongOpen && (
              <div className="border-b border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--v-text-faint)]" />
                  <input
                    autoFocus
                    value={songQuery}
                    onChange={(e) => setSongQuery(e.target.value)}
                    placeholder="Search songs by title, author or tag…"
                    className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] py-1.5 pl-8 pr-2 text-sm outline-none focus:border-[var(--v-accent)]"
                  />
                </div>
                <div className="v-scroll flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                  {songs.data?.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => { addItem({ itemType: "song", songId: s.id }); setAddSongOpen(false); setSongQuery(""); }}
                      className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] px-2.5 py-1 text-xs hover:border-[var(--v-accent)]"
                    >
                      {s.title}
                    </button>
                  ))}
                  {songs.data?.length === 0 && (
                    <p className="w-full py-3 text-center text-xs text-[var(--v-text-faint)]">No songs match "{songQuery}".</p>
                  )}
                </div>
              </div>
            )}

            {/* Scripture picker */}
            {addScriptureOpen && (
              <ScriptureAdd
                versions={versions.map((v) => ({ id: v.id, label: v.label, abbr: versionAbbr(v) }))}
                onAdd={(ref, versionId) => {
                  addItem({ itemType: "scripture", scriptureRef: ref, scriptureVersion: versionId });
                  setAddScriptureOpen(false);
                }}
              />
            )}

            <div className="v-scroll min-h-0 flex-1 overflow-y-auto p-4">
              {items.length === 0 && (
                <p className="py-8 text-center text-sm text-[var(--v-text-faint)]">
                  Empty plan. Add songs, scripture, headers or blanks.
                </p>
              )}
              <ol className="space-y-1.5">
                {items.map((it, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 py-2"
                  >
                    <GripVertical className="h-4 w-4 shrink-0 text-[var(--v-text-faint)]" />
                    <span className="w-6 shrink-0 text-center text-xs text-[var(--v-text-faint)]">{i + 1}</span>
                    {it.itemType === "header" ? (
                      <input
                        defaultValue={it.label ?? ""}
                        onBlur={(e) => {
                          const next = [...items];
                          next[i] = { ...it, label: e.target.value };
                          persist(next);
                        }}
                        className="min-w-0 flex-1 bg-transparent text-sm font-semibold uppercase tracking-wide text-[var(--v-accent)] outline-none"
                      />
                    ) : (
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <ItemBadge type={it.itemType} />
                          <span className="truncate text-sm">
                            {it.itemType === "song"
                              ? songTitle(it.songId)
                              : it.itemType === "scripture"
                                ? `${it.scriptureRef}${it.scriptureVersion ? ` · ${it.scriptureVersion.toUpperCase()}` : ""}`
                                : it.label || "Blank"}
                          </span>
                        </div>
                      </div>
                    )}
                    {(it.itemType === "song" || it.itemType === "scripture") && (
                      <button
                        onClick={() => cue(it)}
                        title="Cue into stage"
                        className="flex shrink-0 items-center gap-1 rounded-md border border-[var(--v-accent)]/40 bg-[var(--v-accent-soft)] px-2 py-1 text-xs font-medium text-[var(--v-accent)] hover:bg-[var(--v-accent)]/20"
                      >
                        <PlayCircle className="h-3.5 w-3.5" /> Cue
                      </button>
                    )}
                    <div className="flex shrink-0 items-center">
                      <button onClick={() => moveItem(i, -1)} className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)]">
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => moveItem(i, 1)} className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)]">
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => removeItem(i)} className="rounded p-1 text-[var(--v-text-faint)] hover:text-[var(--v-danger)]">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ItemBadge({ type }: { type: PlaylistItemType }) {
  const map: Record<PlaylistItemType, { label: string; cls: string }> = {
    song: { label: "SONG", cls: "text-[var(--v-accent)]" },
    scripture: { label: "SCRIPTURE", cls: "text-emerald-400" },
    blank: { label: "BLANK", cls: "text-[var(--v-text-faint)]" },
    header: { label: "HEADER", cls: "text-[var(--v-text-faint)]" },
  };
  const m = map[type];
  return (
    <span className={`shrink-0 rounded bg-[var(--v-surface-3)] px-1.5 py-0.5 text-[11px] font-semibold tracking-wide ${m.cls}`}>
      {m.label}
    </span>
  );
}

function ScriptureAdd({
  versions,
  onAdd,
}: {
  versions: { id: string; label: string; abbr: string }[];
  onAdd: (ref: string, versionId?: string) => void;
}) {
  const [ref, setRef] = useState("");
  const [ver, setVer] = useState(versions[0]?.id ?? "");
  const manifest = useBibleManifest();
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const version = manifest.data?.versions.find((v) => v.id === ver);

  // If what's typed parses as a clean reference ("John 3:16"), don't bother
  // searching - Add already jumps straight there. Otherwise, treat it as a
  // keyword search across the selected version's full text, same as the
  // Bible tab's own search.
  useEffect(() => {
    const q = ref.trim();
    if (!manifest.data || !version || q.length < 3 || parseReference(q, manifest.data)) {
      setHits(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(() => {
      searchVersion(version, manifest.data!, q, 12).then((res) => {
        if (!cancelled) { setHits(res); setSearching(false); }
      });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [ref, version, manifest.data]);

  const add = (reference: string) => {
    onAdd(reference, ver);
    setRef("");
    setHits(null);
  };

  return (
    <div className="border-b border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          autoFocus
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && ref.trim()) add(ref.trim()); }}
          placeholder="Reference (John 3:16-18) or search by words…"
          className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] px-2 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
        />
        <select
          value={ver}
          onChange={(e) => setVer(e.target.value)}
          className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] px-2 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
        >
          {versions.map((v) => (
            <option key={v.id} value={v.id} title={v.label}>{v.abbr}</option>
          ))}
        </select>
        <VButton variant="subtle" size="sm" onClick={() => ref.trim() && add(ref.trim())}>
          <Plus className="h-4 w-4" /> Add
        </VButton>
      </div>
      {searching && <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">Searching…</p>}
      {hits && hits.length > 0 && (
        <div className="v-scroll mt-2 max-h-40 space-y-1 overflow-y-auto">
          {hits.map((h) => (
            <button
              key={`${h.code}-${h.chapter}-${h.verse}`}
              onClick={() => add(`${h.name} ${h.chapter}:${h.verse}`)}
              className="block w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] px-2.5 py-1.5 text-left text-xs hover:border-[var(--v-accent)]"
            >
              <span className="font-medium text-[var(--v-accent)]">{h.name} {h.chapter}:{h.verse}</span>
              <span className="ml-1.5 text-[var(--v-text-dim)]">{h.text}</span>
            </button>
          ))}
        </div>
      )}
      {hits && hits.length === 0 && !searching && (
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">No matches for "{ref.trim()}".</p>
      )}
    </div>
  );
}


/* ---------------- Phase 2: Translate modal ---------------- */

function TranslateModal({
  song,
  songId,
  initialLang,
  onClose,
}: {
  song: NonNullable<ReturnType<typeof useFullSong>["data"]>;
  songId: string | null;
  initialLang: string;
  onClose: () => void;
}) {
  const [lang, setLang] = useState(initialLang || "ido");
  const translationsQ = useTranslations(songId);
  const save = useSaveTranslation(songId);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  // Seed drafts from stored translations whenever lang / data changes.
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const s of song.sections) {
      const tr = translationsQ.data?.find((t) => t.sectionId === s.id && t.lang === lang);
      next[s.id] = tr?.lyrics ?? "";
    }
    setDrafts(next);
  }, [lang, translationsQ.data, song.sections]);

  const [savedId, setSavedId] = useState<string | null>(null);

  const dialog = useDialog();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div ref={dialog.ref} {...dialog.dialogProps} aria-labelledby="translations-title" className="focus:outline-none flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--v-border)] px-5 py-3">
          <div>
            <h2 id="translations-title" className="font-display text-lg font-semibold">Translations</h2>
            <p className="text-xs text-[var(--v-text-faint)]">{song.song.title}</p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1.5 text-sm outline-none"
            >
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
            <button onClick={onClose} aria-label="Close translations" className="text-[var(--v-text-faint)] hover:text-[var(--v-text)]">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="v-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {song.sections.map((s) => (
            <div key={s.id}>
              <div className="mb-1.5 flex items-center gap-2">
                <SectionChip label={s.label} type={s.type} />
                <span className="text-[12px] text-[var(--v-text-faint)]">→ {langLabel(lang)}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <pre className="whitespace-pre-wrap rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2.5 font-lyric text-xs text-[var(--v-text-dim)]">
                  {s.lyrics}
                </pre>
                <textarea
                  value={drafts[s.id] ?? ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [s.id]: e.target.value }))}
                  onBlur={() => {
                    const val = (drafts[s.id] ?? "").trim();
                    save.mutate(
                      { sectionId: s.id, lang, lyrics: val },
                      { onSuccess: () => { setSavedId(s.id); setTimeout(() => setSavedId(null), 1200); } },
                    );
                  }}
                  placeholder={`${langLabel(lang)} translation…`}
                  rows={s.lyrics.split("\n").length}
                  className="w-full resize-none rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2.5 font-lyric text-xs outline-none focus:border-[var(--v-accent)]"
                />
              </div>
              {savedId === s.id && (
                <span className="mt-1 flex items-center gap-1 text-[11px] text-[var(--v-ok)]">
                  <Check className="h-3 w-3" /> Saved
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--v-border)] px-5 py-3">
          <p className="text-[12px] text-[var(--v-text-faint)]">
            Translations save on blur. Enable <b>Dual-language</b> in Settings and pick this language to show them live.
          </p>
          <VButton variant="primary" onClick={onClose}>Done</VButton>
        </div>
      </div>
    </div>
  );
}

/**
 * Asked when words are sent while a camera or screen fills the live screen
 * ("Video only"), where they would otherwise go out hidden behind it.
 */
function CaptureAskDialog({ name, onAnswer }: { name: string; onAnswer: (choice: "overlay" | "pip" | "replace" | null) => void }) {
  const tr = useT();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onAnswer(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAnswer]);
  const choice = "w-full rounded-lg border border-[var(--v-border)] px-4 py-2.5 text-left text-sm hover:border-[var(--v-accent)] hover:bg-[var(--v-surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => onAnswer(null)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="capture-ask-title"
        className="w-full max-w-md rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="capture-ask-title" className="text-base font-semibold">{tr("{0} is on the live screen", { 0: name })}</h2>
        <p className="mt-1 text-sm text-[var(--v-text-muted)]">{tr("How should the words go out with it?")}</p>
        <div className="mt-4 space-y-2">
          <button ref={first} type="button" className={`${choice} border-[var(--v-accent)]`} onClick={() => onAnswer("overlay")}>
            <span className="block font-medium text-[var(--v-accent)]">{tr("Lower third over the video")}</span>
            <span className="block text-xs text-[var(--v-text-faint)]">{tr("The video stays full screen, the words along the bottom")}</span>
          </button>
          <button type="button" className={choice} onClick={() => onAnswer("pip")}>
            <span className="block font-medium">{tr("Side by side")}</span>
            <span className="block text-xs text-[var(--v-text-faint)]">{tr("The video beside the words")}</span>
          </button>
          <button type="button" className={choice} onClick={() => onAnswer("replace")}>
            <span className="block font-medium">{tr("The words instead of the video")}</span>
            <span className="block text-xs text-[var(--v-text-faint)]">{tr("Stops the capture")}</span>
          </button>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--v-text-faint)]">{tr("Change it later under Media, Layout.")}</p>
          <button type="button" className="rounded-md border border-[var(--v-border)] px-3 py-1.5 text-sm hover:bg-[var(--v-surface-3)]" onClick={() => onAnswer(null)}>
            {tr("Cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
