import { Check, ChevronLeft, ChevronRight, Clock, Flag, Save } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { QUESTION_TYPE_KEYS } from '@/components/documents/questions/labels';
import { useI18n } from '@/i18n/context';
import {
  remainingSeconds,
  saveAttemptAnswers,
  startAttempt,
  submitAttempt,
} from '@/services/exams/attempts';
import { getDatabase } from '@/services/storage/database';
import type {
  ExamAnswer,
  ExamAttempt,
  ExamQuestionSnapshot,
  ExamRecord,
} from '@/types';
import { cn } from '@/utils/cn';

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
    : `${minutes}:${String(rest).padStart(2, '0')}`;
}

function AnswerEditor({
  question,
  answer,
  onChange,
}: {
  question: ExamQuestionSnapshot;
  answer: ExamAnswer;
  onChange: (answer: ExamAnswer) => void;
}) {
  const { t } = useI18n();
  const patch = (next: Partial<ExamAnswer>) => onChange({ ...answer, ...next });
  const selectedIds = answer.selectedOptionIds ?? [];

  if (question.type === 'mcq') {
    return (
      <div className="space-y-2" role="radiogroup">
        {question.options.map((option, index) => (
          <label
            key={option.id}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors',
              answer.selectedOptionId === option.id
                ? 'border-accent/50 bg-accent-soft/50'
                : 'border-border hover:bg-muted/40',
            )}
          >
            <input
              type="radio"
              name={`answer-${question.questionId}`}
              checked={answer.selectedOptionId === option.id}
              onChange={() => patch({ selectedOptionId: option.id })}
              className="mt-0.5 size-4 accent-accent"
            />
            <span className="font-semibold text-muted-foreground">
              {String.fromCharCode(65 + index)}.
            </span>
            <span className="min-w-0 flex-1 text-foreground">{option.text}</span>
          </label>
        ))}
      </div>
    );
  }

  if (question.type === 'multiple-answer') {
    return (
      <div className="space-y-2">
        {question.options.map((option, index) => (
          <label
            key={option.id}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors',
              selectedIds.includes(option.id)
                ? 'border-accent/50 bg-accent-soft/50'
                : 'border-border hover:bg-muted/40',
            )}
          >
            <input
              type="checkbox"
              checked={selectedIds.includes(option.id)}
              onChange={() =>
                patch({
                  selectedOptionIds: selectedIds.includes(option.id)
                    ? selectedIds.filter((id) => id !== option.id)
                    : [...selectedIds, option.id],
                })
              }
              className="mt-0.5 size-4 accent-accent"
            />
            <span className="font-semibold text-muted-foreground">
              {String.fromCharCode(65 + index)}.
            </span>
            <span className="min-w-0 flex-1 text-foreground">{option.text}</span>
          </label>
        ))}
      </div>
    );
  }

  if (question.type === 'true-false') {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {[true, false].map((value) => (
          <button
            key={String(value)}
            type="button"
            onClick={() => patch({ answerBoolean: value })}
            className={cn(
              'rounded-xl border px-4 py-4 text-sm font-medium transition-colors',
              answer.answerBoolean === value
                ? 'border-accent/50 bg-accent-soft text-foreground'
                : 'border-border text-muted-foreground hover:bg-muted/40 hover:text-foreground',
            )}
          >
            {value ? t('questions.true') : t('questions.false')}
          </button>
        ))}
      </div>
    );
  }

  if (question.type === 'fill-blank') {
    return (
      <div className="space-y-3">
        {question.blanks?.map((blank, index) => (
          <label key={blank.id} className="block text-xs font-medium text-muted-foreground">
            {t('questions.blank', { number: index + 1 })}
            <Input
              value={answer.blanks?.[index] ?? ''}
              onChange={(event) => {
                const blanks = [...(answer.blanks ?? [])];
                blanks[index] = event.target.value;
                patch({ blanks });
              }}
              className="mt-1"
            />
          </label>
        ))}
      </div>
    );
  }

  if (question.type === 'matching') {
    const pairs = question.pairs ?? [];
    return (
      <div className="space-y-2">
        {pairs.map((pair) => (
          <div key={pair.id} className="grid items-center gap-2 sm:grid-cols-[1fr_1.5fr]">
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm font-medium text-foreground">
              {pair.left}
            </p>
            <select
              value={answer.pairs?.[pair.id] ?? ''}
              onChange={(event) =>
                patch({
                  pairs: { ...(answer.pairs ?? {}), [pair.id]: event.target.value },
                })
              }
              aria-label={t('simulator.matchFor', { term: pair.left })}
              className="h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground"
            >
              <option value="">{t('simulator.chooseMatch')}</option>
              {pairs.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.right}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    );
  }

  if (question.type === 'numerical') {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted-foreground">
          {t('simulator.numericValue')}
          <Input
            type="number"
            step="any"
            value={answer.numericValue ?? ''}
            onChange={(event) =>
              patch({
                numericValue:
                  event.target.value === '' ? undefined : Number(event.target.value),
              })
            }
            className="mt-1"
          />
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          {t('simulator.unit')}
          <Input
            value={answer.unit ?? ''}
            onChange={(event) => patch({ unit: event.target.value })}
            className="mt-1"
            placeholder={question.numerical?.answer.unit}
          />
        </label>
      </div>
    );
  }

  return (
    <label className="block text-xs font-medium text-muted-foreground">
      {question.type === 'essay' ? t('simulator.essayAnswer') : t('simulator.answer')}
      <Textarea
        value={answer.text ?? ''}
        onChange={(event) => patch({ text: event.target.value })}
        rows={question.type === 'essay' ? 10 : 5}
        className="mt-1"
      />
    </label>
  );
}

export function ExamSimulatorPage() {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [exam, setExam] = useState<ExamRecord | null | undefined>(undefined);
  const [attempt, setAttempt] = useState<ExamAttempt | null | undefined>(undefined);
  const [answers, setAnswers] = useState<Record<string, ExamAnswer>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    if (!examId) return;
    void (async () => {
      const found = await getDatabase().exams.get(examId);
      if (!active) return;
      setExam(found ?? null);
      if (!found) return;
      const loaded = await startAttempt(examId);
      if (!active) return;
      setAttempt(loaded);
      setAnswers(loaded.answers);
      if (loaded.status !== 'in-progress') {
        navigate(`/app/attempts/${loaded.id}`, { replace: true });
      }
    })();
    return () => {
      active = false;
    };
  }, [examId, navigate]);

  useEffect(() => {
    if (attempt?.status !== 'in-progress') return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [attempt?.status]);

  const remaining = attempt ? remainingSeconds(attempt, now) : 0;
  const questions = useMemo(() => exam?.questions ?? [], [exam?.questions]);
  const current = questions[currentIndex];

  useEffect(() => {
    if (attempt?.status !== 'in-progress' || remaining > 0 || submittingRef.current) return;
    void finish(true);
    // finish is intentionally invoked only when the clock reaches zero.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, attempt?.status]);

  const activeAttemptId = attempt?.id;
  const activeAttemptStatus = attempt?.status;

  useEffect(() => {
    if (!activeAttemptId || activeAttemptStatus !== 'in-progress') return;
    let active = true;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      void saveAttemptAnswers(activeAttemptId, answers)
        .then((updated) => {
          if (!active || !updated) return;
          setAttempt(updated);
          setSaveState('saved');
          if (updated.status !== 'in-progress') {
            navigate(`/app/attempts/${updated.id}`, { replace: true });
          }
        })
        .catch(() => {
          if (active) setSaveState('error');
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [answers, activeAttemptId, activeAttemptStatus, navigate]);

  async function finish(expired = false) {
    if (!attempt || submittingRef.current) return;
    submittingRef.current = true;
    setFinishing(true);
    try {
      await saveAttemptAnswers(attempt.id, answers);
      const finalized = await submitAttempt(attempt.id, undefined, Date.now(), expired);
      navigate(`/app/attempts/${finalized.id}`, { replace: true });
    } catch {
      setSaveState('error');
      submittingRef.current = false;
      setFinishing(false);
    }
  }

  function setAnswer(questionId: string, answer: ExamAnswer) {
    setAnswers((currentAnswers) => ({ ...currentAnswers, [questionId]: answer }));
  }

  if (exam === undefined || attempt === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-10 w-2/3 max-w-md" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (!exam || !attempt) {
    return (
      <Card>
        <EmptyState
          icon={Flag}
          title={t('simulator.notFound')}
          description={t('simulator.notFoundBody')}
          action={
            <Link to="/app/exams">
              <Button variant="outline">{t('simulator.backToExams')}</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  if (!current) {
    return (
      <Card>
        <EmptyState icon={Flag} title={t('simulator.noQuestions')} />
      </Card>
    );
  }

  const answeredCount = questions.filter((question) => {
    const answer = answers[question.questionId];
    return Boolean(
      answer &&
        (answer.selectedOptionId ||
          (answer.selectedOptionIds && answer.selectedOptionIds.length > 0) ||
          typeof answer.answerBoolean === 'boolean' ||
          answer.text?.trim() ||
          answer.blanks?.some(Boolean) ||
          (answer.pairs && Object.values(answer.pairs).some(Boolean)) ||
          typeof answer.numericValue === 'number'),
    );
  }).length;

  const timerUrgent = remaining <= 300;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <Link
            to="/app/exams"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
            {t('simulator.backToExams')}
          </Link>
        }
        title={exam.title}
        description={t('simulator.subtitle', {
          answered: answeredCount,
          total: questions.length,
        })}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={timerUrgent ? 'danger' : 'neutral'} className="gap-1.5 px-3 py-1.5">
              <Clock className="size-3.5" aria-hidden="true" />
              {formatCountdown(remaining)}
            </Badge>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Save className="size-3" aria-hidden="true" />
              {saveState === 'saving'
                ? t('simulator.saving')
                : saveState === 'error'
                  ? t('simulator.saveError')
                  : t('simulator.saved')}
            </span>
          </div>
        }
      />

      {timerUrgent ? (
        <Notice tone="warning">{t('simulator.timeWarning')}</Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[230px_1fr] lg:items-start">
        <Card className="lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle className="text-sm">{t('simulator.navigation')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-5 gap-1.5 lg:grid-cols-4">
              {questions.map((question, index) => {
                const answer = answers[question.questionId];
                const answered = Boolean(
                  answer &&
                    (answer.selectedOptionId ||
                      (answer.selectedOptionIds && answer.selectedOptionIds.length > 0) ||
                      typeof answer.answerBoolean === 'boolean' ||
                      answer.text?.trim() ||
                      answer.blanks?.some(Boolean) ||
                      (answer.pairs && Object.values(answer.pairs).some(Boolean)) ||
                      typeof answer.numericValue === 'number'),
                );
                return (
                  <button
                    key={question.questionId}
                    type="button"
                    onClick={() => setCurrentIndex(index)}
                    aria-label={t('simulator.goToQuestion', { number: index + 1 })}
                    className={cn(
                      'grid size-9 place-items-center rounded-lg border text-xs font-semibold transition-colors',
                      index === currentIndex
                        ? 'border-accent bg-accent text-accent-foreground'
                        : answered
                          ? 'border-success/40 bg-success-soft text-success'
                          : 'border-border text-muted-foreground hover:bg-muted',
                    )}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </div>
            <Button
              className="mt-4 w-full"
              variant="outline"
              onClick={() => setConfirmOpen(true)}
              disabled={finishing}
            >
              <Check aria-hidden="true" />
              {t('simulator.submit')}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('simulator.questionProgress', {
                  current: currentIndex + 1,
                  total: questions.length,
                })}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge variant="neutral">{t(QUESTION_TYPE_KEYS[current.type])}</Badge>
                <Badge variant="outline">{t(`exams.${current.difficulty}`)}</Badge>
                <Badge variant="outline">{current.marks} {t('questions.marks')}</Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="whitespace-pre-line break-words text-base font-medium leading-relaxed text-foreground">
              {current.prompt.replace(/\{\{\d+\}\}/g, '_____')}
            </p>
            <AnswerEditor
              question={current}
              answer={answers[current.questionId] ?? {}}
              onChange={(answer) => setAnswer(current.questionId, answer)}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <Button
                variant="ghost"
                onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
                disabled={currentIndex === 0}
              >
                <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
                {t('simulator.previous')}
              </Button>
              <span className="text-[11px] text-muted-foreground">
                {t('simulator.answeredCount', { answered: answeredCount, total: questions.length })}
              </span>
              {currentIndex < questions.length - 1 ? (
                <Button onClick={() => setCurrentIndex((index) => index + 1)}>
                  {t('simulator.next')}
                  <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
                </Button>
              ) : (
                <Button onClick={() => setConfirmOpen(true)} disabled={finishing}>
                  <Check aria-hidden="true" />
                  {t('simulator.submit')}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('simulator.submitTitle')}
        description={t('simulator.submitBody', {
          answered: answeredCount,
          unanswered: questions.length - answeredCount,
        })}
        confirmLabel={t('simulator.submitConfirm')}
        pending={finishing}
        onConfirm={() => void finish(false)}
      />
    </div>
  );
}
