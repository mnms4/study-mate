import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileJson, ListChecks, Plus, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { QuestionCard } from '@/components/documents/questions/QuestionCard';
import {
  QUESTION_DIFFICULTY_KEYS,
  QUESTION_STATUS_KEYS,
  QUESTION_TYPE_KEYS,
} from '@/components/documents/questions/labels';
import { DeleteQuestionDialog } from '@/components/questions/DeleteQuestionDialog';
import { ImportQuestionsDialog } from '@/components/questions/ImportQuestionsDialog';
import { ManualQuestionDialog } from '@/components/questions/ManualQuestionDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/useToast';
import { useI18n } from '@/i18n/context';
import type { TranslationKey } from '@/i18n';
import { createQuestionBankFile } from '@/services/questions/exchange';
import { getDatabase } from '@/services/storage/database';
import type {
  DocumentKind,
  DocumentMeta,
  Question,
  QuestionDifficulty,
  QuestionStatus,
  QuestionType,
  Subject,
} from '@/types';

const TYPE_ENTRIES = Object.entries(QUESTION_TYPE_KEYS) as [QuestionType, TranslationKey][];
const STATUS_ENTRIES = Object.entries(QUESTION_STATUS_KEYS) as [QuestionStatus, TranslationKey][];
const DIFFICULTY_ENTRIES = Object.entries(QUESTION_DIFFICULTY_KEYS) as [
  QuestionDifficulty,
  TranslationKey,
][];

