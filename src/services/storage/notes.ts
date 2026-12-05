import type {
  FormulaEntry,
  FormulaVariable,
  NoteComment,
  NoteHighlight,
  StudyNoteEntry,
  StudyNoteSection,
} from '@/types';
import { newId } from '@/utils/id';
import { ensureDocumentStructure } from './analysis';
import type { StudyMateDatabase } from './database';
import { getDatabase } from './database';
import { listDocumentItems, listDocumentSections } from './intelligence';
import { generateSmartNotes } from '@/services/notes/generate';

const inFlight = new Map<string, Promise<void>>();

export async function listNoteSections(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<StudyNoteSection[]> {
  const sections = await database.noteSections.where('documentId').equals(documentId).toArray();
  return sections.sort((a, b) => a.order - b.order);
}

export async function listNoteEntries(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<StudyNoteEntry[]> {
  const entries = await database.noteEntries.where('documentId').equals(documentId).toArray();
  return entries.sort((a, b) => a.order - b.order);
}

export async function listNoteComments(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<NoteComment[]> {
  return database.noteComments.where('documentId').equals(documentId).toArray();
}

export async function listNoteHighlights(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<NoteHighlight[]> {
  return database.noteHighlights.where('documentId').equals(documentId).toArray();
}

export async function listFormulaEntries(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<FormulaEntry[]> {
  const formulas = await database.formulaEntries.where('documentId').equals(documentId).toArray();
  return formulas.sort((a, b) => a.createdAt - b.createdAt);
}

async function createNotes(
  documentId: string,
  database: StudyMateDatabase,
): Promise<void> {
  const existing = await database.noteSections.where('documentId').equals(documentId).count();
  if (existing > 0) return;

  const meta = await database.documents.get(documentId);
  if (!meta) throw new Error('Document not found in the local library.');

  const structure = await ensureDocumentStructure(documentId, database);
  const [sections, items] =
    structure.status === 'ready'
      ? await Promise.all([
          listDocumentSections(documentId, database),
          listDocumentItems(documentId, database),
        ])
      : [[], []];

  const generated = generateSmartNotes({
    documentId,
    subjectId: meta.subjectId,
    sections,
    items,
  });

  await database.transaction(
    'rw',
    [database.noteSections, database.noteEntries, database.formulaEntries],
    async () => {
      const again = await database.noteSections.where('documentId').equals(documentId).count();
      if (again > 0) return;
      if (generated.sections.length > 0) {
        await database.noteSections.bulkPut(generated.sections);
      }
      if (generated.entries.length > 0) {
        await database.noteEntries.bulkPut(generated.entries);
      }
      if (generated.formulas.length > 0) {
        await database.formulaEntries.bulkPut(generated.formulas);
      }
    },
  );
}

/**
 * Creates deterministic smart notes from the cached document analysis the first
 * time notes are requested. Concurrent calls share one generation.
 */
export async function ensureDocumentNotes(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const pending = inFlight.get(documentId);
  if (pending) return pending;

  const promise = createNotes(documentId, database);
  inFlight.set(documentId, promise);
  try {
    await promise;
  } finally {
    inFlight.delete(documentId);
  }
}

export interface NoteEntryPatch {
  text?: string;
  note?: string;
}

export async function updateNoteEntry(
  entryId: string,
  patch: NoteEntryPatch,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const existing = await database.noteEntries.get(entryId);
  if (!existing) return;
  const update: Partial<StudyNoteEntry> = { updatedAt: Date.now() };
  if (patch.text !== undefined) {
    const text = patch.text.trim();
    if (text.length === 0) throw new Error('A note cannot be empty.');
    update.text = text;
  }
  if (patch.note !== undefined) {
    const note = patch.note.trim();
    if (note.length > 0) update.note = note;
    else update.note = undefined;
  }
  await database.noteEntries.update(entryId, update);
}

export async function restoreNoteEntry(
  entryId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const existing = await database.noteEntries.get(entryId);
  if (!existing?.originalText) return;
  await database.noteEntries.update(entryId, {
    text: existing.originalText,
    updatedAt: Date.now(),
  });
}

export async function addPersonalNote(
  documentId: string,
  subjectId: string,
  sectionId: string,
  text: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const body = text.trim();
  if (body.length === 0) throw new Error('A personal note cannot be empty.');
  const section = await database.noteSections.get(sectionId);
  if (!section || section.documentId !== documentId) {
    throw new Error('Note section not found.');
  }
  const siblings = await database.noteEntries.where('sectionId').equals(sectionId).toArray();
  const order = siblings.reduce((max, entry) => Math.max(max, entry.order + 1), 0);
  const now = Date.now();
  const entry: StudyNoteEntry = {
    id: newId(),
    documentId,
    subjectId,
    sectionId,
    kind: 'personal',
    text: body,
    generated: false,
    order,
    createdAt: now,
    updatedAt: now,
  };
  await database.noteEntries.put(entry);
}

export async function deletePersonalNote(
  entryId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const existing = await database.noteEntries.get(entryId);
  if (!existing || existing.generated) return;
  await database.transaction(
    'rw',
    [database.noteEntries, database.noteComments, database.noteHighlights],
    async () => {
      await database.noteEntries.delete(entryId);
      await database.noteComments.where('entryId').equals(entryId).delete();
      await database.noteHighlights.where('entryId').equals(entryId).delete();
    },
  );
}

export async function toggleNoteSectionBookmark(
  sectionId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<boolean> {
  const section = await database.noteSections.get(sectionId);
  if (!section) return false;
  const bookmarked = !section.bookmarked;
  await database.noteSections.update(sectionId, { bookmarked, updatedAt: Date.now() });
  return bookmarked;
}

export async function addNoteComment(
  documentId: string,
  entryId: string,
  body: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const text = body.trim();
  if (text.length === 0) return;
  const entry = await database.noteEntries.get(entryId);
  if (!entry) return;
  await database.noteComments.put({
    id: newId(),
    documentId,
    entryId,
    body: text,
    createdAt: Date.now(),
  });
}

export async function deleteNoteComment(
  commentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.noteComments.delete(commentId);
}

export async function addNoteHighlight(
  documentId: string,
  entryId: string,
  start: number,
  end: number,
  text: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const entry = await database.noteEntries.get(entryId);
  if (!entry) return;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return;
  if (start < 0 || end <= start || end > entry.text.length) return;
  const selected = entry.text.slice(start, end);
  if (selected.trim().length === 0) return;
  const existing = await database.noteHighlights.where('entryId').equals(entryId).toArray();
  if (existing.some((highlight) => highlight.start === start && highlight.end === end)) return;
  await database.noteHighlights.put({
    id: newId(),
    documentId,
    entryId,
    start,
    end,
    text: selected || text,
    createdAt: Date.now(),
  });
}

export async function deleteNoteHighlight(
  highlightId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.noteHighlights.delete(highlightId);
}

export async function clearNoteHighlights(
  entryId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.noteHighlights.where('entryId').equals(entryId).delete();
}

export interface FormulaPatch {
  formula?: string;
  explanation?: string;
  variables?: readonly FormulaVariable[];
}

export async function updateFormulaEntry(
  formulaId: string,
  patch: FormulaPatch,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const existing = await database.formulaEntries.get(formulaId);
  if (!existing) return;
  const update: Partial<FormulaEntry> = { updatedAt: Date.now() };
  if (patch.formula !== undefined) {
    const formula = patch.formula.trim();
    if (formula.length > 0) update.formula = formula;
  }
  if (patch.explanation !== undefined) {
    update.explanation = patch.explanation.trim();
  }
  if (patch.variables) {
    update.variables = patch.variables
      .map((variable) => ({
        symbol: variable.symbol.trim(),
        meaning: variable.meaning.trim(),
        unit: variable.unit.trim(),
        detected: variable.detected,
      }))
      .filter((variable) => variable.symbol.length > 0);
  }
  await database.formulaEntries.update(formulaId, update);
}
