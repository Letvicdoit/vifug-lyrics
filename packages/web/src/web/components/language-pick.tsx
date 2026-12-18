import { Languages } from "lucide-react";
import { useSettings, useUpdateSettings } from "../hooks/use-settings";
import { UI_LANGUAGES, detectLanguage, useT } from "../lib/i18n";

/**
 * A small language menu for the add-on apps (VLyrics, VTheme, Vlume), which
 * have no Settings window of their own. It sets the same choice as Settings →
 * General → Language and region, so Vifug and every add-on follow it.
 */
export function LanguagePick() {
  const t = useT();
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const auto = UI_LANGUAGES.find((l) => l.code === detectLanguage())?.name ?? "English";
  return (
    <label className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--v-border)] px-2 text-[12px] text-[var(--v-text-dim)] focus-within:ring-2 focus-within:ring-[var(--v-accent)]">
      <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <select
        translate="no"
        aria-label={t("Language")}
        title={t("Language")}
        value={settings?.uiLanguage ?? ""}
        disabled={!settings}
        onChange={(e) => settings && update.mutate({ ...settings, uiLanguage: e.target.value || null })}
        className="bg-transparent py-1 text-[12px] text-[var(--v-text)] focus:outline-none"
      >
        <option value="">{t("Automatic ({name})", { name: auto })}</option>
        {UI_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>{l.name}</option>
        ))}
      </select>
    </label>
  );
}
