import type { LogoSettings } from "../components/logo-overlay";
import type { AppMode } from "../lib/app-mode";
import type { ServiceTimer } from "../lib/timer";
import type { Screen } from "../lib/screens";
import type { StagePart } from "../lib/stage-display";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";

export type ThemeOverride = {
  bgColor?: string | null;
  textColor?: string | null;
  textAlign?: "left" | "center" | "right" | "justify" | null;
  fontWeight?: number | null;
  fontSize?: number | null;
  fontFamily?: string | null;
  /** fullscreen | lower_third | lower_third_bg (lower third with a backdrop bar) */
  displayMode?: "fullscreen" | "lower_third" | "lower_third_bg" | null;
  /** Where the lower third sits on screen. */
  verticalPos?: "top" | "center" | "bottom" | null;
  /** Bible only: color of the scripture reference caption (e.g. "John 3:16"). */
  referenceColor?: string | null;
  /** Bible only: the reference's size as a percentage of the verse text (55 = the usual). */
  referenceSize?: number | null;
  /** Bible only: space between the reference and the verse, as a percentage of the verse text (null = the usual). */
  referenceGap?: number | null;
  /**
   * A bar behind the words, in any display mode: colour, transparency
   * (opacity 0-100) and rounded corners (0-100). null = none, undefined =
   * inherit the theme's own bar.
   */
  textBar?: { color: string; opacity: number; radius: number } | null;
  /** Color of the secondary/translation line; null = textColor at reduced opacity. */
  translationColor?: string | null;
  /** Drop shadow behind the text; null = none, undefined = inherit. */
  textShadow?: { color: string; blur: number; x: number; y: number } | null;
  /**
   * How much of the screen edge the text keeps clear, as a percentage.
   * null/undefined = inherit the theme's own margin (and, for Bible and
   * presentations, the tighter default they start from). Setting it here is
   * what an operator reaches for when the projector crops the picture or the
   * words sit too close to the bottom of the wall.
   */
  safeMargin?: number | null;
  /**
   * The same, per edge, for a screen that is only cropped on one side - a
   * projector overshooting the top of a wall, a TV with overscan down one
   * edge. null/undefined = all four edges use safeMargin.
   */
  safeMarginEdges?: { top: number; right: number; bottom: number; left: number } | null;
};

