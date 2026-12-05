import { cn } from '@/utils/cn';

export interface BrandMarkProps {
  variant?: 'default' | 'sidebar';
  showTagline?: boolean;
  className?: string;
}

export function BrandMark({ variant = 'default', showTagline = false, className }: BrandMarkProps) {
  const onSidebar = variant === 'sidebar';
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-xl',
          onSidebar ? 'bg-white/10 text-white' : 'bg-primary text-primary-foreground',
        )}
      >
        <svg viewBox="0 0 24 24" fill="none" className="size-5">
          <path
            d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a3 3 0 0 1 2 .8V20a3 3 0 0 0-2-.8H5.5A1.5 1.5 0 0 1 4 17.7V5.5Z"
            fill="currentColor"
            opacity=".92"
          />
          <path
            d="M20 5.5A1.5 1.5 0 0 0 18.5 4H15v16h3.5a1.5 1.5 0 0 0 1.5-1.5v-13Z"
            fill="currentColor"
            opacity=".62"
          />
          <path d="M12 4v16" stroke="currentColor" strokeWidth="1.6" opacity=".45" />
        </svg>
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span
          className={cn(
            'truncate text-[15px] font-semibold tracking-tight',
            onSidebar ? 'text-white' : 'text-foreground',
          )}
        >
          Study Mate
        </span>
        {showTagline ? (
          <span
            className={cn(
              'truncate text-[11px]',
              onSidebar ? 'text-sidebar-muted' : 'text-muted-foreground',
            )}
          >
            Study smarter. Practice better.
          </span>
        ) : null}
      </span>
    </span>
  );
}
