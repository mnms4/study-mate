import {
  Activity,
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  FileJson2,
  FileSpreadsheet,
  FileText,
  Flame,
  Layers,
  ListTodo,
  Loader2,
  Plus,
  Printer,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { QUESTION_TYPE_KEYS } from '@/components/documents/questions/labels';
import { useLearningAnalytics } from '@/hooks/useAnalytics';
import { useToast } from '@/hooks/useToast';
import { useI18n } from '@/i18n/context';
import { createJsonBackup } from '@/services/backup/json-backup';
import {
  buildPerformanceCsv,
  buildQuestionCsv,
  buildReportHtml,
  buildReportFileName,
  createDocxReport,
  printReport,
} from '@/services/analytics/report';
import {
  createStudyTask,
  dateInputValue,
  dueAtFromDateInput,
  deleteStudyTask,
  setStudyTaskCompleted,
} from '@/services/analytics/tasks';
import { BACKUP_FORMAT_VERSION } from '@/services/backup/format';
import type { LectureProgressStatus, StudyTask, TopicConfidence } from '@/types';
import type { TranslationKey } from '@/i18n/en';
import { downloadBlob } from '@/utils/files';
import { formatCount, formatDate, formatDateTime, intlLocale } from '@/utils/format';
import { cn } from '@/utils/cn';

function confidenceVariant(
  confidence: TopicConfidence,
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (confidence === 'strong') return 'success';
  if (confidence === 'developing') return 'warning';
  if (confidence === 'weak') return 'danger';
  return 'neutral';
}

const LECTURE_STATUS_KEYS: Record<LectureProgressStatus, TranslationKey> = {
  'not-studied': 'progress.lectures.notStudied',
  'studied-not-assessed': 'progress.lectures.studiedNotAssessed',
  insufficient: 'progress.topics.insufficient',
  developing: 'progress.topics.developing',
  strong: 'progress.topics.strong',
  weak: 'progress.topics.weak',
};

function lectureVariant(
  status: LectureProgressStatus,
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'strong') return 'success';
  if (status === 'developing') return 'warning';
  if (status === 'weak') return 'danger';
  return 'neutral';
}

function ActivityBars({
  days,
  locale,
}: {
  days: { at: number; total: number }[];
  locale: 'en' | 'ar';
}) {
  const max = Math.max(1, ...days.map((day) => day.total));
  const weekday = new Intl.DateTimeFormat(intlLocale(locale), { weekday: 'short' });
  return (
    <div className="flex h-28 items-end gap-1.5" aria-hidden="true">
      {days.map((day) => (
        <div key={day.at} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <div className="flex h-20 w-full items-end rounded-md bg-muted/50">
            <div
              className="w-full rounded-md bg-accent/80"
              style={{ height: `${Math.max(day.total > 0 ? 8 : 2, (day.total / max) * 100)}%` }}
            />
          </div>
          <span className="truncate text-[9px] text-muted-foreground">{weekday.format(day.at)}</span>
        </div>
      ))}
    </div>
  );
}

function ScoreTrend({
  points,
}: {
  points: { percentage: number; examTitle: string }[];
}) {
  if (points.length === 0) return null;
  const width = 560;
  const height = 150;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const coordinates = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : index * step;
    const y = height - (Math.max(0, Math.min(100, point.percentage)) / 100) * (height - 20) - 10;
    return `${x},${y}`;
  });
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-40 w-full overflow-visible"
      role="img"
      aria-label="Score trend"
    >
      <line x1="0" y1={height - 10} x2={width} y2={height - 10} className="stroke-border" />
      <line x1="0" y1={height / 2} x2={width} y2={height / 2} className="stroke-border/60" />
      <line x1="0" y1="10" x2={width} y2="10" className="stroke-border/60" />
      <polyline
        points={coordinates.join(' ')}
        fill="none"
        className="stroke-accent"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {coordinates.map((coordinate, index) => {
        const [x, y] = coordinate.split(',').map(Number);
        return (
          <circle
            key={`${points[index]?.examTitle}-${index}`}
            cx={x}
            cy={y}
            r="4"
            className="fill-card stroke-accent"
            strokeWidth="2"
          >
            <title>{`${points[index]?.examTitle}: ${points[index]?.percentage}%`}</title>
          </circle>
        );
      })}
      <text x="0" y={height - 1} className="fill-muted-foreground text-[10px]">
        {points[0]?.examTitle}
      </text>
      <text x={width} y={height - 1} textAnchor="end" className="fill-muted-foreground text-[10px]">
        {points[points.length - 1]?.examTitle}
      </text>
    </svg>
  );
}

