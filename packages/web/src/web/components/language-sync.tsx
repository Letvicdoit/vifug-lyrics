import { useEffect } from "react";
import { useSettings } from "../hooks/use-settings";
import { resolveLanguage, setLanguage } from "../lib/i18n";

/**
 * Puts the app in the language chosen under Settings → General → Language and
 * region, or, left on Automatic, the one worked out from this device's
 * languages and location. Every screen of the app follows it at once.
 */
export function LanguageSync() {
  const { data: settings } = useSettings();
  const chosen = settings?.uiLanguage ?? null;
  useEffect(() => {
    setLanguage(resolveLanguage(chosen));
  }, [chosen]);
  return null;
}
