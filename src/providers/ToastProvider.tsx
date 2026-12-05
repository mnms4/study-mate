import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ToastContext, type ToastContextValue, type ToastInput, type ToastRecord } from './toast-context';
import { newId } from '@/utils/id';
import { cn } from '@/utils/cn';

const AUTO_DISMISS_MS = 6000;

const VARIANT_ICON = {
  default: Info,
  success: CheckCircle2,
  error: AlertCircle,
} as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const record: ToastRecord = {
        ...input,
        id: newId(),
        variant: input.variant ?? 'default',
      };
      setToasts((current) => [...current.slice(-3), record]);
      window.setTimeout(() => dismiss(record.id), AUTO_DISMISS_MS);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[70] flex flex-col items-center gap-2 px-4 sm:bottom-4 sm:items-end sm:pe-4"
      >
        {toasts.map((record) => {
          const Icon = VARIANT_ICON[record.variant];
          return (
            <div
              key={record.id}
              role="status"
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-card p-3.5 shadow-lg',
                record.variant === 'error' && 'border-danger/40',
                record.variant === 'success' && 'border-success/40',
                record.variant === 'default' && 'border-border',
              )}
            >
              <Icon
                className={cn(
                  'mt-0.5 size-4 shrink-0',
                  record.variant === 'error' && 'text-danger',
                  record.variant === 'success' && 'text-success',
                  record.variant === 'default' && 'text-accent',
                )}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-medium text-foreground">{record.title}</p>
                {record.description ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {record.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(record.id)}
                className="-me-1 -mt-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Dismiss notification"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
