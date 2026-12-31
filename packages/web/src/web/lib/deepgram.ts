/**
 * The address of a Deepgram live transcription.
 *
 * nova-3 can be told which words to expect. Without that, Nigerian and other
 * accented English loses exactly the words auto-follow lives on: "Galatians"
 * comes back as "Colatians", "verse thirteen" as "verse thirty".
 */
const NUMBER_TERMS = [
  "chapter", "verse", "verse thirteen", "verse fourteen", "verse fifteen", "verse sixteen",
  "verse seventeen", "verse eighteen", "verse nineteen", "thirteen", "fourteen", "fifteen",
];

/** Deepgram takes up to 100 hints; the Bible's book names and these numbers come to fewer. */
export function deepgramHints(model: string, bookNames?: string[]): string[] {
  if (!model.startsWith("nova-3") || !bookNames?.length) return [];
  // "1 Corinthians" and "2 Corinthians" are one word to listen for.
  const books = bookNames.map((n) => n.replace(/^\d\s+/, "").replace(/(^|\s)(?!of\b)\p{L}/gu, (c) => c.toUpperCase()));
  return [...new Set([...books, ...NUMBER_TERMS])].slice(0, 100);
}

export function deepgramUrl(cfg: { model: string; language?: string }, bookNames?: string[]): string {
  const q = new URLSearchParams({ model: cfg.model });
  if (cfg.language) q.set("language", cfg.language);
  q.set("smart_format", "true");
  q.set("interim_results", "true");
  // The hints are English words, so they are sent only where English is spoken.
  if (cfg.language === "en" || cfg.language === "multi") for (const t of deepgramHints(cfg.model, bookNames)) q.append("keyterm", t);
  return `wss://api.deepgram.com/v1/listen?${q}`;
}

/** How long to wait before listening again after the line dropped: 0.5 s, doubling to 8 s. */
export const redialDelay = (tries: number): number => Math.min(8000, 500 * 2 ** tries);

/**
 * What speech is sent at. The browser's own choice is about 115 kbps, which a
 * weak uplink cannot carry; recognition is as good at this.
 */
export const SPEECH_BITRATE = 48_000;

/**
 * Whether sound is queueing up faster than the internet takes it. The queue
 * never empties by itself while somebody is talking, so every word after it
 * arrives late. Four seconds' worth is too late to follow.
 */
export const uploadBehind = (queuedBytes: number): boolean => queuedBytes > (SPEECH_BITRATE / 8) * 4;
