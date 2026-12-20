/**
 * Puts every word of the operator screens into the app's language.
 *
 * The app is written in English. Rather than wrap each of its few thousand
 * strings in a call, this watches the page and swaps English text for its
 * translation as React draws it, the way a browser's own page translator does,
 * but from Vifug's own dictionaries and without sending anything anywhere.
 *
 * - The dictionaries are i18next resources: per language, English text → its
 *   translation. i18n/<lang>.json holds the machine translations of every
 *   string tools/i18n-extract.ts finds in the source (made with the OPUS-MT
 *   models, see tools/i18n-translate.md); lib/i18n-messages.ts holds the ones
 *   written by hand, which win over them.
 * - A sentence that runs through inline elements is looked up whole, the
 *   elements numbered: "Click <0>Save</0> to keep it." Values drawn in from
 *   code are numbered places: "{0} songs" matches "12 songs".
 * - What people typed or chose (slides, lyrics, Bible text, song titles) is
 *   never touched: anything inside translate="no" is skipped, as are text boxes.
 * - Only text nodes and attribute values change; no element is added, moved or
 *   removed, so React keeps working on the same nodes. When React writes new
 *   English into a node, it is translated again; switching back to English puts
 *   every original back.
 */
import i18next from "i18next";
import { MESSAGES } from "./i18n-messages";
import type { UiLang } from "./i18n";

/** Inline elements a sentence runs through. */
const INLINE = new Set(["B", "STRONG", "EM", "I", "U", "KBD", "CODE", "A", "SPAN", "SMALL", "MARK", "ABBR", "BR"]);
/** Inline elements kept as they are, words and all: a key cap, a command. */
const ATOMIC = new Set(["BR", "KBD", "CODE"]);
const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "SVG", "CANVAS", "VIDEO", "AUDIO", "IFRAME", "NOSCRIPT", "TEMPLATE"]);

const loaders: Record<string, () => Promise<{ default: Record<string, string> }>> = {
  fr: () => import("../i18n/fr.json"),
  es: () => import("../i18n/es.json"),
  pt: () => import("../i18n/pt.json"),
  de: () => import("../i18n/de.json"),
  sw: () => import("../i18n/sw.json"),
};

let ready: Promise<unknown> | null = null;
function init() {
  ready ??= i18next.init({
    lng: "en",
    fallbackLng: false,
    resources: {},
    keySeparator: false,
    nsSeparator: false,
    returnNull: false,
    returnEmptyString: false,
    interpolation: { prefix: "{", suffix: "}", escapeValue: false },
  });
  return ready;
}

/* ---------------- patterns: "{0} songs" ---------------- */

type Pattern = { key: string; re: RegExp };
const patternsFor = new Map<string, { byHead: Map<string, Pattern[]>; open: Pattern[] }>();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const HEAD = 3;

function buildPatterns(lang: string) {
  const byHead = new Map<string, Pattern[]>();
  const open: Pattern[] = [];
  const res = i18next.getResourceBundle(lang, "translation") as Record<string, string> | undefined;
  for (const key of Object.keys(res ?? {})) {
    if (!/\{\d+\}/.test(key)) continue;
    const parts = key.split(/(\{\d+\})/);
    const re = new RegExp("^" + parts.map((p) => (/^\{\d+\}$/.test(p) ? "(.+?)" : escapeRe(p))).join("") + "$", "s");
    const p = { key, re };
    const head = parts[0]!;
    if (head.length >= HEAD) {
      const h = head.slice(0, HEAD);
      if (!byHead.has(h)) byHead.set(h, []);
      byHead.get(h)!.push(p);
    } else open.push(p);
  }
  patternsFor.set(lang, { byHead, open });
}

/** The translation of a piece of English, or null when there is none. */
export function lookup(text: string, lang: string): string | null {
  if (!i18next.hasResourceBundle(lang, "translation")) return null;
  if (i18next.exists(text, { lng: lang })) return i18next.t(text, { lng: lang });
  const pats = patternsFor.get(lang);
  if (!pats) return null;
  const tries = [...(pats.byHead.get(text.slice(0, HEAD)) ?? []), ...pats.open];
  for (const p of tries) {
    const m = p.re.exec(text);
    if (!m) continue;
    // A value that is itself a placeholder-free phrase we know is translated too.
    const vars: Record<string, string> = {};
    const names = p.key.match(/\{\d+\}/g)!;
    names.forEach((n, i) => {
      const v = m[i + 1]!;
      const known = /[A-Za-z]{3}/.test(v) && i18next.exists(v, { lng: lang }) ? i18next.t(v, { lng: lang }) : v;
      vars[n.slice(1, -1)] = known;
    });
    return i18next.t(p.key, { lng: lang, ...vars });
  }
  return null;
}

/* ---------------- what is on the page, and what it was in English ---------------- */

const texts = new WeakMap<Text, { orig: string; shown: string }>();
const attrs = new WeakMap<Element, Map<string, { orig: string; shown: string }>>();

