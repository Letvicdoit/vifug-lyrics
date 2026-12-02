import { useEffect } from "react";
import {
  autoProjectorEnabled,
  canUseExternalDisplay,
  getDisplays,
  hideProjector,
  onDisplayChanged,
  showProjector,
} from "../lib/tablet-shell";

/**
 * Tablet app, main screen only: when a screen is plugged in (HDMI, USB-C or a
 * cast receiver), put the live output on it; when it is unplugged, let go of
 * it. The operator keeps the tablet's own screen. Does nothing in a browser,
 * in the projector window itself, or when the person has switched it off in
 * Settings.
 */
export function useTabletDisplay() {
  useEffect(() => {
    if (!canUseExternalDisplay()) return;
    // Only the operator page drives the second screen. The projector page that
    // lives on it must not try to open another one.
    if (window.location.hash.startsWith("#/projector")) return;
    let alive = true;
    const sync = (external: boolean) => {
      if (!alive) return;
      if (external && autoProjectorEnabled()) void showProjector();
      else if (!external) void hideProjector();
    };
    void getDisplays().then((d) => d && sync(d.external));
    const off = onDisplayChanged((d) => sync(d.external));
    return () => {
      alive = false;
      off();
    };
  }, []);
}
