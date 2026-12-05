import type { Locale, ThemePreference } from '@/types';
import { getDatabase, type StudyMateDatabase } from './database';

/**
 * Preferences are tiny, so they are mirrored to localStorage to let the app
 * apply the theme and text direction before the first paint. The Dexie
 * `settings` table keeps the authoritative copy for backups.
 */
export const THEME_STORAGE_KEY = 'study-mate.theme';
export const LANGUAGE_STORAGE_KEY = 'study-mate.lang';

const THEMES: readonly ThemePreference[] = ['light', 'dark', 'system'];
const LOCALES: readonly Locale[] = ['en', 'ar'];

function safeRead(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Storage can be blocked; the Dexie copy still applies for this session. */
  }
}

export function readStoredTheme(): ThemePreference {
  const value = safeRead(THEME_STORAGE_KEY);
  return THEMES.includes(value as ThemePreference) ? (value as ThemePreference) : 'system';
}

export function readStoredLanguage(): Locale {
  const value = safeRead(LANGUAGE_STORAGE_KEY);
  if (LOCALES.includes(value as Locale)) return value as Locale;
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar')) {
    return 'ar';
  }
  return 'en';
}

export function writeStoredTheme(theme: ThemePreference): void {
  safeWrite(THEME_STORAGE_KEY, theme);
}

export function writeStoredLanguage(locale: Locale): void {
  safeWrite(LANGUAGE_STORAGE_KEY, locale);
}

export interface StoredPreferences {
  theme: ThemePreference;
  language: Locale;
}

export async function persistPreferences(
  preferences: Partial<StoredPreferences>,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const now = Date.now();
  const records = Object.entries(preferences).map(([key, value]) => ({
    key,
    value,
    updatedAt: now,
  }));
  if (records.length === 0) return;
  try {
    await database.settings.bulkPut(records);
  } catch {
    /* localStorage remains the source for UI preferences. */
  }
}

/** Reads the last saved preferences from the local database (used by backups). */
export async function readPersistedPreferences(
  database: StudyMateDatabase = getDatabase(),
): Promise<StoredPreferences> {
  try {
    const [themeRecord, languageRecord] = await Promise.all([
      database.settings.get('theme'),
      database.settings.get('language'),
    ]);
    const theme = THEMES.includes(themeRecord?.value as ThemePreference)
      ? (themeRecord?.value as ThemePreference)
      : readStoredTheme();
    const language = LOCALES.includes(languageRecord?.value as Locale)
      ? (languageRecord?.value as Locale)
      : readStoredLanguage();
    return { theme, language };
  } catch {
    return { theme: readStoredTheme(), language: readStoredLanguage() };
  }
}
