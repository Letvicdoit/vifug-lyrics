/**
 * The app's language and the country it is used in.
 *
 * Both are worked out on the device when nobody has chosen them (Settings →
 * General → Language and region): the language from the system's preferred
 * languages, the country from the system's time zone, or else from the region
 * in its language ("fr-CI"). Nothing is looked up on the internet.
 *
 * The language picks the words on the operator screens and the Bible version
 * the Bible tab opens on; the country brings that country's own Bibles to the
 * top of the list (Yorùbá, Hausa and Igbo in Nigeria, Twi in Ghana).
 *
 * Text is translated by its English wording: t("Settings") looks the English
 * up in the language's table and falls back to the English, so a string not
 * yet translated still reads, in English.
 */
import { useSyncExternalStore } from "react";
import { MESSAGES } from "./i18n-messages";

export const UI_LANGUAGES = [
  { code: "en", name: "English" },
  { code: "fr", name: "Français" },
  { code: "es", name: "Español" },
  { code: "pt", name: "Português" },
  { code: "de", name: "Deutsch" },
  { code: "sw", name: "Kiswahili" },
] as const;

export type UiLang = (typeof UI_LANGUAGES)[number]["code"];

const isUiLang = (s: string): s is UiLang => UI_LANGUAGES.some((l) => l.code === s);

/** The Bible languages (manifest `lang`) that go with each app language. */
export const BIBLE_LANGS_FOR: Record<UiLang, string[]> = {
  en: ["en"],
  fr: ["fr"],
  es: ["es"],
  pt: ["pt"],
  de: ["de"],
  sw: ["swa"],
};

/**
 * Countries: their name, the app language for them when the system language
 * is not one the app has, and the Bible languages used there besides it.
 */
export const COUNTRIES: Record<string, { name: string; lang: UiLang; bibles?: string[] }> = {
  NG: { name: "Nigeria", lang: "en", bibles: ["yor", "hau", "ibo"] },
  GH: { name: "Ghana", lang: "en", bibles: ["twi"] },
  KE: { name: "Kenya", lang: "en", bibles: ["swa"] },
  TZ: { name: "Tanzania", lang: "sw", bibles: ["swa"] },
  UG: { name: "Uganda", lang: "en", bibles: ["swa"] },
  CD: { name: "DR Congo", lang: "fr", bibles: ["swa"] },
  RW: { name: "Rwanda", lang: "en", bibles: ["swa", "fr"] },
  BI: { name: "Burundi", lang: "fr", bibles: ["swa"] },
  NE: { name: "Niger", lang: "fr", bibles: ["hau"] },
  BJ: { name: "Benin", lang: "fr", bibles: ["yor"] },
  TG: { name: "Togo", lang: "fr" },
  CI: { name: "Côte d’Ivoire", lang: "fr" },
  CM: { name: "Cameroon", lang: "fr", bibles: ["en"] },
  SN: { name: "Senegal", lang: "fr" },
  ML: { name: "Mali", lang: "fr" },
  BF: { name: "Burkina Faso", lang: "fr" },
  GA: { name: "Gabon", lang: "fr" },
  CG: { name: "Congo", lang: "fr" },
  HT: { name: "Haiti", lang: "fr" },
  FR: { name: "France", lang: "fr" },
  BE: { name: "Belgium", lang: "fr" },
  CH: { name: "Switzerland", lang: "de", bibles: ["fr"] },
  CA: { name: "Canada", lang: "en", bibles: ["fr"] },
  ES: { name: "Spain", lang: "es" },
  MX: { name: "Mexico", lang: "es" },
  AR: { name: "Argentina", lang: "es" },
  CO: { name: "Colombia", lang: "es" },
  PE: { name: "Peru", lang: "es" },
  CL: { name: "Chile", lang: "es" },
  VE: { name: "Venezuela", lang: "es" },
  GT: { name: "Guatemala", lang: "es" },
  EC: { name: "Ecuador", lang: "es" },
  BO: { name: "Bolivia", lang: "es" },
  DO: { name: "Dominican Republic", lang: "es" },
  GQ: { name: "Equatorial Guinea", lang: "es" },
  BR: { name: "Brazil", lang: "pt" },
  PT: { name: "Portugal", lang: "pt" },
  AO: { name: "Angola", lang: "pt" },
  MZ: { name: "Mozambique", lang: "pt" },
  DE: { name: "Germany", lang: "de" },
  AT: { name: "Austria", lang: "de" },
  US: { name: "United States", lang: "en", bibles: ["es"] },
  GB: { name: "United Kingdom", lang: "en" },
  IE: { name: "Ireland", lang: "en" },
  ZA: { name: "South Africa", lang: "en" },
  ZM: { name: "Zambia", lang: "en" },
  ZW: { name: "Zimbabwe", lang: "en" },
  MW: { name: "Malawi", lang: "en" },
  LR: { name: "Liberia", lang: "en" },
  SL: { name: "Sierra Leone", lang: "en" },
  IN: { name: "India", lang: "en" },
  PH: { name: "Philippines", lang: "en" },
  AU: { name: "Australia", lang: "en" },
  NZ: { name: "New Zealand", lang: "en" },
  JM: { name: "Jamaica", lang: "en" },
  TT: { name: "Trinidad and Tobago", lang: "en" },
};

