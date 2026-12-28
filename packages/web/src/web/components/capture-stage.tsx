import { useId } from "react";
import { t } from "../lib/i18n";
import { bandTagText, bandTemplateOf, frameBoxes, frameTemplateOf, type BandTemplate } from "../lib/capture-templates";
import { cardBoxes, cornerLayout, cornerVideoShape, isLight, logo2BoxOf, logoBoxOf, pipBoxesOf, pipIsFree, tagBoxOf } from "./side-by-side-style";
import { SlideRender } from "./slide-render";
import { CaptureView } from "./capture";
import { withThemeLook, captionRatio, type LiveState, type LiveCapture } from "../lib/live-bus";
import { shapeRatio } from "../lib/capture-shape";
import { useMediaUrl } from "../hooks/use-media-url";
import { bookName, useBibleManifest, useChapter, versionAbbr, type BibleManifest } from "../hooks/use-bible";
import { passageLines } from "../lib/bible-passage";
import { useAudioOutputMuted } from "../hooks/use-audio-output";

/** Preacher/speaker nameplate (lower third), composited over any capture layout. */
function Nameplate({ nameplate, scale }: { nameplate: NonNullable<LiveCapture>["nameplate"]; scale?: boolean }) {
  const logo = useMediaUrl(nameplate?.logo);
  const uid = useId().replace(/:/g, "");
  if (!nameplate?.name) return null;
  // A lower third designed in the theme designer: the name is the slide's
  // text and the title its smaller second line, drawn by the same renderer
  // as every other slide, so the bar, font, position and motion are the
  // theme's own.
  if (nameplate.theme) {
    return (
      <div style={{ position: "absolute", inset: 0, containerType: "size", pointerEvents: "none" }}>
        <SlideRender
          state={{
            status: "live",
            sourceLines: [nameplate.name],
            translationLines: nameplate.title ? [nameplate.title] : [],
            sectionLabel: "",
            songTitle: "",
            slideId: `nameplate-${nameplate.name}`,
            slideIndex: 0,
            slideCount: 1,
            theme: { ...nameplate.theme, background: null, showCaption: false },
            rev: 0,
          }}
          transparent
          scale
        />
      </div>
    );
  }
  const unit = scale ? "cqw" : "vw";
  const minBig = "0.75rem";
  const minSmall = "0.6rem";
  const style = nameplate.style ?? "classic";
  const accent = nameplate.accent || (style === "pill" ? "#22c55e" : style === "social" ? "#e11d48" : style === "brush" ? "#b82a66" : "#1d4ed8");
  const font = 'var(--font-lyric), "Archivo", system-ui, sans-serif';
  const nameSize = `clamp(0.75rem, 1.7${unit}, 2.2rem)`;
  const subSize = `clamp(0.6rem, 1.05${unit}, 1.4rem)`;
  const sub = nameplate.title;

  if (style === "broadcast") {
    // Two slanted bars: accent name bar over a white title bar.
    return (
      <div style={{ position: "absolute", left: "4%", bottom: "7%", maxWidth: "70%", fontFamily: font, filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.4))" }}>
        <div style={{ background: accent, color: "#fff", padding: "0.4em 1.6em 0.4em 1em", fontSize: nameSize, fontWeight: 800, lineHeight: 1.1, clipPath: "polygon(0 0, 100% 0, calc(100% - 0.8em) 100%, 0 100%)", textTransform: "uppercase", letterSpacing: "0.02em" }}>
          {nameplate.name}
        </div>
        {sub && (
          <div style={{ background: "#fff", color: "#111", padding: "0.3em 1.6em 0.3em 1em", fontSize: subSize, fontWeight: 600, marginTop: "0.12em", width: "fit-content", clipPath: "polygon(0 0, 100% 0, calc(100% - 0.7em) 100%, 0 100%)" }}>
            {sub}
          </div>
        )}
      </div>
    );
  }

  if (style === "social") {
    // Name bar with a handle bar tucked underneath, offset like a sticker.
    return (
      <div style={{ position: "absolute", left: "4%", bottom: "7%", maxWidth: "70%", fontFamily: font, filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.4))" }}>
        <div style={{ background: "#fff", color: "#111", padding: "0.4em 1em", fontSize: nameSize, fontWeight: 800, lineHeight: 1.1, borderLeft: `0.4em solid ${accent}`, width: "fit-content" }}>
          {nameplate.name}
        </div>
        {(nameplate.handle || sub) && (
          <div style={{ background: accent, color: "#fff", padding: "0.3em 1em", marginLeft: "1.2em", fontSize: subSize, fontWeight: 600, width: "fit-content" }}>
            {nameplate.handle || sub}
          </div>
        )}
      </div>
    );
  }

  if (style === "pill") {
    // Rounded pill with a logo / avatar badge at the left.
    const initial = nameplate.name.trim().charAt(0).toUpperCase();
    return (
      <div style={{ position: "absolute", left: "4%", bottom: "7%", maxWidth: "70%", fontFamily: font, display: "flex", alignItems: "center", filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.4))" }}>
        <div style={{ width: "3.4em", height: "3.4em", borderRadius: "50%", background: logo ? `center / cover no-repeat url(${logo})` : "#0a0a0c", color: accent, border: `0.18em solid ${accent}`, display: "grid", placeItems: "center", fontWeight: 800, fontSize: `clamp(0.7rem, 1.2${unit}, 1.6rem)`, zIndex: 1, flex: "none" }}>
          {!logo && initial}
        </div>
        <div style={{ background: accent, color: "#fff", padding: "0.35em 1.4em 0.35em 1.6em", marginLeft: "-1.1em", borderRadius: "0 999px 999px 0", lineHeight: 1.15 }}>
          <div style={{ fontSize: nameSize, fontWeight: 800 }}>{nameplate.name}</div>
          {sub && <div style={{ fontSize: subSize, opacity: 0.9 }}>{sub}</div>}
        </div>
      </div>
    );
  }

  if (style === "brush") {
    // A painted brush-stroke bar (accent fading to orange) with the name in
    // tall condensed capitals - the last word in a paler tint - and a yellow
    // scribbled stripe carrying the church / brand tag, repeated.
    const words = nameplate.name.trim().split(/\s+/);
    const last = words.length > 1 ? words.pop() : null;
    const first = words.join(" ");
    const end = "#f97b2d";
    const tag = nameplate.handle?.trim();
    const condensed = '"Bebas Neue", "Oswald", "Archivo Narrow", "Arial Narrow", Impact, sans-serif';
    const gid = `brush-g-${uid}`;
    const fid = `brush-f-${uid}`;
    return (
      <div style={{ position: "absolute", left: "3%", bottom: "6%", maxWidth: "86%", fontFamily: condensed, filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.35))" }}>
        <div style={{ position: "relative", display: "flex", alignItems: "center", padding: `1.1${unit} 3.5${unit} 1.1${unit} 3${unit}`, minWidth: "30%" }}>
          <svg aria-hidden width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor={accent} />
                <stop offset="1" stopColor={end} />
              </linearGradient>
              {/* Roughens the straight edges into dry-brush bristle marks. */}
              <filter id={fid} x="-5%" y="-25%" width="110%" height="150%">
                <feTurbulence type="fractalNoise" baseFrequency="0.035 0.6" numOctaves="2" seed="7" result="n" />
                <feDisplacementMap in="SourceGraphic" in2="n" scale="9" />
              </filter>
            </defs>
            <rect x="2" y="12" width="96" height="76" fill={`url(#${gid})`} filter={`url(#${fid})`} />
          </svg>
          <div style={{ position: "relative", lineHeight: 1, whiteSpace: "nowrap", fontSize: `clamp(${minBig}, 3.4${unit}, 4.2rem)`, color: "#fff", letterSpacing: "0.01em", textTransform: "uppercase" }}>
            {first}
            {last && <span style={{ color: "rgba(255,255,255,0.78)", marginLeft: "0.25em" }}>{last}</span>}
          </div>
          {/* The yellow stripe sits in the flow, between the name and what
              the bar says after it, and runs a little past the bar. */}
          <div style={{ position: "relative", flex: "none", alignSelf: "stretch", margin: `-0.5${unit} 2${unit}`, width: `3.6${unit}`, background: "#f7d046", transform: "skewX(-6deg)", clipPath: "polygon(8% 0, 100% 4%, 92% 100%, 0 96%)", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", overflow: "hidden", color: "#1a1408", fontSize: `clamp(0.3rem, 0.7${unit}, 0.9rem)`, fontWeight: 700, lineHeight: 1.1, textAlign: "center", textTransform: "uppercase", letterSpacing: "0.02em" }}>
            {tag && [0, 1, 2, 3].map((i) => <span key={i} style={{ whiteSpace: "nowrap" }}>{tag}</span>)}
          </div>
          {/* The space after the stripe carries the role - the title if one
              was given, otherwise "Speaker" - instead of leaving bare bar. */}
          <div style={{ position: "relative", whiteSpace: "nowrap", lineHeight: 1, fontSize: `clamp(${minSmall}, 2.4${unit}, 3rem)`, color: "rgba(255,255,255,0.95)", letterSpacing: "0.04em", textTransform: "uppercase" }}>
            {sub || "Speaker"}
          </div>
        </div>
      </div>
    );
  }

  if (style === "minimal") {
    return (
      <div style={{ position: "absolute", left: "4%", bottom: "7%", maxWidth: "70%", fontFamily: font, color: "#fff", textShadow: "0 2px 10px rgba(0,0,0,0.9), 0 0 3px rgba(0,0,0,0.9)" }}>
        <div style={{ fontSize: nameSize, fontWeight: 800, lineHeight: 1.1 }}>{nameplate.name}</div>
        {sub && <div style={{ fontSize: subSize, opacity: 0.9, marginTop: "0.15em" }}>{sub}</div>}
      </div>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        left: "4%",
        bottom: "6%",
        maxWidth: "60%",
        background: "rgba(10,10,14,0.82)",
        borderLeft: "0.3em solid var(--v-accent, #f4c025)",
        padding: "0.55em 1em",
        borderRadius: "0.15em",
        color: "#ffffff",
        fontFamily: font,
        boxShadow: "0 4px 20px rgba(0,0,0,0.35)",
      }}
    >
      <div style={{ fontSize: `clamp(0.75rem, 1.6${unit}, 2rem)`, fontWeight: 700, lineHeight: 1.15 }}>
        {nameplate.name}
      </div>
      {sub && (
        <div style={{ fontSize: `clamp(0.6rem, 1.05${unit}, 1.3rem)`, opacity: 0.8, marginTop: "0.2em" }}>
          {sub}
        </div>
      )}
    </div>
  );
}

/**
 * Composites live video and the current slide onto one output.
 *
 * The three layouts answer different room setups:
 *  - "full"    video takes the screen (a playback PC, a camera feed on its own)
 *  - "overlay" lyrics or scripture sit over the video. Either fills the whole
 *              frame ("fullscreen") or sits in a sized band at the bottom -
 *              the classic broadcast lower third, whose width/height and
 *              backdrop (color or image) the operator controls.
 *  - "pip"     video and text side by side so neither covers the other, for a
 *              portrait camera feed beside landscape scripture
 *
 * A preacher/speaker nameplate can be composited on top regardless of layout.
 */
/**
 * The output for a capture. Side by side adds the theme's (or the capture's)
 * logo and tag on top of whichever style draws the rest.
 */
export function CaptureStage(props: React.ComponentProps<typeof CaptureStageBody>) {
  const capture = withThemeLook(props.state.capture, props.state.theme);
  if ((capture?.layout !== "pip" && capture?.layout !== "overlay") || (!capture.brandLogo && !capture.brandLogo2 && !capture.brandTag)) return <CaptureStageBody {...props} />;
  return (
    <>
      <CaptureStageBody {...props} />
      <PipExtras capture={capture} />
    </>
  );
}

/** A logo and a tag over a side-by-side or lower-third picture. */
function PipExtras({ capture }: { capture: NonNullable<LiveCapture> }) {
  const logo = useMediaUrl(capture.brandLogo);
  const logo2 = useMediaUrl(capture.brandLogo2);
  const at = (b: { x: number; y: number; w: number; h: number }): React.CSSProperties => ({
    position: "absolute",
    left: `${b.x}%`,
    top: `${b.y}%`,
    width: `${b.w}%`,
    height: `${b.h}%`,
  });
  const tagBg = capture.brandTagColor || "#d92d20";
  const tb = tagBoxOf(capture);
  return (
    <div style={{ position: "absolute", inset: 0, containerType: "size", pointerEvents: "none" }}>
      {capture.brandLogo && logo && (
        <img src={logo} alt="" style={{ ...at(logoBoxOf(capture)), objectFit: "contain" }} />
      )}
      {capture.brandLogo2 && logo2 && (
        <img src={logo2} alt="" style={{ ...at(logo2BoxOf(capture)), objectFit: "contain" }} />
      )}
      {capture.brandTag && (
        <div
          style={{
            ...at(tb),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: tagBg,
            color: isLight(tagBg) ? "#111" : "#fff",
            borderRadius: "0.35em",
            fontWeight: 800,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            whiteSpace: "nowrap",
            overflow: "hidden",
            fontSize: `${tb.h * 0.5}cqh`,
            padding: "0 0.6em",
          }}
        >
          {capture.brandTag}
        </div>
      )}
    </div>
  );
}

function CaptureStageBody({
  state,
  scale,
  playAudio = false,
  micDeviceId,
  micCleanup,
}: {
  state: LiveState;
  scale?: boolean;
  /** This is the actual on-air instance (the Live column), not a preview -
   * so its background video is the one the Audio Mixer's Media channel taps
   * for a level meter (see lib/audio-taps.ts). */
  /**
   * Let this instance's capture audio actually be heard. Only the real output
   * (the projector) sets it: the operator's own preview and live thumbnails
   * render the same capture, and unmuting all of them would play the room's
   * sound two or three times over, out of phase. Passed on to the slide too,
   * whose background video answers to the same rule.
   */
  playAudio?: boolean;
  /** Which mic to use when the capture's audioSource is "mic". */
  micDeviceId?: string | null;
  /** Its clean-up (lib/mic-input.ts micCleanupKey). */
  micCleanup?: string;
}) {
  // Hooks before the early return: a slide with no capture is the common
  // case and still needs the same mute state.
  const outputMuted = useAudioOutputMuted();
  // The theme on screen designs the lower third and side by side, unless this capture has its own look.
  const capture = withThemeLook(state.capture, state.theme);
  if (!capture) return <SlideRender state={state} scale={scale} playAudio={playAudio} />;

  const layout = capture.layout ?? "full";
  const nameplate = <Nameplate nameplate={capture.nameplate} scale={scale} />;
  const audioSource = capture.audioSource ?? "none";
  const av = {
    colorFilter: capture.colorFilter,
    lutId: capture.lutId,
    chromaKey: capture.chromaKey,
    audioSource,
    micDeviceId,
    micCleanup,
    muted: !playAudio || outputMuted || audioSource === "none",
    // The mixer's Media fader and mute (themeToLive folds the mute in as 0).
    volume: state.theme?.mediaVolume ?? 100,
    audible: !!playAudio && !outputMuted,
  };

  if (layout === "full") {
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        <ShapedVideo capture={capture} av={av} />
        {nameplate}
      </div>
    );
  }

  if (layout === "overlay") {
    const overlayMode = capture.overlayMode ?? "fullscreen";
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        <ShapedVideo capture={capture} av={av} />
        {overlayMode === "lower_third" ? (
          <LowerThirdBand capture={capture} state={state}>
            {/*
             * The band is its own sized box, not the viewport - so the slide
             * inside it always renders in container-relative (cqw/cqh) mode,
             * regardless of whether the OUTER stage itself is scaled (a
             * shrunk operator preview) or full-size (the real projector).
             */}
            <BandWords capture={capture} state={state} playAudio={playAudio} />
          </LowerThirdBand>
        ) : (
          // transparent: the video is the backdrop, so the slide must not paint
          // its own background over it.
          <div style={{ position: "absolute", inset: 0 }}>
            <SlideRender state={state} transparent scale={scale} playAudio={playAudio} />
          </div>
        )}
        {nameplate}
      </div>
    );
  }

  // Side by side with a camera: the camera fills its side and follows the
  // person (lib/subject-tracker.ts), unless that is switched off.
  const trackPip = capture.kind === "camera" && capture.track !== false;
  const pipCap: NonNullable<LiveCapture> = trackPip ? { ...capture, shape: { ...(capture.shape ?? {}), fit: "cover" } } : capture;
  const pav = trackPip ? { ...av, track: true } : av;

  // pip - split the frame. Video keeps its aspect (object-contain) so a
  // portrait camera feed isn't stretched to fill a landscape half.
  const videoWidth = Math.min(0.8, Math.max(0.2, capture.pipVideoWidth ?? (capture.pipClean && !capture.pipBroadcast ? 0.4 : 0.5)));
  // Clean card puts the words first by default, as its reference design does.
  const videoFirst = (capture.pipVideoSide ?? (capture.pipClean && !capture.pipBroadcast ? "right" : "left")) === "left";
  const videoPct = `${videoWidth * 100}%`;
  const textPct = `${(1 - videoWidth) * 100}%`;

  // Corner: the words keep the full screen and the theme's look; their box
  // steps aside so the video in the corner never covers them.
  if (capture.pipCorner) {
    const { video: vb, text } = cornerLayout(capture, state.theme.textFrame);
    const shaped = { ...capture, shape: cornerVideoShape(capture, capture.shape) };
    const radius = `${shaped.shape!.radius}%`;
    return (
      <div style={{ position: "absolute", inset: 0, containerType: "size" }}>
        {capture.pipBgImage ? (
          <PipBackdrop url={capture.pipBgImage} />
        ) : (
          // The theme's own full-screen background (and logo), without the words.
          <SlideRender state={{ ...state, sourceLines: [], sourceRuns: undefined, translationLines: [], sectionLabel: "" }} scale />
        )}
        {/* The words in their own box: a box of its own, not a text frame,
            so a crowded verse cannot borrow margin back from under the video. */}
        <div style={{ position: "absolute", left: `${text.x}%`, top: `${text.y}%`, width: `${text.w}%`, height: `${text.h}%`, containerType: "size" }}>
          <SlideRender state={{ ...state, theme: cornerWordsTheme(state.theme, text.w) }} transparent scale playAudio={playAudio} />
        </div>
        <div style={{ position: "absolute", left: `${vb.x}%`, top: `${vb.y}%`, width: `${vb.w}%`, height: `${vb.h}%`, containerType: "size" }}>
          <ShapedVideo capture={shaped} av={pav} clear />
          {capture.pipFrame && (
            <div style={{ position: "absolute", inset: 0, borderRadius: radius, boxShadow: `inset 0 0 0 0.5cqmin ${capture.pipFrame}, 0 0 0 0.5cqmin ${capture.pipFrame}`, pointerEvents: "none" }} />
          )}
        </div>
        {nameplate}
      </div>
    );
  }

  // A ready-made frame: a coloured backdrop, the camera in a small box or
  // circle, the words in a large bordered box showing the slide's own look.
  const frame = frameTemplateOf(capture.pipTemplate);
  if (frame) {
    const { cam, text } = frameBoxes(frame, capture.pipVideoSide);
    const at = (b: { x: number; y: number; w: number; h: number }): React.CSSProperties => ({ position: "absolute", left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });
    const edge = `0.45cqh solid ${frame.border}`;
    const camRight = cam.x > text.x;
    const midY = cam.y + cam.h / 2;
    return (
      <div style={{ position: "absolute", inset: 0, containerType: "size", background: frame.bg, overflow: "hidden" }}>
        <PipBackdrop url={capture.pipBgImage} />
        {frame.link && (
          <div style={{ position: "absolute", top: `${midY}%`, height: "0.3cqh", left: `${camRight ? text.x + text.w : cam.x + cam.w}%`, width: `${Math.abs(camRight ? cam.x - (text.x + text.w) : text.x - (cam.x + cam.w))}%`, background: frame.border, opacity: 0.8 }} />
        )}
        <div style={{ ...at(text), border: edge, borderRadius: "3.2cqh", overflow: "hidden", background: "#0b0d1a", boxShadow: "0 1.5cqh 4cqh rgba(0,0,0,0.35)" }}>
          <div style={{ position: "absolute", inset: 0, containerType: "size" }}>
            <SlideRender state={{ ...state, theme: { ...cornerWordsTheme(state.theme, text.w), safeMargin: 5 } }} scale playAudio={playAudio} />
          </div>
        </div>
        <div style={{ ...at(cam), border: edge, borderRadius: frame.circle ? "50%" : "2.6cqh", overflow: "hidden", background: "#000", boxShadow: "0 1.5cqh 4cqh rgba(0,0,0,0.4)" }}>
          <div style={{ position: "absolute", inset: 0, containerType: "size" }}>
            <ShapedVideo capture={{ ...pipCap, shape: { ...(pipCap.shape ?? {}), fit: "cover" } }} av={pav} />
          </div>
        </div>
        {nameplate}
      </div>
    );
  }

  // Slide cards: the video beside the slide as the main screen shows it, and
  // optionally a second card under it in another translation.
  if (capture.pipCards) {
    return <SlideCards capture={capture} state={state} av={pav} playAudio={playAudio} nameplate={nameplate} />;
  }

  // Placed by hand: the video and the words wherever they were dragged,
  // over the background colour or picture.
  if (pipIsFree(capture)) {
    const { video: vb, text: tb } = pipBoxesOf(capture);
    const broadcast = !!capture.pipBroadcast;
    const accent = capture.pipAccent || "#1d4ed8";
    const bg = capture.pipBgColor || (broadcast ? "#06080f" : "#0b0b0d");
    const at = (b: { x: number; y: number; w: number; h: number }): React.CSSProperties => ({
      position: "absolute",
      left: `${b.x}%`,
      top: `${b.y}%`,
      width: `${b.w}%`,
      height: `${b.h}%`,
    });
    const darkWords = !capture.pipBgImage && isLight(bg);
    const unit = scale ? "cqw" : "vw";
    const bar = (text: string | undefined, top: boolean) => (
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          [top ? "top" : "bottom"]: 0,
          height: text ? "9%" : "3%",
          background: accent,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 800,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          fontSize: `clamp(0.7rem, 2${unit}, 2.4rem)`,
        }}
      >
        {text}
      </div>
    );
    return (
      <div style={{ position: "absolute", inset: 0, background: bg, containerType: "size" }}>
        <PipBackdrop url={capture.pipBgImage} />
        {broadcast && bar(capture.pipTopText, true)}
        {broadcast && bar(capture.pipBottomText, false)}
        <div style={{ ...at(vb), background: "#000", borderRadius: "0.5em", overflow: "hidden", ...(broadcast ? { border: `0.35em solid ${accent}` } : {}) }}>
          <ShapedVideo capture={pipCap} av={pav} />
        </div>
        <div style={{ ...at(tb), containerType: "size" }}>
          <SlideRender
            state={darkWords ? { ...state, theme: { ...state.theme, textColor: "#111111" } } : state}
            transparent
            scale
            playAudio={playAudio}
          />
        </div>
        {nameplate}
      </div>
    );
  }

  if (capture.pipBroadcast) {
    const accent = capture.pipAccent || "#1d4ed8";
    const unit = scale ? "cqw" : "vw";
    const bar = (text: string | undefined, top: boolean) => (
      <div
        style={{
          height: "9%",
          flex: "none",
          background: accent,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: 'var(--font-lyric), "Archivo", system-ui, sans-serif',
          fontWeight: 800,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          fontSize: `clamp(0.7rem, 2${unit}, 2.4rem)`,
          [top ? "borderBottom" : "borderTop"]: "0.25em solid rgba(255,255,255,0.85)",
        }}
      >
        {text}
      </div>
    );
    return (
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", background: "#06080f" }}>
        <PipBackdrop url={capture.pipBgImage} />
        {capture.pipTopText ? bar(capture.pipTopText, true) : <div style={{ height: "3%", background: accent, flex: "none" }} />}
        <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: videoFirst ? "row" : "row-reverse", gap: "2%", padding: "2%" }}>
          <div
            style={{
              width: videoPct,
              position: "relative",
              background: "#000",
              border: `0.35em solid ${accent}`,
              borderRadius: "0.6em",
              overflow: "hidden",
              boxShadow: "0 8px 30px rgba(0,0,0,0.5)",
            }}
          >
            <ShapedVideo capture={pipCap} av={pav} />
          </div>
          <div style={{ width: textPct, position: "relative", borderRadius: "0.6em", overflow: "hidden", containerType: "size" }}>
            <SlideRender state={state} scale playAudio={playAudio} />
          </div>
        </div>
        {capture.pipBottomText ? bar(capture.pipBottomText, false) : <div style={{ height: "3%", background: accent, flex: "none" }} />}
        {nameplate}
      </div>
    );
  }

  if (capture.pipClean && !capture.pipBroadcast) {
    const reference =
      state.songTitle && state.sectionLabel && !state.sectionLabel.includes(state.songTitle)
        ? `${state.sectionLabel} (${state.songTitle})`
        : state.sectionLabel;
    const refTop = capture.pipRefPos === "top";
    const cleanBg = capture.pipBgColor || "#0b0b0d";
    // Dark words on a light card, so a white card stays readable.
    const cleanFg = isLight(cleanBg) ? "#111111" : "#ffffff";
    return (
      <div style={{ position: "absolute", inset: 0, containerType: "size", display: "flex", flexDirection: "column", background: cleanBg }}>
        <PipBackdrop url={capture.pipBgImage} />
        <div
          style={{
            position: "relative",
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: videoFirst ? "row-reverse" : "row",
            gap: "3%",
            padding: "4% 4% 2%",
          }}
        >
          <div style={{ width: textPct, position: "relative", containerType: "size" }}>
            {/* The verse gets the pane above the reference line, so a long
                passage shrinks to fit rather than running into it. */}
            <div style={{ position: "absolute", inset: !reference ? 0 : refTop ? "16% 0 0 0" : "0 0 16% 0", containerType: "size" }}>
              <SlideRender
                state={{ ...state, theme: { ...state.theme, textAlign: "left", textFrame: null, displayMode: "fullscreen", verticalPos: "center", showCaption: false, safeMargin: 2, ...(capture.pipBgColor ? { textColor: cleanFg } : {}) } }}
                transparent
                scale
                playAudio={playAudio}
              />
            </div>
            {reference && (
              <div
                style={{
                  position: "absolute",
                  left: "2%",
                  right: "2%",
                  textAlign: capture.pipRefAlign ?? "left",
                  ...(refTop ? { top: "3%" } : { bottom: "3%" }),
                  color: cleanFg,
                  fontWeight: 700,
                  fontSize: "4.4cqw",
                  fontFamily: 'var(--font-lyric), system-ui, sans-serif',
                }}
              >
                {reference}
              </div>
            )}
          </div>
          <div
            style={{
              width: videoPct,
              position: "relative",
              alignSelf: "center",
              height: "100%",
              background: "#000",
              borderRadius: "0.5em",
              overflow: "hidden",
            }}
          >
            <ShapedVideo capture={pipCap} av={pav} />
          </div>
        </div>
        <div
          style={{
            height: "7%",
            flex: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: cleanFg,
            opacity: 0.85,
            fontStyle: "italic",
            fontSize: "1.5cqw",
            letterSpacing: "0.03em",
          }}
        >
          {capture.pipBottomText}
        </div>
        {nameplate}
      </div>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: videoFirst ? "row" : "row-reverse",
      }}
    >
      <div style={{ width: videoPct, height: "100%", position: "relative", background: "#000" }}>
        <ShapedVideo capture={pipCap} av={pav} />
      </div>
      <div style={{ width: textPct, height: "100%", position: "relative", background: capture.pipBgColor }}>
        <PipBackdrop url={capture.pipBgImage} />
        {/* A colour or picture of its own replaces the theme's background behind the words. */}
        <SlideRender
          state={capture.pipBgColor && !capture.pipBgImage ? { ...state, theme: { ...state.theme, ...(isLight(capture.pipBgColor) ? { textColor: "#111111" } : {}) } } : state}
          transparent={!!capture.pipBgColor || !!capture.pipBgImage}
          scale={scale}
          playAudio={playAudio}
        />
      </div>
      {nameplate}
    </div>
  );
}

