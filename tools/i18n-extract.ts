/**
 * Collect every piece of English the app shows, for translation.
 *
 *   bun tools/i18n-extract.ts
 *
 * Reads the web app's source with the TypeScript parser and writes
 * packages/web/src/web/i18n/strings.json: the text inside JSX, the words in
 * attributes people read (title, placeholder, aria-label, alt...) and string
 * literals that read as words. A template literal becomes a pattern with
 * numbered places: `Live: ${name}` → "Live: {0}". The translations live beside
 * it in <lang>.json (see tools/i18n-translate.mjs), and lib/dom-translate.ts
 * applies them to the page.
 */
import ts from "typescript";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { Glob } from "bun";

const ROOT = path.resolve(import.meta.dir, "../packages/web/src/web");
const OUT = path.join(ROOT, "i18n/strings.json");

const ATTRS = new Set([
  "title", "placeholder", "aria-label", "alt", "label", "hint", "description", "caption", "heading",
  "subtitle", "empty", "emptyText", "tooltip", "text", "name", "help", "note", "message", "confirmLabel", "cancelLabel",
]);

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018",
  rsquo: "\u2019", laquo: "\u00ab", raquo: "\u00bb", lsaquo: "\u2039", rsaquo: "\u203a", mdash: "\u2014", ndash: "\u2013",
  hellip: "\u2026", middot: "\u00b7", times: "\u00d7", larr: "\u2190", rarr: "\u2192", uarr: "\u2191", darr: "\u2193",
  copy: "\u00a9", bull: "\u2022", deg: "\u00b0", check: "\u2713", trade: "\u2122", reg: "\u00ae", thinsp: " ", ensp: " ", emsp: " ",
};
/** JSX text as the page shows it: entities decoded. */
export const decode = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(parseInt(e[1] === "x" || e[1] === "X" ? e.slice(2) : e.slice(1), e[1] === "x" || e[1] === "X" ? 16 : 10)) : ENTITIES[e] ?? m);

/** Inline elements a sentence can run through; their words are translated with the sentence. */
/** Inline elements kept as they are, words and all: a key cap, a command. */
export const ATOMIC = new Set(["kbd", "code", "Kbd"]);
export const INLINE = new Set(["b", "strong", "em", "i", "u", "kbd", "code", "a", "span", "small", "mark", "abbr", "br", "Kbd"]);

