import {
  ArrowRight,
  BookOpenCheck,
  Clock,
  Database,
  FilePlus2,
  FileText,
  Flame,
  FolderPlus,
  HardDrive,
  Layers,
  LibraryBig,
  Settings,
  Target,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { DocumentIcon } from '@/components/documents/DocumentBadges';
import { SubjectDialog } from '@/components/library/SubjectDialog';
import { UploadDocumentsDialog } from '@/components/library/UploadDocumentsDialog';
import { Button } from '@/components/ui/button';
import { buttonVariants } from '@/components/ui/button-variants';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useLearningAnalytics } from '@/hooks/useAnalytics';
import { useLibrarySnapshot } from '@/hooks/useLibrary';
import { useI18n } from '@/i18n/context';
import { getStorageEstimate, type StorageEstimateInfo } from '@/services/storage/estimate';
import { documentKindLabel } from '@/features/library/presentation';
import { cn } from '@/utils/cn';
import { formatBytes, formatDate, formatRelativeTime } from '@/utils/format';

interface QuickAction {
  key: string;
  labelKey: Parameters<ReturnType<typeof useI18n>['t']>[0];
  hintKey: Parameters<ReturnType<typeof useI18n>['t']>[0];
  icon: LucideIcon;
  onClick?: () => void;
  to?: string;
}