/**
 * Slide cards: the video in its box (the style's, or where it was dragged),
 * and the slide drawn as a card in the theme's own look - its background,
 * pictures and text box - in the words' box. With a second card asked for, a
 * Bible verse is drawn again in that translation, or a song's translation
 * lines get the second card; anything else keeps one card.
 */
function SlideCards({
  capture,
  state,
  av,
  playAudio,
  nameplate,
}: {
  capture: NonNullable<LiveCapture>;
  state: LiveState;
  av: Omit<React.ComponentProps<typeof CaptureView>, "sourceId" | "fit">;
  playAudio?: boolean;
  nameplate: React.ReactNode;
}) {
  const wanted = capture.pipSecondVersion ?? null;
  const translated = useBandTranslation(state, wanted);
  const songTranslation = !!wanted && state.kind !== "bible" && state.translationLines.length > 0;
  const cards: LiveState[] = songTranslation
    ? [
        { ...state, translationLines: [] },
        { ...state, sourceLines: state.translationLines, sourceRuns: undefined, translationLines: [] },
      ]
    : translated !== state
      ? [state, translated]
      : [state];
  const { video: vb, text: tb } = pipBoxesOf(capture);
  const at = (b: { x: number; y: number; w: number; h: number }): React.CSSProperties => ({
    position: "absolute",
    left: `${b.x}%`,
    top: `${b.y}%`,
    width: `${b.w}%`,
    height: `${b.h}%`,
  });
  // The camera fills its box unless the capture was given a shape of its own.
  const filled = capture.shape ? capture : { ...capture, shape: { fit: "cover" as const } };
  return (
    <div style={{ position: "absolute", inset: 0, background: capture.pipBgColor || "linear-gradient(135deg, #0f3b4a, #1b1530)", containerType: "size" }}>
      <PipBackdrop url={capture.pipBgImage} />
      <div style={{ ...at(vb), overflow: "hidden", background: "#000", boxShadow: "0 0.6cqw 2cqw rgba(0,0,0,0.45)" }}>
        <ShapedVideo capture={filled} av={av} />
      </div>
      {cardBoxes(tb, cards.length).map((b, i) => (
        <div key={i} style={{ ...at(b), overflow: "hidden", containerType: "size", boxShadow: "0 0.6cqw 2cqw rgba(0,0,0,0.45)" }}>
          <SlideRender state={cards[i]!} scale playAudio={playAudio && i === 0} />
        </div>
      ))}
      {nameplate}
    </div>
  );
}

