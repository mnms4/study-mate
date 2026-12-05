import { BookmarkCheck, BookmarkX, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SearchInput } from '@/components/common/SearchInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useI18n } from '@/i18n/context';
import { useStudy } from '@/hooks/useStudy';
import { removeBookmark, toggleBookmark } from '@/services/storage/bookmarks';
import {
  queryTerms,
  termMatches,
  tokenize,
} from '@/services/document-processing/normalize';
import type { AnalysisStage } from '@/services/document-processing/types';
import type { TranslationKey } from '@/i18n/en';
import type {
  DocumentBookmark,
  DocumentMeta,
  ExtractedItemType,
  ItemConfidence,
  ProcessingWarningCode,
  StudySection,
} from '@/types';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/format';
import { HighlightedText } from './HighlightedText';
import { StudySectionReader } from './StudySectionReader';

export interface StudyWorkspaceProps {
  document: DocumentMeta;
  focusSectionId?: string;
  initialQuery?: string;
  onOpenPage?: (page: number) => void;
}

const TYPE_LABEL_KEYS: Record<ExtractedItemType, TranslationKey> = {
  heading: 'study.type.heading',
  definition: 'study.type.definition',
  'scientific-term': 'study.type.scientific-term',
  abbreviation: 'study.type.abbreviation',
  unit: 'study.type.unit',
  equation: 'study.type.equation',
  formula: 'study.type.formula',
  'numbered-list': 'study.type.numbered-list',
  'important-phrase': 'study.type.important-phrase',
};

const TYPE_ORDER: Record<ExtractedItemType, number> = {
  heading: 0,
  definition: 1,
  abbreviation: 2,
  equation: 3,
  unit: 4,
  formula: 5,
  'scientific-term': 6,
  'numbered-list': 7,
  'important-phrase': 8,
};

const CONFIDENCE_KEYS: Record<ItemConfidence, TranslationKey> = {
  high: 'study.items.confidence.high',
  medium: 'study.items.confidence.medium',
  low: 'study.items.confidence.low',
};

const WARNING_KEYS: Record<ProcessingWarningCode, TranslationKey> = {
  'tables-unavailable': 'study.warning.tables-unavailable',
  'images-skipped': 'study.warning.images-skipped',
  'speaker-notes-skipped': 'study.warning.speaker-notes-skipped',
  'content-truncated': 'study.warning.content-truncated',
  'items-truncated': 'study.warning.items-truncated',
  'index-truncated': 'study.warning.index-truncated',
  'no-text': 'study.warning.no-text',
  'formatting-notes': 'study.warning.formatting-notes',
  'headings-inferred': 'study.warning.headings-inferred',
};

function stageKey(stage: AnalysisStage): TranslationKey {
  switch (stage) {
    case 'reading':
      return 'study.status.reading';
    case 'extracting':
      return 'study.status.extracting';
    case 'structuring':
      return 'study.status.structuring';
    case 'classifying':
      return 'study.status.classifying';
    case 'indexing':
      return 'study.status.indexing';
    default:
      return 'study.status.analyzing';
  }
}

interface Occurrence {
  key: string;
  section: StudySection;
  snippet: string;
}

function pageLabel(
  kind: DocumentMeta['kind'],
  page: number,
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string,
): string {
  return kind === 'pptx'
    ? t('study.items.slide', { page })
    : t('study.items.page', { page });
}

