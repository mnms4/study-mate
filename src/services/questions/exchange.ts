import type {
  DocumentMeta,
  Question,
  QuestionBlank,
  QuestionMatchPair,
  QuestionNumerical,
  QuestionOption,
  QuestionSource,
  QuestionSourceType,
  QuestionType,
  Subject,
} from '@/types';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { deriveAnswerReference, QUESTION_TYPES } from './answers';
import { questionFingerprint, validateQuestion } from './validate';
import { newId } from '@/utils/id';

export const QUESTION_BANK_SCHEMA = 'study-mate-question-bank' as const;
export const QUESTION_BANK_SCHEMA_VERSION = 1 as const;
export const MAX_IMPORT_QUESTIONS = 2000;
const MAX_JSON_LENGTH = 5 * 1024 * 1024;
const MAX_TEXT = 10_000;

const SOURCE_TYPES: readonly QuestionSourceType[] = [
  'definition',
  'scientific-term',
  'abbreviation',
  'statement',
  'numbered-process',
  'formula',
  'unit',
  'student-passage',
  'manual',
];

export interface QuestionExchangeFile {
  schema: typeof QUESTION_BANK_SCHEMA;
  schemaVersion: number;
  exportedAt: string;
  subjects: { id: string; name: string }[];
  documents: { id: string; name: string; subjectId: string }[];
  questions: Record<string, unknown>[];
}

export type QuestionExchangeErrorCode =
  | 'unreadable'
  | 'invalid'
  | 'version'
  | 'too-large'
  | 'empty';

export class QuestionExchangeError extends Error {
  readonly code: QuestionExchangeErrorCode;
  readonly version?: number;

  constructor(code: QuestionExchangeErrorCode, version?: number) {
    super(code);
    this.name = 'QuestionExchangeError';
    this.code = code;
    this.version = version;
  }
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, max = MAX_TEXT): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringArray(value: unknown, max = 100): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, max);
}

function sourceForExport(source: QuestionSource): QuestionSource {
  return {
    type: source.type,
    documentId: source.documentId,
    subjectId: source.subjectId,
    passage: source.passage,
    ...(source.page !== undefined ? { page: source.page } : {}),
    ...(source.sectionId ? { sectionId: source.sectionId } : {}),
    ...(source.sectionTitle ? { sectionTitle: source.sectionTitle } : {}),
    ...(source.reference ? { reference: source.reference } : {}),
    ...(source.term ? { term: source.term } : {}),
    ...(source.definition ? { definition: source.definition } : {}),
  };
}

function exchangeQuestion(question: Question): Record<string, unknown> {
  return {
    type: question.type,
    origin: question.origin ?? 'generated',
    difficulty: question.difficulty,
    status: question.status,
    prompt: question.prompt,
    topics: question.topics ?? [],
    marks: question.marks ?? 1,
    options: question.options ?? [],
    correctOptionId: question.correctOptionId,
    correctOptionIds: question.correctOptionIds ?? [],
    answerBoolean: question.answerBoolean,
    blanks: question.blanks ?? [],
    pairs: question.pairs ?? [],
    referenceAnswer: question.referenceAnswer,
    answerCriteria: question.answerCriteria ?? [],
    numerical: question.numerical,
    explanation: question.explanation,
    gradingRules: question.gradingRules,
    rule: question.rule,
    template: question.template,
    source: sourceForExport(question.source),
  };
}

export function createQuestionBankFile(
  questions: readonly Question[],
  subjects: readonly Subject[],
  documents: readonly DocumentMeta[],
): QuestionExchangeFile {
  const usedSubjects = new Set(questions.map((question) => question.subjectId));
  const usedDocuments = new Set(questions.map((question) => question.documentId));
  return {
    schema: QUESTION_BANK_SCHEMA,
    schemaVersion: QUESTION_BANK_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    subjects: subjects
      .filter((subject) => usedSubjects.has(subject.id))
      .map((subject) => ({ id: subject.id, name: subject.name })),
    documents: documents
      .filter((document) => usedDocuments.has(document.id))
      .map((document) => ({
        id: document.id,
        name: document.name,
        subjectId: document.subjectId,
      })),
    questions: questions.map(exchangeQuestion),
  };
}

