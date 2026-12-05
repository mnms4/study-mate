import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@/providers/I18nProvider';
import type { StudyMateDatabase } from '@/services/storage/database';
import {
  activateTestDatabase,
  createTestDatabase,
  disposeTestDatabase,
} from '@/test/database';
import { createTranslator } from './index';
import { useI18n } from './context';

function Probe() {
  const { t, locale, setLocale } = useI18n();
  return (
    <div>
      <p>{t('nav.library')}</p>
      <p data-testid="locale">{locale}</p>
      <button type="button" onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}>
        {t('settings.language.title')}
      </button>
    </div>
  );
}

let database: StudyMateDatabase;

beforeEach(() => {
  database = activateTestDatabase(createTestDatabase());
  window.localStorage.clear();
});

afterEach(async () => {
  await disposeTestDatabase(database);
  window.localStorage.clear();
});

describe('internationalization', () => {
  it('exposes complete English and Arabic dictionaries', () => {
    expect(createTranslator('en')('app.tagline')).toBe('Study smarter. Practice better.');
    expect(createTranslator('ar')('app.tagline')).toBe('ادرس بذكاء. تدرّب أفضل.');
    expect(createTranslator('ar')('nav.library')).toBe('مكتبتي');
  });

  it('switches the whole interface and text direction', async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    expect(screen.getByText('My Library')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');

    await user.click(screen.getByRole('button', { name: 'Language' }));

    expect(await screen.findByText('مكتبتي')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(window.localStorage.getItem('study-mate.lang')).toBe('ar');

    await user.click(screen.getByRole('button', { name: 'اللغة' }));

    expect(await screen.findByText('My Library')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
    expect(window.localStorage.getItem('study-mate.lang')).toBe('en');
  });

  it('remembers the chosen language on the next visit', async () => {
    window.localStorage.setItem('study-mate.lang', 'ar');
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    expect(screen.getByText('مكتبتي')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');

    const { unmount } = render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getAllByText('مكتبتي').length).toBeGreaterThan(0);
    unmount();
  });

  it('interpolates values without leaving placeholders behind', () => {
    const t = createTranslator('en');
    expect(t('confirm.deleteSubject.title', { name: 'Chemistry' })).toBe(
      'Delete “Chemistry”?',
    );
    expect(t('library.resultCount', { count: 3 })).toBe('3 matches');
  });
});
