import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, ListChecks, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useI18n } from '@/i18n/context';
import { getDatabase } from '@/services/storage/database';

interface SubjectQuestionRow {
  id: string;
  name: string;
  questions: number;
  approved: number;
}

export function SubjectQuestionsOverview({ subjectId }: { subjectId: string }) {
  const { t } = useI18n();
  const rows = useLiveQuery(async (): Promise<SubjectQuestionRow[]> => {
    const database = getDatabase();
    const [documents, questions] = await Promise.all([
      database.documents.where('subjectId').equals(subjectId).toArray(),
      database.questions.where('subjectId').equals(subjectId).toArray(),
    ]);
    const documentsById = new Map(documents.map((document) => [document.id, document]));
    const total = new Map<string, number>();
    const approved = new Map<string, number>();
    for (const question of questions) {
      total.set(question.documentId, (total.get(question.documentId) ?? 0) + 1);
      if (question.status === 'approved') {
        approved.set(question.documentId, (approved.get(question.documentId) ?? 0) + 1);
      }
    }
    return [...total.entries()]
      .map(([documentId, count]) => {
        const document = documentsById.get(documentId);
        if (!document) return null;
        return {
          id: documentId,
          name: document.name,
          questions: count,
          approved: approved.get(documentId) ?? 0,
        };
      })
      .filter((row): row is SubjectQuestionRow => row !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [subjectId]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="size-4 text-accent" aria-hidden="true" />
          {t('questions.subject.title')}
        </CardTitle>
        <CardDescription>{t('questions.subject.body')}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows === undefined ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            {t('questions.subject.empty')}
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  to={`/app/documents/${row.id}?tab=questions`}
                  className="flex items-center gap-2 rounded-lg border border-border p-3 transition-colors hover:bg-muted/60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {row.name}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                      {t('questions.subject.meta', {
                        questions: row.questions,
                        approved: row.approved,
                      })}
                      <ShieldCheck className="size-3" aria-hidden="true" />
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
