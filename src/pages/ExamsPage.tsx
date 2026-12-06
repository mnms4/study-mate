import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  ClipboardList,
  FileText,
  Layers,
  ListChecks,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { QUESTION_TYPE_KEYS } from '@/components/documents/questions/labels';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/useToast';
import { useI18n } from '@/i18n/context';
import type { TranslationKey } from '@/i18n';
import { startAttempt } from '@/services/exams/attempts';
import {
  EXAM_GENERATABLE_TYPES,
  ExamGenerationError,
  generateExam,
  type ExamGenerationErrorCode,
  type ExamGenerationProgress,
  type ExamGenerationResult,
} from '@/services/exams/generate';
import { getDatabase } from '@/services/storage/database';
import {
  deleteExam,
  deleteExamTemplate,
  saveExamTemplate,
} from '@/services/storage/exams';
import type {
  DocumentMeta,
  ExamConfig,
  ExamDifficultyPreference,
  ExamRecord,
  ExamTemplate,
  QuestionType,
  Subject,
} from '@/types';
import { cn } from '@/utils/cn';

/** Local alias kept explicit so the difficulty array below stays typed. */
type Difficulty = 'easy' | 'medium' | 'hard';

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
const DIFFICULTY_OPTIONS: readonly ExamDifficultyPreference[] = [
  'mixed',
  'easy',
  'medium',
  'hard',
];
const STEPS = ['subject', 'sources', 'settings'] as const;
type Step = (typeof STEPS)[number];

const STEP_KEYS: Record<Step, TranslationKey> = {
  subject: 'examGen.step.subject',
  sources: 'examGen.step.sources',
  settings: 'examGen.step.settings',
};

const STAGE_KEYS: Record<ExamGenerationProgress['stage'], TranslationKey> = {
  reading: 'examGen.progress.reading',
  generating: 'examGen.progress.generating',
  validating: 'examGen.progress.validating',
  assembling: 'examGen.progress.assembling',
};

type SourceAvailability = 'ready' | 'pending' | 'empty' | 'unsupported' | 'error';

const SOURCE_LABEL_KEYS: Record<SourceAvailability, TranslationKey> = {
  ready: 'examGen.source.ready',
  pending: 'examGen.source.pending',
  empty: 'examGen.source.empty',
  unsupported: 'examGen.source.unsupported',
  error: 'examGen.source.error',
};

const ERROR_KEYS: Record<ExamGenerationErrorCode | 'generic', TranslationKey> = {
  'no-subject': 'examGen.error.noSubject',
  'no-sources': 'examGen.error.noSources',
  'no-content': 'examGen.error.noContent',
  'invalid-settings': 'examGen.error.invalidSettings',
  generic: 'examGen.error.generic',
};

interface PendingDeletion {
  kind: 'exam' | 'template';
  id: string;
  label: string;
}

function clampCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(100, Math.max(1, Math.round(value)));
}

function difficultyCountsFor(
  count: number,
  preference: ExamDifficultyPreference,
): Record<Difficulty, number> {
  if (preference === 'mixed') {
    const base = Math.floor(count / 3);
    const remainder = count % 3;
    return {
      easy: base + (remainder > 0 ? 1 : 0),
      medium: base + (remainder > 1 ? 1 : 0),
      hard: base,
    };
  }
  return {
    easy: preference === 'easy' ? count : 0,
    medium: preference === 'medium' ? count : 0,
    hard: preference === 'hard' ? count : 0,
  };
}

