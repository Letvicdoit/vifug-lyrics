/**
 * Turning a sentence ("when the pastor says building fund, show the building
 * flyer for 30 seconds") into an autopilot rule, with Claude.
 *
 * The model is given the operator's own pictures, songs and presentations by
 * name and id and asked for one JSON rule. What comes back is checked here
 * before it reaches the app: only known trigger and action kinds, only ids
 * that are really in the library, numbers inside sensible bounds. Anything
 * else is dropped, so a confused answer makes a smaller rule, never a broken one.
 */

export type Named = { id: string; name: string };
export type RuleLists = { media: Named[]; songs: Named[]; decks: Named[] };

export function rulePrompt(text: string, lists: RuleLists): string {
  const list = (xs: Named[]) => xs.map((x) => `${x.id}\t${x.name}`).join("\n") || "(none)";
  return `You turn a church media operator's instruction into one automation rule for presentation software.

Instruction: ${JSON.stringify(text)}

Answer with only a JSON object, no other text:
{"name": short name, "when": TRIGGER, "then": [ACTION, ...], "once"?: true, "cooldown"?: seconds}

TRIGGER is one of:
{"kind":"phrase","phrases":[2-4 short lowercase phrases someone would say, including the obvious variants]}
{"kind":"scripture-start"}  a Bible passage goes on screen
{"kind":"scripture-end"}    the Bible reading is finished
{"kind":"song-start"} | {"kind":"song-end"}
{"kind":"silence","seconds":N}
{"kind":"time","at":"HH:MM","days"?:[0-6, 0=Sunday]}

ACTION is one of:
{"kind":"media","mediaId":ID,"seconds"?:N}   a picture, video or flyer from MEDIA; seconds = how long before it goes away
{"kind":"song","songId":ID}                  from SONGS
{"kind":"deck","deckId":ID,"slide"?:N}       a presentation from DECKS
{"kind":"verse","ref":"John 3:16-18"}
{"kind":"next-slide"} | {"kind":"clear"} | {"kind":"blank"} | {"kind":"camera-off"}
{"kind":"timer","minutes":N,"label"?:text}
{"kind":"stream","on":true|false} | {"kind":"record","on":true|false}

Use only ids from these lists; pick the closest name. If nothing fits, leave that action out.
MEDIA:
${list(lists.media)}
SONGS:
${list(lists.songs)}
DECKS:
${list(lists.decks)}`;
}

const clampNum = (v: unknown, lo: number, hi: number): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : undefined;
};

/** The first JSON object in the model's answer, checked against the library. Null when there is no usable rule. */
export function ruleFromAnswer(answer: string, lists: RuleLists): Record<string, unknown> | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return null;
  }
  const w = (raw.when ?? {}) as Record<string, unknown>;
  let when: Record<string, unknown> | null = null;
  switch (w.kind) {
    case "phrase": {
      const phrases = (Array.isArray(w.phrases) ? w.phrases : []).filter((p): p is string => typeof p === "string" && p.trim().length > 0).map((p) => p.trim().toLowerCase().slice(0, 60)).slice(0, 8);
      if (phrases.length) when = { kind: "phrase", phrases };
      break;
    }
    case "scripture-start": case "scripture-end": case "song-start": case "song-end":
      when = { kind: w.kind };
      break;
    case "silence":
      when = { kind: "silence", seconds: clampNum(w.seconds, 5, 3600) ?? 30 };
      break;
    case "time": {
      const m = typeof w.at === "string" ? /^(\d{1,2}):(\d{2})$/.exec(w.at.trim()) : null;
      if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
        const days = (Array.isArray(w.days) ? w.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
        when = { kind: "time", at: `${m[1]!.padStart(2, "0")}:${m[2]}`, ...(days.length ? { days } : {}) };
      }
      break;
    }
  }
  if (!when) return null;

  const byId = (xs: Named[], id: unknown) => (typeof id === "string" ? xs.find((x) => x.id === id) : undefined);
  const then: Record<string, unknown>[] = [];
  for (const a of Array.isArray(raw.then) ? (raw.then as Record<string, unknown>[]) : []) {
    if (!a || typeof a !== "object") continue;
    switch (a.kind) {
      case "media": {
        const m = byId(lists.media, a.mediaId);
        const seconds = clampNum(a.seconds, 1, 3600);
        if (m) then.push({ kind: "media", mediaId: m.id, name: m.name, ...(seconds ? { seconds } : {}) });
        break;
      }
      case "song": {
        const s = byId(lists.songs, a.songId);
        if (s) then.push({ kind: "song", songId: s.id, title: s.name });
        break;
      }
      case "deck": {
        const d = byId(lists.decks, a.deckId);
        const slide = clampNum(a.slide, 1, 999);
        if (d) then.push({ kind: "deck", deckId: d.id, title: d.name, ...(slide && slide > 1 ? { slide } : {}) });
        break;
      }
      case "verse":
        if (typeof a.ref === "string" && /\d/.test(a.ref)) then.push({ kind: "verse", ref: a.ref.trim().slice(0, 60) });
        break;
      case "next-slide": case "clear": case "blank": case "camera-off":
        then.push({ kind: a.kind });
        break;
      case "timer":
        then.push({ kind: "timer", minutes: clampNum(a.minutes, 1, 599) ?? 5, ...(typeof a.label === "string" && a.label.trim() ? { label: a.label.trim().slice(0, 40) } : {}) });
        break;
      case "stream": case "record":
        then.push({ kind: a.kind, on: a.on !== false });
        break;
    }
  }
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : "";
  const cooldown = clampNum(raw.cooldown, 0, 3600);
  return { name: name || undefined, enabled: true, when, then, ...(raw.once === true ? { once: true } : {}), ...(cooldown !== undefined ? { cooldown } : {}) };
}
