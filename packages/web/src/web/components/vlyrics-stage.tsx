import type { LiveState } from "../lib/live-bus";
import { piecesOf, styleOf, type VLook, type VPack, type VPiece } from "../lib/vlyrics";

/**
 * VLyrics on a screen: the piece of the lyric being sung, big, with the whole
 * line small at the top.
 *
 * Drawn over whatever SlideRender has already put down (the theme's
 * background, its pictures and video), in container units so the operator's
 * small preview and a 4K wall draw the same picture. Every surface works out
 * the pieces from the slide itself and is told only which one is on, so the
 * projector, the stream and the preview always agree.
 */
export function VLyricsStage({ state, look }: { state: LiveState; look: VLook }) {
  const t = state.theme;
  const pieces = piecesOf(state.sourceLines);
  if (!pieces.length) return null;
  const index = Math.min(Math.max(0, state.vlPiece ?? 0), pieces.length - 1);
  const p = pieces[index]!;
  const style = styleOf(look.pack, p, index);
  const color = t.textColor || "#ffffff";
  const accent = look.accent ?? color;
  const font = t.fontFamily || "var(--font-lyric)";
  const line = state.sourceLines[p.line] ?? "";
  const translation = state.translationLines[p.line] ?? "";
  const ownBackground = !t.background && !t.wordsOnly;
  // Keyed by the slide and the piece, so each new piece mounts fresh and
  // plays its entrance.
  const key = `${state.slideId ?? ""}|${state.sourceLines.join("/")}|${index}`;
  const instant = typeof window !== "undefined" && /[?&]instant=1\b/.test(window.location.hash);

  const own = look.pack === "build" || look.pack === "headline" || look.pack === "minimal";
  const props = { pieces, index, p, style, accent, color, line, translation, ownBackground, k: key, label: state.sectionLabel, look };
  // Your own touches (see VLook) work through classes and variables on the
  // root, so every style takes them the same way.
  const cls = [
    "vl-root",
    instant && "vl-instant",
    look.motion && look.motion !== "mix" && `vl-m-${look.motion}`,
    look.hideLead && "vl-nolead",
    look.asWritten && "vl-aw",
    look.heroColor && "vl-hc",
  ]
    .filter(Boolean)
    .join(" ");
  const vars = { ["--vl-color" as string]: color, ["--vl-size" as string]: String(look.size ?? 1), ["--vl-hero" as string]: look.heroColor ?? color };
  const ghost = look.ghost ?? look.pack === "layers";

  return (
    <div translate="no" className={cls} style={{ position: "absolute", inset: 0, containerType: "size", overflow: "hidden", fontFamily: font, color, pointerEvents: "none", ...vars }}>
      <style>{VL_CSS}</style>
      {ownBackground && <div className={`vl-bg vl-bg-${look.pack}`} />}
      {ghost && (
        <div key={`g${key}`} className="vl-ghost" style={{ WebkitTextStroke: `0.25cqh ${accent}` }}>
          {p.hero.slice(0, 4)}
        </div>
      )}
      {own ? (
        look.pack === "build" ? <BuildStage {...props} /> : look.pack === "headline" ? <HeadlineStage {...props} lines={state.sourceLines} /> : <MinimalStage {...props} />
      ) : (
        <>
          {look.showLine && <TopLine line={line} translation={translation} accent={accent} />}
          <div key={key} style={{ position: "absolute", inset: look.showLine ? "18cqh 5cqw 8cqh" : "8cqh 5cqw", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Piece piece={p} style={style} pack={look.pack} accent={accent} />
          </div>
        </>
      )}
    </div>
  );
}

/** The size that makes a word fill the width without running off it. */
function heroSize(word: string, maxCqh: number, narrow = 1): string {
  const em = Math.max(2, word.length) * 0.78 * narrow;
  return `min(${maxCqh}cqh, ${(88 / em).toFixed(2)}cqw)`;
}

function Piece({ piece, style, pack, accent }: { piece: VPiece; style: string; pack: VPack; accent: string }) {
  const hero = piece.hero;
  const lead = piece.lead;
  const leadStyle: React.CSSProperties =
    pack === "layers"
      ? { fontSize: "2.4cqw", letterSpacing: "0.45em", textTransform: "uppercase", fontWeight: 600, color: accent, animation: "vl-fade 500ms ease-out both" }
      : { fontSize: "3.6cqw", fontWeight: 700, fontStyle: "italic", color: accent, animation: "vl-fade 400ms ease-out both" };
  const heroBase: React.CSSProperties = { fontWeight: 900, lineHeight: 0.95, whiteSpace: "nowrap", letterSpacing: "-0.01em" };

  if (style === "echo") {
    const n = Math.min(3, piece.echo);
    return (
      <div style={{ textAlign: "center" }}>
        {lead && <div className="vl-lead" style={leadStyle}>{lead}</div>}
        {Array.from({ length: n }, (_, i) => {
          const outlined = pack === "layers" && i !== Math.floor(n / 2);
          return (
            <div
              key={i}
              className={outlined ? "vl-hero vl-outline" : "vl-hero"}
              style={{
                ...heroBase,
                fontSize: heroSize(hero, 64 / n, pack === "layers" ? 0.8 : 1),
                transform: pack === "bold" ? `translateX(${(i % 2 ? 1 : -1) * 4}%)` : pack === "layers" ? "scaleX(0.82)" : undefined,
                color: outlined ? "transparent" : undefined,
                WebkitTextStroke: outlined ? "0.25cqh var(--vl-color)" : undefined,
                animation: `vl-rise 520ms cubic-bezier(0.2,0.7,0.2,1) ${i * 180}ms both`,
              }}
            >
              {hero}
            </div>
          );
        })}
      </div>
    );
  }

  if (pack === "bold") {
    const anim =
      style === "slide"
        ? "vl-in-right 520ms cubic-bezier(0.2,0.7,0.2,1) both, vl-drift 7s linear 520ms both"
        : style === "wipe"
          ? "vl-wipe 650ms cubic-bezier(0.3,0.6,0.2,1) both"
          : style === "rise"
            ? "vl-rise 560ms cubic-bezier(0.2,0.7,0.2,1) both"
            : "vl-pop 480ms cubic-bezier(0.2,0.9,0.3,1.2) both";
    return (
      <div style={{ textAlign: "center" }}>
        {lead && style !== "stack" && <div className="vl-lead" style={leadStyle}>{lead}</div>}
        <div className="vl-hero" style={{ ...heroBase, fontSize: heroSize(hero, 40), animation: anim }}>{hero}</div>
        {lead && style === "stack" && <div className="vl-lead" style={{ ...leadStyle, marginTop: "1cqh" }}>{lead}</div>}
      </div>
    );
  }

  // Layers.
  const serif = style === "serif";
  const narrow = style === "condensed";
  const outline = style === "ghost";
  return (
    <div style={{ textAlign: "center" }}>
      {lead && <div className="vl-lead" style={{ ...leadStyle, marginBottom: "1.2cqh" }}>{lead}</div>}
      <div
        className={outline ? "vl-hero vl-outline" : "vl-hero"}
        style={{
          ...heroBase,
          fontFamily: serif ? 'Georgia, "Times New Roman", serif' : undefined,
          fontWeight: serif ? 700 : 900,
          fontSize: heroSize(hero, serif ? 30 : 38, narrow ? 0.8 : serif ? 1.05 : 1),
          transform: narrow ? "scaleX(0.8)" : undefined,
          color: outline ? "transparent" : undefined,
          WebkitTextStroke: outline ? "0.3cqh var(--vl-color)" : undefined,
          animation: style === "type" ? undefined : `vl-rise 560ms cubic-bezier(0.2,0.7,0.2,1) both`,
        }}
      >
        {style === "type"
          ? [...hero].map((ch, i) => (
              <span key={i} style={{ animation: `vl-fade 1ms steps(1,end) ${i * 70}ms both` }}>
                {ch}
              </span>
            ))
          : hero}
      </div>
    </div>
  );
}

type StageProps = {
  pieces: VPiece[];
  index: number;
  p: VPiece;
  style: string;
  accent: string;
  color: string;
  line: string;
  translation: string;
  ownBackground: boolean;
  k: string;
  label: string;
  look: VLook;
};

/** The words a piece is sung with: its small words, then the main word as many times as it is sung. */
const pieceWords = (q: VPiece) => [q.lead, ...Array.from({ length: q.echo }, () => q.hero)].filter(Boolean).join(" ");

function TopLine({ line, translation, accent, size = 2.6 }: { line: string; translation: string; accent: string; size?: number }) {
  return (
    <div style={{ position: "absolute", top: "5cqh", left: "8cqw", right: "8cqw", textAlign: "center", lineHeight: 1.2 }}>
      <div style={{ fontSize: `${size}cqw`, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", color: accent }}>{line}</div>
      {translation && <div style={{ fontSize: `${size * 0.65}cqw`, fontStyle: "italic", opacity: 0.8, marginTop: "0.6cqh" }}>{translation}</div>}
    </div>
  );
}

/**
 * Build: the line builds up as it is sung. Every piece sung so far stays on
 * screen, its main word big and its small words small, stacked down the
 * middle; the newest one zooms in. A word sung again and again scrolls across
 * in two rows going opposite ways.
 */
function BuildStage({ pieces, index, p, style, accent, line, translation, k, look }: StageProps) {
  const sung = pieces.filter((q, i) => q.line === p.line && i <= index);
  const inset = look.showLine ? "17cqh 5cqw 6cqh" : "6cqh 5cqw";
  if (style === "echo") {
    const word = `${p.hero}\u2002`.repeat(6);
    return (
      <>
        {look.showLine && <TopLine line={line} translation={translation} accent={accent} />}
        <div key={k} style={{ position: "absolute", inset, display: "flex", flexDirection: "column", justifyContent: "center", gap: "2cqh", fontWeight: 900, lineHeight: 1 }}>
          {[0, 1].map((r) => (
            <div key={r} className="vl-hero vl-still" style={{ whiteSpace: "nowrap", fontSize: "24cqh", animation: `${r ? "vl-marquee-r" : "vl-marquee"} 6s linear both, vl-fade 400ms ease-out both` }}>
              {word}
            </div>
          ))}
        </div>
      </>
    );
  }
  // Room for each row: the main words share the height, the small ones are a third of theirs.
  const rows = sung.reduce((n, q) => n + 1 + (q.lead ? 0.35 : 0), 0);
  const per = Math.min(34, 68 / Math.max(1, rows));
  return (
    <>
      {look.showLine && <TopLine line={line} translation={translation} accent={accent} />}
      <div style={{ position: "absolute", inset, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        {sung.map((q, i) => {
          const last = i === sung.length - 1;
          const hero = q.hero;
          const anim = !last ? undefined : style === "drop" ? "vl-drop 520ms cubic-bezier(0.2,0.7,0.2,1) both" : "vl-zoom 520ms cubic-bezier(0.2,0.7,0.2,1) both";
          return (
            <div key={`${k}|${i}`} className={last ? "vl-in" : undefined} style={{ animation: anim, lineHeight: 0.95 }}>
              {q.lead && (
                <div className="vl-lead" style={{ fontSize: `${(per * 0.32).toFixed(2)}cqh`, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: accent }}>{q.lead}</div>
              )}
              <div className="vl-hero vl-still" style={{ fontSize: heroSize(hero, per, 0.95), fontWeight: 900, whiteSpace: "nowrap", letterSpacing: "-0.01em" }}>{hero}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/**
 * Headline: the whole line in big letters. The words sung so far are lit,
 * the rest wait faintly, and the next line sits small underneath.
 */
function HeadlineStage({ pieces, index, p, accent, k, lines }: StageProps & { lines: string[] }) {
  const own = pieces.map((q, i) => ({ q, i })).filter(({ q }) => q.line === p.line);
  const text = own.map(({ q }) => pieceWords(q)).join(" ");
  const next = lines[p.line + 1] ?? "";
  // Two rows of capitals at most: about 0.62 of the size per letter.
  const size = `min(17cqh, ${(176 / Math.max(8, text.length * 0.62)).toFixed(2)}cqw)`;
  return (
    <div style={{ position: "absolute", inset: "8cqh 6cqw", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      <div className="vl-hero vl-still vl-headline" style={{ fontSize: size, fontWeight: 900, lineHeight: 1.02, letterSpacing: "-0.01em" }}>
        {own.map(({ q, i }, n) => (
          <span
            key={`${k}|${i}`}
            className={i === index ? "vl-in" : undefined}
            style={{
              opacity: i <= index ? 1 : 0.22,
              color: i === index ? accent : undefined,
              display: "inline-block",
              animation: i === index ? "vl-pop 420ms cubic-bezier(0.2,0.9,0.3,1.2) both" : undefined,
              transition: "opacity 300ms ease-out",
            }}
          >
            {pieceWords(q)}
            {n < own.length - 1 ? "\u00a0" : ""}
          </span>
        ))}
      </div>
      {next && <div style={{ marginTop: "3cqh", fontSize: "3.4cqw", fontWeight: 700, opacity: 0.85, textTransform: "uppercase", letterSpacing: "0.03em" }}>{next}</div>}
    </div>
  );
}

/**
 * Minimal: one quiet word in the middle, not too big, fading in; the line
 * small at the top and the part of the song (Chorus, Verse 2) in the corner.
 */
function MinimalStage({ p, accent, line, translation, k, label, look, style }: StageProps) {
  const hero = p.hero;
  const word = style === "echo" ? Array.from({ length: Math.min(3, p.echo) }, () => hero).join(" ") : hero;
  return (
    <>
      {look.showLine && <TopLine line={line} translation={translation} accent="currentColor" size={1.9} />}
      <div key={k} style={{ position: "absolute", inset: "20cqh 8cqw", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        {p.lead && <div className="vl-lead" style={{ fontSize: "2.2cqw", fontWeight: 400, letterSpacing: "0.3em", textTransform: "uppercase", opacity: 0.7, animation: "vl-fade 700ms ease-out both" }}>{p.lead}</div>}
        <div
          className="vl-hero"
          style={{
            fontSize: heroSize(word, 13, 1.15),
            fontWeight: 400,
            letterSpacing: "0.08em",
            color: accent,
            whiteSpace: "nowrap",
            animation: "vl-soft 900ms cubic-bezier(0.2,0.7,0.2,1) both",
          }}
        >
          {word}
        </div>
      </div>
      {label && (
        <div style={{ position: "absolute", right: "4cqw", bottom: "5cqh", fontSize: "1.6cqw", fontWeight: 600, letterSpacing: "0.2em", textTransform: "uppercase", opacity: 0.75 }}>
          {label} {"\u2193"}
        </div>
      )}
    </>
  );
}

const VL_CSS = `
@keyframes vl-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes vl-in-right { from { opacity: 0; transform: translateX(35%); } to { opacity: 1; transform: none; } }
@keyframes vl-drift { from { transform: none; } to { transform: translateX(-5%); } }
@keyframes vl-wipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
@keyframes vl-rise { from { opacity: 0; transform: translateY(30%); filter: blur(8px); } to { opacity: 1; filter: blur(0); } }
@keyframes vl-pop { 0% { opacity: 0; transform: scale(0.4); } 70% { opacity: 1; transform: scale(1.06); } 100% { transform: none; } }
@keyframes vl-ghost { from { transform: translate(-50%, -50%) translateX(6%); } to { transform: translate(-50%, -50%) translateX(-6%); } }
@keyframes vl-bg { from { background-position: 0% 50%; } to { background-position: 100% 50%; } }
.vl-ghost { position: absolute; left: 50%; top: 55%; font-size: 70cqh; font-weight: 900; line-height: 1; color: transparent; opacity: 0.22; white-space: nowrap; text-transform: uppercase; animation: vl-ghost 9s ease-in-out infinite alternate; }
.vl-bg { position: absolute; inset: 0; background-size: 300% 300%; animation: vl-bg 14s ease-in-out infinite alternate; }
.vl-bg-bold { background-image: radial-gradient(circle at 20% 30%, #ff2d55 0, transparent 35%), radial-gradient(circle at 80% 70%, #1e5bff 0, transparent 40%), radial-gradient(circle at 60% 20%, #8a2be2 0, transparent 35%), linear-gradient(135deg, #0b0630, #1a0b4a); }
.vl-bg-layers { background-image: linear-gradient(120deg, #2a0a5e, #6a1b9a 40%, #c2185b 75%, #4a148c); }
@keyframes vl-zoom { from { opacity: 0; transform: scale(1.35); filter: blur(10px); } to { opacity: 1; transform: none; filter: blur(0); } }
@keyframes vl-drop { from { opacity: 0; transform: translateY(-40%); } to { opacity: 1; transform: none; } }
@keyframes vl-soft { from { opacity: 0; transform: scale(0.94); letter-spacing: 0.02em; } to { opacity: 1; transform: none; } }
@keyframes vl-marquee { from { transform: translateX(0); } to { transform: translateX(-30%); } }
@keyframes vl-marquee-r { from { transform: translateX(-30%); } to { transform: translateX(0); } }
.vl-bg-build { background-image: radial-gradient(ellipse at 15% 80%, #ff6a00 0, transparent 40%), radial-gradient(ellipse at 85% 20%, #ff2d95 0, transparent 40%), radial-gradient(ellipse at 50% 50%, #3a1cff 0, transparent 60%), linear-gradient(120deg, #120a5a, #2b0f8a 50%, #8a0f6a); }
.vl-bg-headline { background-image: linear-gradient(160deg, #3b0f0f, #8c1d2c 45%, #2a0b1d); }
.vl-bg-minimal { background-image: radial-gradient(ellipse at 50% 55%, rgba(200,190,255,0.55) 0, transparent 22%), linear-gradient(170deg, transparent 40%, rgba(120,110,255,0.45) 50%, transparent 60%), linear-gradient(10deg, transparent 40%, rgba(255,200,170,0.35) 50%, transparent 60%), linear-gradient(180deg, #05051a, #0d0b3a 55%, #05051a); }
.vl-hero { text-transform: uppercase; zoom: var(--vl-size, 1); }
.vl-aw .vl-hero { text-transform: none; }
.vl-nolead .vl-lead { display: none; }
.vl-hc .vl-hero:not(.vl-outline), .vl-hc .vl-hero .vl-in { color: var(--vl-hero) !important; }
.vl-m-slide .vl-hero:not(.vl-still), .vl-m-slide .vl-in { animation: vl-in-right 520ms cubic-bezier(0.2,0.7,0.2,1) both !important; }
.vl-m-wipe .vl-hero:not(.vl-still), .vl-m-wipe .vl-in { animation: vl-wipe 650ms cubic-bezier(0.3,0.6,0.2,1) both !important; }
.vl-m-rise .vl-hero:not(.vl-still), .vl-m-rise .vl-in { animation: vl-rise 560ms cubic-bezier(0.2,0.7,0.2,1) both !important; }
.vl-m-pop .vl-hero:not(.vl-still), .vl-m-pop .vl-in { animation: vl-pop 480ms cubic-bezier(0.2,0.9,0.3,1.2) both !important; }
.vl-m-zoom .vl-hero:not(.vl-still), .vl-m-zoom .vl-in { animation: vl-zoom 520ms cubic-bezier(0.2,0.7,0.2,1) both !important; }
.vl-m-drop .vl-hero:not(.vl-still), .vl-m-drop .vl-in { animation: vl-drop 520ms cubic-bezier(0.2,0.7,0.2,1) both !important; }
.vl-m-soft .vl-hero:not(.vl-still), .vl-m-soft .vl-in { animation: vl-soft 900ms cubic-bezier(0.2,0.7,0.2,1) both !important; }
.vl-m-none .vl-hero, .vl-m-none .vl-hero *, .vl-m-none .vl-in, .vl-m-none .vl-lead { animation: none !important; }
.vl-instant *, .vl-instant { animation: none !important; }
/* No prefers-reduced-motion rule: this is the audience screen, and the motion is the look the operator chose (Motion: None turns it off). Following the operator computer's "animation effects" setting left the screens still on many church PCs. */
`;
