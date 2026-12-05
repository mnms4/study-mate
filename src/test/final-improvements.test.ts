import { describe, expect, it } from 'vitest';
import {
  analyzeLearning,
  type AnalyticsData,
} from '@/services/analytics/analytics';
import { UNCLASSIFIED_TOPIC } from '@/services/analytics/topic-label';
import {
  pageText,
  paginateItems,
  paginateSections,
  paginateText,
  splitOversizedBlocks,
} from '@/services/documents/pagination';
import {
  buildExamQuestionSnapshots,
  filterExamCandidates,
} from '@/services/exams/build';
import { gradeAttempt } from '@/services/exams/grade';
import { normalizeExamConfig } from '@/services/storage/exams';
import type {
  ActivityEntry,
  DocumentMeta,
  ExamAttempt,
  ExamConfig,
  ExamQuestionSnapshot,
  ExamRecord,
  Question,
  QuestionOption,
  Subject,
} from '@/types';

const options: QuestionOption[] = [
  { id: 'a', text: 'Correct' },
  { id: 'b', text: 'Wrong' },
];

function config(overrides: Partial<ExamConfig> = {}): ExamConfig {
  return {
    subjectIds: [],
    documentIds: [],
    topics: [],
    types: [],
    difficultyCounts: { easy: 10, medium: 0, hard: 0 },
    durationMinutes: 30,
    marksPerQuestion: 1,
    randomizeQuestions: false,
    randomizeOptions: false,
    ...overrides,
  };
}