export type AppSettings = {
  activeThemeId: string | null;
  linesPerSlide: number;
  paginatorMode: "fixed" | "manual" | "autofit";
  songDisplayLang: string | null;
  dualLanguage: boolean;
  secondaryLang: string | null;
  autoFollow: boolean;
  /** Deepgram API key for AI auto-follow (falls back to server env). */
  deepgramApiKey?: string | null;
  /** Optional: lets the song finder name songs by their words through Genius (names only, never lyrics). */
  geniusToken?: string | null;
  /** Optional: Musixmatch searches by the sung words; full lyrics only with a licensed key. */
  musixmatchKey?: string | null;
  /**
   * Language the room is sung/spoken in, for AI auto-follow transcription.
   * A Deepgram language code (e.g. "en", "es", "fr") or "multi" to
   * auto-detect. Defaults to "en".
   */
  autoFollowLang?: string | null;
  /**
   * How eagerly auto-follow advances (0.15–0.6). Fraction of a slide's words
   * that must be heard before it jumps. Lower = more eager. Default 0.34.
   */
  autoFollowThreshold?: number;
  /** VLyrics: on/off and how its pieces move on. See lib/vlyrics.ts. */
  vlyrics?: Partial<import("../lib/vlyrics").VSettings> | null;
  /** Visuals: the clip grid, layers, effects, tempo and what each screen shows. See lib/visuals.ts. */
  visuals?: import("../lib/visuals").VisualDeck | null;
  /**
   * How readily Auto-Follow leaves the chapter on screen for another passage.
   * "careful" (default) waits for real evidence; "quick" jumps on the first sign.
   */
  autoFollowSwitchCare?: "quick" | "careful";
  /**
   * With a presentation up, Auto-Follow obeys "next slide", "go back", "slide
   * five" and jumps to a slide whose words are said. Default on.
   */
  autoFollowSlides?: boolean;
  /** Obey spoken commands for the app ("go to the Bible tab", "look for Amazing Grace"). Default on. */
  autoFollowAppCommands?: boolean;
  /** Find the song being sung and put it on the screen (hooks/use-song-finder). Default on. */
  autoFollowFindSongs?: boolean;
  /** Not in the library: look it up online and ask before importing. Default on. */
  autoFollowFindOnline?: boolean;
  /**
   * Media categories the operator made, beside Flyers and Backgrounds
   * ("Announcements", "Sermon series"). A picture is kept in one category:
   * its media row's role is "c:" + the id.
   */
  mediaCategories?: { id: string; name: string }[];
  /** Put a flyer on the screen when it is mentioned, and take it off when the talk moves on. */
  autoFollowFlyers?: boolean;
  /** Opt in: describe pictures with a vision AI so they can be found by what they show. Default off. */
  visionSearch?: boolean;
  anthropicApiKey?: string | null;
  /**
   * Cue a scripture reference the preacher reads out loud. Separate from
   * autoFollow because it changes WHAT is on screen rather than which slide
   * of it, so it is a bigger thing to hand over and is off until asked for.
   */
  autoFollowScripture?: boolean;
  /**
   * Which recogniser listens. "deepgram" (default) is more accurate and needs
   * a key and a working uplink; "local" downloads a Whisper model once and
   * then runs on this machine with neither.
   */
  autoFollowEngine?: "deepgram" | "local";
  /**
   * Put a heard reference straight on the screen instead of into Preview.
   * Off by default: a mis-heard reference then costs a glance rather than
   * the congregation's attention. On is for a service that would rather the
   * screen kept up with the preacher unattended.
   */
  autoFollowScriptureLive?: boolean;
  /**
   * The same choice for a verse the preacher only QUOTES. Separate from
   * autoFollowScriptureLive because the two are not equally trustworthy: a
   * reference read out is unmistakable, a quotation is a judgement. Off by
   * default, so a guess waits in Preview with its confidence shown.
   */
  autoFollowQuoteLive?: boolean;
  /**
   * And for a verse the preacher PARAPHRASES (not cited, not read out). The
   * least certain of the three - it is a ranked guess from the words heard - so
   * it waits in Preview unless this is switched on.
   */
  autoFollowParaphraseLive?: boolean;
  /**
   * Also match a paraphrase by MEANING with a small on-device language model
   * (downloaded once, ~23 MB), on top of matching by words. Off by default.
   */
  autoFollowSemantic?: boolean;
  /**
   * Which Whisper to run locally. The heavy ones are deliberately offered:
   * a laptop driving a projector has nothing else to do, and a church that
   * wants the accuracy should be allowed to wait for the download.
   */
  autoFollowLocalModel?: string | null;
  /**
   * Where the local models are fetched from. Empty = Hugging Face's own CDN.
   * Set it to a host you control when huggingface.co is blocked on the
   * church network, or to keep the download inside the building.
   */
  autoFollowModelHost?: string | null;
  /**
   * The English spoken here is accented - Nigerian, Ghanaian, Kenyan,
   * Caribbean, Indian. Switches the local engine to the all-languages model
   * of the same size, which heard far more of the world in training than
   * the English-only one and handles those accents noticeably better.
   */
  autoFollowAccentedEnglish?: boolean;
  /**
   * Put a verse on screen when the preacher QUOTES it without citing a
   * reference. Off by default: it holds a whole Bible version indexed in
   * memory, and it is the one part of auto-follow that acts on ordinary
   * speech rather than on a form of words.
   */
  autoFollowQuotes?: boolean;
  /** Listen to a phone's microphone (paired from the phone) instead of one on this computer. */
  autoFollowPhoneMic?: boolean;
  /** The private room code that phone pairs with. Kept so the phone remote can offer the link too. */
  autoFollowPhoneMicRoom?: string | null;
  /**
   * Switch translation when the preacher names one out loud - "John three
   * sixteen in the Message".
   */
  autoFollowVersionByVoice?: boolean;
  /** How many upcoming slides auto-follow scans for a match. Default 3. */
  autoFollowLookahead?: number;
  /**
   * NDI output (desktop only). When enabled, the Electron app publishes the
   * projector window as an NDI source on the local network (requires the
   * native NDI runtime + grandiose addon; falls back gracefully if absent).
   */
  ndi?: { enabled: boolean; sourceName: string; frameRate: number } | null;
  /** Next/Prev (arrows, buttons, remote) sends the slide live immediately. */
  advanceGoesLive?: boolean;
  activeBackgroundId?: string | null;
  /**
   * Which non-English Bible language packs are enabled. English core
   * (kjv/web/asv/bbe) is always available. Missing = default (all on).
   */
  bibleLangs?: Record<string, boolean>;
  /**
   * The Bible version last chosen in the Bible tab. It stays until it is
   * changed again: leaving the tab or restarting the app no longer puts the
   * first version in the list back. Missing, or a version since turned off:
   * the first enabled version.
   */
  bibleVersionId?: string | null;
  /**
   * The app's language ("fr", "es"...). Missing or null: worked out from this
   * device's languages and location. See lib/i18n.ts.
   */
  uiLanguage?: string | null;
  /** The country the app is used in ("NG"). Missing or null: worked out from the time zone. */
  country?: string | null;
  /**
   * Which add-ons this Vifug has: VLyrics, VTheme (Vifug Studio) and Vlume.
   * Chosen in the Windows installer or the welcome dialog, and in Settings →
   * Add-ons. One left out is gone from the menus; a missing entry is on.
   */
  addons?: Partial<Record<"vlyrics" | "vtheme" | "vlume", boolean>> | null;
  /**
   * Operator-set lyric display overrides layered over the active theme
   * (background/text color, font family/size/weight, alignment).
   * Any field left null/undefined inherits the theme.
   */
  lyricTheme?: ThemeOverride | null;
  /**
   * Per-display Bible overrides layered over the (already overridden) lyric
   * theme. Any field left null/undefined inherits the lyric look.
   */
  bibleTheme?: ThemeOverride | null;
  /**
   * Which saved theme Scripture uses. undefined/null = the same theme as
   * lyrics (activeThemeId); an id gives the Bible a theme of its own.
   */
  bibleThemeId?: string | null;
  /** Same for presentations and media slides. */
  presentationThemeId?: string | null;
  /** The stream overlay (OBS / vMix browser source) can wear a theme of its own. */
  streamThemeId?: string | null;
  /**
   * What the online audience sees. "same" (or absent) = the room's picture.
   * "lower_third" = the words as a lower third over a camera, while the room
   * keeps its full-screen display.
   */
  online?: {
    mode: "same" | "lower_third";
    /** Capture source id of the camera behind the lower third (built-in stream). */
    cameraId?: string | null;
    cameraName?: string | null;
    /** A theme for the lower third; null = an automatic one made from the room's look. */
    themeId?: string | null;
    /**
     * The automatic lower third only: what keeps the words readable over the
     * camera. "outline" (or absent) = no bar, white words with a black
     * outline, so the whole picture shows; "bar" = a dark bar behind them.
     */
    words?: "outline" | "bar";
  } | null;
  /**
   * The upright 9:16 picture streamed to Instagram and TikTok (/portrait).
   * cameraBox: where the camera sits, in percent of the frame; absent = the
   * whole frame (or the top part when the room shows Side by side).
   * follow: the camera keeps the person in the middle (absent = on).
   * width: the canvas width in pixels (720 = 720x1280, 1080 = 1080x1920,
   * 1440 = 1440x2560); absent = worked out from the stream quality.
   * wordsAt: where the words go; absent/"auto" = wherever the camera leaves room.
   * words: over the camera, an outline or a dark bar; absent = as the online lower third.
   */
  portrait?: {
    cameraBox?: { x: number; y: number; w: number; h: number } | null;
    follow?: boolean;
    width?: 720 | 1080 | 1440 | null;
    wordsAt?: "auto" | "top" | "bottom";
    words?: "outline" | "bar";
  } | null;
  /**
   * Scripture-only background. undefined = same background as lyrics,
   * null = explicitly plain (theme color only), string = a media id.
   */
  bibleBackgroundId?: string | null;
  /**
   * Presentation background, same three states as bibleBackgroundId. A deck
   * slide with a background of its own still wins - this is what shows behind
   * the ones that have none, which used to be the lyric background whether
   * that suited the deck or not.
   */
  presentationBackgroundId?: string | null;
  /**
   * autoProjector: put the output on a second screen as soon as one is there,
   * without waiting to be asked. Defaults on - a plugged-in projector is
   * always meant for projecting.
   */
  /** Setup aid: draw the margin lines on the real projector. Off by default. */
  marginGuideOnProjector?: boolean;
  output: { displayId: number | null; resolution: string; autoProjector?: boolean };
  ui: { language: string };
  /**
   * Scrolling announcement bar pinned to the bottom of the projector and
   * stream outputs (not the operator's own preview thumbnails). Independent
   * of the live slide - shows even when nothing is live. bgColor/textColor
   * null = built-in defaults (near-black bar, white text).
   */
  announcement?: {
    enabled: boolean;
    text: string;
    speed: number;
    bgColor?: string | null;
    textColor?: string | null;
    /** Which edge the bar sits on. Absent on older installs = bottom. */
    position?: "bottom" | "top";
  } | null;
  /**
   * What this Vifug is for: church (the default, and what every existing
   * install is), media & entertainment, or presentations only. It decides what
   * is offered - the Bible, the hymn library, the run-of-service tab - and
   * deletes nothing, so switching back restores everything. See lib/app-mode.ts.
   */
  appMode?: AppMode;
  /**
   * A logo pinned to the top-left or top-right of the live output (projector
   * and stream), typically over a camera or capture-card feed. See
   * components/logo-overlay.tsx.
   */
  logo?: LogoSettings | null;
  /**
   * Service timer - a countdown or count-up drawn over whichever screens are
   * ticked. Stored here rather than pushed live because it is an anchor, not a
   * ticking value: see lib/timer.ts.
   */
  timer?: ServiceTimer | null;
  /** Autopilot: rules and a schedule that run the service by themselves (lib/autopilot.ts). */
  autopilot?: import("../lib/autopilot").AutopilotConfig;
  /**
   * Output screens beyond the built-in main one. The main screen is implicit
   * and always exists; only the extras are stored.
   */
  screens?: Screen[] | null;
  /**
   * Which parts of the stage display are drawn - clock, next slide, notes and
   * so on. A part set to false is left off; absent = shown, so an install
   * that never touches this keeps the display it always had.
   */
  stageParts?: Partial<Record<StagePart, boolean>> | null;
  /** A theme designed for the stage display: its font and colours dress the words there. null = the standard look. */
  stageThemeId?: string | null;
  /**
   * Presentation display overrides (theme look) - same shape as lyricTheme/
   * bibleTheme, layered over the active theme when a presentation is live.
   */
  presentationTheme?: ThemeOverride | null;
  /** Defaults applied to newly added background media (not retroactive). */
  mediaDefaults?: { fit: "cover" | "contain" | "fill"; videoSound: boolean };
  /** OBS WebSocket connection used by "Teleport to OBS" (Settings → Streaming & output). */
  obs?: { host: string; port: number; password: string } | null;
  /** vMix Web Controller connection used by "Teleport to vMix". */
  vmix?: { host: string; port: number } | null;
  /**
   * Phone-remote lock. The embedded server listens on 0.0.0.0 so any device on
   * the Wi-Fi can reach it - without a PIN, anyone on the network could drive
   * the service. On by default; the PIN is generated server-side on first use.
   */
  remote?: { requirePin: boolean; pin: string | null } | null;
  /**
   * Sound devices. The microphone is Auto-Follow's; the output is where every
   * sound the app makes (video and capture audio) is played. null on either =
   * the system default device.
   */
  audio?: {
    inputDeviceId: string | null;
    inputLabel: string | null;
    /** Speakers/interface video sound plays out of. null = system default. */
    outputDeviceId?: string | null;
    /** Remembered name of that device, for showing it when it is unplugged. */
    outputLabel?: string | null;
    /**
     * Master mute for everything the app plays out loud - video sound and
     * capture audio, on every output at once. Separate from a single clip's
     * own mute: this is the "kill the sound now" the desk reaches for.
     */
    outputMuted?: boolean;
    /** Mixer mute - also pauses AI auto-follow listening while set. */
    muted?: boolean;
    /**
     * RNNoise noise reduction on the mic (lib/mic-input.ts). undefined = off:
     * nothing touches the mic's sound until the operator turns it on.
     */
    noiseSuppression?: boolean;
    /** The browser's echo canceller on the mic. undefined = off. */
    echoCancellation?: boolean;
    /**
     * Is the input a mixer or audio interface? A mixer is opened as it comes
     * (stereo, no automatic gain); a mic keeps the gain. "auto" or undefined
     * decides from the device's name.
     */
    mixerFeed?: "auto" | "on" | "off" | null;
    /** Where the mic's Listen button plays (a headset). null = system default. */
    listenDeviceId?: string | null;
  } | null;
  /** Stream/browser-source geometry + encoding hints (see Settings → Stream). */
  stream?: {
    canvas: string;
    fps: number;
    bitrateKbps: number;
    encoder: "x264" | "nvenc" | "qsv" | "amf" | "videotoolbox";
    /**
     * Playback volume (0-100) for an unmuted background video, adjustable live
     * from the Stream / OBS panel. undefined = 100 (full volume).
     */
    mediaVolume?: number;
    /** Mixer mute for the media channel - mediaVolume is kept as the level to restore. */
    mediaMuted?: boolean;
    /**
     * How the /stream overlay sits inside an OBS browser source.
     *  - "fill"   (default) use the source's own size as the canvas, so the
     *             overlay always fills exactly the source OBS created
     *  - "canvas" lay out at `canvas` and letterboxes to fit - px-perfect
     *             across differently-sized sources, at the cost of
     *             transparent bars when the aspect ratios differ
     */
    fitMode?: "fill" | "canvas";
  } | null;
  /** Operator shortcuts: action -> accepted KeyboardEvent.key values. */
  shortcuts?: Record<string, string[]> | null;
  /** True until the welcome dialog has been answered on this install. */
  firstRun?: boolean;
};

export function useSettings(opts?: { refetchInterval?: number }) {
  return useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const res = await api.settings.$get();
      const data = await res.json();
      return data.config as AppSettings;
    },
    ...(opts?.refetchInterval ? { refetchInterval: opts.refetchInterval } : {}),
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (config: AppSettings) => {
      const res = await api.settings.$put({ json: { config } });
      return res.json();
    },
    onMutate: async (config) => {
      await qc.cancelQueries({ queryKey: ["settings"] });
      const prev = qc.getQueryData<AppSettings>(["settings"]);
      qc.setQueryData(["settings"], config);
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["settings"], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
}