export function DashboardPage() {
  const { t, locale } = useI18n();
  const snapshot = useLibrarySnapshot();
  const analytics = useLearningAnalytics();
  const [subjectDialogOpen, setSubjectDialogOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [storage, setStorage] = useState<StorageEstimateInfo | null>(null);

  const subjects = snapshot?.subjects;
  const documents = snapshot?.documents;
  const documentCount = documents?.length ?? 0;

  useEffect(() => {
    let active = true;
    void getStorageEstimate().then((estimate) => {
      if (active) setStorage(estimate);
    });
    return () => {
      active = false;
    };
  }, [documentCount, subjects?.length]);

  const subjectNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const subject of subjects ?? []) map[subject.id] = subject.name;
    return map;
  }, [subjects]);

  const recentAccessed = useMemo(() => {
    const entries: { at: number; key: string; node: React.ReactNode }[] = [];
    for (const subject of subjects ?? []) {
      if (!subject.lastAccessedAt) continue;
      entries.push({
        at: subject.lastAccessedAt,
        key: `subject-${subject.id}`,
        node: (
          <Link
            to={`/app/library/${subject.id}`}
            className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
              <LibraryBig className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                {subject.name}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t('dashboard.activity.subjectViewed')}
              </span>
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatRelativeTime(subject.lastAccessedAt, locale)}
            </span>
          </Link>
        ),
      });
    }
    for (const document of documents ?? []) {
      if (!document.lastAccessedAt) continue;
      entries.push({
        at: document.lastAccessedAt,
        key: `document-${document.id}`,
        node: (
          <Link
            to={`/app/documents/${document.id}`}
            className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <DocumentIcon kind={document.kind} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                {document.name}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {documentKindLabel(document.kind, t)}
                {subjectNames[document.subjectId] ? ` · ${subjectNames[document.subjectId]}` : ''}
              </span>
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatRelativeTime(document.lastAccessedAt, locale)}
            </span>
          </Link>
        ),
      });
    }
    return entries.sort((a, b) => b.at - a.at).slice(0, 5);
  }, [subjects, documents, locale, subjectNames, t]);

  const recentlyAdded = useMemo(
    () => [...(documents ?? [])].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
    [documents],
  );

  const totalBytes = useMemo(
    () => (documents ?? []).reduce((sum, document) => sum + document.size, 0),
    [documents],
  );

  const quickActions: QuickAction[] = [
    {
      key: 'new-subject',
      labelKey: 'dashboard.quickActions.newSubject',
      hintKey: 'dashboard.quickActions.newSubjectHint',
      icon: FolderPlus,
      onClick: () => setSubjectDialogOpen(true),
    },
    {
      key: 'upload',
      labelKey: 'dashboard.quickActions.upload',
      hintKey: 'dashboard.quickActions.uploadHint',
      icon: FilePlus2,
      onClick: () => setUploadOpen(true),
    },
    {
      key: 'library',
      labelKey: 'dashboard.quickActions.library',
      hintKey: 'dashboard.quickActions.libraryHint',
      icon: LibraryBig,
      to: '/app/library',
    },
    {
      key: 'backup',
      labelKey: 'dashboard.quickActions.settings',
      hintKey: 'dashboard.quickActions.settingsHint',
      icon: Settings,
      to: '/app/settings',
    },
  ];

  const isEmpty = snapshot !== undefined && subjects?.length === 0 && documentCount === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {formatDate(Date.now(), locale)}
          </p>
        }
        title={t('dashboard.greeting')}
        description={t('dashboard.subtitle')}
        actions={
          <>
            <Button variant="outline" onClick={() => setUploadOpen(true)}>
              <FilePlus2 aria-hidden="true" />
              {t('dashboard.quickActions.upload')}
            </Button>
            <Button onClick={() => setSubjectDialogOpen(true)}>
              <FolderPlus aria-hidden="true" />
              {t('dashboard.quickActions.newSubject')}
            </Button>
          </>
        }
      />

      {!snapshot ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-[124px] w-full rounded-card" />
          ))}
        </div>
      ) : isEmpty ? (
        <Card>
          <EmptyState
            icon={LibraryBig}
            title={t('dashboard.empty.title')}
            description={t('dashboard.empty.body')}
            action={
              <Button onClick={() => setSubjectDialogOpen(true)}>
                <FolderPlus aria-hidden="true" />
                {t('dashboard.empty.cta')}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label={t('dashboard.stats.subjects')}
              value={String(subjects?.length ?? 0)}
              hint={t('dashboard.stats.subjectsHint')}
              icon={LibraryBig}
            />
            <StatCard
              label={t('dashboard.stats.documents')}
              value={String(documentCount)}
              hint={t('dashboard.stats.documentsHint')}
              icon={FileText}
            />
            <StatCard
              label={t('dashboard.stats.storage')}
              value={storage?.supported ? formatBytes(storage.usage, locale) : formatBytes(totalBytes, locale)}
              hint={
                storage?.supported && storage.quota > 0
                  ? t('dashboard.stats.storageHint', {
                      quota: formatBytes(storage.quota, locale),
                    })
                  : t('dashboard.stats.storageUnavailable')
              }
              icon={HardDrive}
            />
            <StatCard
              label={t('dashboard.stats.completedExams')}
              value={String(analytics?.completedExams ?? 0)}
              hint={t('dashboard.stats.completedExamsHint')}
              icon={BookOpenCheck}
            />
            <StatCard
              label={t('dashboard.stats.averageScore')}
              value={analytics?.averageScore == null ? '—' : `${analytics.averageScore}%`}
              hint={t('dashboard.stats.averageScoreHint')}
              icon={Target}
            />
            <StatCard
              label={t('dashboard.stats.bestScore')}
              value={analytics?.bestScore == null ? '—' : `${analytics.bestScore}%`}
              hint={t('dashboard.stats.bestScoreHint')}
              icon={TrendingUp}
            />
          </div>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>{t('dashboard.analytics.title')}</CardTitle>
                <CardDescription>{t('dashboard.analytics.body')}</CardDescription>
              </div>
              <Link
                to="/app/progress"
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}
              >
                {t('dashboard.analytics.view')}
              </Link>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  {
                    icon: Flame,
                    value: `${analytics?.currentStreak ?? 0}`,
                    label: t('dashboard.analytics.streak'),
                  },
                  {
                    icon: Layers,
                    value: `${analytics?.reviewCount ?? 0}`,
                    label: t('dashboard.analytics.reviews'),
                  },
                  {
                    icon: Target,
                    value: `${analytics?.pendingCards ?? 0}`,
                    label: t('dashboard.analytics.pending'),
                  },
                  {
                    icon: Clock,
                    value: `${Math.round((analytics?.totalStudySeconds ?? 0) / 60)}m`,
                    label: t('dashboard.analytics.studyTime'),
                  },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg border border-border bg-muted/20 p-2.5">
                    <item.icon className="size-3.5 text-accent" aria-hidden="true" />
                    <p className="mt-1 text-lg font-semibold text-foreground">{item.value}</p>
                    <p className="text-[10px] text-muted-foreground">{item.label}</p>
                  </div>
                ))}
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('dashboard.analytics.lastSeven')}
                </p>
                <div className="flex h-14 items-end gap-1">
                  {(analytics?.dailyActivity ?? []).slice(-7).map((day) => {
                    const max = Math.max(
                      1,
                      ...(analytics?.dailyActivity ?? []).slice(-7).map((entry) => entry.total),
                    );
                    return (
                      <div
                        key={day.date}
                        title={`${day.date}: ${day.total}`}
                        className="flex-1 rounded-t bg-accent/70"
                        style={{ height: `${Math.max(day.total > 0 ? 8 : 2, (day.total / max) * 100)}%` }}
                      />
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-start justify-between">
                <div className="space-y-1">
                  <CardTitle>{t('dashboard.recent.title')}</CardTitle>
                  <CardDescription>{t('dashboard.recent.body')}</CardDescription>
                </div>
                <Clock className="size-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                {recentAccessed.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                    {t('dashboard.recent.empty')}
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {recentAccessed.map((entry) => (
                      <li key={entry.key}>{entry.node}</li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('dashboard.quickActions.title')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {quickActions.map((action) => {
                  const content = (
                    <>
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-accent-soft group-hover:text-accent">
                        <action.icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">
                          {t(action.labelKey)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {t(action.hintKey)}
                        </span>
                      </span>
                      <ArrowRight
                        className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
                        aria-hidden="true"
                      />
                    </>
                  );

                  return action.to ? (
                    <Link
                      key={action.key}
                      to={action.to}
                      className="group flex items-center gap-3 rounded-lg border border-transparent p-2 transition-colors hover:border-border hover:bg-muted/50"
                    >
                      {content}
                    </Link>
                  ) : (
                    <button
                      key={action.key}
                      type="button"
                      onClick={action.onClick}
                      className="group flex w-full items-center gap-3 rounded-lg border border-transparent p-2 text-start transition-colors hover:border-border hover:bg-muted/50"
                    >
                      {content}
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-start justify-between">
              <div className="space-y-1">
                <CardTitle>{t('dashboard.recentAdded.title')}</CardTitle>
                <CardDescription>{t('dashboard.recentAdded.body')}</CardDescription>
              </div>
              <Database className="size-4 text-muted-foreground" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              {recentlyAdded.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                  {t('dashboard.recentAdded.empty')}
                </p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {recentlyAdded.map((document) => (
                    <li key={document.id}>
                      <Link
                        to={`/app/documents/${document.id}`}
                        className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-card text-accent">
                          <DocumentIcon kind={document.kind} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {document.name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {subjectNames[document.subjectId] ?? t('nav.library')}
                            {' · '}
                            {documentKindLabel(document.kind, t)}
                            {' · '}
                            {formatBytes(document.size, locale)}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatDate(document.createdAt, locale)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {subjects && subjects.length > 0 ? (
        <p className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>{t('library.storageWarning')}</span>
          <Link to="/app/settings" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}>
            {t('settings.backup.export')}
          </Link>
        </p>
      ) : null}

      <SubjectDialog open={subjectDialogOpen} onOpenChange={setSubjectDialogOpen} />
      <UploadDocumentsDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        subjects={subjects ?? []}
      />
    </div>
  );
}
