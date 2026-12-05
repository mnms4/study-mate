import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '@/services/backup/export-backup';
import { readBackupArchive, restoreBackup } from '@/services/backup/import-backup';
import {
  createQuestionBankFile,
  importQuestionBank,
  parseQuestionBankJson,
  QuestionExchangeError,
} from '@/services/questions/exchange';
import {
  createExam,
  deleteExam,
  deleteExamTemplate,
  listExams,
  listExamTemplates,
  markExamCompleted,
  saveExamTemplate,
} from '@/services/storage/exams';
import { addDocuments, deleteDocument } from '@/services/storage/documents';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import {
  approveQuestion,
  createManualQuestion,
  deleteQuestion,
  listAllQuestions,
  reportQuestionAmbiguity,
  updateQuestion,
} from '@/services/storage/questions';
import { createSubject } from '@/services/storage/subjects';
import type { ExamConfig, ManualQuestionInput, Question, QuestionDifficulty } from '@/types';
import { newId } from '@/utils/id';
import { activateTestDatabase, createTestDatabase, disposeTestDatabase } from './database';
import { createTextFile } from './fixtures';

const CONTENT = `Cell Biology
============

Photosynthesis is the process by which plants convert light into chemical energy.
Osmosis is the movement of water across a selectively permeable membrane.
`;

function baseConfig(overrides: Partial<ExamConfig> = {}): ExamConfig {
  return {
    subjectIds: [],
    documentIds: [],
    topics: [],
    types: [],
    difficultyCounts: { easy: 2, medium: 2, hard: 2 },
    durationMinutes: 45,
    marksPerQuestion: 2,
    randomizeQuestions: true,
    randomizeOptions: true,
    ...overrides,
  };
}

