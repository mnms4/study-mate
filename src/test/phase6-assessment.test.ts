import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '@/services/backup/export-backup';
import { readBackupArchive, restoreBackup } from '@/services/backup/import-backup';
import {
  getActiveAttempt,
  getAttempt,
  remainingSeconds,
  reviewAttemptQuestion,
  saveAttemptAnswers,
  startAttempt,
  submitAttempt,
} from '@/services/exams/attempts';
import { gradeAttempt } from '@/services/exams/grade';
import {
  createDeck,
  createFlashcard,
  deleteDeck,
  generateFlashcards,
  listCards,
  listDueCards,
  listReviews,
  rateFlashcard,
  updateFlashcard,
} from '@/services/flashcards/flashcards';
import { applySm2, DAY_MS, initialSchedule } from '@/services/flashcards/sm2';
import { addDocuments } from '@/services/storage/documents';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import {
  approveQuestion,
  createManualQuestion,
} from '@/services/storage/questions';
import { createSubject } from '@/services/storage/subjects';
import type {
  ExamAnswer,
  ExamAttempt,
  ExamConfig,
  ExamQuestionSnapshot,
  ExamRecord,
  QuestionRubric,
} from '@/types';
import { newId } from '@/utils/id';
import { activateTestDatabase, createTestDatabase, disposeTestDatabase } from './database';
import { createTextFile } from './fixtures';

function makeConfig(overrides: Partial<ExamConfig> = {}): ExamConfig {
  return {
    subjectIds: [],
    documentIds: [],
    topics: [],
    types: [],
    difficultyCounts: { easy: 1, medium: 0, hard: 0 },
    durationMinutes: 2,
    marksPerQuestion: 1,
    randomizeQuestions: false,
    randomizeOptions: false,
    ...overrides,
  };
}

function snapshot(
  overrides: Partial<ExamQuestionSnapshot> & Pick<ExamQuestionSnapshot, 'questionId' | 'type'>,
): ExamQuestionSnapshot {
  return {
    prompt: 'Question prompt',
    difficulty: 'easy',
    marks: 1,
    answerReference: 'Answer',
    topics: ['Topic A'],
    subjectName: 'Biology',
    documentName: 'Lecture 1',
    options: [],
    ...overrides,
  };
}

function makeExam(questions: ExamQuestionSnapshot[], durationMinutes = 2): ExamRecord {
  return {
    id: newId(),
    title: 'Test exam',
    status: 'ready',
    config: makeConfig({ durationMinutes }),
    questions,
    totalMarks: questions.reduce((sum, question) => sum + question.marks, 0),
    durationMinutes,
    randomSeed: 1,
    createdAt: 1,
    updatedAt: 1,
  };
}

function attemptFor(
  answers: Record<string, ExamAnswer>,
  reviews: ExamAttempt['reviews'] = {},
  startedAt = 1_000,
  deadlineAt = 121_000,
  submittedAt?: number,
): ExamAttempt {
  return {
    id: newId(),
    examId: 'exam-id',
    status: submittedAt ? 'submitted' : 'in-progress',
    startedAt,
    deadlineAt,
    ...(submittedAt ? { submittedAt } : {}),
    updatedAt: startedAt,
    answers,
    reviews,
  };
}

