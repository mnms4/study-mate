import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { QuestionEditor } from './QuestionEditor';
import {
  QUESTION_DIFFICULTY_KEYS,
  QUESTION_ISSUE_KEYS,
  QUESTION_SOURCE_KEYS,
  QUESTION_STATUS_KEYS,
  QUESTION_TYPE_KEYS,
  QUESTION_VALIDATION_KEYS,
} from './labels';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n/context';
import {
  approveQuestion,
  regenerateQuestion,
  rejectQuestion,
  reportQuestionAmbiguity,
} from '@/services/storage/questions';
import type { DocumentKind, Question, QuestionStatus } from '@/types';
import { cn } from '@/utils/cn';

type BadgeVariant = 'default' | 'neutral' | 'outline' | 'success' | 'warning' | 'danger';

const STATUS_VARIANTS: Record<QuestionStatus, BadgeVariant> = {
  draft: 'outline',
  'needs-review': 'warning',
  approved: 'success',
  rejected: 'danger',
};

function QuestionAnswer({ question }: { question: Question }) {
  const { t } = useI18n();
  if (question.type === 'mcq' || question.type === 'multiple-answer') {
    return (
      <ul className="mt-2 space-y-1.5">
        {question.options?.map((option, index) => {
          const correct =
            question.type === 'mcq'
              ? option.id === question.correctOptionId
              : question.correctOptionIds?.includes(option.id) === true;
          return (
            <li
              key={option.id}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm',
                correct
                  ? 'border-success/40 bg-success-soft text-foreground'
                  : 'border-border bg-muted/20 text-foreground',
              )}
            >
              <span className="text-[11px] font-semibold text-muted-foreground">
                {String.fromCharCode(65 + index)}.
              </span>
              <span className="min-w-0 flex-1">{option.text}</span>
              {correct ? <Badge variant="success">{t('questions.correctAnswer')}</Badge> : null}
            </li>
          );
        })}
      </ul>
    );
  }

  if (question.type === 'true-false') {
    return (
      <p className="mt-2 text-sm text-foreground">
        <Badge variant={question.answerBoolean ? 'success' : 'danger'}>
          {question.answerBoolean ? t('questions.true') : t('questions.false')}
        </Badge>
      </p>
    );
  }

  if (question.type === 'fill-blank') {
    return (
      <div className="mt-2 space-y-2">
        <ul className="space-y-1">
          {question.blanks?.map((blank, index) => (
            <li key={blank.id} className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {t('questions.blank', { number: index + 1 })}:
              </span>{' '}
              {blank.answer}
              {blank.alternatives.length > 0 ? ` (${blank.alternatives.join(', ')})` : ''}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (question.type === 'matching') {
    return (
      <div className="mt-2 overflow-hidden rounded-lg border border-border">
        <table className="w-full border-collapse text-xs">
          <thead className="bg-muted/50 text-start text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-2.5 py-1.5 text-start font-medium">{t('questions.matchTerm')}</th>
              <th className="px-2.5 py-1.5 text-start font-medium">
                {t('questions.matchDefinition')}
              </th>
            </tr>
          </thead>
          <tbody>
            {question.pairs?.map((pair) => (
              <tr key={pair.id} className="border-t border-border">
                <td className="px-2.5 py-1.5 font-medium text-foreground">{pair.left}</td>
                <td className="px-2.5 py-1.5 text-foreground">{pair.right}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (question.type === 'numerical' && question.numerical) {
    return (
      <div className="mt-2 space-y-2 rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
        <p>
          <span className="font-semibold text-foreground">{t('questions.formula')}:</span>{' '}
          <span className="font-mono">{question.numerical.formula}</span>
        </p>
        <div>
          <span className="font-semibold text-foreground">{t('questions.given')}:</span>
          <ul className="mt-0.5 list-disc space-y-0.5 ps-5 text-muted-foreground">
            {question.numerical.given.map((value) => (
              <li key={value.symbol}>
                {value.symbol} = {value.value} {value.unit} ({value.meaning})
              </li>
            ))}
          </ul>
        </div>
        <div>
          <span className="font-semibold text-foreground">{t('questions.solution')}:</span>
          <ol className="mt-0.5 list-decimal space-y-0.5 ps-5 text-muted-foreground">
            {question.numerical.solutionSteps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <p className="whitespace-pre-line break-words rounded-lg bg-muted/40 p-2.5 text-sm text-foreground">
        {question.referenceAnswer}
      </p>
      {question.answerCriteria && question.answerCriteria.length > 0 ? (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('questions.answerCriteria')}
          </p>
          <ul className="mt-0.5 list-disc space-y-0.5 ps-5 text-xs text-muted-foreground">
            {question.answerCriteria.map((criterion: string, index: number) => (
              <li key={index}>{criterion}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export interface QuestionCardProps {
  question: Question;
  documentKind: DocumentKind;
  reportCount: number;
  onOpenPage?: (page: number) => void;
  onDelete?: (question: Question) => void;
}

export function QuestionCard({
  question,
  documentKind,
  reportCount,
  onOpenPage,
  onDelete,
}: QuestionCardProps) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportDraft, setReportDraft] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const validation = question.validation;
  const pageLabel =
    question.source.page !== undefined
      ? documentKind === 'pptx'
        ? t('notes.slide', { page: question.source.page })
        : t('notes.page', { page: question.source.page })
      : null;

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      setFeedback(done);
    } catch {
      setFeedback(t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  const validationVariant: BadgeVariant =
    validation.status === 'valid'
      ? 'success'
      : validation.status === 'invalid'
        ? 'danger'
        : 'warning';
  const ValidationIcon =
    validation.status === 'valid'
      ? ShieldCheck
      : validation.status === 'invalid'
        ? ShieldAlert
        : AlertTriangle;

  return (
    <li className="rounded-xl border border-border bg-card p-4" data-question-id={question.id}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="neutral">{t(QUESTION_TYPE_KEYS[question.type])}</Badge>
        <Badge variant={STATUS_VARIANTS[question.status]}>
          {t(QUESTION_STATUS_KEYS[question.status])}
        </Badge>
        <Badge variant="outline">{t(QUESTION_DIFFICULTY_KEYS[question.difficulty])}</Badge>
        {question.marks !== undefined ? (
          <Badge variant="outline">
            {t('questions.marks')}: {question.marks}
          </Badge>
        ) : null}
        {question.topics?.slice(0, 3).map((topic) => (
          <Badge key={topic} variant="neutral">
            {topic}
          </Badge>
        ))}
        <Badge variant={validationVariant}>
          <ValidationIcon aria-hidden="true" />
          {t(QUESTION_VALIDATION_KEYS[validation.status])}
        </Badge>
        {question.reportedAmbiguous ? (
          <Badge variant="warning">
            <Flag aria-hidden="true" />
            {t('questions.issue.reported-ambiguous')}
          </Badge>
        ) : null}
        {pageLabel ? (
          <button
            type="button"
            className="ms-auto rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent hover:bg-accent-soft"
            onClick={() => {
              if (question.source.page !== undefined) onOpenPage?.(question.source.page);
            }}
          >
            {pageLabel}
          </button>
        ) : null}
      </div>

      <p className="mt-3 whitespace-pre-line break-words text-sm font-medium leading-relaxed text-foreground">
        {question.prompt.replace(/\{\{\d+\}\}/g, '_____')}
      </p>

      <QuestionAnswer question={question} />

      {question.explanation ? (
        <p className="mt-2 rounded-lg border-s-2 border-accent bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
          {question.explanation}
        </p>
      ) : null}

      <div className="mt-2 rounded-lg border border-border bg-muted/20 px-2.5 py-2">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {t('questions.answer')}
        </p>
        <p className="mt-0.5 whitespace-pre-line text-xs text-foreground">
          {question.answerReference}
        </p>
      </div>

      {validation.issues.length > 0 ? (
        <div className="mt-2 rounded-lg border border-warning/30 bg-warning-soft/50 px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-warning">
            {t('questions.validation.issues')}
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-foreground">
            {validation.issues.map((issue, index) => (
              <li key={`${issue.code}-${index}`}>
                {t(QUESTION_ISSUE_KEYS[issue.code])}
                {issue.code !== 'reported-ambiguous' ? ` — ${issue.message}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <details className="mt-2 rounded-lg border border-border/70 px-2.5 py-2">
        <summary className="cursor-pointer text-[11px] font-medium text-muted-foreground">
          {t('questions.source.label')}
        </summary>
        <div className="mt-2 space-y-1.5 text-[11px] text-muted-foreground">
          <p>{t(QUESTION_SOURCE_KEYS[question.source.type])}</p>
          <p>{t('questions.source.document', { id: question.source.documentId })}</p>
          {question.source.sectionTitle ? (
            <p>{t('questions.source.section', { title: question.source.sectionTitle })}</p>
          ) : null}
          <p>{t('questions.source.rule', { rule: question.rule })}</p>
          <p>{t('questions.source.template', { template: question.template })}</p>
          {question.source.reference ? (
            <p>
              {t('questions.editor.sourceReference')}: {question.source.reference}
            </p>
          ) : null}
          <blockquote className="mt-1 whitespace-pre-line border-s-2 border-border ps-2 text-foreground">
            {question.source.passage}
          </blockquote>
          {reportCount > 0 ? (
            <p className="text-warning">{t('questions.reportCount', { count: reportCount })}</p>
          ) : null}
        </div>
      </details>

      {editing ? (
        <QuestionEditor
          key={`${question.id}-${question.updatedAt}`}
          question={question}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setFeedback(t('questions.feedback.saved'));
          }}
        />
      ) : null}

      {reportOpen ? (
        <div className="mt-2 space-y-2 rounded-lg border border-warning/30 bg-warning-soft/30 p-2.5">
          <Textarea
            value={reportDraft}
            onChange={(event) => setReportDraft(event.target.value)}
            rows={2}
            placeholder={t('questions.report.placeholder')}
            aria-label={t('questions.report.placeholder')}
          />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() =>
                void run(async () => {
                  await reportQuestionAmbiguity(question.id, reportDraft);
                  setReportOpen(false);
                  setReportDraft('');
                }, t('questions.feedback.reported'))
              }
              disabled={busy || !reportDraft.trim()}
            >
              <Flag aria-hidden="true" />
              {t('questions.report.submit')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setReportOpen(false)}>
              {t('questions.action.cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-border/70 pt-2">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-[11px]"
          onClick={() => setEditing((active) => !active)}
        >
          <Pencil className="size-3" aria-hidden="true" />
          {editing ? t('questions.action.close') : t('questions.action.edit')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-[11px] text-success"
          onClick={() => void run(() => approveQuestion(question.id), t('questions.feedback.approved'))}
          disabled={busy || question.status === 'approved' || validation.status === 'invalid'}
          title={validation.status === 'invalid' ? t('questions.validation.invalid') : undefined}
        >
          <CheckCircle2 className="size-3" aria-hidden="true" />
          {t('questions.action.approve')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-[11px] text-danger"
          onClick={() => void run(() => rejectQuestion(question.id), t('questions.feedback.rejected'))}
          disabled={busy || question.status === 'rejected'}
        >
          <X className="size-3" aria-hidden="true" />
          {t('questions.action.reject')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-[11px]"
          onClick={() =>
            void run(() => regenerateQuestion(question.id), t('questions.feedback.regenerated'))
          }
          disabled={busy}
        >
          <RefreshCw className="size-3" aria-hidden="true" />
          {t('questions.action.regenerate')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-[11px]"
          onClick={() => setReportOpen((open) => !open)}
          aria-expanded={reportOpen}
        >
          <Flag className="size-3" aria-hidden="true" />
          {t('questions.action.report')}
        </Button>
        {onDelete ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px] text-danger"
            onClick={() => onDelete(question)}
          >
            <Trash2 className="size-3" aria-hidden="true" />
            {t('questions.action.delete')}
          </Button>
        ) : null}
        {feedback ? (
          <span className="ms-auto text-[11px] text-muted-foreground" role="status">
            {feedback}
          </span>
        ) : null}
      </div>
    </li>
  );
}
