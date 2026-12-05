import type {
  NoteComment,
  NoteHighlight,
  StudyNoteEntry,
  StudyNoteSection,
  FormulaEntry,
} from '@/types';

/** Shared client-side shape for one document's notes. */
export interface SmartNotesData {
  sections: StudyNoteSection[];
  entries: StudyNoteEntry[];
  comments: NoteComment[];
  highlights: NoteHighlight[];
  formulas: FormulaEntry[];
}