function TaskRow({
  task,
  locale,
  onToggle,
  onDelete,
}: {
  task: StudyTask;
  locale: 'en' | 'ar';
  onToggle: (task: StudyTask) => void;
  onDelete: (task: StudyTask) => void;
}) {
  const { t } = useI18n();
  const overdue = task.status === 'open' && task.dueAt < Date.now();
  return (
    <li className="flex items-start gap-2 rounded-xl border border-border p-3">
      <input
        type="checkbox"
        checked={task.status === 'completed'}
        onChange={() => onToggle(task)}
        aria-label={t('progress.planner.toggle', { title: task.title })}
        className="mt-0.5 size-4 shrink-0 accent-accent"
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-sm font-medium text-foreground',
            task.status === 'completed' && 'text-muted-foreground line-through',
          )}
        >
          {task.title}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
          <span>{task.subjectName ?? t('progress.planner.noSubject')}</span>
          <span>·</span>
          <span className={overdue ? 'font-medium text-danger' : undefined}>
            {overdue ? t('progress.planner.overdue') : t('progress.planner.due')}{' '}
            {formatDate(task.dueAt, locale)}
          </span>
        </p>
        {task.notes ? (
          <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{task.notes}</p>
        ) : null}
      </div>
      <Button
        size="icon"
        variant="ghost"
        className="size-7 shrink-0 text-danger"
        aria-label={t('progress.planner.delete')}
        onClick={() => onDelete(task)}
      >
        <Trash2 className="size-3.5" aria-hidden="true" />
      </Button>
    </li>
  );
}

