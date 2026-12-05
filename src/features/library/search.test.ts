import { describe, expect, it } from 'vitest';
import type { DocumentMeta, Subject } from '@/types';
import {
  hasQuery,
  matchesDocument,
  matchesSubject,
  normalizeSearchValue,
} from './search';
import { sortDocuments, sortSubjects } from './sorting';

const subject: Subject = {
  id: 'subject-1',
  name: 'Organic Chemistry',
  description: 'Reactions, mechanisms and synthesis',
  courseCode: 'CHEM 201',
  createdAt: 1_000,
  updatedAt: 1_000,
};

const document: DocumentMeta = {
  id: 'document-1',
  subjectId: 'subject-1',
  name: 'Lecture 4 — Alkenes',
  fileName: 'Lecture 4 - Alkenes.pdf',
  mimeType: 'application/pdf',
  kind: 'pdf',
  size: 2048,
  createdAt: 2_000,
  updatedAt: 2_000,
};

describe('search normalization', () => {
  it('ignores case and repeated whitespace', () => {
    expect(normalizeSearchValue('  Organic   CHEMISTRY ')).toBe('organic chemistry');
  });

  it('normalizes Arabic alef variants and strips diacritics', () => {
    expect(normalizeSearchValue('أَحْمَد')).toBe('احمد');
    expect(normalizeSearchValue('إبراهيم')).toBe('ابراهيم');
  });
});

describe('matchesSubject', () => {
  it('matches name, description and course code', () => {
    expect(matchesSubject(subject, 'chem')).toBe(true);
    expect(matchesSubject(subject, 'mechanisms')).toBe(true);
    expect(matchesSubject(subject, 'CHEM 201')).toBe(true);
  });

  it('requires every search term to match', () => {
    expect(matchesSubject(subject, 'organic mechanisms')).toBe(true);
    expect(matchesSubject(subject, 'organic physics')).toBe(false);
  });

  it('treats an empty query as a match', () => {
    expect(matchesSubject(subject, '   ')).toBe(true);
    expect(hasQuery('   ')).toBe(false);
    expect(hasQuery('chem')).toBe(true);
  });

  it('finds Arabic subjects regardless of hamza spelling', () => {
    const arabic: Subject = {
      id: 'subject-2',
      name: 'الكيمياء العضوية',
      createdAt: 1,
      updatedAt: 1,
    };
    expect(matchesSubject(arabic, 'الكيمياء')).toBe(true);
    expect(matchesSubject(arabic, 'الاحياء')).toBe(false);
  });
});

describe('matchesDocument', () => {
  it('matches document name, original file name, subject and format', () => {
    expect(matchesDocument(document, subject.name, 'alkenes')).toBe(true);
    expect(matchesDocument(document, subject.name, 'chemistry')).toBe(true);
    expect(matchesDocument(document, subject.name, 'pdf')).toBe(true);
    expect(matchesDocument(document, subject.name, 'biology')).toBe(false);
  });
});

describe('sorting', () => {
  const subjects: Subject[] = [
    { id: 'b', name: 'Beta', createdAt: 20, updatedAt: 20, lastAccessedAt: 5 },
    { id: 'a', name: 'Alpha', createdAt: 30, updatedAt: 30 },
    { id: 'c', name: 'Gamma', createdAt: 10, updatedAt: 10, lastAccessedAt: 40 },
  ];

  it('sorts subjects by name, date added and recent access', () => {
    expect(sortSubjects(subjects, 'name', 'en').map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(sortSubjects(subjects, 'created', 'en').map((item) => item.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortSubjects(subjects, 'accessed', 'en').map((item) => item.id)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  it('does not mutate the input array', () => {
    const input = [...subjects];
    sortSubjects(input, 'name', 'en');
    expect(input.map((item) => item.id)).toEqual(['b', 'a', 'c']);
  });

  it('sorts documents by most recently added', () => {
    const documents: DocumentMeta[] = [
      { ...document, id: 'old', createdAt: 1 },
      { ...document, id: 'new', createdAt: 9 },
    ];
    expect(sortDocuments(documents, 'created', 'en').map((item) => item.id)).toEqual([
      'new',
      'old',
    ]);
  });
});
