import { ListTree, Loader2, NotebookPen, Sigma } from 'lucide-react';
import { useState } from 'react';
import { FormulaNotebook } from './FormulaNotebook';
import { NotesReview } from './NotesReview';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSmartNotes } from '@/hooks/useSmartNotes';
import { useI18n } from '@/i18n/context';
import type { DocumentMeta } from '@/types';

export interface SmartNotesPanelProps {
  document: DocumentMeta;
  onOpenPage?: (page: number) => void;
}

/**
 * Local review workspace. Generated notes are clearly marked, while student
 * notes, comments, highlights and formula explanations are stored separately.
 */
export function SmartNotesPanel({ document, onOpenPage }: SmartNotesPanelProps) {
  const { t } = useI18n();
  const { data, preparing, error } = useSmartNotes(document);
  const [tab, setTab] = useState<'review' | 'formulas'>('review');

  return (
    <section
      id="smart-notes"
      className="scroll-mt-4 rounded-card border border-border bg-card shadow-card"
      aria-labelledby="smart-notes-title"
    >
      <div className="flex flex-col gap-3 border-b border-border p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2
            id="smart-notes-title"
            className="flex items-center gap-2 text-sm font-semibold text-foreground"
          >
            <NotebookPen className="size-4 text-accent" aria-hidden="true" />
            {t('notes.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
            {t('notes.subtitle')}
          </p>
        </div>
        {data ? (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Badge variant="neutral">
              {data.entries.length === 1
                ? t('notes.searchCountOne')
                : t('notes.searchCount', { count: data.entries.length })}
            </Badge>
            <Badge variant="outline">
              <Sigma aria-hidden="true" />
              {data.formulas.length}
            </Badge>
          </div>
        ) : null}
      </div>

      <div className="p-5">
        {error ? (
          <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
            {t('notes.error')}
          </p>
        ) : preparing || !data ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {t('notes.preparing')}
          </p>
        ) : (
          <Tabs value={tab} onValueChange={(value) => setTab(value as 'review' | 'formulas')}>
            <TabsList aria-label={t('notes.title')}>
              <TabsTrigger value="review">
                <ListTree aria-hidden="true" />
                {t('notes.tab.review')}
              </TabsTrigger>
              <TabsTrigger value="formulas">
                <Sigma aria-hidden="true" />
                {t('notes.tab.formulas')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="review">
              <NotesReview
                data={data}
                documentKind={document.kind}
                onOpenPage={onOpenPage}
                onShowFormulas={() => setTab('formulas')}
              />
            </TabsContent>
            <TabsContent value="formulas">
              <FormulaNotebook
                formulas={data.formulas}
                documentName={document.name}
                documentKind={document.kind}
                onOpenPage={onOpenPage}
              />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </section>
  );
}