/**
 * The theme for words drawn in a box narrower than the screen: no margins or
 * text frame of its own (the box is already the room they have), no layers
 * (the full-screen layer behind draws those), and typed sizes scaled up so
 * they match the full screen, since a box sizes pixels by its own width.
 */
function cornerWordsTheme(t: LiveState["theme"], boxW: number): LiveState["theme"] {
  const k = 100 / Math.max(10, boxW);
  return {
    ...t,
    textFrame: null,
    safeMargin: 0,
    safeMarginEdges: null,
    layers: [],
    fontSize: t.fontSize ? t.fontSize * k : t.fontSize,
    textOutline: t.textOutline ? { ...t.textOutline, width: t.textOutline.width * k } : t.textOutline,
    textShadow: t.textShadow
      ? { ...t.textShadow, x: t.textShadow.x * k, y: t.textShadow.y * k, blur: t.textShadow.blur * k }
      : t.textShadow,
  };
}

/** A picture behind a side-by-side layout, filling whatever box it is in. */
function PipBackdrop({ url }: { url: string | null | undefined }) {
  const src = useMediaUrl(url);
  if (!url || !src) return null;
  return <div style={{ position: "absolute", inset: 0, background: `center / cover no-repeat url(${src})` }} />;
}

/**
 * The sized band a lower third renders inside, instead of the full frame.
 * `containerType: size` (mirroring SlideRender's own `scale` convention) lets
 * the slide's auto-fit font math measure against THIS box rather than the
 * viewport, so text fills a short band the same way it fills a tall one.
 */
