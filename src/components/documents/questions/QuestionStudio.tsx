import { ListChecks, Loader2, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { QuestionCard } from './QuestionCard';
import { QUESTION_STATUS_KEYS, QUESTION_TYPE_KEYS } from './labels';
import { SearchInput } from '@/components/common/SearchInput';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { useDocumentQuestions } from '@/hooks/useQuestions';
import { useI18n } from '@/i18n/context';
import type { DocumentMeta, QuestionStatus, QuestionType } from '@/types';

type StatusFilter = 'all' | QuestionStatus;
type TypeFilter = 'all' | QuestionType;

const STATUSES: QuestionStatus[] = ['draft', 'needs-review', 'approved', 'rejected'];
const TYPES: QuestionType[] = [
  'mcq',
  'true-false',
  'fill-blank',
  'definition',
  'matching',
  'short-answer',
  'numerical',
];
const STATUS_PRIORITY: Record<QuestionStatus, number> = {
  'needs-review': 0,
  draft: 1,
  approved: 2,
  rejected: 3,
};

export interface QuestionStudioProps {
  document: DocumentMeta;
  onOpenPage?: (page: number) => void;
}

export function QuestionStudio({ document, onOpenPage }: QuestionStudioProps) {
  const { t } = useI18n();
  const { data, preparing, error } = useDocumentQuestions(document);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  const questions = useMemo(() => {
    const list = [...(data?.questions ?? [])];
    return list.sort((a, b) => {
      const priority = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      return priority !== 0 ? priority : b.updatedAt - a.updatedAt;
    });
  }, [data?.questions]);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase();
    return questions.filter((question) => {
      if (statusFilter !== 'all' && question.status !== statusFilter) return false;
      if (typeFilter !== 'all' && question.type !== typeFilter) return false;
      if (!terms) return true;
      return `${question.prompt} ${question.answerReference} ${question.source.passage} ${question.source.sectionTitle ?? ''}`
        .toLowerCase()
        .includes(terms);
    });
  }, [questions, query, statusFilter, typeFilter]);

  const counts = useMemo(() => {
    const result = { total: questions.length, approved: 0, needsReview: 0 };
    for (const question of questions) {
      if (question.status === 'approved') result.approved += 1;
      if (question.validation.status !== 'valid' || question.status === 'needs-review') {
        result.needsReview += 1;
      }
    }
    return result;
  }, [questions]);

  const reportsByQuestion = useMemo(() => {
    const map = new Map<string, number>();
    for (const report of data?.reports ?? []) {
      map.set(report.questionId, (map.get(report.questionId) ?? 0) + 1);
    }
    return map;
  }, [data?.reports]);

  return (
    <section
      id="question-bank"
      className="scroll-mt-4 rounded-card border border-border bg-card shadow-card"
      aria-labelledby="question-bank-title"
    >
      <div className="flex flex-col gap-3 border-b border-border p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2
            id="question-bank-title"
            className="flex items-center gap-2 text-sm font-semibold text-foreground"
          >
            <ListChecks className="size-4 text-accent" aria-hidden="true" />
            {t('questions.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
            {t('questions.subtitle')}
          </p>
        </div>
        {data ? (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Badge variant="neutral">
              {counts.total === 1 ? t('questions.countOne') : t('questions.count', { count: counts.total })}
            </Badge>
            <Badge variant="success">
              <ShieldCheck aria-hidden="true" />
              {counts.approved}
            </Badge>
            {counts.needsReview > 0 ? (
              <Badge variant="warning">
                <TriangleAlert aria-hidden="true" />
                {counts.needsReview}
              </Badge>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="space-y-4 p-5">
        <p className="rounded-lg border border-accent/25 bg-accent-soft/30 px-3 py-2 text-[11px] leading-relaxed text-foreground">
          {t('questions.notice')}
        </p>

        {error ? (
          <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
            {t('questions.error')}
          </p>
        ) : preparing || !data ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {t('questions.preparing')}
          </p>
        ) : questions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center">
            <TriangleAlert className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-foreground">{t('questions.empty.title')}</p>
            <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
              {t('questions.empty.body')}
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
              <SearchInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={() => setQuery('')}
                placeholder={t('questions.searchPlaceholder')}
                aria-label={t('questions.searchPlaceholder')}
                className="min-w-0 flex-1"
              />
              <div className="flex flex-wrap gap-2">
                <Select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                  aria-label={t('questions.filter.status')}
                  containerClassName="w-40"
                  className="h-9"
                >
                  <option value="all">{t('questions.filter.allStatuses')}</option>
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {t(QUESTION_STATUS_KEYS[status])}
                    </option>
                  ))}
                </Select>
                <Select
                  value={typeFilter}
                  onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}
                  aria-label={t('questions.filter.type')}
                  containerClassName="w-44"
                  className="h-9"
                >
                  <option value="all">{t('questions.filter.allTypes')}</option>
                  {TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(QUESTION_TYPE_KEYS[type])}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground">{t('questions.difficultyNote')}</p>

            {filtered.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                {t('library.documents.noMatch')}
              </p>
            ) : (
              <ul className="space-y-3">
                {filtered.map((question) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    documentKind={document.kind}
                    reportCount={reportsByQuestion.get(question.id) ?? 0}
                    onOpenPage={onOpenPage}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