export function ProgressPage() {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const analytics = useLearningAnalytics();
  const [tab, setTab] = useState('overview');
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [dueDate, setDueDate] = useState(dateInputValue(Date.now() + 86_400_000));
  const [notes, setNotes] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  const openTasks = useMemo(
    () => (analytics?.tasks ?? []).filter((task) => task.status === 'open'),
    [analytics?.tasks],
  );
  const completedTasks = useMemo(
    () => (analytics?.tasks ?? []).filter((task) => task.status === 'completed').slice(0, 8),
    [analytics?.tasks],
  );
  const topicGroups = useMemo(() => {
    const topics = analytics?.topics ?? [];
    return {
      strong: topics.filter((topic) => topic.confidence === 'strong'),
      weak: topics.filter((topic) => topic.confidence === 'weak'),
      insufficient: topics.filter((topic) => topic.confidence === 'insufficient'),
    };
  }, [analytics?.topics]);
  const revisionPriorities = useMemo(
    () =>
      (analytics?.topics ?? [])
        .filter((topic) => topic.confidence === 'weak' && !topic.unclassified)
        .sort((a, b) => a.percentage - b.percentage),
    [analytics?.topics],
  );

  async function addTask() {
    if (!title.trim()) {
      toast({ title: t('progress.planner.titleRequired'), variant: 'error' });
      return;
    }
    const dueAt = dueAtFromDateInput(dueDate);
    if (dueAt === null) {
      toast({ title: t('progress.planner.deadlineRequired'), variant: 'error' });
      return;
    }
    setSavingTask(true);
    try {
      await createStudyTask({ title, subjectId: subjectId || undefined, notes, dueAt });
      setTitle('');
      setNotes('');
      toast({ title: t('progress.planner.created'), variant: 'success' });
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setSavingTask(false);
    }
  }

  async function toggleTask(task: StudyTask) {
    try {
      await setStudyTaskCompleted(task.id, task.status !== 'completed');
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    }
  }

  async function removeTask(task: StudyTask) {
    try {
      await deleteStudyTask(task.id);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    }
  }

  function handlePrint() {
    if (!analytics) return;
    printReport(buildReportHtml(analytics, locale));
  }

  async function exportDocx() {
    if (!analytics) return;
    setExporting('docx');
    try {
      const blob = await createDocxReport(analytics, locale);
      downloadBlob(blob, buildReportFileName(locale));
      toast({ title: t('progress.export.done'), variant: 'success' });
    } catch {
      toast({ title: t('progress.export.failed'), variant: 'error' });
    } finally {
      setExporting(null);
    }
  }

  function exportCsv(kind: 'questions' | 'performance') {
    if (!analytics) return;
    const content = kind === 'questions' ? buildQuestionCsv(analytics) : buildPerformanceCsv(analytics);
    const name = `study-mate-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
    downloadBlob(new Blob([content], { type: 'text/csv;charset=utf-8' }), name);
    toast({ title: t('progress.export.done'), variant: 'success' });
  }

  async function exportJson() {
    setExporting('json');
    try {
      const backup = await createJsonBackup();
      downloadBlob(backup.blob, backup.fileName);
      toast({ title: t('progress.export.done'), variant: 'success' });
    } catch {
      toast({ title: t('progress.export.failed'), variant: 'error' });
    } finally {
      setExporting(null);
    }
  }

  if (analytics === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-2/3 max-w-md" />
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <Skeleton key={key} className="h-28 w-full rounded-card" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5">
            <BarChart3 className="size-3.5" aria-hidden="true" />
            {t('nav.progress')}
          </span>
        }
        title={t('progress.title')}
        description={t('progress.subtitle')}
        actions={
          <>
            <Button variant="outline" onClick={handlePrint}>
              <Printer aria-hidden="true" />
              {t('progress.reports.print')}
            </Button>
            <Button onClick={() => void exportDocx()} disabled={exporting === 'docx'}>
              {exporting === 'docx' ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileText aria-hidden="true" />
              )}
              {t('progress.reports.docx')}
            </Button>
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">
            <TrendingUp className="size-3.5" aria-hidden="true" />
            {t('progress.tabs.overview')}
          </TabsTrigger>
          <TabsTrigger value="topics">
            <Target className="size-3.5" aria-hidden="true" />
            {t('progress.tabs.topics')}
          </TabsTrigger>
          <TabsTrigger value="planner">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            {t('progress.tabs.planner')}
          </TabsTrigger>
          <TabsTrigger value="reports">
            <Download className="size-3.5" aria-hidden="true" />
            {t('progress.tabs.reports')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label={t('progress.stats.completedExams')}
              value={formatCount(analytics.completedExams, locale)}
              hint={t('progress.stats.completedHint', { attempts: analytics.completedAttempts })}
              icon={BookOpenCheck}
            />
            <StatCard
              label={t('progress.stats.averageScore')}
              value={analytics.averageScore === null ? '—' : `${analytics.averageScore}%`}
              hint={t('progress.stats.averageHint')}
              icon={Target}
            />
            <StatCard
              label={t('progress.stats.bestScore')}
              value={analytics.bestScore === null ? '—' : `${analytics.bestScore}%`}
              hint={t('progress.stats.bestHint')}
              icon={TrendingUp}
            />
            <StatCard
              label={t('progress.stats.reviews')}
              value={formatCount(analytics.reviewCount, locale)}
              hint={t('progress.stats.reviewsHint')}
              icon={Layers}
            />
            <StatCard
              label={t('progress.stats.pendingCards')}
              value={formatCount(analytics.pendingCards, locale)}
              hint={t('progress.stats.pendingHint')}
              icon={ClipboardList}
            />
            <StatCard
              label={t('progress.stats.streak')}
              value={t('progress.stats.days', { count: analytics.currentStreak })}
              hint={t('progress.stats.streakHint', { longest: analytics.longestStreak })}
              icon={Flame}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('progress.trend.title')}</CardTitle>
                <CardDescription>{t('progress.trend.body')}</CardDescription>
              </CardHeader>
              <CardContent>
                {analytics.scoreTrend.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    {t('progress.trend.empty')}
                  </p>
                ) : (
                  <ScoreTrend points={analytics.scoreTrend} />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('progress.activity.title')}</CardTitle>
                <CardDescription>{t('progress.activity.body')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ActivityBars days={analytics.dailyActivity.slice(-7)} locale={locale} />
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-muted/50 p-2">
                    <p className="text-lg font-semibold text-foreground">
                      {analytics.reviewCount}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {t('progress.activity.reviews')}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2">
                    <p className="text-lg font-semibold text-foreground">
                      {analytics.completedAttempts}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {t('progress.activity.exams')}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2">
                    <p className="text-lg font-semibold text-foreground">
                      {openTasks.length}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {t('progress.activity.tasks')}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('progress.revisions.title')}</CardTitle>
              <CardDescription>{t('progress.revisions.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              {analytics.reviewCount === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t('progress.revisions.empty')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2 text-start font-medium">{t('progress.revisions.date')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.revisions.total')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('flashcards.rating.again')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('flashcards.rating.hard')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('flashcards.rating.good')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('flashcards.rating.easy')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.revisionHistory.slice(-7).map((day) => (
                        <tr key={day.date} className="border-b border-border/60 last:border-0">
                          <td className="px-2 py-2 text-muted-foreground">{formatDate(day.at, locale)}</td>
                          <td className="px-2 py-2 text-end font-medium text-foreground">{day.total}</td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{day.ratings.again}</td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{day.ratings.hard}</td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{day.ratings.good}</td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{day.ratings.easy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('progress.subjects.title')}</CardTitle>
              <CardDescription>{t('progress.subjects.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              {analytics.subjectProgress.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t('progress.subjects.empty')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2 text-start font-medium">{t('progress.subjects.name')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.subjects.documents')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.subjects.questions')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.subjects.exams')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.subjects.average')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.subjects.cards')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.subjects.tasks')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.subjectProgress.map((subject) => (
                        <tr key={subject.subjectId} className="border-b border-border/60 last:border-0">
                          <td className="px-2 py-2 font-medium text-foreground">
                            <Link to={`/app/library/${subject.subjectId}`} className="hover:text-accent">
                              {subject.name}
                            </Link>
                          </td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{subject.documents}</td>
                          <td className="px-2 py-2 text-end text-muted-foreground">
                            {subject.approvedQuestions}/{subject.questions}
                          </td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{subject.attempts}</td>
                          <td className="px-2 py-2 text-end font-medium text-foreground">
                            {subject.averageScore === null ? '—' : `${subject.averageScore}%`}
                          </td>
                          <td className="px-2 py-2 text-end text-muted-foreground">
                            {subject.cards}
                            {subject.dueCards > 0 ? (
                              <span className="text-warning"> · {t('progress.subjects.due', { count: subject.dueCards })}</span>
                            ) : null}
                          </td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{subject.openTasks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('progress.lectures.title')}</CardTitle>
              <CardDescription>{t('progress.lectures.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              {(analytics.lectures ?? []).length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t('progress.lectures.empty')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2 text-start font-medium">{t('progress.lectures.name')}</th>
                        <th className="px-2 py-2 text-start font-medium">{t('progress.lectures.subject')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.lectures.assessed')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.lectures.score')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.lectures.status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(analytics.lectures ?? []).map((lecture) => (
                        <tr
                          key={lecture.documentId}
                          className="border-b border-border/60 last:border-0"
                        >
                          <td className="px-2 py-2 font-medium text-foreground">
                            {lecture.subjectId ? (
                              <Link
                                to={`/app/library/${lecture.subjectId}`}
                                className="hover:text-accent"
                              >
                                {lecture.name}
                              </Link>
                            ) : (
                              lecture.name
                            )}
                            {lecture.weakTopics.length > 0 ? (
                              <p className="mt-0.5 text-[10px] font-normal text-muted-foreground">
                                {t('progress.lectures.weakTopics')}: {lecture.weakTopics.join(' · ')}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-2 py-2 text-muted-foreground">
                            {lecture.subjectName ?? '—'}
                          </td>
                          <td className="px-2 py-2 text-end text-muted-foreground">
                            {lecture.assessedQuestions}
                          </td>
                          <td className="px-2 py-2 text-end font-medium text-foreground">
                            {lecture.percentage === null ? '—' : `${lecture.percentage}%`}
                          </td>
                          <td className="px-2 py-2 text-end">
                            <Badge variant={lectureVariant(lecture.status)}>
                              {t(LECTURE_STATUS_KEYS[lecture.status])}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                {t('progress.lectures.note')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('progress.exams.title')}</CardTitle>
              <CardDescription>{t('progress.exams.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              {analytics.examHistory.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t('progress.exams.empty')}
                </p>
              ) : (
                <ul className="space-y-2">
                  {analytics.examHistory.slice(0, 12).map((exam) => (
                    <li
                      key={exam.attemptId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/app/attempts/${exam.attemptId}`}
                          className="truncate text-sm font-medium text-foreground hover:text-accent"
                        >
                          {exam.examTitle}
                        </Link>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {formatDateTime(exam.submittedAt, locale)} · {exam.correct}{' '}
                          {t('progress.exams.correct')} · {exam.timeSpentSeconds}s
                        </p>
                      </div>
                      <Badge variant={exam.percentage >= 60 ? 'success' : 'warning'}>
                        {exam.score}/{exam.maxScore} · {exam.percentage}%
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="topics" className="space-y-4">
          <Notice tone="info" title={t('progress.topics.ruleTitle')}>
            {t('progress.topics.ruleBody')}
          </Notice>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                key: 'strong' as const,
                items: topicGroups.strong,
                icon: TrendingUp,
                className: 'text-success',
              },
              {
                key: 'weak' as const,
                items: topicGroups.weak,
                icon: Target,
                className: 'text-danger',
              },
              {
                key: 'insufficient' as const,
                items: topicGroups.insufficient,
                icon: Activity,
                className: 'text-muted-foreground',
              },
            ].map((group) => (
              <Card key={group.key} className="p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <group.icon className={cn('size-3.5', group.className)} aria-hidden="true" />
                  {t(`progress.topics.${group.key}`)}
                </p>
                <p className={cn('mt-1 text-3xl font-semibold', group.className)}>
                  {group.items.length}
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                  {group.items.length > 0
                    ? group.items
                        .map((topic) =>
                          topic.unclassified
                            ? t('progress.topics.unclassified')
                            : topic.topic,
                        )
                        .join(' · ')
                    : t('progress.topics.none')}
                </p>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('progress.topics.title')}</CardTitle>
              <CardDescription>{t('progress.topics.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              {analytics.topics.length === 0 ? (
                <EmptyState
                  icon={Target}
                  title={t('progress.topics.empty')}
                  description={t('progress.topics.emptyBody')}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2 text-start font-medium">{t('progress.topics.topic')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.topics.samples')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.topics.accuracy')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.topics.repeated')}</th>
                        <th className="px-2 py-2 text-end font-medium">{t('progress.topics.status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.topics.map((topic) => (
                        <tr key={topic.topic} className="border-b border-border/60 last:border-0">
                          <td className="px-2 py-2 font-medium text-foreground">
                            {topic.unclassified
                              ? t('progress.topics.unclassified')
                              : topic.topic}
                          </td>
                          <td className="px-2 py-2 text-end text-muted-foreground">{topic.questions}</td>
                          <td className="px-2 py-2 text-end font-medium text-foreground">
                            {topic.percentage}%
                          </td>
                          <td className="px-2 py-2 text-end text-muted-foreground">
                            {topic.repeatedMistakes}
                          </td>
                          <td className="px-2 py-2 text-end">
                            <Badge variant={confidenceVariant(topic.confidence)}>
                              {t(`progress.topics.${topic.confidence}`)}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {topicGroups.insufficient.length > 0 ? (
                <p className="mt-3 text-[11px] text-muted-foreground">
                  {t('progress.topics.insufficientNote', { count: topicGroups.insufficient.length })}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('progress.topics.prioritiesTitle')}</CardTitle>
              <CardDescription>{t('progress.topics.prioritiesBody')}</CardDescription>
            </CardHeader>
            <CardContent>
              {revisionPriorities.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t('progress.topics.prioritiesEmpty')}
                </p>
              ) : (
                <ul className="space-y-2">
                  {revisionPriorities.map((topic) => {
                    const typeEntry = Object.entries(topic.incorrectTypes ?? {}).sort(
                      (a, b) => b[1] - a[1],
                    )[0];
                    const typeLabel = typeEntry
                      ? t(QUESTION_TYPE_KEYS[typeEntry[0] as keyof typeof QUESTION_TYPE_KEYS])
                      : null;
                    return (
                      <li
                        key={topic.topic}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground">
                            {t('progress.topics.revisit', { topic: topic.topic })}
                          </p>
                          <p className="mt-1 text-[10px] text-muted-foreground">
                            {topic.documentNames && topic.documentNames.length > 0
                              ? t('progress.topics.inLectures', {
                                  lectures: topic.documentNames.join(' · '),
                                })
                              : t('progress.topics.lectureUnknown')}
                            {typeLabel
                              ? ` · ${t('progress.topics.practiceType', { type: typeLabel })}`
                              : ''}
                          </p>
                        </div>
                        <Badge variant="danger">
                          {topic.percentage}% · {topic.questions}{' '}
                          {t('progress.topics.assessedCount')}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('progress.mistakes.title')}</CardTitle>
              <CardDescription>{t('progress.mistakes.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              {analytics.repeatedMistakes.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t('progress.mistakes.empty')}
                </p>
              ) : (
                <ul className="space-y-2">
                  {analytics.repeatedMistakes.map((question) => (
                    <li
                      key={question.questionId}
                      className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{question.prompt}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {question.subjectName} · {question.topics.join(' · ')} ·{' '}
                          {t('progress.mistakes.attempts', {
                            attempts: question.attempts,
                            incorrect: question.incorrect,
                          })}
                        </p>
                      </div>
                      <Badge variant="danger">{question.accuracy}%</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="planner" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Plus className="size-4 text-accent" aria-hidden="true" />
                  {t('progress.planner.new')}
                </CardTitle>
                <CardDescription>{t('progress.planner.newBody')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('progress.planner.titleLabel')}
                  <Input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={t('progress.planner.titlePlaceholder')}
                    className="mt-1"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('progress.planner.subject')}
                    <Select
                      value={subjectId}
                      onChange={(event) => setSubjectId(event.target.value)}
                      className="mt-1 h-9"
                    >
                      <option value="">{t('progress.planner.noSubject')}</option>
                      {analytics.subjectProgress.map((subject) => (
                        <option key={subject.subjectId} value={subject.subjectId}>
                          {subject.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('progress.planner.deadline')}
                    <Input
                      type="date"
                      value={dueDate}
                      onChange={(event) => setDueDate(event.target.value)}
                      className="mt-1 h-9"
                    />
                  </label>
                </div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('progress.planner.notes')}
                  <Textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    rows={2}
                    className="mt-1"
                    placeholder={t('progress.planner.notesPlaceholder')}
                  />
                </label>
                <Button onClick={() => void addTask()} disabled={savingTask || !title.trim()}>
                  {savingTask ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus aria-hidden="true" />
                  )}
                  {t('progress.planner.add')}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="size-4 text-accent" aria-hidden="true" />
                  {t('progress.planner.upcoming')}
                </CardTitle>
                <CardDescription>{t('progress.planner.upcomingBody')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {analytics.upcomingRevisions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('progress.planner.noUpcoming')}</p>
                ) : (
                  <ul className="space-y-1.5">
                    {analytics.upcomingRevisions.map((day) => (
                      <li
                        key={day.date}
                        className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                      >
                        <span className="text-muted-foreground">{formatDate(day.at, locale)}</span>
                        <Badge variant="outline">
                          {t('progress.planner.cards', { count: day.count })}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
                <Link to="/app/flashcards">
                  <Button variant="outline" size="sm" className="w-full">
                    <Layers aria-hidden="true" />
                    {t('progress.planner.openFlashcards')}
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ListTodo className="size-4 text-accent" aria-hidden="true" />
                {t('progress.planner.tasks')}
              </CardTitle>
              <CardDescription>
                {t('progress.planner.taskSummary', {
                  open: openTasks.length,
                  completed: completedTasks.length,
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {openTasks.length === 0 && completedTasks.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title={t('progress.planner.noTasks')}
                  description={t('progress.planner.noTasksBody')}
                />
              ) : (
                <>
                  {openTasks.length > 0 ? (
                    <ul className="space-y-2">
                      {openTasks.map((task) => (
                        <TaskRow
                          key={task.id}
                          task={task}
                          locale={locale}
                          onToggle={(entry) => void toggleTask(entry)}
                          onDelete={(entry) => void removeTask(entry)}
                        />
                      ))}
                    </ul>
                  ) : null}
                  {completedTasks.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {t('progress.planner.completed')}
                      </p>
                      <ul className="space-y-2">
                        {completedTasks.map((task) => (
                          <TaskRow
                            key={task.id}
                            task={task}
                            locale={locale}
                            onToggle={(entry) => void toggleTask(entry)}
                            onDelete={(entry) => void removeTask(entry)}
                          />
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reports" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Printer className="size-4 text-accent" aria-hidden="true" />
                  {t('progress.reports.title')}
                </CardTitle>
                <CardDescription>{t('progress.reports.body')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="space-y-1 text-xs text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
                    {t('progress.reports.includes.subjects')}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
                    {t('progress.reports.includes.exams')}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
                    {t('progress.reports.includes.topics')}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
                    {t('progress.reports.includes.revisions')}
                  </li>
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={handlePrint}>
                    <Printer aria-hidden="true" />
                    {t('progress.reports.print')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void exportDocx()}
                    disabled={exporting === 'docx'}
                  >
                    {exporting === 'docx' ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <FileText aria-hidden="true" />
                    )}
                    {t('progress.reports.docx')}
                  </Button>
                </div>
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  {t('progress.reports.pdfHint')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileSpreadsheet className="size-4 text-accent" aria-hidden="true" />
                  {t('progress.export.title')}
                </CardTitle>
                <CardDescription>{t('progress.export.body')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button variant="outline" className="w-full justify-start" onClick={() => exportCsv('questions')}>
                  <FileSpreadsheet aria-hidden="true" />
                  {t('progress.export.questions')}
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => exportCsv('performance')}
                >
                  <BarChart3 aria-hidden="true" />
                  {t('progress.export.performance')}
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => void exportJson()}
                  disabled={exporting === 'json'}
                >
                  {exporting === 'json' ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileJson2 aria-hidden="true" />
                  )}
                  {t('progress.export.json')}
                </Button>
                <Link to="/app/settings" className="block">
                  <Button variant="ghost" className="w-full justify-start">
                    <Download aria-hidden="true" />
                    {t('progress.export.archive')}
                  </Button>
                </Link>
                <p className="pt-1 text-[10px] text-muted-foreground">
                  {t('progress.export.version', { version: BACKUP_FORMAT_VERSION })}
                </p>
              </CardContent>
            </Card>
          </div>

          <Notice tone="info" title={t('progress.privacy.title')}>
            {t('progress.privacy.body')}
          </Notice>
        </TabsContent>
      </Tabs>
    </div>
  );
}
