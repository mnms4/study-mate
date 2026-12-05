import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Clock, FileQuestion, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
import { useToast } from '@/hooks/useToast';
import { reviewAttemptQuestion } from '@/services/exams/attempts';
import { getDatabase } from '@/services/storage/database';
import type { ExamQuestionSnapshot, QuestionResult, TopicPerformance } from '@/types';
import { cn } from '@/utils/cn';

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function outcomeVariant(
  outcome: QuestionResult['outcome'],
): 'success' | 'danger' | 'warning' | 'neutral' {
  if (outcome === 'correct') return 'success';
  if (outcome === 'incorrect') return 'danger';
  if (outcome === 'needs-review') return 'warning';
  return 'neutral';
}

function displayAnswer(result: QuestionResult, question: ExamQuestionSnapshot | undefined): string {
  const answer = result.answer;
  if (answer.text?.trim()) return answer.text;
  if (answer.blanks?.some(Boolean)) {
    return answer.blanks.map((value, index) => `${index + 1}. ${value || '—'}`).join('; ');
  }
  if (answer.selectedOptionIds?.length) {
    return question?.options
      .filter((option) => answer.selectedOptionIds?.includes(option.id))
      .map((option) => option.text)
      .join('; ') ?? '';
  }
  if (answer.selectedOptionId) {
    return (
      question?.options.find((option) => option.id === answer.selectedOptionId)?.text ??
      answer.selectedOptionId
    );
  }
  if (typeof answer.answerBoolean === 'boolean') {
    return answer.answerBoolean ? 'True' : 'False';
  }
  if (answer.pairs && question?.pairs) {
    return question.pairs
      .filter((pair) => answer.pairs?.[pair.id])
      .map((pair) => {
        const selected = question.pairs?.find((entry) => entry.id === answer.pairs?.[pair.id]);
        return `${pair.left} → ${selected?.right ?? '—'}`;
      })
      .join('; ');
  }
  if (typeof answer.numericValue === 'number') {
    return `${answer.numericValue}${answer.unit ? ` ${answer.unit}` : ''}`;
  }
  return '';
}

function sourceText(result: QuestionResult): string | null {
  if (!result.source) return null;
  return (
    result.source.reference ??
    result.source.sectionTitle ??
    (result.source.page !== undefined ? `Page ${result.source.page}` : null) ??
    result.source.passage.slice(0, 160)
  );
}

function ReviewForm({
  attemptId,
  result,
  onSaved,
}: {
  attemptId: string;
  result: QuestionResult;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [score, setScore] = useState(String(result.reviewed?.score ?? result.earned));
  const [note, setNote] = useState(result.reviewed?.note ?? '');
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    try {
      await reviewAttemptQuestion(attemptId, result.questionId, Number(score), note, undefined);
      toast({ title: t('result.reviewSaved'), variant: 'success' });
      onSaved();
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-2 grid gap-2 rounded-lg border border-warning/30 bg-warning-soft/20 p-2.5 sm:grid-cols-[100px_1fr_auto]">
      <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t('result.manualScore')}
        <Input
          type="number"
          min={0}
          max={result.max}
          step={0.25}
          value={score}
          onChange={(event) => setScore(event.target.value)}
          className="mt-1 h-8 text-xs"
        />
      </label>
      <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t('result.manualNote')}
        <Textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={1}
          className="mt-1 min-h-8 text-xs"
        />
      </label>
      <Button size="sm" className="self-end" onClick={() => void save()} disabled={pending}>
        {t('result.saveReview')}
      </Button>
    </div>
  );
}

