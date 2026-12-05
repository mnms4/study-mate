import { ChevronDown, ChevronRight, Highlighter, Plus, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { NoteEntryCard } from './NoteEntryCard';
import { SearchInput } from '@/components/common/SearchInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { addPersonalNote, toggleNoteSectionBookmark } from '@/services/storage/notes';
import { useI18n } from '@/i18n/context';
import type { TranslationKey } from '@/i18n/en';
import type { DocumentKind, NoteSectionKind } from '@/types';
import type { SmartNotesData } from './types';
import { normalizeTerm, queryTerms } from '@/services/document-processing/normalize';
import type { StudyNoteEntry } from '@/types';
import { cn } from '@/utils/cn';

const SECTION_KEYS: Record<NoteSectionKind, TranslationKey> = {
  outline: 'notes.section.outline',
  'key-terms': 'notes.section.keyTerms',
  definitions: 'notes.section.definitions',
  equations: 'notes.section.equations',
  units: 'notes.section.units',
  procedures: 'notes.section.procedures',
  lists: 'notes.section.lists',
  tables: 'notes.section.tables',
  passages: 'notes.section.passages',
  personal: 'notes.section.personal',
};

export interface NotesReviewProps {
  data: SmartNotesData;
  documentKind: DocumentKind;
  onOpenPage?: (page: number) => void;
  onShowFormulas: () => void;
}

export function NotesReview({
  data,
  documentKind,
  onOpenPage,
  onShowFormulas,
}: NotesReviewProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [highlightsOnly, setHighlightsOnly] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [personalDraft, setPersonalDraft] = useState('');
  const [personalSaving, setPersonalSaving] = useState(false);
  const [personalFeedback, setPersonalFeedback] = useState<string | null>(null);

  const commentsByEntry = useMemo(() => {
    const map = new Map<string, SmartNotesData['comments']>();
    for (const comment of data.comments) {
      const list = map.get(comment.entryId) ?? [];
      list.push(comment);
      map.set(comment.entryId, list);
    }
    return map;
  }, [data.comments]);

  const highlightsByEntry = useMemo(() => {
    const map = new Map<string, SmartNotesData['highlights']>();
    for (const highlight of data.highlights) {
      const list = map.get(highlight.entryId) ?? [];
      list.push(highlight);
      map.set(highlight.entryId, list);
    }
    return map;
  }, [data.highlights]);

  const entriesBySection = useMemo(() => {
    const map = new Map<string, StudyNoteEntry[]>();
    for (const entry of data.entries) {
      const list = map.get(entry.sectionId) ?? [];
      list.push(entry);
      map.set(entry.sectionId, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.order - b.order);
    return map;
  }, [data.entries]);

  const terms = useMemo(() => queryTerms(query), [query]);
  const filtering = terms.length > 0 || highlightsOnly;

  const visibleSections = useMemo(() => {
    function entryMatches(entry: StudyNoteEntry): boolean {
      if (highlightsOnly && (highlightsByEntry.get(entry.id)?.length ?? 0) === 0) return false;
      if (terms.length === 0) return true;
      const haystack = normalizeTerm(
        [entry.text, entry.note ?? '', entry.sourceTitle ?? '', ...(entry.items ?? [])].join(' '),
      );
      return terms.every((term) => haystack.includes(term));
    }

    return data.sections
      .map((section) => {
        const all = entriesBySection.get(section.id) ?? [];
        const sectionMatches =
          terms.length > 0 && terms.every((term) => normalizeTerm(section.title).includes(term));
        const withHighlights = highlightsOnly
          ? all.filter((entry) => (highlightsByEntry.get(entry.id)?.length ?? 0) > 0)
          : all;
        const entries =
          terms.length === 0
            ? withHighlights
            : sectionMatches
              ? withHighlights
              : withHighlights.filter((entry) => entryMatches(entry));
        return { section, entries };
      })
      .filter((item) => (filtering ? item.entries.length > 0 : true));
  }, [data.sections, entriesBySection, highlightsByEntry, highlightsOnly, terms, filtering]);

  const visibleCount = visibleSections.reduce((total, item) => total + item.entries.length, 0);
  const noteCount = filtering ? visibleCount : data.entries.length;
  const countLabel =
    noteCount === 1
      ? t('notes.searchCountOne')
      : t('notes.searchCount', { count: noteCount });
  const personalSection = data.sections.find((section) => section.kind === 'personal');

  async function savePersonalNote() {
    if (!personalSection) return;
    const text = personalDraft.trim();
    if (!text) return;
    setPersonalSaving(true);
    setPersonalFeedback(null);
    try {
      await addPersonalNote(
        personalSection.documentId,
        personalSection.subjectId,
        personalSection.id,
        text,
      );
      setPersonalDraft('');
      setPersonalFeedback(t('notes.saved'));
      setCollapsed((current) => ({ ...current, [personalSection.id]: false }));
    } catch {
      setPersonalFeedback(t('common.error'));
    } finally {
      setPersonalSaving(false);
    }
  }

  if (data.sections.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('notes.emptySection')}</p>;
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[210px_minmax(0,1fr)] lg:items-start">
      <aside className="hidden lg:block">
        <nav className="sticky top-4 rounded-xl border border-border bg-muted/30 p-3" aria-label={t('notes.toc')}>
          <h3 className="px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('notes.toc')}
          </h3>
          <ul className="mt-2 space-y-0.5">
            {visibleSections.map(({ section }) => {
              const count = entriesBySection.get(section.id)?.length ?? 0;
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-start text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    onClick={() =>
                      window.document
                        .getElementById(`note-section-${section.id}`)
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                  >
                    <ChevronRight className="size-3 shrink-0 rtl:rotate-180" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{t(SECTION_KEYS[section.kind])}</span>
                    <span className="text-[10px] tabular-nums">{count}</span>
                    {section.bookmarked ? (
                      <Star className="size-3 fill-warning text-warning" aria-hidden="true" />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onClear={() => setQuery('')}
            placeholder={t('notes.searchPlaceholder')}
            aria-label={t('notes.searchPlaceholder')}
            className="min-w-0 flex-1"
          />
          <div className="flex items-center gap-2">
            <Button
              variant={highlightsOnly ? 'default' : 'outline'}
              size="sm"
              aria-pressed={highlightsOnly}
              onClick={() => setHighlightsOnly((active) => !active)}
            >
              <Highlighter aria-hidden="true" />
              {t('notes.highlightsOnly')}
            </Button>
            <Badge variant="neutral">{countLabel}</Badge>
          </div>
        </div>

        <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          {t('notes.keyTermsDisclaimer')}
        </p>

        {visibleSections.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            {t('notes.noResults')}
          </p>
        ) : (
          <div className="space-y-3">
            {visibleSections.map(({ section, entries }) => {
              const expanded = filtering || !collapsed[section.id];
              const personal = section.kind === 'personal';
              return (
                <section
                  key={section.id}
                  id={`note-section-${section.id}`}
                  className="scroll-mt-4 overflow-hidden rounded-xl border border-border bg-card"
                >
                  <div className="flex items-center gap-2 border-b border-border bg-muted/20 px-3 py-2.5">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-start"
                      onClick={() =>
                        setCollapsed((current) => ({
                          ...current,
                          [section.id]: !current[section.id],
                        }))
                      }
                      aria-expanded={expanded}
                    >
                      {expanded ? (
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                      )}
                      <span className="truncate text-sm font-semibold text-foreground">
                        {t(SECTION_KEYS[section.kind])}
                      </span>
                      <Badge variant="neutral">{entries.length}</Badge>
                      {personal ? (
                        <Badge variant="success">{t('notes.badge.personal')}</Badge>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      className={cn(
                        'rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                        section.bookmarked && 'text-warning hover:text-warning',
                      )}
                      aria-label={
                        section.bookmarked
                          ? t('notes.action.unbookmark')
                          : t('notes.action.bookmark')
                      }
                      aria-pressed={section.bookmarked}
                      onClick={() => void toggleNoteSectionBookmark(section.id)}
                    >
                      <Star
                        className={cn('size-4', section.bookmarked && 'fill-warning')}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {expanded ? (
                    <div className="space-y-2 p-3">
                      {entries.length === 0 ? (
                        <p className="px-1 py-2 text-xs text-muted-foreground">
                          {t('notes.emptySection')}
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {entries.map((entry) => (
                            <NoteEntryCard
                              key={entry.id}
                              entry={entry}
                              comments={commentsByEntry.get(entry.id) ?? []}
                              highlights={highlightsByEntry.get(entry.id) ?? []}
                              documentKind={documentKind}
                              onOpenPage={onOpenPage}
                              onShowFormulas={onShowFormulas}
                            />
                          ))}
                        </ul>
                      )}

                      {personal ? (
                        <div className="rounded-xl border border-dashed border-accent/40 bg-accent-soft/10 p-3">
                          <Textarea
                            value={personalDraft}
                            onChange={(event) => setPersonalDraft(event.target.value)}
                            rows={3}
                            placeholder={t('notes.personalPlaceholder')}
                            aria-label={t('notes.personalPlaceholder')}
                          />
                          <div className="mt-2 flex items-center gap-2">
                            <Button
                              size="sm"
                              onClick={() => void savePersonalNote()}
                              disabled={personalSaving || !personalDraft.trim()}
                            >
                              <Plus aria-hidden="true" />
                              {t('notes.action.addPersonal')}
                            </Button>
                            {personalFeedback ? (
                              <span className="text-[11px] text-muted-foreground" role="status">
                                {personalFeedback}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
