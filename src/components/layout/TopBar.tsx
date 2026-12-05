import { Link, useLocation } from 'react-router-dom';
import { BrandMark } from '@/components/common/BrandMark';
import { LanguageToggle } from '@/components/common/LanguageToggle';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import type { TranslationKey } from '@/i18n';
import { useI18n } from '@/i18n/context';

function sectionFor(pathname: string): TranslationKey {
  if (pathname.startsWith('/app/library')) return 'nav.library';
  if (pathname.startsWith('/app/settings')) return 'nav.settings';
  if (pathname.startsWith('/app/documents')) return 'library.documents.title';
  return 'nav.dashboard';
}

export function TopBar() {
  const { t } = useI18n();
  const { pathname } = useLocation();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/85 px-4 backdrop-blur sm:px-6 lg:px-8">
      <Link to="/app" className="rounded-lg lg:hidden" aria-label={t('app.name')}>
        <BrandMark />
      </Link>
      <p className="hidden text-sm font-medium text-muted-foreground lg:block">
        {t(sectionFor(pathname))}
      </p>
      <div className="flex items-center gap-2">
        <LanguageToggle />
        <ThemeToggle />
      </div>
    </header>
  );
}
