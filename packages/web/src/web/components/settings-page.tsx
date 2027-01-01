import {
  WHISPER_MODELS, DEFAULT_WHISPER_MODEL, whisperModel, WHISPER_LANGS,
  WHISPER_CANNOT_HEAR, modelSwapReason,
} from "../lib/local-stt";
import { useEffect, useMemo, useState } from "react";
import { SafeAreaLines } from "./safe-area-lines";
import { marginEdges } from "./slide-render";
import { MARGIN_PRESETS, pulseMarginGuide, setMarginGuideHidden, useMarginGuide } from "../lib/margin-guide";
import {
  isTabletShell, isEmbeddedApp, tabletShellHome, canUseExternalDisplay, getDisplays, showProjector,
  hideProjector, onDisplayChanged, networkOrigin, networkProblem, autoProjectorEnabled, setAutoProjector, type TabletDisplay,
} from "../lib/tablet-shell";
import {
  X,
  Music4,
  Church,
  BookOpen,
  Settings2,
  Image as ImageIcon,
  Film,
  Palette,
  Upload,
  Link2,
  Monitor,
  MonitorX,
  Ear,
  Type,
  LayoutList,
  Languages,
  Info,
  Timer,
  Mail,
  Heart,
  Megaphone,
  MonitorPlay,
  Rocket,
  Loader2,
  Radio,
  Lock,
  Keyboard,
  NotebookPen,
  Download,
  Globe,
  Plus,
  Copy,
  Trash2,
  Check,
  Pencil,
  Volume2,
  Columns3,
  Sparkles,
  Blocks,
  Clapperboard,
  Smartphone,
} from "lucide-react";
import { PortraitPicture } from "../pages/portrait";
import { CameraBoxEditor } from "./live-shape";
import { ReferenceGapControl } from "./reference-gap";
import { COUNTRIES, UI_LANGUAGES, detectCountry, detectLanguage, rankVersions, resolveCountry, resolveLanguage, useT } from "../lib/i18n";
import { VLyricsSettings } from "./vlyrics-settings";
import { AddonsSettings, VThemeSettings } from "./addon-settings";
import { addonOn } from "../lib/addons";
import { VisualsSettings } from "./visuals-settings";
import { openStudio } from "../lib/studio";
import { pickDesignFiles, useDesignOpener } from "./design-import";
import {
  SHORTCUT_ACTIONS, comboFromEvent, conflictsFor, formatCombo, resolveShortcuts,
  type ShortcutAction,
} from "../lib/shortcuts";
import { useLayoutMode } from "../hooks/use-layout-mode";
import { setLayoutMode, type LayoutMode } from "../lib/layout-mode";
import { resetPaneSizes } from "../lib/pane-sizes";
import { usePaneSizesCustom } from "../hooks/use-pane-size";
import { MicPicker } from "./mic-picker";
import { isMixerFeed } from "../lib/mic-cleanup";
import { outputSoundSupported } from "../lib/output-sound";
import { SpeakerPicker } from "./speaker-picker";
import { useBibleManifest } from "../hooks/use-bible";
import { MEDIA_FITS } from "../lib/media-fit";
import { OUTPUT_CANVASES, DEFAULT_OUTPUT_CANVAS } from "../lib/output-canvas";
import { VButton } from "./bits";
import { FontPicker } from "./font-picker";
import { SlideRender } from "./slide-render";
import { TimerSettings } from "./timer-settings";
import { PhoneMicCard } from "./phone-mic-card";
import { newPhoneMicRoom } from "../lib/phone-mic";
import { hexToRgba } from "./announcement-ticker";
import { MediaPicker } from "./media-picker";
import { useSetAllVideoSound, useMedia, useUploadMedia } from "../hooks/use-media";
import { MediaImg } from "./media-el";
import { StreamSourceCard } from "./stream-source-card";
import {
  STREAM_PLATFORMS,
  STREAM_QUALITIES,
  destinationUrl,
  isPortrait,
  loadStreamConfig,
  saveStreamConfig,
  type StreamConfig,
  STREAM_ENCODERS,
  type StreamDestination,
  type StreamEncoder,
  type StreamPlatform,
  type StreamQuality,
  wantsMediaSound,
} from "../lib/stream-destinations";
import { ThemeDesigner } from "./theme-designer";
import { getDesktopAPI } from "../lib/desktop";
import { AddBibleVersion } from "./add-bible-version";
import { SupportGive } from "./support-give";
import { APP_MODES, appModeOf, type AppMode } from "../lib/app-mode";
import { useQueryClient } from "@tanstack/react-query";
import { LogoOverlay, DEFAULT_LOGO, type LogoSettings, type LogoPosition } from "./logo-overlay";
import type { AppSettings, ThemeOverride } from "../hooks/use-settings";
import { LANGS } from "../hooks/use-translations";
import type { LiveState, LiveTheme } from "../lib/live-bus";
import { themeToLive } from "../lib/live-bus";
import { MAIN_SCREEN, screenIdFrom, screenUrl } from "../lib/screens";
import type { useDesktop } from "../hooks/use-desktop";
import { useCreateTheme, useUpdateTheme, useDeleteTheme, useThemes, themeSuits, type ThemeDraft, type Theme as ThemeRow } from "../hooks/use-songs";
import { DOWNLOAD_PAGE } from "../hooks/use-update-check";
import { useNetworkOrigin } from "../hooks/use-network-origin";
import type { DisplayInfo, FirewallState } from "../lib/desktop";
import { STAGE_PARTS, stageShows } from "../lib/stage-display";
import { teleportToObs } from "../lib/obs";
import { sendToVmix } from "../lib/vmix";
import { useDialog } from "../hooks/use-dialog";
import { SettingsHints } from "./settings-hints";

/**
 * Full app settings - side-nav layout. All display configuration lives here:
 *   Lyrics  → theme, background, font, size, alignment, lines per slide, dual language
 *   Bible   → language packs + Bible-only display overrides
 *   General → output display, auto-follow, output links
 */

/**
 * The slice of the operator's projector controller that Settings needs. Kept
 * structural rather than importing the hook's type, so the settings page does
 * not depend on the operator page.
 */
export type ProjectorApi = {
  displays: DisplayInfo[];
  open: boolean;
  targetDisplay: DisplayInfo | null;
  openProjector: (displayId?: number) => Promise<void>;
  closeProjector: () => Promise<void>;
};

export type SectionId =
  | "lyrics" | "vlyrics" | "vtheme" | "addons" | "visuals" | "bible" | "presentations" | "streaming" | "timer" | "ai" | "shortcuts" | "layout" | "general" | "about";

/**
 * Streaming, AI and Shortcuts used to live inside General, which had grown
 * into a single scroll of unrelated settings. Anything with its own job now
 * gets its own entry; General keeps only what is genuinely app-wide.
 */
const SECTIONS: { id: SectionId; label: string; icon: typeof Music4; hint: string }[] = [
  { id: "lyrics", label: "Lyrics", icon: Music4, hint: "Theme, background & fonts" },
  { id: "vlyrics", label: "VLyrics", icon: Sparkles, hint: "Songs a few words at a time" },
  { id: "vtheme", label: "VTheme", icon: Palette, hint: "Themes & lyric looks" },
  { id: "visuals", label: "Visuals", icon: Clapperboard, hint: "Clips, effects and mapping per screen" },
  { id: "bible", label: "Bible", icon: BookOpen, hint: "Versions & scripture look" },
  { id: "presentations", label: "Presentations", icon: MonitorPlay, hint: "Slide look & media defaults" },
  { id: "streaming", label: "Streaming & output", icon: Radio, hint: "NDI, OBS & screens" },
  { id: "timer", label: "Timer", icon: Timer, hint: "Screens, size & background" },
  { id: "ai", label: "AI auto-follow", icon: Ear, hint: "Mic & speech engine" },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard, hint: "Keys for the live controls" },
  { id: "layout", label: "Layout", icon: Columns3, hint: "How the operator screen is arranged" },
  { id: "addons", label: "Add-ons", icon: Blocks, hint: "VLyrics, VTheme & Vlume" },
  { id: "general", label: "General", icon: Settings2, hint: "Projector & live behavior" },
  { id: "about", label: "About", icon: Info, hint: "What Vifug is & who made it" },
];

/** The guide chapter behind each section, for "More in the guide". */
const SECTION_GUIDE: Record<SectionId, string> = {
  lyrics: "look", vlyrics: "addon-vlyrics", vtheme: "designer", visuals: "visuals", bible: "bible",
  presentations: "media", streaming: "streaming", timer: "overlays", ai: "autofollow",
  shortcuts: "shortcuts", layout: "layout", addons: "addons", general: "projection", about: "support",
};

/** Heading shown above each section's panels. */
const SECTION_TITLES: Record<SectionId, string> = {
  lyrics: "Lyrics",
  vlyrics: "VLyrics",
  vtheme: "VTheme",
  addons: "Add-ons",
  visuals: "Visuals",
  bible: "Bible",
  presentations: "Presentations",
  streaming: "Streaming & output",
  timer: "Timer",
  ai: "AI auto-follow",
  shortcuts: "Shortcuts",
  layout: "Layout",
  general: "General",
  about: "About Vifug",
};

/** Languages offered for AI auto-follow transcription (Deepgram codes). */
export const AUTOFOLLOW_LANGS: { code: string; label: string }[] = [
  { code: "multi", label: "Multi (auto-detect)" },
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "pt", label: "Portuguese" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "sw", label: "Swahili" },
  { code: "hi", label: "Hindi" },
  { code: "id", label: "Indonesian" },
  { code: "ru", label: "Russian" },
  { code: "uk", label: "Ukrainian" },
  { code: "zh", label: "Chinese" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
];

/** Human label for the auto-follow match threshold (lower threshold = keener). */
function sensitivityLabel(threshold: number): string {
  if (threshold <= 0.25) return "High";
  if (threshold >= 0.45) return "Low";
  return "Medium";
}

function sampleState(theme: LiveTheme, lines: string[], caption = ""): LiveState {
  return {
    status: "live",
    sourceLines: lines,
    translationLines: [],
    sectionLabel: caption,
    songTitle: "",
    slideId: null,
    slideIndex: 0,
    slideCount: 1,
    theme,
    rev: 0,
  };
}