describe('phase 5 question bank and exams', () => {
  let database: StudyMateDatabase;
  let subjectId: string;
  let documentId: string;
  let secondDocumentId: string;

  beforeEach(async () => {
    database = activateTestDatabase(createTestDatabase());
    const subject = await createSubject({ name: 'Biology' }, database);
    subjectId = subject.id;
    const result = await addDocuments(
      subject.id,
      [createTextFile('cells.txt', CONTENT), createTextFile('again.txt', CONTENT)],
      database,
    );
    const first = result.added[0];
    const second = result.added[1];
    if (!first || !second) throw new Error('fixtures were not added');
    documentId = first.id;
    secondDocumentId = second.id;
  });

  afterEach(async () => {
    await disposeTestDatabase(database);
  });

  async function makeQuestion(
    overrides: Partial<ManualQuestionInput> & Pick<ManualQuestionInput, 'prompt' | 'type'>,
  ): Promise<Question> {
    return createManualQuestion(
      {
        documentId,
        difficulty: 'easy',
        sourcePassage: 'Photosynthesis converts light into chemical energy.',
        topics: ['photosynthesis'],
        marks: 2,
        ...overrides,
      },
      database,
    );
  }

  async function makeApprovedMcq(prompt: string, difficulty: QuestionDifficulty): Promise<Question> {
    const options = [
      { id: newId(), text: `${prompt} answer` },
      { id: newId(), text: `${prompt} distractor one` },
      { id: newId(), text: `${prompt} distractor two` },
    ];
    const question = await makeQuestion({
      type: 'mcq',
      prompt,
      difficulty,
      options,
      correctOptionId: options[0]?.id,
      topics: ['photosynthesis', `topic-${difficulty}`],
    });
    const approved = await approveQuestion(question.id, database);
    if (!approved) throw new Error(`could not approve ${prompt}`);
    return approved;
  }

  it('creates, edits and deletes manual questions with review and report cleanup', async () => {
    const options = [
      { id: newId(), text: 'Glucose' },
      { id: newId(), text: 'Oxygen' },
      { id: newId(), text: 'Protein' },
    ];
    const question = await makeQuestion({
      type: 'mcq',
      prompt: 'What do plants produce during photosynthesis?',
      difficulty: 'medium',
      marks: 3,
      topics: ['photosynthesis', 'plants', 'photosynthesis'],
      options,
      correctOptionId: options[0]?.id,
      explanation: 'Light energy is stored as chemical energy.',
      sourceReference: 'Lecture 2, slide 4',
    });
    expect(question.origin).toBe('manual');
    expect(question.status).toBe('draft');
    expect(question.topics).toEqual(['photosynthesis', 'plants']);
    expect(question.marks).toBe(3);
    expect(question.source.reference).toBe('Lecture 2, slide 4');

    const edited = await updateQuestion(
      question.id,
      {
        prompt: 'Which sugar is produced during photosynthesis?',
        topics: ['photosynthesis', 'sugars'],
        marks: 4,
        sourceReference: 'Lecture 2, slide 5',
      },
      database,
    );
    expect(edited?.status).toBe('draft');
    expect(edited?.topics).toEqual(['photosynthesis', 'sugars']);
    expect(edited?.marks).toBe(4);
    expect(edited?.source.reference).toBe('Lecture 2, slide 5');

    await reportQuestionAmbiguity(question.id, 'Check the term used in the lecture.', database);
    expect(await database.questionReports.count()).toBe(1);
    await deleteQuestion(question.id, database);
    expect(await database.questions.get(question.id)).toBeUndefined();
    expect(await database.questionReports.count()).toBe(0);
  });

  it('supports multiple-answer and essay questions through approval', async () => {
    const options = [
      { id: newId(), text: 'Light' },
      { id: newId(), text: 'Water' },
      { id: newId(), text: 'Sound' },
      { id: newId(), text: 'Carbon dioxide' },
    ];
    const multiple = await makeQuestion({
      type: 'multiple-answer',
      prompt: 'Which inputs does photosynthesis require?',
      options,
      correctOptionIds: [options[0]!.id, options[1]!.id, options[3]!.id],
    });
    expect(multiple.status).toBe('draft');
    expect(multiple.answerReference).toContain('Light');
    expect((await approveQuestion(multiple.id, database))?.status).toBe('approved');

    const essay = await makeQuestion({
      type: 'essay',
      prompt: 'Explain how light energy becomes chemical energy.',
      referenceAnswer: 'Light excites electrons, producing ATP and NADPH.',
      gradingRules: '3 points: light absorption, electron transport, ATP/NADPH production.',
      marks: 10,
    });
    expect(essay.gradingRules).toContain('3 points');
    expect((await approveQuestion(essay.id, database))?.status).toBe('approved');
  });

  it('builds a frozen exam with ordered marks and reproducible randomization', async () => {
    await makeApprovedMcq('Question A', 'easy');
    await makeApprovedMcq('Question B', 'easy');
    await makeApprovedMcq('Question C', 'medium');
    await makeApprovedMcq('Question D', 'medium');
    await makeApprovedMcq('Question E', 'hard');
    await makeApprovedMcq('Question F', 'hard');
    const approved = (await listAllQuestions(database)).filter(
      (question) => question.status === 'approved',
    );
    const config = baseConfig({
      subjectIds: [subjectId],
      types: ['mcq'],
      difficultyCounts: { easy: 2, medium: 2, hard: 2 },
      durationMinutes: 30,
      marksPerQuestion: 2.5,
    });

    const exam = await createExam(
      {
        title: 'Midterm practice',
        config,
        selectedQuestionIds: approved.map((question) => question.id),
        seed: 777,
      },
      database,
    );
    expect(exam.status).toBe('ready');
    expect(exam.questions).toHaveLength(6);
    expect(exam.totalMarks).toBe(15);
    expect(exam.durationMinutes).toBe(30);
    expect(new Set(exam.questions.map((question) => question.questionId)).size).toBe(6);
    for (const snapshot of exam.questions) {
      expect(snapshot.marks).toBe(2.5);
      expect(snapshot.answerReference).toContain('answer');
      expect(snapshot.subjectName).toBe('Biology');
      expect(snapshot.documentName).toBe('cells');
      expect(snapshot.options).toHaveLength(3);
    }

    const sameSeed = await createExam(
      {
        title: 'Midterm practice copy',
        config,
        selectedQuestionIds: approved.map((question) => question.id),
        seed: 777,
      },
      database,
    );
    expect(sameSeed.questions.map((question) => question.prompt)).toEqual(
      exam.questions.map((question) => question.prompt),
    );
    expect(sameSeed.questions.map((question) => question.options.map((option) => option.id))).toEqual(
      exam.questions.map((question) => question.options.map((option) => option.id)),
    );

    const differentSeed = await createExam(
      {
        title: 'Midterm practice shuffled',
        config,
        selectedQuestionIds: approved.map((question) => question.id),
        seed: 778,
      },
      database,
    );
    expect(differentSeed.randomSeed).toBe(778);
    expect(await listExams(database)).toHaveLength(3);

    expect(await deleteExam(exam.id, database)).toBeUndefined();
    expect(await database.exams.get(exam.id)).toBeUndefined();
  });

  it('excludes unapproved selections and locks completed exams from deletion', async () => {
    const approved = await makeApprovedMcq('Approved exam question', 'easy');
    const draft = await makeQuestion({
      type: 'true-false',
      prompt: 'Draft exam question',
      answerBoolean: true,
    });
    const exam = await createExam(
      {
        title: 'Locked exam',
        config: baseConfig(),
        selectedQuestionIds: [approved.id, draft.id],
        seed: 10,
      },
      database,
    );
    expect(exam.questions.map((question) => question.questionId)).toEqual([approved.id]);

    await markExamCompleted(exam.id, database);
    const completed = await database.exams.get(exam.id);
    expect(completed?.status).toBe('completed');
    await expect(deleteExam(exam.id, database)).rejects.toMatchObject({
      code: 'completed-locked',
    });
    expect(await database.exams.get(exam.id)).toBeDefined();
  });

  it('exchanges a validated JSON bank into a chosen lecture with new IDs', async () => {
    const original = await makeQuestion({
      type: 'multiple-answer',
      prompt: 'Which organelles are involved in energy conversion?',
      options: [
        { id: 'import-a', text: 'Mitochondria' },
        { id: 'import-b', text: 'Chloroplast' },
        { id: 'import-c', text: 'Ribosome' },
      ],
      correctOptionIds: ['import-a', 'import-b'],
      sourceReference: 'Lecture 3',
    });
    const file = createQuestionBankFile(
      [original],
      await database.subjects.toArray(),
      await database.documents.toArray(),
    );
    const parsed = parseQuestionBankJson(JSON.stringify(file));
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.questions).toHaveLength(1);

    const first = await importQuestionBank(parsed, secondDocumentId, database);
    expect(first.imported).toBe(1);
    const imported = (await database.questions.where('documentId').equals(secondDocumentId).toArray())[0];
    expect(imported?.id).not.toBe(original.id);
    expect(imported?.status).toBe('needs-review');
    expect(imported?.origin).toBe('imported');
    expect(imported?.source.documentId).toBe(secondDocumentId);
    expect(imported?.correctOptionIds).toHaveLength(2);
    expect(imported?.correctOptionIds).not.toContain('import-a');
    expect(imported?.options?.map((option) => option.text)).toEqual([
      'Mitochondria',
      'Chloroplast',
      'Ribosome',
    ]);

    const duplicate = await importQuestionBank(parsed, secondDocumentId, database);
    expect(duplicate.imported).toBe(0);
    expect(duplicate.duplicates).toBe(1);
    expect(() => parseQuestionBankJson(JSON.stringify({ ...file, schemaVersion: 99 }))).toThrowError(
      QuestionExchangeError,
    );
    expect(() =>
      parseQuestionBankJson(
        JSON.stringify({ ...file, questions: [{ ...file.questions[0], type: 'unknown' }] }),
      ),
    ).toThrowError(QuestionExchangeError);
  });

  it('round-trips exams and templates through backup v7 and survives source deletion', async () => {
    const question = await makeApprovedMcq('Frozen question', 'hard');
    const config = baseConfig({ subjectIds: [subjectId], types: ['mcq'] });
    const exam = await createExam(
      {
        title: 'Final rehearsal',
        config,
        selectedQuestionIds: [question.id],
        seed: 42,
      },
      database,
    );
    await markExamCompleted(exam.id, database);
    const template = await saveExamTemplate('Quick 10', baseConfig(), database);
    expect((await listExamTemplates(database))[0]?.name).toBe('Quick 10');

    const backup = await createBackup(database);
    expect(backup.manifest.formatVersion).toBe(7);
    expect(backup.manifest.counts.exams).toBe(1);
    expect(backup.manifest.counts.examTemplates).toBe(1);
    const parsed = await readBackupArchive(backup.blob);
    expect(parsed.exams).toHaveLength(1);
    expect(parsed.examTemplates).toHaveLength(1);

    const restored = createTestDatabase();
    try {
      await restoreBackup(parsed, 'replace', restored);
      const restoredExam = await restored.exams.get(exam.id);
      expect(restoredExam?.status).toBe('completed');
      expect(restoredExam?.questions[0]?.prompt).toBe('Frozen question');
      expect(restoredExam?.questions[0]?.answerReference).toContain('answer');
      expect(await restored.examTemplates.count()).toBe(1);
    } finally {
      await restored.delete();
    }

    await deleteDocument(documentId, database);
    expect(await database.questions.get(question.id)).toBeUndefined();
    expect(await database.exams.get(exam.id)).toBeDefined();
    expect((await getDatabase().exams.get(exam.id))?.questions[0]?.prompt).toBe('Frozen question');

    await deleteExamTemplate(template.id, database);
    expect(await database.examTemplates.count()).toBe(0);
  });
});
