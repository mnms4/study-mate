import type { DocumentMeta, Subject } from '@/types';

// Harakat, tanween, shadda, sukun, hamza/maddah marks and tatweel.
const ARABIC_MARKS = /[\u064B-\u0655\u0670\u0640]/g;

/**
 * Search normalization: case-insensitive, diacritic-insensitive for Arabic
 * (alef/hamza/teh marbuta variants) and tolerant of repeated whitespace.
 */
export function normalizeSearchValue(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(ARABIC_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

function termsOf(query: string): string[] {
  const normalized = normalizeSearchValue(query);
  return normalized.length === 0 ? [] : normalized.split(' ');
}

function matchesAll(haystack: string, terms: string[]): boolean {
  return terms.every((term) => haystack.includes(term));
}

export function matchesSubject(subject: Subject, query: string): boolean {
  const terms = termsOf(query);
  if (terms.length === 0) return true;
  const haystack = normalizeSearchValue(
    [subject.name, subject.description ?? '', subject.courseCode ?? ''].join(' '),
  );
  return matchesAll(haystack, terms);
}

export function matchesDocument(
  document: DocumentMeta,
  subjectName: string | undefined,
  query: string,
): boolean {
  const terms = termsOf(query);
  if (terms.length === 0) return true;
  const haystack = normalizeSearchValue(
    [document.name, document.fileName, subjectName ?? '', document.kind].join(' '),
  );
  return matchesAll(haystack, terms);
}

export function hasQuery(query: string): boolean {
  return normalizeSearchValue(query).length > 0;
}
