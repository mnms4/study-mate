import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '@/services/backup/export-backup';
import { readBackupArchive, restoreBackup } from '@/services/backup/import-backup';
import { startAttempt, submitAttempt } from '@/services/exams/attempts';
import {
  EXAM_GENERATABLE_TYPES,
  generateExam,
} from '@/services/exams/generate';
import { addDocuments } from '@/services/storage/documents';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { createSubject } from '@/services/storage/subjects';
import type { QuestionType } from '@/types';
import { activateTestDatabase, createTestDatabase, disposeTestDatabase } from './database';
import { createTextFile } from './fixtures';

const CELLS = `Cell Biology
============

Photosynthesis is the process by which plants convert light energy into chemical energy.
Osmosis is the movement of water across a selectively permeable membrane.
Mitochondria are the organelles that produce energy for the cell.
Nucleus is the control center of the cell.
Chloroplast is the organelle where photosynthesis takes place.
Ribosome is the structure that builds proteins in the cell.
v = d / t

1. Prepare a microscope slide.
2. Add a coverslip.
3. Observe the cells under the microscope.
`;

const GENETICS = `Genetics
========

Mitosis is the process of cell division that produces two identical cells.
Meiosis is the cell division that produces gametes with half the chromosomes.
Chromosome is the structure that carries genetic information.
Allele is a variant form of a gene.
Genotype is the genetic makeup of an organism.
Phenotype is the observable characteristic of an organism.

1. Extract DNA from the sample.
2. Amplify the target sequence.
3. Separate the fragments by electrophoresis.
`;

const THERMODYNAMICS = `Thermodynamics
==============

Entropy is a measure of disorder in a system.
Enthalpy is the total heat content of a system.
`;

const ARABIC = `الأحياء
=======

الخلية هي الوحدة الأساسية للحياة.
البناء الضوئي هو العملية التي تحول فيها النباتات ضوء الشمس إلى طاقة كيميائية.
الميتوكندريا هي عضية تنتج الطاقة في الخلية.
النواة هي مركز التحكم في الخلية.
الريبوسوم هو التركيب الذي يبني البروتينات في الخلية.

1. جهّز شريحة مجهرية.
2. أضف غطاء الشريحة.
3. راقب الخلايا تحت المجهر.
`;

const TYPES: QuestionType[] = [...EXAM_GENERATABLE_TYPES];