function document(id: string, name: string, overrides: Partial<DocumentMeta> = {}): DocumentMeta {
  return {
    id,
    subjectId: 's1',
    name,
    fileName: `${name}.txt`,
    mimeType: 'text/plain',
    kind: 'txt',
    size: 10,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function snapshot(
  questionId: string,
  documentId: string,
  documentName: string,
  topics: string[],
): ExamQuestionSnapshot {
  return {
    questionId,
    type: 'mcq',
    prompt: `Question ${questionId}`,
    difficulty: 'easy',
    marks: 1,
    answerReference: 'Correct',
    correctOptionId: 'a',
    topics,
    subjectId: 's1',
    subjectName: 'Biology',
    documentId,
    documentName,
    options,
  };
}

function exam(id: string, questions: ExamQuestionSnapshot[]): ExamRecord {
  return {
    id,
    title: `Exam ${id}`,
    status: 'completed',
    config: config(),
    questions,
    totalMarks: questions.length,
    durationMinutes: 30,
    randomSeed: 1,
    createdAt: 1,
    updatedAt: 1,
  };
}

function attempt(
  source: ExamRecord,
  answers: Record<string, string>,
  submittedAt = 10_000,
): ExamAttempt {
  const record: ExamAttempt = {
    id: `${source.id}-attempt`,
    examId: source.id,
    status: 'submitted',
    startedAt: submittedAt - 60_000,
    deadlineAt: submittedAt + 60_000,
    submittedAt,
    updatedAt: submittedAt,
    answers: Object.fromEntries(
      Object.entries(answers).map(([questionId, selectedOptionId]) => [
        questionId,
        { selectedOptionId },
      ]),
    ),
    reviews: {},
  };
  record.result = gradeAttempt(source, record, submittedAt);
  return record;
}

function question(
  id: string,
  documentId: string,
  overrides: Partial<Question> = {},
): Question {
  return {
    id,
    documentId,
    subjectId: 's1',
    type: 'mcq',
    topics: [],
    status: 'approved',
    difficulty: 'easy',
    prompt: `Question ${id}`,
    options,
    correctOptionId: 'a',
    answerReference: 'Correct',
    source: {
      type: 'manual',
      documentId,
      subjectId: 's1',
      passage: 'Source',
    },
    rule: 'manual',
    template: 'manual',
    validation: { status: 'valid', issues: [], checkedAt: 1 },
    fingerprint: id,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('large document pagination', () => {
  it('covers a 2.6 MB text completely with bounded pages', () => {
    const base =
      'Heat transfer by convection depends on fluid motion and temperature difference.\n\n';
    const text = base.repeat(Math.ceil(2_600_000 / base.length)).slice(0, 2_600_000);
    const pages = paginateText(text);

    expect(pages.length).toBeGreaterThan(200);
    expect(pages.every((page) => page.end - page.start <= 12_000)).toBe(true);
    expect(pages.every((page) => page.end > page.start)).toBe(true);
    expect(pages[0]?.start).toBe(0);
    expect(pages.at(-1)?.end).toBe(text.length);
    expect(pages.map(pageText).join('')).toBe(text);
  });

  it('preserves Arabic text and section labels across page boundaries', () => {
    const arabic = 'انتقال الحرارة بالحمل يعتمد على حركة المائع.\n\n';
    const pages = paginateText(arabic.repeat(1_000), 500);
    expect(pages.map(pageText).join('')).toBe(arabic.repeat(1_000));
    expect(pages.every((page) => page.end - page.start <= 500)).toBe(true);

    const sections = [
      { label: 'Slide 1', text: 'A'.repeat(25_000) },
      { label: 'Slide 2', text: 'Short section' },
    ];
    const sectionPages = paginateSections(sections);
    expect(sectionPages[0]?.label).toBe('Slide 1');
    expect(sectionPages.at(-1)?.label).toBe('Slide 2');
    const firstSection = sectionPages.filter((page) => page.label === 'Slide 1');
    expect(firstSection.length).toBeGreaterThan(2);
    expect(firstSection.map(pageText).join('')).toBe(sections[0]!.text);
    expect(
      sectionPages.filter((page) => page.label === 'Slide 2').map(pageText).join(''),
    ).toBe(sections[1]!.text);
  });

  it('splits one oversized structured text block into bounded render blocks', () => {
    const text = 'convection heat transfer '.repeat(110_000);
    const blocks = [{ id: 'huge-paragraph', type: 'paragraph' as const, text }];
    const renderBlocks = splitOversizedBlocks(blocks);

    expect(renderBlocks.length).toBeGreaterThan(150);
    expect(renderBlocks.every((block) => block.text.length <= 12_000)).toBe(true);
    expect(renderBlocks.map((block) => block.text).join('')).toBe(text);
    expect(new Set(renderBlocks.map((block) => block.id)).size).toBe(renderBlocks.length);
  });

  it('keeps every structured block reachable while bounding each block page', () => {
    const blocks = Array.from({ length: 3_000 }, (_, index) => ({
      id: `block-${index}`,
      text: `Paragraph ${index} ${'content '.repeat(100)}`,
    }));
    const pages = paginateItems(blocks, (block) => block.text);
    const visible = pages.flatMap((page) => blocks.slice(page.start, page.end));

    expect(pages.length).toBeGreaterThan(150);
    expect(visible).toEqual(blocks);
    expect(pages[0]?.start).toBe(0);
    expect(pages.at(-1)?.end).toBe(blocks.length);
    expect(pages.every((page) => page.end > page.start)).toBe(true);
  });
});

describe('lecture progress and unclassified topics', () => {
  it('distinguishes unassessed lectures from weak and insufficient evidence', () => {
    const now = new Date(2026, 0, 15, 12, 0, 0).getTime();
    const subjects: Subject[] = [
      { id: 's1', name: 'Biology', createdAt: 1, updatedAt: 1 },
    ];
    const documents = [
      document('d1', 'Lecture 1', { lastAccessedAt: now - 1_000 }),
      document('d2', 'Lecture 2'),
      document('d3', 'Lecture 3'),
      document('d4', 'Lecture 4'),
    ];
    const questions = [
      snapshot('q1', 'd1', 'Lecture 1', ['Convection']),
      snapshot('q2', 'd1', 'Lecture 1', ['Convection']),
      snapshot('q3', 'd1', 'Lecture 1', ['Convection']),
      snapshot('q4', 'd2', 'Lecture 2', ['Diffusion']),
      snapshot('q5', 'd1', 'Lecture 1', []),
    ];
    const sourceExam = exam('exam-1', questions);
    const completed = attempt(
      sourceExam,
      { q1: 'b', q2: 'b', q3: 'b', q4: 'a', q5: 'b' },
      now - 5_000,
    );
    const activity: ActivityEntry[] = [
      { id: 'view-4', type: 'document.viewed', at: now - 2_000, documentId: 'd4' },
    ];
    const data: AnalyticsData = {
      subjects,
      documents,
      questions: [],
      exams: [sourceExam],
      attempts: [completed],
      decks: [],
      cards: [],
      reviews: [],
      activity,
      tasks: [],
    };
    const analytics = analyzeLearning(data, now);
    const lectures = analytics.lectures ?? [];
    const lecture1 = lectures.find((lecture) => lecture.documentId === 'd1');
    const lecture2 = lectures.find((lecture) => lecture.documentId === 'd2');
    const lecture3 = lectures.find((lecture) => lecture.documentId === 'd3');
    const lecture4 = lectures.find((lecture) => lecture.documentId === 'd4');

    expect(lecture1?.status).toBe('weak');
    expect(lecture1?.assessedQuestions).toBe(4);
    expect(lecture1?.percentage).toBe(0);
    expect(lecture1?.weakTopics).toEqual(['Convection']);
    expect(lecture2?.status).toBe('insufficient');
    expect(lecture2?.percentage).toBe(100);
    expect(lecture3?.status).toBe('not-studied');
    expect(lecture3?.percentage).toBeNull();
    expect(lecture4?.status).toBe('studied-not-assessed');
    expect(lecture4?.percentage).toBeNull();

    const convection = analytics.topics.find((topic) => topic.topic === 'Convection');
    expect(convection?.confidence).toBe('weak');
    expect(convection?.documentNames).toEqual(['Lecture 1']);
    expect(convection?.incorrectTypes?.mcq).toBe(3);

    const unclassified = analytics.topics.find(
      (topic) => topic.topic === UNCLASSIFIED_TOPIC,
    );
    expect(unclassified?.unclassified).toBe(true);
    expect(unclassified?.confidence).toBe('insufficient');
    expect(analytics.topics.at(-1)?.topic).toBe(UNCLASSIFIED_TOPIC);
  });
});

describe('exam source selection', () => {
  it('keeps only approved questions from selected lectures and preserves snapshots', () => {
    const questions = [
      question('q1', 'd1', { topics: ['Convection'] }),
      question('q2', 'd2', { topics: ['Convection'] }),
      question('q3', 'd2', { topics: ['Diffusion'], status: 'draft' }),
      question('q4', 'd2', { topics: ['Convection'], type: 'essay' }),
    ];
    const selectedConfig = normalizeExamConfig(
      config({
        documentIds: [' d2 ', 'd2', ''],
        topics: ['Convection', 'Convection'],
        types: ['mcq'],
      }),
    );

    expect(selectedConfig.documentIds).toEqual(['d2']);
    expect(selectedConfig.topics).toEqual(['Convection']);
    expect(filterExamCandidates(questions, selectedConfig).map((entry) => entry.id)).toEqual([
      'q2',
    ]);
    expect(
      filterExamCandidates(
        questions,
        config({ documentIds: ['d2'], types: ['mcq', 'essay'] }),
      ).map((entry) => entry.id),
    ).toEqual(['q2', 'q4']);

    const frozen = buildExamQuestionSnapshots(
      [questions[1]!],
      selectedConfig,
      7,
      [{ id: 's1', name: 'Biology', createdAt: 1, updatedAt: 1 }],
      [document('d2', 'Lecture 2')],
    );
    expect(frozen[0]?.documentId).toBe('d2');
    expect(frozen[0]?.documentName).toBe('Lecture 2');
    expect(frozen[0]?.topics).toEqual(['Convection']);
  });
});