/**
 * A verse in the translation the lower third asks for. The verse that went out
 * says where it is in the Bible, so its words are looked up in that
 * translation; until they load, or if that translation lacks the book, the
 * verse stays as it went out.
 */
function useBandTranslation(state: LiveState, versionId: string | null | undefined): LiveState {
  const ref = state.kind === "bible" ? state.bibleRef ?? null : null;
  const want = ref && versionId && versionId !== ref.versionId ? versionId : null;
  const manifest = useBibleManifest();
  const version = want ? manifest.data?.versions.find((v) => v.id === want) ?? null : null;
  const has = !!version && version.books.includes(ref!.code);
  const chapter = useChapter(has ? want : null, has ? ref!.code : null, has ? ref!.chapter : null);
  if (!version || !has || !chapter.data?.length) return state;
  const lines = passageLines(ref!.verses, chapter.data);
  if (!lines.length) return state;
  return {
    ...state,
    sourceLines: lines,
    sourceRuns: undefined,
    translationLines: [],
    songTitle: versionAbbr(version),
    // "John 3:16" becomes "Jean 3:16" when the translation has its own book names.
    sectionLabel: localReference(state.sectionLabel, manifest.data, ref!.code, ref!.versionId, version.id),
    bibleRef: { ...ref!, versionId: version.id },
  };
}

