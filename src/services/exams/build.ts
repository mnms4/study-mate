import type {
  DocumentMeta,
  ExamConfig,
  ExamQuestionSnapshot,
  Question,
  QuestionDifficulty,
  Subject,
} from '@/types';
import { QUESTION_TYPES } from '@/services/questions/answers';

export function createExamSeed(now = Date.now()): number {
  return now >>> 0;
}

/** Deterministic PRNG so a saved exam can reproduce its order and options. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  const random = mulberry32(seed);
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap]!, result[index]!];
  }
  return result;
}

export function canRandomizeOptions(question: Question): boolean {
  return (
    (question.type === 'mcq' || question.type === 'multiple-answer') &&
    (question.options?.length ?? 0) >= 2
  );
}

export interface ExamCandidateOptions {
  /**
   * Manual question-bank exams only accept approved questions. The automatic
   * generator passes already validated questions, which replace manual
   * approval as the gate for inclusion.
   */
  requireApproved?: boolean;
}

export function filterExamCandidates(
  questions: readonly Question[],
  config: ExamConfig,
  options: ExamCandidateOptions = {},
): Question[] {
  const subjects = new Set(config.subjectIds);
  const documents = new Set(config.documentIds);
  const topics = new Set(config.topics.map((topic) => topic.toLowerCase()));
  const types = new Set(config.types.length > 0 ? config.types : QUESTION_TYPES);
  const requireApproved = options.requireApproved ?? true;
  return questions.filter((question) => {
    if (requireApproved && question.status !== 'approved') return false;
    if (subjects.size > 0 && !subjects.has(question.subjectId)) return false;
    if (documents.size > 0 && !documents.has(question.documentId)) return false;
    if (types.size > 0 && !types.has(question.type)) return false;
    if (topics.size > 0) {
      const questionTopics = (question.topics ?? []).map((topic) => topic.toLowerCase());
      if (!questionTopics.some((topic) => topics.has(topic))) return false;
    }
    return true;
  });
}

export function selectByDifficulty(
  questions: readonly Question[],
  counts: Record<QuestionDifficulty, number>,
): { questions: Question[]; shortfalls: Record<QuestionDifficulty, number> } {
  const selected: Question[] = [];
  const shortfalls: Record<QuestionDifficulty, number> = { easy: 0, medium: 0, hard: 0 };
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    const pool = questions.filter((question) => question.difficulty === difficulty);
    const target = Math.max(0, Math.floor(counts[difficulty] || 0));
    selected.push(...pool.slice(0, target));
    shortfalls[difficulty] = Math.max(0, target - Math.min(target, pool.length));
  }
  return { questions: selected, shortfalls };
}

export function buildExamQuestionSnapshots(
  questions: readonly Question[],
  config: ExamConfig,
  seed: number,
  subjects: readonly Subject[],
  documents: readonly DocumentMeta[],
): ExamQuestionSnapshot[] {
  const subjectNames = new Map(subjects.map((subject) => [subject.id, subject.name]));
  const documentNames = new Map(documents.map((document) => [document.id, document.name]));
  const ordered = config.randomizeQuestions ? seededShuffle(questions, seed) : [...questions];
  return ordered.map((question, index) => {
    const options = question.options ?? [];
    const presentationOptions =
      config.randomizeOptions && canRandomizeOptions(question)
        ? seededShuffle(options, seed + index + 1)
        : options;
    return {
      questionId: question.id,
      type: question.type,
      prompt: question.prompt,
      difficulty: question.difficulty,
      marks: config.marksPerQuestion,
      answerReference: question.answerReference,
      ...(question.correctOptionId ? { correctOptionId: question.correctOptionId } : {}),
      ...(question.correctOptionIds ? { correctOptionIds: [...question.correctOptionIds] } : {}),
      ...(typeof question.answerBoolean === 'boolean'
        ? { answerBoolean: question.answerBoolean }
        : {}),
      ...(question.blanks ? { blanks: question.blanks.map((blank) => ({ ...blank })) } : {}),
      ...(question.pairs ? { pairs: question.pairs.map((pair) => ({ ...pair })) } : {}),
      ...(question.numerical
        ? {
            numerical: {
              ...question.numerical,
              answer: { ...question.numerical.answer },
              given: question.numerical.given.map((value) => ({ ...value })),
              solutionSteps: [...question.numerical.solutionSteps],
              ranges: question.numerical.ranges.map((range) => ({ ...range })),
            },
          }
        : {}),
      ...(question.referenceAnswer ? { referenceAnswer: question.referenceAnswer } : {}),
      ...(question.answerCriteria ? { answerCriteria: [...question.answerCriteria] } : {}),
      ...(question.gradingRules ? { gradingRules: question.gradingRules } : {}),
      ...(question.rubric
        ? {
            rubric: {
              ...(question.rubric.note ? { note: question.rubric.note } : {}),
              criteria: question.rubric.criteria.map((criterion) => ({
                ...criterion,
                keywords: [...criterion.keywords],
              })),
            },
          }
        : {}),
      ...(question.explanation ? { explanation: question.explanation } : {}),
      source: { ...question.source },
      topics: [...(question.topics ?? [])],
      subjectId: question.subjectId,
      subjectName: subjectNames.get(question.subjectId) ?? 'Unknown subject',
      documentId: question.documentId,
      documentName: documentNames.get(question.documentId) ?? 'Unknown lecture',
      options: presentationOptions.map((option) => ({ ...option })),
    };
  });
}

export function totalMarksOf(questions: readonly ExamQuestionSnapshot[]): number {
  return questions.reduce((sum, question) => sum + question.marks, 0);
}

export function typeDistribution(
  questions: readonly { type: Question['type'] }[],
): Partial<Record<Question['type'], number>> {
  const distribution: Partial<Record<Question['type'], number>> = {};
  for (const question of questions) {
    distribution[question.type] = (distribution[question.type] ?? 0) + 1;
  }
  return distribution;
}

export function subjectNamesOf(
  questions: readonly ExamQuestionSnapshot[],
): string[] {
  return [...new Set(questions.map((question) => question.subjectName))].sort();
}
