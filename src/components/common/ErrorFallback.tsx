import { RotateCcw, TriangleAlert } from 'lucide-react';
import { useContext } from 'react';
import { createTranslator } from '@/i18n';
import { I18nContext } from '@/i18n/context';
import { Button } from '@/components/ui/button';

export function ErrorFallback({ detail }: { detail: string }) {
  const i18n = useContext(I18nContext);
  const t = i18n?.t ?? createTranslator('en');

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4">
      <div className="w-full max-w-md rounded-card border border-border bg-card p-6 text-center shadow-card">
        <span className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-danger-soft text-danger">
          <TriangleAlert className="size-5" aria-hidden="true" />
        </span>
        <h1 className="text-lg font-semibold text-foreground">{t('errors.boundary.title')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {t('errors.boundary.body')}
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button onClick={() => window.location.reload()}>
            <RotateCcw aria-hidden="true" />
            {t('errors.boundary.reload')}
          </Button>
          <Button variant="outline" onClick={() => window.location.assign('/')}>
            {t('nav.home')}
          </Button>
        </div>
        {detail ? (
          <details className="mt-5 text-start">
            <summary className="cursor-pointer text-xs text-muted-foreground">
              {t('document.viewer.technicalDetail')}
            </summary>
            <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-muted p-2 text-[11px] text-muted-foreground">
              {detail}
            </pre>
          </details>
        ) : null}
      </div>
    </div>
  );
}
