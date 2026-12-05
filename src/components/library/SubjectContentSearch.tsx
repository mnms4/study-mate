import { SearchX } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SearchInput } from '@/components/common/SearchInput';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useI18n } from '@/i18n/context';
import { queryTerms } from '@/services/document-processing/normalize';
import { searchLibrary } from '@/services/search/search';
import type { DocumentSearchResult, SearchOccurrence } from '@/types';

function Snippet({ occurrence }: { occurrence: SearchOccurrence }) {
  const nodes = useMemo<ReactNode[]>(() => {
    const { snippet, highlights } = occurrence;
    if (highlights.length === 0) return [snippet];
    const parts: ReactNode[] = [];
    let cursor = 0;
    highlights.forEach((highlight, index) => {
      if (highlight.start < cursor) return;
      if (highlight.start > cursor) parts.push(snippet.slice(cursor, highlight.start));
      parts.push(
        <mark
          key={`${highlight.start}-${index}`}
          className="rounded bg-warning-soft px-0.5 text-foreground"
        >
          {snippet.slice(highlight.start, highlight.end)}
        </mark>,
      );
      cursor = highlight.end;
    });
    if (cursor < snippet.length) parts.push(snippet.slice(cursor));
    return parts;
  }, [occurrence]);

  return <>{nodes}</>;
}

/**
 * Full-text search across one subject's analyzed documents. Results link back
 * to the exact section in the original document.
 */
export function SubjectContentSearch({ subjectId }: { subjectId: string }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DocumentSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const terms = useMemo(() => queryTerms(query), [query]);
  const queryParam = encodeURIComponent(query.trim());

  useEffect(() => {
    if (terms.length === 0) {
      setResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchLibrary(query, { subjectId })
        .then((found) => {
          if (!cancelled) {
            setResults(found);
            setSearching(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
            setSearching(false);
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, subjectId, terms]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('study.subjectSearch.title')}</CardTitle>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('study.subjectSearch.body')}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <SearchInput
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onClear={() => setQuery('')}
          placeholder={t('study.subjectSearch.placeholder')}
          aria-label={t('study.subjectSearch.placeholder')}
          className="max-w-lg"
        />

        {terms.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('study.subjectSearch.hint')}</p>
        ) : searching ? (
          <p role="status" className="text-xs text-muted-foreground">
            {t('study.subjectSearch.searching')}
          </p>
        ) : results && results.length === 0 ? (
          <div className="flex items-start gap-2 rounded-lg border border-border p-3 text-xs text-muted-foreground">
            <SearchX className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{t('study.subjectSearch.noResults')}</span>
          </div>
        ) : results ? (
          <div className="space-y-3">
            {results.map((result) => (
              <div key={result.documentId} className="overflow-hidden rounded-xl border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                  <Link
                    to={`/app/documents/${result.documentId}?q=${queryParam}`}
                    className="truncate text-sm font-medium text-foreground hover:text-accent"
                  >
                    {result.documentName}
                  </Link>
                  <span className="text-[11px] text-muted-foreground">
                    {t('study.subjectSearch.resultCount', { count: result.occurrences.length })}
                  </span>
                </div>
                <ul className="divide-y divide-border">
                  {result.occurrences.slice(0, 8).map((occurrence, index) => (
                    <li key={`${occurrence.sectionId}-${index}`}>
                      <Link
                        to={`/app/documents/${result.documentId}?section=${encodeURIComponent(
                          occurrence.sectionId,
                        )}&q=${queryParam}`}
                        className="block px-3 py-2 transition-colors hover:bg-muted/60"
                      >
                        <span className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-foreground">
                          <span className="truncate">{occurrence.sectionTitle}</span>
                          {occurrence.page !== undefined ? (
                            <span className="text-muted-foreground">
                              {t('study.reader.page', { page: occurrence.page })}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                          <Snippet occurrence={occurrence} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {result.occurrences.length > 8 ? (
                  <Link
                    to={`/app/documents/${result.documentId}?q=${queryParam}`}
                    className="block border-t border-border px-3 py-2 text-[11px] font-medium text-accent"
                  >
                    {t('study.search.results', { count: result.occurrences.length })}
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