export function StudyWorkspace({
  document,
  focusSectionId,
  initialQuery,
  onOpenPage,
}: StudyWorkspaceProps) {
  const { t, locale } = useI18n();
  const study = useStudy(document);
  const [tab, setTab] = useState('content');
  const [query, setQuery] = useState(initialQuery ?? '');
  const [selectedSectionId, setSelectedSectionId] = useState<string | undefined>(focusSectionId);
  const [itemFilter, setItemFilter] = useState<'all' | ExtractedItemType>('all');

  const terms = useMemo(() => queryTerms(query), [query]);
  const sections = study.sections;
  const structure = study.structure;

  useEffect(() => {
    if (!focusSectionId) return;
    setSelectedSectionId(focusSectionId);
    setTab('content');
  }, [focusSectionId]);

  useEffect(() => {
    if (!initialQuery) return;
    setQuery(initialQuery);
    setTab('content');
  }, [initialQuery]);

  useEffect(() => {
    if (selectedSectionId || sections.length === 0) return;
    setSelectedSectionId(sections[0]?.id);
  }, [sections, selectedSectionId]);

  const selectedSection = sections.find((section) => section.id === selectedSectionId) ?? sections[0];
  const bookmarkedIds = useMemo(
    () => new Set(study.bookmarks.map((bookmark) => bookmark.sectionId)),
    [study.bookmarks],
  );

  const occurrences = useMemo<Occurrence[]>(() => {
    if (terms.length === 0) return [];
    const found: Occurrence[] = [];
    for (const section of sections) {
      for (const token of tokenize(section.text)) {
        if (!terms.some((term) => termMatches(token.term, term))) continue;
        const start = Math.max(0, token.start - 45);
        const end = Math.min(section.text.length, token.end + 55);
        found.push({
          key: `${section.id}:${token.start}`,
          section,
          snippet: section.text.slice(start, end),
        });
        if (found.length >= 100) break;
      }
      if (found.length >= 100) break;
    }
    return found;
  }, [sections, terms]);

  const presentTypes = useMemo(
    () => [...new Set(study.items.map((item) => item.type))],
    [study.items],
  );

  const visibleItems = useMemo(() => {
    const filtered =
      itemFilter === 'all'
        ? study.items
        : study.items.filter((item) => item.type === itemFilter);
    return [...filtered].sort(
      (a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.sectionTitle.localeCompare(b.sectionTitle),
    );
  }, [study.items, itemFilter]);

  const percent =
    study.progress && study.progress.total > 0
      ? Math.min(100, Math.round((study.progress.current / study.progress.total) * 100))
      : 15;
  const stageLabel = study.progress
    ? t(stageKey(study.progress.stage))
    : t('study.status.reading');

  const toggleSectionBookmark = (section: StudySection) => {
    void toggleBookmark(section).catch(() => undefined);
  };

  const openBookmark = (bookmark: DocumentBookmark) => {
    setSelectedSectionId(bookmark.sectionId);
    setTab('content');
  };

  if (study.loading) {
    return (
      <Card className="space-y-3 p-5">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-3 w-full max-w-lg" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="text-sm font-semibold text-foreground">{t('study.title')}</h2>
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
            {t('study.subtitle')}
          </p>
        </div>
        {structure ? (
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <Badge variant="neutral" title={t('study.engine', { engine: structure.engine })}>
              {structure.engine}
            </Badge>
            <span className="text-[11px] text-muted-foreground">
              {t('study.analyzedAt', { date: formatDate(structure.processedAt, locale) })}
            </span>
          </div>
        ) : null}
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {study.analyzing ? (
          <Notice tone="info" title={t('study.status.analyzing')}>
            <div className="space-y-2">
              <p>{stageLabel}</p>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-border"
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          </Notice>
        ) : null}

        {!study.analyzing && (study.error || structure?.status === 'error') ? (
          <Notice tone="danger" title={t('study.status.error')}>
            <p className="break-words">{study.error ?? structure?.error ?? t('common.error')}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={study.retry}>
              <RefreshCw aria-hidden="true" />
              {t('study.retry')}
            </Button>
          </Notice>
        ) : null}

        {!study.analyzing && structure?.status === 'empty' ? (
          <Notice tone="warning" title={t('study.status.empty')}>
            <p>{t('study.warning.no-text')}</p>
          </Notice>
        ) : null}

        {!study.analyzing && structure?.status === 'unsupported' ? (
          <Notice tone="warning" title={t('study.status.unsupported')} />
        ) : null}

        {!study.analyzing && structure?.status === 'ready' && structure.warnings.length > 0 ? (
          <Notice tone="info" title={t('study.warning.title')}>
            <ul className="list-disc space-y-1 ps-4">
              {structure.warnings.map((warning) => (
                <li key={`${warning.code}-${warning.detail ?? ''}`}>
                  {t(WARNING_KEYS[warning.code], { count: Number(warning.detail ?? 0) })}
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}

        {structure && structure.status !== 'error' && structure.status !== 'unsupported' ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span>{t('study.summary.sections', { count: structure.sectionCount })}</span>
              <span aria-hidden="true">·</span>
              <span>{t('study.summary.items', { count: structure.itemCount })}</span>
              <span aria-hidden="true">·</span>
              <span>{t('study.summary.words', { count: structure.wordCount })}</span>
              {structure.pageCount !== undefined ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{t('study.summary.pages', { count: structure.pageCount })}</span>
                </>
              ) : null}
            </div>

            <Tabs value={tab} onValueChange={setTab}>
              <TabsList aria-label={t('study.title')}>
                <TabsTrigger value="content">{t('study.tab.content')}</TabsTrigger>
                <TabsTrigger value="items">
                  {t('study.tab.items')}
                  <span className="text-muted-foreground">{study.items.length}</span>
                </TabsTrigger>
                <TabsTrigger value="bookmarks">
                  {t('study.tab.bookmarks')}
                  <span className="text-muted-foreground">{study.bookmarks.length}</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="content">
                <div className="grid gap-4 lg:grid-cols-[minmax(0,17rem)_1fr]">
                  <div className="space-y-3">
                    <SearchInput
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onClear={() => setQuery('')}
                      placeholder={t('study.search.placeholder')}
                      aria-label={t('study.search.placeholder')}
                    />

                    {query.trim().length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {t('study.search.results', { count: occurrences.length })}
                        </p>
                        {occurrences.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {t('study.search.noResults')}
                          </p>
                        ) : (
                          <ul className="max-h-72 space-y-1 overflow-y-auto">
                            {occurrences.map((occurrence) => (
                              <li key={occurrence.key}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedSectionId(occurrence.section.id)}
                                  className="w-full rounded-lg border border-border p-2 text-start transition-colors hover:bg-muted/60"
                                >
                                  <span className="block truncate text-[11px] font-medium text-foreground">
                                    {occurrence.section.title}
                                  </span>
                                  <span className="mt-0.5 block text-[11px] leading-5 text-muted-foreground">
                                    <HighlightedText text={occurrence.snippet} terms={terms} />
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <>
                        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t('study.outline.title')}
                        </h3>
                        {sections.length === 0 ? (
                          <p className="text-xs text-muted-foreground">{t('study.outline.empty')}</p>
                        ) : (
                          <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
                            {sections.map((section) => (
                              <li key={section.id}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedSectionId(section.id)}
                                  style={{
                                    paddingInlineStart: `${8 + Math.min(section.level, 3) * 12}px`,
                                  }}
                                  className={cn(
                                    'flex w-full items-center gap-2 rounded-lg py-1.5 pe-2 text-start text-xs transition-colors hover:bg-muted/60',
                                    section.id === selectedSection?.id
                                      ? 'bg-accent-soft font-medium text-foreground'
                                      : 'text-muted-foreground',
                                  )}
                                >
                                  <span className="min-w-0 flex-1 truncate">{section.title}</span>
                                  {bookmarkedIds.has(section.id) ? (
                                    <BookmarkCheck
                                      className="size-3 shrink-0 text-accent"
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                  {section.page !== undefined ? (
                                    <span className="shrink-0 text-[10px] tabular-nums">
                                      {section.page}
                                    </span>
                                  ) : null}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    )}
                  </div>

                  <div className="min-w-0">
                    {selectedSection ? (
                      <StudySectionReader
                        section={selectedSection}
                        kind={document.kind}
                        terms={terms}
                        bookmarked={bookmarkedIds.has(selectedSection.id)}
                        onToggleBookmark={toggleSectionBookmark}
                        onOpenPage={onOpenPage}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">{t('study.reader.empty')}</p>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="items">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      {t('study.items.title')}
                      <span className="ms-2 font-medium text-foreground">
                        {visibleItems.length}
                      </span>
                    </p>
                    <select
                      value={itemFilter}
                      onChange={(event) =>
                        setItemFilter(event.target.value as 'all' | ExtractedItemType)
                      }
                      aria-label={t('study.items.title')}
                      className="h-8 rounded-lg border border-border bg-card px-2 text-xs text-foreground"
                    >
                      <option value="all">{t('study.items.filterAll')}</option>
                      {presentTypes.map((type) => (
                        <option key={type} value={type}>
                          {t(TYPE_LABEL_KEYS[type])}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-[11px] leading-5 text-muted-foreground">
                    {t('study.items.note')}
                  </p>

                  {visibleItems.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('study.items.empty')}</p>
                  ) : (
                    <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
                      {visibleItems.map((item) => (
                        <li key={item.id} className="rounded-xl border border-border p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge>{t(TYPE_LABEL_KEYS[item.type])}</Badge>
                            {item.page !== undefined ? (
                              <Badge variant="neutral">
                                {pageLabel(document.kind, item.page, t)}
                              </Badge>
                            ) : null}
                            <Badge variant={item.validated ? 'success' : 'warning'}>
                              {item.validated
                                ? t('study.items.validated')
                                : t('study.items.heuristic')}
                            </Badge>
                            <Badge variant="outline">
                              {t(CONFIDENCE_KEYS[item.confidence])}
                            </Badge>
                          </div>
                          <p className="mt-2 text-sm leading-6 text-foreground">{item.text}</p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span className="min-w-0 truncate">
                              {item.sectionTitle}
                              {' · '}
                              {t('study.items.method', { method: item.method })}
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedSectionId(item.sectionId);
                                setTab('content');
                              }}
                            >
                              {t('study.items.open')}
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="bookmarks">
                {study.bookmarks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('study.bookmarks.empty')}</p>
                ) : (
                  <ul className="space-y-2">
                    {study.bookmarks.map((bookmark) => (
                      <li key={bookmark.id} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {bookmark.sectionTitle}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {bookmark.page !== undefined
                                ? `${pageLabel(document.kind, bookmark.page, t)} · `
                                : ''}
                              {formatDate(bookmark.createdAt, locale)}
                            </p>
                            <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                              {bookmark.text}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openBookmark(bookmark)}
                            >
                              {t('study.bookmarks.open')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={t('study.bookmarks.remove')}
                              onClick={() => {
                                void removeBookmark(bookmark.id).catch(() => undefined);
                              }}
                            >
                              <BookmarkX className="size-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>
            </Tabs>
          </>
        ) : null}
      </div>
    </Card>
  );
}
