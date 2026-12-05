import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '@/services/backup/export-backup';
import { readBackupArchive, restoreBackup } from '@/services/backup/import-backup';
import { addDocuments, deleteDocument } from '@/services/storage/documents';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import {
  approveQuestion,
  ensureDocumentQuestions,
  listQuestionReports,
  listQuestions,
  regenerateQuestion,
  reportQuestionAmbiguity,
  updateQuestion,
} from '@/services/storage/questions';
import { createSubject, deleteSubject } from '@/services/storage/subjects';
import { activateTestDatabase, createTestDatabase, disposeTestDatabase } from './database';
import { createTextFile } from './fixtures';

const CONTENT = `Cell Biology
============

Photosynthesis is the process by which plants convert light into chemical energy.
Osmosis is the movement of water across a selectively permeable membrane.
Mitochondria are the organelles that produce energy for the cell.
Nucleus is the control center of the cell.

1. Prepare a slide.
2. Add a cover slip.
3. Observe the cells.
`;

describe('question bank persistence and review workflow', () => {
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
    const now = Date.now();
    await database.formulaEntries.put({
      id: 'formula-speed',
      documentId,
      subjectId,
      formula: 'v = d / t',
      originalFormula: 'v = d / t',
      variables: [
        { symbol: 'v', meaning: 'speed', unit: 'm/s', detected: true },
        { symbol: 'd', meaning: 'distance', unit: 'm', detected: true },
        { symbol: 't', meaning: 'time', unit: 's', detected: true },
      ],
      explanation: '',
      page: 1,
      generated: true,
      createdAt: now,
      updatedAt: now,
    });
    await ensureDocumentQuestions(documentId, database);
  });

  afterEach(async () => {
    await disposeTestDatabase(database);
  });

  it('generates a traceable bank, including a supported numerical exercise', async () => {
    const questions = await listQuestions(documentId, database);
    expect(questions.length).toBeGreaterThan(0);
    expect(questions.some((question) => question.type === 'numerical')).toBe(true);
    for (const question of questions) {
      expect(question.source.documentId).toBe(documentId);
      expect(question.source.subjectId).toBe(subjectId);
      expect(question.source.passage.length).toBeGreaterThan(0);
      expect(question.rule.length).toBeGreaterThan(0);
      expect(question.answerReference.length).toBeGreaterThan(0);
      expect(question.validation.status).not.toBe('invalid');
    }
    const before = questions.map((question) => question.id).sort();
    await ensureDocumentQuestions(documentId, database);
    const after = (await listQuestions(documentId, database)).map((question) => question.id).sort();
    expect(after).toEqual(before);
  });

  it('approves, edits with re-review, regenerates and reports ambiguity', async () => {
    const question = (await listQuestions(documentId, database))[0];
    if (!question) throw new Error('no generated question');

    const approved = await approveQuestion(question.id, database);
    expect(approved?.status).toBe('approved');
    expect(approved?.approvedAt).toBeTypeOf('number');

    const edited = await updateQuestion(question.id, { prompt: `${question.prompt} (edited)` }, database);
    expect(edited?.status).toBe('needs-review');
    expect(edited?.approvedAt).toBeUndefined();
    expect(edited?.prompt).toContain('(edited)');
    expect(edited?.answerReference.length).toBeGreaterThan(0);
    expect(edited?.fingerprint.length).toBeGreaterThan(0);

    const regenerated = await regenerateQuestion(question.id, database);
    expect(regenerated?.status).toBe('needs-review');
    expect(regenerated?.template).not.toBe(question.template);

    await reportQuestionAmbiguity(question.id, 'Two options could be read as correct.', database);
    const retired = await database.questions.get(question.id);
    expect(retired?.status).toBe('needs-review');
    expect(retired?.reportedAmbiguous).toBe(true);
    expect(retired?.validation.issues.map((issue) => issue.code)).toContain('reported-ambiguous');
    expect(await listQuestionReports(documentId, database)).toHaveLength(1);
  });

  it('does not approve an invalid numerical question', async () => {
    const numerical = (await listQuestions(documentId, database)).find(
      (question) => question.type === 'numerical',
    );
    if (!numerical?.numerical) throw new Error('no numerical question');
    const invalid = await updateQuestion(
      numerical.id,
      { numerical: { ...numerical.numerical, answer: { ...numerical.numerical.answer, unit: '' } } },
      database,
    );
    expect(invalid?.validation.status).toBe('invalid');
    expect(await approveQuestion(numerical.id, database)).toBeNull();
  });

  it('round-trips questions and reports through backup v7', async () => {
    const question = (await listQuestions(documentId, database))[0];
    if (!question) throw new Error('no generated question');
    await approveQuestion(question.id, database);
    await reportQuestionAmbiguity(question.id, 'Please check the wording.', database);

    const backup = await createBackup(database);
    expect(backup.manifest.formatVersion).toBe(7);
    expect(backup.manifest.counts.questions).toBeGreaterThan(0);
    expect(backup.manifest.counts.questionReports).toBe(1);

    const parsed = await readBackupArchive(backup.blob);
    expect(parsed.questions.length).toBeGreaterThan(0);
    expect(parsed.questionReports).toHaveLength(1);

    const restored = createTestDatabase();
    try {
      await restoreBackup(parsed, 'replace', restored);
      const restoredQuestion = await restored.questions.get(question.id);
      expect(restoredQuestion?.reportedAmbiguous).toBe(true);
      expect(restoredQuestion?.source.documentId).toBe(documentId);
      expect(await restored.questionReports.count()).toBe(1);
    } finally {
      await restored.delete();
    }
  });

  it('cascades questions and reports with documents and subjects', async () => {
    const question = (await listQuestions(documentId, database))[0];
    if (!question) throw new Error('no generated question');
    await reportQuestionAmbiguity(question.id, 'Temporary report.', database);

    await deleteDocument(documentId, database);
    expect(await database.questions.count()).toBe(0);
    expect(await database.questionReports.count()).toBe(0);

    const second = await addDocuments(
      subjectId,
      [createTextFile('again.txt', CONTENT)],
      database,
    );
    const secondDocument = second.added[0];
    if (!secondDocument) throw new Error('second fixture was not added');
    await ensureDocumentQuestions(secondDocument.id, database);
    await deleteSubject(subjectId, database);
    expect(await database.questions.count()).toBe(0);
    expect(await database.questionReports.count()).toBe(0);
    expect(await getDatabase().documents.count()).toBe(0);
  });
});
