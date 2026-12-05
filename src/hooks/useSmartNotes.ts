import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { getDatabase } from '@/services/storage/database';
import {
  ensureDocumentNotes,
  listFormulaEntries,
  listNoteComments,
  listNoteEntries,
  listNoteHighlights,
  listNoteSections,
} from '@/services/storage/notes';
import type {
  DocumentMeta,
  FormulaEntry,
  NoteComment,
  NoteHighlight,
  StudyNoteEntry,
  StudyNoteSection,
} from '@/types';
import { readableError } from '@/utils/files';

export interface SmartNotesSnapshot {
  sections: StudyNoteSection[];
  entries: StudyNoteEntry[];
  comments: NoteComment[];
  highlights: NoteHighlight[];
  formulas: FormulaEntry[];
}

export interface SmartNotesState {
  data: SmartNotesSnapshot | undefined;
  preparing: boolean;
  error: string | null;
}

/**
 * Loads live notes and creates them once from cached local analysis. No note
 * content ever leaves the browser.
 */
export function useSmartNotes(document: DocumentMeta | undefined): SmartNotesState {
  const documentId = document?.id;
  const kind = document?.kind;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!documentId || kind === 'unsupported') return;
    let cancelled = false;
    ensureDocumentNotes(documentId).catch((cause: unknown) => {
      if (!cancelled) setError(readableError(cause));
    });
    return () => {
      cancelled = true;
    };
  }, [documentId, kind]);

  const data = useLiveQuery(async (): Promise<SmartNotesSnapshot | undefined> => {
    if (!documentId) return undefined;
    const database = getDatabase();
    const [sections, entries, comments, highlights, formulas] = await Promise.all([
      listNoteSections(documentId, database),
      listNoteEntries(documentId, database),
      listNoteComments(documentId, database),
      listNoteHighlights(documentId, database),
      listFormulaEntries(documentId, database),
    ]);
    return { sections, entries, comments, highlights, formulas };
  }, [documentId]);

  return {
    data,
    preparing: Boolean(documentId) && kind !== 'unsupported' && !data && !error,
    error,
  };
}
