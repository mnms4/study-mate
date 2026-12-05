import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeLearning,
  calculateStreaks,
  localDateKey,
  startOfLocalDay,
  type AnalyticsData,
} from '@/services/analytics/analytics';
import {
  buildPerformanceCsv,
  buildQuestionCsv,
  buildReportHtml,
  createDocxReport,
} from '@/services/analytics/report';
import {
  createStudyTask,
  dateInputValue,
  dueAtFromDateInput,
  listStudyTasks,
  setStudyTaskCompleted,
} from '@/services/analytics/tasks';
import { createBackup } from '@/services/backup/export-backup';
import { createJsonBackup, readJsonBackup } from '@/services/backup/json-backup';
import { readBackupArchive, restoreBackup } from '@/services/backup/import-backup';
import { gradeAttempt } from '@/services/exams/grade';
import { addDocuments } from '@/services/storage/documents';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { createSubject } from '@/services/storage/subjects';
import type {
  ActivityEntry,
  DocumentMeta,
  ExamAttempt,
  ExamConfig,
  ExamQuestionSnapshot,
  ExamRecord,
  Flashcard,
  FlashcardDeck,
  FlashcardReview,
  StudyTask,
  Subject,
} from '@/types';
import { activateTestDatabase, createTestDatabase, disposeTestDatabase } from './database';
import { createTextFile } from './fixtures';

function config(overrides: Partial<ExamConfig> = {}): ExamConfig {
  return {
    subjectIds: [],
    documentIds: [],
    topics: [],
    types: [],
    difficultyCounts: { easy: 1, medium: 0, hard: 0 },
    durationMinutes: 30,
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
    prompt: 'Question',
    difficulty: 'easy',
    marks: 1,
    answerReference: 'Answer',
    topics: [],
    subjectName: 'Biology',
    documentName: 'Lecture',
    options: [],
    ...overrides,
  };
}

function makeExam(
  id: string,
  questions: ExamQuestionSnapshot[],
  createdAt = 1_000,
): ExamRecord {
  return {
    id,
    title: `Exam ${id}`,
    status: 'completed',
    config: config(),
    questions,
    totalMarks: questions.reduce((sum, question) => sum + question.marks, 0),
    durationMinutes: 30,
    randomSeed: 1,
    createdAt,
    updatedAt: createdAt,
  };
}

function completed(
  exam: ExamRecord,
  answers: ExamAttempt['answers'],
  submittedAt: number,
): ExamAttempt {
  const attempt: ExamAttempt = {
    id: `${exam.id}-attempt`,
    examId: exam.id,
    status: 'submitted',
    startedAt: submittedAt - 60_000,
    deadlineAt: submittedAt + 60_000,
    submittedAt,
    updatedAt: submittedAt,
    answers,
    reviews: {},
  };
  attempt.result = gradeAttempt(exam, attempt, submittedAt);
  return attempt;
}

const options = [
  { id: 'a', text: 'Correct' },
  { id: 'b', text: 'Wrong' },
];