/** Words a person reads, not an id, a class list, a path or a colour. */
export function looksLikeWords(s: string, loose = false): boolean {
  if (!/[A-Za-z]{2}/.test(s)) return false;
  if (/\d(?:px|rem|em|vh|vw|ms|deg)\b|rgba?\(|hsla?\(|#[0-9a-f]{3,8}\b|\bcubic-bezier\b|\btranslate[XY]?\(/i.test(s)) return false; // css values
  if (/\(\?[:!=]|\\[bdswn]|^\(?[\w-]+:\s?[\w-]+\)?$|\b(?:sans-serif|monospace|system-ui)\b|^[\w-]+\([^)]*\)$/.test(s)) return false; // regexes, media queries, font stacks, css functions
  if (/:\/\/|^#|^\.|^\/|var\(--|\bpx\b|^[\w-]+\.(png|jpg|svg|mp4|json|js|ts|css|html)$|^\w+\/\w|[{}]\s*$|=>|\(\)|\[\]|&&|\|\|/.test(s)) return false;
  if (/^(?:[a-z0-9]+[-_:.]?)+$/.test(s) && !loose) return false; // ids, keys, kebab/camel names
  if (/^[a-z]+[A-Z]\w*$/.test(s)) return false; // camelCase
  if (/^[A-Z0-9_]+$/.test(s) && s.length > 1 && !/^[A-Z]{2,}( [A-Z]+)*$/.test(s)) return false;
  if (/^(?:[a-z-]+:[^ ]+ ?)+$/.test(s) || /\b(?:bg|text|border|flex|grid|rounded|px|py|mt|mb|w|h)-[\w[\]/.-]+/.test(s)) return false; // class lists
  return true;
}

function templateKey(node: ts.TemplateExpression): string {
  let out = node.head.text;
  node.templateSpans.forEach((sp, i) => (out += `{${i}}` + sp.literal.text));
  return out;
}

const strings = new Map<string, Set<string>>(); // text -> files

function add(raw: string, file: string, loose = false) {
  const s = norm(raw);
  if (!s || s.length > 800 || !looksLikeWords(s.replace(/\{\d+\}|<\/?\d+\/?>/g, ""), loose)) return;
  if (/^\{\d+\}$/.test(s)) return;
  if (!strings.has(s)) strings.set(s, new Set());
  strings.get(s)!.add(path.relative(ROOT, file));
}

function attrName(n: ts.Node): string | null {
  return ts.isJsxAttribute(n) ? n.name.getText() : null;
}

function inClassName(n: ts.Node): boolean {
  for (let p = n.parent; p; p = p.parent) {
    const a = attrName(p);
    if (a) return a === "className" || a === "style" || a === "key" || a === "id" || a === "href" || a === "src" || a === "type" || a.startsWith("data-");
    if (ts.isCallExpression(p)) {
      const callee = p.expression.getText();
      if (/^(cn|clsx|classNames|console\.\w+|new URL|fetch|require|import|localStorage\.\w+|setItem|getItem|querySelector\w*|addEventListener|removeEventListener|postMessage|emit|on|send|invoke|matchMedia|createElement)$/.test(callee)) return true;
    }
    if (ts.isElementAccessExpression(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
    if (ts.isBinaryExpression(p) && /^(===|!==|==|!=)$/.test(p.operatorToken.getText())) return true;
    if (ts.isCaseClause(p)) return true;
    if (ts.isTypeNode(p) || ts.isLiteralTypeNode(p)) return true;
    if (ts.isPropertyAssignment(p) && /^(id|key|kind|type|mode|value|className|icon|href|src|variant|purpose|status|lang|code)$/.test(p.name.getText())) return true;
  }
  return false;
}

/** JSX text the way React renders it: lines trimmed and joined with a space. */
function jsxText(raw: string): string {
  const lines = raw.split(/\r?\n/);
  if (lines.length === 1) return decode(raw);
  return decode(lines.map((l, i) => (i === 0 ? l.trimEnd() : i === lines.length - 1 ? l.trimStart() : l.trim())).filter(Boolean).join(" "));
}

/**
 * A sentence that runs through inline elements, as one key: "Click <0>Save</0> to keep {0}."
 * Inline elements are numbered in order, values in braces in order, which is how
 * lib/dom-translate.ts reads the same sentence off the page.
 */
function phraseKey(el: ts.JsxElement): string | null {
  let out = "", tags = 0, vals = 0, words = false, parts = 0;
  const simple = (kids: ts.NodeArray<ts.JsxChild>): string | null => {
    let s = "";
    for (const k of kids) {
      if (ts.isJsxText(k)) s += jsxText(k.text);
      else if (ts.isJsxExpression(k)) {
        if (!k.expression) continue;
        if (ts.isStringLiteral(k.expression)) s += k.expression.text;
        else s += `{${vals++}}`;
      } else return null;
    }
    return s;
  };
  for (const k of el.children) {
    if (ts.isJsxText(k)) {
      const t = jsxText(k.text);
      if (t.trim()) { words = true; parts++; }
      out += t;
    } else if (ts.isJsxExpression(k)) {
      if (!k.expression) continue;
      if (ts.isStringLiteral(k.expression)) { out += k.expression.text; continue; }
      if (ts.isJsxElement(k.expression) || ts.isJsxSelfClosingElement(k.expression) || ts.isConditionalExpression(k.expression) || ts.isBinaryExpression(k.expression)) return null;
      out += `{${vals++}}`; parts++;
    } else if (ts.isJsxSelfClosingElement(k)) {
      const tag = k.tagName.getText();
      if (tag !== "br") return null;
      out += `<${tags++}/>`;
    } else if (ts.isJsxElement(k)) {
      const tag = k.openingElement.tagName.getText();
      if (ATOMIC.has(tag)) { out += `<${tags++}/>`; parts++; continue; }
      if (!INLINE.has(tag) || k.openingElement.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === "translate")) return null;
      const inner = simple(k.children);
      if (inner === null) return null;
      const n = tags++;
      out += `<${n}>${inner}</${n}>`; parts++;
    } else return null;
  }
  return words && parts > 1 ? out : null;
}

function visit(node: ts.Node, file: string) {
  if (ts.isJsxElement(node)) {
    const k = phraseKey(node);
    if (k) add(k, file, true);
  }
  if (ts.isJsxText(node)) {
    add(jsxText(node.text), file, true);
  } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    const a = node.parent && attrName(node.parent);
    if (a && ATTRS.has(a)) add(node.text, file, true);
    else if (!inClassName(node)) {
      // A bare string elsewhere: only when it reads like a sentence or a label.
      if (/\s/.test(node.text) || /^[A-Z][a-z]/.test(node.text)) add(node.text, file);
    }
  } else if (ts.isTemplateExpression(node)) {
    if (!inClassName(node)) {
      const k = templateKey(node);
      if (/[A-Za-z]{3}/.test(k.replace(/\{\d+\}/g, "")) && /\s/.test(k)) add(k, file);
    }
  }
  ts.forEachChild(node, (c) => visit(c, file));
}

const glob = new Glob("**/*.{ts,tsx}");
for (const rel of glob.scanSync(ROOT)) {
  if (/\.test\.|^i18n\/|^workers\/|\.d\.ts$|lib\/i18n-messages\.ts$/.test(rel)) continue;
  const file = path.join(ROOT, rel);
  const src = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, rel.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  visit(sf, file);
}

const list = [...strings.keys()].sort();
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(list, null, 1) + "\n");
console.log(`${list.length} strings, ${list.reduce((n, s) => n + s.length, 0)} characters -> ${path.relative(process.cwd(), OUT)}`);
