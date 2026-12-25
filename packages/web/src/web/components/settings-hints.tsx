/**
 * Settings explanations on demand.
 *
 * Every option used to carry its explanation underneath, all the time, and a
 * page of them is a wall of grey text. Now an option shows its name only; the
 * explanation comes up while the pointer is on the name (or it has keyboard
 * focus) and goes when it leaves, with a link to the guide for the rest.
 *
 * The explanations are still written where the options are; this finds them
 * by their look (small faint text after an option) rather than asking every
 * one of the hundreds of options in Settings to be rewritten.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../lib/i18n";

const FAINT = "text-[var(--v-text-faint)]";
const CONTROLS = "input, select, button, textarea";

/** Small faint text of a sentence or more, not inside or around a control: an explanation. */
function isHint(el: Element): boolean {
  const c = el.getAttribute("class") ?? "";
  if (!c.includes(FAINT) || !/text-\[1[12]px\]/.test(c) || c.includes("uppercase")) return false;
  if (el.closest("button, select, label > select")) return false;
  if (el.querySelector(CONTROLS)) return false;
  return (el.textContent ?? "").trim().length >= 40;
}

const hostOf = new WeakMap<Element, Element>();
const hintsOf = new WeakMap<Element, Element[]>();

function tag(root: Element) {
  root.querySelectorAll("p, span, div").forEach((el) => {
    if (el.classList.contains("v-hint") || !isHint(el)) return;
    let host: Element | null = el.previousElementSibling;
    // A second explanation under the first belongs to the same option.
    if (host?.classList.contains("v-hint")) host = hostOf.get(host) ?? null;
    // Right after a dropdown, box or slider: the option is what holds them.
    else if (!host || host.matches(CONTROLS)) host = el.parentElement;
    if (!host || host === root || !root.contains(host)) return;
    el.classList.add("v-hint");
    hostOf.set(el, host);
    const list = hintsOf.get(host) ?? [];
    if (!list.includes(el)) list.push(el);
    hintsOf.set(host, list);
    host.classList.add("v-hint-host");
    // The option's name gets the dotted line that says "there is more here".
    const texts = [...host.querySelectorAll("span, p")].filter((e) => !e.closest("button") && !e.classList.contains("v-hint"));
    const cls = (e: Element) => e.getAttribute("class") ?? "";
    const title = !host.querySelector(CONTROLS)
      ? host
      : texts.find((e) => cls(e).includes("uppercase")) ?? texts.find((e) => /\btext-sm\b|font-medium/.test(cls(e)));
    title?.classList.add("v-hint-title");
  });
}

export function SettingsHints({ root, guideHref }: { root: HTMLElement | null; guideHref: string }) {
  const tr = useT();
  const [tip, setTip] = useState<{ html: string; x: number; y: number; above: boolean } | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const showTimer = useRef<number | undefined>(undefined);
  const current = useRef<Element | null>(null);

  useEffect(() => {
    if (!root) return;
    tag(root);
    let raf = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => tag(root));
    });
    mo.observe(root, { childList: true, subtree: true });

    const show = (host: Element) => {
      const hints = hintsOf.get(host)?.filter((h) => h.isConnected) ?? [];
      if (!hints.length) return;
      const r = host.getBoundingClientRect();
      const above = r.bottom + 180 > window.innerHeight;
      setTip({
        html: hints.map((h) => `<p>${h.innerHTML}</p>`).join(""),
        x: Math.max(12, Math.min(r.left, window.innerWidth - 372)),
        y: above ? r.top - 6 : r.bottom + 6,
        above,
      });
    };
    const enter = (target: EventTarget | null, delay: number) => {
      const host = target instanceof Element ? target.closest(".v-hint-host") : null;
      if (!host || !root.contains(host)) return;
      window.clearTimeout(hideTimer.current);
      if (current.current === host) return;
      current.current = host;
      window.clearTimeout(showTimer.current);
      showTimer.current = window.setTimeout(() => show(host), delay);
    };
    const leave = (e: Event) => {
      const host = current.current;
      const to = (e as MouseEvent).relatedTarget;
      if (host && to instanceof Node && host.contains(to)) return;
      window.clearTimeout(showTimer.current);
      hideTimer.current = window.setTimeout(() => {
        current.current = null;
        setTip(null);
      }, 180);
    };
    const over = (e: MouseEvent) => enter(e.target, 250);
    const focus = (e: FocusEvent) => enter(e.target, 0);
    const scroll = () => {
      current.current = null;
      setTip(null);
    };
    root.addEventListener("mouseover", over);
    root.addEventListener("mouseout", leave);
    root.addEventListener("focusin", focus);
    root.addEventListener("focusout", leave);
    root.addEventListener("scroll", scroll, { passive: true });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(raf);
      root.removeEventListener("mouseover", over);
      root.removeEventListener("mouseout", leave);
      root.removeEventListener("focusin", focus);
      root.removeEventListener("focusout", leave);
      root.removeEventListener("scroll", scroll);
      window.clearTimeout(showTimer.current);
      window.clearTimeout(hideTimer.current);
    };
  }, [root]);

  if (!tip) return null;
  return createPortal(
    <div
      role="tooltip"
      onMouseEnter={() => window.clearTimeout(hideTimer.current)}
      onMouseLeave={() => {
        current.current = null;
        setTip(null);
      }}
      className="v-hint-tip fixed z-[200] w-[360px] max-w-[calc(100vw-24px)] rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3.5 py-3 text-[12.5px] leading-relaxed text-[var(--v-text-dim)] shadow-2xl"
      style={{ left: tip.x, top: tip.y, transform: tip.above ? "translateY(-100%)" : undefined }}
    >
      <div className="space-y-1.5 [&_a]:text-[var(--v-accent)] [&_a]:underline" dangerouslySetInnerHTML={{ __html: tip.html }} />
      <a href={guideHref} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[12px] font-medium text-[var(--v-accent)] hover:underline">
        {tr("More in the guide")} →
      </a>
    </div>,
    document.body,
  );
}
