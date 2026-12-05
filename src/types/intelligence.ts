import type { DocumentKind } from './index';

/** A navigable part of an extracted document (heading-based or per slide). */
export interface StudyBlock {
  id: string;
  type: 'heading' | 'paragraph' | 'list' | 'table' | 'text' | 'code';
  text: string;
  level?: number;
  page?: number;
  ordered?: boolean;
  items?: string[];
  table?: StudyTable;
}

export interface StudyTable {
  rows: string[][];
  hasHeader: boolean;
}

export interface StudySection {
  id: string;
  documentId: string;
  subjectId: string;
  index: number;
  title: string;
  level: number;
  page?: number;
  blocks: StudyBlock[];
  text: string;
}

export type ExtractedItemType =
  | 'definition'
  | 'scientific-term'
  | 'abbreviation'
  | 'unit'
  | 'equation'
  | 'formula'
  | 'numbered-list'
  | 'heading'
  | 'important-phrase';

export type ItemConfidence = 'high' | 'medium' | 'low';

/** Named deterministic rules, stored so every item can show how it was found. */
export type ExtractionMethod =
  | 'heading-structure-v1'
  | 'definition-pattern-v1'
  | 'abbreviation-pattern-v1'
  | 'unit-pattern-v1'
  | 'equation-pattern-v1'
  | 'formula-pattern-v1'
  | 'list-pattern-v1'
  | 'term-repetition-v1'
  | 'emphasis-cue-v1';

export interface ExtractedItem {
  id: string;
  documentId: string;
  subjectId: string;
  type: ExtractedItemType;
  text: string;
  normalized: string;
  page?: number;
  sectionId: string;
  sectionTitle: string;
  method: ExtractionMethod;
  confidence: ItemConfidence;
  /** True only for structural/pattern-validated findings; heuristics stay false. */
  validated: boolean;
}

export type ProcessingWarningCode =
  | 'tables-unavailable'
  | 'images-skipped'
  | 'speaker-notes-skipped'
  | 'content-truncated'
  | 'items-truncated'
  | 'index-truncated'
  | 'no-text'
  | 'formatting-notes'
  | 'headings-inferred';

export interface ProcessingWarning {
  code: ProcessingWarningCode;
  detail?: string;
}

export type AnalysisStatus = 'ready' | 'empty' | 'error' | 'unsupported';

export interface DocumentStructure {
  documentId: string;
  subjectId: string;
  title?: string;
  fingerprint: string;
  status: AnalysisStatus;
  kind: DocumentKind;
  pageCount?: number;
  sectionCount: number;
  blockCount: number;
  itemCount: number;
  wordCount: number;
  warnings: ProcessingWarning[];
  error?: string;
  engine: string;
  processedAt: number;
  durationMs?: number;
}

export interface SearchIndexEntry {
  id: string;
  term: string;
  documentId: string;
  subjectId: string;
  sectionIds: string[];
  count: number;
}

export interface DocumentBookmark {
  id: string;
  documentId: string;
  subjectId: string;
  sectionId: string;
  sectionIndex: number;
  sectionTitle: string;
  page?: number;
  text: string;
  createdAt: number;
}

export interface TextHighlight {
  start: number;
  end: number;
}

export interface SearchOccurrence {
  documentId: string;
  documentName: string;
  subjectId: string;
  subjectName?: string;
  sectionId: string;
  sectionIndex: number;
  sectionTitle: string;
  page?: number;
  snippet: string;
  highlights: TextHighlight[];
}

export interface DocumentSearchResult {
  documentId: string;
  documentName: string;
  subjectId: string;
  subjectName?: string;
  occurrences: SearchOccurrence[];
}
