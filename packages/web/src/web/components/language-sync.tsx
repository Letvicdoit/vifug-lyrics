import { useEffect } from "react";
import { useSettings } from "../hooks/use-settings";
import { resolveLanguage, setLanguage, useLanguage } from "../lib/i18n";
import { translatePage } from "../lib/dom-translate";

/**
 * Puts the app in the language chosen under Settings → General → Language and
 * region, or, left on Automatic, the one worked out from this device's
 * languages and location. Every screen of the app follows it at once: the
 * strings the app translates itself, and the rest of the page through
 * lib/dom-translate.ts.
 */
export function LanguageSync() {
  const { data: settings } = useSettings();
  const chosen = settings?.uiLanguage ?? null;
  const lang = useLanguage();
  useEffect(() => {
    setLanguage(resolveLanguage(chosen));
  }, [chosen]);
  useEffect(() => {
    void translatePage(lang);
  }, [lang]);
  return null;
}