/** Time zones to countries: the zones a computer in each country is set to. */
const ZONES: Record<string, string> = {
  "Africa/Lagos": "NG", "Africa/Accra": "GH", "Africa/Nairobi": "KE", "Africa/Dar_es_Salaam": "TZ",
  "Africa/Kampala": "UG", "Africa/Kinshasa": "CD", "Africa/Lubumbashi": "CD", "Africa/Kigali": "RW",
  "Africa/Bujumbura": "BI", "Africa/Niamey": "NE", "Africa/Porto-Novo": "BJ", "Africa/Lome": "TG",
  "Africa/Abidjan": "CI", "Africa/Douala": "CM", "Africa/Dakar": "SN", "Africa/Bamako": "ML",
  "Africa/Ouagadougou": "BF", "Africa/Libreville": "GA", "Africa/Brazzaville": "CG", "America/Port-au-Prince": "HT",
  "Europe/Paris": "FR", "Europe/Brussels": "BE", "Europe/Zurich": "CH", "Europe/Madrid": "ES",
  "Atlantic/Canary": "ES", "America/Mexico_City": "MX", "America/Cancun": "MX", "America/Monterrey": "MX",
  "America/Tijuana": "MX", "America/Argentina/Buenos_Aires": "AR", "America/Buenos_Aires": "AR", "America/Bogota": "CO",
  "America/Lima": "PE", "America/Santiago": "CL", "America/Caracas": "VE", "America/Guatemala": "GT",
  "America/Guayaquil": "EC", "America/La_Paz": "BO", "America/Santo_Domingo": "DO", "Africa/Malabo": "GQ",
  "America/Sao_Paulo": "BR", "America/Manaus": "BR", "America/Fortaleza": "BR", "America/Recife": "BR",
  "America/Bahia": "BR", "America/Belem": "BR", "Europe/Lisbon": "PT", "Africa/Luanda": "AO",
  "Africa/Maputo": "MZ", "Europe/Berlin": "DE", "Europe/Vienna": "AT", "America/New_York": "US",
  "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US", "America/Phoenix": "US",
  "America/Anchorage": "US", "Pacific/Honolulu": "US", "America/Detroit": "US", "America/Toronto": "CA",
  "America/Vancouver": "CA", "America/Montreal": "CA", "America/Edmonton": "CA", "America/Winnipeg": "CA",
  "America/Halifax": "CA", "Europe/London": "GB", "Europe/Dublin": "IE", "Africa/Johannesburg": "ZA",
  "Africa/Lusaka": "ZM", "Africa/Harare": "ZW", "Africa/Blantyre": "MW", "Africa/Monrovia": "LR",
  "Africa/Freetown": "SL", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Manila": "PH",
  "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "Australia/Brisbane": "AU", "Australia/Perth": "AU",
  "Pacific/Auckland": "NZ", "America/Jamaica": "JM", "America/Port_of_Spain": "TT",
};

function systemLanguages(): string[] {
  if (typeof navigator === "undefined") return [];
  return [...(navigator.languages ?? []), navigator.language].filter(Boolean);
}

function systemZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** The country this device is in, from its time zone, else its language's region ("fr-CI" → CI). */
export function detectCountry(zone = systemZone(), langs = systemLanguages()): string | null {
  const byZone = zone ? ZONES[zone] : undefined;
  if (byZone) return byZone;
  for (const l of langs) {
    const region = l.split(/[-_]/)[1]?.toUpperCase();
    if (region && region.length === 2) return region;
  }
  return null;
}

/** The app language for this device: the first system language the app has, else the country's. */
export function detectLanguage(langs = systemLanguages(), country: string | null = detectCountry()): UiLang {
  for (const l of langs) {
    const base = l.split(/[-_]/)[0]!.toLowerCase();
    if (isUiLang(base)) return base;
  }
  return (country && COUNTRIES[country]?.lang) || "en";
}

/** The language in force: the one chosen in Settings, or the detected one. */
export function resolveLanguage(chosen: string | null | undefined): UiLang {
  return chosen && isUiLang(chosen) ? chosen : detectLanguage();
}

export function resolveCountry(chosen: string | null | undefined): string | null {
  return chosen || detectCountry();
}

/**
 * Bible versions in the order to offer them: the app language's first, then
 * the country's own, then English, then the rest, each group in manifest order.
 */
export function rankVersions<T extends { lang: string }>(versions: T[], lang: UiLang, country: string | null): T[] {
  const first = BIBLE_LANGS_FOR[lang];
  const local = (country && COUNTRIES[country]?.bibles) || [];
  const rank = (v: T) => (first.includes(v.lang) ? 0 : local.includes(v.lang) ? 1 : v.lang === "en" ? 2 : 3);
  return versions.map((v, i) => ({ v, i })).sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i).map((x) => x.v);
}

/* ---------------- the language in force, for every component ---------------- */

let current: UiLang = typeof navigator === "undefined" ? "en" : detectLanguage();
const listeners = new Set<() => void>();

export function getLanguage(): UiLang {
  return current;
}

export function setLanguage(lang: UiLang) {
  if (lang === current) return;
  current = lang;
  if (typeof document !== "undefined") document.documentElement.lang = lang;
  for (const l of listeners) l();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Translate English text into the language in force; `{name}` places are filled from `vars`. */
export function t(text: string, vars?: Record<string, string | number>, lang: UiLang = current): string {
  const out = (lang === "en" ? undefined : MESSAGES[lang]?.[text]) ?? text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : out;
}

/** The language in force, re-rendering when it changes. */
export function useLanguage(): UiLang {
  return useSyncExternalStore(subscribe, getLanguage, () => "en" as UiLang);
}

/** `t` bound to the language in force, re-rendering the component when it changes. */
export function useT(): typeof t {
  const lang = useLanguage();
  return (text, vars) => t(text, vars, lang);
}