/** A reference with its book name swapped for the name in another version's language. */
function localReference(label: string, manifest: BibleManifest | undefined, code: string, from: string, to: string): string {
  const was = bookName(manifest, code, from);
  const now = bookName(manifest, code, to);
  return was !== now && label.startsWith(was) ? now + label.slice(was.length) : label;
}

/** The words on the lower third band: the slide, with a verse's translation and reference as the band asks. */
/**
 * A presentation slide's first line, when it reads as a heading over the
 * lines below it - "HOW DOES THE LORD VISIT?" over five numbered points - is
 * drawn in the band as one: smaller, in the reference colour, above the
 * points. Short, and either a question, a line ending in a colon, written in
 * capitals, or followed by numbered or bulleted points.
 */
export function bandHeading(state: LiveState): LiveState {
  if (state.kind !== "presentation" || state.sourceLines.length < 2 || state.sectionLabel) return state;
  const [first, ...rest] = state.sourceLines;
  const head = first.trim();
  if (!head) return state;
  if (state.hasHeading) return { ...state, sourceLines: rest, sourceRuns: state.sourceRuns?.slice(1), sectionLabel: head.toUpperCase(), songTitle: "" };
  if (head.length > 70) return state;
  const listed = rest.filter((l) => /^\s*(\d+[.)]|[-•*–])\s/.test(l)).length >= Math.min(2, rest.length);
  const caps = /[A-Z]/.test(head) && head === head.toUpperCase();
  if (!(/[?:]$/.test(head) || caps || listed)) return state;
  return { ...state, sourceLines: rest, sourceRuns: undefined, sectionLabel: head.toUpperCase(), songTitle: "" };
}