/** The English a text node holds: its original, unless React has since written something new. */
function english(node: Text): string {
  const s = texts.get(node);
  return s && node.data === s.shown ? s.orig : node.data;
}

function show(node: Text, value: string, orig: string) {
  if (node.data !== value) node.data = value;
  texts.set(node, { orig, shown: value });
}

function restoreText(node: Text) {
  const s = texts.get(node);
  if (s && node.data === s.shown) node.data = s.orig;
  texts.delete(node);
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

function skipped(el: Element): boolean {
  if (SKIP.has(el.tagName.toUpperCase())) return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return !!el.closest('[translate="no"], [data-no-translate], [contenteditable="true"]');
}

/** One text node on its own: "Settings", or "  12 songs " keeping its spaces. */
function translateText(node: Text, lang: string) {
  const orig = english(node);
  const key = norm(orig);
  if (!key || !/[A-Za-z]/.test(key)) {
    if (texts.has(node) && node.data !== orig) show(node, orig, orig);
    return;
  }
  const out = lookup(key, lang);
  if (out == null) {
    if (texts.get(node)?.shown === node.data) show(node, orig, orig);
    return;
  }
  const lead = /^\s*/.exec(orig)![0];
  const trail = /\s*$/.exec(orig)![0];
  show(node, lead + out + trail, orig);
}

/**
 * An element whose children are text and simple inline elements, read as one
 * sentence: its key and the text nodes in each gap between the elements.
 */
function phrase(el: Element): { key: string; slots: Text[][]; inner: Element[] } | null {
  let key = "";
  const slots: Text[][] = [[]];
  const inner: Element[] = [];
  for (const c of el.childNodes) {
    if (c.nodeType === Node.TEXT_NODE) {
      key += english(c as Text);
      slots[slots.length - 1]!.push(c as Text);
    } else if (c.nodeType === Node.ELEMENT_NODE) {
      const e = c as Element;
      if (!INLINE.has(e.tagName.toUpperCase()) || e.getAttribute("translate") === "no") return null;
      const n = inner.length;
      if (ATOMIC.has(e.tagName.toUpperCase())) key += `<${n}/>`;
      else {
        let t = "";
        for (const g of e.childNodes) {
          if (g.nodeType !== Node.TEXT_NODE) return null;
          t += english(g as Text);
        }
        key += `<${n}>${t}</${n}>`;
      }
      inner.push(e);
      slots.push([]);
    } else if (c.nodeType !== Node.COMMENT_NODE) return null;
  }
  return { key: norm(key), slots, inner };
}

/** A sentence has words of its own between its elements; a row of links does not. */
const isSentence = (p: NonNullable<ReturnType<typeof phrase>>) =>
  (p.inner.length > 0 || p.slots[0]!.length > 1) && p.slots.some((ns) => ns.some((n) => /[A-Za-z]/.test(english(n))));

/** Write a translated sentence back into the same nodes; false when its shape does not fit. */
function writePhrase(p: NonNullable<ReturnType<typeof phrase>>, out: string): boolean {
  const parts = out.split(/(<\d+\/>|<\d+>[\s\S]*?<\/\d+>)/);
  const gaps: string[] = [""];
  const insides: string[] = [];
  let next = 0;
  for (const part of parts) {
    const m = /^<(\d+)(?:\/>|>([\s\S]*?)<\/\d+>)$/.exec(part);
    if (m) {
      if (Number(m[1]) !== next) return false; // the translation moved the elements round
      insides.push(m[2] ?? "");
      gaps.push("");
      next++;
    } else gaps[gaps.length - 1] += part;
  }
  if (next !== p.inner.length) return false;
  // Words in a gap with no text node of its own go to a neighbour's.
  for (let i = 0; i < gaps.length; i++) {
    if (!p.slots[i]!.length && gaps[i]!.trim()) {
      const to = p.slots[i - 1]?.length ? i - 1 : p.slots[i + 1]?.length ? i + 1 : -1;
      if (to < 0) return false;
      gaps[to] = to < i ? gaps[to] + " " + gaps[i] : gaps[i] + " " + gaps[to];
      gaps[i] = "";
    }
  }
  p.slots.forEach((nodes, i) => {
    nodes.forEach((n, j) => {
      const orig = english(n);
      const lead = j === 0 ? /^\s*/.exec(orig)![0] : "";
      const trail = j === nodes.length - 1 ? /\s*$/.exec(orig)![0] : "";
      const g = gaps[i]!.trim();
      show(n, j === 0 ? (g ? lead + g + trail : orig.trim() ? trail : orig) : "", orig);
    });
  });
  p.inner.forEach((e, i) => {
    if (ATOMIC.has(e.tagName.toUpperCase())) return;
    const t = e.firstChild as Text | null;
    if (!t || t.nodeType !== Node.TEXT_NODE) return;
    const orig = english(t);
    show(t, insides[i] ?? orig, orig);
    for (let s = t.nextSibling; s; s = s.nextSibling) if (s.nodeType === Node.TEXT_NODE) show(s as Text, "", english(s as Text));
  });
  return true;
}

function translateAttrs(el: Element, lang: string) {
  for (const a of ATTRS) {
    const cur = el.getAttribute(a);
    if (cur == null) continue;
    let m = attrs.get(el);
    const s = m?.get(a);
    const orig = s && cur === s.shown ? s.orig : cur;
    const out = /[A-Za-z]/.test(orig) ? lookup(norm(orig), lang) : null;
    const value = out ?? orig;
    if (cur !== value) el.setAttribute(a, value);
    if (!m) {
      m = new Map();
      attrs.set(el, m);
    }
    m.set(a, { orig, shown: value });
  }
}

/** Translate everything under `root`. */
function walk(root: Node, lang: string) {
  if (root.nodeType === Node.TEXT_NODE) {
    const parent = root.parentElement;
    if (parent && !skipped(parent)) unit(parent, lang);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  const el = root as Element;
  if (root.nodeType === Node.ELEMENT_NODE && skipped(el)) return;
  if (root.nodeType === Node.ELEMENT_NODE) unit(el, lang);
}

/** One element: as a sentence when it is one, else its own text nodes, then its children. */
function unit(el: Element, lang: string, fromParent = false) {
  if (el.getAttribute("translate") === "no" || el.hasAttribute("data-no-translate")) return;
  const tag = el.tagName.toUpperCase();
  if (SKIP.has(tag)) {
    if (tag === "INPUT" || tag === "TEXTAREA") translateAttrs(el, lang); // a placeholder, not what was typed
    return;
  }
  translateAttrs(el, lang);
  // A text node inside an inline element is part of its parent's sentence.
  if (!fromParent && INLINE.has(el.tagName.toUpperCase()) && el.parentElement && !skipped(el.parentElement)) {
    const pp = phrase(el.parentElement);
    if (pp && pp.inner.length) return unit(el.parentElement, lang);
  }
  const p = phrase(el);
  if (p && isSentence(p)) {
    const out = p.key && /[A-Za-z]/.test(p.key) ? lookup(p.key, lang) : null;
    if (out != null && writePhrase(p, out)) return;
  }
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeType === Node.TEXT_NODE) translateText(c as Text, lang);
    else if (c.nodeType === Node.ELEMENT_NODE) {
      const e = c as Element;
      if ((e as HTMLElement).isContentEditable) continue;
      unit(e, lang, true);
    }
  }
}

