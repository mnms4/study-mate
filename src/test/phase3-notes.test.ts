import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '@/services/backup/export-backup';
import { readBackupArchive, restoreBackup } from '@/services/backup/import-backup';
import { addDocuments, deleteDocument } from '@/services/storage/documents';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import {
  addNoteComment,
  addNoteHighlight,
  addPersonalNote,
  ensureDocumentNotes,
  listFormulaEntries,
  listNoteComments,
  listNoteEntries,
  listNoteHighlights,
  listNoteSections,
  restoreNoteEntry,
  toggleNoteSectionBookmark,
  updateFormulaEntry,
  updateNoteEntry,
} from '@/services/storage/notes';
import { createSubject, deleteSubject } from '@/services/storage/subjects';
import { activateTestDatabase, createTestDatabase, disposeTestDatabase } from './database';
import { createTextFile } from './fixtures';

const CONTENT = `Cell Biology
============

Photosynthesis is the process by which plants convert light into chemical energy.
The sample mass is 5 kg.
The equation v = d / t describes speed.

1. Prepare a slide.
2. Add a drop of water.

- Nucleus
- Mitochondria
`;

const ARABIC = `الخلايا
=======

الخلية هي الوحدة الأساسية للحياة.
الانقسام الخلوي عملية مهمة.
`;

