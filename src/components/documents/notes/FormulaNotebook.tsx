import { Check, Plus, RotateCcw, Sigma, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SearchInput } from '@/components/common/SearchInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n/context';
import { updateFormulaEntry } from '@/services/storage/notes';
import type { DocumentKind, FormulaEntry, FormulaVariable } from '@/types';

interface FormulaCardProps {
  entry: FormulaEntry;
  documentName: string;
  documentKind: DocumentKind;
  onOpenPage?: (page: number) => void;
}

function FormulaCard({ entry, documentName, documentKind, onOpenPage }: FormulaCardProps) {
  const { t } = useI18n();
  const [formula, setFormula] = useState(entry.formula);
  const [explanation, setExplanation] = useState(entry.explanation);
  const [variables, setVariables] = useState<FormulaVariable[]>(entry.variables);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setFormula(entry.formula);
    setExplanation(entry.explanation);
    setVariables(entry.variables);
  }, [entry.id, entry.formula, entry.explanation, entry.variables]);

  async function save() {
    setSaving(true);
    setFeedback(null);
    try {
      await updateFormulaEntry(entry.id, { formula, explanation, variables });
      setFeedback(t('formula.saved'));
    } catch {
      setFeedback(t('common.error'));
    } finally {
      setSaving(false);
    }
  }

  function updateVariable(index: number, patch: Partial<FormulaVariable>) {
    setVariables((current) =>
      current.map((variable, position) =>
        position === index ? { ...variable, ...patch } : variable,
      ),
    );
  }

  const pageLabel =
    entry.page !== undefined
      ? documentKind === 'pptx'
        ? t('notes.slide', { page: entry.page })
        : t('notes.page', { page: entry.page })
      : null;

  return (
    <article
      className="rounded-xl border border-border bg-card p-4"
      data-formula-entry={entry.id}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="default">
          <Sigma aria-hidden="true" />
          {t('formula.title')}
        </Badge>
        <span className="min-w-0 truncate text-[11px] text-muted-foreground">
          {t('formula.sourceDocument', { name: documentName })}
          {entry.sourceTitle ? ` · ${entry.sourceTitle}` : ''}
        </span>
        {entry.page !== undefined ? (
          <button
            type="button"
            className="ms-auto rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent hover:bg-accent-soft"
            onClick={() => {
              if (entry.page !== undefined) onOpenPage?.(entry.page);
            }}
          >
            {pageLabel}
          </button>
        ) : null}
      </div>

      <div className="mt-3 rounded-lg bg-muted/50 px-3 py-2.5">
        <Input
          value={formula}
          onChange={(event) => setFormula(event.target.value)}
          aria-label={t('formula.title')}
          className="h-auto border-0 bg-transparent px-0 py-0 font-mono text-base font-medium shadow-none focus-visible:ring-0"
        />
      </div>
      {entry.originalFormula && formula !== entry.originalFormula ? (
        <button
          type="button"
          className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          onClick={() => setFormula(entry.originalFormula ?? entry.formula)}
        >
          <RotateCcw className="size-3" aria-hidden="true" />
          {t('formula.restoreFormula')}
        </button>
      ) : null}

      <div className="mt-3">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {t('formula.variables')}
        </h4>
        {variables.length === 0 ? (
          <p className="mt-1 text-xs text-muted-foreground">{t('formula.noVariables')}</p>
        ) : (
          <div className="mt-1.5 space-y-1.5">
            <div className="hidden grid-cols-[3.5rem_minmax(0,1fr)_4.5rem_2rem] gap-2 px-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:grid">
              <span>{t('formula.symbol')}</span>
              <span>{t('formula.meaning')}</span>
              <span>{t('formula.unit')}</span>
              <span />
            </div>
            {variables.map((variable, index) => (
              <div
                key={index}
                className="grid grid-cols-2 gap-2 rounded-lg border border-border/70 p-2 sm:grid-cols-[3.5rem_minmax(0,1fr)_4.5rem_2rem] sm:border-0 sm:p-0"
              >
                <Input
                  value={variable.symbol}
                  onChange={(event) => updateVariable(index, { symbol: event.target.value })}
                  aria-label={t('formula.symbol')}
                  className="h-8 px-2 font-mono text-xs"
                />
                <Input
                  value={variable.meaning}
                  onChange={(event) => updateVariable(index, { meaning: event.target.value })}
                  placeholder={t('formula.meaning')}
                  aria-label={t('formula.meaning')}
                  className="h-8 px-2 text-xs"
                />
                <Input
                  value={variable.unit}
                  onChange={(event) => updateVariable(index, { unit: event.target.value })}
                  placeholder={t('formula.unit')}
                  aria-label={t('formula.unit')}
                  className="h-8 px-2 text-xs"
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8 justify-self-end"
                  aria-label={t('formula.removeVariable')}
                  onClick={() =>
                    setVariables((current) => current.filter((_, position) => position !== index))
                  }
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="mt-1 h-7 px-2 text-[11px]"
          onClick={() =>
            setVariables((current) => [
              ...current,
              { symbol: '', meaning: '', unit: '', detected: false },
            ])
          }
        >
          <Plus aria-hidden="true" />
          {t('formula.addVariable')}
        </Button>
      </div>

      <div className="mt-3">
        <label
          htmlFor={`formula-explanation-${entry.id}`}
          className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {t('formula.explanation')}
        </label>
        <Textarea
          id={`formula-explanation-${entry.id}`}
          value={explanation}
          onChange={(event) => setExplanation(event.target.value)}
          rows={3}
          placeholder={t('formula.explanationPlaceholder')}
          className="mt-1"
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void save()} disabled={saving || !formula.trim()}>
          <Check aria-hidden="true" />
          {t('formula.save')}
        </Button>
        {feedback ? (
          <span className="text-[11px] text-muted-foreground" role="status">
            {feedback}
          </span>
        ) : null}
      </div>
    </article>
  );
}

export interface FormulaNotebookProps {
  formulas: FormulaEntry[];
  documentName: string;
  documentKind: DocumentKind;
  onOpenPage?: (page: number) => void;
}

export function FormulaNotebook({
  formulas,
  documentName,
  documentKind,
  onOpenPage,
}: FormulaNotebookProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');

  if (formulas.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6 text-center">
        <Sigma className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
        <p className="mt-2 text-sm text-muted-foreground">{t('formula.empty')}</p>
      </div>
    );
  }

  const normalizedQuery = query.trim().toLowerCase();
  const visible = normalizedQuery
    ? formulas.filter((entry) =>
        `${entry.formula} ${entry.explanation} ${entry.sourceTitle ?? ''}`
          .toLowerCase()
          .includes(normalizedQuery),
      )
    : formulas;

  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        {t('notes.formulaDisclaimer')}
      </p>
      <SearchInput
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery('')}
        placeholder={t('formula.searchPlaceholder')}
        aria-label={t('formula.searchPlaceholder')}
      />
      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          {t('formula.noResults')}
        </p>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {visible.map((entry) => (
            <FormulaCard
              key={entry.id}
              entry={entry}
              documentName={documentName}
              documentKind={documentKind}
              onOpenPage={onOpenPage}
            />
          ))}
        </div>
      )}
    </div>
  );
}
