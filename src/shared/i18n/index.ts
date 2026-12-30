import { en } from "./en";
import { it, type TranslationKey } from "./it";

export type Locale = "it" | "en";
export type { TranslationKey };

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  it,
  en
};

export function detectLocale(language: string | undefined): Locale {
  if (!language) return "it";
  const normalized = language.toLowerCase();
  if (normalized.startsWith("it")) return "it";
  return "en";
}

export function getDictionary(locale: Locale): Record<TranslationKey, string> {
  return DICTIONARIES[locale];
}

export function t(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  let template = DICTIONARIES[locale][key];
  if (!params) return template;
  for (const [k, v] of Object.entries(params)) {
    template = template.replaceAll(`{${k}}`, String(v));
  }
  return template;
}
