import type { SupportedLocale } from '../types/index.js';
import { en, type TranslationDictionary } from './en.js';

export { en, type TranslationDictionary };

const dictionaries: Partial<Record<SupportedLocale, TranslationDictionary>> = {
  en,
};

/**
 * Returns the translation dictionary for the requested locale, falling back to English
 * until additional locales (e.g., Tamil `ta`) are registered.
 */
export function getDictionary(locale: SupportedLocale = 'en'): TranslationDictionary {
  return dictionaries[locale] ?? en;
}

/**
 * Interpolates `{key}` placeholders in an i18n message string.
 */
export function formatMessage(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const replacement = vars[key];
    return replacement !== undefined ? String(replacement) : match;
  });
}

type NestedKeyOf<T> = T extends string
  ? never
  : {
      [K in Extract<keyof T, string>]: T[K] extends string
        ? K
        : `${K}.${NestedKeyOf<T[K]>}`;
    }[Extract<keyof T, string>];

export type TranslationKey = NestedKeyOf<TranslationDictionary>;

/**
 * Typed key-path lookup helper ready for English and future Tamil (`ta`) bundles.
 */
export function t(
  key: TranslationKey,
  vars?: Record<string, string | number>,
  locale: SupportedLocale = 'en'
): string {
  const dict = getDictionary(locale);
  const segments = key.split('.');
  let current: unknown = dict;

  for (const segment of segments) {
    if (
      current !== null &&
      typeof current === 'object' &&
      segment in current
    ) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return key;
    }
  }

  if (typeof current !== 'string') {
    return key;
  }
  return formatMessage(current, vars);
}
