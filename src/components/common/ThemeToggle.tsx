import { Moon, Sun } from 'lucide-react';
import { useI18n } from '@/i18n/context';
import { useTheme } from '@/providers/theme-context';
import { cn } from '@/utils/cn';

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { t } = useI18n();
  const next = resolvedTheme === 'dark' ? 'light' : 'dark';
  const label = t('settings.appearance.title');

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      title={label}
      aria-label={`${label}: ${next}`}
      aria-pressed={theme === 'dark'}
      className={cn(
        'grid size-9 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {resolvedTheme === 'dark' ? (
        <Moon className="size-4" aria-hidden="true" />
      ) : (
        <Sun className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}
