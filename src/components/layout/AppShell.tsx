import { Outlet } from 'react-router-dom';
import { useI18n } from '@/i18n/context';
import { MobileNav } from './MobileNav';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const { t } = useI18n();

  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        {t('nav.skipToContent')}
      </a>
      <Sidebar />
      <div className="flex min-h-dvh flex-col lg:ps-64">
        <TopBar />
        <main
          id="main-content"
          className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-14"
        >
          <Outlet />
        </main>
      </div>
      <MobileNav />
    </div>
  );
}