export function SettingsPage({
  onClose,
  settings,
  patchSettings,
  themes,
  desktop,
  lyricPreviewTheme,
  biblePreviewTheme,
  presentationPreviewTheme,
  autoFollowStatus = "off",
  autoFollowHeard = "",
  autoFollowProgress = null,
  autoFollowError = null,
  autoFollowDevice = null,
  phoneMic,
  initialSection,
  projector,
  stageNotes,
  onStageNotes,
}: {
  onClose: () => void;
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  themes: ThemeRow[];
  desktop: ReturnType<typeof useDesktop>;
  /** Fully merged lyric theme (theme + overrides + background) for previews. */
  lyricPreviewTheme: LiveTheme;
  /** Fully merged Bible theme for previews. */
  biblePreviewTheme: LiveTheme;
  /** Fully merged presentation theme for previews. */
  presentationPreviewTheme: LiveTheme;
  /** Live auto-follow status/heard-text, surfaced in the General tab. */
  autoFollowStatus?: string;
  autoFollowHeard?: string;
  /** Local-model download progress, 0-1, or null when nothing is downloading. */
  autoFollowProgress?: number | null;
  /** What went wrong, when the status is "error". */
  autoFollowError?: string | null;
  /** Which backend the local engine is running on, once it has loaded. */
  autoFollowDevice?: string | null;
  /** The phone-as-microphone connection, owned by the operator page. */
  phoneMic?: { status: string; connected: boolean };
  /** Which entry to land on. Help > About Vifug opens straight to "about". */
  initialSection?: SectionId;
  /**
   * The operator's projector controller, shared rather than re-created here so
   * closing the output from Settings is understood as deliberate and does not
   * get immediately undone by auto-projection.
   */
  projector?: ProjectorApi;
  /**
   * Service notes for the stage display. Content rather than configuration,
   * but it lives here now that the operator rail is given over to the preview
   * and live screens.
   */
  stageNotes?: string;
  onStageNotes?: (v: string) => void;
}) {
  const [section, setSection] = useState<SectionId>(initialSection ?? "lyrics");
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const [showHelp, setShowHelp] = useState(() => {
    try { return localStorage.getItem("vifug.settingsHelp") === "1"; } catch { return false; }
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const dialog = useDialog();
  const tr = useT();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 sm:p-8">
      <div ref={dialog.ref} {...dialog.dialogProps} aria-label={`${tr("Settings")} - ${tr(SECTION_TITLES[section])}`} className={`focus:outline-none flex h-full w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)] shadow-2xl sm:flex-row`}>
        {/* Section nav: a column beside the panel on a desktop, a scrolling
            strip above it on a phone, where 13rem of fixed side nav left the
            settings themselves about a thumb wide. */}
        <nav className="flex min-h-0 w-full shrink-0 flex-row border-b border-[var(--v-border)] bg-[var(--v-surface-2)] sm:w-52 sm:flex-col sm:border-b-0 sm:border-r">
          <div className="hidden shrink-0 items-center gap-2 px-4 py-4 sm:flex">
            <Settings2 className="h-4 w-4 text-[var(--v-accent)]" />
            <span className="font-display text-sm font-bold tracking-tight">{tr("Settings")}</span>
          </div>
          {/* Scrolls on its own: on a laptop in a landscape window the section
              list is taller than the dialog, and without this the last few
              sections simply could not be reached. Sideways on a phone, for
              the same reason. */}
          <div className="v-scroll flex min-h-0 min-w-0 flex-1 flex-row gap-0.5 overflow-x-auto p-2 sm:flex-col sm:overflow-x-visible sm:overflow-y-auto sm:px-2 sm:py-0">
            {SECTIONS.filter((s) => (s.id !== "bible" || appModeOf(settings).bible) && (s.id !== "vlyrics" || addonOn(settings, "vlyrics")) && (s.id !== "vtheme" || addonOn(settings, "vtheme"))).map((s) => {
              const Icon = s.icon;
              const active = section === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => setSection(s.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors sm:shrink sm:items-start ${
                    active
                      ? "bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                      : "text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0 sm:mt-0.5" />
                  <span className="min-w-0">
                    <span className="block whitespace-nowrap text-sm font-medium sm:whitespace-normal">{tr(s.label)}</span>
                    {/* The one-line hint is a luxury the strip has no room for. */}
                    <span className={`hidden truncate text-[11px] sm:block ${active ? "text-[var(--v-accent)]/70" : "text-[var(--v-text-faint)]"}`}>
                      {tr(s.hint)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="hidden shrink-0 border-t border-[var(--v-border)] px-4 py-3 text-[11px] text-[var(--v-text-faint)] sm:block">
            {tr("Changes apply instantly.")}
          </div>
        </nav>

        {/* Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--v-border)] px-6 py-3.5">
            <h2 className="font-display text-lg font-semibold">{tr(SECTION_TITLES[section])}</h2>
            <span className="flex-1" />
            {/* Explanations come up on hover over an option's name; this puts them all back on the page. */}
            <label className="mr-3 flex items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
              {tr("Show help text")}
              <Toggle checked={showHelp} onChange={(v) => { setShowHelp(v); try { localStorage.setItem("vifug.settingsHelp", v ? "1" : "0"); } catch { /* private mode */ } }} />
            </label>
            <button onClick={onClose} aria-label={tr("Close settings")} className="rounded-md p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div ref={setBodyEl} className={`settings-body v-scroll min-h-0 flex-1 overflow-y-auto p-6${showHelp ? " show-help" : ""}`}>
            <SettingsHints root={showHelp ? null : bodyEl} guideHref={`https://www.vifug.com/guide#${SECTION_GUIDE[section]}`} />
            {section === "lyrics" && (
              <LyricsSection
                settings={settings}
                patchSettings={patchSettings}
                themes={themes}
                previewTheme={lyricPreviewTheme}
                onOpenDesigner={openStudio}
              />
            )}
            {section === "bible" && (
              <BibleSection settings={settings} patchSettings={patchSettings} previewTheme={biblePreviewTheme} />
            )}
            {section === "presentations" && (
              <PresentationsSection settings={settings} patchSettings={patchSettings} previewTheme={presentationPreviewTheme} />
            )}
            {section === "streaming" && (
              <StreamingSection
                settings={settings}
                patchSettings={patchSettings}
                desktop={desktop}
                stageNotes={stageNotes}
                onStageNotes={onStageNotes}
              />
            )}
            {section === "vlyrics" && <VLyricsSettings settings={settings} patchSettings={patchSettings} />}
            {section === "vtheme" && <VThemeSettings />}
            {section === "addons" && <AddonsSettings settings={settings} patchSettings={patchSettings} />}
            {section === "visuals" && <VisualsSettings settings={settings} />}
            {section === "timer" && <TimerSettings settings={settings} patchSettings={patchSettings} />}
            {section === "ai" && (
              <AiSection
                settings={settings}
                patchSettings={patchSettings}
                autoFollowStatus={autoFollowStatus}
                autoFollowHeard={autoFollowHeard}
                autoFollowProgress={autoFollowProgress}
                autoFollowError={autoFollowError}
                autoFollowDevice={autoFollowDevice}
                phoneMic={phoneMic}
              />
            )}
            {section === "shortcuts" && (
              <ShortcutsSection settings={settings} patchSettings={patchSettings} />
            )}
            {section === "layout" && <LayoutSection />}
            {section === "general" && (
              <GeneralSection
                settings={settings}
                patchSettings={patchSettings}
                desktop={desktop}
                projector={projector}
              />
            )}
            {section === "about" && <AboutSection desktop={desktop} />}
          </div>

          <div className="flex justify-end border-t border-[var(--v-border)] px-6 py-3">
            <VButton variant="primary" onClick={onClose}>{tr("Done")}</VButton>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- shared bits ---------------- */

// Grouped panel styled after classic presentation-software settings: a titled
// header bar sitting on top of a bordered content panel.
/**
 * Which shape the operator screen takes.
 *
 * Two people run the same service out of the same app and want opposite
 * things from it. Someone who has only ever used Vifug wants the words in
 * front of them, with the two small screens off to one side to glance at.
 * Someone who spends their week at a streaming desk wants the reverse:
 * preview and live enormous across the top, and everything that feeds them
 * docked underneath. Neither is more correct, so the app does both.
 *
 * The choice is a property of this machine rather than of the church, which
 * is why it is not in the settings the server keeps: the operator's laptop
 * can run the broadcast shape while the phone someone holds at the back stays
 * on the simple one, and a volunteer changing it on the desk does not
 * rearrange the stage monitor halfway through a song.
 */
function LayoutSection() {
  const layout = useLayoutMode();
  const customSizes = usePaneSizesCustom();
  return (
    <Group title="Operator screen" icon={Columns3}>
      <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
        Changes straight away, and only on this device. Everything is in both
        shapes - the same library, the same slides, the same controls - they
        are arranged differently.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <LayoutChoice
          mode="vifug"
          current={layout}
          title="Vifug"
          blurb="The words fill the middle of the screen. Preview and live sit in a rail down the right with the controls under them."
        />
        <LayoutChoice
          mode="broadcast"
          current={layout}
          title="Broadcast"
          blurb="Preview and live across the top at full size, the way a streaming desk is laid out. The list, the slides and the controls become docks below them, with the Lyrics, Bible, Presentations and Media tabs just above."
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--v-border)] pt-3">
        <button
          type="button"
          onClick={() => resetPaneSizes()}
          disabled={!customSizes}
          className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-sm hover:border-[var(--v-accent)] disabled:cursor-default disabled:opacity-50 disabled:hover:border-[var(--v-border)]"
        >
          Reset panel sizes
        </button>
        <p className="min-w-0 flex-1 text-[12px] text-[var(--v-text-faint)]">
          Drag the dividers between the panes to make any of them wider or narrower, or taller
          in the Broadcast shape. The sizes are remembered on this device. Double-click a divider to
          reset just that one.
        </p>
      </div>
    </Group>
  );
}

/**
 * One of the two shapes, drawn rather than described.
 *
 * A layout is a thing you recognise by its shape, so the card shows the
 * arrangement as blocks: a paragraph saying "three columns" takes longer to
 * read and still leaves you guessing.
 *
 * The whole card is the control rather than a label with a radio beside it,
 * which would give a target the size of a full stop - but it is a real radio
 * underneath, visually hidden, so the pair behaves like the radio group it is:
 * arrow keys move between the two shapes, and a screen reader says which of
 * two is chosen instead of reading out two unrelated buttons.
 */
function LayoutChoice({
  mode,
  current,
  title,
  blurb,
}: {
  mode: LayoutMode;
  current: LayoutMode;
  title: string;
  blurb: string;
}) {
  const active = current === mode;
  return (
    <label
      className={`flex cursor-pointer flex-col gap-2.5 rounded-lg border-2 p-3 transition-colors focus-within:ring-2 focus-within:ring-[var(--v-accent)] ${
        active
          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]"
          : "border-[var(--v-border)] bg-[var(--v-surface-3)] hover:border-[var(--v-text-faint)]"
      }`}
    >
      <input
        type="radio"
        name="vifug-operator-layout"
        aria-label={`${title} layout`}
        className="sr-only"
        checked={active}
        onChange={() => setLayoutMode(mode)}
      />
      <LayoutThumb mode={mode} />
      <div>
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          {title}
          {active && <Check className="h-4 w-4 text-[var(--v-accent)]" />}
        </span>
        <span className="mt-0.5 block text-[12px] leading-snug text-[var(--v-text-faint)]">{blurb}</span>
      </div>
    </label>
  );
}

/**
 * A 16:9 sketch of the arrangement.
 *
 * The diagram says what the layout IS, so it does not change colour with
 * selection - the border and the tick already carry that, and recolouring the
 * blocks as well flattened the selected card into one green rectangle with no
 * structure left to read. Accent blocks are always the two screens, grey ones
 * always the panes, in both cards.
 */
function LayoutThumb({ mode }: { mode: LayoutMode }) {
  const screen = "rounded-[2px] bg-[var(--v-accent)]";
  const pane = "rounded-[2px] border border-[var(--v-border)] bg-[var(--v-surface-3)]";
  // The thin bars are the menu: the whole thing along the top in the Vifug layout; in
  // Broadcast, the account and settings bar on top and the content tabs above the docks.
  const bar = "h-1.5 shrink-0 rounded-[2px] bg-[var(--v-text-faint)]/50";
  return (
    <div
      aria-hidden
      className="flex aspect-video w-full flex-col gap-1 rounded-md border border-[var(--v-border)] bg-[var(--v-bg)] p-1.5"
    >
      <div className={bar} />
      {mode === "vifug" ? (
        <div className="flex min-h-0 flex-1 gap-1">
          <div className={`w-[18%] ${pane}`} />
          <div className={`flex-1 ${pane}`} />
          <div className="flex w-[34%] flex-col gap-1">
            <div className="flex gap-1">
              <div className={`aspect-video flex-1 ${screen}`} />
              <div className={`aspect-video flex-1 ${screen}`} />
            </div>
            <div className={`flex-1 ${pane}`} />
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          <div className="flex gap-1">
            <div className={`aspect-video flex-1 ${screen}`} />
            <div className={`aspect-video flex-1 ${screen}`} />
          </div>
          <div className={bar} />
          <div className="flex min-h-0 flex-1 gap-1">
            <div className={`w-[18%] ${pane}`} />
            <div className={`flex-1 ${pane}`} />
            <div className={`w-[24%] ${pane}`} />
          </div>
        </div>
      )}
    </div>
  );
}

/*
 * Panels sit two side by side when the window is wide enough (see
 * .settings-body in styles.css), so a section is half as long to scroll.
 * `wide` keeps a panel across the whole width: previews, picture grids and
 * forms that need the room.
 */
function Group({ title, icon: Icon, children, wide = false }: { title: string; icon?: typeof Music4; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`settings-group${wide ? " wide" : ""} mb-5 overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] shadow-sm`}>
      <div className="flex items-center gap-2 border-b border-[var(--v-border)] bg-[var(--v-surface-3)] px-4 py-2.5">
        {Icon && <Icon className="h-4 w-4 text-[var(--v-accent)]" />}
        <h3 className="text-sm font-semibold tracking-tight text-[var(--v-accent)]">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

/**
 * Theme editor.
 *
 * The themes table has carried the full property set for a long time, and the
 * API could already create and update rows - but nothing in the app ever
 * called either, so a theme could only be picked, never made. This is that
 * missing half.
 *
 * Edits are written straight through on change rather than behind a Save
 * button: the preview above is the point of the panel, and a theme you have to
 * commit before you can see is a theme you tune by guesswork. Renames are the
 * exception - those commit on blur, so every keystroke is not a request.
 */
/**
 * Extra output screens.
 *
 * The main screen is implicit and always exists, so only the extras are
 * listed and only they can be removed - there is no state in which a church
 * has no output at all.
 *
 * Each screen is just an address. That is the whole trick: a screen is
 * whatever device opens its URL, so a second projector, an overflow-room TV,
 * a foyer display and a tablet are all the same feature.
 */
function ScreensGroup({
  settings,
  patchSettings,
  desktop,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  /** Present only in the desktop app, where a screen can be a real monitor. */
  desktop?: ReturnType<typeof useDesktop>;
}) {
  const screens = settings?.screens ?? [];
  const [copied, setCopied] = useState<string | null>(null);

  /*
   * In the browser a screen is only ever an address someone opens. In the
   * desktop app it can also be a monitor plugged into this machine, so each
   * screen gets a display picker and its own window - which is the difference
   * between "send the overflow room a link" and "put the timer on the monitor
   * facing the platform".
   */
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [openIds, setOpenIds] = useState<string[]>([]);

  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    const refresh = () => {
      desktop.projectorStatus().then((s) => {
        if (alive) setOpenIds(s.screens ?? []);
      }).catch(() => {});
    };
    desktop.listDisplays().then((d) => alive && setDisplays(d)).catch(() => {});
    refresh();
    const offDisplays = desktop.onDisplaysChanged((d) => alive && setDisplays(d));
    const offState = desktop.onProjectorState(refresh);
    return () => {
      alive = false;
      offDisplays();
      offState();
    };
  }, [desktop]);

  const setDisplayFor = (id: string, displayId: number | null) =>
    patchSettings({ screens: screens.map((s) => (s.id === id ? { ...s, displayId } : s)) });

  const toggleWindow = async (sc: { id: string; displayId?: number | null }) => {
    if (!desktop) return;
    if (openIds.includes(sc.id)) {
      await desktop.closeProjector({ screenId: sc.id });
      setOpenIds((ids) => ids.filter((i) => i !== sc.id));
      return;
    }
    await desktop.openProjector({
      screenId: sc.id,
      displayId: sc.displayId ?? undefined,
      fullscreen: true,
    });
    setOpenIds((ids) => (ids.includes(sc.id) ? ids : [...ids, sc.id]));
  };

  // In the tablet app the page's own address (https://localhost) is useless to
  // another device; use the address the tablet can be reached at on the Wi-Fi.
  const [tabletOrigin, setTabletOrigin] = useState<string | null>(null);
  useEffect(() => {
    if (isEmbeddedApp()) void networkOrigin().then(setTabletOrigin);
  }, []);
  const origin = isEmbeddedApp() ? (tabletOrigin ?? "") : typeof window !== "undefined" ? window.location.origin : "";

  const add = () => {
    const taken = [MAIN_SCREEN, ...screens.map((s) => s.id)];
    const name = `Screen ${screens.length + 2}`;
    patchSettings({
      screens: [...screens, { id: screenIdFrom(name, taken), name, displayId: null }],
    });
  };

  const rename = (id: string, name: string) =>
    patchSettings({ screens: screens.map((s) => (s.id === id ? { ...s, name } : s)) });

  const remove = (id: string) => {
    // Deleting a screen whose window is still up would leave a black
    // fullscreen rectangle on a monitor with nothing left to address it.
    desktop?.closeProjector({ screenId: id }).catch(() => {});
    patchSettings({ screens: screens.filter((s) => s.id !== id) });
  };

  const copy = (id: string) => {
    const url = origin + screenUrl(id).replace(/^.*#/, "#");
    if (!origin) return;
    navigator.clipboard?.writeText(origin + screenUrl(id)).catch(() => {});
    void url;
    setCopied(id);
    setTimeout(() => setCopied((c) => (c === id ? null : c)), 1600);
  };

  return (
    <Group title="Extra screens" icon={Monitor}>
      <p className="mb-3 text-[13px] leading-relaxed text-[var(--v-text-dim)]">
        A second output that can show something different from the main screen - an overflow room, a
        foyer display, or a monitor facing the platform. Open its address on whatever device is the
        screen, then send it content from the right-click menu on Preview.
      </p>

      {screens.length === 0 ? (
        <p className="mb-3 text-[13px] text-[var(--v-text-faint)]">
          No extra screens yet. Everything follows the main output.
        </p>
      ) : (
        <div className="mb-3 space-y-2">
          {screens.map((sc) => (
            <div
              key={sc.id}
              className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] p-2.5"
            >
              <div className="flex items-center gap-2">
                <input
                  value={sc.name}
                  onChange={(e) => rename(sc.id, e.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium outline-none hover:border-[var(--v-border)] focus:border-[var(--v-accent)]"
                />
                <VButton variant="subtle" size="sm" onClick={() => copy(sc.id)}>
                  {copied === sc.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied === sc.id ? "Copied" : "Copy link"}
                </VButton>
                <VButton variant="subtle" size="sm" title="Remove this screen" onClick={() => remove(sc.id)}>
                  <Trash2 className="h-4 w-4" />
                </VButton>
              </div>
              <code className="mt-1.5 block truncate text-[12px] text-[var(--v-text-faint)]">
                {origin ? `${origin}${screenUrl(sc.id)}` : "Connect the tablet to Wi-Fi to get a link other devices can open"}
              </code>
              {desktop && (
                <div className="mt-2 flex items-center gap-2">
                  <select
                    value={sc.displayId ?? ""}
                    onChange={(e) =>
                      setDisplayFor(sc.id, e.target.value === "" ? null : Number(e.target.value))
                    }
                    className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]"
                  >
                    <option value="">Pick a monitor…</option>
                    {displays.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                        {d.isPrimary ? " (this one)" : ""}
                      </option>
                    ))}
                  </select>
                  <VButton variant="subtle" size="sm" onClick={() => void toggleWindow(sc)}>
                    {openIds.includes(sc.id) ? "Close window" : "Open window"}
                  </VButton>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <VButton variant="subtle" size="sm" onClick={add}>
        <Plus className="h-4 w-4" /> Add a screen
      </VButton>
    </Group>
  );
}


function ThemeEditor({
  themes,
  activeId,
  onActivate,
  previewBackground,
  previewMargins,
  onOpenDesigner,
}: {
  onOpenDesigner: () => void;
  /** The margins actually in force (a Look & feel override wins over the theme row). */
  previewMargins?: { safeMargin: number; safeMarginEdges?: LiveTheme["safeMarginEdges"] };
  themes: ThemeRow[];
  activeId: string | null;
  onActivate: (id: string) => void;
  /** The picture or colour behind the words on the live screen, so the preview matches it. */
  previewBackground?: LiveTheme["background"];
}) {
  const create = useCreateTheme();
  const update = useUpdateTheme();
  const remove = useDeleteTheme();
  const designs = useDesignOpener();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Edit whichever theme is on air, so the preview matches the screen.
  const theme = themes.find((t) => t.id === activeId) ?? themes[0];
  if (!theme) return null;

  const patch = (p: ThemeDraft) => {
    setError(null);
    update.mutate({ id: theme.id, patch: p });
  };

  // The words' look comes from the theme row being edited; the picture behind
  // them is the one actually on the screen. Previewing without it showed a flat
  // colour while the live screen showed a photograph, which made a background
  // change look like it had not happened.
  const preview: LiveTheme = {
    ...themeToLive(theme as unknown as Record<string, unknown>),
    background: previewBackground ?? null,
    ...(previewMargins ? { safeMargin: previewMargins.safeMargin, safeMarginEdges: previewMargins.safeMarginEdges ?? null } : null),
  };

  return (
    <div>
      <PreviewStrip
        theme={preview}
        lines={["Amazing grace, how sweet the sound", "That saved a wretch like me"]}
      />

      <Group title="Themes" icon={Palette}>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={theme.id}
            onChange={(e) => onActivate(e.target.value)}
            aria-label="Theme"
            className="min-w-[180px] flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            {themes.filter((t) => t.id === theme.id || themeSuits(t, "lyrics")).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <VButton
            variant="subtle"
            size="sm"
            title="Start a new theme from the app defaults"
            onClick={() =>
              create.mutate(
                { name: "New theme" },
                { onSuccess: (r) => onActivate(r.id) },
              )
            }
          >
            <Plus className="h-4 w-4" /> New
          </VButton>

          <VButton
            variant="subtle"
            size="sm"
            title="Copy this theme, so you can vary it without losing the original"
            onClick={() => {
              const { id: _id, name, ...rest } = theme as ThemeRow & Record<string, unknown>;
              void _id;
              create.mutate(
                { ...(rest as ThemeDraft), name: `${name} copy` },
                { onSuccess: (r) => onActivate(r.id) },
              );
            }}
          >
            <Copy className="h-4 w-4" /> Duplicate
          </VButton>

          <VButton
            variant="subtle"
            size="sm"
            title="Rename"
            onClick={() => {
              setEditingId(theme.id);
              setDraftName(theme.name);
            }}
          >
            <Pencil className="h-4 w-4" />
          </VButton>

          <VButton
            variant="subtle"
            size="sm"
            title="Delete this theme"
            onClick={() =>
              remove.mutate(theme.id, {
                onError: (e) => setError(e instanceof Error ? e.message : String(e)),
              })
            }
          >
            <Trash2 className="h-4 w-4" />
          </VButton>
        </div>

        {editingId === theme.id ? (
          <div className="mt-2 flex items-center gap-2">
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => {
                const name = draftName.trim();
                if (name && name !== theme.name) patch({ name });
                setEditingId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setEditingId(null);
              }}
              className="flex-1 rounded-md border border-[var(--v-accent)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none"
            />
            <Check className="h-4 w-4 text-[var(--v-accent)]" />
          </div>
        ) : null}

        {/* The server refuses a delete that would strand songs or the active
            theme, and says which - show that verbatim rather than a shrug. */}
        {error ? (
          <p className="mt-2 rounded-md border border-[var(--v-live)]/40 bg-[var(--v-live)]/10 px-3 py-2 text-[13px] text-[var(--v-text)]">
            {error}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-2">
          <VButton variant="primary" size="sm" onClick={onOpenDesigner}>
            <Palette className="h-4 w-4" /> Design in Vifug Studio
          </VButton>
          <VButton variant="subtle" size="sm" onClick={() => pickDesignFiles(designs.open)} title="Add .vtheme or .vsong files to the library">
            <Upload className="h-4 w-4" /> Open a design file
          </VButton>
        </div>

        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          <b className="text-[var(--v-text-dim)]">{theme.name}</b> is the theme every song follows unless it carries a look of its
          own. Fonts, colours, the text box, layers and lyric looks are designed in Vifug Studio, in a window of its own, and
          show here as soon as they are saved.
        </p>
      </Group>
    </div>
  );
}




function PreviewStrip({ theme, lines, caption }: { theme: LiveTheme; lines: string[]; caption?: string }) {
  const guide = useMarginGuide();
  return (
    <div className="relative mb-6 aspect-[21/6] w-full overflow-hidden rounded-xl border border-[var(--v-border)]" style={{ background: "#000" }}>
      <SlideRender state={sampleState(theme, lines, caption)} scale />
      {guide.visible && <SafeAreaLines edges={marginEdges(theme)} />}
      <span className="absolute right-2 top-1.5 rounded bg-black/50 px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-white/60">
        Live preview
      </span>
      <button
        onClick={() => setMarginGuideHidden(!guide.hidden)}
        aria-pressed={!guide.hidden}
        title="Draw the red line where the words stop while you move a margin"
        className={`absolute bottom-1.5 left-2 rounded border px-1.5 py-0.5 text-[11px] ${
          guide.hidden
            ? "border-white/20 bg-black/50 text-white/50"
            : "border-red-400/70 bg-black/60 text-red-300"
        }`}
      >
        Margin guide
      </button>
    </div>
  );
}

const MARGIN_EDGES = [
  { key: "top", label: "Top" },
  { key: "right", label: "Right" },
  { key: "bottom", label: "Bottom" },
  { key: "left", label: "Left" },
] as const;

/**
 * How much screen edge the words keep clear.
 *
 * The margin lived on the theme, which is the wrong place to reach for it: it
 * is a property of the room's screen, not of the look - a projector that
 * overshoots the top of the wall crops every theme equally. So it sits with
 * the display it applies to, one number for all four edges, or one per edge
 * for a screen that is only cropped on one side.
 */
function MarginField({
  value,
  onChange,
  inheritLabel,
  inherited,
}: {
  value: ThemeOverride;
  onChange: (patch: ThemeOverride) => void;
  inheritLabel: string;
  /** What the margin would be with nothing set here - shown while inheriting. */
  inherited: number;
}) {
  const edges = value.safeMarginEdges ?? null;
  const all = value.safeMargin ?? null;
  const perEdge = !!edges;
  const shown = edges ?? { top: all ?? inherited, right: all ?? inherited, bottom: all ?? inherited, left: all ?? inherited };
  const set = all ?? inherited;

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Text margin</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              onChange(
                perEdge
                  ? { safeMarginEdges: null, safeMargin: shown.top }
                  : { safeMarginEdges: { ...shown }, safeMargin: value.safeMargin ?? null },
              )
            }
            className="text-[11px] text-[var(--v-text-faint)] underline-offset-2 hover:text-[var(--v-text)] hover:underline"
          >
            {perEdge ? "Same on all edges" : "Set each edge"}
          </button>
          {(all !== null || perEdge) && (
            <button
              onClick={() => onChange({ safeMargin: null, safeMarginEdges: null })}
              className="text-[11px] text-[var(--v-text-faint)] underline-offset-2 hover:text-[var(--v-text)] hover:underline"
            >
              reset
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {/* One-click margins. The red line on the preview above moves as
            these (or the sliders) change, so the effect is seen, not guessed. */}
        <div className="flex flex-wrap gap-1.5">
          {MARGIN_PRESETS.map((p) => {
            const on = !perEdge && set === p.value;
            return (
              <button
                key={p.label}
                onClick={() => {
                  onChange({ safeMargin: p.value, safeMarginEdges: null });
                  pulseMarginGuide();
                }}
                className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  on
                    ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                    : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
                }`}
              >
                {p.label} {p.value}%
              </button>
            );
          })}
        </div>

        <div className="min-w-0 flex-1">
          {perEdge ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {MARGIN_EDGES.map((e) => (
                <div key={e.key}>
                  <span className="mb-0.5 flex items-center justify-between text-[11px] text-[var(--v-text-faint)]">
                    {e.label} <span className="text-[var(--v-accent)]">{shown[e.key]}%</span>
                  </span>
                  <input
                    type="range"
                    onPointerDown={pulseMarginGuide}
                    aria-label={`${e.label} margin, percent`}
                    step={0.5}
                    min={2}
                    max={25}
                    value={shown[e.key]}
                    onChange={(ev) =>
                      { onChange({ safeMarginEdges: { ...shown, [e.key]: Number(ev.target.value) } }); pulseMarginGuide(); }
                    }
                    className="w-full accent-[var(--v-accent)]"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div>
              <span className="mb-1 flex items-center justify-between text-[11px] text-[var(--v-text-faint)]">
                All edges
                <span className={all === null ? "" : "text-[var(--v-accent)]"}>
                  {set}%{all === null ? ` · ${inheritLabel.toLowerCase()}` : ""}
                </span>
              </span>
              <input
                type="range"
                onPointerDown={pulseMarginGuide}
                aria-label="Text margin on all edges, percent"
                step={0.5}
                min={2}
                max={25}
                value={set}
                onChange={(e) => { onChange({ safeMargin: Number(e.target.value), safeMarginEdges: null }); pulseMarginGuide(); }}
                className="w-full accent-[var(--v-accent)]"
              />
            </div>
          )}
          <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
            Bigger keeps the words further from the edge of the screen. Raise the edge a projector
            or TV is cutting off; lower it to use more of the wall. Type that fits itself to the
            slide is measured against this, so the words get bigger as the margin comes down.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Shared look-and-feel editor for a ThemeOverride (used by Lyrics and Bible).
 * undefined = inherit; null fontSize = auto-fit.
 */
function OverrideEditor({
  value,
  onChange,
  inheritLabel,
  inheritedMargin = 8,
}: {
  value: ThemeOverride | null | undefined;
  onChange: (next: ThemeOverride) => void;
  inheritLabel: string;
  /** The margin this display would use with nothing set here. */
  inheritedMargin?: number;
}) {
  const o = value ?? {};
  const set = (patch: ThemeOverride) => onChange({ ...o, ...patch });
  const isLowerThird = o.displayMode === "lower_third" || o.displayMode === "lower_third_bg";

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Display mode</span>
        <div className="flex gap-1.5">
          {([
            { v: "fullscreen", l: "Fullscreen" },
            { v: "lower_third", l: "Lower third" },
            { v: "lower_third_bg", l: "Lower third + bar" },
          ] as const).map((m) => (
            <button
              key={m.v}
              onClick={() =>
                set(
                  o.displayMode === m.v
                    ? { displayMode: undefined } // back to inherit
                    : {
                        displayMode: m.v,
                        // default the classic broadcast position when entering lower third
                        ...(m.v !== "fullscreen" && !o.verticalPos ? { verticalPos: "bottom" } : {}),
                      },
                )
              }
              className={`flex-1 rounded-md border py-2 text-xs transition-colors ${
                o.displayMode === m.v
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
              }`}
            >
              {m.l}
            </button>
          ))}
        </div>
        {!o.displayMode && (
          <span className="mt-1 block text-[11px] text-[var(--v-text-faint)]">{inheritLabel}. Pick one to override.</span>
        )}
      </label>

      <label className="block">
        <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">{isLowerThird ? "Lower third position" : "Where the words sit"}</span>
        <div className="flex gap-1.5">
          {([
            { v: "top", l: "Top" },
            { v: "center", l: "Middle" },
            { v: "bottom", l: "Bottom" },
          ] as const).map((p) => (
            <button
              key={p.v}
              onClick={() => set({ verticalPos: !isLowerThird && o.verticalPos === p.v ? undefined : p.v })}
              aria-pressed={(o.verticalPos ?? (isLowerThird ? "bottom" : null)) === p.v}
              className={`flex-1 rounded-md border py-2 text-xs transition-colors ${
                (o.verticalPos ?? (isLowerThird ? "bottom" : null)) === p.v
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
              }`}
            >
              {p.l}
            </button>
          ))}
        </div>
        {!isLowerThird && !o.verticalPos && (
          <span className="mt-1 block text-[11px] text-[var(--v-text-faint)]">{inheritLabel}. Pick one to override.</span>
        )}
      </label>

      <MarginField value={o} onChange={set} inheritLabel={inheritLabel} inherited={inheritedMargin} />

      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Font</span>
          <FontPicker value={o.fontFamily ?? null} onChange={(v) => set({ fontFamily: v })} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Font size (px)</span>
          <input
            type="number"
            min={0}
            placeholder="auto"
            value={o.fontSize ?? ""}
            onChange={(e) => set({ fontSize: e.target.value ? Number(e.target.value) : null })}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Font weight</span>
          <select
            value={o.fontWeight ?? ""}
            onChange={(e) => set({ fontWeight: e.target.value ? Number(e.target.value) : undefined })}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            <option value="">{inheritLabel}</option>
            {[400, 500, 600, 700, 800].map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Alignment</span>
          <div className="flex gap-1.5">
            {(["left", "center", "right", "justify"] as const).map((a) => (
              <button
                key={a}
                onClick={() => set({ textAlign: o.textAlign === a ? undefined : a })}
                title={a === "justify" ? "Spaces out the words so a line reaches both edges. A line short enough not to wrap is left as it is." : undefined}
                className={`flex-1 rounded-md border py-2 text-[11px] capitalize transition-colors ${
                  o.textAlign === a
                    ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                    : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <ColorField
          label="Text color"
          value={o.textColor ?? null}
          fallback="#ffffff"
          onChange={(v) => set({ textColor: v })}
        />
        <ColorField
          label="Background color"
          value={o.bgColor ?? null}
          fallback="#0a0a0c"
          onChange={(v) => set({ bgColor: v })}
        />
      </div>

      {/* A bar behind the words, solid or see-through: subtitles over a camera
          or a busy background stay readable without hiding the picture. */}
      <div className="border-t border-[var(--v-border)] pt-4">
        <label className="flex items-center justify-between">
          <span className="text-sm">Bar behind the words</span>
          <Toggle
            checked={!!o.textBar}
            onChange={(on) => set({ textBar: on ? { color: "#000000", opacity: 55, radius: 10 } : undefined })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          A bar the width of the words, in any display mode. Turn down its opacity to see the picture or camera through it, like subtitles.
        </p>
        {o.textBar && (
          <div className="mt-3 grid grid-cols-3 gap-4">
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Bar color</span>
              <input
                type="color"
                value={o.textBar.color}
                onChange={(e) => set({ textBar: { ...o.textBar!, color: e.target.value } })}
                className="h-9 w-full cursor-pointer rounded-md border border-[var(--v-border)] bg-transparent"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Opacity · {o.textBar.opacity}%</span>
              <input
                type="range" min={0} max={100} value={o.textBar.opacity}
                aria-label="Bar opacity"
                onChange={(e) => set({ textBar: { ...o.textBar!, opacity: Number(e.target.value) } })}
                className="mt-2.5 w-full accent-[var(--v-accent)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Corners · {o.textBar.radius}</span>
              <input
                type="range" min={0} max={100} value={o.textBar.radius}
                aria-label="Bar rounded corners"
                onChange={(e) => set({ textBar: { ...o.textBar!, radius: Number(e.target.value) } })}
                className="mt-2.5 w-full accent-[var(--v-accent)]"
              />
            </label>
          </div>
        )}
      </div>

      {/* Text shadow - a soft drop shadow for legibility over busy backgrounds */}
      <div className="border-t border-[var(--v-border)] pt-4">
        <label className="flex items-center justify-between">
          <span className="text-sm">Text shadow</span>
          <Toggle
            checked={!!o.textShadow}
            onChange={(on) => set({ textShadow: on ? { color: "#000000", blur: 6, x: 2, y: 2 } : null })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          A soft drop shadow behind the text - helps readability over photo / video backgrounds.
        </p>
        {o.textShadow && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Shadow color</span>
                <input
                  type="color"
                  value={o.textShadow.color}
                  onChange={(e) => set({ textShadow: { ...o.textShadow!, color: e.target.value } })}
                  className="h-9 w-full cursor-pointer rounded-md border border-[var(--v-border)] bg-transparent"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Blur · {o.textShadow.blur}px</span>
                <input
                  type="range" min={0} max={40} value={o.textShadow.blur}
                  onChange={(e) => set({ textShadow: { ...o.textShadow!, blur: Number(e.target.value) } })}
                  className="mt-2.5 w-full accent-[var(--v-accent)]"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Offset X · {o.textShadow.x}px</span>
                <input
                  type="range" min={-30} max={30} value={o.textShadow.x}
                  onChange={(e) => set({ textShadow: { ...o.textShadow!, x: Number(e.target.value) } })}
                  className="mt-2.5 w-full accent-[var(--v-accent)]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Offset Y · {o.textShadow.y}px</span>
                <input
                  type="range" min={-30} max={30} value={o.textShadow.y}
                  onChange={(e) => set({ textShadow: { ...o.textShadow!, y: Number(e.target.value) } })}
                  className="mt-2.5 w-full accent-[var(--v-accent)]"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ColorField({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string | null;
  fallback: string;
  onChange: (v: string | null) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value ?? fallback}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded-md border border-[var(--v-border)] bg-transparent"
        />
        <span className="text-xs text-[var(--v-text-dim)]">{value ?? "inherit"}</span>
        {value && (
          <button onClick={() => onChange(null)} className="ml-auto text-[11px] text-[var(--v-text-faint)] underline-offset-2 hover:text-[var(--v-text)] hover:underline">
            reset
          </button>
        )}
      </div>
    </label>
  );
}

/* ---------------- What the online audience sees ---------------- */

/**
 * In-house full screen, online lower third.
 *
 * One switch for the commonest split there is: the room reads words that fill
 * the screen, while people watching the stream see the speaker with the same
 * words along the bottom. It changes the built-in stream and the OBS overlay;
 * the projector and every screen in the building are left alone.
 */
function OnlineAudienceGroup({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const online = settings?.online ?? { mode: "same" as const };
  const themes = useThemes().data ?? [];
  const [cameras, setCameras] = useState<{ id: string; name: string }[] | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const set = (p: Partial<NonNullable<AppSettings["online"]>>) => patchSettings({ online: { ...online, ...p } });
  const findCameras = async () => {
    setCameraError(null);
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      probe.getTracks().forEach((t) => t.stop());
      const found = (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === "videoinput")
        .map((d, i) => ({ id: `camera:${d.deviceId}`, name: d.label || `Camera ${i + 1}` }));
      setCameras(found);
      if (!found.length) setCameraError("No camera or capture card was found on this computer.");
    } catch {
      setCameras([]);
      setCameraError("The camera could not be opened. Allow camera access and try again.");
    }
  };
  const choice = (mode: "same" | "lower_third", title: string, body: string) => (
    <button
      type="button"
      onClick={() => set({ mode })}
      className={`flex-1 rounded-lg border p-3 text-left transition-colors ${
        online.mode === mode
          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]"
          : "border-[var(--v-border)] bg-[var(--v-surface-3)] hover:border-[var(--v-text-faint)]"
      }`}
    >
      <span className={`block text-sm font-semibold ${online.mode === mode ? "text-[var(--v-accent)]" : ""}`}>{title}</span>
      <span className="mt-0.5 block text-[12px] text-[var(--v-text-faint)]">{body}</span>
    </button>
  );
  const input = "w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]";

  return (
    <Group title="What the online audience sees" icon={MonitorPlay}>
      <p className="mb-2 text-[13px] text-[var(--v-text-dim)]">
        The room always gets the full display. Choose what goes to people watching the stream.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        {choice("same", "Same as the room", "The stream shows exactly what is on the main screen.")}
        {choice("lower_third", "Lower third over the camera", "Online viewers see the camera, with the words along the bottom. The room is unchanged.")}
      </div>

      {online.mode === "lower_third" && (
        <div className="mt-3 space-y-3">
          <div>
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Camera behind the words</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm">
                {online.cameraId ? online.cameraName || "Camera" : "None chosen"}
              </span>
              <VButton variant="subtle" size="sm" onClick={() => void findCameras()}>
                {online.cameraId ? "Change" : "Choose a camera"}
              </VButton>
              {online.cameraId && (
                <VButton variant="subtle" size="sm" onClick={() => set({ cameraId: null, cameraName: null })}>
                  Remove
                </VButton>
              )}
            </div>
            {cameras && cameras.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {cameras.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      set({ cameraId: c.id, cameraName: c.name });
                      setCameras(null);
                    }}
                    className="max-w-full truncate rounded-md border border-[var(--v-accent)]/50 px-2.5 py-1 text-[12px] hover:bg-[var(--v-accent-soft)]"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            {cameraError && <p className="mt-1 text-[12px] text-amber-500">{cameraError}</p>}
            <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
              Used by the Go live button. It must be plugged into this computer. With OBS or vMix you add the camera
              there instead, and the overlay supplies only the words.
            </p>
          </div>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Lower third design</span>
            <select value={online.themeId ?? ""} onChange={(e) => set({ themeId: e.target.value || null })} className={input}>
              <option value="">Automatic - the room's font and colours</option>
              {themes.filter((t) => t.id === online.themeId || t.purpose !== "speaker").map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-[var(--v-text-faint)]">
              Or design your own in Vifug Studio (Themes, starting from the Lower third preset) and pick it here.
            </span>
          </label>
          {!online.themeId && (
            <div>
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Behind the words</span>
              <div className="flex flex-wrap gap-1.5">
                {([
                  ["outline", "Nothing - black outline"],
                  ["bar", "A dark bar"],
                ] as const).map(([value, label]) => {
                  const on = (online.words ?? "outline") === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ words: value })}
                      className={`rounded-md border px-2.5 py-1 text-[12px] ${
                        on
                          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                          : "border-[var(--v-border)] hover:border-[var(--v-text-faint)]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <span className="mt-1 block text-[11px] text-[var(--v-text-faint)]">
                With no bar the whole camera picture shows and the words keep a black outline so they read over it.
              </span>
            </div>
          )}
          <p className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-[12px] text-[var(--v-text-dim)]">
            Applies to the <b>Go live</b> button (desktop app) and to the <b>OBS / vMix overlay</b>. A theme set for
            "Stream overlay" under Lyrics → Theme for each screen takes priority on the overlay.
          </p>
        </div>
      )}
    </Group>
  );
}

/* ---------------- Vertical canvas (TikTok, Instagram) ---------------- */

/**
 * The upright 9:16 picture that TikTok and Instagram (or any destination set
 * to Upright) receive, set up in one place: what it looks like now, where the
 * camera sits, how big it is sent, and where the words go. The same picture
 * the Live view shows in 9:16 (pages/portrait.tsx).
 */
function VerticalCanvasGroup({ settings, patchSettings }: { settings: AppSettings | undefined; patchSettings: (p: Partial<AppSettings>) => void }) {
  const [arranging, setArranging] = useState(false);
  const portrait = settings?.portrait ?? {};
  const set = (p: NonNullable<AppSettings["portrait"]>) => patchSettings({ portrait: { ...portrait, ...p } });
  const words = portrait.words ?? settings?.online?.words ?? "outline";
  const seg = (on: boolean) =>
    `rounded-md border px-2.5 py-1 text-[12px] ${
      on ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:border-[var(--v-text-faint)]"
    }`;
  const label = "mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]";
  return (
    <Group title="Vertical canvas (TikTok, Instagram)" icon={Smartphone}>
      <p className="text-[13px] text-[var(--v-text-dim)]">
        TikTok and Instagram get an upright 9:16 picture of their own, sent alongside the wide one. Set it up here: it shows what is live now.
      </p>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row">
        <div className="shrink-0">
          <div className="relative mx-auto w-[180px] overflow-hidden rounded-lg border border-[var(--v-border)] bg-black" style={{ aspectRatio: "9 / 16", containerType: "size" }}>
            <PortraitPicture track={false} />
            {arranging && <CameraBoxEditor onDone={() => setArranging(false)} />}
          </div>
          {!arranging && (
            <div className="mt-2 flex justify-center">
              <VButton variant="subtle" size="sm" onClick={() => setArranging(true)}>Arrange the camera</VButton>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <span className={label}>Canvas size</span>
            <div className="flex flex-wrap gap-1.5">
              {([
                [null, "Match stream quality"],
                [720, "720 × 1280"],
                [1080, "1080 × 1920"],
                [1440, "1440 × 2560"],
              ] as const).map(([w, text]) => (
                <button key={String(w)} type="button" aria-pressed={(portrait.width ?? null) === w} onClick={() => set({ width: w })} className={seg((portrait.width ?? null) === w)}>
                  {text}
                </button>
              ))}
            </div>
            <span className="mt-1 block text-[11px] text-[var(--v-text-faint)]">
              TikTok and Instagram show up to 1080 × 1920. 720 × 1280 needs less upload speed.
            </span>
          </div>
          <div>
            <span className={label}>Words go</span>
            <div className="flex flex-wrap gap-1.5">
              {([
                ["auto", "Where there is room"],
                ["top", "Top"],
                ["bottom", "Bottom"],
              ] as const).map(([v, text]) => (
                <button key={v} type="button" aria-pressed={(portrait.wordsAt ?? "auto") === v} onClick={() => set({ wordsAt: v })} className={seg((portrait.wordsAt ?? "auto") === v)}>
                  {text}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Words over the camera</span>
            <div className="flex flex-wrap gap-1.5">
              {([
                ["outline", "Black outline"],
                ["bar", "A dark bar"],
              ] as const).map(([v, text]) => (
                <button key={v} type="button" aria-pressed={words === v} onClick={() => set({ words: v })} className={seg(words === v)}>
                  {text}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">The camera follows the person</span>
            <Toggle checked={portrait.follow !== false} onChange={(v) => set({ follow: v })} label="The camera follows the person" />
          </label>
          <p className="text-[11px] text-[var(--v-text-faint)]">
            Which destinations get it: set each one's Shape under Go live above. TikTok and Instagram are upright unless you change them.
          </p>
        </div>
      </div>
    </Group>
  );
}

/* ---------------- Go live (RTMP destinations) ---------------- */

/**
 * Where the Stream button sends the live output. One row per platform:
 * the server address is filled in for YouTube, Facebook and Twitch, and
 * the operator pastes the stream key the platform gives them.
 */
function GoLiveGroup({ desktop, inputIsMixer }: { desktop: ReturnType<typeof useDesktop>; inputIsMixer: boolean }) {
  const [config, setConfig] = useState<StreamConfig>(loadStreamConfig);
  const [showKey, setShowKey] = useState<string | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [encoders, setEncoders] = useState<string[]>(["x264"]);
  useEffect(() => {
    void getDesktopAPI()
      ?.streamStatus?.()
      .then((st) => {
        setAvailable(st.available);
        if (st.encoders?.length) setEncoders(st.encoders);
      })
      .catch(() => setAvailable(null));
  }, []);
  const save = (next: StreamConfig) => {
    setConfig(next);
    saveStreamConfig(next);
  };
  const patchDest = (id: string, p: Partial<StreamDestination>) =>
    save({ ...config, destinations: config.destinations.map((d) => (d.id === id ? { ...d, ...p } : d)) });
  const add = (platform: StreamPlatform) => {
    const info = STREAM_PLATFORMS.find((x) => x.id === platform)!;
    save({
      ...config,
      destinations: [
        ...config.destinations,
        { id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`, platform, name: info.label, server: info.server, key: "", enabled: true },
      ],
    });
  };
  const canStream = !!getDesktopAPI()?.streamStart;
  const input = "w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]";

  return (
    <Group title="Go live to YouTube, Facebook and more" icon={Radio}>
      <p className="text-[13px] text-[var(--v-text-dim)]">
        Stream the live output straight from Vifug, to several platforms at once. Add each platform, paste its stream
        key, then press <b>Go live</b> under the Live picture. The stream is exactly what the room sees.
      </p>
      {!canStream && (
        <p className="mt-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-[13px] text-[var(--v-text-dim)]">
          {desktop
            ? "This version of the desktop app cannot stream yet. Update Vifug to turn it on."
            : "Streaming to platforms needs the desktop app. In a browser, use the OBS overlay below instead."}
        </p>
      )}
      {canStream && available === false && (
        <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px]">
          The video encoder (ffmpeg) was not found on this computer. Reinstall Vifug, or install ffmpeg.
        </p>
      )}

      <div className="mt-3 space-y-2">
        {config.destinations.map((d) => {
          const info = STREAM_PLATFORMS.find((x) => x.id === d.platform) ?? STREAM_PLATFORMS[STREAM_PLATFORMS.length - 1]!;
          const ready = destinationUrl(d) !== null;
          return (
            <div key={d.id} className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
              <div className="flex items-center gap-2">
                <Toggle checked={d.enabled} onChange={(v) => patchDest(d.id, { enabled: v })} />
                <input
                  value={d.name}
                  onChange={(e) => patchDest(d.id, { name: e.target.value })}
                  aria-label="Destination name"
                  className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
                />
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${ready ? "bg-[var(--v-ok)]/15 text-[var(--v-ok)]" : "bg-[var(--v-surface-3)] text-[var(--v-text-faint)]"}`}>
                  {ready ? (d.enabled ? "Ready" : "Off") : "Needs a key"}
                </span>
                <button
                  onClick={() => save({ ...config, destinations: config.destinations.filter((x) => x.id !== d.id) })}
                  aria-label={`Remove ${d.name}`}
                  title="Remove"
                  className="rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-live-soft)] hover:text-[var(--v-live)]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Server</span>
                  <input
                    value={d.server}
                    onChange={(e) => patchDest(d.id, { server: e.target.value })}
                    placeholder={info.serverHelp ?? "rtmp://…"}
                    spellCheck={false}
                    className={input}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
                    Stream key
                    <button type="button" onClick={() => setShowKey(showKey === d.id ? null : d.id)} className="normal-case tracking-normal text-[var(--v-accent)] hover:underline">
                      {showKey === d.id ? "Hide" : "Show"}
                    </button>
                  </span>
                  <input
                    type={showKey === d.id ? "text" : "password"}
                    value={d.key}
                    onChange={(e) => patchDest(d.id, { key: e.target.value })}
                    placeholder="Paste the key"
                    autoComplete="off"
                    spellCheck={false}
                    className={input}
                  />
                </label>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--v-text-faint)]">Where to find it: {info.keyHelp}.</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="text-[var(--v-text-faint)]">Shape:</span>
                {([false, true] as const).map((tall) => (
                  <button
                    key={String(tall)}
                    type="button"
                    onClick={() => patchDest(d.id, { portrait: tall })}
                    aria-pressed={isPortrait(d) === tall}
                    className={`rounded-md border px-2 py-1 ${isPortrait(d) === tall ? "border-[var(--v-accent)] bg-[var(--v-accent)]/10 text-[var(--v-accent)]" : "border-[var(--v-border)] text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"}`}
                  >
                    {tall ? "Upright 9:16" : "Wide 16:9"}
                  </button>
                ))}
                <span className="text-[11px] text-[var(--v-text-faint)]">
                  {isPortrait(d) ? "An upright picture of its own: the camera fills it and follows the person, and the words are laid out for a narrow screen. Size the camera with Camera box in the 9:16 Live view." : "The picture as it is on the screen."}
                </span>
              </div>
            </div>
          );
        })}
        {config.destinations.length === 0 && (
          <p className="text-[13px] text-[var(--v-text-faint)]">No destinations yet. Add one below.</p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-[12px] text-[var(--v-text-faint)]">Add:</span>
        {STREAM_PLATFORMS.map((pf) => (
          <VButton key={pf.id} variant="subtle" size="sm" onClick={() => add(pf.id)}>
            <Plus className="h-4 w-4" /> {pf.label}
          </VButton>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Quality</span>
          <select value={config.quality} onChange={(e) => save({ ...config, quality: e.target.value as StreamQuality })} className={input}>
            {STREAM_QUALITIES.map((q) => (
              <option key={q.id} value={q.id}>{q.label}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Encoder</span>
          <select value={config.encoder} onChange={(e) => save({ ...config, encoder: e.target.value as StreamEncoder })} className={input}>
            {STREAM_ENCODERS.filter((en) => encoders.includes(en.id) || en.id === config.encoder).map((en) => (
              <option key={en.id} value={en.id}>{en.label}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-3 rounded-md sm:col-span-2 border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2">
          <span className="min-w-0">
            <span className="block text-sm">Send the microphone</span>
            <span className="block text-[11px] text-[var(--v-text-faint)]">The one chosen in AI auto-follow. Off sends silence.</span>
          </span>
          <Toggle checked={config.microphone} onChange={(v) => save({ ...config, microphone: v })} />
        </label>
        {outputSoundSupported() && (
          <label className="flex items-center justify-between gap-3 rounded-md sm:col-span-2 border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2">
            <span className="min-w-0">
              <span className="block text-sm">Send Vifug's own sound</span>
              <span className="block text-[11px] text-[var(--v-text-faint)]">
                Videos, YouTube clips and music played in Vifug, in streams and recordings.{" "}
                {config.mediaSound === undefined
                  ? inputIsMixer
                    ? "Off for now: your input is a mixer, which usually has the computer's sound already."
                    : "On: your input is a microphone."
                  : "Turn it off if your mixer already has the computer's sound, or it is heard twice."}
              </span>
            </span>
            <Toggle
              checked={wantsMediaSound(config, inputIsMixer)}
              onChange={(v) => save({ ...config, mediaSound: v })}
            />
          </label>
        )}
      </div>
      {(STREAM_QUALITIES.find((q) => q.id === config.quality)?.height ?? 0) > 1080 && (
        <p className="mt-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-[12px] text-[var(--v-text-dim)]">
          2K, 4K and 8K need a fast computer and a fast upload. Choose a graphics-card encoder if one is listed - it
          carries high resolutions far more easily than the software one. If the stream stutters, drop one step.
          Facebook and Twitch accept up to 1080p; YouTube accepts 4K. 8K is for your own server, and is only as sharp
          as the screen the output is on.
        </p>
      )}
      <p className="mt-2 text-[11px] text-[var(--v-text-faint)]">
        Stream keys are kept on this computer only - they are not in backups or on a hosted server. Anyone with a key
        can broadcast to that channel, so do not share them.
      </p>
    </Group>
  );
}

/* ---------------- Theme designer ---------------- */

/**
 * The visual designer as a section of its own, beside the others in the side
 * menu, instead of a dialog opened on top of the Settings dialog. It edits
 * whichever theme is picked here; "Use for lyrics" puts that theme on screen.
 */
export function DesignerSection({
  settings,
  patchSettings,
  themes,
  previewTheme,
  toolbar,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  themes: ThemeRow[];
  previewTheme: LiveTheme;
  /** Extra buttons for the theme being designed (Vifug Studio's Save to file). */
  toolbar?: (theme: ThemeRow) => React.ReactNode;
}) {
  const update = useUpdateTheme();
  const create = useCreateTheme();
  const activeId = settings?.activeThemeId ?? themes[0]?.id ?? null;
  const [editingId, setEditingId] = useState<string | null>(activeId);
  const theme = themes.find((t) => t.id === editingId) ?? themes.find((t) => t.id === activeId) ?? themes[0];
  if (!theme) return <p className="text-sm text-[var(--v-text-faint)]">No themes yet.</p>;
  const isLyricTheme = theme.id === activeId;
  const usedBy = [
    isLyricTheme ? "Lyrics" : null,
    (settings?.bibleThemeId ?? activeId) === theme.id ? "Bible" : null,
    (settings?.presentationThemeId ?? activeId) === theme.id ? "Presentations" : null,
  ].filter(Boolean);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex min-w-[220px] flex-1 items-center gap-2 text-sm sm:flex-none">
          <span className="shrink-0 text-[var(--v-text-dim)]">Theme</span>
          <select
            value={theme.id}
            onChange={(e) => setEditingId(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)] sm:w-64"
          >
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.purpose === "scripture" ? " (Scripture)" : t.purpose === "lyrics" ? " (Lyrics)" : t.purpose === "speaker" ? " (Speaker name)" : t.purpose === "presentation" ? " (Presentations)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="shrink-0 text-[var(--v-text-dim)]">For</span>
          <select
            value={theme.purpose ?? ""}
            title="What this theme is designed for. It decides which theme lists offer it."
            onChange={(e) => {
              const purpose = e.target.value || null;
              // A theme with no text box yet, turned into a speaker's name bar,
              // starts as one: bottom-left, left-aligned, on a bar. Anything
              // already designed is left exactly as it is.
              const starter =
                purpose === "speaker" && !theme.textFrame && !theme.textBar
                  ? {
                      textFrame: JSON.stringify({ x: 5, y: 74, w: 46, h: 18 }),
                      textAlign: "left",
                      textBar: JSON.stringify({ color: "#1d4ed8", radius: 15 }),
                      transition: "slide-right",
                      transitionMs: 500,
                    }
                  : {};
              update.mutate({ id: theme.id, patch: { purpose, ...starter } });
            }}
            className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            <option value="">Everything</option>
            <option value="lyrics">Lyrics only</option>
            <option value="scripture">Scripture only</option>
            <option value="presentation">Presentations only</option>
            <option value="speaker">Speaker name (lower third)</option>
          </select>
        </label>
        <VButton
          variant="subtle"
          size="sm"
          title="Start a new theme from the app defaults"
          onClick={() => create.mutate({ name: "New theme" }, { onSuccess: (r) => setEditingId(r.id) })}
        >
          <Plus className="h-4 w-4" /> New
        </VButton>
        {(!theme.purpose || theme.purpose === "presentation") &&
          settings?.presentationThemeId !== theme.id &&
          !(isLyricTheme && !settings?.presentationThemeId) && (
            <VButton
              variant="subtle"
              size="sm"
              title="Use this theme whenever a presentation slide is on screen"
              onClick={() => patchSettings({ presentationThemeId: theme.id, presentationBackgroundId: undefined })}
            >
              <Check className="h-4 w-4" /> Use for presentations
            </VButton>
          )}
        {(!theme.purpose || theme.purpose === "scripture") && settings?.bibleThemeId !== theme.id && !(isLyricTheme && !settings?.bibleThemeId) && (
          <VButton
            variant="subtle"
            size="sm"
            title="Use this theme whenever Scripture is on screen"
            onClick={() => patchSettings({ bibleThemeId: theme.id, bibleBackgroundId: undefined })}
          >
            <Check className="h-4 w-4" /> Use for Scripture
          </VButton>
        )}
        {theme.purpose === "speaker" && (
          <span className="text-[12px] text-[var(--v-text-faint)]">
            Use it from Media → Capture → Preacher nameplate → My design.
          </span>
        )}
        {!isLyricTheme && (!theme.purpose || theme.purpose === "lyrics") && (
          <VButton
            variant="subtle"
            size="sm"
            title="Put this theme on the lyric screen"
            onClick={() => patchSettings({ activeThemeId: theme.id })}
          >
            <Check className="h-4 w-4" /> Use for lyrics
          </VButton>
        )}
        {toolbar?.(theme)}
        <span className="ml-auto text-[12px] text-[var(--v-text-faint)]">
          {usedBy.length ? `Used by ${usedBy.join(", ")}` : "Not on any screen yet"} · saved as you go
        </span>
      </div>
      <ThemeDesigner
        embedded
        theme={theme}
        patch={(p) => update.mutate({ id: theme.id, patch: p })}
        previewBackground={isLyricTheme ? previewTheme.background : undefined}
        activeBackgroundId={isLyricTheme ? (settings?.activeBackgroundId ?? null) : (theme.backgroundId ?? null)}
        mediaDefaults={{ fit: settings?.mediaDefaults?.fit ?? "cover", muted: !(settings?.mediaDefaults?.videoSound ?? true) }}
        // Only the lyric theme's picture goes straight on screen; another
        // theme just remembers its own.
        onPickBackground={
          isLyricTheme
            ? (id) => patchSettings({ activeBackgroundId: id, bibleBackgroundId: undefined, presentationBackgroundId: undefined })
            : undefined
        }
      />
    </div>
  );
}

/* ---------------- Lyrics ---------------- */

function LyricsSection({
  settings,
  patchSettings,
  themes,
  previewTheme,
  onOpenDesigner,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  themes: ThemeRow[];
  previewTheme: LiveTheme;
  onOpenDesigner: () => void;
}) {
  const linesPerSlide = settings?.linesPerSlide ?? 2;
  const activateTheme = (id: string) => {
    // A theme that ships with a picture (Violet Haze, Blue Halftone ...)
    // brings it along - choosing the look and then also having to find
    // its picture in the Background list would be two steps for one
    // idea. A theme with no picture leaves the background as it was, as
    // before. Either way the Background list below still changes it.
    //
    // The theme is for lyrics, Scripture and presentations alike. The
    // Bible and presentation backgrounds are "unset = share the lyric
    // background" until somebody picks one of their own, so clearing them
    // here (undefined drops the key) puts both back on the shared picture
    // - including one an earlier choice had pinned to something else.
    const bg = themes.find((t) => t.id === id)?.backgroundId;
    patchSettings(
      bg
        ? {
            activeThemeId: id,
            activeBackgroundId: bg,
            bibleBackgroundId: undefined,
            presentationBackgroundId: undefined,
          }
        : { activeThemeId: id },
    );
  };
  return (
    <div>
      {/* The theme editor brings its own preview - it previews the theme row
          being edited, which is what you want while tuning one. */}
      <ThemeEditor
        themes={themes}
        activeId={settings?.activeThemeId ?? null}
        previewBackground={previewTheme.background}
        previewMargins={{ safeMargin: previewTheme.safeMargin, safeMarginEdges: previewTheme.safeMarginEdges }}
        onActivate={activateTheme}
        onOpenDesigner={onOpenDesigner}
      />

      <Group title="Theme for each screen" icon={Palette}>
        <p className="mb-2 text-[11px] text-[var(--v-text-faint)]">
          One theme can dress lyrics, Bible and presentations alike, or each can have its own. Bible and presentations
          follow the lyric theme until you pick one for them.
        </p>
        {(
          [
            { label: "Lyrics", value: settings?.activeThemeId ?? themes[0]?.id ?? "", own: false },
            { label: "Bible", value: settings?.bibleThemeId ?? "", own: true },
            { label: "Presentations", value: settings?.presentationThemeId ?? "", own: true },
          ] as const
        ).map((row) => (
          <label key={row.label} className="mb-1.5 flex items-center gap-2 text-sm">
            <span className="w-28 shrink-0 text-[var(--v-text-dim)]">{row.label}</span>
            <select
              value={row.value}
              onChange={(e) => {
                const id = e.target.value || null;
                if (row.label === "Lyrics") {
                  if (id) activateTheme(id);
                  return;
                }
                // Picking a theme for one screen type drops any background
                // pinned to it, so the theme's own picture (if it has one)
                // shows rather than an earlier choice.
                if (row.label === "Bible") patchSettings({ bibleThemeId: id ?? undefined, bibleBackgroundId: undefined });
                else patchSettings({ presentationThemeId: id ?? undefined, presentationBackgroundId: undefined });
              }}
              className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
            >
              {row.own && <option value="">Same as lyrics</option>}
              {themes
                // Lyrics and Bible offer the themes made for them (and the one
                // already chosen, whatever it is, so it never vanishes).
                .filter(
                  (t) =>
                    t.id === row.value ||
                    themeSuits(t, row.label === "Bible" ? "scripture" : row.label === "Presentations" ? "presentation" : "lyrics"),
                )
                .map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
        ))}
        <p className="mb-2 mt-3 text-[11px] text-[var(--v-text-faint)]">
          Each audience can see its own look. The stream overlay and every extra screen show what you send unless you
          give them a theme here - a lower third for viewers at home, plain large type for the stage, your brand
          colours in the lobby.
        </p>
        {[
          { key: "stream", label: "Stream overlay", value: settings?.streamThemeId ?? "" },
        ].map((row) => (
          <label key={row.key} className="mb-1.5 flex items-center gap-2 text-sm">
            <span className="w-28 shrink-0 truncate text-[var(--v-text-dim)]" title={row.label}>{row.label}</span>
            <select
              value={row.value}
              onChange={(e) => {
                const id = e.target.value || null;
                patchSettings({ streamThemeId: id ?? undefined });
              }}
              className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
            >
              <option value="">Same as what is sent</option>
              {themes.filter((t) => t.id === row.value || t.purpose !== "speaker").map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
        ))}
        {(settings?.screens ?? []).map((sc) => {
          const setScreen = (patch: Partial<typeof sc>) =>
            patchSettings({
              screens: (settings?.screens ?? []).map((x) => (x.id === sc.id ? { ...x, ...patch } : x)),
            });
          const kinds = [
            { kind: "lyric", label: "Lyrics", purpose: "lyrics" },
            { kind: "bible", label: "Bible", purpose: "scripture" },
            { kind: "presentation", label: "Presentations", purpose: "presentation" },
          ] as const;
          return (
            <div key={sc.id} className="mb-3 rounded-md border border-[var(--v-border)] p-2.5">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={!!sc.follow}
                  onChange={(e) => setScreen({ follow: e.target.checked })}
                />
                <span className="truncate" title={sc.name}>{sc.name}</span>
                <span className="font-normal text-[var(--v-text-faint)]">follows the live screen</span>
              </label>
              <p className="mb-2 mt-1 text-[11px] text-[var(--v-text-faint)]">
                {sc.follow
                  ? "Everything you put live also appears here by itself, in the look chosen below. Untick a kind to keep it off this screen. Nothing to send. For a camera with a lower third, set it up in the Capture panel, then choose Camera below."
                  : "Off: this screen shows only what you press Send for."}
              </p>
              {kinds.map((k) => (
                <div key={k.kind} className="mb-1.5 flex items-center gap-2 text-sm">
                  <label className="flex w-28 shrink-0 items-center gap-1.5 text-[var(--v-text-dim)]" title={`Show ${k.label.toLowerCase()} on this screen`}>
                    <input
                      type="checkbox"
                      checked={sc.show?.[k.kind] !== false}
                      onChange={(e) => setScreen({ show: { ...sc.show, [k.kind]: e.target.checked } })}
                    />
                    {k.label}
                  </label>
                  <select
                    value={sc.themeIds?.[k.kind] ?? ""}
                    onChange={(e) => setScreen({ themeIds: { ...sc.themeIds, [k.kind]: e.target.value || null } })}
                    className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
                  >
                    <option value="">{sc.themeId ? "This screen's general look" : "Same as the main screen"}</option>
                    {themes
                      .filter((t) => t.id === sc.themeIds?.[k.kind] || themeSuits(t, k.purpose))
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                  </select>
                </div>
              ))}
              <label className="mb-1.5 flex items-center gap-2 text-sm">
                <span className="w-28 shrink-0 text-[var(--v-text-dim)]">Camera</span>
                <select
                  value={sc.showCapture ? "on" : ""}
                  onChange={(e) => setScreen({ showCapture: e.target.value === "on" })}
                  className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
                >
                  <option value="">No camera on this screen</option>
                  <option value="on">Show the main screen's camera and lower third</option>
                </select>
              </label>
              {sc.showCapture && (
                <label className="mb-1.5 flex items-center gap-2 text-sm">
                  <span className="w-28 shrink-0 text-[var(--v-text-dim)]">Words over it</span>
                  <select
                    value={sc.captureLook ?? "main"}
                    onChange={(e) => setScreen({ captureLook: e.target.value as "main" | "lower_third" | "fullscreen" })}
                    className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
                  >
                    <option value="main">Same as the main screen</option>
                    <option value="lower_third">Lower third band along the bottom</option>
                    <option value="fullscreen">Full-screen words</option>
                  </select>
                </label>
              )}
              <label className="mb-1.5 flex items-center gap-2 text-sm">
                <span className="w-28 shrink-0 text-[var(--v-text-dim)]">Timer</span>
                <select
                  value={sc.showTimer === undefined ? "" : sc.showTimer ? "on" : "off"}
                  onChange={(e) => setScreen({ showTimer: e.target.value === "" ? undefined : e.target.value === "on" })}
                  className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
                >
                  <option value="">As set in the Timer panel</option>
                  <option value="on">Show the timer on this screen</option>
                  <option value="off">Never show the timer here</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <span className="w-28 shrink-0 text-[var(--v-text-dim)]">Anything else</span>
                <select
                  value={sc.themeId ?? ""}
                  onChange={(e) => setScreen({ themeId: e.target.value || null })}
                  className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
                >
                  <option value="">Same as what is sent</option>
                  {themes.filter((t) => t.id === sc.themeId || t.purpose !== "speaker").map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
            </div>
          );
        })}
        {(settings?.screens ?? []).length === 0 && (
          <p className="mb-2 text-[11px] text-[var(--v-text-faint)]">
            Add more screens (stage, lobby, overflow) under Streaming &amp; output, and each gets a row here.
          </p>
        )}
        <VButton
          variant="subtle"
          size="sm"
          className="mt-1"
          disabled={!settings?.bibleThemeId && !settings?.presentationThemeId}
          title="Make Bible and presentations use the lyric theme again"
          onClick={() =>
            patchSettings({
              bibleThemeId: undefined,
              presentationThemeId: undefined,
              bibleBackgroundId: undefined,
              presentationBackgroundId: undefined,
            })
          }
        >
          Use the lyric theme for everything
        </VButton>
      </Group>

      <Group title="Look & feel" icon={Type}>
        <OverrideEditor
          value={settings?.lyricTheme}
          onChange={(next) => patchSettings({ lyricTheme: next })}
          inheritLabel="Theme default"
          inheritedMargin={Math.round(previewTheme.safeMargin)}
        />
      </Group>

      <Group title="Background" icon={ImageIcon}>
        <MediaPicker
          activeId={settings?.activeBackgroundId ?? null}
          onSelect={(id) => patchSettings({ activeBackgroundId: id })}
          defaultFit={settings?.mediaDefaults?.fit ?? "cover"}
          defaultMuted={!(settings?.mediaDefaults?.videoSound ?? true)}
        />
      </Group>

      <Group title="Slides" icon={LayoutList}>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm">Lines per slide</span>
          <span className="rounded bg-[var(--v-accent-soft)] px-1.5 py-0.5 text-xs font-semibold text-[var(--v-accent)]">
            {linesPerSlide}
          </span>
        </div>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              key={n}
              onClick={() => patchSettings({ linesPerSlide: n })}
              className={`flex-1 rounded-md border py-1.5 text-sm font-medium transition-colors ${
                linesPerSlide === n
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </Group>

      <Group title="Dual language" icon={Languages}>
        <label className="flex items-center justify-between">
          <span className="text-sm">Show a translation line under the lyrics</span>
          <Toggle
            checked={settings?.dualLanguage ?? false}
            onChange={(v) => patchSettings({ dualLanguage: v })}
          />
        </label>
        {settings?.dualLanguage && (
          <label className="mt-3 block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Secondary language</span>
            <select
              value={settings?.secondaryLang ?? ""}
              onChange={(e) => patchSettings({ secondaryLang: e.target.value || null })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
            >
              <option value=""> - none - </option>
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
            <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
              Add translations per section from the song's <b>Translate</b> panel.
            </span>
            <div className="mt-3 max-w-[180px]">
              <ColorField
                label="Translation text color"
                value={settings?.lyricTheme?.translationColor ?? null}
                fallback="#ffffff"
                onChange={(v) => patchSettings({ lyricTheme: { ...(settings?.lyricTheme ?? {}), translationColor: v } })}
              />
            </div>
          </label>
        )}
      </Group>
    </div>
  );
}

/* ---------------- Bible ---------------- */

/**
 * The packs offered as toggles are whatever non-English versions the Bible
 * manifest actually carries - not a hardcoded list - so importing a new
 * translation makes its switch appear here on its own.
 */
function useBibleLangPacks(): { key: string; label: string }[] {
  const manifest = useBibleManifest();
  return useMemo(
    () =>
      (manifest.data?.versions ?? [])
        .filter((v) => v.lang !== "en" && !(v as { user?: boolean }).user)
        .map((v) => ({ key: v.id, label: v.language || v.label })),
    [manifest.data],
  );
}

/** Counted rather than written down, so importing a version can't make the copy lie. */
function useEnglishVersionCount(): number {
  const manifest = useBibleManifest();
  return useMemo(
    () => (manifest.data?.versions ?? []).filter((v) => v.lang === "en" && !(v as { user?: boolean }).user).length,
    [manifest.data],
  );
}

function BibleSection({
  settings,
  patchSettings,
  previewTheme,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  previewTheme: LiveTheme;
}) {
  const langs = settings?.bibleLangs ?? {};
  const langPacks = useBibleLangPacks();
  const englishCount = useEnglishVersionCount();
  const bt = settings?.bibleTheme ?? null;
  const overridesOn = !!bt;

  return (
    <div>
      <PreviewStrip
        theme={{ ...previewTheme, showCaption: true }}
        lines={["For God so loved the world, that he gave his only begotten Son"]}
        caption="John 3:16 · KJV"
      />

      <Group title="Bible versions" icon={BookOpen}>
        <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
          The {englishCount} English versions (KJV, NIV, NKJV, ESV, NLT, NASB, Amplified and more)
          are always available - switch between them from the version dropdown in the Bible tab.
          Toggle the other language packs below.
        </p>
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm">English ({englishCount} versions)</span>
            <span className="rounded-md bg-[var(--v-surface-3)] px-2 py-0.5 text-[11px] font-medium uppercase text-[var(--v-text-faint)]">
              Always on
            </span>
          </div>
          {langPacks.map((p) => (
            <label key={p.key} className="flex items-center justify-between">
              <span className="text-sm">{p.label}</span>
              <Toggle
                checked={langs[p.key] !== false}
                onChange={(v) => patchSettings({ bibleLangs: { ...langs, [p.key]: v } })}
              />
            </label>
          ))}
        </div>
        <AddBibleVersion />
      </Group>

      <Group title="Reference & verse" icon={Palette}>
        <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
          The scripture reference (e.g. "John 3:16") is shown above the verse on the projector and stream.
        </p>
        <label className="mb-4 block">
          <span className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
            <span>Reference size · {bt?.referenceSize ?? 55}% of the verse</span>
            {bt?.referenceSize != null && (
              <button
                type="button"
                onClick={() => patchSettings({ bibleTheme: { ...(bt ?? {}), referenceSize: null } })}
                className="normal-case tracking-normal text-[var(--v-accent)] hover:underline"
              >
                Reset
              </button>
            )}
          </span>
          <input
            type="range"
            min={30}
            max={120}
            step={5}
            value={bt?.referenceSize ?? 55}
            aria-label="Reference size"
            onChange={(e) => patchSettings({ bibleTheme: { ...(bt ?? {}), referenceSize: Number(e.target.value) } })}
            className="w-full accent-[var(--v-accent)]"
          />
        </label>
        <ReferenceGapControl
          value={bt?.referenceGap}
          referenceSize={bt?.referenceSize}
          onChange={(v) => patchSettings({ bibleTheme: { ...(bt ?? {}), referenceGap: v } })}
        />
        <div className="grid grid-cols-2 gap-4">
          <ColorField
            label="Reference color"
            value={bt?.referenceColor ?? null}
            fallback="#f4c025"
            onChange={(v) => patchSettings({ bibleTheme: { ...(bt ?? {}), referenceColor: v } })}
          />
          <ColorField
            label="Verse text color"
            value={bt?.textColor ?? null}
            fallback="#ffffff"
            onChange={(v) => patchSettings({ bibleTheme: { ...(bt ?? {}), textColor: v } })}
          />
        </div>
      </Group>

      <Group title="Scripture look" icon={Type}>
        <label className="flex items-center justify-between">
          <span className="text-sm">Override the lyric look for Bible verses</span>
          <Toggle
            checked={overridesOn}
            onChange={(v) => patchSettings({ bibleTheme: v ? { textAlign: "center" } : null })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          Off = scripture uses the same theme, background and font as lyrics.
        </p>
        {overridesOn && (
          <div className="mt-4 border-t border-[var(--v-border)] pt-4">
            <OverrideEditor
              value={bt}
              onChange={(next) => patchSettings({ bibleTheme: next })}
              inheritLabel="Same as lyrics"
              inheritedMargin={Math.round(previewTheme.safeMargin)}
            />
          </div>
        )}
      </Group>

      <Group title="Scripture background" icon={ImageIcon}>
        <label className="flex items-center justify-between">
          <span className="text-sm">Use a different background for Bible verses</span>
          <Toggle
            checked={settings?.bibleBackgroundId !== undefined}
            onChange={(v) => patchSettings({ bibleBackgroundId: v ? null : undefined })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          Off = scripture shares the lyric background. On = pick a scripture-only background below ("None" = plain theme color).
        </p>
        {settings?.bibleBackgroundId !== undefined && (
          <div className="mt-4 border-t border-[var(--v-border)] pt-4">
            <MediaPicker
              activeId={settings?.bibleBackgroundId ?? null}
              onSelect={(id) => patchSettings({ bibleBackgroundId: id })}
              defaultFit={settings?.mediaDefaults?.fit ?? "cover"}
              defaultMuted={!(settings?.mediaDefaults?.videoSound ?? true)}
            />
          </div>
        )}
      </Group>
    </div>
  );
}

/* ---------------- Presentations ---------------- */

function PresentationsSection({
  settings,
  patchSettings,
  previewTheme,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  previewTheme: LiveTheme;
}) {
  const pt = settings?.presentationTheme ?? null;
  const overridesOn = !!pt;
  const md = settings?.mediaDefaults ?? { fit: "cover" as const, videoSound: true };

  return (
    <div>
      <PreviewStrip theme={previewTheme} lines={["Welcome to Sunday Service", "All are welcome"]} />

      <Group title="About Presentations" icon={MonitorPlay}>
        <p className="text-sm text-[var(--v-text-dim)]">
          Build slide decks in-app or import a PowerPoint (.pptx) - each slide can show a heading,
          body text, or just a full-screen image or video. Open the <b>Presentations</b> tab on the
          operator screen to create, import and cue them live.
        </p>
      </Group>

      <Group title="Slide look" icon={Type}>
        <label className="flex items-center justify-between">
          <span className="text-sm">Override the lyric look for presentation slides</span>
          <Toggle
            checked={overridesOn}
            onChange={(v) => patchSettings({ presentationTheme: v ? { textAlign: "center" } : null })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          Off = presentation text uses the same theme, font and colors as lyrics. Each slide's own
          background/image always shows regardless of this setting.
        </p>
        {overridesOn && (
          <div className="mt-4 border-t border-[var(--v-border)] pt-4">
            <OverrideEditor
              value={pt}
              onChange={(next) => patchSettings({ presentationTheme: next })}
              inheritLabel="Same as lyrics"
              inheritedMargin={Math.round(previewTheme.safeMargin)}
            />
          </div>
        )}
      </Group>

      <Group title="Presentation background" icon={ImageIcon}>
        <label className="flex items-center justify-between">
          <span className="text-sm">Use a different background for presentation slides</span>
          <Toggle
            checked={settings?.presentationBackgroundId !== undefined}
            onChange={(v) => patchSettings({ presentationBackgroundId: v ? null : undefined })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          One picture or looping video behind every deck you have. Off = decks share the lyric
          background instead; on, pick one below ("None" = plain theme color).
        </p>
        {/* The layering, where someone sets a picture and wonders why another
            one is on the screen. Named in the order each beats the next, and
            each one says where it is set, so the answer is also the way to
            change it. */}
        <p className="mt-2 text-[12px] leading-relaxed text-[var(--v-text-faint)]">
          A slide&rsquo;s own picture beats this, and so does a background set for one deck
          (open the deck on the Presentations tab - <b>Background for every slide</b> sits above
          its slides, and says how many slides are keeping their own).
        </p>
        {settings?.presentationBackgroundId !== undefined && (
          <div className="mt-4 border-t border-[var(--v-border)] pt-4">
            <MediaPicker
              activeId={settings?.presentationBackgroundId ?? null}
              onSelect={(id) => patchSettings({ presentationBackgroundId: id })}
              defaultFit={settings?.mediaDefaults?.fit ?? "cover"}
              defaultMuted={!(settings?.mediaDefaults?.videoSound ?? true)}
            />
          </div>
        )}
      </Group>

      <Group title="Image & video defaults" icon={Film}>
        <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
          Applied when you add a new background, image or video anywhere in the app - existing
          items keep their own setting (toggle sound per item from its thumbnail).
        </p>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
            How a background sits on the screen
          </span>
          <div className="flex gap-1.5">
            {MEDIA_FITS.map((f) => (
              <button
                key={f.id}
                onClick={() => patchSettings({ mediaDefaults: { ...md, fit: f.id } })}
                title={f.hint}
                className={`flex-1 rounded-md border py-2 text-xs transition-colors ${
                  md.fit === f.id
                    ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                    : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
            {MEDIA_FITS.map((f) => `${f.label} = ${f.hint.split(" - ")[0]!.toLowerCase()}`).join(" · ")}.
            An image or video cued as a slide of its own starts on Contain instead, so nothing is
            cropped off it - change that per item from its thumbnail in the Media tab.
          </span>
        </label>

        <label className="mt-4 flex items-center justify-between">
          <span className="text-sm">New videos play with sound</span>
          <Toggle
            checked={md.videoSound}
            onChange={(v) => patchSettings({ mediaDefaults: { ...md, videoSound: v } })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          On (the default) = a video you add plays its audio, out of the device set under
          Settings → General → Sound output. Off = new videos are silent, which is what a
          background loop behind lyrics usually wants. Either way, any single item can be
          switched from its thumbnail in the Media tab.
        </p>

        <AllVideoSoundButtons />
      </Group>
    </div>
  );
}

/**
 * The setting above only reaches videos added from now on, so a library built
 * while "new videos play with sound" was off stays silent clip by clip - which
 * reads as the setting not having worked. These do the whole library at once,
 * in both directions, and only when asked: quietly unmuting every background
 * loop someone has spent months curating would be its own bug.
 */
function AllVideoSoundButtons() {
  const setAll = useSetAllVideoSound();
  const [done, setDone] = useState<string | null>(null);

  const run = (sound: boolean) =>
    setAll.mutate(sound, {
      onSuccess: (res) => {
        const n = (res as { updated?: number }).updated ?? 0;
        const one = n === 1;
        setDone(
          sound
            ? `${n} ${one ? "video" : "videos"} now ${one ? "plays" : "play"} with sound.`
            : `${n} ${one ? "video is" : "videos are"} now silent.`,
        );
      },
    });

  return (
    <div className="mt-4 border-t border-[var(--v-border)] pt-4">
      <span className="mb-2 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
        Videos already in the library
      </span>
      <div className="flex flex-wrap gap-2">
        <VButton variant="subtle" onClick={() => run(true)} disabled={setAll.isPending}>
          {setAll.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />}
          Turn sound on for all videos
        </VButton>
        <VButton variant="ghost" onClick={() => run(false)} disabled={setAll.isPending}>
          Silence all videos
        </VButton>
      </div>
      {done && <p className="mt-2 text-[12px] text-[var(--v-ok)]">{done}</p>}
    </div>
  );
}

/* ---------------- General ---------------- */

const SELECT_CLASS =
  "w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]";

/**
 * The app's language and the country it is used in. Both start on Automatic:
 * the language from this computer's own languages, the country from its time
 * zone. The language also chooses the Bible the Bible tab opens on; the
 * country puts its own Bibles near the top of the version list.
 */
function LanguageGroup({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const t = useT();
  const manifest = useBibleManifest();
  const autoLang = detectLanguage();
  const autoCountry = detectCountry();
  const lang = resolveLanguage(settings?.uiLanguage);
  const country = resolveCountry(settings?.country);
  const langName = (code: string) => UI_LANGUAGES.find((l) => l.code === code)?.name ?? code;
  const countryName = (code: string | null) => (code ? COUNTRIES[code]?.name ?? code : t("Unknown"));
  const first = rankVersions(manifest.data?.versions ?? [], lang, country)[0];
  const local = (country && COUNTRIES[country]?.bibles) || [];
  const localNames = [...new Set((manifest.data?.versions ?? []).filter((v) => local.includes(v.lang)).map((v) => v.language))];
  return (
    <Group title={t("Language and region")} icon={Languages}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm">{t("Language")}</span>
          <select
            aria-label={t("Language")}
            value={settings?.uiLanguage ?? ""}
            onChange={(e) => patchSettings({ uiLanguage: e.target.value || null })}
            className={SELECT_CLASS}
          >
            <option value="">{t("Automatic ({name})", { name: langName(autoLang) })}</option>
            {UI_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm">{t("Country")}</span>
          <select
            aria-label={t("Country")}
            value={settings?.country ?? ""}
            onChange={(e) => patchSettings({ country: e.target.value || null })}
            className={SELECT_CLASS}
          >
            <option value="">{t("Automatic ({name})", { name: countryName(autoCountry) })}</option>
            {Object.entries(COUNTRIES)
              .sort((a, b) => a[1].name.localeCompare(b[1].name))
              .map(([code, c]) => (
                <option key={code} value={code}>{c.name}</option>
              ))}
          </select>
        </label>
      </div>
      <p className="mt-3 text-[12px] text-[var(--v-text-faint)]">
        {t("Automatic follows this computer's language and location.")}{" "}
        {first && t("The Bible tab opens on {version}.", { version: first.label })}{" "}
        {localNames.length > 0 && t("Bibles for {country} come next: {names}.", { country: countryName(country), names: localNames.join(", ") })}
      </p>
    </Group>
  );
}

function GeneralSection({
  settings,
  patchSettings,
  desktop,
  projector,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  desktop: ReturnType<typeof useDesktop>;
  projector?: ProjectorApi;
}) {
  // Fall back to a direct query only when no shared controller was passed in
  // (the settings page is also rendered standalone in tests/storybook).
  const [ownDisplays, setOwnDisplays] = useState<DisplayInfo[]>([]);
  const displays = projector?.displays ?? ownDisplays;
  const setDisplays = setOwnDisplays;
  useEffect(() => {
    if (!desktop || projector) return;
    desktop.listDisplays().then(setDisplays).catch(() => {});
  }, [desktop]);

  return (
    <div>
      <LanguageGroup settings={settings} patchSettings={patchSettings} />
      <AppModeGroup settings={settings} patchSettings={patchSettings} />

      <Group title="Projector output" icon={Monitor}>
        {desktop ? (
          <ProjectionControl
            displays={displays}
            projector={projector}
            chosenId={settings?.output.displayId ?? null}
            onChoose={(displayId) =>
              patchSettings({
                output: {
                  resolution: settings?.output.resolution ?? "auto",
                  autoProjector: settings?.output.autoProjector ?? true,
                  displayId,
                },
              })
            }
          />
        ) : (
          <p className="text-sm text-[var(--v-text-dim)]">
            Running in the browser - the projector opens as a window. The desktop app can send it fullscreen to a second monitor.
          </p>
        )}
        {desktop && (
          <>
            <label className="mt-3 flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-sm">Project automatically</span>
                <span className="block text-[12px] text-[var(--v-text-faint)]">
                  Puts the output on a second screen as soon as one is connected, without being asked.
                </span>
              </span>
              <Toggle
                checked={settings?.output.autoProjector ?? true}
                onChange={(v) =>
                  patchSettings({
                    output: {
                      displayId: settings?.output.displayId ?? null,
                      resolution: settings?.output.resolution ?? "auto",
                      autoProjector: v,
                    },
                  })
                }
              />
            </label>
            <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
              Closing the output yourself keeps it closed - it will not reopen until a screen is
              plugged in or unplugged, or you project again from the operator screen.
            </p>
          </>
        )}

        <label className="mt-4 block border-t border-[var(--v-border)] pt-4">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
            Lay the output out at
          </span>
          <div className="flex gap-1.5">
            {OUTPUT_CANVASES.map((o) => (
              <button
                key={o.id}
                onClick={() =>
                  patchSettings({
                    output: {
                      displayId: settings?.output.displayId ?? null,
                      autoProjector: settings?.output.autoProjector ?? true,
                      resolution: o.id,
                    },
                  })
                }
                title={o.hint}
                className={`flex-1 rounded-md border py-2 text-xs transition-colors ${
                  (settings?.output.resolution ?? DEFAULT_OUTPUT_CANVAS) === o.id
                    ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                    : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
            A fixed size makes every screen show the same thing: the slide is laid out once and
            that whole picture is scaled to whatever it is projected onto, so text wraps the same
            way and nothing is cut off. A screen of a different shape gets black bars.
            Screen size fills each display instead, and lets them differ.
          </span>
        </label>

        <label className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--v-border)] pt-4">
          <span className="min-w-0">
            <span className="block text-sm">Margin guide on the projector</span>
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              Draws the red line where the words stop and the amber title-safe line on the real
              screen, so you can see what the wall crops while you set it up. Turn it off before
              the service: the congregation would see the lines.
            </span>
          </span>
          <Toggle
            checked={settings?.marginGuideOnProjector ?? false}
            onChange={(v) => patchSettings({ marginGuideOnProjector: v })}
          />
        </label>
      </Group>

      <SoundOutputGroup settings={settings} patchSettings={patchSettings} />

      <Group title="Live behavior" icon={LayoutList}>
        <label className="flex items-center justify-between">
          <span className="text-sm">Next / Prev sends the slide live immediately</span>
          <Toggle
            checked={settings?.advanceGoesLive ?? true}
            onChange={(v) => patchSettings({ advanceGoesLive: v })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          On = arrows, Next/Prev buttons and the phone remote change the live output directly.
          Off = they cue the preview and Enter sends it live (ProPresenter style).
        </p>
      </Group>

      <LogoGroup settings={settings} patchSettings={patchSettings} />

      <AnnouncementGroup settings={settings} patchSettings={patchSettings} />

      {desktop && <BackupGroup desktop={desktop} />}
    </div>
  );
}

/**
 * Where the app's own sound comes out: video, capture audio, an audition from
 * the media library. One device for all of it, applied on every surface (this
 * window, the projector window, a full-screen output) so there is one answer
 * to "why can't the room hear the video".
 */
function SoundOutputGroup({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const audio = settings?.audio;
  return (
    <Group title="Sound output" icon={Volume2}>
      <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
        The speakers, sound card or HDMI output that video sound plays through. Leave it on the
        system default unless the room's PA is on a device of its own.
      </p>
      <SpeakerPicker
        deviceId={audio?.outputDeviceId ?? null}
        onChange={(dev) =>
          patchSettings({
            audio: { inputDeviceId: null, inputLabel: null, ...audio, outputDeviceId: dev?.deviceId ?? null, outputLabel: dev?.label ?? null },
          })
        }
      />

      <label className="mt-3 flex items-center justify-between">
        <span className="text-sm">Mute the app&apos;s sound</span>
        <Toggle
          checked={audio?.outputMuted ?? false}
          onChange={(v) =>
            patchSettings({ audio: { inputDeviceId: null, inputLabel: null, ...audio, outputMuted: v } })
          }
        />
      </label>
      <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
        Silences everything the app plays - video and camera sound, on every screen at once -
        without changing any clip's own setting. The same switch is on the operator screen, under
        Stream / OBS source, for reaching mid-service.
      </p>
      <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
        Whether an individual clip has sound at all is set per item - from its thumbnail in the
        Media tab, or for new ones under Settings → Presentations → Image &amp; video defaults.
      </p>
    </Group>
  );
}

/**
 * Backing the library up somewhere the app cannot lose it.
 *
 * Songs and settings live in the app's own data folder and media in the
 * user's Documents, both of which survive an update and an uninstall - but
 * surviving is not the same as being recoverable. A dated folder on a USB
 * stick is, and it stays readable by hand: a database file and a Media
 * directory, nothing packed.
 */
function BackupGroup({ desktop }: { desktop: NonNullable<ReturnType<typeof useDesktop>> }) {
  const [busy, setBusy] = useState<"backup" | "restore" | "import" | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const qc = useQueryClient();

  const runImport = async () => {
    setBusy("import");
    setNote(null);
    try {
      const res = await desktop.libraryImport?.();
      if (!res) setNote({ kind: "err", text: "This build can't do that yet - update the app." });
      else if (res.canceled) setNote(null);
      else if (res.ok && res.result) {
        const r = res.result;
        const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null);
        const added = [
          part(r.songs.added, "song", "songs"),
          part(r.presentations.added, "presentation", "presentations"),
          part(r.media.added, "media item", "media items"),
          part(r.themes.added, "theme", "themes"),
          part(r.fonts.added, "font", "fonts"),
        ].filter(Boolean);
        const here = r.songs.skipped + r.presentations.skipped + r.media.skipped + r.themes.skipped + r.fonts.skipped;
        setNote({
          kind: "ok",
          text:
            (added.length ? `Added ${added.join(", ")}.` : "Nothing new to add - everything in that library is already here.") +
            (added.length && here ? ` ${here} ${here === 1 ? "item was" : "items were"} already here and left as they were.` : ""),
        });
        // Show the new songs, media and themes without a restart.
        void qc.invalidateQueries();
      } else setNote({ kind: "err", text: res.error ?? "That didn't work." });
    } finally {
      setBusy(null);
    }
  };

  const run = async (which: "backup" | "restore") => {
    setBusy(which);
    setNote(null);
    try {
      const res = which === "backup"
        ? await desktop.backupCreate?.()
        : await desktop.backupRestore?.();
      if (!res) setNote({ kind: "err", text: "This build can't do that yet - update the app." });
      else if (res.canceled) setNote(null);
      else if (res.ok) {
        setNote({
          kind: "ok",
          text: which === "backup"
            ? `Saved to ${(res as { folder?: string }).folder ?? "the chosen folder"}`
            : "Restored. The app is restarting…",
        });
      } else setNote({ kind: "err", text: res.error ?? "That didn't work." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Group title="Backup" icon={Download}>
      <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
        Copies every song, deck and setting, plus your media files, into a dated folder - put it on
        a USB stick or a synced drive. Restoring replaces the current library with the backup's.
      </p>
      <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
        To move songs and media to another computer: <b className="text-[var(--v-text-dim)]">Back up now</b> on the
        first one, carry the folder across, and <b className="text-[var(--v-text-dim)]">Import from another Vifug</b>{" "}
        on the second. Import adds what is missing - songs, presentations, media, themes and fonts - and replaces
        nothing that is already there.
      </p>
      <div className="flex flex-wrap gap-2">
        <VButton variant="subtle" onClick={() => run("backup")} disabled={busy !== null}>
          {busy === "backup" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Back up now
        </VButton>
        <VButton variant="ghost" onClick={() => run("restore")} disabled={busy !== null}>
          {busy === "restore" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Restore from backup…
        </VButton>
        <VButton variant="subtle" onClick={() => void runImport()} disabled={busy !== null}>
          {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          Import from another Vifug…
        </VButton>
      </div>
      {note && (
        <p className={`mt-2 break-all text-[12px] ${note.kind === "ok" ? "text-[var(--v-ok)]" : "text-amber-500"}`}>
          {note.text}
        </p>
      )}
    </Group>
  );
}

/**
 * Which recogniser does the listening.
 *
 * Deepgram stays the default because it is better and it is instant. The
 * local option exists because a church hall's internet is the least reliable
 * thing in the building, and an auto-follow that stops working when the
 * Wi-Fi wobbles is worse than no auto-follow at all - and because not every
 * church wants to put a card on file with a transcription company.
 */
function EngineChoice({
  settings,
  patchSettings,
  progress,
  device,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  progress: number | null;
  device: string | null;
}) {
  const engine = settings?.autoFollowEngine ?? "deepgram";
  const stored = settings?.autoFollowLocalModel;
  // An empty string means "custom, not typed yet" - distinct from unset,
  // which means the default. Without the distinction, choosing Custom from
  // the dropdown would bounce straight back to Base.
  const known = stored === undefined || stored === null || WHISPER_MODELS.some((m) => m.id === stored);
  const modelId = known ? stored ?? DEFAULT_WHISPER_MODEL : stored;
  const model = whisperModel(modelId);
  const swap = known
    ? modelSwapReason(modelId, settings?.autoFollowLang, settings?.autoFollowAccentedEnglish ?? false)
    : null;
  return (
    <div className="mt-3 rounded-lg border border-[var(--v-border)] p-2.5">
      <span className="mb-1.5 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
        Recognition engine
      </span>
      <div className="flex gap-2">
        {([
          ["deepgram", "Deepgram (online)"],
          ["local", "On this machine"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => patchSettings({ autoFollowEngine: id })}
            aria-pressed={engine === id}
            className={`flex-1 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${
              engine === id
                ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                : "border-[var(--v-border)] text-[var(--v-text-faint)] hover:bg-[var(--v-surface)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {engine === "deepgram" ? (
        <p className="mt-1.5 text-[12px] text-[var(--v-text-faint)]">
          Fastest and most accurate. Needs the key below and a working internet connection
          throughout the service.
        </p>
      ) : (
        <div className="mt-2">
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
              Model
            </span>
            <select
              aria-label="Local speech model"
              value={known ? modelId : "custom"}
              onChange={(e) =>
                patchSettings({
                  autoFollowLocalModel: e.target.value === "custom" ? "" : e.target.value,
                })
              }
              className="h-8 w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 text-xs outline-none focus:border-[var(--v-accent)]"
            >
              {WHISPER_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} - {m.size}{m.recommended ? " - Recommended" : ""}
                </option>
              ))}
              <option value="custom">Another model from Hugging Face…</option>
            </select>
          </label>
          {known ? (
            <p className="mt-1.5 text-[12px] text-[var(--v-text-faint)]">{model.blurb}</p>
          ) : (
            <div className="mt-1.5">
              <input
                type="text"
                aria-label="Hugging Face model id"
                placeholder="org/whisper-small-nigerian-english-onnx"
                value={settings?.autoFollowLocalModel ?? ""}
                onChange={(e) => patchSettings({ autoFollowLocalModel: e.target.value })}
                className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
              />
              <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
                Any Whisper model published in <b>ONNX</b> form - which is most of what is under
                the <span className="inline-code">onnx-community</span> and{" "}
                <span className="inline-code">Xenova</span> accounts, and whatever you convert
                yourself. A model trained on a particular accent or language will beat a general
                one at it. An ordinary PyTorch model will not load; converting one is covered in{" "}
                <span className="inline-code">docs/SELF_HOST_WHISPER.md</span>. Used exactly as
                typed - Vifug will not second-guess it.
              </p>
            </div>
          )}

          {/* Accent. The single biggest win available here, and free. */}
          <label className="mt-3 flex items-center justify-between gap-3 rounded-md border border-[var(--v-border)] p-2">
            <span className="min-w-0">
              <span className="block text-sm">The English here is accented</span>
              <span className="block text-[12px] text-[var(--v-text-faint)]">
                Nigerian, Ghanaian, Kenyan, Caribbean, Indian. The English-only models were
                trained on English alone, which in practice means mostly American and British
                speech; the all-languages model of the same size heard far more of the world and
                handles these accents better. Same size, same speed.
              </span>
            </span>
            <Toggle
              checked={settings?.autoFollowAccentedEnglish ?? false}
              onChange={(v) => patchSettings({ autoFollowAccentedEnglish: v })}
            />
          </label>

          <label className="mt-3 block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
              Spoken language
            </span>
            <select
              aria-label="Language for the local engine"
              value={settings?.autoFollowLang ?? "en"}
              onChange={(e) => patchSettings({ autoFollowLang: e.target.value })}
              className="h-8 w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 text-xs outline-none focus:border-[var(--v-accent)]"
            >
              {["General", "Africa", "Other"].map((group) => (
                <optgroup key={group} label={group}>
                  {WHISPER_LANGS.filter((l) => l.group === group).map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
            Whisper cannot hear {WHISPER_CANNOT_HEAR.join(", ")} - it was never trained on them,
            and no setting here will change that. Vifug ships those Bibles, so they can still be
            put up by hand or cued from a service plan.
          </p>

          {swap && (
            <p className="mt-1.5 text-[12px] text-[var(--v-accent)]">
              {swap === "language"
                ? "Using the all-languages build of that model: an English-only one cannot hear this language at all."
                : "Using the all-languages build of that model, which handles accented English better."}
            </p>
          )}
          <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
            Downloaded once, the first time Auto-Follow starts, and kept on this machine after
            that - so the download needs internet, the service does not. No audio leaves the
            building.
          </p>
          <label className="mt-2 block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
              Model host (optional)
            </span>
            <input
              type="url"
              placeholder="https://huggingface.co"
              value={settings?.autoFollowModelHost ?? ""}
              onChange={(e) => patchSettings({ autoFollowModelHost: e.target.value || null })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
            />
          </label>
          <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
            Leave blank for Hugging Face. Set it to your own server when huggingface.co is
            blocked on the church network, or to keep the download inside the building - it must
            serve the files at the same paths.
          </p>
          {device && (
            <p className="mt-1.5 text-[12px] text-[var(--v-text-dim)]">
              Running on{" "}
              <b>{device === "webgpu" ? "this machine's graphics card" : "this machine's CPU"}</b>.
              {device !== "webgpu" && model.size !== "~40 MB" && model.size !== "~80 MB" && (
                <>
                  {" "}
                  A model this size wants a graphics card - if it falls behind the preacher, drop
                  to Base or Tiny.
                </>
              )}
            </p>
          )}
          {progress !== null && (
            <div className="mt-2">
              <div className="h-2 overflow-hidden rounded-full bg-[var(--v-surface-3)]">
                <div
                  className="h-full rounded-full bg-[var(--v-accent)] transition-[width]"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
                Downloading {model.label} - {Math.round(progress * 100)}%. It will start listening
                on its own when this finishes.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Speech recognition settings: the mic it listens on and how eagerly it advances. */
function AiSection({
  settings,
  patchSettings,
  autoFollowStatus,
  autoFollowHeard,
  autoFollowProgress,
  autoFollowError,
  autoFollowDevice,
  phoneMic,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  autoFollowStatus: string;
  autoFollowHeard: string;
  autoFollowProgress: number | null;
  autoFollowError: string | null;
  autoFollowDevice: string | null;
  phoneMic?: { status: string; connected: boolean };
}) {
  return (
    <div>
      <Group title="AI auto-follow" icon={Ear}>
        <label className="flex items-center justify-between">
          <span className="text-sm">Advance slides automatically by listening to the room</span>
          <Toggle
            checked={settings?.autoFollow ?? false}
            onChange={(v) => patchSettings({ autoFollow: v })}
          />
        </label>

        <AutoFollowStatus
          status={autoFollowStatus}
          heard={autoFollowHeard}
          error={autoFollowError}
          enabled={settings?.autoFollow ?? false}
        />

        <EngineChoice
          settings={settings}
          patchSettings={patchSettings}
          progress={autoFollowProgress}
          device={autoFollowDevice}
        />

        <div className="mt-3">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Microphone</span>
          <MicPicker
            deviceId={settings?.audio?.inputDeviceId ?? null}
            onChange={(dev) =>
              patchSettings({
                autoFollowPhoneMic: false,
                audio: {
                  ...settings?.audio,
                  inputDeviceId: dev?.deviceId ?? null,
                  inputLabel: dev?.label ?? null,
                },
              })
            }
            phone={{
              selected: settings?.autoFollowPhoneMic ?? false,
              connected: phoneMic?.connected ?? false,
              onSelect: () =>
                patchSettings({
                  autoFollowPhoneMic: true,
                  autoFollowPhoneMicRoom: settings?.autoFollowPhoneMicRoom ?? newPhoneMicRoom(),
                }),
            }}
            noiseSuppression={settings?.audio?.noiseSuppression ?? false}
            onNoiseSuppressionChange={(v) =>
              patchSettings({
                audio: { inputDeviceId: null, inputLabel: null, ...settings?.audio, noiseSuppression: v },
              })
            }
            echoCancellation={settings?.audio?.echoCancellation ?? false}
            onEchoCancellationChange={(v) =>
              patchSettings({
                audio: { inputDeviceId: null, inputLabel: null, ...settings?.audio, echoCancellation: v },
              })
            }
            mixerFeed={settings?.audio?.mixerFeed ?? "auto"}
            onMixerFeedChange={(v) =>
              patchSettings({
                audio: { inputDeviceId: null, inputLabel: null, ...settings?.audio, mixerFeed: v },
              })
            }
            listenDeviceId={settings?.audio?.listenDeviceId ?? null}
            onListenDeviceChange={(dev) =>
              patchSettings({
                audio: { inputDeviceId: null, inputLabel: null, ...settings?.audio, listenDeviceId: dev?.deviceId ?? null },
              })
            }
          />

          <PhoneMicCard settings={settings} patchSettings={patchSettings} connection={phoneMic} />

          <label className="mt-3 flex items-center justify-between">
            <span className="text-sm">Mute the microphone</span>
            <Toggle
              checked={settings?.audio?.muted ?? false}
              onChange={(v) =>
                patchSettings({
                  audio: { inputDeviceId: null, inputLabel: null, ...settings?.audio, muted: v },
                })
              }
            />
          </label>
          <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
            Stops Auto-Follow listening to the room. The same switch is in the Audio Mixer on the
            operator screen.
          </p>
          <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
            Pick the mic that hears the room, then Test before the service - auto-follow can’t
            advance on a mic that isn’t picking anything up.
          </p>
        </div>

      </Group>

        {appModeOf(settings).bible && (
      <Group title="Scripture by voice" icon={BookOpen}>
        <label className="flex items-center justify-between">
          <span className="min-w-0">
            <span className="block text-sm">Follow spoken scripture references</span>
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              &ldquo;Turn with me to John chapter three verse sixteen&rdquo; cues John 3:16.
            </span>
          </span>
          <Toggle
            checked={settings?.autoFollowScripture ?? false}
            onChange={(v) => patchSettings({ autoFollowScripture: v })}
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          The verse lands in <b>Preview</b> unless you switch that off below - you press GO LIVE,
          so a reference heard wrongly costs a glance rather than the congregation&rsquo;s
          attention. A book name next to a number in ordinary speech is ignored: it only acts on
          something said like a reading.
        </p>
        {(settings?.autoFollowScripture ?? false) && (
          <div className="mt-2 rounded-lg border border-[var(--v-border)] p-2.5">
            <span className="mb-1.5 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
              Where a heard passage goes
            </span>
            <div className="flex gap-2">
              {([
                [false, "Preview", "You press GO LIVE"],
                [true, "Live screen", "Straight to the congregation"],
              ] as const).map(([live, label, hint]) => (
                <button
                  key={label}
                  onClick={() => patchSettings({ autoFollowScriptureLive: live })}
                  aria-pressed={(settings?.autoFollowScriptureLive ?? false) === live}
                  className={`flex-1 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${
                    (settings?.autoFollowScriptureLive ?? false) === live
                      ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                      : "border-[var(--v-border)] text-[var(--v-text-faint)] hover:bg-[var(--v-surface)]"
                  }`}
                >
                  <span className="block font-medium">{label}</span>
                  <span className="block text-[11px] opacity-80">{hint}</span>
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--v-text-faint)]">
              Preview is the safe one: a reference heard wrongly costs a glance. Live screen is
              for a service with nobody at the desk - and means the room sees the mistakes too.
            </p>

            <label className="mt-3 flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-sm">Follow quoted scripture</span>
                <span className="block text-[12px] text-[var(--v-text-faint)]">
                  Put the verse up when the preacher quotes it without naming a reference -
                  &ldquo;for God so loved the world&hellip;&rdquo;. Only on a long, near-exact run
                  of words that lands on one verse, so a paraphrase does nothing.
                </span>
              </span>
              <Toggle
                checked={settings?.autoFollowQuotes ?? false}
                onChange={(v) => patchSettings({ autoFollowQuotes: v })}
              />
            </label>

            <label className="mt-3 flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-sm">Understand paraphrases by meaning (AI model)</span>
                <span className="block text-[12px] text-[var(--v-text-faint)]">
                  Runs a small language model on this computer so &ldquo;God walks with me even in
                  the darkest valley&rdquo; finds Psalm 23:4 even though the words differ. Downloads
                  about 23 MB once, then spends a few minutes indexing the Bible the first time;
                  after that it works offline. Needs &ldquo;Follow quoted scripture&rdquo; on. A
                  guess like this always shows its confidence.
                </span>
              </span>
              <Toggle
                checked={settings?.autoFollowSemantic ?? false}
                onChange={(v) => patchSettings({ autoFollowSemantic: v })}
              />
            </label>

            <label className="mt-3 flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-sm">Switch translation when it is named</span>
                <span className="block text-[12px] text-[var(--v-text-faint)]">
                  &ldquo;John three sixteen in the Message&rdquo; changes version as well as
                  passage. Only versions you have switched on in Settings &rsaquo; Bible.
                </span>
              </span>
              <Toggle
                checked={settings?.autoFollowVersionByVoice ?? false}
                onChange={(v) => patchSettings({ autoFollowVersionByVoice: v })}
              />
            </label>
          </div>
        )}
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          It keeps following once the reading starts: &ldquo;verse nine&rdquo;, &ldquo;verses ten
          to twelve&rdquo;, &ldquo;look over at chapter four&rdquo; all carry on from the passage
          already on screen, without the book being named again. It acts while the sentence is
          still being spoken rather than waiting for the preacher to pause.
        </p>
      </Group>
        )}

      <Group title="Speech service & language" icon={Languages}>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Deepgram API key</span>
          <input
            type="password"
            placeholder="dg_..."
            value={settings?.deepgramApiKey ?? ""}
            onChange={(e) => patchSettings({ deepgramApiKey: e.target.value || null })}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
          />
        </label>
        <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
          Powers the live speech recognition. New to this?{" "}
          <a href="https://www.vifug.com/deepgram-api-key" target="_blank" rel="noreferrer" className="text-[var(--v-accent)] hover:underline">
            How to get a Deepgram key
          </a>{" "}
- a free key from <a href="https://deepgram.com" target="_blank" rel="noreferrer" className="text-[var(--v-accent)] hover:underline">deepgram.com</a> takes a few minutes.
          Manual next/prev always overrides.
        </p>

        <label className="mt-4 block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Spoken language</span>
          <select
            value={settings?.autoFollowLang ?? "en"}
            onChange={(e) => patchSettings({ autoFollowLang: e.target.value })}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            {AUTOFOLLOW_LANGS.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
            {/* A language chosen for the on-device engine that Deepgram does
                not offer: the cloud engine auto-detects instead. */}
            {!AUTOFOLLOW_LANGS.some((l) => l.code === (settings?.autoFollowLang ?? "en")) && (
              <option value={settings?.autoFollowLang ?? ""}>
                {(WHISPER_LANGS.find((l) => l.code === settings?.autoFollowLang)?.label ?? settings?.autoFollowLang) + " (cloud engine auto-detects)"}
              </option>
            )}
          </select>
          <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
            Match the language your congregation sings in. &ldquo;Multi (auto-detect)&rdquo;
            follows code-switching between languages. The on-device engine knows a different set
            of languages, offered with it above.
          </span>
        </label>
      </Group>

      <Group title="What else it listens for" icon={Sparkles}>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={settings?.autoFollowSlides ?? true}
            onChange={(e) => patchSettings({ autoFollowSlides: e.target.checked })}
          />
          <span>
            Follow a presentation by voice
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              With a PDF or PowerPoint deck up, say &ldquo;next slide&rdquo;, &ldquo;go back one slide&rdquo; or
              &ldquo;slide five&rdquo; and it moves. With a PowerPoint deck, say the words written on a slide or in its
              speaker notes and it jumps to that slide, forward or back; a PDF comes in as pictures, so it follows the commands only.
            </span>
          </span>
        </label>

        <label id="find-songs" className="mt-4 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={settings?.autoFollowFindSongs ?? true}
            onChange={(e) => patchSettings({ autoFollowFindSongs: e.target.checked })}
          />
          <span>
            Find the song being sung
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              When a song starts with nothing up, or a new one starts after another, it finds the song in your library by
              the words being sung and puts it on the screen at the line the singers have reached. It waits for a few
              words in a row that only one song has, so a word shared by many songs does not change the screen.
            </span>
          </span>
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            disabled={!(settings?.autoFollowFindSongs ?? true)}
            checked={settings?.autoFollowFindOnline ?? true}
            onChange={(e) => patchSettings({ autoFollowFindOnline: e.target.checked })}
          />
          <span>
            Look online for songs not in the library
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              When the song is not in your library, it is looked up in the free LRCLIB lyrics database. If one is found
              whose words match what is being sung, a box on this screen asks whether to import it; say yes and it is
              saved to your library and goes on the screen. Nothing is imported without a yes. Needs the internet.
            </span>
          </span>
        </label>
        <label className="mt-3 block pl-6">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Musixmatch API key (optional)</span>
          <input
            type="password"
            disabled={!(settings?.autoFollowFindSongs ?? true) || !(settings?.autoFollowFindOnline ?? true)}
            value={settings?.musixmatchKey ?? ""}
            onChange={(e) => patchSettings({ musixmatchKey: e.target.value || null })}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)] disabled:opacity-50"
          />
          <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
            Musixmatch searches by the words being sung. A free key names the song and its words are fetched from the
            free database; its free plan gives only part of each song, which is never put on the screen. A key with a
            full-lyrics licence from Musixmatch brings the whole song. Keys come from{" "}
            <a href="https://developer.musixmatch.com" target="_blank" rel="noreferrer" className="text-[var(--v-accent)] hover:underline">
              developer.musixmatch.com
            </a>
            .
          </span>
        </label>
        <label className="mt-3 block pl-6">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Genius access token (optional)</span>
          <input
            type="password"
            disabled={!(settings?.autoFollowFindSongs ?? true) || !(settings?.autoFollowFindOnline ?? true)}
            value={settings?.geniusToken ?? ""}
            onChange={(e) => patchSettings({ geniusToken: e.target.value || null })}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)] disabled:opacity-50"
          />
          <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
            Helps name songs the free database cannot find by title, such as many African gospel songs: Genius searches
            by the words being sung. Genius gives the song's name only, never its words; when no free lyrics exist, the
            box offers a web search and a place to paste a link to the lyrics. A free token comes from{" "}
            <a href="https://genius.com/api-clients" target="_blank" rel="noreferrer" className="text-[var(--v-accent)] hover:underline">
              genius.com/api-clients
            </a>
            .
          </span>
        </label>

        <label className="mt-4 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={settings?.autoFollowAppCommands ?? true}
            onChange={(e) => patchSettings({ autoFollowAppCommands: e.target.checked })}
          />
          <span>
            Voice commands for the app
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              Say &ldquo;media tab&rdquo;, &ldquo;go to the Bible tab&rdquo; or just &ldquo;presentations&rdquo; and the
              app switches at once, even when the name is a little misheard. Say &ldquo;look for Amazing Grace&rdquo; or
              &ldquo;open the welcome flyer&rdquo; and it finds it and puts it in Preview. Say &ldquo;display welcome to
              church&rdquo; or &ldquo;put the offering slide on the screen&rdquo; and it goes on the screen: a picture by its
              name or the words on it, or a slide of the open presentation.
            </span>
          </span>
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            disabled={!(settings?.autoFollowAppCommands ?? true)}
            checked={settings?.autoFollowFlyers ?? true}
            onChange={(e) => patchSettings({ autoFollowFlyers: e.target.checked })}
          />
          <span>
            Show a flyer when it is mentioned
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              When someone says &ldquo;next week is our Night of Glory&rdquo;, the picture in Media that says Night of Glory
              goes on the screen by itself, and comes off once they stop talking about it, back to what was showing.
              Not while a song is being followed.
            </span>
          </span>
        </label>

        <label className="mt-4 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={settings?.visionSearch ?? false}
            onChange={(e) => patchSettings({ visionSearch: e.target.checked })}
          />
          <span>
            Find pictures by what they show (sends pictures to an AI service)
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              Off by default. When on, a small copy of each picture in your media library is sent once to Anthropic&rsquo;s
              Claude, which describes it (&ldquo;a wooden cross at sunset&rdquo;) so &ldquo;look for the cross&rdquo; finds it
              even with no words on it. The descriptions are kept on this computer. It uses your own Anthropic key and is billed to you.
            </span>
          </span>
        </label>
        {settings?.visionSearch && (
          <label className="mt-2 block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Anthropic API key</span>
            <input
              type="password"
              placeholder="sk-ant-..."
              value={settings?.anthropicApiKey ?? ""}
              onChange={(e) => patchSettings({ anthropicApiKey: e.target.value || null })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
            />
          </label>
        )}
      </Group>

      <Group title="How quickly it moves" icon={Ear}>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Changing to another passage</span>
          <select
            value={settings?.autoFollowSwitchCare ?? "careful"}
            onChange={(e) => patchSettings({ autoFollowSwitchCare: e.target.value as "quick" | "careful" })}
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
          >
            <option value="careful">Careful - wait for more of the sentence before leaving the chapter on screen</option>
            <option value="quick">Quick - switch on the first sign</option>
          </select>
          <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
            While the preacher reads a chapter, a passing mention of another verse, or a few words that match one,
            will not change the screen. It moves when he says something like &ldquo;turn with me to Romans 8&rdquo;,
            quotes a long stretch of another passage, or keeps coming back to it. The next verse in the chapter
            you are in always follows at once.
          </span>
        </label>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <label className="block">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Sensitivity</span>
              <span className="text-[11px] font-medium text-[var(--v-accent)]">
                {sensitivityLabel(settings?.autoFollowThreshold ?? 0.34)}
              </span>
            </div>
            {/* Slider is inverted: left = more eager (lower threshold). */}
            <input
              type="range"
              min={0.15}
              max={0.6}
              step={0.01}
              value={0.75 - (settings?.autoFollowThreshold ?? 0.34)}
              onChange={(e) => patchSettings({ autoFollowThreshold: Number((0.75 - Number(e.target.value)).toFixed(2)) })}
              className="w-full accent-[var(--v-accent)]"
            />
            <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
              Higher = advances sooner but may jump early.
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Look-ahead (slides)</span>
            <select
              value={settings?.autoFollowLookahead ?? 3}
              onChange={(e) => patchSettings({ autoFollowLookahead: Number(e.target.value) })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
            <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
              How far ahead it scans for the next matching slide.
            </span>
          </label>
        </div>
      </Group>
    </div>
  );
}

/**
 * Everything that leaves this machine: the browser-source canvas, NDI, the
 * one-click OBS/vMix hand-off, and the companion screen URLs with their PIN.
 * Grouped together because setting up a stream means touching all of them.
 */
function StreamingSection({
  settings,
  patchSettings,
  desktop,
  stageNotes,
  onStageNotes,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  desktop: ReturnType<typeof useDesktop>;
  /** Live service notes shown on the stage display; owned by the operator page. */
  stageNotes?: string;
  onStageNotes?: (v: string) => void;
}) {
  const pageOrigin = typeof window !== "undefined" ? window.location.origin : "";
  // In the tablet app the page's own address is https://localhost, which no other
  // device can open; the tablet's network address is what to hand out.
  const [tabletOrigin, setTabletOrigin] = useState<string | null>(null);
  const [, setNetChecked] = useState(false); // re-renders so networkProblem shows
  useEffect(() => {
    if (isEmbeddedApp())
      void networkOrigin().then((o) => {
        setTabletOrigin(o);
        setNetChecked(true);
      });
  }, []);
  const origin = isEmbeddedApp() ? (tabletOrigin ?? "") : pageOrigin;
  const { lanIps, lanDetails, port } = useNetworkOrigin(desktop);

  return (
    <div>
      <GoLiveGroup
        desktop={desktop}
        inputIsMixer={isMixerFeed(settings?.audio?.inputLabel ?? null, settings?.audio?.mixerFeed ?? "auto")}
      />
      <VerticalCanvasGroup settings={settings} patchSettings={patchSettings} />
      <OnlineAudienceGroup settings={settings} patchSettings={patchSettings} />
      <Group title="Stream canvas" icon={MonitorPlay}>
        <label className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-sm">Overlay canvas size</span>
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              Match this to your OBS canvas so lower thirds land in the same place at any source size.
            </span>
          </span>
          <select
            value={settings?.stream?.canvas ?? "1920x1080"}
            onChange={(e) =>
              patchSettings({
                stream: {
                  canvas: e.target.value,
                  fps: settings?.stream?.fps ?? 30,
                  bitrateKbps: settings?.stream?.bitrateKbps ?? 4500,
                  encoder: settings?.stream?.encoder ?? "x264",
                },
              })
            }
            className="shrink-0 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]"
          >
            {["1920x1080", "1280x720", "2560x1440", "3840x2160", "1080x1920"].map((c) => (
              <option key={c} value={c}>
                {c === "1080x1920" ? `${c} (vertical)` : c}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          Frame rate, bitrate and encoder are set in OBS, not here - see the{" "}
          <a
            href="https://www.vifug.com/guide#streaming"
            target="_blank"
            rel="noreferrer"
            className="text-[var(--v-accent)] hover:underline"
          >
            streaming guide
          </a>
          .
        </p>
      </Group>

      <Group title="NDI output" icon={Film}>
        <NdiPanel settings={settings} patchSettings={patchSettings} desktop={desktop} origin={origin} />
      </Group>

      <Group title="Teleport to OBS / vMix" icon={Rocket}>
        <TeleportPanel settings={settings} patchSettings={patchSettings} origin={origin} />
      </Group>

      <ScreensGroup settings={settings} patchSettings={patchSettings} desktop={desktop} />

      <Group title="Stream / OBS source" icon={Radio}>
        <StreamSourceCard settings={settings} patchSettings={patchSettings} />
      </Group>

      <Group title="Outputs & companion screens" icon={Monitor}>
        {/* Notes the band reads on the stage display. Content rather than
            configuration, so it is kept at the top where it can be found
            quickly - it changes from service to service. */}
        {onStageNotes && (
          <label className="mb-3 block">
            <span className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
              <NotebookPen className="h-3 w-3" /> Notes for the stage display
            </span>
            <textarea
              value={stageNotes ?? ""}
              onChange={(e) => onStageNotes(e.target.value)}
              rows={2}
              placeholder="e.g. Key of G · repeat chorus 2x · pastor speaks after bridge"
              className="w-full resize-none rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 py-2 text-[12px] outline-none focus:border-[var(--v-accent)]"
            />
            <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
              Shown to the worship team on the stage display, alongside the current and next slide.
            </span>
          </label>
        )}
        {/* What the platform actually sees. Beside the notes rather than
            buried with the screens: the person deciding the band should not
            be shown the next line is the person typing the notes. */}
        <div className="mb-3">
          <span className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
            <Monitor className="h-3 w-3" /> What the stage display shows
          </span>
          <div className="space-y-1.5 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] p-2.5">
            {STAGE_PARTS.map((part) => (
              <div key={part.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-[12px]">{part.label}</span>
                  <span className="block text-[11px] text-[var(--v-text-faint)]">{part.hint}</span>
                </span>
                <Toggle
                  label={part.label}
                  checked={stageShows(settings?.stageParts, part.id)}
                  onChange={(v) => patchSettings({ stageParts: { ...settings?.stageParts, [part.id]: v } })}
                />
              </div>
            ))}
          </div>
          <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">
            Turn the top row or the bottom row off entirely and the words take that space back.
            The Stage button in the top bar previews the result.
          </span>
        </div>
        <RemotePinPanel settings={settings} patchSettings={patchSettings} />
        <ul className="space-y-1.5 text-sm">
          {[
            { label: "Live view (tablet / spare screen, full screen)", url: `${origin}/#/projector` },
            { label: "Stage display (band / confidence monitor)", url: `${origin}/#/stage` },
            { label: "Phone remote", url: `${origin}/#/remote` },
            { label: "Stream overlay (OBS browser source)", url: `${origin}/#/stream` },
          ].filter(() => !(isEmbeddedApp() && !tabletOrigin)).map((l) => (
            <li key={l.url} className="flex items-center justify-between gap-3">
              <span className="text-[var(--v-text-dim)]">{l.label}</span>
              <a href={l.url} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-medium text-[var(--v-accent)] hover:underline">
                Open ↗
              </a>
            </li>
          ))}
        </ul>
        {isEmbeddedApp() && !tabletOrigin ? (
          <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
            No address other devices can open yet. Connect the tablet to Wi-Fi and reopen this page
            {networkProblem ? ` (${networkProblem})` : ""}.
          </p>
        ) : null}

        {desktop && (
          <div className="mt-4 border-t border-[var(--v-border)] pt-4">
            <p className="mb-2 text-[12px] uppercase tracking-wide text-[var(--v-text-faint)]">
              On another device (same Wi-Fi)
            </p>
            <FirewallPanel desktop={desktop} />
            {lanIps.length === 0 ? (
              <p className="text-[12px] text-[var(--v-text-faint)]">
                Detecting this machine's network address… make sure it's connected to Wi-Fi or Ethernet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {lanIps.map((ip, i) => {
                  const netOrigin = `http://${ip}:${port}`;
                  const adapter = lanDetails.find((d) => d.address === ip)?.adapter;
                  return (
                    <div key={ip} className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] p-2.5">
                      <p className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-[var(--v-text)]">
                        <Radio className="h-3 w-3 text-[var(--v-accent)]" /> {ip}
                        {adapter && (
                          <span className="font-normal text-[var(--v-text-faint)]">on {adapter}</span>
                        )}
                        {i === 0 && lanIps.length > 1 && (
                          <span className="rounded-full bg-[var(--v-accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-accent)]">
                            Try first
                          </span>
                        )}
                      </p>
                      <ul className="space-y-1">
                        {[
                          { label: "Live view", path: "/#/projector" },
                          { label: "Stage", path: "/#/stage" },
                          { label: "Remote", path: "/#/remote" },
                          { label: "Stream", path: "/#/stream" },
                        ].map((l) => (
                          <li key={l.path} className="flex items-center justify-between gap-2">
                            <code className="min-w-0 flex-1 truncate text-[12px] text-[var(--v-text-dim)]">{netOrigin}{l.path}</code>
                            <button
                              onClick={() => navigator.clipboard?.writeText(`${netOrigin}${l.path}`)}
                              className="shrink-0 text-[11px] font-medium text-[var(--v-accent)] hover:underline"
                            >
                              Copy {l.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
              Type one of these into a phone or another computer's browser on the same network - the
              links above only work on this machine.
            </p>
          </div>
        )}
      </Group>
    </div>
  );
}

function ShortcutsSection({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  return (
    <div>
      <Group title="Keyboard shortcuts" icon={Keyboard}>
        <ShortcutsPanel settings={settings} patchSettings={patchSettings} />
      </Group>
    </div>
  );
}

/* ---------------- What Vifug is for ---------------- */

function AppModeGroup({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const qc = useQueryClient();
  const current = appModeOf(settings);
  const [busy, setBusy] = useState(false);

  const choose = async (mode: AppMode) => {
    if (mode === current.id || busy) return;
    setBusy(true);
    try {
      // A media install starts with a few public-domain songs rather than an
      // empty shelf. Idempotent on the server, so choosing it twice adds nothing.
      if (mode === "media") {
        await fetch("/api/songs/starter-pack", { method: "POST" }).catch(() => {});
        qc.invalidateQueries({ queryKey: ["songs"] });
      }
      patchSettings({ appMode: mode });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Group title="What Vifug is for" icon={Church}>
      <p className="mb-3 text-[12px] text-[var(--v-text-faint)]">
        This decides what is offered, and nothing is deleted. Outside church the Bible, the
        hymn and worship library and the Scripture options are hidden, and switching back to
        Church brings every one of them back.
      </p>
      <div role="radiogroup" aria-label="What Vifug is for" className="grid gap-2 sm:grid-cols-3">
        {APP_MODES.map((m) => {
          const active = current.id === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy}
              onClick={() => void choose(m.id)}
              className={`rounded-lg border-2 p-2.5 text-left transition-colors disabled:opacity-60 ${
                active
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]"
                  : "border-[var(--v-border)] hover:border-[var(--v-text-faint)]"
              }`}
            >
              <span className={`block text-sm font-semibold ${active ? "text-[var(--v-accent)]" : ""}`}>{m.label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-[var(--v-text-dim)]">{m.summary}</span>
            </button>
          );
        })}
      </div>
    </Group>
  );
}

/* ---------------- Logo ---------------- */

function LogoGroup({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const logo: LogoSettings = { ...DEFAULT_LOGO, ...(settings?.logo ?? {}) };
  const set = (patch: Partial<LogoSettings>) => patchSettings({ logo: { ...logo, ...patch } });
  const media = useMedia();
  const upload = useUploadMedia();
  const images = (media.data ?? []).filter((m) => m.type === "image");
  const [uploadError, setUploadError] = useState<string | null>(null);

  const positions: { id: LogoPosition; label: string }[] = [
    { id: "top-left", label: "Top left" },
    { id: "top-right", label: "Top right" },
  ];

  return (
    <Group title="Logo" icon={ImageIcon}>
      <label className="flex items-center justify-between">
        <span className="text-sm">Show a logo in a corner of the live screen</span>
        <Toggle checked={logo.enabled} onChange={(v) => set({ enabled: v })} />
      </label>
      <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
        Sits over everything on the projector and stream overlay - handy on live camera or capture-card
        video, where there is no slide background to carry your branding. A PNG with a transparent
        background looks best.
      </p>

      <div className="mt-3">
        <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Logo image</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {images.map((m) => (
            <button
              key={m.id}
              onClick={() => set({ url: m.url })}
              aria-label={`Use ${m.name ?? "this image"} as the logo`}
              aria-pressed={logo.url === m.url}
              className={`h-12 w-16 overflow-hidden rounded border-2 bg-[var(--v-surface-3)] ${
                logo.url === m.url
                  ? "border-[var(--v-accent)]"
                  : "border-[var(--v-border)] hover:border-[var(--v-accent)]"
              }`}
            >
              <MediaImg src={m.url} alt="" className="h-full w-full object-contain" />
            </button>
          ))}
          <label className="flex h-12 cursor-pointer items-center gap-1.5 rounded border border-dashed border-[var(--v-border)] px-3 text-[12px] hover:border-[var(--v-accent)]">
            {upload.isPending ? "Uploading…" : "Upload logo"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setUploadError(null);
                try {
                  const item = await upload.mutateAsync(f);
                  set({ url: item.url, enabled: true });
                } catch (err) {
                  setUploadError(err instanceof Error ? err.message : "Could not upload that image.");
                }
              }}
            />
          </label>
          {logo.url && (
            <button
              onClick={() => set({ url: null })}
              className="text-[12px] text-[var(--v-text-faint)] underline hover:text-[var(--v-text)]"
            >
              Remove
            </button>
          )}
        </div>
        {uploadError && <p className="mt-1.5 text-[12px] text-amber-500">{uploadError}</p>}
      </div>

      <div className="mt-3">
        <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Corner</span>
        <div className="flex gap-2">
          {positions.map((p) => (
            <button
              key={p.id}
              onClick={() => set({ position: p.id })}
              aria-pressed={logo.position === p.id}
              className={`flex-1 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${
                logo.position === p.id
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {settings?.timer?.enabled &&
        settings.timer.position === logo.position &&
        (settings.timer.screens?.live || settings.timer.screens?.stream) && (
          <p className="mt-2 text-[12px] text-amber-500">
            The service timer is also in this corner on the live screen - move one of them so they
            do not sit on top of each other.
          </p>
        )}

      <label className="mt-3 block">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Size</span>
          <span className="text-[11px] font-medium text-[var(--v-accent)]">{logo.sizePct}% of the screen width</span>
        </div>
        <input
          type="range"
          min={4}
          max={30}
          value={logo.sizePct}
          onChange={(e) => set({ sizePct: Number(e.target.value) })}
          className="w-full accent-[var(--v-accent)]"
        />
      </label>

      <label className="mt-3 block">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Opacity</span>
          <span className="text-[11px] font-medium text-[var(--v-accent)]">{Math.round(logo.opacity * 100)}%</span>
        </div>
        <input
          type="range"
          min={20}
          max={100}
          value={Math.round(logo.opacity * 100)}
          onChange={(e) => set({ opacity: Number(e.target.value) / 100 })}
          className="w-full accent-[var(--v-accent)]"
        />
      </label>

      <label className="mt-3 flex items-center justify-between">
        <span className="text-sm">Only while live camera / capture video is showing</span>
        <Toggle checked={!!logo.onlyOverVideo} onChange={(v) => set({ onlyOverVideo: v })} />
      </label>

      {logo.url && (
        <div className="relative mt-4 aspect-video overflow-hidden rounded-lg border border-[var(--v-border)] bg-gradient-to-br from-slate-700 to-slate-900">
          <LogoOverlay logo={{ ...logo, enabled: true, onlyOverVideo: false }} hasVideo />
          <span className="absolute bottom-2 left-3 text-[11px] text-white/60">Preview</span>
        </div>
      )}
    </Group>
  );
}

/* ---------------- Announcement ticker ---------------- */

function AnnouncementGroup({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const a = settings?.announcement ?? { enabled: false, text: "", speed: 22, bgColor: null, textColor: null, position: "bottom" as const };
  const set = (patch: Partial<NonNullable<AppSettings["announcement"]>>) =>
    patchSettings({ announcement: { ...a, ...patch } });

  return (
    <Group title="Announcement ticker" icon={Megaphone}>
      <label className="flex items-center justify-between">
        <span className="text-sm">Scroll a message across the {a.position === "top" ? "top" : "bottom"} of the screen</span>
        <Toggle checked={a.enabled} onChange={(v) => set({ enabled: v })} />
      </label>
      <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
        Shows on the projector and stream overlay - independent of whatever's live, so it keeps
        scrolling even when the screen is blank.
      </p>

      <div className="mt-3">
        <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Where it scrolls</span>
        <div className="flex gap-2">
          {(["bottom", "top"] as const).map((pos) => (
            <button
              key={pos}
              type="button"
              aria-pressed={(a.position ?? "bottom") === pos}
              onClick={() => set({ position: pos })}
              className={`flex-1 rounded-md border px-2 py-2 text-[13px] transition-colors ${
                (a.position ?? "bottom") === pos
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
              }`}
            >
              {pos === "top" ? "Top of the screen" : "Bottom of the screen"}
            </button>
          ))}
        </div>
      </div>

      <label className="mt-3 block">
        <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Message</span>
        <textarea
          value={a.text}
          onChange={(e) => set({ text: e.target.value })}
          placeholder="e.g. Potluck lunch after service in the hall - everyone welcome!"
          rows={2}
          className="w-full resize-none rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
        />
      </label>

      <label className="mt-3 block">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Scroll speed</span>
          <span className="text-[11px] font-medium text-[var(--v-accent)]">{a.speed}s per loop</span>
        </div>
        <input
          type="range"
          min={8}
          max={50}
          value={a.speed}
          onChange={(e) => set({ speed: Number(e.target.value) })}
          className="w-full accent-[var(--v-accent)]"
        />
        <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">Lower = faster scroll.</span>
      </label>

      <div className="mt-3 grid grid-cols-2 gap-4">
        <ColorField
          label="Bar background"
          value={a.bgColor ?? null}
          fallback="#000000"
          onChange={(v) => set({ bgColor: v })}
        />
        <ColorField
          label="Text color"
          value={a.textColor ?? null}
          fallback="#ffffff"
          onChange={(v) => set({ textColor: v })}
        />
      </div>

      {a.enabled && a.text.trim() && (
        <div className="relative mt-4 h-12 overflow-hidden rounded-lg border border-[var(--v-border)] bg-black">
          <div
            className="flex h-full items-stretch"
            style={{ [a.position === "top" ? "borderBottom" : "borderTop"]: "2px solid var(--v-accent)", backgroundColor: hexToRgba(a.bgColor || "#000000", 0.78) }}
          >
            <span className="flex shrink-0 items-center bg-[var(--v-accent)] px-3 text-[11px] font-bold uppercase tracking-wide text-black">
              Announcement
            </span>
            <div className="flex min-w-0 flex-1 items-center overflow-hidden">
              <div className="v-ticker-track" style={{ animationDuration: `${Math.max(6, a.speed)}s` }}>
                <span className="v-ticker-item font-lyric text-sm font-semibold" style={{ color: a.textColor || "#ffffff" }}>{a.text}</span>
                <span className="v-ticker-item font-lyric text-sm font-semibold" style={{ color: a.textColor || "#ffffff" }} aria-hidden="true">{a.text}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </Group>
  );
}

/* ---------------- Projection on/off + which screen ---------------- */

/**
 * Turning projection on and off, and choosing where it goes.
 *
 * The output opens by itself when a screen is connected, but "by itself" is
 * not the same as "out of your hands": a second screen might be a recording
 * monitor rather than the congregation's, and during setup an operator often
 * wants it off entirely. So every screen is listed with the resolution that
 * identifies it, and sending the output to one is a single click that also
 * remembers the choice for next time.
 */
function ProjectionControl({
  displays,
  projector,
  chosenId,
  onChoose,
}: {
  displays: DisplayInfo[];
  projector?: ProjectorApi;
  chosenId: number | null;
  onChoose: (displayId: number | null) => void;
}) {
  const open = projector?.open ?? false;
  const activeId = projector?.targetDisplay?.id ?? null;

  const sendTo = (d: DisplayInfo) => {
    onChoose(d.id);
    projector?.openProjector(d.id);
  };

  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm">
          <span className={`h-2 w-2 rounded-full ${open ? "bg-[var(--v-ok)]" : "bg-[var(--v-text-faint)]"}`} />
          {open ? "Projecting" : "Output is off"}
        </span>
        {open ? (
          <VButton variant="subtle" size="sm" onClick={() => projector?.closeProjector()}>
            <MonitorX className="h-3.5 w-3.5" /> Turn off
          </VButton>
        ) : (
          <VButton
            variant="primary"
            size="sm"
            onClick={() => projector?.openProjector()}
            disabled={!displays.some((d) => !d.isPrimary) && chosenId == null}
          >
            <Monitor className="h-3.5 w-3.5" /> Turn on
          </VButton>
        )}
      </div>

      <span className="mb-1.5 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
        Send the output to
      </span>
      <div className="space-y-1.5">
        {displays.map((d) => {
          const isActive = open && activeId === d.id;
          const isChosen = chosenId === d.id;
          return (
            <div
              key={d.id}
              className={`flex items-center gap-2.5 rounded-md border px-2.5 py-2 ${
                isActive
                  ? "border-[var(--v-ok)]/50 bg-[var(--v-ok)]/10"
                  : "border-[var(--v-border)] bg-[var(--v-surface-3)]"
              }`}
            >
              <Monitor
                className={`h-4 w-4 shrink-0 ${isActive ? "text-[var(--v-ok)]" : "text-[var(--v-text-faint)]"}`}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium">
                  {d.label}
                  {d.isPrimary && (
                    <span className="ml-1.5 font-normal text-[var(--v-text-faint)]">
                      your screen
                    </span>
                  )}
                </span>
                <span className="block text-[10.5px] text-[var(--v-text-faint)]">
                  {d.size.width}×{d.size.height}
                  {isChosen && !isActive ? " · preferred" : ""}
                </span>
              </span>
              {isActive ? (
                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-ok)]">
                  On air
                </span>
              ) : (
                <button
                  onClick={() => sendTo(d)}
                  className="shrink-0 rounded px-2 py-1 text-[12px] font-medium text-[var(--v-accent)] hover:bg-[var(--v-accent-soft)]"
                >
                  Send here
                </button>
              )}
            </div>
          );
        })}
      </div>

      {displays.length <= 1 && (
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          Only this screen is connected. Plug in a projector or TV and it appears here on its own -
          no restart needed.
        </p>
      )}
      {chosenId != null && (
        <button
          onClick={() => onChoose(null)}
          className="mt-2 text-[12px] text-[var(--v-text-faint)] hover:text-[var(--v-text)]"
        >
          Forget preferred screen (use whichever is not mine)
        </button>
      )}
    </div>
  );
}

/* ---------------- Firewall / companion-screen reachability ---------------- */

/**
 * Why the phone cannot connect.
 *
 * When a companion screen fails, the address is almost never the problem - the
 * operating system's firewall is quietly refusing the connection, and the only
 * symptom is a browser that spins and times out. There is nothing in that for
 * the operator to diagnose, so the app checks and says so directly, and on
 * Windows offers to add the rule itself.
 */
function FirewallPanel({ desktop }: { desktop: ReturnType<typeof useDesktop> }) {
  const [state, setState] = useState<FirewallState | null>(null);
  const [working, setWorking] = useState(false);

  const check = () => {
    desktop?.firewallStatus?.().then(setState).catch(() => setState(null));
  };
  useEffect(check, [desktop]);

  const allow = async () => {
    setWorking(true);
    try {
      setState((await desktop?.firewallAllow?.()) ?? null);
    } catch {
      /* the handler already reports failure through its return value */
    } finally {
      setWorking(false);
    }
  };

  // No answer yet, or a platform where there is nothing useful to say.
  if (!state || (state.status === "unknown" && !state.fixable)) return null;

  const ok = state.status === "ok";
  return (
    <div
      className={`mb-3 rounded-md border p-2.5 ${
        ok
          ? "border-[var(--v-border)] bg-[var(--v-surface-3)]"
          : "border-amber-500/40 bg-amber-500/10"
      }`}
    >
      <p className="flex items-start gap-2 text-[12px]">
        {ok ? (
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--v-ok)]" />
        ) : (
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
        )}
        <span className={ok ? "text-[var(--v-text-dim)]" : "text-amber-200"}>{state.detail}</span>
      </p>
      {!ok && state.fixable && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <VButton variant="primary" size="sm" onClick={allow} disabled={working}>
            {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
            {working ? "Waiting for approval…" : "Allow through the firewall"}
          </VButton>
          <span className="text-[10.5px] text-[var(--v-text-faint)]">
            Windows will ask for administrator approval. The rule only lets devices on this same
            network connect.
          </span>
        </div>
      )}
    </div>
  );
}

/* ---------------- About / credits ---------------- */

/** One capability, described in a sentence rather than a marketing bullet. */
function AboutFeature({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Music4;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 border-b border-[var(--v-border)] py-3 last:border-0 last:pb-0 first:pt-0">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--v-accent)]" />
      <div className="min-w-0">
        <p className="text-[14px] font-semibold">{title}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--v-text-dim)]">{children}</p>
      </div>
    </div>
  );
}

/**
 * Settings > About, tablet app only: where this tablet's Vifug lives, and the
 * second screen. Shown nowhere else.
 */
function TabletGroup() {
  const embedded = isEmbeddedApp();
  const hasDisplay = canUseExternalDisplay();
  const [display, setDisplay] = useState<TabletDisplay | null>(null);
  const [auto, setAuto] = useState(autoProjectorEnabled);
  const [shown, setShown] = useState<boolean | null>(null);

  useEffect(() => {
    if (!hasDisplay) return;
    void getDisplays().then(setDisplay);
    return onDisplayChanged(setDisplay);
  }, [hasDisplay]);

  const btn =
    "inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold disabled:opacity-50";
  const primary = `${btn} bg-gradient-to-b from-[var(--v-accent)] to-[var(--v-accent-2)] text-black shadow-[0_2px_12px_var(--v-accent-glow)] hover:brightness-110`;
  const plain = `${btn} border border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text)] hover:brightness-110`;

  return (
    <Group title="Vifug tablet app" icon={Monitor}>
      <p className="text-[14px] leading-relaxed text-[var(--v-text-dim)]">
        {embedded
          ? "Vifug is running on this tablet. Your songs, Bible, themes and media are stored here, and it works with no computer and no internet."
          : "This tablet is showing a Vifug that runs somewhere else (a computer on your Wi-Fi, or the online copy)."}
      </p>

      {hasDisplay ? (
        <div className="mt-4 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] p-3.5">
          <p className="text-[13px] font-semibold text-[var(--v-text)]">Second screen</p>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--v-text-dim)]">
            {display?.external
              ? `A screen is connected (${display.width} x ${display.height}). The live output goes there and this tablet stays your control screen.`
              : "No screen is connected. Plug the tablet into the projector with an HDMI or USB-C cable and the live output goes there by itself."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={primary}
              disabled={!display?.external}
              onClick={() => void showProjector().then(setShown)}
            >
              Show the live output on that screen
            </button>
            <button type="button" className={plain} onClick={() => void hideProjector().then(() => setShown(false))}>
              Stop
            </button>
          </div>
          {shown === false ? (
            <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">Nothing is showing on the second screen.</p>
          ) : null}
          <label className="mt-3 flex items-center gap-2 text-[13px] text-[var(--v-text-dim)]">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => {
                setAuto(e.target.checked);
                setAutoProjector(e.target.checked);
              }}
            />
            Open it by itself when a screen is plugged in
          </label>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => {
          window.location.href = tabletShellHome();
        }}
        className={`mt-4 ${embedded ? plain : primary}`}
      >
        {embedded ? "Use a Vifug on a computer instead" : "Change server or screen"}
      </button>
    </Group>
  );
}

function AboutSection({ desktop }: { desktop: ReturnType<typeof useDesktop> }) {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    desktop?.getAppVersion?.().then(setVersion).catch(() => {});
  }, [desktop]);

  return (
    <div>
      {/* Identity */}
      <Group title="About" icon={Info}>
        <div className="flex items-center gap-3.5">
          <img src="/vifug-mark.png" alt="" width={56} height={56} className="h-14 w-14 shrink-0" draggable={false} />
          <div className="min-w-0">
            <p className="font-display text-lg font-bold tracking-tight">
              Vifug
              {version ? (
                <span className="ml-2 text-sm font-normal text-[var(--v-text-faint)]">v{version}</span>
              ) : null}
            </p>
            <p className="text-[12px] text-[var(--v-text-dim)]">
              Free, offline-first live presentation software for churches, media houses and presenters.
            </p>
          </div>
        </div>

        <p className="mt-4 text-[14px] leading-relaxed text-[var(--v-text-dim)]">
          Vifug puts song lyrics, scripture, slides, cameras and video on the screen and on the stream.
          It began in churches and is now used by media houses and presenters too: anyone who needs
          presentation software to be dependable and free, not expensive and complicated. It is designed
          around the way a live event actually runs: you cue what is coming next in preview, then send it
          to the screen when the moment arrives, so nothing reaches the audience before you mean it to.
        </p>
        <ul className="mt-3 space-y-1.5 text-[14px] leading-relaxed text-[var(--v-text-dim)]">
          <li>
            <span className="font-semibold text-[var(--v-text)]">Churches:</span> songs and hymns, the Bible,
            service plans and AI auto-follow for the preacher and the worship leader.
          </li>
          <li>
            <span className="font-semibold text-[var(--v-text)]">Media houses:</span> TV, studios and live-stream
            teams use it for titles, lower thirds, tickers, cameras and a clean NDI or OBS feed, and stream
            straight to YouTube, Facebook and Twitch.
          </li>
          <li>
            <span className="font-semibold text-[var(--v-text)]">Presenters:</span> slides, PowerPoint and PDF
            decks, pictures and video only, with no songs or Bible in the way.
          </li>
        </ul>
        <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--v-text-faint)]">
          Choose Church, Media &amp; entertainment or Presentations only in General, under What Vifug is for.
          It hides what that kind of team does not use, and nothing is deleted.
        </p>
        <p className="mt-3 text-[14px] leading-relaxed text-[var(--v-text-dim)]">
          Vifug runs on Windows, macOS and Linux, in a browser, and as a tablet app for Android tablets and
          iPad. The tablet app runs the whole of Vifug on the tablet, with no computer and no internet, and
          puts the live output on a projector plugged into it.{" "}
          <a
            href={`${DOWNLOAD_PAGE}#tablets`}
            target="_blank"
            rel="noreferrer"
            className="text-[var(--v-accent)] hover:underline"
          >
            Get the tablet app
          </a>
          .
        </p>
        <p className="mt-3 text-[14px] leading-relaxed text-[var(--v-text-dim)]">
          Everything lives on your computer. Your songs, Bible versions, media and service plans are
          stored in a local database and a folder in your Documents, so the app opens and runs at full
          speed with no internet connection, no account, no subscription and no per-seat licence. The
          network is only ever used for optional extras you switch on yourself, such as AI auto-follow or
          a phone remote on your own Wi-Fi.
        </p>
      </Group>

      {/* Inside the Vifug tablet app. */}
      {isTabletShell() ? <TabletGroup /> : null}

      {/* Browser only. The two paragraphs above describe the installed app;
          on the hosted one neither the local storage nor the same-Wi-Fi rule
          holds, so correct it here rather than leaving it to mislead. */}
      {!desktop && !isTabletShell() ? (
        <Group title="You are using Vifug in a browser" icon={Globe}>
          <p className="text-[14px] leading-relaxed text-[var(--v-text-dim)]">
            This is the hosted version. Your library lives on the server rather than this computer,
            and the projector, stage display and phone remote reach it over the internet - they do not
            have to be on the same Wi-Fi. Everything else works the same.
          </p>
          <p className="mt-3 text-[14px] leading-relaxed text-[var(--v-text-dim)]">
            The installed app is the one to run on a Sunday: it needs no connection at all, and it can
            put NDI straight onto your network instead of going through OBS. It is the same software and
            it is free.
          </p>
          <a
            href={DOWNLOAD_PAGE}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-gradient-to-b from-[var(--v-accent)] to-[var(--v-accent-2)] px-3.5 text-sm font-semibold text-black shadow-[0_2px_12px_var(--v-accent-glow)] hover:brightness-110"
          >
            <Download className="h-4 w-4" /> Download for Windows, macOS or Linux
          </a>
        </Group>
      ) : null}

      {/* What it does */}
      <Group title="What it does" icon={LayoutList}>
        <AboutFeature icon={Music4} title="Lyrics">
          A searchable song library with verse, chorus and bridge sections, dual-language display for
          bilingual congregations, and control over how many lines land on each slide.
        </AboutFeature>
        <AboutFeature icon={BookOpen} title="Bible">
          Offline scripture in multiple versions, with its own look so verses can be styled differently
          from song lyrics, and the reference shown above the text in the classic projection layout.
        </AboutFeature>
        <AboutFeature icon={MonitorPlay} title="Presentations">
          Build slides in the app or import a PowerPoint deck, which keeps the deck's own background and
          text colours rather than flattening everything to plain text.
        </AboutFeature>
        <AboutFeature icon={ImageIcon} title="Media and live video">
          Still images and looping video as slide backgrounds, plus live screen, window and camera or
          capture-card input that can go full screen, sit behind a lower third, or share the screen
          side by side with the slide.
        </AboutFeature>
        <AboutFeature icon={Monitor} title="Outputs">
          A dedicated projector window on a second monitor, a stage display carrying the current and next
          slide for the band, a transparent browser source for OBS and vMix, and NDI output for switchers
          that speak it.
        </AboutFeature>
        <AboutFeature icon={Link2} title="Companion screens">
          Any phone, tablet or laptop on the same Wi-Fi can open the stage display or a PIN-protected
          remote that cues, blanks and sends slides live from across the room.
        </AboutFeature>
        <AboutFeature icon={Ear} title="AI auto-follow">
          Optional speech recognition listens to the room and follows the worship leader through the
          song, advancing slides on its own. Your manual control always overrides it.
        </AboutFeature>
        <AboutFeature icon={Megaphone} title="Announcements">
          A scrolling ticker along the bottom or top of the output for notices, with its own background and
          text colour so it reads clearly over any slide.
        </AboutFeature>
        <AboutFeature icon={Keyboard} title="Built for the booth">
          Every live control is on the keyboard and every binding can be changed, so an operator can run
          a whole service without hunting for a button.
        </AboutFeature>
      </Group>

      {/* Privacy */}
      <Group title="Your data" icon={Lock}>
        <p className="text-[12.5px] leading-relaxed text-[var(--v-text-dim)]">
          Songs, slides, plans and settings are kept in a local database on this machine, and
          your images and video sit in a normal folder inside Documents that you can browse, add to and
          back up with Explorer or Finder. Nothing is uploaded and there is no telemetry. If you enable
          AI auto-follow, audio from the selected microphone is sent to the speech service you have
          configured for as long as it is listening, and only then.
        </p>
      </Group>

      {/* Support. The same six ways the website offers, so someone who wants
          to help does not have to go looking for the page that says how. */}
      <Group title="Support Vifug" icon={Heart}>
        <p className="text-[14px] leading-relaxed text-[var(--v-text-dim)]">
          Vifug is free, and it stays free because people who use it help keep it going. If it has saved your team
          time, any of these makes a difference:
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[
            ["Give once", "A gift of any size keeps development going and the app free for everyone who uses it."],
            ["Give monthly", "Regular support lets us plan ahead."],
            ["Sponsor as a church or business", "Put your name behind a feature, or fund one your church has asked for."],
            ["Give your time or skills", "Translate Vifug, test new builds, add songs or Bible versions in your language."],
            ["Spread the word", "A message from one media team to another carries further than any advert."],
            ["Something else", "Equipment to test on, a venue to try Vifug in, a partnership - tell us."],
          ].map(([title, body]) => (
            <div key={title} className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] p-3">
              <p className="text-[13px] font-semibold">{title}</p>
              <p className="mt-0.5 text-[12px] text-[var(--v-text-faint)]">{body}</p>
            </div>
          ))}
        </div>
        <SupportGive />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <a
            href="https://www.vifug.com/support"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-gradient-to-b from-[var(--v-accent)] to-[var(--v-accent-2)] px-3.5 text-sm font-semibold text-black"
          >
            <Heart className="h-4 w-4" /> Support Vifug
          </a>
          <a
            href="mailto:contact@vifug.com?subject=Supporting%20Vifug"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--v-border)] px-3.5 text-sm hover:bg-[var(--v-surface-3)]"
          >
            <Mail className="h-4 w-4" /> contact@vifug.com
          </a>
        </div>
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          The button opens the support form on vifug.com, where you choose how you would like to help and we get back
          to you. Nothing is charged from inside the app: gifts are paid on vifug.com, in your browser.
        </p>
      </Group>

      {/* Credits */}
      <Group title="Credits and licence" icon={Heart}>
        <p className="flex flex-wrap items-center gap-1.5 text-[14px] text-[var(--v-text-dim)]">
          <Heart className="h-3.5 w-3.5 shrink-0 text-[var(--v-live)]" /> Made by
          <span className="font-medium text-[var(--v-text)]">Victor Abah</span>
        </p>
        <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--v-text-dim)]">
          Vifug is free for your church, media house or event to download, install and use on as many machines as
          you need, with no licence fee and no per-seat cost. Anything you make with it - your songs,
          slides and recordings - is entirely yours.
        </p>
        <p className="mt-2 text-[12px] leading-relaxed text-[var(--v-text-dim)]">
          It is not open source. The software itself remains the property of its author, and
          copying, modifying or redistributing it needs written permission - which is often given
          freely, so just ask. Bug reports and feature requests are genuinely welcome.
        </p>
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          © {new Date().getFullYear()} Victor Abah. All rights reserved.
        </p>
        <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-2 text-[12px] text-[var(--v-text-faint)]">
          <a
            href="https://www.vifug.com/guide"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-[var(--v-text)]"
          >
            <BookOpen className="h-3.5 w-3.5" /> Read the guide
          </a>
          <a
            href="https://www.vifug.com/contact"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-[var(--v-text)]"
          >
            <Info className="h-3.5 w-3.5" /> Report a bug
          </a>
          <a
            href="mailto:contact@vifug.com?subject=Vifug"
            className="inline-flex items-center gap-1.5 hover:text-[var(--v-text)]"
          >
            <Mail className="h-3.5 w-3.5" /> contact@vifug.com
          </a>
        </div>
      </Group>
    </div>
  );
}

/* ---------------- AI auto-follow live status ---------------- */

function AutoFollowStatus({
  status,
  heard,
  error,
  enabled,
}: {
  status: string;
  heard: string;
  error?: string | null;
  enabled: boolean;
}) {
  const label =
    status === "listening"
      ? "Listening to the room…"
      : status === "connecting"
        // The one case where connecting waits on a person: auto-follow is
        // ready and is waiting for the phone to be opened.
        ? error
          ? "Waiting for the phone's microphone…"
          : "Connecting to speech service…"
        : status === "unavailable"
          ? "No Deepgram key set"
          : status === "error"
            // The detail line below says which; this must not insist it is
            // the microphone when the model was the thing that failed.
            ? error
              ? "Could not start"
              : "Microphone / connection error"
            : enabled
              ? "Ready - starts when a slide goes live"
              : "Off";

  const dot =
    status === "listening"
      ? "animate-pulse bg-[var(--v-ok)]"
      : status === "error" || status === "unavailable"
        ? "bg-[var(--v-live)]"
        : status === "connecting"
          ? "animate-pulse bg-amber-400"
          : "bg-[var(--v-text-faint)]";

  return (
    <div className="mt-3 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2">
      <p className="flex items-center gap-2 text-[12px] text-[var(--v-text-dim)]">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
        {label}
      </p>
      {(status === "error" || status === "connecting") && error && (
        <p className="mt-1.5 text-[12px] text-amber-500">{error}</p>
      )}
      {status === "listening" && heard && (
        <p className="mt-1.5 truncate rounded bg-[var(--v-surface-2)] px-2 py-1 text-[12px] italic text-[var(--v-text-dim)]">
          “…{heard}”
        </p>
      )}
    </div>
  );
}

/* ---------------- NDI output ---------------- */

type NdiRuntimeStatus = {
  available: boolean;   // native NDI addon + runtime present
  running: boolean;     // sender currently emitting
  sourceName?: string;
  reason?: string;      // why unavailable (e.g. "addon_missing")
  framesSent?: number;  // how many frames have actually gone out
  lastFrameAgoMs?: number | null;
  ownWindow?: boolean;  // picture comes from our own window, not a projector
};

function NdiPanel({
  settings,
  patchSettings,
  desktop,
  origin,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  desktop: ReturnType<typeof useDesktop>;
  origin: string;
}) {
  const ndi = settings?.ndi ?? { enabled: false, sourceName: "Vifug", frameRate: 30 };
  const setNdi = (patch: Partial<NonNullable<AppSettings["ndi"]>>) =>
    patchSettings({ ndi: { ...ndi, ...patch } });

  const [status, setStatus] = useState<NdiRuntimeStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    desktop?.ndiStatus?.().then(setStatus).catch(() => setStatus(null));
  };
  /*
   * Polled while the panel is open, not read once.
   *
   * The whole value of the frame count is watching whether it MOVES: a
   * receiver showing a blank picture is either being sent nothing or being
   * sent something it is not displaying, and a number ticking up in front of
   * the operator settles which, with no guessing and nothing to install.
   */
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop]);

  const toggleNative = async (on: boolean) => {
    setNdi({ enabled: on });
    if (!desktop?.ndiStart) return;
    setBusy(true);
    try {
      if (on) {
        const s = await desktop.ndiStart({ sourceName: ndi.sourceName, frameRate: ndi.frameRate });
        setStatus(s);
      } else {
        const s = await desktop.ndiStop?.();
        if (s) setStatus(s);
      }
    } catch {
      /* leave last status */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {desktop ? (
        <div className="space-y-4">
          <label className="flex items-center justify-between">
            <span className="min-w-0">
              <span className="block text-sm">Publish the projector as an NDI source</span>
              <span className="block text-[12px] text-[var(--v-text-faint)]">
                Sends live lyrics/scripture directly to the network - no OBS needed.
              </span>
            </span>
            <Toggle checked={ndi.enabled} onChange={toggleNative} />
          </label>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Source name</span>
              <input
                value={ndi.sourceName}
                onChange={(e) => setNdi({ sourceName: e.target.value })}
                placeholder="Vifug"
                className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Frame rate</span>
              <select
                value={ndi.frameRate}
                onChange={(e) => setNdi({ frameRate: Number(e.target.value) })}
                className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
              >
                {[24, 25, 30, 50, 60].map((f) => (
                  <option key={f} value={f}>{f} fps</option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-[12px]">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                status?.running ? "bg-[var(--v-ok)]" : status?.available ? "bg-amber-400" : "bg-[var(--v-text-faint)]"
              }`}
            />
            <span className="min-w-0 flex-1 text-[var(--v-text-dim)]">
              {busy
                ? "Working…"
                : status?.running
                  ? `On air as "${status.sourceName ?? ndi.sourceName}" - ${
                      status.framesSent
                        ? `${status.framesSent} frames sent${status.ownWindow ? ", from its own window" : ""}`
                        : "no frames sent yet"
                    }`
                  : status?.available
                    ? "NDI runtime ready - turn it on to start sending."
                    : "Native NDI runtime not found on this machine."}
            </span>
            <button onClick={refresh} className="shrink-0 text-xs font-medium text-[var(--v-accent)] hover:underline">
              Refresh
            </button>
          </div>

          {status && !status.available && (
            <p className="text-[12px] text-[var(--v-text-faint)]">
              To enable native NDI, install the <a href="https://ndi.video/tools/" target="_blank" rel="noreferrer" className="text-[var(--v-accent)] hover:underline">NDI Runtime</a> and rebuild
              the desktop app with the <code>grandiose</code> addon. Until then, use the OBS bridge below.
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-[var(--v-text-dim)]">
          Native NDI output runs in the desktop app. In the browser, use the OBS bridge below.
        </p>
      )}

      {/* OBS → NDI bridge (works everywhere, no native code) */}
      <details className="mt-4 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] p-3" open={!desktop}>
        <summary className="cursor-pointer text-sm font-medium text-[var(--v-text-dim)]">
          Alternative: OBS → NDI bridge
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[12px] text-[var(--v-text-dim)]">
          <li>In OBS, add a <b>Browser</b> source with the stream overlay URL below (1920×1080).</li>
          <li>Install the free <a href="https://github.com/DistroAV/DistroAV" target="_blank" rel="noreferrer" className="text-[var(--v-accent)] hover:underline">DistroAV</a> OBS plugin.</li>
          <li>OBS → Tools → <b>NDI Output Settings</b> → enable Main Output.</li>
          <li>vMix, TriCaster, Resolume or any NDI receiver on the network now sees the lyrics.</li>
        </ol>
        <div className="mt-3 flex items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 py-2">
          <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--v-text-faint)]" />
          <code className="min-w-0 flex-1 truncate text-xs text-[var(--v-text-dim)]">{origin}/#/stream</code>
          <button
            onClick={() => navigator.clipboard?.writeText(`${origin}/#/stream`)}
            className="shrink-0 text-xs font-medium text-[var(--v-accent)] hover:underline"
          >
            Copy
          </button>
        </div>
      </details>
    </div>
  );
}

/* ---------------- Teleport (OBS / vMix one-click) ---------------- */

type TeleportResult = { ok: boolean; message: string } | null;

/**
 * Rebindable live controls. Recording listens for one keypress rather than
 * offering a key dropdown: the operator presses the key they will actually
 * reach for, which also captures modifiers without extra checkboxes.
 */
function ShortcutsPanel({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const map = resolveShortcuts(settings?.shortcuts);
  /**
   * Which action is listening for a key, and what to do with it.
   *
   * "replace" swaps the action's whole binding list for the key pressed;
   * "add" appends to it. Only replace existed, which quietly made every
   * action single-key: "Next slide" ships bound to →, ↓ and PageDown for the
   * presenter clickers that send each of them, and rebinding it to anything
   * threw the other two away with no way to put them back short of resetting
   * every shortcut in the app.
   */
  const [recording, setRecording] = useState<{ action: ShortcutAction; mode: "replace" | "add" } | null>(null);
  const [clash, setClash] = useState<string | null>(null);

  // While recording, swallow the whole keyboard so the captured key can't also
  // fire the action it is being bound to.
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      // stopImmediatePropagation, not stopPropagation: the dialog's own
      // Escape-to-close listener sits on window too, and stopPropagation does
      // not stop other listeners already attached to the same node. Without
      // this, binding Escape saves the key and shuts Settings in one press.
      e.stopImmediatePropagation();
      /*
       * Escape is bindable like anything else - it is the default for "Clear
       * screen", so treating it as cancel-only meant that once you rebound
       * Clear you could never bind Escape back to it short of resetting every
       * shortcut. Cancelling is the chip's click handler instead.
       */
      const combo = comboFromEvent(e);
      if (!combo) return; // bare modifier - keep listening for the real key
      /*
       * A key already in use is reassigned, not refused.
       *
       * Refusing was the old behaviour, and it meant the operator could not
       * actually choose the key they wanted: the defaults already occupy the
       * arrows, Enter, Space, Escape, PageUp/PageDown, F9 and F10, so wanting
       * Enter for "Next slide" got you "Enter is already Go live - pick
       * another key" and nothing else, forever. A rebinding screen exists
       * precisely to override what is already there. The key is taken from
       * whatever held it and the operator is told which action lost it, so
       * nothing goes silently unbound.
       */
      const taken = conflictsFor(combo, map, recording.action);
      const existing = map[recording.action] ?? [];
      const bound =
        recording.mode === "add"
          ? existing.includes(combo)
            ? existing
            : [...existing, combo]
          : [combo];
      const next: Record<string, string[]> = { ...map, [recording.action]: bound };
      for (const id of taken) next[id] = map[id].filter((c) => c !== combo);
      if (taken.length) {
        const lost = taken
          .map((id) => SHORTCUT_ACTIONS.find((a) => a.id === id)?.label ?? id)
          .join(", ");
        setClash(`${formatCombo(combo)} taken from ${lost}`);
      } else {
        setClash(null);
      }
      patchSettings({ shortcuts: next });
      setRecording(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, map, patchSettings]);

  return (
    <div>
      <ul className="space-y-1.5">
        {SHORTCUT_ACTIONS.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="block truncate">{a.label}</span>
              <span className="block text-[12px] text-[var(--v-text-faint)]">{a.hint}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {recording?.action === a.id ? (
                <button
                  onClick={() => setRecording(null)}
                  title="Cancel"
                  className="rounded-md border border-[var(--v-accent)] px-2.5 py-1 text-[12px] text-[var(--v-accent)]"
                >
                  {recording.mode === "add" ? "Press a key to add…" : "Press any key…"} (click to cancel)
                </button>
              ) : (
                <>
                  {map[a.id].length ? (
                    map[a.id].map((c) => (
                      // The chip is the remove control. An action can hold any
                      // number of keys now, so taking one away has to be
                      // possible without wiping the rest.
                      <button
                        key={c}
                        onClick={() => {
                          setClash(null);
                          patchSettings({
                            shortcuts: { ...map, [a.id]: map[a.id].filter((x) => x !== c) },
                          });
                        }}
                        title={`Remove ${formatCombo(c)}`}
                        className="group flex items-center gap-1 rounded border border-[var(--v-border)] bg-[var(--v-surface-3)] px-1.5 py-0.5 text-[12px] hover:border-red-500/60 hover:text-red-400"
                      >
                        <kbd className="font-inherit">{formatCombo(c)}</kbd>
                        <X className="h-3 w-3 opacity-40 group-hover:opacity-100" />
                      </button>
                    ))
                  ) : (
                    <span className="text-[12px] text-[var(--v-text-faint)]">Not set</span>
                  )}
                  <button
                    onClick={() => {
                      setClash(null);
                      setRecording({ action: a.id, mode: "add" });
                    }}
                    title={`Add another key for ${a.label}`}
                    className="flex items-center gap-1 rounded-md border border-[var(--v-border)] px-2 py-1 text-[12px] hover:bg-[var(--v-surface)]"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                  <button
                    onClick={() => {
                      setClash(null);
                      setRecording({ action: a.id, mode: "replace" });
                    }}
                    title={`Replace every key for ${a.label}`}
                    className="rounded-md border border-[var(--v-border)] px-2 py-1 text-[12px] hover:bg-[var(--v-surface)]"
                  >
                    Change
                  </button>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>

      {clash && (
        <p className="mt-2 text-[12px] text-amber-500">
          {clash} - rebind that one too, or Reset to defaults.
        </p>
      )}

      <button
        onClick={() => {
          setClash(null);
          patchSettings({ shortcuts: {} });
        }}
        className="mt-3 rounded-md border border-[var(--v-border)] px-2.5 py-1.5 text-[12px] hover:bg-[var(--v-surface)]"
      >
        Reset to defaults
      </button>
      <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
        <b>Add</b> gives an action another key - useful when a presenter clicker sends something
        different from the keyboard. <b>Change</b> replaces every key it has. Click a key to remove
        it. Shortcuts are ignored while typing in a text box or when a dialog is open.
      </p>
    </div>
  );
}

/**
 * Phone-remote lock. The remote can blank the screen or jump slides mid-
 * service, and the server is reachable by every device on the Wi-Fi, so this
 * is on by default. The PIN is shown here because this panel is exactly where
 * the operator comes to fetch the Remote URL.
 */
function RemotePinPanel({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const remote = settings?.remote ?? { requirePin: true, pin: null };
  const [revealed, setRevealed] = useState(false);

  const randomPin = () => String(Math.floor(1000 + Math.random() * 9000));

  return (
    <div className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Lock className="h-3.5 w-3.5 text-[var(--v-accent)]" /> Remote PIN
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--v-text-faint)]">
            Anyone who can reach this app can open the Remote. The PIN stops them
            driving your service - and on a hosted deployment that is anyone with
            the link, not just the room.
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--v-text-dim)]">
          <input
            type="checkbox"
            checked={remote.requirePin !== false}
            onChange={(e) =>
              patchSettings({
                remote: {
                  requirePin: e.target.checked,
                  pin: e.target.checked ? (remote.pin ?? randomPin()) : remote.pin,
                },
              })
            }
          />
          Require
        </label>
      </div>

      {remote.requirePin !== false && (
        <div className="mt-2.5 flex items-center gap-2">
          <code className="rounded bg-[var(--v-surface)] px-3 py-1.5 text-lg font-semibold tracking-[0.3em] text-[var(--v-accent)]">
            {revealed ? (remote.pin ?? "….") : "••••"}
          </code>
          <button
            onClick={() => setRevealed((v) => !v)}
            className="rounded-md border border-[var(--v-border)] px-2 py-1.5 text-[12px] hover:bg-[var(--v-surface)]"
          >
            {revealed ? "Hide" : "Show"}
          </button>
          <button
            onClick={() => patchSettings({ remote: { requirePin: true, pin: randomPin() } })}
            className="rounded-md border border-[var(--v-border)] px-2 py-1.5 text-[12px] hover:bg-[var(--v-surface)]"
            title="Any phone already unlocked will have to enter the new PIN"
          >
            New PIN
          </button>
        </div>
      )}
      {remote.requirePin === false && (
        <p className="mt-2 text-[12px] text-amber-500">
          Unlocked - any device on this network can control the service.
        </p>
      )}
    </div>
  );
}

function TeleportPanel({
  settings,
  patchSettings,
  origin,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
  origin: string;
}) {
  const obs = settings?.obs ?? { host: "127.0.0.1", port: 4455, password: "" };
  const vmix = settings?.vmix ?? { host: "127.0.0.1", port: 8088 };
  const setObs = (patch: Partial<NonNullable<AppSettings["obs"]>>) => patchSettings({ obs: { ...obs, ...patch } });
  const setVmix = (patch: Partial<NonNullable<AppSettings["vmix"]>>) => patchSettings({ vmix: { ...vmix, ...patch } });

  const streamUrl = `${origin}/#/stream`;

  const [obsBusy, setObsBusy] = useState(false);
  const [obsResult, setObsResult] = useState<TeleportResult>(null);
  const [vmixBusy, setVmixBusy] = useState(false);
  const [vmixResult, setVmixResult] = useState<TeleportResult>(null);

  const doTeleportObs = async () => {
    setObsBusy(true);
    setObsResult(null);
    try {
      const { sceneName, created } = await teleportToObs({
        host: obs.host,
        port: obs.port,
        password: obs.password || null,
        url: streamUrl,
        inputName: "Vifug",
      });
      setObsResult({ ok: true, message: `${created ? "Added to" : "Updated in"} scene "${sceneName}".` });
    } catch (e) {
      setObsResult({ ok: false, message: (e as Error).message });
    } finally {
      setObsBusy(false);
    }
  };

  const doTeleportVmix = async () => {
    setVmixBusy(true);
    setVmixResult(null);
    try {
      await sendToVmix({ host: vmix.host, port: vmix.port, url: streamUrl });
      setVmixResult({ ok: true, message: "Sent - check vMix's input list to see it land." });
    } catch (e) {
      setVmixResult({ ok: false, message: (e as Error).message });
    } finally {
      setVmixBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-[12px] text-[var(--v-text-faint)]">
        One click drops the live overlay straight into OBS or vMix as a source - no copy-pasting a
        URL into a dialog. Once it's in, it stays live-synced automatically, same as the manual
        bridge in the NDI panel above.
      </p>

      <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] p-3.5">
        <p className="mb-3 text-sm font-medium">OBS Studio</p>
        <div className="grid grid-cols-[1fr_92px] gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Host</span>
            <input
              value={obs.host}
              onChange={(e) => setObs({ host: e.target.value })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Port</span>
            <input
              type="number"
              value={obs.port}
              onChange={(e) => setObs({ port: Number(e.target.value) || 4455 })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
            />
          </label>
        </div>
        <label className="mt-3 block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">
            WebSocket password (Tools → WebSocket Server Settings in OBS)
          </span>
          <input
            type="password"
            value={obs.password ?? ""}
            onChange={(e) => setObs({ password: e.target.value })}
            placeholder="leave blank if auth is disabled"
            className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
          />
        </label>
        <button
          onClick={doTeleportObs}
          disabled={obsBusy}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--v-accent)] py-2 text-sm font-semibold text-black transition-colors hover:bg-[var(--v-accent-2)] disabled:opacity-50"
        >
          {obsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
          {obsBusy ? "Teleporting…" : "Teleport to OBS"}
        </button>
        {obsResult && (
          <p className={`mt-2 text-[12px] ${obsResult.ok ? "text-[var(--v-ok)]" : "text-[var(--v-live)]"}`}>
            {obsResult.message}
          </p>
        )}
        <p className="mt-2 text-[11px] text-[var(--v-text-faint)]">
          Requires OBS 28+. Enable it once: Tools → WebSocket Server Settings → Enable WebSocket server.
        </p>
      </div>

      <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] p-3.5">
        <p className="mb-3 text-sm font-medium">vMix</p>
        <div className="grid grid-cols-[1fr_92px] gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Host</span>
            <input
              value={vmix.host}
              onChange={(e) => setVmix({ host: e.target.value })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Port</span>
            <input
              type="number"
              value={vmix.port}
              onChange={(e) => setVmix({ port: Number(e.target.value) || 8088 })}
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
            />
          </label>
        </div>
        <button
          onClick={doTeleportVmix}
          disabled={vmixBusy}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--v-accent)] py-2 text-sm font-semibold text-black transition-colors hover:bg-[var(--v-accent-2)] disabled:opacity-50"
        >
          {vmixBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
          {vmixBusy ? "Teleporting…" : "Teleport to vMix"}
        </button>
        {vmixResult && (
          <p className={`mt-2 text-[12px] ${vmixResult.ok ? "text-[var(--v-ok)]" : "text-[var(--v-live)]"}`}>
            {vmixResult.message}
          </p>
        )}
        <p className="mt-2 text-[11px] text-[var(--v-text-faint)]">
          vMix's API can't confirm success back to a browser - a message here just means it was
          sent. Check vMix's input list. Uses vMix's Web Controller (on by default, port 8088).
        </p>
      </div>
    </div>
  );
}

/* ---------------- tiny toggle ---------------- */

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  /** Accessible name. The switch has no text of its own, so without this a
      screen reader announces it as an unnamed switch. */
  label?: string;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      aria-label={label}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--v-surface)] ${checked ? "bg-[var(--v-accent)]" : "bg-[var(--v-surface-3)]"}`}
      role="switch"
      aria-checked={checked}
    >
      <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-out ${checked ? "translate-x-4" : "translate-x-0"}`} />
    </button>
  );
}