export function ExamsPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const data = useLiveQuery(async () => {
    const database = getDatabase();
    const [subjects, documents, contents, structures, exams, templates, attempts] =
      await Promise.all([
        database.subjects.toArray(),
        database.documents.toArray(),
        database.documentContents.toArray(),
        database.documentStructures.toArray(),
        database.exams.toArray(),
        database.examTemplates.toArray(),
        database.examAttempts.toArray(),
      ]);
    return {
      subjects: subjects.sort((a, b) => a.name.localeCompare(b.name)),
      documents: documents.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      ),
      contents,
      structures,
      exams: exams.sort((a, b) => b.createdAt - a.createdAt),
      templates: templates.sort((a, b) => b.updatedAt - a.updatedAt),
      attempts,
    };
  }, []);

  const [step, setStep] = useState<Step>('subject');
  const [subjectId, setSubjectId] = useState('');
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [questionCount, setQuestionCount] = useState(15);
  const [difficulty, setDifficulty] = useState<ExamDifficultyPreference>('mixed');
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>([
    ...EXAM_GENERATABLE_TYPES,
  ]);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [examTitle, setExamTitle] = useState('');
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [progress, setProgress] = useState<ExamGenerationProgress | null>(null);
  const [generationError, setGenerationError] = useState<{
    code: ExamGenerationErrorCode | 'generic';
    sources: ExamGenerationResult['sources'];
  } | null>(null);
  const [result, setResult] = useState<ExamGenerationResult | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [pendingDeletion, setPendingDeletion] = useState<PendingDeletion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const subjects: Subject[] = useMemo(() => data?.subjects ?? [], [data?.subjects]);
  const documents: DocumentMeta[] = useMemo(() => data?.documents ?? [], [data?.documents]);
  const exams: ExamRecord[] = useMemo(() => data?.exams ?? [], [data?.exams]);
  const templates: ExamTemplate[] = useMemo(() => data?.templates ?? [], [data?.templates]);
  const attempts = useMemo(() => data?.attempts ?? [], [data?.attempts]);
  const contentStatus = useMemo(
    () => new Map((data?.contents ?? []).map((content) => [content.documentId, content.status])),
    [data?.contents],
  );
  const structureStatus = useMemo(
    () =>
      new Map((data?.structures ?? []).map((structure) => [structure.documentId, structure.status])),
    [data?.structures],
  );

  const subject = useMemo(
    () => subjects.find((entry) => entry.id === subjectId),
    [subjects, subjectId],
  );
  const subjectDocuments = useMemo(
    () => documents.filter((document) => document.subjectId === subjectId),
    [documents, subjectId],
  );

  function availabilityFor(document: DocumentMeta): SourceAvailability {
    if (document.kind === 'unsupported') return 'unsupported';
    const analysis = structureStatus.get(document.id);
    if (analysis) {
      return analysis === 'ready' ? 'ready' : analysis;
    }
    const extraction = contentStatus.get(document.id);
    if (extraction === 'empty') return 'empty';
    if (extraction === 'error') return 'error';
    return 'pending';
  }

  const selectableDocuments = useMemo(
    () =>
      subjectDocuments.filter((document) => {
        const availability = availabilityFor(document);
        return availability !== 'empty' && availability !== 'unsupported' && availability !== 'error';
      }),
    // availabilityFor reads these maps; both are part of the dependency set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subjectDocuments, contentStatus, structureStatus],
  );

  const selectableIds = useMemo(
    () => new Set(selectableDocuments.map((document) => document.id)),
    [selectableDocuments],
  );
  const selectedDocuments = useMemo(
    () => selectableDocuments.filter((document) => selectedDocumentIds.includes(document.id)),
    [selectableDocuments, selectedDocumentIds],
  );

  useEffect(() => {
    setSelectedDocumentIds(selectableDocuments.map((document) => document.id));
  }, [subjectId, selectableDocuments]);

  const canGenerate =
    Boolean(subject) &&
    selectedDocuments.length > 0 &&
    selectedTypes.length > 0 &&
    !generating;

  function selectSubject(id: string) {
    setSubjectId(id);
    setResult(null);
    setGenerationError(null);
    setStep('sources');
  }

  function toggleDocument(id: string) {
    setSelectedDocumentIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  }

  function toggleType(type: QuestionType) {
    setSelectedTypes((current) =>
      current.includes(type)
        ? current.filter((entry) => entry !== type)
        : EXAM_GENERATABLE_TYPES.filter((entry) => entry === type || current.includes(entry)),
    );
  }

  async function handleGenerate() {
    if (generatingRef.current || !subject) return;
    if (selectedDocuments.length === 0) {
      toast({ title: t('examGen.noSourcesSelected'), variant: 'error' });
      return;
    }
    if (selectedTypes.length === 0) {
      toast({ title: t('examGen.noTypesSelected'), variant: 'error' });
      return;
    }
    generatingRef.current = true;
    setGenerating(true);
    setGenerationError(null);
    setResult(null);
    setProgress({ stage: 'reading' });
    try {
      const generated = await generateExam(
        {
          subjectId: subject.id,
          documentIds: selectedDocuments.map((document) => document.id),
          questionCount,
          difficulty,
          types: selectedTypes,
          durationMinutes,
          title:
            examTitle.trim() || t('examGen.defaultTitle', { subject: subject.name }),
        },
        undefined,
        setProgress,
      );
      setResult(generated);
    } catch (error) {
      setGenerationError(
        error instanceof ExamGenerationError
          ? { code: error.code, sources: error.sources }
          : { code: 'generic', sources: [] },
      );
    } finally {
      generatingRef.current = false;
      setGenerating(false);
      setProgress(null);
    }
  }

  async function openExam(examId: string) {
    try {
      const attempt = await startAttempt(examId);
      navigate(
        attempt.status === 'in-progress'
          ? `/app/exams/${examId}/take`
          : `/app/attempts/${attempt.id}`,
      );
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    }
  }

  async function handleSaveTemplate() {
    if (!subject) return;
    const name = templateName.trim();
    if (!name) return;
    const config: ExamConfig = {
      subjectIds: [subject.id],
      documentIds: selectedDocuments.map((document) => document.id),
      topics: [],
      types: selectedTypes,
      difficultyCounts: difficultyCountsFor(questionCount, difficulty),
      durationMinutes,
      marksPerQuestion: 1,
      randomizeQuestions: true,
      randomizeOptions: true,
    };
    try {
      await saveExamTemplate(name, config);
      setTemplateName('');
      toast({ title: t('examGen.templates.saved'), variant: 'success' });
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    }
  }

  function applyTemplate(template: ExamTemplate) {
    const counts = template.config.difficultyCounts;
    const total = counts.easy + counts.medium + counts.hard;
    const nonZero = DIFFICULTIES.filter((entry) => counts[entry] > 0);
    setQuestionCount(clampCount(total > 0 ? total : 15));
    setDifficulty(nonZero.length === 1 ? nonZero[0]! : 'mixed');
    const types = template.config.types.filter((type): type is QuestionType =>
      EXAM_GENERATABLE_TYPES.includes(type),
    );
    setSelectedTypes(types.length > 0 ? types : [...EXAM_GENERATABLE_TYPES]);
    setDurationMinutes(template.config.durationMinutes);
    setStep('settings');
  }

  async function confirmDeletion() {
    if (!pendingDeletion) return;
    setDeleting(true);
    try {
      if (pendingDeletion.kind === 'exam') {
        await deleteExam(pendingDeletion.id);
      } else {
        await deleteExamTemplate(pendingDeletion.id);
      }
      setPendingDeletion(null);
    } catch {
      toast({ title: t('exams.completedLocked'), variant: 'error' });
    } finally {
      setDeleting(false);
    }
  }

  const stepIndex = STEPS.indexOf(step);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5">
            <ClipboardList className="size-3.5" aria-hidden="true" />
            {t('nav.exams')}
          </span>
        }
        title={t('exams.title')}
        description={t('examGen.subtitle')}
        actions={
          <Link to="/app/questions">
            <Button variant="outline">
              <ListChecks aria-hidden="true" />
              {t('exams.openBank')}
            </Button>
          </Link>
        }
      />

      {data === undefined ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : result ? (
        <ReadyExam
          result={result}
          onStart={() => void openExam(result.exam.id)}
          onAnother={() => {
            setResult(null);
            setExamTitle('');
            setStep('settings');
          }}
          onAddSources={() => {
            setResult(null);
            setStep('sources');
          }}
          onReduce={() => {
            setQuestionCount(clampCount(result.actualCount));
            setResult(null);
            setStep('settings');
          }}
        />
      ) : (
        <>
          <ol
            className="grid gap-2 sm:grid-cols-3"
            aria-label={t('examGen.steps')}
          >
            {STEPS.map((entry, index) => {
              const current = entry === step;
              const complete = index < stepIndex;
              return (
                <li
                  key={entry}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border p-3 text-sm',
                    current
                      ? 'border-accent/40 bg-accent-soft text-foreground'
                      : 'border-border bg-card text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold',
                      current
                        ? 'bg-accent text-primary-foreground'
                        : complete
                          ? 'bg-success-soft text-success'
                          : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {complete ? (
                      <Check className="size-3.5" aria-hidden="true" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span className="font-medium">{t(STEP_KEYS[entry])}</span>
                </li>
              );
            })}
          </ol>

          {generating ? (
            <Notice tone="info" title={t('examGen.generating')}>
              <p aria-live="polite">
                {progress ? t(STAGE_KEYS[progress.stage]) : t('examGen.progress.reading')}
                {progress?.documentName ? ` · ${progress.documentName}` : ''}
              </p>
              <p className="mt-1 text-xs">{t('examGen.generatingHint')}</p>
            </Notice>
          ) : null}

          {generationError ? (
            <Notice tone="danger" title={t('examGen.error.title')}>
              <p>{t(ERROR_KEYS[generationError.code])}</p>
              {generationError.sources.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs">
                  {generationError.sources.map((source) => (
                    <li key={source.documentId}>
                      <span className="font-medium text-foreground">{source.documentName}</span>
                      {' · '}
                      {t(SOURCE_LABEL_KEYS[source.status])}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void handleGenerate()}>
                  <RefreshCw aria-hidden="true" />
                  {t('examGen.error.retry')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setGenerationError(null);
                    setStep('sources');
                  }}
                >
                  {t('examGen.error.chooseSources')}
                </Button>
              </div>
            </Notice>
          ) : null}

          {step === 'subject' ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BookOpen className="size-4 text-accent" aria-hidden="true" />
                  {t('examGen.subject.title')}
                </CardTitle>
                <CardDescription>{t('examGen.subject.body')}</CardDescription>
              </CardHeader>
              <CardContent>
                {subjects.length === 0 ? (
                  <EmptyState
                    icon={BookOpen}
                    title={t('examGen.subject.emptyTitle')}
                    description={t('examGen.subject.emptyBody')}
                    action={
                      <Link to="/app/library">
                        <Button>
                          <Plus aria-hidden="true" />
                          {t('examGen.subject.create')}
                        </Button>
                      </Link>
                    }
                  />
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {subjects.map((entry) => {
                      const selected = entry.id === subjectId;
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => selectSubject(entry.id)}
                            className={cn(
                              'flex w-full items-center gap-3 rounded-xl border p-4 text-start transition-colors',
                              selected
                                ? 'border-accent/50 bg-accent-soft'
                                : 'border-border bg-card hover:bg-muted/40',
                            )}
                          >
                            <span
                              className={cn(
                                'grid size-9 shrink-0 place-items-center rounded-lg',
                                selected
                                  ? 'bg-accent text-primary-foreground'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              <Layers className="size-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-foreground">
                                {entry.name}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {entry.courseCode || t('examGen.subject.noCode')}
                              </span>
                            </span>
                            {selected ? (
                              <CheckCircle2
                                className="size-4 shrink-0 text-accent"
                                aria-hidden="true"
                              />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}

          {step === 'sources' ? (
            <Card>
              <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <FileText className="size-4 text-accent" aria-hidden="true" />
                    {t('examGen.sources.title', { subject: subject?.name ?? '' })}
                  </CardTitle>
                  <CardDescription>{t('examGen.sources.body')}</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral">
                    {t('examGen.sources.selectedCount', {
                      selected: selectedDocuments.length,
                      total: selectableDocuments.length,
                    })}
                  </Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={selectableDocuments.length === 0}
                    onClick={() =>
                      setSelectedDocumentIds(selectableDocuments.map((document) => document.id))
                    }
                  >
                    {t('examGen.sources.selectAll')}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {subjectDocuments.length === 0 ? (
                  <EmptyState
                    icon={FileText}
                    title={t('examGen.sources.emptyTitle')}
                    description={t('examGen.sources.emptyBody')}
                    action={
                      <Link to="/app/library">
                        <Button variant="outline">
                          <Plus aria-hidden="true" />
                          {t('examGen.sources.openSubject')}
                        </Button>
                      </Link>
                    }
                  />
                ) : (
                  <ul className="space-y-1.5">
                    {subjectDocuments.map((document) => {
                      const availability = availabilityFor(document);
                      const selectable = selectableIds.has(document.id);
                      const checked = selectedDocumentIds.includes(document.id);
                      return (
                        <li key={document.id}>
                          <label
                            className={cn(
                              'flex items-start gap-3 rounded-xl border p-3 text-sm transition-colors',
                              selectable
                                ? 'cursor-pointer border-border hover:bg-muted/40'
                                : 'cursor-not-allowed border-dashed border-border opacity-70',
                              checked && selectable ? 'border-accent/40 bg-accent-soft/30' : '',
                            )}
                          >
                            <input
                              type="checkbox"
                              className="mt-0.5 size-4 shrink-0 accent-accent"
                              checked={checked}
                              disabled={!selectable}
                              onChange={() => toggleDocument(document.id)}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-foreground">
                                {document.name}
                              </span>
                              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                {t('examGen.sources.documentMeta', {
                                  type: document.kind.toUpperCase(),
                                  size: `${Math.max(1, Math.round(document.size / 1024))} KB`,
                                })}
                              </span>
                            </span>
                            <Badge
                              variant={
                                availability === 'ready'
                                  ? 'success'
                                  : availability === 'error'
                                    ? 'danger'
                                    : availability === 'empty'
                                      ? 'warning'
                                      : 'neutral'
                              }
                            >
                              {t(SOURCE_LABEL_KEYS[availability])}
                            </Badge>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {selectableDocuments.length === 0 && subjectDocuments.length > 0 ? (
                  <Notice tone="warning" title={t('examGen.sources.noneUsable.title')}>
                    {t('examGen.sources.noneUsable.body')}
                  </Notice>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <Button
                    variant="ghost"
                    onClick={() => setStep('subject')}
                    disabled={generating}
                  >
                    <ArrowLeft className="rtl:rotate-180" aria-hidden="true" />
                    {t('examGen.back')}
                  </Button>
                  <Button
                    onClick={() => setStep('settings')}
                    disabled={selectedDocuments.length === 0 || generating}
                  >
                    {t('examGen.continue')}
                    <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {step === 'settings' ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="size-4 text-accent" aria-hidden="true" />
                  {t('examGen.settings.title')}
                </CardTitle>
                <CardDescription>{t('examGen.settings.body')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="rounded-lg border border-accent/25 bg-accent-soft/30 px-3 py-2 text-[11px] leading-relaxed text-foreground">
                  {t('examGen.qualityNote')}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="exam-question-count"
                      className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      {t('examGen.settings.count')}
                    </label>
                    <Input
                      id="exam-question-count"
                      type="number"
                      min={1}
                      max={100}
                      value={questionCount}
                      onChange={(event) => setQuestionCount(clampCount(Number(event.target.value)))}
                      className="mt-1 h-9"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {t('examGen.settings.countHint')}
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor="exam-duration"
                      className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      {t('examGen.settings.duration')}
                    </label>
                    <Input
                      id="exam-duration"
                      type="number"
                      min={1}
                      max={600}
                      value={durationMinutes}
                      onChange={(event) =>
                        setDurationMinutes(
                          Math.min(600, Math.max(1, Math.round(Number(event.target.value) || 1))),
                        )
                      }
                      className="mt-1 h-9"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {t('examGen.settings.durationHint')}
                    </p>
                  </div>
                </div>

                <fieldset>
                  <legend className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('examGen.settings.difficulty')}
                  </legend>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {DIFFICULTY_OPTIONS.map((option) => (
                      <label
                        key={option}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors',
                          difficulty === option
                            ? 'border-accent/40 bg-accent-soft text-foreground'
                            : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <input
                          type="radio"
                          name="exam-difficulty"
                          value={option}
                          checked={difficulty === option}
                          onChange={() => setDifficulty(option)}
                          className="size-3 accent-accent"
                        />
                        {t(`examGen.difficulty.${option}` as TranslationKey)}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {t('examGen.settings.difficultyHint')}
                  </p>
                </fieldset>

                <fieldset>
                  <legend className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('examGen.settings.types')}
                  </legend>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {EXAM_GENERATABLE_TYPES.map((type) => (
                      <label
                        key={type}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors',
                          selectedTypes.includes(type)
                            ? 'border-accent/40 bg-accent-soft text-foreground'
                            : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={selectedTypes.includes(type)}
                          onChange={() => toggleType(type)}
                          className="size-3 accent-accent"
                        />
                        {t(QUESTION_TYPE_KEYS[type])}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {t('examGen.settings.typesHint')}
                  </p>
                  {selectedTypes.length === 0 ? (
                    <p className="mt-1 text-[11px] font-medium text-danger">
                      {t('examGen.settings.typesRequired')}
                    </p>
                  ) : null}
                </fieldset>

                <div>
                  <label
                    htmlFor="exam-title"
                    className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    {t('examGen.settings.titleLabel')}
                  </label>
                  <Input
                    id="exam-title"
                    value={examTitle}
                    onChange={(event) => setExamTitle(event.target.value)}
                    placeholder={t('examGen.settings.titlePlaceholder', {
                      subject: subject?.name ?? '',
                    })}
                    className="mt-1"
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {t('examGen.settings.titleHint')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <Button
                    variant="ghost"
                    onClick={() => setStep('sources')}
                    disabled={generating}
                  >
                    <ArrowLeft className="rtl:rotate-180" aria-hidden="true" />
                    {t('examGen.back')}
                  </Button>
                  <Button
                    size="lg"
                    onClick={() => void handleGenerate()}
                    disabled={!canGenerate}
                  >
                    {generating ? (
                      <Loader2 className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles aria-hidden="true" />
                    )}
                    {generating ? t('examGen.generating') : t('examGen.generate')}
                  </Button>
                </div>

                <details className="rounded-lg border border-border bg-muted/20 p-3">
                  <summary className="cursor-pointer text-xs font-medium text-foreground">
                    {t('examGen.templates.title')}
                  </summary>
                  <div className="mt-3 space-y-3">
                    <p className="text-[11px] text-muted-foreground">
                      {t('examGen.templates.body')}
                    </p>
                    <div className="flex flex-wrap items-end gap-2">
                      <label
                        htmlFor="exam-template-name"
                        className="min-w-48 flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                      >
                        {t('examGen.templates.name')}
                        <Input
                          id="exam-template-name"
                          value={templateName}
                          onChange={(event) => setTemplateName(event.target.value)}
                          placeholder={t('examGen.templates.namePlaceholder')}
                          className="mt-1 h-9"
                        />
                      </label>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleSaveTemplate()}
                        disabled={!templateName.trim() || !subject}
                      >
                        <Save aria-hidden="true" />
                        {t('examGen.templates.save')}
                      </Button>
                    </div>
                    {templates.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">
                        {t('examGen.templates.empty')}
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {templates.map((template) => (
                          <li
                            key={template.id}
                            className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium text-foreground">
                                {template.name}
                              </p>
                              <p className="text-[10px] text-muted-foreground">
                                {t('exams.configSummary', {
                                  questions: Object.values(template.config.difficultyCounts).reduce(
                                    (sum, count) => sum + count,
                                    0,
                                  ),
                                  marks: template.config.marksPerQuestion,
                                  minutes: template.config.durationMinutes,
                                })}
                              </p>
                            </div>
                            <Button size="sm" variant="outline" onClick={() => applyTemplate(template)}>
                              {t('examGen.templates.apply')}
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8 text-danger"
                              aria-label={t('examGen.templates.delete')}
                              onClick={() =>
                                setPendingDeletion({
                                  kind: 'template',
                                  id: template.id,
                                  label: template.name,
                                })
                              }
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </details>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="size-4 text-accent" aria-hidden="true" />
                {t('exams.saved')}
              </CardTitle>
              <CardDescription>{t('examGen.saved.body')}</CardDescription>
            </CardHeader>
            <CardContent>
              {exams.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title={t('exams.noSaved')}
                  description={t('examGen.saved.emptyBody')}
                />
              ) : (
                <ul className="space-y-2">
                  {exams.map((exam) => {
                    const generation = exam.generation;
                    return (
                      <li key={exam.id} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-medium text-foreground">
                                {exam.title}
                              </p>
                              <Badge variant={exam.status === 'completed' ? 'success' : 'neutral'}>
                                {exam.status === 'completed'
                                  ? t('exams.completed')
                                  : t('exams.ready')}
                              </Badge>
                            </div>
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                              <span>{t('exams.questions', { count: exam.questions.length })}</span>
                              <span>·</span>
                              <span>
                                {t('exams.totalMarks')}: {exam.totalMarks}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="size-3" aria-hidden="true" />
                                {exam.durationMinutes} {t('exams.minutes')}
                              </span>
                              {generation ? (
                                <>
                                  <span>·</span>
                                  <span>
                                    {t('examGen.saved.generatedFrom', {
                                      count: generation.documentNames.length,
                                    })}
                                  </span>
                                </>
                              ) : null}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {attempts
                              .filter((attempt) => attempt.examId === exam.id)
                              .sort((a, b) => b.startedAt - a.startedAt)
                              .slice(0, 1)
                              .map((attempt) =>
                                attempt.status === 'in-progress' ? (
                                  <Link key={attempt.id} to={`/app/exams/${exam.id}/take`}>
                                    <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                                      {t('exams.resume')}
                                    </Button>
                                  </Link>
                                ) : (
                                  <Link key={attempt.id} to={`/app/attempts/${attempt.id}`}>
                                    <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]">
                                      {t('exams.lastResult')}
                                    </Button>
                                  </Link>
                                ),
                              )}
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => void openExam(exam.id)}
                            >
                              {attempts.some((attempt) => attempt.examId === exam.id)
                                ? t('exams.retake')
                                : t('exams.start')}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[11px] text-danger"
                              disabled={exam.status === 'completed'}
                              title={
                                exam.status === 'completed' ? t('exams.completedLocked') : undefined
                              }
                              onClick={() =>
                                setPendingDeletion({
                                  kind: 'exam',
                                  id: exam.id,
                                  label: exam.title,
                                })
                              }
                            >
                              <Trash2 className="size-3" aria-hidden="true" />
                              {t('exams.deleteExam')}
                            </Button>
                          </div>
                        </div>
                        <details className="mt-2 border-t border-border/70 pt-2">
                          <summary className="cursor-pointer text-[11px] text-muted-foreground">
                            {t('exams.details')}
                          </summary>
                          <ol className="mt-2 space-y-1.5">
                            {exam.questions.map((question, index) => (
                              <li key={`${exam.id}-${question.questionId}`} className="text-xs">
                                <span className="font-medium text-foreground">{index + 1}.</span>{' '}
                                <span className="text-foreground">{question.prompt}</span>{' '}
                                <span className="text-[10px] text-muted-foreground">
                                  ({question.subjectName} · {question.documentName})
                                </span>
                              </li>
                            ))}
                          </ol>
                        </details>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <ConfirmDialog
        open={pendingDeletion !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeletion(null);
        }}
        title={
          pendingDeletion?.kind === 'exam'
            ? t('exams.deleteExamTitle')
            : t('examGen.templates.deleteTitle')
        }
        description={
          pendingDeletion?.kind === 'exam'
            ? t('exams.deleteExamBody')
            : t('examGen.templates.deleteBody')
        }
        confirmLabel={
          pendingDeletion?.kind === 'exam'
            ? t('exams.deleteExam')
            : t('examGen.templates.delete')
        }
        pending={deleting}
        onConfirm={() => void confirmDeletion()}
      />
    </div>
  );
}

function ReadyExam({
  result,
  onStart,
  onAnother,
  onAddSources,
  onReduce,
}: {
  result: ExamGenerationResult;
  onStart: () => void;
  onAnother: () => void;
  onAddSources: () => void;
  onReduce: () => void;
}) {
  const { t } = useI18n();
  const generation = result.exam.generation;
  const documentNames = generation?.documentNames ?? result.sources.map((source) => source.documentName);
  const typeCounts = result.typeCounts;
  const activeTypes = EXAM_GENERATABLE_TYPES.filter((type) => (typeCounts[type] ?? 0) > 0);

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="border-b border-accent/20 bg-accent-soft/40 p-5">
          <div className="flex flex-wrap items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-success-soft text-success">
              <CheckCircle2 className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">
                {t('examGen.ready.title')}
              </p>
              <h2 className="mt-0.5 text-xl font-semibold tracking-tight text-foreground">
                {result.exam.title}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('examGen.ready.subtitle', {
                  subject: result.subjectName,
                  count: result.actualCount,
                })}
              </p>
            </div>
          </div>
        </div>
        <CardContent className="space-y-5 pt-5">
          {result.shortfallReason ? (
            <Notice tone="warning" title={t('examGen.shortfall.title')}>
              <p>
                {t('examGen.shortfall.body', {
                  actual: result.actualCount,
                  requested: result.requestedCount,
                })}
              </p>
              <p className="mt-1 text-xs">{t('examGen.shortfall.hint')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={onAddSources}>
                  {t('examGen.shortfall.addSources')}
                </Button>
                <Button size="sm" variant="ghost" onClick={onReduce}>
                  {t('examGen.shortfall.reduce', { count: result.actualCount })}
                </Button>
              </div>
            </Notice>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              {
                label: t('examGen.ready.questions'),
                value: String(result.actualCount),
                muted: false,
              },
              {
                label: t('examGen.ready.requested'),
                value: String(result.requestedCount),
                muted: true,
              },
              {
                label: t('examGen.ready.duration'),
                value: `${result.exam.durationMinutes} ${t('exams.minutes')}`,
                muted: false,
              },
              {
                label: t('examGen.ready.marks'),
                value: String(result.exam.totalMarks),
                muted: false,
              },
            ].map((stat) => (
              <div key={stat.label} className="rounded-lg border border-border p-3">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {stat.label}
                </p>
                <p
                  className={cn(
                    'mt-0.5 text-lg font-semibold',
                    stat.muted ? 'text-muted-foreground' : 'text-foreground',
                  )}
                >
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('examGen.ready.subject')}
              </p>
              <p className="mt-1 text-sm font-medium text-foreground">{result.subjectName}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {t('examGen.ready.lectureCount', { count: documentNames.length })}
              </p>
              <ul className="mt-2 space-y-1 text-xs text-foreground">
                {documentNames.map((name) => (
                  <li key={name} className="flex items-center gap-1.5">
                    <FileText className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{name}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('examGen.ready.typeDistribution')}
              </p>
              <ul className="mt-1.5 space-y-1 text-xs">
                {activeTypes.map((type) => (
                  <li key={type} className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t(QUESTION_TYPE_KEYS[type])}</span>
                    <span className="font-medium text-foreground">{typeCounts[type]}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('examGen.ready.difficultyDistribution')}
              </p>
              <ul className="mt-1.5 space-y-1 text-xs">
                {DIFFICULTIES.map((entry) => (
                  <li key={entry} className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {t(`examGen.difficulty.${entry}` as TranslationKey)}
                    </span>
                    <span className="font-medium text-foreground">
                      {result.difficultyCounts[entry]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('examGen.ready.coverage')}
            </p>
            <ul className="mt-1.5 space-y-1">
              {result.sources.map((source) => (
                <li
                  key={source.documentId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs"
                >
                  <span className="min-w-0 flex-1 truncate text-foreground">
                    {source.documentName}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground">
                      {t('examGen.ready.coverageCount', { count: source.questionCount })}
                    </span>
                    {source.status !== 'ready' ? (
                      <Badge variant={source.status === 'error' ? 'danger' : 'neutral'}>
                        {t(SOURCE_LABEL_KEYS[source.status])}
                      </Badge>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
            {t('examGen.ready.autoNote')}
          </p>

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button size="lg" onClick={onStart}>
              <Play aria-hidden="true" />
              {t('examGen.ready.start')}
            </Button>
            <Button variant="outline" onClick={onAnother}>
              <Plus aria-hidden="true" />
              {t('examGen.ready.another')}
            </Button>
            <span className="sr-only" aria-live="polite">
              {t('examGen.ready.announce', { count: result.actualCount })}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
