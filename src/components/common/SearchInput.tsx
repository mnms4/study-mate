import { Search, X } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n/context';
import { cn } from '@/utils/cn';

export interface SearchInputProps extends Omit<ComponentProps<'input'>, 'type'> {
  onClear?: () => void;
}

export function SearchInput({ className, value, onClear, ...props }: SearchInputProps) {
  const { t } = useI18n();
  const hasValue = typeof value === 'string' && value.length > 0;

  return (
    <div className={cn('relative', className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input type="search" value={value} className="ps-9 pe-9" {...props} />
      {hasValue ? (
        <button
          type="button"
          onClick={onClear}
          aria-label={t('common.clearSearch')}
          className="absolute end-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
