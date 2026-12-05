import type { Locale } from '@/types';
import { ar } from './ar';
import { en, type TranslationKey } from './en';

export const dictionaries: Record<Locale, Record<TranslationKey, string>> = { en, ar };

export type { TranslationKey };

export const LOCALES: readonly Locale[] = ['en', 'ar'];

/** Document language is set by the page, never inferred from file contents. */
export function directionOf(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

export function createTranslator(locale: Locale): Translate {
  const dictionary = dictionaries[locale];
  return (key, values) => {
    let template = dictionary[key];
    if (typeof template !== 'string') template = en[key];
    if (!values) return template;
    return Object.entries(values).reduce(
      (output, [name, value]) => output.replaceAll(`{${name}}`, String(value)),
      template,
    );
  };
}

export function isTranslationKey(value: string): value is TranslationKey {
  return value in en;
}