function parseSource(value: unknown): QuestionSource {
  if (!isRecord(value)) throw new QuestionExchangeError('invalid');
  const type = text(value.type, 40) as QuestionSourceType | null;
  if (!type || !SOURCE_TYPES.includes(type)) throw new QuestionExchangeError('invalid');
  const documentId = typeof value.documentId === 'string' ? value.documentId : '';
  const subjectId = typeof value.subjectId === 'string' ? value.subjectId : '';
  const passage = typeof value.passage === 'string' ? value.passage.slice(0, MAX_TEXT) : '';
  const reference = typeof value.reference === 'string' ? value.reference.slice(0, MAX_TEXT) : '';
  if (!documentId || !subjectId || (!passage && !reference && type !== 'manual')) {
    throw new QuestionExchangeError('invalid');
  }
  return {
    type,
    documentId,
    subjectId,
    passage,
    ...(reference ? { reference } : {}),
    ...(finite(value.page) !== null ? { page: finite(value.page)! } : {}),
    ...(text(value.sectionTitle, 500) ? { sectionTitle: text(value.sectionTitle, 500)! } : {}),
    ...(text(value.sectionId, 500) ? { sectionId: text(value.sectionId, 500)! } : {}),
    ...(text(value.term, 500) ? { term: text(value.term, 500)! } : {}),
    ...(text(value.definition, MAX_TEXT)
      ? { definition: text(value.definition, MAX_TEXT)! }
      : {}),
  };
}

function parseOptions(value: unknown): QuestionOption[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).map((entry) => {
    if (!isRecord(entry)) throw new QuestionExchangeError('invalid');
    const id = text(entry.id, 200);
    const optionText = text(entry.text, 2000);
    if (!id || !optionText) throw new QuestionExchangeError('invalid');
    return { id, text: optionText };
  });
}

function parseBlanks(value: unknown): QuestionBlank[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 50).map((entry) => {
    if (!isRecord(entry)) throw new QuestionExchangeError('invalid');
    const id = text(entry.id, 200);
    const answer = text(entry.answer, 2000);
    if (!id || !answer) throw new QuestionExchangeError('invalid');
    return { id, answer, alternatives: stringArray(entry.alternatives, 20) };
  });
}

function parsePairs(value: unknown): QuestionMatchPair[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).map((entry) => {
    if (!isRecord(entry)) throw new QuestionExchangeError('invalid');
    const id = text(entry.id, 200);
    const left = text(entry.left, 2000);
    const right = text(entry.right, 4000);
    if (!id || !left || !right) throw new QuestionExchangeError('invalid');
    return { id, left, right };
  });
}

function parseNumerical(value: unknown): QuestionNumerical | undefined {
  if (!isRecord(value)) return undefined;
  const formula = text(value.formula, 2000);
  const targetSymbol = text(value.targetSymbol, 100);
  const targetMeaning = text(value.targetMeaning, 500);
  const answer = isRecord(value.answer) ? value.answer : null;
  if (!formula || !targetSymbol || !targetMeaning || !answer) return undefined;
  const answerValue = finite(answer.value);
  const unit = text(answer.unit, 100);
  if (answerValue === null || !unit) return undefined;
  const given = Array.isArray(value.given)
    ? value.given.slice(0, 30).flatMap((entry) => {
        if (!isRecord(entry)) return [];
        const symbol = text(entry.symbol, 100);
        const meaning = text(entry.meaning, 500);
        const entryValue = finite(entry.value);
        const entryUnit = text(entry.unit, 100);
        if (!symbol || !meaning || entryValue === null || !entryUnit) return [];
        return [{ symbol, meaning, value: entryValue, unit: entryUnit }];
      })
    : [];
  return {
    formula,
    targetSymbol,
    targetMeaning,
    given,
    answer: {
      value: answerValue,
      unit,
      tolerance: finite(answer.tolerance) ?? 0,
    },
    solutionSteps: stringArray(value.solutionSteps, 50),
    ranges: [],
  };
}

