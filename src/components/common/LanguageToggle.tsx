import { Languages } from 'lucide-react';
import { useI18n } from '@/i18n/context';
import { cn } from '@/utils/cn';

export function LanguageToggle({ className }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  const next = locale === 'en' ? 'ar' : 'en';
  const label = locale === 'en' ? 'العربية' : 'English';

  return (
    <button
      type="button"
      onClick={() => setLocale(next)}
      title={t('settings.language.title')}
      aria-label={`${t('settings.language.title')}: ${label}`}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <Languages className="size-3.5" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