describe('smart-note persistence and user editing', () => {
  let database: StudyMateDatabase;
  let subjectId: string;
  let documentId: string;

  beforeEach(async () => {
    database = activateTestDatabase(createTestDatabase());
    const subject = await createSubject({ name: 'Biology' }, database);
    subjectId = subject.id;
    const result = await addDocuments(
      subject.id,
      [createTextFile('cells.txt', CONTENT)],
      database,
    );
    const added = result.added[0];
    if (!added) throw new Error('fixture document was not added');
    documentId = added.id;
    await ensureDocumentNotes(documentId, database);
  });

  afterEach(async () => {
    await disposeTestDatabase(database);
  });

  it('persists all note sections and links entries to their source section', async () => {
    const sections = await listNoteSections(documentId, database);
    expect(sections).toHaveLength(10);
    expect(sections.map((section) => section.kind)).toContain('personal');

    const entries = await listNoteEntries(documentId, database);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => entry.documentId === documentId)).toBe(true);
    expect(entries.some((entry) => entry.sourceTitle && entry.sourceTitle.length > 0)).toBe(true);
    expect(entries.some((entry) => entry.originalText === entry.text)).toBe(true);
  });

  it('is idempotent when notes are requested repeatedly', async () => {
    const before = await listNoteEntries(documentId, database);
    await ensureDocumentNotes(documentId, database);
    await ensureDocumentNotes(documentId, database);
    const after = await listNoteEntries(documentId, database);
    expect(after.map((entry) => entry.id)).toEqual(before.map((entry) => entry.id));
    expect(await database.formulaEntries.where('documentId').equals(documentId).count()).toBe(
      (await listFormulaEntries(documentId, database)).length,
    );
  });

  it('edits generated notes, keeps a personal note separate, and restores the original', async () => {
    const entries = await listNoteEntries(documentId, database);
    const generated = entries.find((entry) => entry.generated && entry.originalText);
    if (!generated) throw new Error('no generated note entry');
    const original = generated.originalText;

    await updateNoteEntry(generated.id, { text: 'Student-edited explanation.' }, database);
    const edited = await database.noteEntries.get(generated.id);
    expect(edited?.text).toBe('Student-edited explanation.');
    expect(edited?.originalText).toBe(original);
    expect(edited?.generated).toBe(true);

    await restoreNoteEntry(generated.id, database);
    expect((await database.noteEntries.get(generated.id))?.text).toBe(original);

    const sections = await listNoteSections(documentId, database);
    const personal = sections.find((section) => section.kind === 'personal');
    if (!personal) throw new Error('no personal section');
    await addPersonalNote(
      documentId,
      subjectId,
      personal.id,
      'اسأل المعلم عن الانقسام الخلوي.',
      database,
    );
    const personalEntries = (await listNoteEntries(documentId, database)).filter(
      (entry) => entry.sectionId === personal.id,
    );
    expect(personalEntries).toHaveLength(1);
    expect(personalEntries[0]).toMatchObject({
      generated: false,
      kind: 'personal',
      text: 'اسأل المعلم عن الانقسام الخلوي.',
    });
  });

  it('stores comments, highlights and section bookmarks', async () => {
    const entries = await listNoteEntries(documentId, database);
    const entry = entries.find((candidate) => candidate.text.length >= 5);
    if (!entry) throw new Error('no note entry');

    await addNoteComment(documentId, entry.id, 'Check this against the lecture.', database);
    await addNoteHighlight(documentId, entry.id, 0, 4, entry.text.slice(0, 4), database);
    const comments = await listNoteComments(documentId, database);
    const highlights = await listNoteHighlights(documentId, database);
    expect(comments).toHaveLength(1);
    expect(highlights).toHaveLength(1);
    expect(highlights[0]).toMatchObject({ start: 0, end: 4 });

    const section = (await listNoteSections(documentId, database))[0];
    if (!section) throw new Error('no note section');
    expect(await toggleNoteSectionBookmark(section.id, database)).toBe(true);
    expect((await database.noteSections.get(section.id))?.bookmarked).toBe(true);
    expect(await toggleNoteSectionBookmark(section.id, database)).toBe(false);
  });

  it('saves formula explanations and student-defined symbols', async () => {
    const formulas = await listFormulaEntries(documentId, database);
    expect(formulas.length).toBeGreaterThan(0);
    const formula = formulas[0];
    if (!formula) throw new Error('no formula entry');

    await updateFormulaEntry(
      formula.id,
      {
        explanation: 'Speed equals distance divided by time.',
        variables: [
          { symbol: 'v', meaning: 'speed', unit: 'm/s', detected: true },
          { symbol: 'd', meaning: 'distance', unit: 'm', detected: false },
          { symbol: 't', meaning: 'time', unit: 's', detected: false },
        ],
      },
      database,
    );
    const saved = await database.formulaEntries.get(formula.id);
    expect(saved?.explanation).toBe('Speed equals distance divided by time.');
    expect(saved?.variables).toHaveLength(3);
    expect(saved?.variables[0]).toMatchObject({ symbol: 'v', meaning: 'speed', unit: 'm/s' });
    expect(saved?.originalFormula).toBe(formula.formula);
  });

  it('keeps Arabic generated and personal note content intact', async () => {
    const arabicSubject = await createSubject({ name: 'أحياء' }, database);
    const result = await addDocuments(
      arabicSubject.id,
      [createTextFile('الخلايا.txt', ARABIC)],
      database,
    );
    const arabicDocument = result.added[0];
    if (!arabicDocument) throw new Error('arabic fixture was not added');
    await ensureDocumentNotes(arabicDocument.id, database);

    const entries = await listNoteEntries(arabicDocument.id, database);
    expect(entries.some((entry) => entry.text.includes('الخلية'))).toBe(true);
    const sections = await listNoteSections(arabicDocument.id, database);
    const personal = sections.find((section) => section.kind === 'personal');
    if (!personal) throw new Error('no personal section');
    await addPersonalNote(
      arabicDocument.id,
      arabicSubject.id,
      personal.id,
      'ملاحظة بالعربية عن الخلية.',
      database,
    );
    const personalEntry = (await listNoteEntries(arabicDocument.id, database)).find(
      (entry) => entry.kind === 'personal',
    );
    expect(personalEntry?.text).toBe('ملاحظة بالعربية عن الخلية.');
    expect(personalEntry?.generated).toBe(false);
  });

  it('round-trips notes, comments, highlights and formulas through backup v3', async () => {
    const entries = await listNoteEntries(documentId, database);
    const entry = entries.find((candidate) => candidate.generated);
    if (!entry) throw new Error('no generated entry');
    await updateNoteEntry(entry.id, { note: 'My own commentary.' }, database);
    await addNoteComment(documentId, entry.id, 'A comment.', database);
    await addNoteHighlight(documentId, entry.id, 0, 3, entry.text.slice(0, 3), database);

    const formulas = await listFormulaEntries(documentId, database);
    const formula = formulas[0];
    if (!formula) throw new Error('no formula entry');
    await updateFormulaEntry(
      formula.id,
      {
        explanation: 'Student explanation.',
        variables: [{ symbol: 'v', meaning: 'speed', unit: 'm/s', detected: true }],
      },
      database,
    );

    const backup = await createBackup(database);
    expect(backup.manifest.formatVersion).toBe(7);
    expect(backup.manifest.counts.notes).toBe(10);
    expect(backup.manifest.counts.formulas).toBe(formulas.length);

    const parsed = await readBackupArchive(backup.blob);
    expect(parsed.noteSections).toHaveLength(10);
    expect(parsed.noteEntries.length).toBeGreaterThan(0);
    expect(parsed.noteComments).toHaveLength(1);
    expect(parsed.noteHighlights).toHaveLength(1);
    expect(parsed.formulas).toHaveLength(formulas.length);

    const restored = createTestDatabase();
    try {
      await restoreBackup(parsed, 'replace', restored);
      const restoredEntry = await restored.noteEntries.get(entry.id);
      expect(restoredEntry?.note).toBe('My own commentary.');
      expect(await restored.noteComments.count()).toBe(1);
      expect(await restored.noteHighlights.count()).toBe(1);
      expect((await restored.formulaEntries.get(formula.id))?.explanation).toBe(
        'Student explanation.',
      );
    } finally {
      await restored.delete();
    }
  });

  it('cascades note data when a document or subject is deleted', async () => {
    const entries = await listNoteEntries(documentId, database);
    const entry = entries[0];
    if (!entry) throw new Error('no note entry');
    await addNoteComment(documentId, entry.id, 'Temporary.', database);

    await deleteDocument(documentId, database);
    expect(await database.noteSections.count()).toBe(0);
    expect(await database.noteEntries.count()).toBe(0);
    expect(await database.noteComments.count()).toBe(0);
    expect(await database.noteHighlights.count()).toBe(0);
    expect(await database.formulaEntries.count()).toBe(0);

    const second = await addDocuments(
      subjectId,
      [createTextFile('again.txt', CONTENT)],
      database,
    );
    const secondDocument = second.added[0];
    if (!secondDocument) throw new Error('second fixture was not added');
    await ensureDocumentNotes(secondDocument.id, database);
    await deleteSubject(subjectId, database);
    expect(await database.noteSections.count()).toBe(0);
    expect(await database.noteEntries.count()).toBe(0);
    expect(await database.formulaEntries.count()).toBe(0);
    expect(await getDatabase().documents.count()).toBe(0);
  });
});
