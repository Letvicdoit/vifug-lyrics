/**
 * Stage-display publishing (operator -> worship team screen).
 *
 * The operator mirrors the CURRENT live slide, the NEXT-up slide and any
 * service notes to the server, which fans it out over SSE to /#/stage. Runs on
 * a separate device on the LAN so it can't use BroadcastChannel.
 */
import type { StageSlide } from "./stage";

export type StageDisplayPayload = {
  status: "idle" | "live" | "blank" | "clear";
  current: {
    lines: string[];
    caption: string;
    title: string;
    index: number;
    count: number;
  } | null;
  next: { lines: string[]; caption: string } | null;
  notes: string;
  mode: "lyrics" | "bible";
  rev: number;
};

/**
 * Nothing live yet. Exported because the operator's preview of this screen
 * needs the same starting point the stage monitor has, or the two disagree
 * before the first slide of the service.
 */
/**
 * The parts of the stage display that can be switched off.
 *
 * Not every platform wants the same monitor. A preacher reading Scripture
 * wants the words as big as they will go and nothing else; a worship team
 * wants the next line and the key written in the notes; a host running to
 * time wants the clock above all. Rather than guess, each part comes off on
 * its own - and with the whole header or the whole footer gone, the words
 * simply take the room back.
 */
export type StagePart = "reference" | "clock" | "counter" | "next" | "notes";

export const STAGE_PARTS: { id: StagePart; label: string; hint: string }[] = [
  { id: "reference", label: "Song title and reference", hint: "Top left: what is on screen now." },
  { id: "clock", label: "Clock", hint: "Top right. The one thing most platforms ask for." },
  { id: "counter", label: "Slide counter", hint: "“Slide 3 / 10”, under the clock." },
  { id: "next", label: "Next slide", hint: "Bottom left. Some teams find it distracting." },
  { id: "notes", label: "Notes", hint: "Bottom right: what you type above." },
];

/** Absent means shown: a church that has never opened these settings sees all of it. */
export function stageShows(
  parts: Partial<Record<StagePart, boolean>> | null | undefined,
  id: StagePart,
): boolean {
  return parts?.[id] !== false;
}

export const STAGE_IDLE: StageDisplayPayload = {
  status: "idle",
  current: null,
  next: null,
  notes: "",
  mode: "lyrics",
  rev: 0,
};

let rev = 0;

function slideToBrief(s: StageSlide | null) {
  if (!s) return null;
  return {
    lines: s.sourceLines,
    caption: s.caption,
    title: s.title,
    index: s.slideIndex,
    count: s.slideCount,
  };
}

export function publishStageDisplay(input: {
  status: StageDisplayPayload["status"];
  current: StageSlide | null;
  next: StageSlide | null;
  notes: string;
  mode: "lyrics" | "bible";
}): StageDisplayPayload {
  rev += 1;
  const payload: StageDisplayPayload = {
    status: input.status,
    current: slideToBrief(input.current),
    next: input.next
      ? { lines: input.next.sourceLines, caption: input.next.caption }
      : null,
    notes: input.notes,
    mode: input.mode,
    rev,
  };
  try {
    fetch("/api/stage/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
  // Handed back so the operator's own preview of the stage monitor can render
  // the very thing that was sent, rather than deriving it a second time and
  // quietly disagreeing with the screen it claims to be showing.
  return payload;
}
