import {
  ArrowRight,
  Check,
  Download,
  Feather,
  HardDrive,
  Languages,
  LibraryBig,
  Lock,
  ScanText,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandMark } from '@/components/common/BrandMark';
import { LanguageToggle } from '@/components/common/LanguageToggle';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button-variants';
import { Card } from '@/components/ui/card';
import { DocumentIcon } from '@/components/documents/DocumentBadges';
import { useI18n } from '@/i18n/context';
import type { TranslationKey } from '@/i18n';
import { cn } from '@/utils/cn';

const FEATURES: { icon: typeof LibraryBig; title: TranslationKey; body: TranslationKey }[] = [
  { icon: LibraryBig, title: 'landing.feature.library.title', body: 'landing.feature.library.body' },
  { icon: ScanText, title: 'landing.feature.formats.title', body: 'landing.feature.formats.body' },
  { icon: ShieldCheck, title: 'landing.feature.privacy.title', body: 'landing.feature.privacy.body' },
  { icon: WifiOff, title: 'landing.feature.offline.title', body: 'landing.feature.offline.body' },
  { icon: Languages, title: 'landing.feature.bilingual.title', body: 'landing.feature.bilingual.body' },
  { icon: Feather, title: 'landing.feature.focus.title', body: 'landing.feature.focus.body' },
];

const PREVIEW_KINDS = ['pdf', 'docx', 'pptx'] as const;

const PREVIEW_LABEL_KEYS: Record<'pdf' | 'docx' | 'pptx', TranslationKey> = {
  pdf: 'docType.pdf',
  docx: 'docType.docx',
  pptx: 'docType.pptx',
};

export function LandingPage() {
  const { t } = useI18n();

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/"
            aria-label={t('app.name')}
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark />
          </Link>

          <nav
            aria-label={t('nav.primary')}
            className="hidden items-center gap-7 text-sm text-muted-foreground md:flex"
          >
            <a href="#features" className="transition-colors hover:text-foreground">
              {t('landing.nav.features')}
            </a>
            <a href="#privacy" className="transition-colors hover:text-foreground">
              {t('landing.nav.privacy')}
            </a>
            <a href="#free" className="transition-colors hover:text-foreground">
              {t('landing.nav.free')}
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <LanguageToggle />
            <ThemeToggle />
            <Link
              to="/app"
              className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')}
            >
              {t('nav.openApp')}
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content">
        <section className="mx-auto grid max-w-6xl gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-16 lg:pb-24 lg:pt-20">
          <div className="animate-[fade-up_400ms_ease-out]">
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
              {t('landing.eyebrow')}
            </p>
            <h1 className="mt-5 max-w-2xl text-4xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
              {t('landing.title')}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              {t('landing.body')}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/app" className={buttonVariants({ size: 'lg' })}>
                {t('landing.primaryCta')}
                <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
              <a href="#features" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
                {t('landing.secondaryCta')}
              </a>
            </div>
            <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="size-3.5" aria-hidden="true" />
              {t('landing.heroNote')}
            </p>
          </div>

          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute -inset-6 rounded-[2.5rem] bg-accent/5"
            />
            <div className="relative rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('library.title')}
                </span>
                <Badge variant="success">
                  <ShieldCheck className="size-3" aria-hidden="true" />
                  {t('landing.eyebrow')}
                </Badge>
              </div>

              <div className="mt-4 space-y-2">
                {PREVIEW_KINDS.map((kind) => (
                  <div
                    key={kind}
                    className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5"
                  >
                    <span className="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent">
                      <DocumentIcon kind={kind} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {t(PREVIEW_LABEL_KEYS[kind])}
                      </p>
                      <div className="mt-1.5 h-1.5 w-2/3 rounded-full bg-muted" aria-hidden="true" />
                    </div>
                    <span className="rounded-md border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {kind}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-border bg-muted/60 p-3">
                <HardDrive className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {t('landing.privacy.point.local.body')}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="border-t border-border bg-card/40 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {t('landing.features.title')}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                {t('landing.features.body')}
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <Card key={feature.title} className="p-5">
                  <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                    <feature.icon className="size-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold text-foreground">
                    {t(feature.title)}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {t(feature.body)}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section id="privacy" className="bg-sidebar py-16 text-sidebar-foreground sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
                <ShieldCheck className="size-4" aria-hidden="true" />
                {t('landing.nav.privacy')}
              </p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {t('landing.privacy.title')}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-sidebar-muted">
                {t('landing.privacy.body')}
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {(
                [
                  { icon: HardDrive, key: 'local' },
                  { icon: WifiOff, key: 'noUpload' },
                  { icon: Download, key: 'backup' },
                ] as const
              ).map((point) => (
                <div
                  key={point.key}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-5"
                >
                  <point.icon className="size-5 text-accent" aria-hidden="true" />
                  <h3 className="mt-3 text-sm font-semibold text-white">
                    {t(`landing.privacy.point.${point.key}.title`)}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-sidebar-muted">
                    {t(`landing.privacy.point.${point.key}.body`)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="free" className="py-16 sm:py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {t('landing.free.title')}
              </h2>
              <p className="mt-3 max-w-lg text-base leading-relaxed text-muted-foreground">
                {t('landing.free.body')}
              </p>
            </div>
            <Card className="p-6">
              <ul className="space-y-3">
                {(['one', 'two', 'three'] as const).map((key) => (
                  <li key={key} className="flex items-start gap-3">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                      <Check className="size-3" aria-hidden="true" />
                    </span>
                    <span className="text-sm leading-relaxed text-foreground">
                      {t(`landing.free.point.${key}`)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </section>

        <section className="pb-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="relative overflow-hidden rounded-2xl border border-border bg-primary px-6 py-12 text-center sm:px-12">
              <h2 className="text-2xl font-semibold tracking-tight text-primary-foreground sm:text-3xl">
                {t('landing.cta.title')}
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-primary-foreground/80 sm:text-base">
                {t('landing.cta.body')}
              </p>
              <Link
                to="/app"
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'mt-7 bg-white text-primary hover:bg-white/90',
                )}
              >
                {t('landing.primaryCta')}
                <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-2">
            <BrandMark />
            <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
              {t('landing.footer.note')}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>{t('landing.footer.tagline')}</span>
            <LanguageToggle />
          </div>
        </div>
      </footer>
    </div>
  );
}
