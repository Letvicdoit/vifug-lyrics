import { TITLE_SAFE } from "../lib/margin-guide";

type Edges = { top: number; right: number; bottom: number; left: number };

/**
 * The lines an operator sets a margin against: a red box where the words stop,
 * and an amber dashed box at the broadcast title-safe edge. Drawn over a
 * picture of the screen and never receives the pointer. Edges are percentages
 * of the side each sits on, the same way the slide applies them.
 */
export function SafeAreaLines({ edges, labels = true }: { edges: Edges; labels?: boolean }) {
  const tag = (color: string): React.CSSProperties => ({
    position: "absolute",
    fontSize: 10,
    lineHeight: 1,
    fontWeight: 600,
    color,
    background: "rgba(0,0,0,0.55)",
    padding: "1px 3px",
    borderRadius: 2,
  });
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 40 }}>
      <div
        style={{
          position: "absolute",
          inset: `${TITLE_SAFE}%`,
          border: "1px dashed #fbbf24",
        }}
      >
        {labels && <span style={{ ...tag("#fbbf24"), right: 2, bottom: 2 }}>Title safe</span>}
      </div>
      <div
        style={{
          position: "absolute",
          top: `${edges.top}%`,
          right: `${edges.right}%`,
          bottom: `${edges.bottom}%`,
          left: `${edges.left}%`,
          border: "2px solid #ef4444",
        }}
      >
        {labels && <span style={{ ...tag("#f87171"), left: 2, top: 2 }}>Words stop here</span>}
      </div>
    </div>
  );
}