/** Put back the English everywhere on the page. */
function restoreAll() {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n: Node | null = w.currentNode; n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) restoreText(n as Text);
    else {
      const el = n as Element;
      const m = attrs.get(el);
      if (!m) continue;
      for (const [a, s] of m) if (el.getAttribute(a) === s.shown && s.orig !== s.shown) el.setAttribute(a, s.orig);
      attrs.delete(el);
    }
  }
}

/* ---------------- running it ---------------- */

let observer: MutationObserver | null = null;
let active: string = "en";
let generation = 0;

/** Pages that draw slides for the room, which stay exactly as typed. */
export function isOutputRoute(): boolean {
  const route = (location.hash.replace(/^#/, "") || location.pathname).split(/[?#]/)[0]!;
  return /^\/(projector|stream|broadcast|stage|cast|multiview)\b/.test(route);
}

/** Load a language's dictionaries: the machine translations, then the hand-written ones on top. */
export async function loadLanguage(lang: UiLang): Promise<void> {
  await init();
  if (lang === "en" || i18next.hasResourceBundle(lang, "translation")) return;
  const mt = (await loaders[lang]?.())?.default ?? {};
  i18next.addResourceBundle(lang, "translation", { ...mt, ...(MESSAGES[lang] ?? {}) }, true, true);
  buildPatterns(lang);
}

/** Put the page into `lang`, and keep it there as it changes. English undoes it all. */
export async function translatePage(lang: UiLang): Promise<void> {
  const gen = ++generation;
  if (typeof document === "undefined" || isOutputRoute()) return;
  if (lang !== "en") await loadLanguage(lang);
  if (gen !== generation) return;
  observer?.disconnect();
  observer = null;
  restoreAll();
  active = lang;
  if (lang === "en") return;
  walk(document.body, lang);
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") walk(r.target, active);
      else if (r.type === "attributes") {
        const el = r.target as Element;
        if (!skipped(el)) translateAttrs(el, active);
      } else {
        if (r.target.nodeType === Node.ELEMENT_NODE && !skipped(r.target as Element) && r.addedNodes.length) {
          // New text in a sentence changes the whole sentence.
          const t = r.target as Element;
          const p = phrase(t);
          if (p && isSentence(p)) unit(t, active);
          else r.addedNodes.forEach((n) => walk(n, active));
        }
      }
    }
    observer?.takeRecords(); // our own writes
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
}

/** For tests and the coverage check. */
export const _internal = { phrase, writePhrase, english, norm, buildPatterns, i18next };