describe('automatic exam generation', () => {
  let database: StudyMateDatabase;
  let subjectId: string;
  let cellsId: string;
  let geneticsId: string;
  let thermodynamicsId: string;

  beforeEach(async () => {
    database = activateTestDatabase(createTestDatabase());
    const subject = await createSubject({ name: 'Biology' }, database);
    subjectId = subject.id;
    const result = await addDocuments(
      subject.id,
      [
        createTextFile('cells.txt', CELLS),
        createTextFile('genetics.txt', GENETICS),
        createTextFile('thermodynamics.txt', THERMODYNAMICS),
      ],
      database,
    );
    const cells = result.added[0];
    const genetics = result.added[1];
    const thermodynamics = result.added[2];
    if (!cells || !genetics || !thermodynamics) throw new Error('fixtures were not added');
    cellsId = cells.id;
    geneticsId = genetics.id;
    thermodynamicsId = thermodynamics.id;
    const now = Date.now();
    await database.formulaEntries.put({
      id: 'formula-speed',
      documentId: cellsId,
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
  });

  afterEach(async () => {
    await disposeTestDatabase(database);
  });

  async function generate(overrides: {
    questionCount?: number;
    difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
    types?: QuestionType[];
    documentIds?: string[];
    durationMinutes?: number;
  } = {}) {
    return generateExam(
      {
        subjectId,
        documentIds: overrides.documentIds,
        questionCount: overrides.questionCount ?? 8,
        difficulty: overrides.difficulty ?? 'mixed',
        types: overrides.types ?? TYPES,
        durationMinutes: overrides.durationMinutes ?? 30,
      },
      database,
    );
  }

  it('prepares a complete exam from the subject without any approval step', async () => {
    const result = await generate();

    expect(result.exam.status).toBe('ready');
    expect(result.actualCount).toBe(8);
    expect(result.exam.questions).toHaveLength(8);
    expect(result.exam.durationMinutes).toBe(30);
    expect(result.exam.generation?.requestedCount).toBe(8);
    expect(result.exam.generation?.actualCount).toBe(8);
    expect(result.exam.generation?.documentNames).toHaveLength(3);
    expect(await database.questions.where('status').equals('approved').count()).toBe(0);
    expect(await database.questions.count()).toBeGreaterThanOrEqual(8);

    const allowed = new Set([cellsId, geneticsId, thermodynamicsId]);
    for (const snapshot of result.exam.questions) {
      expect(snapshot.source?.passage.length).toBeGreaterThan(0);
      expect(snapshot.subjectName).toBe('Biology');
      expect(snapshot.documentId && allowed.has(snapshot.documentId)).toBe(true);
      expect(snapshot.answerReference.length).toBeGreaterThan(0);
    }
  });

  it('uses only the selected lectures and never reads unselected ones', async () => {
    const result = await generate({ documentIds: [cellsId], questionCount: 6 });

    expect(result.actualCount).toBe(6);
    expect(result.exam.config.documentIds).toEqual([cellsId]);
    expect(result.sources.map((source) => source.documentId)).toEqual([cellsId]);
    expect(result.exam.questions.every((question) => question.documentId === cellsId)).toBe(true);
    expect(JSON.stringify(result.exam.questions)).not.toMatch(/Mitosis|Meiosis|Chromosome|Entropy/);
  });

  it('reuses validated questions and never inserts duplicates on regeneration', async () => {
    const first = await generate({ questionCount: 6 });
    expect(first.reusedCount).toBe(0);
    const storedAfterFirst = await database.questions.count();

    const second = await generate({ questionCount: 6 });
    expect(second.reusedCount).toBeGreaterThan(0);
    expect(await database.questions.count()).toBe(storedAfterFirst);

    const ids = second.exam.questions.map((question) => question.questionId);
    const rows = await database.questions.bulkGet(ids);
    const fingerprints = rows.map((row) => row?.fingerprint);
    expect(new Set(fingerprints).size).toBe(ids.length);
    expect(fingerprints.every((value) => Boolean(value))).toBe(true);
  });

  it('keeps the actual count and explains a shortfall instead of fabricating', async () => {
    const result = await generate({ questionCount: 100 });

    expect(result.shortfallReason).toBe('insufficient-content');
    expect(result.actualCount).toBeLessThan(100);
    expect(result.shortfall).toBe(100 - result.actualCount);
    expect(result.exam.questions).toHaveLength(result.actualCount);
    expect(result.exam.generation?.actualCount).toBe(result.actualCount);
    expect(result.sources.every((source) => source.status === 'ready')).toBe(true);
  });

  it('fails clearly when the selected lectures have no usable content', async () => {
    const thin = await createSubject({ name: 'Thin' }, database);
    await addDocuments(thin.id, [createTextFile('thin.txt', 'The sky is blue.')], database);

    await expect(
      generateExam(
        {
          subjectId: thin.id,
          questionCount: 5,
          difficulty: 'mixed',
          types: TYPES,
          durationMinutes: 10,
        },
        database,
      ),
    ).rejects.toMatchObject({ code: 'no-content' });
  });

  it('honours requested question formats and prefers the requested difficulty', async () => {
    const mcq = await generate({ types: ['mcq'], questionCount: 4 });
    expect(mcq.exam.questions).toHaveLength(4);
    expect(mcq.exam.questions.every((question) => question.type === 'mcq')).toBe(true);
    expect(mcq.typeCounts.mcq).toBe(4);

    const hard = await generate({ difficulty: 'hard', questionCount: 3 });
    expect(hard.actualCount).toBe(3);
    expect(hard.difficultyCounts.hard).toBeGreaterThan(0);
  });

  it('generates Arabic questions from Arabic lecture content', async () => {
    const arabicSubject = await createSubject({ name: 'الأحياء' }, database);
    await addDocuments(
      arabicSubject.id,
      [createTextFile('arabic.txt', ARABIC)],
      database,
    );
    const result = await generateExam(
      {
        subjectId: arabicSubject.id,
        questionCount: 4,
        difficulty: 'mixed',
        types: TYPES,
        durationMinutes: 20,
      },
      database,
    );
    expect(result.actualCount).toBe(4);
    expect(
      result.exam.questions.some((question) => /[\u0600-\u06FF]/.test(question.prompt)),
    ).toBe(true);
  });

  it('starts, resumes and grades the generated exam with the existing engine', async () => {
    const result = await generate({ questionCount: 5 });
    const attempt = await startAttempt(result.exam.id, database);
    expect(attempt.status).toBe('in-progress');
    expect(attempt.deadlineAt - attempt.startedAt).toBe(30 * 60 * 1000);

    const resumed = await startAttempt(result.exam.id, database);
    expect(resumed.id).toBe(attempt.id);

    const submitted = await submitAttempt(attempt.id, database);
    expect(submitted.status).toBe('submitted');
    expect(submitted.result).toBeDefined();
    expect((await database.exams.get(result.exam.id))?.status).toBe('completed');
  });

  it('preserves the generation summary through backup and restore', async () => {
    const result = await generate({ questionCount: 5 });
    const backup = await createBackup(database);
    const parsed = await readBackupArchive(backup.blob);
    const restored = createTestDatabase();
    try {
      await restoreBackup(parsed, 'replace', restored);
      const exam = await restored.exams.get(result.exam.id);
      expect(exam?.questions).toHaveLength(result.actualCount);
      expect(exam?.generation?.subjectName).toBe('Biology');
      expect(exam?.generation?.documentNames).toHaveLength(3);
      expect(exam?.generation?.requestedCount).toBe(5);
    } finally {
      await restored.delete();
    }
    expect((await getDatabase().exams.count())).toBe(1);
  });
});