export function ExamResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { t } = useI18n();
  const data = useLiveQuery(async () => {
    if (!attemptId) return null;
    const database = getDatabase();
    const attempt = await database.examAttempts.get(attemptId);
    if (!attempt) return { attempt: null, exam: null };
    const exam = await database.exams.get(attempt.examId);
    return { attempt, exam: exam ?? null };
  }, [attemptId]);
  const [refreshKey, setRefreshKey] = useState(0);

  const byId = useMemo(
    () =>
      new Map(
        (data?.exam?.questions ?? []).map((question) => [question.questionId, question]),
      ),
    [data?.exam?.questions],
  );

  if (data === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-10 w-2/3 max-w-md" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  if (!data?.attempt || !data.exam) {
    return (
      <Card>
        <EmptyState
          icon={FileQuestion}
          title={t('result.notFound')}
          description={t('result.notFoundBody')}
          action={
            <Link to="/app/exams">
              <Button variant="outline">{t('simulator.backToExams')}</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  if (data.attempt.status === 'in-progress') {
    return (
      <Card>
        <EmptyState
          icon={Clock}
          title={t('result.continueTitle')}
          description={t('result.continueBody')}
          action={
            <Link to={`/app/exams/${data.exam.id}/take`}>
              <Button>{t('result.continue')}</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  const result = data.attempt.result;
  if (!result) {
    return (
      <Card>
        <EmptyState
          icon={FileQuestion}
          title={t('result.notFound')}
          description={t('result.notFoundBody')}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5" key={refreshKey}>
      <PageHeader
        eyebrow={
          <Link
            to="/app/exams"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
            {t('simulator.backToExams')}
          </Link>
        }
        title={data.exam.title}
        description={t('result.subtitle')}
        actions={
          <Badge variant={data.attempt.status === 'expired' ? 'warning' : 'success'}>
            {data.attempt.status === 'expired' ? t('result.expired') : t('result.finished')}
          </Badge>
        }
      />

      {result.needsReview > 0 ? (
        <Notice tone="warning" title={t('result.pendingTitle')}>
          {t('result.pendingBody', { count: result.needsReview })}
        </Notice>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Card className="p-4 xl:col-span-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('result.score')}
          </p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
            {result.totalScore} <span className="text-base text-muted-foreground">/ {result.maxScore}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {result.percentage}% · {t('result.timeSpent')} {formatDuration(result.timeSpentSeconds)}
          </p>
        </Card>
        {[
          { label: t('result.correct'), value: result.correct, tone: 'text-success' },
          { label: t('result.incorrect'), value: result.incorrect, tone: 'text-danger' },
          { label: t('result.unanswered'), value: result.unanswered, tone: 'text-muted-foreground' },
          { label: t('result.needsReview'), value: result.needsReview, tone: 'text-warning' },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {stat.label}
            </p>
            <p className={cn('mt-1 text-2xl font-semibold', stat.tone)}>{stat.value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('result.topics')}</CardTitle>
        </CardHeader>
        <CardContent>
          {result.topics.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('result.noTopics')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-border text-start text-[10px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 text-start font-medium">{t('result.topic')}</th>
                    <th className="px-2 py-2 text-end font-medium">{t('result.correct')}</th>
                    <th className="px-2 py-2 text-end font-medium">{t('result.needsReview')}</th>
                    <th className="px-2 py-2 text-end font-medium">{t('result.percentage')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.topics.map((topic: TopicPerformance) => (
                    <tr key={topic.topic} className="border-b border-border/60 last:border-0">
                      <td className="px-2 py-2 font-medium text-foreground">{topic.topic}</td>
                      <td className="px-2 py-2 text-end text-muted-foreground">
                        {topic.correct}/{topic.total}
                      </td>
                      <td className="px-2 py-2 text-end text-warning">{topic.needsReview}</td>
                      <td className="px-2 py-2 text-end font-medium text-foreground">
                        {topic.percentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">{t('result.review')}</h2>
        {result.questionResults.map((questionResult) => {
          const question = byId.get(questionResult.questionId);
          const source = sourceText(questionResult);
          const userAnswer = displayAnswer(questionResult, question);
          return (
            <Card key={questionResult.questionId} className="p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={outcomeVariant(questionResult.outcome)}>
                  {questionResult.outcome === 'needs-review'
                    ? t('result.needsReview')
                    : questionResult.outcome === 'correct'
                      ? t('result.correct')
                      : questionResult.outcome === 'unanswered'
                        ? t('result.unanswered')
                        : t('result.incorrect')}
                </Badge>
                {question ? (
                  <Badge variant="neutral">{t(QUESTION_TYPE_KEYS[question.type])}</Badge>
                ) : null}
                <Badge variant="outline">
                  {questionResult.earned}/{questionResult.max}
                </Badge>
                {source ? (
                  <span className="ms-auto text-[10px] text-muted-foreground">{source}</span>
                ) : null}
              </div>
              <p className="mt-2 whitespace-pre-line break-words text-sm font-medium text-foreground">
                {question?.prompt ?? questionResult.questionId}
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg bg-muted/40 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('result.yourAnswer')}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-xs text-foreground">
                    {userAnswer || t('result.noAnswer')}
                  </p>
                </div>
                <div className="rounded-lg border border-success/20 bg-success-soft/30 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('result.correctAnswer')}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-xs text-foreground">
                    {questionResult.correctAnswer}
                  </p>
                </div>
              </div>
              {questionResult.feedback ? (
                <p className="mt-2 text-xs text-muted-foreground">{questionResult.feedback}</p>
              ) : null}
              {questionResult.rubric && questionResult.rubric.length > 0 ? (
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer text-muted-foreground">
                    {t('result.rubric')}
                  </summary>
                  <ul className="mt-1 space-y-1">
                    {questionResult.rubric.map((criterion) => (
                      <li key={criterion.criterionId} className="flex justify-between gap-2">
                        <span className="text-muted-foreground">
                          {criterion.required ? '• ' : ''}
                          {criterion.label}
                        </span>
                        <span className="font-medium text-foreground">
                          {criterion.earned}/{criterion.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {question?.type === 'short-answer' ||
              question?.type === 'essay' ||
              questionResult.outcome === 'needs-review' ? (
                <ReviewForm
                  attemptId={data.attempt.id}
                  result={questionResult}
                  onSaved={() => setRefreshKey((key) => key + 1)}
                />
              ) : null}
              {questionResult.source?.passage ? (
                <blockquote className="mt-2 border-s-2 border-border ps-2 text-[11px] leading-relaxed text-muted-foreground">
                  {questionResult.source.passage.slice(0, 500)}
                </blockquote>
              ) : null}
            </Card>
          );
        })}
      </div>

      <p className="flex items-start gap-2 rounded-xl border border-border bg-card p-3 text-[11px] leading-relaxed text-muted-foreground">
        <RotateCcw className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {result.gradingNote}
      </p>
    </div>
  );
}
