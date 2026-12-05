import type { DocumentSearchResult, SearchOccurrence, StudySection } from '@/types';
import { findTermHighlights, queryTerms, termMatches, tokenize } from '@/services/document-processing/normalize';
import type { StudyMateDatabase } from '@/services/storage/database';
import { getDatabase } from '@/services/storage/database';

export interface LibrarySearchScope {
  subjectId?: string;
  documentId?: string;
}

const MAX_DOCUMENTS = 20;
const MAX_OCCURRENCES_PER_DOCUMENT = 100;
const MAX_INDEX_ROWS_PER_TERM = 500;

function inScope(
  entry: { subjectId: string; documentId: string },
  scope: LibrarySearchScope,
): boolean {
  if (scope.subjectId && entry.subjectId !== scope.subjectId) return false;
  if (scope.documentId && entry.documentId !== scope.documentId) return false;
  return true;
}

function buildOccurrence(
  section: StudySection,
  documentName: string,
  subjectName: string | undefined,
  terms: readonly string[],
  tokenStart: number,
  tokenEnd: number,
): SearchOccurrence {
  const text = section.text;
  let start = Math.max(0, tokenStart - 70);
  let end = Math.min(text.length, tokenEnd + 90);

  if (start > 0) {
    const space = text.indexOf(' ', start);
    if (space !== -1 && space < tokenStart) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space > tokenEnd) end = space;
  }

  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  const body = text.slice(start, end);
  const highlights = findTermHighlights(body, terms).map((highlight) => ({
    start: highlight.start + prefix.length,
    end: highlight.end + prefix.length,
  }));

  return {
    documentId: section.documentId,
    documentName,
    subjectId: section.subjectId,
    ...(subjectName ? { subjectName } : {}),
    sectionId: section.id,
    sectionIndex: section.index,
    sectionTitle: section.title,
    ...(section.page !== undefined ? { page: section.page } : {}),
    snippet: `${prefix}${body.trim()}${suffix}`,
    highlights,
  };
}

/**
 * Local full-text search over the persisted index, then exact passage lookup in
 * the stored sections. Terms match exactly or by prefix (3+ characters), and
 * Arabic normalization runs on both the index and the query.
 */
export async function searchLibrary(
  query: string,
  scope: LibrarySearchScope = {},
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentSearchResult[]> {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];

  const sectionScores = new Map<string, Map<string, number>>();
  const documentScores = new Map<string, number>();

  for (const term of terms) {
    const collection =
      term.length >= 3
        ? database.documentSearchIndex.where('term').startsWith(term)
        : database.documentSearchIndex.where('term').equals(term);
    const entries = await collection.limit(MAX_INDEX_ROWS_PER_TERM).toArray();

    for (const entry of entries) {
      if (!inScope(entry, scope) || !termMatches(entry.term, term)) continue;
      documentScores.set(entry.documentId, (documentScores.get(entry.documentId) ?? 0) + entry.count);
      let sections = sectionScores.get(entry.documentId);
      if (!sections) {
        sections = new Map();
        sectionScores.set(entry.documentId, sections);
      }
      for (const sectionId of entry.sectionIds) {
        sections.set(sectionId, (sections.get(sectionId) ?? 0) + 1);
      }
    }
  }

  const documents = await database.documents.bulkGet([...documentScores.keys()]);
  const documentById = new Map(documents.filter(Boolean).map((meta) => [meta!.id, meta!]));
  const subjects = await database.subjects.bulkGet(
    [...new Set([...documentById.values()].map((meta) => meta.subjectId))],
  );
  const subjectById = new Map(subjects.filter(Boolean).map((subject) => [subject!.id, subject!]));

  const ranked = [...documentScores.entries()]
    .filter(([documentId]) => documentById.has(documentId))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_DOCUMENTS);

  const results: DocumentSearchResult[] = [];

  for (const [documentId] of ranked) {
    const meta = documentById.get(documentId);
    if (!meta) continue;
    const sectionIds = [...(sectionScores.get(documentId)?.keys() ?? [])];
    const stored = await database.documentSections.bulkGet(sectionIds);
    const sections = stored
      .filter((section): section is StudySection => section !== undefined && section.documentId === documentId)
      .sort((a, b) => a.index - b.index);

    const occurrences: SearchOccurrence[] = [];
    for (const section of sections) {
      for (const token of tokenize(section.text)) {
        if (!terms.some((term) => termMatches(token.term, term))) continue;
        occurrences.push(
          buildOccurrence(
            section,
            meta.name,
            subjectById.get(meta.subjectId)?.name,
            terms,
            token.start,
            token.end,
          ),
        );
        if (occurrences.length >= MAX_OCCURRENCES_PER_DOCUMENT) break;
      }
      if (occurrences.length >= MAX_OCCURRENCES_PER_DOCUMENT) break;
    }

    if (occurrences.length === 0) continue;
    const subjectName = subjectById.get(meta.subjectId)?.name;
    results.push({
      documentId,
      documentName: meta.name,
      subjectId: meta.subjectId,
      ...(subjectName ? { subjectName } : {}),
      occurrences,
    });
  }

  return results;
}
