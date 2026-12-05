import type { ExtractedItemType, StudyTable } from './intelligence';

/** Generated note categories. The personal category is created empty for the student. */
export type NoteSectionKind =
  | 'outline'
  | 'key-terms'
  | 'definitions'
  | 'equations'
  | 'units'
  | 'procedures'
  | 'lists'
  | 'tables'
  | 'passages'
  | 'personal';

export type NoteKind =
  | 'heading'
  | 'key-term'
  | 'definition'
  | 'equation'
  | 'formula'
  | 'unit'
  | 'procedure'
  | 'list'
  | 'table'
  | 'passage'
  | 'personal';

/**
 * A collapsible notebook section. Generated sections are app-owned containers;
 * `personal` is authored by the student.
 */
export interface StudyNoteSection {
  id: string;
  documentId: string;
  subjectId: string;
  kind: NoteSectionKind;
  title: string;
  generated: boolean;
  bookmarked: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * One note card. Generated entries keep the exact extracted text in
 * `originalText`, so student edits can always be reverted.
 */
export interface StudyNoteEntry {
  id: string;
  documentId: string;
  subjectId: string;
  sectionId: string;
  kind: NoteKind;
  text: string;
  originalText?: string;
  items?: string[];
  table?: StudyTable;
  /** Student commentary attached to an extracted item (kept separate from its text). */
  note?: string;
  sourceSectionId?: string;
  sourceTitle?: string;
  page?: number;
  level?: number;
  itemType?: ExtractedItemType;
  generated: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface NoteComment {
  id: string;
  documentId: string;
  entryId: string;
  body: string;
  createdAt: number;
}

export interface NoteHighlight {
  id: string;
  documentId: string;
  entryId: string;
  start: number;
  end: number;
  text: string;
  createdAt: number;
}

export interface FormulaVariable {
  symbol: string;
  meaning: string;
  unit: string;
  /** True when the symbol was detected from formula text, not added by the student. */
  detected: boolean;
}

/**
 * Formula notebook card. Formula symbols are listed, never interpreted:
 * meanings, units and explanations are authored by the student.
 */
export interface FormulaEntry {
  id: string;
  documentId: string;
  subjectId: string;
  formula: string;
  originalFormula?: string;
  variables: FormulaVariable[];
  explanation: string;
  sourceSectionId?: string;
  sourceTitle?: string;
  page?: number;
  generated: boolean;
  createdAt: number;
  updatedAt: number;
}
