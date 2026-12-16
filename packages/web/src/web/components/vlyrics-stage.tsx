import type { LiveState } from "../lib/live-bus";
import { piecesOf, styleOf, type VLook, type VPiece } from "../lib/vlyrics";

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

  return (
    <div
      className={`vl-root${instant ? " vl-instant" : ""}`}
      style={{ position: "absolute", inset: 0, containerType: "size", overflow: "hidden", fontFamily: font, color, pointerEvents: "none" }}
    >
      <style>{VL_CSS}</style>
      {ownBackground && <div className={`vl-bg vl-bg-${look.pack}`} />}
      {look.pack === "layers" && (
        <div key={`g${key}`} className="vl-ghost" style={{ WebkitTextStroke: `0.25cqh ${accent}` }}>
          {p.hero.slice(0, 4)}
        </div>
      )}
      {look.showLine && (
        <div style={{ position: "absolute", top: "5cqh", left: "8cqw", right: "8cqw", textAlign: "center", lineHeight: 1.2 }}>
          <div style={{ fontSize: "2.6cqw", fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", color: accent }}>{line}</div>
          {translation && <div style={{ fontSize: "1.7cqw", fontStyle: "italic", opacity: 0.8, marginTop: "0.6cqh" }}>{translation}</div>}
        </div>
      )}
      <div key={key} style={{ position: "absolute", inset: look.showLine ? "18cqh 5cqw 8cqh" : "8cqh 5cqw", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Piece piece={p} style={style} pack={look.pack} accent={accent} />
      </div>
    </div>
  );
}

/** The size that makes a word fill the width without running off it. */
function heroSize(word: string, maxCqh: number, narrow = 1): string {
  const em = Math.max(2, word.length) * 0.78 * narrow;
  return `min(${maxCqh}cqh, ${(88 / em).toFixed(2)}cqw)`;
}

function Piece({ piece, style, pack, accent }: { piece: VPiece; style: string; pack: "bold" | "layers"; accent: string }) {
  const hero = piece.hero.toUpperCase();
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
        {lead && <div style={leadStyle}>{lead}</div>}
        {Array.from({ length: n }, (_, i) => {
          const outlined = pack === "layers" && i !== Math.floor(n / 2);
          return (
            <div
              key={i}
              style={{
                ...heroBase,
                fontSize: heroSize(hero, 64 / n, pack === "layers" ? 0.8 : 1),
                transform: pack === "bold" ? `translateX(${(i % 2 ? 1 : -1) * 4}%)` : pack === "layers" ? "scaleX(0.82)" : undefined,
                color: outlined ? "transparent" : undefined,
                WebkitTextStroke: outlined ? `0.25cqh currentColor` : undefined,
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
        {lead && style !== "stack" && <div style={leadStyle}>{lead}</div>}
        <div style={{ ...heroBase, fontSize: heroSize(hero, 40), animation: anim }}>{hero}</div>
        {lead && style === "stack" && <div style={{ ...leadStyle, marginTop: "1cqh" }}>{lead}</div>}
      </div>
    );
  }

  // Layers.
  const serif = style === "serif";
  const narrow = style === "condensed";
  const outline = style === "ghost";
  return (
    <div style={{ textAlign: "center" }}>
      {lead && <div style={{ ...leadStyle, marginBottom: "1.2cqh" }}>{lead}</div>}
      <div
        style={{
          ...heroBase,
          fontFamily: serif ? 'Georgia, "Times New Roman", serif' : undefined,
          fontWeight: serif ? 700 : 900,
          fontSize: heroSize(hero, serif ? 30 : 38, narrow ? 0.8 : serif ? 1.05 : 1),
          transform: narrow ? "scaleX(0.8)" : undefined,
          color: outline ? "transparent" : undefined,
          WebkitTextStroke: outline ? "0.3cqh currentColor" : undefined,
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
.vl-instant *, .vl-instant { animation: none !important; }
@media (prefers-reduced-motion: reduce) { .vl-root * { animation-duration: 1ms !important; animation-iteration-count: 1 !important; } }
`;
