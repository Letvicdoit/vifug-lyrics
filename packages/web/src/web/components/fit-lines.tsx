import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Lines of text that shrink until they all fit their box, the way the real
 * screen fits a slide. A thumbnail that cut off the first and last lines of a
 * long slide hid the very heading the operator looks for, so instead the
 * font size steps down (to a floor that is still legible) until nothing
 * spills out. It grows back when the box gets bigger or the text shorter.
 */
export function FitLines({ children, max = 14, min = 7, className = "" }: { children: ReactNode; max?: number; min?: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(max);

  useLayoutEffect(() => {
    const b = box.current;
    const el = inner.current;
    if (!b || !el) return;
    const fit = () => {
      // Largest size whose text fits, by halving the range: a handful of layouts, not one per pixel.
      let lo = min;
      let hi = max;
      el.style.fontSize = `${hi}px`;
      if (el.scrollHeight <= b.clientHeight && el.scrollWidth <= b.clientWidth) {
        setSize(hi);
        return;
      }
      while (hi - lo > 0.5) {
        const mid = (lo + hi) / 2;
        el.style.fontSize = `${mid}px`;
        if (el.scrollHeight <= b.clientHeight && el.scrollWidth <= b.clientWidth) lo = mid;
        else hi = mid;
      }
      el.style.fontSize = `${lo}px`;
      setSize(lo);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    return () => ro.disconnect();
  }, [children, max, min]);

  return (
    <div ref={box} className={`relative h-full w-full overflow-hidden ${className}`}>
      <div ref={inner} className="flex min-h-full w-full flex-col items-center justify-center gap-[0.15em] text-center leading-tight" style={{ fontSize: size }}>
        {children}
      </div>
    </div>
  );
}
