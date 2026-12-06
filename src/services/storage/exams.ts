import type {
  ExamConfig,
  ExamGenerationSummary,
  ExamRecord,
  ExamTemplate,
  Question,
  QuestionDifficulty,
  QuestionType,
} from '@/types';
import { newId } from '@/utils/id';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { QUESTION_TYPES } from '@/services/questions/answers';
import {
  buildExamQuestionSnapshots,
  createExamSeed,
  filterExamCandidates,
  totalMarksOf,
} from '@/services/exams/build';

export type ExamErrorCode = 'empty' | 'invalid-config' | 'completed-locked' | 'missing';

export class ExamError extends Error {
  readonly code: ExamErrorCode;

  constructor(code: ExamErrorCode) {
    super(code);
    this.name = 'ExamError';
    this.code = code;
  }
}

const MAX_QUESTIONS = 500;

function uniqueIds(values: readonly string[] | undefined): string[] {
  return [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))];
}

export function normalizeExamConfig(config: ExamConfig): ExamConfig {
  const duration = Math.round(config.durationMinutes);
  if (!Number.isFinite(duration) || duration < 1 || duration > 600) {
    throw new ExamError('invalid-config');
  }
  const marks = Math.round(config.marksPerQuestion * 100) / 100;
  if (!Number.isFinite(marks) || marks <= 0 || marks > 10000) {
    throw new ExamError('invalid-config');
  }
  const difficultyCounts: Record<QuestionDifficulty, number> = {
    easy: Math.max(0, Math.min(MAX_QUESTIONS, Math.floor(config.difficultyCounts.easy || 0))),
    medium: Math.max(0, Math.min(MAX_QUESTIONS, Math.floor(config.difficultyCounts.medium || 0))),
    hard: Math.max(0, Math.min(MAX_QUESTIONS, Math.floor(config.difficultyCounts.hard || 0))),
  };
  const types = uniqueIds(config.types).filter((type): type is QuestionType =>
    QUESTION_TYPES.includes(type as QuestionType),
  );
  return {
    subjectIds: uniqueIds(config.subjectIds),
    documentIds: uniqueIds(config.documentIds),
    topics: [...new Set(config.topics.map((topic) => topic.trim()).filter(Boolean))],
    types: types.length > 0 ? types : [...QUESTION_TYPES],
    difficultyCounts,
    durationMinutes: duration,
    marksPerQuestion: marks,
    randomizeQuestions: Boolean(config.randomizeQuestions),
    randomizeOptions: Boolean(config.randomizeOptions),
  };
}

export async function listExams(
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamRecord[]> {
  const exams = await database.exams.toArray();
  return exams.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getExam(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamRecord | undefined> {
  return database.exams.get(id);
}

export interface CreateExamInput {
  title: string;
  config: ExamConfig;
  selectedQuestionIds?: string[];
  /**
   * Pre-validated questions from the automatic generator. When provided they
   * are used instead of the approved question-bank pool; every candidate must
   * still pass structural validation and the exam filters.
   */
  candidates?: readonly Question[];
  generation?: ExamGenerationSummary;
  seed?: number;
}

/**
 * Saves a ready-to-run exam. Question-bank exams accept approved questions;
 * automatic generation supplies its own validated candidates, so no manual
 * approval step is required. The presentation is always frozen in the stored
 * snapshot.
 */
export async function createExam(
  input: CreateExamInput,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamRecord> {
  const config = normalizeExamConfig(input.config);
  let candidates: Question[];
  if (input.candidates !== undefined) {
    candidates = filterExamCandidates(input.candidates, config, { requireApproved: false });
  } else {
    const approved = await database.questions.where('status').equals('approved').toArray();
    candidates = approved;
    if (input.selectedQuestionIds !== undefined) {
      const selected = new Set(input.selectedQuestionIds);
      if (selected.size === 0) throw new ExamError('empty');
      candidates = approved.filter((question) => selected.has(question.id));
    }
    candidates = filterExamCandidates(candidates, config);
  }
  const seen = new Set<string>();
  candidates = candidates.filter((question) => {
    if (input.candidates !== undefined && question.validation.status !== 'valid') return false;
    if (seen.has(question.fingerprint)) return false;
    seen.add(question.fingerprint);
    return true;
  });
  if (candidates.length === 0) throw new ExamError('empty');
  if (candidates.length > MAX_QUESTIONS) candidates = candidates.slice(0, MAX_QUESTIONS);

  const [subjects, documents] = await Promise.all([
    database.subjects.toArray(),
    database.documents.toArray(),
  ]);
  const seed = input.seed ?? createExamSeed();
  const questions = buildExamQuestionSnapshots(candidates, config, seed, subjects, documents);
  const now = Date.now();
  const exam: ExamRecord = {
    id: newId(),
    title: input.title.trim() || 'Untitled exam',
    status: 'ready',
    config,
    questions,
    totalMarks: totalMarksOf(questions),
    durationMinutes: config.durationMinutes,
    randomSeed: seed,
    createdAt: now,
    updatedAt: now,
    ...(input.generation ? { generation: input.generation } : {}),
  };
  await database.exams.put(exam);
  return exam;
}

export async function deleteExam(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const exam = await database.exams.get(id);
  if (!exam) throw new ExamError('missing');
  if (exam.status === 'completed') throw new ExamError('completed-locked');
  await database.exams.delete(id);
}

/** Used by the future exam runner when an attempt is submitted. */
export async function markExamCompleted(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamRecord | null> {
  const exam = await database.exams.get(id);
  if (!exam) return null;
  const now = Date.now();
  const updated: ExamRecord = {
    ...exam,
    status: 'completed',
    completedAt: now,
    updatedAt: now,
  };
  await database.exams.put(updated);
  return updated;
}

export async function listExamTemplates(
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamTemplate[]> {
  const templates = await database.examTemplates.toArray();
  return templates.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveExamTemplate(
  name: string,
  config: ExamConfig,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamTemplate> {
  const title = name.trim();
  if (!title) throw new ExamError('invalid-config');
  const now = Date.now();
  const template: ExamTemplate = {
    id: newId(),
    name: title.slice(0, 120),
    config: normalizeExamConfig(config),
    createdAt: now,
    updatedAt: now,
  };
  await database.examTemplates.put(template);
  return template;
}

export async function deleteExamTemplate(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.examTemplates.delete(id);
}

export function approvedCandidates(
  questions: readonly Question[],
  config: ExamConfig,
): Question[] {
  return filterExamCandidates(questions, config);
}
