import type { SearchIndexEntry, StudySection, DocumentMeta } from '@/types';
import { tokenize } from './normalize';
import { ANALYSIS_LIMITS } from './limits';

/** Builds one index record per document + normalized term. */
export function buildSearchIndex(
  meta: DocumentMeta,
  sections: readonly StudySection[],
): { entries: SearchIndexEntry[]; truncated: boolean } {
  const byTerm = new Map<string, { sectionIds: Set<string>; count: number }>();

  for (const section of sections) {
    for (const token of tokenize(`${section.title}\n${section.text}`)) {
      if (token.term.length === 0) continue;
      const existing = byTerm.get(token.term);
      if (existing) {
        existing.count += 1;
        existing.sectionIds.add(section.id);
      } else {
        byTerm.set(token.term, { sectionIds: new Set([section.id]), count: 1 });
      }
    }
  }

  const sorted = [...byTerm.entries()].sort(
    (a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]),
  );
  const selected = sorted.slice(0, ANALYSIS_LIMITS.maxIndexTerms);

  const entries = selected.map<SearchIndexEntry>(([term, value]) => ({
    id: `${meta.id}:${term}`,
    term,
    documentId: meta.id,
    subjectId: meta.subjectId,
    sectionIds: [...value.sectionIds],
    count: value.count,
  }));

  return { entries, truncated: sorted.length > selected.length };
}
