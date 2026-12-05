import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, NotebookPen, Sigma } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useI18n } from '@/i18n/context';
import { getDatabase } from '@/services/storage/database';

interface SubjectNotesRow {
  id: string;
  name: string;
  sections: number;
  formulas: number;
}

export function SubjectNotesOverview({ subjectId }: { subjectId: string }) {
  const { t } = useI18n();
  const rows = useLiveQuery(async (): Promise<SubjectNotesRow[]> => {
    const database = getDatabase();
    const [documents, sections, formulas] = await Promise.all([
      database.documents.where('subjectId').equals(subjectId).toArray(),
      database.noteSections.where('subjectId').equals(subjectId).toArray(),
      database.formulaEntries.where('subjectId').equals(subjectId).toArray(),
    ]);
    const documentsById = new Map(documents.map((document) => [document.id, document]));
    const sectionCounts = new Map<string, number>();
    for (const section of sections) {
      sectionCounts.set(section.documentId, (sectionCounts.get(section.documentId) ?? 0) + 1);
    }
    const formulaCounts = new Map<string, number>();
    for (const formula of formulas) {
      formulaCounts.set(formula.documentId, (formulaCounts.get(formula.documentId) ?? 0) + 1);
    }
    return [...sectionCounts.entries()]
      .map(([documentId, sectionCount]) => {
        const document = documentsById.get(documentId);
        if (!document) return null;
        return {
          id: documentId,
          name: document.name,
          sections: sectionCount,
          formulas: formulaCounts.get(documentId) ?? 0,
        };
      })
      .filter((row): row is SubjectNotesRow => row !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [subjectId]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <NotebookPen className="size-4 text-accent" aria-hidden="true" />
          {t('notes.subject.title')}
        </CardTitle>
        <CardDescription>{t('notes.subject.body')}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows === undefined ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            {t('notes.subject.empty')}
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  to={`/app/documents/${row.id}?tab=notes`}
                  className="flex items-center gap-2 rounded-lg border border-border p-3 transition-colors hover:bg-muted/60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {row.name}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      {t('notes.subject.meta', {
                        sections: row.sections,
                        formulas: row.formulas,
                      })}
                      <Sigma className="size-3" aria-hidden="true" />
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
