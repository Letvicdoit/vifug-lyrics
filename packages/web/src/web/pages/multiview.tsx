import { useEffect } from "react";
import { Multiview } from "../components/multiview";
import { useFullscreen } from "../hooks/use-fullscreen";
import { getDesktopAPI } from "../lib/desktop";

/**
 * The multiview as a window of its own: a spare monitor (the desktop app puts
 * it there), a browser tab dragged to another screen, or another device.
 *
 * Open at:  <app-url>/#/multiview
 */
export default function MultiviewPage() {
  const fullscreen = useFullscreen();

  useEffect(() => {
    document.title = "Vifug Multiview";
    document.body.style.overflow = "hidden";
    document.body.style.background = "#000";
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "f" || e.key === "F") void fullscreen.toggle();
      if (e.key === "Escape" && !fullscreen.active) {
        const desktop = getDesktopAPI();
        if (desktop?.closeMultiview) desktop.closeMultiview().catch(() => window.close());
        else window.close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  const close = () => {
    const desktop = getDesktopAPI();
    if (desktop?.closeMultiview) desktop.closeMultiview().catch(() => window.close());
    else window.close();
  };

  return <Multiview onExit={close} />;
}