function validateExchangeQuestion(raw: unknown): Record<string, unknown> {
  if (!isRecord(raw)) throw new QuestionExchangeError('invalid');
  const type = text(raw.type, 40) as QuestionType | null;
  if (!type || !QUESTION_TYPES.includes(type)) throw new QuestionExchangeError('invalid');
  const prompt = text(raw.prompt);
  const difficulty = text(raw.difficulty, 20);
  if (!prompt || !difficulty || !['easy', 'medium', 'hard'].includes(difficulty)) {
    throw new QuestionExchangeError('invalid');
  }
  const source = parseSource(raw.source);
  return {
    type,
    prompt,
    difficulty,
    source,
    topics: stringArray(raw.topics, 20).map((topic) => topic.slice(0, 60)),
    marks: finite(raw.marks) ?? 1,
    options: parseOptions(raw.options),
    correctOptionId: typeof raw.correctOptionId === 'string' ? raw.correctOptionId : undefined,
    correctOptionIds: stringArray(raw.correctOptionIds, 100),
    answerBoolean: typeof raw.answerBoolean === 'boolean' ? raw.answerBoolean : undefined,
    blanks: parseBlanks(raw.blanks),
    pairs: parsePairs(raw.pairs),
    referenceAnswer:
      typeof raw.referenceAnswer === 'string' ? raw.referenceAnswer.slice(0, MAX_TEXT) : undefined,
    answerCriteria: stringArray(raw.answerCriteria, 50),
    numerical: parseNumerical(raw.numerical),
    explanation: typeof raw.explanation === 'string' ? raw.explanation.slice(0, MAX_TEXT) : undefined,
    gradingRules:
      typeof raw.gradingRules === 'string' ? raw.gradingRules.slice(0, MAX_TEXT) : undefined,
    rule: text(raw.rule, 200) ?? 'imported-v1',
    template: text(raw.template, 200) ?? 'imported-v1',
  };
}

/** Parses and structurally validates a JSON bank without executing any content. */
export function parseQuestionBankJson(rawJson: string): QuestionExchangeFile {
  if (rawJson.length > MAX_JSON_LENGTH) throw new QuestionExchangeError('too-large');
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    throw new QuestionExchangeError('unreadable');
  }
  if (!isRecord(parsed) || parsed.schema !== QUESTION_BANK_SCHEMA) {
    throw new QuestionExchangeError('invalid');
  }
  const version = finite(parsed.schemaVersion);
  if (version === null) throw new QuestionExchangeError('invalid');
  if (version > QUESTION_BANK_SCHEMA_VERSION) {
    throw new QuestionExchangeError('version', version);
  }
  if (!Array.isArray(parsed.questions)) throw new QuestionExchangeError('invalid');
  if (parsed.questions.length === 0) throw new QuestionExchangeError('empty');
  if (parsed.questions.length > MAX_IMPORT_QUESTIONS) throw new QuestionExchangeError('too-large');
  return {
    schema: QUESTION_BANK_SCHEMA,
    schemaVersion: version,
    exportedAt:
      typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    subjects: Array.isArray(parsed.subjects)
      ? parsed.subjects
          .filter(isRecord)
          .flatMap((subject) =>
            typeof subject.id === 'string' && typeof subject.name === 'string'
              ? [{ id: subject.id, name: subject.name }]
              : [],
          )
      : [],
    documents: Array.isArray(parsed.documents)
      ? parsed.documents
          .filter(isRecord)
          .flatMap((document) =>
            typeof document.id === 'string' &&
            typeof document.name === 'string' &&
            typeof document.subjectId === 'string'
              ? [{ id: document.id, name: document.name, subjectId: document.subjectId }]
              : [],
          )
      : [],
    questions: parsed.questions.map(validateExchangeQuestion),
  };
}