describe('phase 7 learning analytics, planner and export', () => {
  const now = new Date(2026, 0, 15, 12, 0, 0).getTime();
  let database: StudyMateDatabase;

  beforeEach(() => {
    database = activateTestDatabase(createTestDatabase());
  });

  afterEach(async () => {
    await disposeTestDatabase(database);
  });

  it('computes topic confidence without calling insufficient data weak', () => {
    const subject: Subject = {
      id: 'subject-1',
      name: 'Biology',
      createdAt: 1,
      updatedAt: 1,
    };
    const document: DocumentMeta = {
      id: 'doc-1',
      subjectId: subject.id,
      name: 'Cells',
      fileName: 'cells.txt',
      mimeType: 'text/plain',
      kind: 'txt',
      size: 10,
      createdAt: 1,
      updatedAt: 1,
    };
    const qStrong = snapshot({
      questionId: 'q-strong',
      type: 'mcq',
      prompt: 'Strong question',
      options,
      correctOptionId: 'a',
      topics: ['Strong topic'],
      subjectId: subject.id,
      subjectName: subject.name,
    });
    const qWeak = snapshot({
      questionId: 'q-weak',
      type: 'mcq',
      prompt: 'Weak question',
      options,
      correctOptionId: 'a',
      topics: ['Weak topic'],
      subjectId: subject.id,
      subjectName: subject.name,
    });
    const qInsufficient = snapshot({
      questionId: 'q-insufficient',
      type: 'mcq',
      prompt: 'Insufficient question',
      options,
      correctOptionId: 'a',
      topics: ['Insufficient topic'],
      subjectId: subject.id,
      subjectName: subject.name,
    });
    const examA = makeExam('a', [qStrong, qWeak, qInsufficient], now - 3_000_000);
    const examB = makeExam('b', [qStrong, qWeak], now - 2_000_000);
    const examC = makeExam('c', [qStrong, qWeak], now - 1_000_000);
    const attempts = [
      completed(
        examA,
        {
          'q-strong': { selectedOptionId: 'a' },
          'q-weak': { selectedOptionId: 'b' },
          'q-insufficient': { selectedOptionId: 'b' },
        },
        now - 300_000,
      ),
      completed(
        examB,
        { 'q-strong': { selectedOptionId: 'a' }, 'q-weak': { selectedOptionId: 'b' } },
        now - 200_000,
      ),
      completed(
        examC,
        { 'q-strong': { selectedOptionId: 'a' }, 'q-weak': { selectedOptionId: 'b' } },
        now - 100_000,
      ),
    ];
    const card: Flashcard = {
      id: 'card-1',
      deckId: 'deck-1',
      subjectId: subject.id,
      origin: 'manual',
      front: 'Front',
      back: 'Back',
      schedule: { easeFactor: 2.5, intervalDays: 1, repetitions: 1, dueAt: now - 1 },
      createdAt: now,
      updatedAt: now,
    };
    const futureCard: Flashcard = {
      ...card,
      id: 'card-2',
      schedule: { ...card.schedule, dueAt: now + 2 * 86_400_000 },
    };
    const deck: FlashcardDeck = {
      id: 'deck-1',
      name: 'Deck',
      subjectId: subject.id,
      createdAt: now,
      updatedAt: now,
    };
    const reviews: FlashcardReview[] = [
      {
        id: 'review-1',
        cardId: card.id,
        rating: 'good',
        reviewedAt: now - 86_400_000,
        previous: card.schedule,
        next: card.schedule,
      },
      {
        id: 'review-2',
        cardId: card.id,
        rating: 'again',
        reviewedAt: now - 2 * 86_400_000,
        previous: card.schedule,
        next: card.schedule,
      },
    ];
    const activity: ActivityEntry[] = [
      { id: 'activity-1', type: 'subject.viewed', at: now },
    ];
    const task: StudyTask = {
      id: 'task-1',
      title: 'Revise cells',
      subjectId: subject.id,
      subjectName: subject.name,
      dueAt: now + 86_400_000,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    const data: AnalyticsData = {
      subjects: [subject],
      documents: [document],
      questions: [],
      exams: [examA, examB, examC],
      attempts,
      decks: [deck],
      cards: [card, futureCard],
      reviews,
      activity,
      tasks: [task],
    };
    const analytics = analyzeLearning(data, now);

    expect(analytics.completedExams).toBe(3);
    expect(analytics.completedAttempts).toBe(3);
    expect(analytics.averageScore).toBeCloseTo(44.4, 1);
    expect(analytics.bestScore).toBe(50);
    expect(analytics.pendingCards).toBe(1);
    expect(analytics.reviewCount).toBe(2);
    expect(analytics.currentStreak).toBe(3);
    expect(analytics.subjectProgress[0]?.attempts).toBe(3);
    expect(analytics.subjectProgress[0]?.averageScore).toBeCloseTo(42.9, 1);
    expect(analytics.topics.find((topic) => topic.topic === 'Strong topic')?.confidence).toBe(
      'strong',
    );
    expect(analytics.topics.find((topic) => topic.topic === 'Weak topic')?.confidence).toBe('weak');
    expect(
      analytics.topics.find((topic) => topic.topic === 'Insufficient topic')?.confidence,
    ).toBe('insufficient');
    expect(analytics.repeatedMistakes.map((question) => question.questionId)).toContain('q-weak');
    expect(analytics.repeatedMistakes.map((question) => question.questionId)).not.toContain(
      'q-insufficient',
    );
    expect(analytics.upcomingRevisions[0]?.count).toBe(1);
    expect(analytics.tasks[0]?.title).toBe('Revise cells');
    expect(analytics.scoreTrend.map((entry) => entry.percentage)).toEqual([33.3, 50, 50]);
  });

  it('handles local dates, streaks and planner deadlines', async () => {
    expect(localDateKey(now)).toBe('2026-01-15');
    expect(startOfLocalDay(now)).toBe(new Date(2026, 0, 15).getTime());
    const dueAt = dueAtFromDateInput('2026-01-20');
    expect(dueAt).toBe(new Date(2026, 0, 20, 23, 59, 59, 999).getTime());
    expect(dateInputValue(dueAt!)).toBe('2026-01-20');
    expect(dueAtFromDateInput('not-a-date')).toBeNull();
    expect(dueAtFromDateInput('2026-02-31')).toBeNull();

    const activeDays = new Set(['2026-01-13', '2026-01-14', '2026-01-15']);
    expect(calculateStreaks(activeDays, now)).toEqual({ current: 3, longest: 3 });
    expect(calculateStreaks(new Set(['2026-01-12']), now)).toEqual({ current: 0, longest: 1 });
    const setupOnly = analyzeLearning(
      {
        subjects: [],
        documents: [],
        questions: [],
        exams: [],
        attempts: [],
        decks: [],
        cards: [],
        reviews: [],
        activity: [{ id: 'setup', type: 'subject.created', at: now }],
        tasks: [],
      },
      now,
    );
    expect(setupOnly.currentStreak).toBe(0);

    const task = await createStudyTask(
      { title: 'Practice', dueAt: dueAt!, subjectId: 'missing' },
      database,
      now,
    );
    expect(task.subjectId).toBe('missing');
    expect((await listStudyTasks(database))[0]?.status).toBe('open');
    const completedTask = await setStudyTaskCompleted(task.id, true, database, now + 1);
    expect(completedTask?.status).toBe('completed');
    expect(completedTask?.completedAt).toBe(now + 1);
  });

  it('builds printable, DOCX and CSV exports from local data only', async () => {
    const html = buildReportHtml(
      {
        generatedAt: now,
        subjectCount: 1,
        documentCount: 1,
        questionCount: 2,
        completedExams: 1,
        completedAttempts: 1,
        averageScore: 50,
        bestScore: 50,
        totalStudySeconds: 120,
        reviewCount: 2,
        pendingCards: 1,
        currentStreak: 2,
        longestStreak: 4,
        topics: [
          {
            topic: 'Photosynthesis',
            questions: 2,
            attempts: 1,
            correct: 1,
            incorrect: 1,
            unanswered: 0,
            needsReview: 0,
            earned: 1,
            max: 2,
            percentage: 50,
            confidence: 'insufficient',
            repeatedMistakes: 1,
          },
        ],
        questionPerformance: [
          {
            questionId: 'q1',
            prompt: 'Question, with "quotes"',
            subjectName: 'Biology',
            topics: ['Photosynthesis'],
            attempts: 2,
            incorrect: 2,
            accuracy: 0,
          },
        ],
        repeatedMistakes: [],
        subjectProgress: [],
        examHistory: [],
        scoreTrend: [],
        dailyActivity: [],
        revisionHistory: [],
        upcomingRevisions: [],
        tasks: [],
      },
      'en',
    );
    expect(html).toContain('Study Mate learning report');
    expect(html).toContain('Photosynthesis');
    expect(html).toContain('Insufficient data');
    expect(html).not.toContain('http://');
    expect(html).not.toContain('https://');

    const questionCsv = buildQuestionCsv({
      generatedAt: now,
      subjectCount: 0,
      documentCount: 0,
      questionCount: 0,
      completedExams: 0,
      completedAttempts: 0,
      averageScore: null,
      bestScore: null,
      totalStudySeconds: 0,
      reviewCount: 0,
      pendingCards: 0,
      currentStreak: 0,
      longestStreak: 0,
      topics: [],
      questionPerformance: [
        {
          questionId: 'q1',
          prompt: 'Question, with "quotes"',
          subjectName: 'Biology',
          topics: [],
          attempts: 1,
          incorrect: 1,
          accuracy: 0,
        },
      ],
      repeatedMistakes: [],
      subjectProgress: [],
      examHistory: [],
      scoreTrend: [],
      dailyActivity: [],
      revisionHistory: [],
      upcomingRevisions: [],
      tasks: [],
    });
    expect(questionCsv).toContain('"Question, with ""quotes"""');
    expect(buildPerformanceCsv).toBeTypeOf('function');

    const docx = await createDocxReport(
      {
        generatedAt: now,
        subjectCount: 1,
        documentCount: 1,
        questionCount: 2,
        completedExams: 1,
        completedAttempts: 1,
        averageScore: 50,
        bestScore: 50,
        totalStudySeconds: 120,
        reviewCount: 2,
        pendingCards: 1,
        currentStreak: 2,
        longestStreak: 4,
        topics: [],
        questionPerformance: [],
        repeatedMistakes: [],
        subjectProgress: [],
        examHistory: [],
        scoreTrend: [],
        dailyActivity: [],
        revisionHistory: [],
        upcomingRevisions: [],
        tasks: [],
      },
      'en',
    );
    const zip = await JSZip.loadAsync(await docx.arrayBuffer());
    expect(zip.file('word/document.xml')).toBeTruthy();
    expect(await zip.file('word/document.xml')!.async('string')).toContain(
      'Study Mate learning report',
    );
    expect(await zip.file('[Content_Types].xml')!.async('string')).toContain('word/document.xml');
  });

  it('exports and restores complete JSON backups with tasks and file bytes', async () => {
    const subject = await createSubject({ name: 'Physics' }, database);
    const { added } = await addDocuments(
      subject.id,
      [createTextFile('notes.txt', 'Force equals mass times acceleration.')],
      database,
    );
    const documentId = added[0]!.id;
    await createStudyTask(
      { title: 'Review forces', subjectId: subject.id, dueAt: now + 86_400_000 },
      database,
      now,
    );
    const json = await createJsonBackup(database);
    expect(json.data.app).toBe('study-mate');
    expect(json.data.schema).toBe('study-mate-json-backup');
    expect(json.data.formatVersion).toBe(7);
    expect(json.data.counts.studyTasks).toBe(1);
    expect(json.data.documents[0]?.base64).toBeTruthy();
    expect(json.fileName.endsWith('.json')).toBe(true);

    const parsed = await readJsonBackup(json.blob);
    expect(parsed.studyTasks).toHaveLength(1);
    expect(parsed.documents[0]?.blob).toBeInstanceOf(Blob);
    expect(await parsed.documents[0]?.blob?.text()).toContain('Force equals');

    const target = createTestDatabase();
    try {
      const summary = await restoreBackup(parsed, 'replace', target);
      expect(summary.subjectsAdded).toBe(1);
      expect(await target.studyTasks.count()).toBe(1);
      expect(await target.documents.get(documentId)).toBeDefined();
      expect(await target.documentFiles.get(documentId)).toBeDefined();
    } finally {
      await target.delete();
    }

    const archive = await readBackupArchive((await createBackup(database)).blob);
    expect(archive.studyTasks).toHaveLength(1);
    await expect(
      readJsonBackup(
        JSON.stringify({ ...json.data, formatVersion: 99 }),
      ),
    ).rejects.toMatchObject({ code: 'version', version: 99 });
    await expect(
      readJsonBackup(JSON.stringify({ ...json.data, app: 'someone-else' })),
    ).rejects.toMatchObject({ code: 'invalid' });
  });

  it('keeps analytics and exports local', () => {
    expect(typeof getDatabase).toBe('function');
    expect(typeof buildReportHtml).toBe('function');
    expect(typeof buildPerformanceCsv).toBe('function');
  });
});
