import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMediaUrl } from "../hooks/use-media-url";
import { visualsNow } from "../lib/visuals-bus";
import {
  beatAt, beatPulse, blendCss, cornerPinMatrix, cropTransform, effectCss, isMapped,
  type EffectCss, type VisualClip, type VisualDeck, type VisualLayer, type VisualOutput,
} from "../lib/visuals";

/**
 * The visuals mix, drawn: every layer a screen shows, bottom to top, each with
 * its blend mode, opacity and effects, then the master effects over the lot.
 *
 * Beat-driven effects read CSS variables that one animation-frame loop here
 * keeps up to date (see effectCss), so a pumping zoom costs no React renders.
 * Every screen works the beat out from the deck's tempo and anchor and its own
 * clock, which keeps windows in step without sending anything per frame.
 */
export function VisualsStage({
  deck,
  output,
  words,
}: {
  deck: VisualDeck;
  output: VisualOutput;
  /** "Words as a layer": the words, mixed in on top with the screen's blend mode. */
  words?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const tempo = useRef({ bpm: deck.bpm, beatAnchor: deck.beatAnchor });
  tempo.current = { bpm: deck.bpm, beatAnchor: deck.beatAnchor };

  useEffect(() => {
    let raf = 0;
    let lastBeat = Number.NaN;
    const tick = () => {
      const el = root.current;
      if (el) {
        const now = visualsNow();
        const { beat, phase } = beatAt(tempo.current, now);
        el.style.setProperty("--vb", beatPulse(phase).toFixed(3));
        el.style.setProperty("--vs", phase < 0.16 ? "1" : "0");
        el.style.setProperty("--vf", Math.floor(now / 70) % 2 ? "1" : "0");
        if (beat !== lastBeat) {
          lastBeat = beat;
          el.style.setProperty("--vjx", (Math.random() * 2 - 1).toFixed(3));
          el.style.setProperty("--vjy", (Math.random() * 2 - 1).toFixed(3));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const master = effectCss(deck.master.effects);
  // Bottom layer first: later siblings paint on top.
  const layers = [...deck.layers]
    .reverse()
    .filter((l) => !l.hidden && (!output.layers || output.layers.includes(l.id)));

  return (
    <div
      ref={root}
      className="vfx-root"
      style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000", isolation: "isolate", containerType: "size" }}
    >
      <style>{VFX_CSS}</style>
      <Effected css={master} opacity={deck.master.opacity / 100}>
        {layers.map((l) => (
          <LayerView key={l.id} layer={l} />
        ))}
        {words && (
          <div style={{ position: "absolute", inset: 0, mixBlendMode: blendCss(output.wordsBlend) as React.CSSProperties["mixBlendMode"] }}>
            {words}
          </div>
        )}
      </Effected>
    </div>
  );
}

/** A box carrying a set of effects, its children copied for mirror and kaleidoscope. */
function Effected({ css, opacity, blend, children }: { css: EffectCss; opacity: number; blend?: string; children: ReactNode }) {
  const op = css.opacity ? `calc(${opacity} * ${css.opacity})` : String(opacity);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: op as unknown as number,
        mixBlendMode: (blend ?? "normal") as React.CSSProperties["mixBlendMode"],
        filter: css.filter || undefined,
        isolation: "isolate",
      }}
    >
      <div style={{ position: "absolute", inset: 0, transform: css.transform || undefined, animation: css.animation || undefined }}>
        <Copies copies={css.copies}>{children}</Copies>
      </div>
    </div>
  );
}

/**
 * Mirror: the left half, and the left half flipped on the right. Kaleidoscope:
 * the top-left quarter four times, flipped into each corner.
 */
/*
 * Mirrored copies of a video have to show the same frame. Two <video> elements
 * playing one file drift apart within seconds, so only the first copy plays a
 * real video; every other copy is a canvas that draws that video's current
 * frame. Videos register here under their clip key.
 */
type CopyCtx = { mirrored: boolean; videos: Map<string, HTMLVideoElement> };
const CopyContext = createContext<CopyCtx | null>(null);

/** The key a clip's video registers under, set by LayerView for each clip it shows. */
const ClipKeyContext = createContext<string>("");

function Copies({ copies, children }: { copies: EffectCss["copies"]; children: ReactNode }) {
  const parent = useContext(CopyContext);
  const own = useRef<Map<string, HTMLVideoElement>>(new Map());
  const videos = parent?.videos ?? own.current;
  if (copies === "one") return <>{children}</>;
  const cells =
    copies === "mirror"
      ? [
          { left: "0", top: "0", w: "50%", h: "100%", sx: 1, sy: 1, iw: "200%", ih: "100%" },
          { left: "50%", top: "0", w: "50%", h: "100%", sx: -1, sy: 1, iw: "200%", ih: "100%" },
        ]
      : [
          { left: "0", top: "0", w: "50%", h: "50%", sx: 1, sy: 1, iw: "200%", ih: "200%" },
          { left: "50%", top: "0", w: "50%", h: "50%", sx: -1, sy: 1, iw: "200%", ih: "200%" },
          { left: "0", top: "50%", w: "50%", h: "50%", sx: 1, sy: -1, iw: "200%", ih: "200%" },
          { left: "50%", top: "50%", w: "50%", h: "50%", sx: -1, sy: -1, iw: "200%", ih: "200%" },
        ];
  return (
    <>
      {cells.map((c, i) => (
        <div key={i} style={{ position: "absolute", left: c.left, top: c.top, width: c.w, height: c.h, overflow: "hidden" }}>
          {/* The flip happens about the cell, so its inner picture starts at the cell's own corner. */}
          <div style={{ position: "absolute", inset: 0, transform: `scale(${c.sx}, ${c.sy})` }}>
            <div style={{ position: "absolute", left: 0, top: 0, width: c.iw, height: c.ih }}>
              <CopyContext.Provider value={{ mirrored: (parent?.mirrored ?? false) || i > 0, videos }}>{children}</CopyContext.Provider>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

type Shown = { key: string; clip: VisualClip };

/** One layer: the clip playing, and the one before it while it fades over. */
function LayerView({ layer }: { layer: VisualLayer }) {
  const clip = layer.active === null ? null : layer.clips[layer.active] ?? null;
  const [shown, setShown] = useState<Shown[]>(() => (clip ? [{ key: `${clip.id}:0`, clip }] : []));
  const count = useRef(0);
  const clipKey = clip ? `${clip.id}|${clip.src}|${clip.color ?? ""}|${clip.speed ?? 1}` : "";

  useLayoutEffect(() => {
    setShown((prev) => {
      const top = prev[prev.length - 1];
      if (!clip) return [];
      if (top && top.clip.id === clip.id) return [...prev.slice(0, -1), { key: top.key, clip }];
      count.current += 1;
      return [...prev.slice(-1), { key: `${clip.id}:${count.current}`, clip }];
    });
  }, [clipKey]);

  // Once the newest has faded in, the ones under it are hidden anyway.
  useEffect(() => {
    if (shown.length < 2) return;
    const t = setTimeout(() => setShown((p) => p.slice(-1)), layer.fadeMs + 50);
    return () => clearTimeout(t);
  }, [shown, layer.fadeMs]);

  if (!shown.length) return null;
  return (
    <Effected css={effectCss(layer.effects)} opacity={layer.opacity / 100} blend={blendCss(layer.blend)}>
      {shown.map((s, i) => (
        <div
          key={s.key}
          style={{
            position: "absolute",
            inset: 0,
            animation: i > 0 || shown.length === 1 ? `vfx-in ${layer.fadeMs}ms ease-out both` : undefined,
          }}
        >
          <ClipKeyContext.Provider value={s.key}>
            <ClipView clip={s.clip} />
          </ClipKeyContext.Provider>
        </div>
      ))}
    </Effected>
  );
}

export function ClipView({ clip, still = false }: { clip: VisualClip; still?: boolean }) {
  const url = useMediaUrl(clip.kind === "video" || clip.kind === "image" ? clip.src : null);
  const video = useRef<HTMLVideoElement>(null);
  const copy = useContext(CopyContext);
  const clipKey = useContext(ClipKeyContext);
  useEffect(() => {
    if (video.current) video.current.playbackRate = clip.speed ?? 1;
  }, [clip.speed, url]);
  // The real video registers itself so mirrored copies can draw from it.
  useEffect(() => {
    const el = video.current;
    if (!copy || copy.mirrored || !el || !clipKey) return;
    copy.videos.set(clipKey, el);
    return () => {
      if (copy.videos.get(clipKey) === el) copy.videos.delete(clipKey);
    };
  }, [copy, clipKey, url]);
  const fill: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  if (clip.kind === "color") return <div style={{ ...fill, background: clip.src }} />;
  if (clip.kind === "image") return url ? <img src={url} alt="" style={fill} draggable={false} /> : null;
  if (clip.kind === "video") {
    if (copy?.mirrored && clipKey) return <VideoCopy videos={copy.videos} clipKey={clipKey} />;
    return url ? (
      <video ref={video} src={url} style={fill} autoPlay={!still} muted loop playsInline preload={still ? "metadata" : "auto"} />
    ) : null;
  }
  return <Generator id={clip.src} color={clip.color ?? "#7c3aed"} still={still} />;
}

/** A mirrored copy of a video: draws the real one's current frame, cropped to cover. */
function VideoCopy({ videos, clipKey }: { videos: Map<string, HTMLVideoElement>; clipKey: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = canvas.current;
      const v = videos.get(clipKey);
      if (c && v && v.readyState >= 2 && v.videoWidth) {
        const w = c.clientWidth;
        const h = c.clientHeight;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
          c.width = Math.round(w * dpr);
          c.height = Math.round(h * dpr);
        }
        const ctx = c.getContext("2d");
        if (ctx && w && h) {
          // object-fit: cover, the same crop the real video has.
          const s = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
          const dw = v.videoWidth * s;
          const dh = v.videoHeight * s;
          ctx.drawImage(v, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [videos, clipKey]);
  return <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />;
}

function Generator({ id, color, still }: { id: string; color: string; still: boolean }) {
  const style = { "--c": color } as React.CSSProperties;
  const cls = `vfx-gen vfx-${id}${still ? " vfx-still" : ""}`;
  switch (id) {
    case "tunnel":
      return (
        <div className={cls} style={style}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} style={{ animationDelay: `${-i * 0.5}s` }} />
          ))}
        </div>
      );
    case "rings":
      return (
        <div className={cls} style={style}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ "--i": i } as React.CSSProperties} />
          ))}
        </div>
      );
    case "stripes":
      return (
        <div className={cls} style={style}>
          <span />
        </div>
      );
    default:
      return <div className={cls} style={style} />;
  }
}

/**
 * A screen's mapping: show only part of the picture, and move its corners to
 * fit a wall, a stage set or a screen hung at an angle.
 */
export function MappedOutput({ output, children }: { output: VisualOutput; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const mapped = isMapped(output);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize((p) => (p && p.w === el.clientWidth && p.h === el.clientHeight ? p : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mapped]);
  if (!mapped) return <>{children}</>;
  const pin = size ? cornerPinMatrix(size.w, size.h, output.corners) : null;
  return (
    <div ref={box} style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000" }}>
      <div style={{ position: "absolute", inset: 0, transformOrigin: "0 0", transform: pin ?? undefined }}>
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          <div style={{ position: "absolute", inset: 0, transformOrigin: "0 0", transform: cropTransform(output.crop) }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

const VFX_CSS = `
@keyframes vfx-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes vfx-spin { to { rotate: 360deg; } }
@keyframes vfx-drift { from { background-position: 0% 50%; } to { background-position: 100% 50%; } }
@keyframes vfx-tunnel { from { transform: translate(-50%, -50%) scale(0); opacity: 0; } 15% { opacity: 1; } to { transform: translate(-50%, -50%) scale(3.2); opacity: 0.2; } }
@keyframes vfx-slide { to { transform: translateX(-14cqmin); } }
@keyframes vfx-stars { to { background-position: 0 100cqh, 0 50cqh; } }
@keyframes vfx-hue { to { filter: hue-rotate(360deg) blur(4cqmin); } }
.vfx-gen { position: absolute; inset: 0; overflow: hidden; background: #000; }
.vfx-still, .vfx-still * { animation-play-state: paused !important; }
.vfx-aurora {
  background-image:
    radial-gradient(circle at 20% 30%, var(--c) 0, transparent 38%),
    radial-gradient(circle at 80% 70%, color-mix(in oklch, var(--c), #00e5ff 55%) 0, transparent 42%),
    radial-gradient(circle at 55% 15%, color-mix(in oklch, var(--c), #ff2d75 50%) 0, transparent 35%),
    linear-gradient(135deg, #05030f, color-mix(in oklch, var(--c), #000 75%));
  background-size: 300% 300%;
  animation: vfx-drift 12s ease-in-out infinite alternate;
}
.vfx-tunnel { background: radial-gradient(circle, color-mix(in oklch, var(--c), #000 70%), #000 70%); }
.vfx-tunnel span {
  position: absolute; left: 50%; top: 50%; width: 40cqmin; height: 40cqmin; border-radius: 50%;
  border: 2.2cqmin solid var(--c); box-shadow: 0 0 4cqmin var(--c), inset 0 0 4cqmin var(--c);
  animation: vfx-tunnel 3s linear infinite;
}
.vfx-stripes span {
  position: absolute; inset: -60%;
  background: repeating-linear-gradient(90deg, var(--c) 0 7cqmin, #000 7cqmin 14cqmin);
  rotate: 35deg; animation: vfx-slide 1.6s linear infinite;
}
.vfx-rings { background: radial-gradient(circle, color-mix(in oklch, var(--c), #000 80%), #000 75%); }
.vfx-rings span {
  position: absolute; left: 50%; top: 50%; border-radius: 50%; border: 1.6cqmin solid var(--c);
  width: calc(30cqmin + var(--i) * 28cqmin); height: calc(30cqmin + var(--i) * 28cqmin);
  transform: translate(-50%, -50%) scale(calc(0.75 + var(--vb, 0) * 0.45));
  opacity: calc(0.35 + var(--vb, 0) * 0.65); box-shadow: 0 0 5cqmin var(--c);
}
.vfx-plasma {
  inset: -25%;
  background: conic-gradient(from 0deg, var(--c), #000, color-mix(in oklch, var(--c), #22d3ee 60%), #000, color-mix(in oklch, var(--c), #facc15 50%), #000, var(--c));
  animation: vfx-spin 18s linear infinite, vfx-hue 9s linear infinite;
}
.vfx-starfield {
  background-color: #000;
  background-image:
    radial-gradient(circle, var(--c) 0.25cqmin, transparent 0.4cqmin),
    radial-gradient(circle, color-mix(in oklch, var(--c), transparent 40%) 0.15cqmin, transparent 0.3cqmin);
  background-size: 9cqmin 9cqmin, 5cqmin 5cqmin;
  animation: vfx-stars 20s linear infinite;
}
`;
