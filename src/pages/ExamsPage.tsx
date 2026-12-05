import { useLiveQuery } from 'dexie-react-hooks';
import {
  ClipboardList,
  Clock,
  FileCheck2,
  ListChecks,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/useToast';
import { useI18n } from '@/i18n/context';
import {
  createExam,
  deleteExam,
  deleteExamTemplate,
  saveExamTemplate,
  approvedCandidates,
} from '@/services/storage/exams';
import { startAttempt } from '@/services/exams/attempts';
import { getDatabase } from '@/services/storage/database';
import { selectByDifficulty, typeDistribution } from '@/services/exams/build';
import type {
  ExamConfig,
  ExamRecord,
  ExamTemplate,
  Question,
  QuestionDifficulty,
  QuestionType,
} from '@/types';
import { cn } from '@/utils/cn';

const ALL_TYPES = Object.keys(QUESTION_TYPE_KEYS) as QuestionType[];
const DIFFICULTIES: QuestionDifficulty[] = ['easy', 'medium', 'hard'];

function defaultConfig(): ExamConfig {
  return {
    subjectIds: [],
    documentIds: [],
    topics: [],
    types: [],
    difficultyCounts: { easy: 5, medium: 5, hard: 5 },
    durationMinutes: 60,
    marksPerQuestion: 1,
    randomizeQuestions: true,
    randomizeOptions: true,
  };
}

function cloneConfig(config: ExamConfig): ExamConfig {
  return {
    ...config,
    subjectIds: [...config.subjectIds],
    documentIds: [...config.documentIds],
    topics: [...config.topics],
    types: [...config.types],
    difficultyCounts: { ...config.difficultyCounts },
  };
}

function FilterPill({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors',
        checked
          ? 'border-accent/40 bg-accent-soft text-foreground'
          : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="size-3 accent-accent"
      />
      {children}
    </label>
  );
}

interface PendingDeletion {
  kind: 'exam' | 'template';
  id: string;
  label: string;
}

export function ExamsPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const data = useLiveQuery(async () => {
    const database = getDatabase();
    const [questions, subjects, documents, exams, templates, attempts] = await Promise.all([
      database.questions.toArray(),
      database.subjects.toArray(),
      database.documents.toArray(),
      database.exams.toArray(),
      database.examTemplates.toArray(),
      database.examAttempts.toArray(),
    ]);
    return {
      questions,
      subjects: subjects.sort((a, b) => a.name.localeCompare(b.name)),
      documents: documents.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      ),
      exams: exams.sort((a, b) => b.createdAt - a.createdAt),
      templates: templates.sort((a, b) => b.updatedAt - a.updatedAt),
      attempts,
    };
  }, []);

  const [title, setTitle] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [config, setConfig] = useState<ExamConfig>(defaultConfig);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rangeStartId, setRangeStartId] = useState('');
  const [rangeEndId, setRangeEndId] = useState('');
  const [pendingDeletion, setPendingDeletion] = useState<PendingDeletion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);

  const questions: Question[] = useMemo(() => data?.questions ?? [], [data?.questions]);
  const subjects = useMemo(() => data?.subjects ?? [], [data?.subjects]);
  const documents = useMemo(() => data?.documents ?? [], [data?.documents]);
  const exams: ExamRecord[] = useMemo(() => data?.exams ?? [], [data?.exams]);
  const templates: ExamTemplate[] = useMemo(() => data?.templates ?? [], [data?.templates]);
  const attempts = useMemo(() => data?.attempts ?? [], [data?.attempts]);
  const approved = useMemo(
    () => questions.filter((question) => question.status === 'approved'),
    [questions],
  );
  const candidates = useMemo(() => approvedCandidates(approved, config), [approved, config]);
  const candidateIds = useMemo(() => new Set(candidates.map((question) => question.id)), [candidates]);
  const selected = useMemo(
    () => candidates.filter((question) => selectedIds.includes(question.id)),
    [candidates, selectedIds],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const totalMarks = selected.length * config.marksPerQuestion;
  const distribution = typeDistribution(selected);
  const selectedSubjects = useMemo(
    () =>
      [
        ...new Set(
          selected
            .map((question) => subjects.find((subject) => subject.id === question.subjectId)?.name)
            .filter((name): name is string => Boolean(name)),
        ),
      ].sort(),
    [selected, subjects],
  );
  const topics = useMemo(
    () =>
      [...new Set(approved.flatMap((question) => question.topics ?? []))]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [approved],
  );
  const visibleDocuments = useMemo(
    () =>
      config.subjectIds.length === 0
        ? documents
        : documents.filter((document) => config.subjectIds.includes(document.subjectId)),
    [documents, config.subjectIds],
  );

  useEffect(() => {
    setSelectedIds((current) => current.filter((id) => candidateIds.has(id)));
  }, [candidateIds]);

  useEffect(() => {
    const visible = new Set(visibleDocuments.map((document) => document.id));
    setRangeStartId((current) => (current && visible.has(current) ? current : ''));
    setRangeEndId((current) => (current && visible.has(current) ? current : ''));
  }, [visibleDocuments]);

  function toggleInArray(values: string[], value: string): string[] {
    return values.includes(value)
      ? values.filter((entry) => entry !== value)
      : [...values, value];
  }

  function setType(type: QuestionType) {
    setConfig((current) => ({
      ...current,
      types: toggleInArray(current.types, type) as QuestionType[],
    }));
  }

  function applyLectureRange() {
    if (visibleDocuments.length === 0) return;
    const startIndex = rangeStartId
      ? visibleDocuments.findIndex((document) => document.id === rangeStartId)
      : 0;
    const endIndex = rangeEndId
      ? visibleDocuments.findIndex((document) => document.id === rangeEndId)
      : visibleDocuments.length - 1;
    if (startIndex < 0 || endIndex < 0) return;
    const [from, to] =
      startIndex <= endIndex ? [startIndex, endIndex] : [endIndex, startIndex];
    setConfig((current) => ({
      ...current,
      documentIds: visibleDocuments.slice(from, to + 1).map((document) => document.id),
    }));
    setSelectedIds([]);
  }

  function autoSelect() {
    const result = selectByDifficulty(candidates, config.difficultyCounts);
    setSelectedIds(result.questions.map((question) => question.id));
    if (Object.values(result.shortfalls).some((count) => count > 0)) {
      toast({ title: t('exams.shortfall'), variant: 'error' });
    }
  }

  async function handleSaveExam() {
    if (!title.trim()) {
      toast({ title: t('exams.titleRequired'), variant: 'error' });
      return;
    }
    if (selected.length === 0) {
      toast({ title: t('exams.noSelection'), variant: 'error' });
      return;
    }
    setSaving(true);
    try {
      await createExam({
        title,
        config,
        selectedQuestionIds: selected.map((question) => question.id),
      });
      toast({ title: t('exams.examSaved'), variant: 'success' });
      setTitle('');
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTemplate() {
    const name = templateName.trim() || title.trim();
    if (!name) {
      toast({ title: t('exams.titleRequired'), variant: 'error' });
      return;
    }
    try {
      await saveExamTemplate(name, config);
      toast({ title: t('exams.templateSaved'), variant: 'success' });
      setTemplateName('');
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    }
  }

  function applyTemplate(template: ExamTemplate) {
    setConfig(cloneConfig(template.config));
    setSelectedIds([]);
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
        description={t('exams.subtitle')}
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
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="size-4 text-accent" aria-hidden="true" />
                {t('exams.build')}
              </CardTitle>
              <CardDescription>{t('exams.filterHint')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {approved.length === 0 ? (
                <Notice tone="warning" title={t('exams.noApproved')}>
                  <Link to="/app/questions" className="font-medium text-accent underline">
                    {t('exams.openBank')}
                  </Link>
                </Notice>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('exams.titleLabel')}
                  <Input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={t('exams.titlePlaceholder')}
                    className="mt-1"
                  />
                </label>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('exams.templateName')}
                  <Input
                    value={templateName}
                    onChange={(event) => setTemplateName(event.target.value)}
                    placeholder={t('exams.templateNamePlaceholder')}
                    className="mt-1"
                  />
                </label>
              </div>

              <div className="space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('exams.scope')}
                </p>
                <div>
                  <p className="mb-1.5 text-[11px] text-muted-foreground">{t('exams.subjects')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {subjects.map((subject) => (
                      <FilterPill
                        key={subject.id}
                        checked={config.subjectIds.includes(subject.id)}
                        onChange={() =>
                          setConfig((current) => {
                            const subjectIds = toggleInArray(current.subjectIds, subject.id);
                            const allowedDocuments = new Set(
                              documents
                                .filter(
                                  (document) =>
                                    subjectIds.length === 0 ||
                                    subjectIds.includes(document.subjectId),
                                )
                                .map((document) => document.id),
                            );
                            return {
                              ...current,
                              subjectIds,
                              documentIds: current.documentIds.filter((id) =>
                                allowedDocuments.has(id),
                              ),
                            };
                          })
                        }
                      >
                        {subject.name}
                      </FilterPill>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-muted-foreground">{t('exams.lectures')}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {t('exams.lectureSelection', {
                        selected:
                          config.documentIds.length === 0
                            ? visibleDocuments.length
                            : config.documentIds.length,
                        total: visibleDocuments.length,
                      })}
                    </p>
                  </div>
                  <div className="mb-2 flex flex-wrap items-end gap-2 rounded-lg border border-border bg-muted/20 p-2">
                    <Button
                      type="button"
                      variant={config.documentIds.length === 0 ? 'default' : 'outline'}
                      size="sm"
                      disabled={visibleDocuments.length === 0}
                      onClick={() =>
                        setConfig((current) => ({ ...current, documentIds: [] }))
                      }
                    >
                      {t('exams.allLectures')}
                    </Button>
                    <label className="text-[10px] font-medium text-muted-foreground">
                      {t('exams.rangeFrom')}
                      <Select
                        value={rangeStartId}
                        onChange={(event) => setRangeStartId(event.target.value)}
                        className="mt-1 h-8 min-w-36 text-xs"
                      >
                        {visibleDocuments.map((document, index) => (
                          <option key={document.id} value={document.id}>
                            {index + 1}. {document.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="text-[10px] font-medium text-muted-foreground">
                      {t('exams.rangeTo')}
                      <Select
                        value={rangeEndId}
                        onChange={(event) => setRangeEndId(event.target.value)}
                        className="mt-1 h-8 min-w-36 text-xs"
                      >
                        {visibleDocuments.map((document, index) => (
                          <option key={document.id} value={document.id}>
                            {index + 1}. {document.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={visibleDocuments.length === 0}
                      onClick={applyLectureRange}
                    >
                      {t('exams.applyRange')}
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleDocuments.map((document, index) => (
                      <FilterPill
                        key={document.id}
                        checked={config.documentIds.includes(document.id)}
                        onChange={() =>
                          setConfig((current) => ({
                            ...current,
                            documentIds: toggleInArray(current.documentIds, document.id),
                          }))
                        }
                      >
                        {index + 1}. {document.name}
                      </FilterPill>
                    ))}
                  </div>
                  {visibleDocuments.length === 0 ? (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {t('exams.noLectures')}
                    </p>
                  ) : null}
                </div>
                <div>
                  <p className="mb-1.5 text-[11px] text-muted-foreground">{t('exams.topics')}</p>
                  {topics.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t('questions.noTopics')}</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {topics.map((topic) => (
                        <FilterPill
                          key={topic}
                          checked={config.topics.includes(topic)}
                          onChange={() =>
                            setConfig((current) => ({
                              ...current,
                              topics: toggleInArray(current.topics, topic),
                            }))
                          }
                        >
                          {topic}
                        </FilterPill>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <p className="mb-1.5 text-[11px] text-muted-foreground">{t('exams.types')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_TYPES.map((type) => (
                      <FilterPill
                        key={type}
                        checked={config.types.includes(type)}
                        onChange={() => setType(type)}
                      >
                        {t(QUESTION_TYPE_KEYS[type])}
                      </FilterPill>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('exams.duration')}
                  <Input
                    type="number"
                    min={1}
                    max={600}
                    value={config.durationMinutes}
                    onChange={(event) =>
                      setConfig((current) => ({
                        ...current,
                        durationMinutes: Number(event.target.value),
                      }))
                    }
                    className="mt-1 h-9"
                  />
                </label>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('exams.marks')}
                  <Input
                    type="number"
                    min={0.25}
                    step={0.25}
                    value={config.marksPerQuestion}
                    onChange={(event) =>
                      setConfig((current) => ({
                        ...current,
                        marksPerQuestion: Number(event.target.value),
                      }))
                    }
                    className="mt-1 h-9"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTIES.map((difficulty) => (
                    <label
                      key={difficulty}
                      className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      {t(`exams.${difficulty}`)}
                      <Input
                        type="number"
                        min={0}
                        max={500}
                        value={config.difficultyCounts[difficulty]}
                        onChange={(event) =>
                          setConfig((current) => ({
                            ...current,
                            difficultyCounts: {
                              ...current.difficultyCounts,
                              [difficulty]: Number(event.target.value),
                            },
                          }))
                        }
                        className="mt-1 h-9"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-foreground">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={config.randomizeQuestions}
                    onChange={(event) =>
                      setConfig((current) => ({
                        ...current,
                        randomizeQuestions: event.target.checked,
                      }))
                    }
                    className="size-4 accent-accent"
                  />
                  {t('exams.randomizeQuestions')}
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={config.randomizeOptions}
                    onChange={(event) =>
                      setConfig((current) => ({
                        ...current,
                        randomizeOptions: event.target.checked,
                      }))
                    }
                    className="size-4 accent-accent"
                  />
                  {t('exams.randomizeOptions')}
                </label>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
            <Card>
              <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle>{t('exams.candidates')}</CardTitle>
                  <CardDescription>
                    {t('exams.selected', { count: selected.length })} / {candidates.length}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={autoSelect} disabled={candidates.length === 0}>
                    <Sparkles aria-hidden="true" />
                    {t('exams.autoSelect')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedIds([])}
                    disabled={selected.length === 0}
                  >
                    {t('exams.clearSelection')}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {candidates.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    {t('exams.noCandidates')}
                  </p>
                ) : (
                  <ul className="max-h-[34rem] space-y-1.5 overflow-y-auto pe-1">
                    {candidates.map((question) => {
                      const document = documents.find((entry) => entry.id === question.documentId);
                      return (
                        <li key={question.id}>
                          <label
                            className={cn(
                              'flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors',
                              selectedSet.has(question.id)
                                ? 'border-accent/40 bg-accent-soft/30'
                                : 'border-border hover:bg-muted/40',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={selectedSet.has(question.id)}
                              onChange={() =>
                                setSelectedIds((current) =>
                                  current.includes(question.id)
                                    ? current.filter((id) => id !== question.id)
                                    : [...current, question.id],
                                )
                              }
                              className="mt-0.5 size-4 shrink-0 accent-accent"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="line-clamp-2 text-foreground">{question.prompt}</span>
                              <span className="mt-1 flex flex-wrap items-center gap-1">
                                <Badge variant="neutral">{t(QUESTION_TYPE_KEYS[question.type])}</Badge>
                                <Badge variant="outline">{t(`exams.${question.difficulty}`)}</Badge>
                                <span className="text-[10px] text-muted-foreground">
                                  {document?.name}
                                </span>
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="self-start">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileCheck2 className="size-4 text-accent" aria-hidden="true" />
                  {t('exams.preview')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: t('exams.questionCount'), value: selected.length },
                    { label: t('exams.totalMarks'), value: Number(totalMarks.toFixed(2)) },
                    { label: t('exams.timeLimit'), value: `${config.durationMinutes} ${t('exams.minutes')}` },
                    {
                      label: t('exams.subjects'),
                      value: selectedSubjects.length,
                    },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-lg border border-border p-2.5">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {stat.label}
                      </p>
                      <p className="mt-0.5 text-lg font-semibold text-foreground">{stat.value}</p>
                    </div>
                  ))}
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('exams.typeDistribution')}
                  </p>
                  {Object.keys(distribution).length === 0 ? (
                    <p className="mt-1 text-xs text-muted-foreground">{t('exams.selectPrompt')}</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-xs">
                      {Object.entries(distribution).map(([type, count]) => (
                        <li key={type} className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">
                            {t(QUESTION_TYPE_KEYS[type as QuestionType])}
                          </span>
                          <span className="font-medium text-foreground">{count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('exams.subjectList')}
                  </p>
                  <p className="mt-1 text-xs text-foreground">
                    {selectedSubjects.length > 0 ? selectedSubjects.join(' · ') : '—'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button onClick={() => void handleSaveExam()} disabled={saving || selected.length === 0}>
                    <Save aria-hidden="true" />
                    {t('exams.save')}
                  </Button>
                  <Button variant="outline" onClick={() => void handleSaveTemplate()}>
                    <RefreshCw aria-hidden="true" />
                    {t('exams.saveTemplate')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('exams.templates')}</CardTitle>
              <CardDescription>{t('exams.templateSummary', {
                count: Object.values(config.difficultyCounts).reduce((sum, count) => sum + count, 0),
                minutes: config.durationMinutes,
                marks: config.marksPerQuestion,
              })}</CardDescription>
            </CardHeader>
            <CardContent>
              {templates.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                  {t('exams.noTemplates')}
                </p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {templates.map((template) => (
                    <li
                      key={template.id}
                      className="flex items-start gap-2 rounded-lg border border-border p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{template.name}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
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
                        {t('exams.apply')}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-danger"
                        aria-label={t('exams.deleteTemplate')}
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
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="size-4 text-accent" aria-hidden="true" />
                {t('exams.saved')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {exams.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title={t('exams.noSaved')}
                  description={t('exams.selectPrompt')}
                />
              ) : (
                <ul className="space-y-2">
                  {exams.map((exam) => (
                    <li key={exam.id} className="rounded-xl border border-border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-medium text-foreground">{exam.title}</p>
                            <Badge variant={exam.status === 'completed' ? 'success' : 'neutral'}>
                              {exam.status === 'completed' ? t('exams.completed') : t('exams.ready')}
                            </Badge>
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span>{t('exams.questions', { count: exam.questions.length })}</span>
                            <span>·</span>
                            <span>{t('exams.totalMarks')}: {exam.totalMarks}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="size-3" aria-hidden="true" />
                              {exam.durationMinutes} {t('exams.minutes')}
                            </span>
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
                  ))}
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
            : t('exams.deleteTemplateTitle')
        }
        description={
          pendingDeletion?.kind === 'exam'
            ? t('exams.deleteExamBody')
            : t('exams.deleteTemplateBody')
        }
        confirmLabel={
          pendingDeletion?.kind === 'exam' ? t('exams.deleteExam') : t('exams.deleteTemplate')
        }
        pending={deleting}
        onConfirm={() => void confirmDeletion()}
      />
    </div>
  );
}
