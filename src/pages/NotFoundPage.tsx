import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandMark } from '@/components/common/BrandMark';
import { buttonVariants } from '@/components/ui/button-variants';
import { useI18n } from '@/i18n/context';

export function NotFoundPage() {
  const { t } = useI18n();

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-6 w-fit">
          <BrandMark />
        </div>
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Compass className="size-5" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground">
          {t('notFound.title')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t('notFound.body')}</p>
        <Link to="/app" className={`${buttonVariants({ size: 'lg' })} mt-6`}>
          {t('notFound.cta')}
        </Link>
      </div>
    </div>
  );
}
