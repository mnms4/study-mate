import { DirectionProvider } from '@radix-ui/react-direction';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createTranslator, directionOf } from '@/i18n';
import { I18nContext, type I18nContextValue } from '@/i18n/context';
import { persistPreferences, readStoredLanguage, writeStoredLanguage } from '@/services/storage/preferences';
import type { Locale } from '@/types';

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLanguage);
  const direction = directionOf(locale);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = direction;
  }, [locale, direction]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeStoredLanguage(next);
    void persistPreferences({ language: next });
  }, []);

  const t = useMemo(() => createTranslator(locale), [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({ locale, direction, setLocale, t }),
    [locale, direction, setLocale, t],
  );

  return (
    <I18nContext.Provider value={value}>
      <DirectionProvider dir={direction}>{children}</DirectionProvider>
    </I18nContext.Provider>
  );
}