export interface ImportQuestionBankResult {
  imported: number;
  skipped: number;
  duplicates: number;
  file: QuestionExchangeFile;
}

/**
 * Imports into a chosen lecture. All source/document references are remapped to
 * that local lecture; imported questions start in Needs Review and never arrive
 * approved. Invalid or duplicate items are skipped, not partially written.
 */
export async function importQuestionBank(
  file: QuestionExchangeFile,
  targetDocumentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<ImportQuestionBankResult> {
  const document = await database.documents.get(targetDocumentId);
  if (!document) throw new QuestionExchangeError('invalid');
  const existing = await database.questions.where('documentId').equals(targetDocumentId).toArray();
  const known = new Set(existing.map((question) => question.fingerprint));
  const imported: Question[] = [];
  let skipped = 0;
  let duplicates = 0;
  const now = Date.now();

  for (const raw of file.questions) {
    const optionMap = new Map<string, string>();
    const options = (raw.options as QuestionOption[] | undefined)?.map((option) => {
      const id = newId();
      optionMap.set(option.id, id);
      return { id, text: option.text };
    });
    const correctOptionId =
      typeof raw.correctOptionId === 'string'
        ? optionMap.get(raw.correctOptionId)
        : undefined;
    const correctOptionIds = Array.isArray(raw.correctOptionIds)
      ? (raw.correctOptionIds as string[]).flatMap((id) => {
          const mapped = optionMap.get(id);
          return mapped ? [mapped] : [];
        })
      : [];
    const blanks = Array.isArray(raw.blanks)
      ? (raw.blanks as QuestionBlank[]).map((blank) => ({ ...blank, id: newId() }))
      : [];
    const pairs = Array.isArray(raw.pairs)
      ? (raw.pairs as QuestionMatchPair[]).map((pair) => ({ ...pair, id: newId() }))
      : [];
    const source = raw.source as QuestionSource;
    const question: Question = {
      id: newId(),
      documentId: document.id,
      subjectId: document.subjectId,
      type: raw.type as QuestionType,
      origin: 'imported',
      topics: raw.topics as string[],
      marks: raw.marks as number,
      status: 'needs-review',
      difficulty: raw.difficulty as Question['difficulty'],
      prompt: raw.prompt as string,
      answerReference: '',
      source: {
        ...source,
        documentId: document.id,
        subjectId: document.subjectId,
        ...(source.sectionTitle ? { sectionTitle: source.sectionTitle } : {}),
      },
      rule: raw.rule as string,
      template: raw.template as string,
      validation: { status: 'valid', issues: [], checkedAt: now },
      fingerprint: '',
      createdAt: now,
      updatedAt: now,
    };
    if (options) question.options = options;
    if (correctOptionId) question.correctOptionId = correctOptionId;
    if (correctOptionIds.length > 0) question.correctOptionIds = correctOptionIds;
    if (typeof raw.answerBoolean === 'boolean') question.answerBoolean = raw.answerBoolean;
    if (blanks.length > 0) question.blanks = blanks;
    if (pairs.length > 0) question.pairs = pairs;
    if (typeof raw.referenceAnswer === 'string') question.referenceAnswer = raw.referenceAnswer;
    if (Array.isArray(raw.answerCriteria)) question.answerCriteria = raw.answerCriteria as string[];
    if (raw.numerical) question.numerical = raw.numerical as QuestionNumerical;
    if (typeof raw.explanation === 'string') question.explanation = raw.explanation;
    if (typeof raw.gradingRules === 'string') question.gradingRules = raw.gradingRules;

    question.answerReference = deriveAnswerReference(question);
    question.validation = validateQuestion(question, now);
    if (question.validation.status === 'invalid') {
      skipped += 1;
      continue;
    }
    question.fingerprint = questionFingerprint(question);
    if (known.has(question.fingerprint)) {
      duplicates += 1;
      continue;
    }
    known.add(question.fingerprint);
    imported.push(question);
  }

  if (imported.length > 0) {
    await database.questions.bulkPut(imported);
  }
  return { imported: imported.length, skipped, duplicates, file };
}