export function QuestionBankPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const data = useLiveQuery(async () => {
    const database = getDatabase();
    const [questions, subjects, documents, reports] = await Promise.all([
      database.questions.toArray(),
      database.subjects.toArray(),
      database.documents.toArray(),
      database.questionReports.toArray(),
    ]);
    const reportCounts = new Map<string, number>();
    for (const report of reports) {
      reportCounts.set(report.questionId, (reportCounts.get(report.questionId) ?? 0) + 1);
    }
    return {
      questions: questions.sort((a, b) => b.createdAt - a.createdAt),
      subjects: subjects.sort((a, b) => a.name.localeCompare(b.name)),
      documents: documents.sort((a, b) => a.name.localeCompare(b.name)),
      reportCounts,
    };
  }, []);

  const [query, setQuery] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [topic, setTopic] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState<Question | null>(null);
  const [exporting, setExporting] = useState(false);

  const subjects: Subject[] = useMemo(() => data?.subjects ?? [], [data?.subjects]);
  const documents: DocumentMeta[] = useMemo(() => data?.documents ?? [], [data?.documents]);
  const questions = useMemo(() => data?.questions ?? [], [data?.questions]);
  const documentsById = useMemo(
    () => new Map(documents.map((document) => [document.id, document])),
    [documents],
  );
  const subjectsById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  );
  const lectureOptions = useMemo(
    () => documents.filter((document) => !subjectId || document.subjectId === subjectId),
    [documents, subjectId],
  );
  const topics = useMemo(
    () =>
      [...new Set(questions.flatMap((question) => question.topics ?? []))]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [questions],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return questions.filter((question) => {
      if (subjectId && question.subjectId !== subjectId) return false;
      if (documentId && question.documentId !== documentId) return false;
      if (topic && !(question.topics ?? []).includes(topic)) return false;
      if (status && question.status !== status) return false;
      if (type && question.type !== type) return false;
      if (difficulty && question.difficulty !== difficulty) return false;
      if (!needle) return true;
      const document = documentsById.get(question.documentId);
      const subject = subjectsById.get(question.subjectId);
      return [
        question.prompt,
        question.referenceAnswer,
        question.explanation,
        question.source.passage,
        question.source.reference,
        document?.name,
        subject?.name,
        ...(question.topics ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [
    questions,
    query,
    subjectId,
    documentId,
    topic,
    status,
    type,
    difficulty,
    documentsById,
    subjectsById,
  ]);

  const approved = questions.filter((question) => question.status === 'approved').length;
  const review = questions.filter((question) => question.status === 'needs-review').length;
  const usedTypes = new Set(questions.map((question) => question.type)).size;

  async function exportBank() {
    if (questions.length === 0) {
      toast({ title: t('bank.export.empty'), variant: 'error' });
      return;
    }
    setExporting(true);
    try {
      const file = createQuestionBankFile(questions, subjects, documents);
      const blob = new Blob([JSON.stringify(file, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `study-mate-questions-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      toast({ title: t('bank.export.done'), variant: 'success' });
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setExporting(false);
    }
  }

  function documentKind(question: Question): DocumentKind {
    return documentsById.get(question.documentId)?.kind ?? 'pdf';
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5">
            <ListChecks className="size-3.5" aria-hidden="true" />
            {t('nav.questions')}
          </span>
        }
        title={t('bank.title')}
        description={t('bank.subtitle')}
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <FileJson aria-hidden="true" />
              {t('bank.import')}
            </Button>
            <Button
              variant="outline"
              onClick={() => void exportBank()}
              disabled={exporting || questions.length === 0}
            >
              <Download aria-hidden="true" />
              {exporting ? t('bank.exporting') : t('bank.export')}
            </Button>
            <Button onClick={() => setManualOpen(true)}>
              <Plus aria-hidden="true" />
              {t('bank.newQuestion')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: t('bank.total'), value: questions.length },
          { label: t('bank.approved'), value: approved },
          { label: t('bank.needsReview'), value: review },
          { label: t('bank.typesCount'), value: usedTypes },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {stat.label}
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{stat.value}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onClear={() => setQuery('')}
            placeholder={t('bank.searchPlaceholder')}
            aria-label={t('bank.searchPlaceholder')}
            className="min-w-56 flex-1"
          />
          <Select
            value={subjectId}
            onChange={(event) => {
              setSubjectId(event.target.value);
              setDocumentId('');
            }}
            aria-label={t('bank.allSubjects')}
            containerClassName="w-40"
            className="h-9"
          >
            <option value="">{t('bank.allSubjects')}</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </Select>
          <Select
            value={documentId}
            onChange={(event) => setDocumentId(event.target.value)}
            aria-label={t('bank.allLectures')}
            containerClassName="w-44"
            className="h-9"
          >
            <option value="">{t('bank.allLectures')}</option>
            {lectureOptions.map((lecture) => (
              <option key={lecture.id} value={lecture.id}>
                {lecture.name}
              </option>
            ))}
          </Select>
          <Select
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            aria-label={t('bank.allTopics')}
            containerClassName="w-36"
            className="h-9"
          >
            <option value="">{t('bank.allTopics')}</option>
            {topics.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </Select>
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label={t('bank.allStatuses')}
            containerClassName="w-36"
            className="h-9"
          >
            <option value="">{t('bank.allStatuses')}</option>
            {STATUS_ENTRIES.map(([value, key]) => (
              <option key={value} value={value}>
                {t(key)}
              </option>
            ))}
          </Select>
          <Select
            value={type}
            onChange={(event) => setType(event.target.value)}
            aria-label={t('bank.allTypes')}
            containerClassName="w-36"
            className="h-9"
          >
            <option value="">{t('bank.allTypes')}</option>
            {TYPE_ENTRIES.map(([value, key]) => (
              <option key={value} value={value}>
                {t(key)}
              </option>
            ))}
          </Select>
          <Select
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
            aria-label={t('bank.allDifficulties')}
            containerClassName="w-36"
            className="h-9"
          >
            <option value="">{t('bank.allDifficulties')}</option>
            {DIFFICULTY_ENTRIES.map(([value, key]) => (
              <option key={value} value={value}>
                {t(key)}
              </option>
            ))}
          </Select>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {t('exams.selected', { count: filtered.length })}
          {' / '}
          {questions.length}
        </p>
      </Card>

      {data === undefined ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      ) : questions.length === 0 ? (
        <Card>
          <EmptyState
            icon={ListChecks}
            title={t('bank.empty.title')}
            description={t('bank.empty.body')}
            action={
              <Button onClick={() => setManualOpen(true)}>
                <Plus aria-hidden="true" />
                {t('bank.newQuestion')}
              </Button>
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={SearchX}
            title={t('bank.noResults')}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setQuery('');
                  setSubjectId('');
                  setDocumentId('');
                  setTopic('');
                  setStatus('');
                  setType('');
                  setDifficulty('');
                }}
              >
                {t('common.clearFilters')}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{filtered.length}</Badge>
            <span className="text-xs text-muted-foreground">{t('exams.candidates')}</span>
          </div>
          <ul className="space-y-3">
            {filtered.map((question) => (
              <QuestionCard
                key={question.id}
                question={question}
                documentKind={documentKind(question)}
                reportCount={data.reportCounts.get(question.id) ?? 0}
                onDelete={setDeleting}
              />
            ))}
          </ul>
        </>
      )}

      <ManualQuestionDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        defaultSubjectId={subjectId || undefined}
        defaultDocumentId={documentId || undefined}
      />
      <ImportQuestionsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(result) =>
          toast({
            title: t('bank.import.done', {
              imported: result.imported,
              duplicates: result.duplicates,
              skipped: result.skipped,
            }),
            variant: result.imported > 0 ? 'success' : 'error',
          })
        }
      />
      <DeleteQuestionDialog
        question={deleting}
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      />
    </div>
  );
}