describe('phase 6 assessment, flashcards and scheduling', () => {
  let database: StudyMateDatabase;
  let subjectId: string;
  let documentId: string;

  beforeEach(async () => {
    database = activateTestDatabase(createTestDatabase());
    const subject = await createSubject({ name: 'Biology' }, database);
    subjectId = subject.id;
    const result = await addDocuments(
      subjectId,
      [createTextFile('cells.txt', 'Cell Biology\n\nPhotosynthesis converts light into chemical energy.')],
      database,
    );
    const added = result.added[0];
    if (!added) throw new Error('fixture document was not added');
    documentId = added.id;
  });

  afterEach(async () => {
    await disposeTestDatabase(database);
  });

  it('grades objective types, alternatives, tolerances and units deterministically', () => {
    const options = [
      { id: 'o1', text: 'Light' },
      { id: 'o2', text: 'Sound' },
      { id: 'o3', text: 'Water' },
    ];
    const essayRubric: QuestionRubric = {
      criteria: [
        { id: 'c1', label: 'Light absorption', keywords: ['light'], required: true, points: 2 },
        { id: 'c2', label: 'Water', keywords: ['water', 'H2O'], required: false, points: 1 },
      ],
    };
    const questions: ExamQuestionSnapshot[] = [
      snapshot({
        questionId: 'mcq',
        type: 'mcq',
        options,
        correctOptionId: 'o1',
        topics: ['Photosynthesis'],
      }),
      snapshot({
        questionId: 'tf',
        type: 'true-false',
        answerBoolean: true,
        options: [],
        topics: ['Photosynthesis'],
      }),
      snapshot({
        questionId: 'multi',
        type: 'multiple-answer',
        marks: 2,
        options,
        correctOptionIds: ['o1', 'o3'],
        topics: ['Inputs'],
      }),
      snapshot({
        questionId: 'matching',
        type: 'matching',
        marks: 2,
        pairs: [
          { id: 'p1', left: 'Light', right: 'Energy' },
          { id: 'p2', left: 'Water', right: 'Electrons' },
          { id: 'p3', left: 'CO2', right: 'Carbon' },
        ],
        topics: ['Process'],
      }),
      snapshot({
        questionId: 'fill',
        type: 'fill-blank',
        marks: 2,
        blanks: [
          { id: 'b1', answer: 'ATP', alternatives: ['adenosine triphosphate'] },
          { id: 'b2', answer: 'NADPH', alternatives: ['reduced NADP'] },
        ],
        topics: ['Products'],
      }),
      snapshot({
        questionId: 'numerical',
        type: 'numerical',
        marks: 2,
        numerical: {
          formula: 'v = d/t',
          targetSymbol: 'v',
          targetMeaning: 'speed',
          given: [{ symbol: 'd', meaning: 'distance', value: 10, unit: 'm' }],
          answer: { value: 10, unit: 'm/s', tolerance: 0.5 },
          solutionSteps: ['Divide distance by time.'],
          ranges: [],
        },
        topics: ['Numerical'],
      }),
      snapshot({
        questionId: 'essay',
        type: 'essay',
        marks: 3,
        referenceAnswer: 'Light energy and water are used.',
        rubric: essayRubric,
        topics: ['Explanation'],
      }),
      snapshot({
        questionId: 'short',
        type: 'short-answer',
        marks: 1,
        referenceAnswer: 'Chloroplasts',
        topics: ['Explanation'],
      }),
    ];
    const exam = makeExam(questions);
    const attempt = attemptFor(
      {
        mcq: { selectedOptionId: 'o1' },
        tf: { answerBoolean: false },
        multi: { selectedOptionIds: ['o3', 'o1'] },
        matching: { pairs: { p1: 'p1', p2: 'p2', p3: 'p3' } },
        fill: { blanks: ['ATP', 'reduced NADP'] },
        numerical: { numericValue: 10.4, unit: 'm/s' },
        essay: { text: 'Light absorption and water are important.' },
      },
      {},
      1_000,
      121_000,
      5_000,
    );
    const result = gradeAttempt(exam, attempt, 5_000);
    expect(result.correct).toBe(5);
    expect(result.incorrect).toBe(1);
    expect(result.unanswered).toBe(1);
    expect(result.needsReview).toBe(1);
    expect(result.totalScore).toBe(12);
    expect(result.maxScore).toBe(14);
    expect(result.percentage).toBe(85.7);
    expect(result.timeSpentSeconds).toBe(4);
    expect(result.questionResults.find((entry) => entry.questionId === 'essay')?.rubric).toHaveLength(2);
    expect(result.questionResults.find((entry) => entry.questionId === 'numerical')?.outcome).toBe('correct');

    const reviewed = gradeAttempt(
      exam,
      { ...attempt, reviews: { essay: { score: 2, reviewedAt: 6_000 } } },
      6_000,
    );
    expect(reviewed.needsReview).toBe(0);
    expect(reviewed.totalScore).toBe(11);
    expect(reviewed.questionResults.find((entry) => entry.questionId === 'essay')?.outcome).toBe(
      'incorrect',
    );
  });

  it('persists a timed attempt across a reload and expires stale attempts', async () => {
    const exam = makeExam([
      snapshot({
        questionId: 'q1',
        type: 'mcq',
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        correctOptionId: 'a',
      }),
    ]);
    await database.exams.put(exam);
    const started = await startAttempt(exam.id, database, 1_000_000);
    expect(started.status).toBe('in-progress');
    expect(started.deadlineAt).toBe(1_120_000);
    expect(remainingSeconds(started, 1_030_000)).toBe(90);

    await saveAttemptAnswers(started.id, { q1: { selectedOptionId: 'a' } }, database, 1_030_000);
    const resumed = await getActiveAttempt(exam.id, database);
    expect(resumed?.id).toBe(started.id);
    expect((await getAttempt(started.id, database))?.answers.q1?.selectedOptionId).toBe('a');

    const submitted = await submitAttempt(started.id, database, 1_060_000);
    expect(submitted.status).toBe('submitted');
    expect(submitted.result?.correct).toBe(1);
    expect(submitted.result?.timeSpentSeconds).toBe(60);
    expect((await database.exams.get(exam.id))?.status).toBe('completed');

    const stale = await startAttempt(exam.id, database, 2_000_000);
    expect(stale.status).toBe('in-progress');
    const expired = await saveAttemptAnswers(stale.id, {}, database, 2_000_000 + 121_000);
    expect(expired?.status).toBe('expired');
    expect(expired?.result?.timeSpentSeconds).toBe(120);
  });

  it('applies a manual score to a rubric answer after submission', async () => {
    const exam = makeExam([
      snapshot({
        questionId: 'essay',
        type: 'essay',
        marks: 4,
        referenceAnswer: 'Photosynthesis stores energy.',
        rubric: {
          criteria: [
            { id: 'c1', label: 'Energy', keywords: ['energy'], required: true, points: 4 },
          ],
        },
      }),
    ]);
    await database.exams.put(exam);
    const started = await startAttempt(exam.id, database, 1_000);
    await saveAttemptAnswers(started.id, { essay: { text: 'energy' } }, database, 2_000);
    const submitted = await submitAttempt(started.id, database, 3_000);
    expect(submitted.result?.needsReview).toBe(1);
    const reviewed = await reviewAttemptQuestion(
      submitted.id,
      'essay',
      4,
      'Clear enough.',
      database,
      4_000,
    );
    expect(reviewed.result?.needsReview).toBe(0);
    expect(reviewed.result?.questionResults[0]?.outcome).toBe('correct');
    expect(reviewed.result?.questionResults[0]?.reviewed?.note).toBe('Clear enough.');
  });

  it('creates editable decks and cards and schedules them with SM-2 history', async () => {
    const deck = await createDeck({ name: 'Cell deck', subjectId }, database, 1_000);
    const card = await createFlashcard(
      {
        deckId: deck.id,
        subjectId,
        documentId,
        front: 'What is photosynthesis?',
        back: 'Converting light into chemical energy.',
      },
      database,
      1_000,
    );
    expect(card.schedule.dueAt).toBe(1_000);
    expect((await listDueCards(deck.id, database, 1_000)).map((entry) => entry.id)).toEqual([card.id]);
    const edited = await updateFlashcard(card.id, { front: 'Define photosynthesis.' }, database, 1_001);
    expect(edited?.front).toBe('Define photosynthesis.');

    const first = await rateFlashcard(card.id, 'good', database, 1_000);
    expect(first.card.schedule.repetitions).toBe(1);
    expect(first.card.schedule.intervalDays).toBe(1);
    const second = await rateFlashcard(card.id, 'good', database, 1_000 + DAY_MS);
    expect(second.card.schedule.repetitions).toBe(2);
    expect(second.card.schedule.intervalDays).toBe(6);
    const hard = await rateFlashcard(card.id, 'hard', database, 1_000 + 7 * DAY_MS);
    expect(hard.card.schedule.intervalDays).toBeGreaterThan(0);
    const again = await rateFlashcard(card.id, 'again', database, 1_000 + 8 * DAY_MS);
    expect(again.card.schedule.repetitions).toBe(0);
    expect(again.card.schedule.intervalDays).toBe(1);
    expect(await listReviews(card.id, database)).toHaveLength(4);

    expect(applySm2(initialSchedule(0), 'easy', 0).easeFactor).toBeGreaterThan(2.5);
    await deleteDeck(deck.id, database);
    expect(await listCards(undefined, database)).toHaveLength(0);
    expect(await database.flashcardReviews.count()).toBe(0);
  });

  it('generates cards from approved definitions, questions and extracted terminology', async () => {
    const definition = await createManualQuestion(
      {
        documentId,
        type: 'definition',
        difficulty: 'easy',
        prompt: 'Define photosynthesis.',
        referenceAnswer: 'Converting light into chemical energy.',
        sourcePassage: 'Photosynthesis converts light into chemical energy.',
      },
      database,
    );
    await approveQuestion(definition.id, database);
    await database.documentItems.put({
      id: 'item-chloroplast',
      documentId,
      subjectId,
      type: 'scientific-term',
      text: 'Chloroplast: the organelle where photosynthesis occurs.',
      normalized: 'chloroplast',
      sectionId: 'section-1',
      sectionTitle: 'Cell Biology',
      method: 'term-repetition-v1',
      confidence: 'high',
      validated: true,
    });
    const deck = await createDeck({ name: 'Generated', subjectId }, database);
    const result = await generateFlashcards(
      {
        deckId: deck.id,
        subjectId,
        includeDefinitions: true,
        includeApprovedQuestions: true,
        includeTerminology: true,
      },
      database,
    );
    expect(result.created).toBeGreaterThanOrEqual(2);
    const cards = await listCards(deck.id, database);
    expect(cards.some((card) => card.origin === 'definition')).toBe(true);
    expect(cards.some((card) => card.origin === 'terminology')).toBe(true);
    expect(cards.some((card) => card.front === 'Chloroplast' && card.back.includes('organelle'))).toBe(
      true,
    );
    const duplicate = await generateFlashcards(
      {
        deckId: deck.id,
        subjectId,
        includeDefinitions: true,
        includeApprovedQuestions: true,
        includeTerminology: true,
      },
      database,
    );
    expect(duplicate.created).toBe(0);
    expect(duplicate.skipped).toBeGreaterThan(0);
  });

  it('backs up and restores attempts, cards and review history', async () => {
    const exam = makeExam([
      snapshot({
        questionId: 'q1',
        type: 'mcq',
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        correctOptionId: 'a',
      }),
    ]);
    await database.exams.put(exam);
    const started = await startAttempt(exam.id, database, 1_000);
    await saveAttemptAnswers(started.id, { q1: { selectedOptionId: 'a' } }, database, 2_000);
    await submitAttempt(started.id, database, 3_000);

    const deck = await createDeck({ name: 'Backup deck', subjectId }, database, 4_000);
    const card = await createFlashcard(
      { deckId: deck.id, front: 'Front', back: 'Back' },
      database,
      4_000,
    );
    await rateFlashcard(card.id, 'good', database, 5_000);

    const backup = await createBackup(database);
    expect(backup.manifest.formatVersion).toBe(7);
    expect(backup.manifest.counts.examAttempts).toBe(1);
    expect(backup.manifest.counts.flashcards).toBe(1);
    expect(backup.manifest.counts.flashcardReviews).toBe(1);
    const parsed = await readBackupArchive(backup.blob);
    expect(parsed.examAttempts).toHaveLength(1);
    expect(parsed.flashcards).toHaveLength(1);
    expect(parsed.flashcardReviews).toHaveLength(1);

    const restored = createTestDatabase();
    try {
      await restoreBackup(parsed, 'replace', restored);
      const restoredAttempt = await restored.examAttempts.get(started.id);
      expect(restoredAttempt?.result?.correct).toBe(1);
      expect(await restored.flashcards.count()).toBe(1);
      expect(await restored.flashcardReviews.count()).toBe(1);
    } finally {
      await restored.delete();
    }
    expect((await getDatabase().flashcardDecks.count())).toBe(1);
  });
});