function BandWords({ capture, state: given, playAudio }: { capture: NonNullable<LiveCapture>; state: LiveState; playAudio?: boolean }) {
  const tpl = activeBandTemplate(capture);
  const translated = bandHeading(useBandTranslation(given, capture.overlayBibleVersion));
  // A ready-made band sets the words' and the reference's colours for its panel.
  const state = tpl ? { ...translated, theme: { ...translated.theme, textColor: tpl.text, captionColor: tpl.ref, textOutline: null } } : translated;
  const noBar = capture.overlayBgEnabled === false;
  // No backdrop bar behind the words - so they need a heavy black shadow/
  // outline of their own to read over live video, regardless of whatever
  // outline the operator has set for ordinary slides.
  const shadow = noBar
    ? {
        textShadow: { color: "rgba(0,0,0,0.85)", blur: 14, x: 0, y: 3 },
        textOutline: { color: "rgba(0,0,0,0.8)", width: 3 },
      }
    : tpl
      ? // Flat panels: a faint shadow on light words, none on dark ones.
        { textShadow: isLight(tpl.text) ? { color: "rgba(0,0,0,0.35)", blur: 4, x: 0, y: 1 } : null }
      : {
          // On a bar too: a soft shadow lifts the words off a picture or gradient.
          textShadow: { color: "rgba(0,0,0,0.6)", blur: 8, x: 0, y: 3 },
        };
  const refPos = state.kind === "bible" && state.sectionLabel ? capture.overlayRefPos ?? null : null;
  const reference =
    state.songTitle && !state.sectionLabel.includes(state.songTitle) ? `${state.sectionLabel} (${state.songTitle})` : state.sectionLabel;
  const words = (
    <SlideRender
      state={{
        ...state,
        theme: {
          ...state.theme,
          displayMode: "fullscreen",
          ...shadow,
          // The band is the frame: no theme text box inside it, and a thin
          // margin so the words use the band's width.
          textFrame: null,
          safeMargin: 3,
          safeMarginEdges: null,
          // A heading pulled off a presentation slide shows as its caption.
          ...(state.kind === "presentation" && state.sectionLabel ? { showCaption: true, captionSize: 72 } : {}),
          // The band draws its own backdrop (or none, over the video): the
          // words must not bring the theme's background picture with them.
          wordsOnly: true,
          // Nor the theme's own pictures or text bar: the reference and the
          // verse sit on one and the same band background.
          layers: [],
          textBar: null,
          overlayScrim: 0,
          // The band places the reference itself, or leaves it off.
          ...(refPos ? { showCaption: false } : {}),
        },
      }}
      transparent
      scale
      playAudio={playAudio}
      band={{ share: bandHeightFor(capture, given) / 100 }}
      textPosition={{
        vertical: capture.overlayTextVerticalPos ?? "bottom",
        horizontal: capture.overlayTextAlign ?? "center",
      }}
    />
  );
  if (!refPos || refPos === "hide") return words;
  const top = refPos === "top";
  return (
    <>
      {/* The verse gets the band below (or above) the reference line, so a
          long passage shrinks to fit rather than running into it. */}
      <div style={{ position: "absolute", inset: top ? "22% 0 0 0" : "0 0 22% 0", containerType: "size" }}>{words}</div>
      <div
        style={{
          position: "absolute",
          left: "3%",
          right: "3%",
          ...(top ? { top: "4%" } : { bottom: "4%" }),
          height: "16%",
          display: "flex",
          alignItems: "center",
          justifyContent: { left: "flex-start", center: "center", right: "flex-end" }[capture.overlayRefAlign ?? "center"],
          color: state.theme.captionColor || "#f4c025",
          fontWeight: 700,
          // 0.55 is the reference's usual size; a size set in Settings → Bible scales from it.
          fontSize: `calc(min(12cqh, 3.2cqw) * ${(captionRatio(state.theme) / 0.55).toFixed(3)})`,
          letterSpacing: "0.02em",
          fontFamily: "var(--font-lyric), system-ui, sans-serif",
          textShadow: noBar ? "0 2px 10px rgba(0,0,0,0.9)" : undefined,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {reference}
      </div>
    </>
  );
}

/**
 * How tall the band has to be for these words, as a percent of the screen.
 *
 * The band's set height is where it starts. A long passage that would only
 * fit by shrinking below a comfortable reading size - a twentieth of the
 * screen's height - makes the band taller instead, up to a little over half
 * the screen, so a long verse gets longer rather than smaller. Worked out from
 * the words alone (characters to a line at that size on a 16:9 screen), so
 * every screen showing the capture grows its band the same way.
 */
export function bandHeightFor(capture: NonNullable<LiveCapture>, state: LiveState): number {
  const set = Math.min(100, Math.max(10, capture.overlayHeightPct ?? 32));
  const lines = [...state.sourceLines, ...state.translationLines.map((l) => l.slice(0, Math.ceil(l.length * 0.7)))].filter((l) => l.trim());
  if (!lines.length) return set;
  const font = 1 / 16; // of the screen's height
  const widthPct = Math.min(100, Math.max(20, capture.overlayWidthPct ?? 100));
  const perLine = Math.max(10, ((16 / 9) * (widthPct / 100) * 0.9) / (0.52 * font));
  const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  const reference = state.sectionLabel ? 1 : 0;
  // The words' own margins inside the band take about a sixth of it.
  const need = (((rows * 1.25 + reference) * font) / 0.84) * 100;
  // Never past the operator's limit (40% unless set), so a tall band stops
  // below the speaker's face; the words shrink to fit the rest.
  const cap = Math.min(80, Math.max(20, capture.overlayMaxHeightPct ?? 40));
  return Math.max(set, Math.min(Math.max(set, cap), Math.ceil(need)));
}

/** A colour from the media library is stored as the colour itself, not a file. */
function bandColour(v: string): boolean {
  return /^(#|rgba?\(|hsla?\(|(linear|radial)-gradient\()/i.test(v.trim());
}

function LowerThirdBand({
  capture,
  state,
  children,
}: {
  capture: NonNullable<LiveCapture>;
  state: LiveState;
  children: React.ReactNode;
}) {
  const heightPct = bandHeightFor(capture, state);
  const widthPct = Math.min(100, Math.max(20, capture.overlayWidthPct ?? 100));
  // May be a browser-held file rather than a URL; resolve it like any other.
  const bgImage = useMediaUrl(capture.overlayBgImage);
  const bgEnabled = capture.overlayBgEnabled ?? true;
  // The theme on screen dresses the band: its colour, picture or video.
  const themeBg = bgEnabled && !!capture.overlayBgTheme;
  const tpl = activeBandTemplate(capture);

  // Dragged somewhere in the theme designer, or centred along the bottom.
  const pos = capture.overlayBandPos;
  const place: React.CSSProperties = pos
    ? { left: `${Math.min(100 - widthPct, Math.max(0, pos.x))}%`, top: `${Math.min(100 - heightPct, Math.max(0, pos.y))}%` }
    : { left: "50%", bottom: 0, transform: "translateX(-50%)" };
  return (
    <div
      style={{
        position: "absolute",
        ...place,
        width: `${widthPct}%`,
        height: `${heightPct}%`,
        overflow: "hidden",
        background: !bgEnabled || themeBg || tpl
          ? "transparent"
          : bgImage && bandColour(bgImage)
            ? bgImage
            : bgImage && !capture.overlayBgVideo
              ? `center / cover no-repeat url(${bgImage})`
              : (capture.overlayBgColor ?? "#0a0a0c"),
        containerType: "size",
      }}
    >
      {bgEnabled && !themeBg && bgImage && capture.overlayBgVideo && (
        <video
          src={bgImage}
          autoPlay
          muted
          loop
          playsInline
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
      )}
      {themeBg && (
        <div style={{ position: "absolute", inset: 0 }}>
          <SlideRender state={{ ...state, sourceLines: [], sourceRuns: undefined, translationLines: [], sectionLabel: "" }} scale />
        </div>
      )}
      {tpl ? <TemplatePanel tpl={tpl} tag={capture.overlayBandLabel === undefined ? t(bandTagText(undefined, state.kind === "bible", tpl.tagWord)) : bandTagText(capture.overlayBandLabel, false)}>{children}</TemplatePanel> : children}
    </div>
  );
}

/** The ready-made band in use, when nothing set for the band (a picture, the theme's background, no bar) overrides it. */
export function activeBandTemplate(capture: NonNullable<LiveCapture>): BandTemplate | null {
  if (capture.overlayBgEnabled === false || capture.overlayBgTheme || capture.overlayBgImage) return null;
  return bandTemplateOf(capture.overlayBandStyle);
}

/**
 * A ready-made band: the shaped panel, its tag on the top edge, and the
 * words inside the panel. The band's own box is the container, so cqh is a
 * share of the band's height and the panel keeps its proportions as the
 * band grows for a long verse.
 */
function TemplatePanel({ tpl, tag, children }: { tpl: BandTemplate; tag: string; children: React.ReactNode }) {
  const top = tag ? (tpl.tagFlush ? 18 : 14) : 6;
  const side = tpl.skew ? 4.5 : 2.5;
  const panel: React.CSSProperties = { position: "absolute", top: `${top}%`, bottom: "7%", left: `${side}%`, right: `${side}%` };
  const radius = `${tpl.radius}cqh`;
  const skew = tpl.skew ? `skewX(${tpl.skew}deg)` : undefined;
  return (
    <>
      {tpl.underline?.behind && (
        <div style={{ ...panel, top: `calc(${top}% + 6cqh)`, bottom: "2%", left: `calc(${side}% + 2cqw)`, right: `calc(${side}% - 1cqw)`, background: tpl.underline.color, borderRadius: radius }} />
      )}
      {tpl.shadow && <div style={{ ...panel, transform: `${skew ?? ""} translate(1.2cqw, 5cqh)`, background: tpl.shadow }} />}
      <div
        style={{
          ...panel,
          background: tpl.fill,
          borderRadius: radius,
          transform: skew,
          boxShadow: tpl.border ? `inset 0 0 0 0.35cqh ${tpl.border}` : undefined,
          ...(tpl.fade ? { WebkitMaskImage: "linear-gradient(90deg, #000 70%, transparent)", maskImage: "linear-gradient(90deg, #000 70%, transparent)" } : {}),
        }}
      >
        {tpl.underline && !tpl.underline.behind && <div style={{ position: "absolute", left: 0, right: "12%", bottom: 0, height: "6cqh", background: tpl.underline.color }} />}
        {tpl.corner && <div style={{ position: "absolute", left: "2%", bottom: "-4cqh", width: "7%", height: "8cqh", background: tpl.corner, borderRadius: "2cqh" }} />}
        {tpl.brackets && (
          <>
            <div style={{ position: "absolute", left: "-1%", top: "-6cqh", width: "16%", height: "40%", borderTop: `1.6cqh solid ${tpl.brackets}`, borderLeft: `1.6cqh solid ${tpl.brackets}` }} />
            <div style={{ position: "absolute", right: "-1%", bottom: "-6cqh", width: "16%", height: "40%", borderBottom: `1.6cqh solid ${tpl.brackets}`, borderRight: `1.6cqh solid ${tpl.brackets}` }} />
          </>
        )}
      </div>
      <div style={{ ...panel, left: `${side + (tpl.skew ? 3 : 1)}%`, right: `${side + (tpl.skew ? 3 : 1)}%`, containerType: "size" }}>{children}</div>
      {tag && (
        <div
          style={{
            position: "absolute",
            ...(tpl.tagFlush
              ? { top: `calc(${top}% - 13cqh)`, left: `${side}%`, height: "13cqh", padding: "0 3.2cqh" }
              : { top: `${top - 8}%`, left: `${side + 2.5}%`, height: "15cqh", padding: "0 2cqh" }),
            display: "flex",
            alignItems: "center",
            background: tpl.tagBg,
            color: tpl.tagFg,
            borderRadius: tpl.radius ? "3cqh" : 0,
            transform: skew,
            fontFamily: 'var(--font-lyric), "Archivo", system-ui, sans-serif',
            fontWeight: tpl.tagFlush ? 600 : 800,
            fontSize: tpl.tagFlush ? "7.5cqh" : "8.5cqh",
            letterSpacing: tpl.tagFlush ? "0.3em" : "0.08em",
            textTransform: "uppercase",
            whiteSpace: "nowrap",
            boxShadow: tpl.tagFlush ? "none" : "0 0.5cqh 1.5cqh rgba(0,0,0,0.25)",
          }}
        >
          {tag}
        </div>
      )}
    </>
  );
}

/**
 * The captured video cut to the operator's chosen shape: a frame of that
 * proportion centred in the space available, the picture inside it filled
 * (cover) or fitted (contain), optionally zoomed, slid and rounded.
 * With no shape set it is exactly the plain video, as before.
 */
function ShapedVideo({
  capture,
  av,
  clear,
}: {
  capture: NonNullable<LiveCapture>;
  av: Omit<React.ComponentProps<typeof CaptureView>, "sourceId" | "fit">;
  /** No black behind the shape, so the words' background shows round a circle. */
  clear?: boolean;
}) {
  const shape = capture.shape;
  const ratio = shapeRatio(shape);
  if (!shape || (!ratio && !shape.zoom && !shape.radius && shape.fit !== "cover")) {
    return <CaptureView sourceId={capture.sourceId} {...av} />;
  }
  const zoom = Math.min(3, Math.max(1, shape.zoom ?? 1));
  const panX = Math.min(50, Math.max(-50, shape.panX ?? 0));
  const panY = Math.min(50, Math.max(-50, shape.panY ?? 0));
  const frame: React.CSSProperties = ratio
    ? { width: `min(100cqw, calc(100cqh * ${ratio}))`, aspectRatio: String(ratio), margin: "auto", position: "absolute", inset: 0 }
    : { position: "absolute", inset: 0 };
  return (
    <div style={{ position: "absolute", inset: 0, containerType: "size", background: clear ? undefined : "#000" }}>
      <div
        style={{
          ...frame,
          overflow: "hidden",
          background: "#000",
          borderRadius: `${Math.min(50, Math.max(0, shape.radius ?? 0))}%`,
        }}
      >
        <div style={{ position: "absolute", inset: 0, transform: `translate(${panX}%, ${panY}%) scale(${zoom})` }}>
          <CaptureView sourceId={capture.sourceId} fit={shape.fit ?? "cover"} {...av} />
        </div>
      </div>
    </div>
  );
}
