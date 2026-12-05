import {
  ClipboardList,
  Layers,
  LayoutDashboard,
  LibraryBig,
  ListChecks,
  Settings,
  TrendingUp,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import type { TranslationKey } from '@/i18n';
import { useI18n } from '@/i18n/context';
import { cn } from '@/utils/cn';

const ITEMS: { to: string; labelKey: TranslationKey; icon: typeof LayoutDashboard; end?: boolean }[] = [
  { to: '/app', labelKey: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/library', labelKey: 'nav.library', icon: LibraryBig },
  { to: '/app/questions', labelKey: 'nav.questions', icon: ListChecks },
  { to: '/app/exams', labelKey: 'nav.exams', icon: ClipboardList },
  { to: '/app/flashcards', labelKey: 'nav.flashcards', icon: Layers },
  { to: '/app/progress', labelKey: 'nav.progress', icon: TrendingUp },
  { to: '/app/settings', labelKey: 'nav.settings', icon: Settings },
];

export function MobileNav() {
  const { t } = useI18n();

  return (
    <nav
      aria-label={t('nav.primary')}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-3">
        {ITEMS.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 px-2 py-2.5 text-[11px] font-medium transition-colors',
                  isActive ? 'text-accent' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              <item.icon className="size-5" aria-hidden="true" />
              <span>{t(item.labelKey)}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
