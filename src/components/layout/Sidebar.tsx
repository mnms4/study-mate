import {
  ChevronRight,
  ClipboardList,
  Layers,
  LayoutDashboard,
  LibraryBig,
  ListChecks,
  Settings,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { BrandMark } from '@/components/common/BrandMark';
import { useI18n } from '@/i18n/context';
import type { TranslationKey } from '@/i18n';
import { cn } from '@/utils/cn';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app', labelKey: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/library', labelKey: 'nav.library', icon: LibraryBig },
  { to: '/app/questions', labelKey: 'nav.questions', icon: ListChecks },
  { to: '/app/exams', labelKey: 'nav.exams', icon: ClipboardList },
  { to: '/app/flashcards', labelKey: 'nav.flashcards', icon: Layers },
  { to: '/app/progress', labelKey: 'nav.progress', icon: TrendingUp },
  { to: '/app/settings', labelKey: 'nav.settings', icon: Settings },
];

export function Sidebar() {
  const { t } = useI18n();

  return (
    <aside className="fixed inset-y-0 start-0 z-40 hidden w-64 flex-col bg-sidebar text-sidebar-foreground lg:flex">
      <div className="flex h-16 items-center px-5">
        <Link
          to="/app"
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label={t('app.name')}
        >
          <BrandMark variant="sidebar" showTagline />
        </Link>
      </div>

      <nav aria-label={t('nav.primary')} className="flex-1 space-y-1 px-3 py-4">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-sidebar-active text-white'
                  : 'text-sidebar-muted hover:bg-white/5 hover:text-sidebar-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon
                  className={cn('size-4', isActive ? 'text-accent' : 'text-sidebar-muted')}
                  aria-hidden="true"
                />
                <span>{t(item.labelKey)}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-2 border-t border-white/5 p-3">
        <div className="rounded-xl border border-white/5 bg-white/[0.04] p-3">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sidebar-foreground">
            <ShieldCheck className="size-3.5 text-success" aria-hidden="true" />
            {t('settings.privacy.title')}
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-sidebar-muted">
            {t('landing.footer.note')}
          </p>
        </div>
        <Link
          to="/app/settings"
          className="flex items-center justify-between rounded-lg px-3 py-2 text-xs text-sidebar-muted transition-colors hover:bg-white/5 hover:text-sidebar-foreground"
        >
          <span>{t('settings.backup.title')}</span>
          <ChevronRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}
