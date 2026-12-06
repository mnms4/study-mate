import type {
  DocumentBookmark,
  DocumentMeta,
  ExamConfig,
  ExamDifficultyPreference,
  ExamGenerationSummary,
  ExamRecord,
  ExtractedItem,
  FormulaEntry,
  Question,
  QuestionDifficulty,
  QuestionType,
  StudySection,
  Subject,
} from '@/types';
import { ensureDocumentStructure } from '@/services/storage/analysis';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { listDocumentItems, listDocumentSections } from '@/services/storage/intelligence';
import { createExam, ExamError } from '@/services/storage/exams';
import {
  collectDefinitionPairs,
  generateQuestions,
  type SubjectTerm,
} from '@/services/questions/generate';
import { validateQuestion } from '@/services/questions/validate';

/** Formats the deterministic generator can produce from extracted content. */
export const EXAM_GENERATABLE_TYPES: readonly QuestionType[] = [
  'mcq',
  'true-false',
  'fill-blank',
  'definition',
  'matching',
  'short-answer',
  'numerical',
];

const DIFFICULTIES: readonly QuestionDifficulty[] = ['easy', 'medium', 'hard'];

export type ExamSourceStatus = 'ready' | 'empty' | 'unsupported' | 'error';

export interface ExamSourceSummary {
  documentId: string;
  documentName: string;
  status: ExamSourceStatus;
  questionCount: number;
}

export interface ExamGenerationSettings {
  questionCount: number;
  difficulty: ExamDifficultyPreference;
  types: QuestionType[];
  durationMinutes: number;
}

export interface ExamGenerationRequest extends ExamGenerationSettings {
  subjectId: string;
  /** Empty or omitted means every lecture in the subject. */
  documentIds?: readonly string[];
  title?: string;
}

export type ExamGenerationStage = 'reading' | 'generating' | 'validating' | 'assembling';

export interface ExamGenerationProgress {
  stage: ExamGenerationStage;
  documentName?: string;
  index?: number;
  total?: number;
}

export interface ExamGenerationResult {
  exam: ExamRecord;
  subjectName: string;
  requestedCount: number;
  actualCount: number;
  shortfall: number;
  /** `insufficient-content` when the sources could not support the request. */
  shortfallReason: 'insufficient-content' | null;
  sources: ExamSourceSummary[];
  typeCounts: Partial<Record<QuestionType, number>>;
  difficultyCounts: Record<QuestionDifficulty, number>;
  reusedCount: number;
  newlyGeneratedCount: number;
  rejectedCount: number;
}

export type ExamGenerationErrorCode =
  | 'no-subject'
  | 'no-sources'
  | 'no-content'
  | 'invalid-settings';

export class ExamGenerationError extends Error {
  readonly code: ExamGenerationErrorCode;
  readonly sources: ExamSourceSummary[];

  constructor(code: ExamGenerationErrorCode, sources: ExamSourceSummary[] = []) {
    super(code);
    this.name = 'ExamGenerationError';
    this.code = code;
    this.sources = sources;
  }
}

interface SourceContext {
  document: DocumentMeta;
  status: ExamSourceStatus;
  sections: StudySection[];
  items: ExtractedItem[];
  formulas: FormulaEntry[];
  passages: DocumentBookmark[];
  haystack: string;
  detail?: string;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function normalizeSettings(request: ExamGenerationRequest): ExamGenerationSettings {
  const requestedTypes = (request.types ?? []).filter((type): type is QuestionType =>
    EXAM_GENERATABLE_TYPES.includes(type),
  );
  return {
    questionCount: clamp(request.questionCount, 1, 100),
    difficulty: ['easy', 'medium', 'hard', 'mixed'].includes(request.difficulty)
      ? request.difficulty
      : 'mixed',
    types: requestedTypes.length > 0 ? [...new Set(requestedTypes)] : [...EXAM_GENERATABLE_TYPES],
    durationMinutes: clamp(request.durationMinutes, 1, 600),
  };
}

/** Punctuation-free, case-folded text used only for source verification. */
function normalizeForSource(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u0655\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function buildHaystack(
  sections: readonly StudySection[],
  items: readonly ExtractedItem[],
  formulas: readonly FormulaEntry[],
  passages: readonly DocumentBookmark[],
): string {
  const parts = [
    ...sections.map((section) => `${section.title}\n${section.text}`),
    ...items.map((item) => item.text),
    ...formulas.map((formula) => `${formula.formula}\n${formula.originalFormula ?? ''}`),
    ...passages.map((passage) => passage.text),
  ];
  return normalizeForSource(parts.join('\n'));
}

async function loadSource(
  document: DocumentMeta,
  database: StudyMateDatabase,
): Promise<SourceContext> {
  const base: SourceContext = {
    document,
    status: 'error',
    sections: [],
    items: [],
    formulas: [],
    passages: [],
    haystack: '',
  };
  try {
    const structure = await ensureDocumentStructure(document.id, database);
    if (structure.status !== 'ready') {
      return {
        ...base,
        status: structure.status,
        detail: structure.error,
      };
    }
    const [sections, items, passages, formulas] = await Promise.all([
      listDocumentSections(document.id, database),
      listDocumentItems(document.id, database),
      database.documentBookmarks.where('documentId').equals(document.id).toArray(),
      database.formulaEntries.where('documentId').equals(document.id).toArray(),
    ]);
    if (sections.length === 0) {
      return { ...base, status: 'empty' };
    }
    return {
      ...base,
      status: 'ready',
      sections,
      items,
      formulas,
      passages,
      haystack: buildHaystack(sections, items, formulas, passages),
    };
  } catch (error) {
    return {
      ...base,
      status: 'error',
      detail: error instanceof Error ? error.message : undefined,
    };
  }
}

function subjectTermsFromContexts(contexts: readonly SourceContext[]): SubjectTerm[] {
  const terms: SubjectTerm[] = [];
  for (const context of contexts) {
    for (const item of context.items) {
      if (item.type === 'scientific-term' || item.type === 'abbreviation') {
        terms.push({ term: item.text, category: item.type });
      }
    }
    for (const definition of collectDefinitionPairs(context.items)) {
      terms.push({ term: definition.term, category: 'definition' });
    }
  }
  return terms;
}

function quotedStatement(prompt: string): string | null {
  const match = prompt.match(/[«“"]([\s\S]*?)[»”"]/u);
  const value = match?.[1]?.trim();
  return value ? value : null;
}

function recomputeNumerical(question: Question): boolean {
  const numerical = question.numerical;
  if (!numerical) return false;
  const match = numerical.formula.match(
    /([A-Za-z][A-Za-z0-9_]*)\s*=\s*([A-Za-z][A-Za-z0-9_]*)\s*([*/])\s*([A-Za-z][A-Za-z0-9_]*)/u,
  );
  if (!match?.[1] || !match[2] || !match[3] || !match[4]) return false;
  const operator = match[3];
  const numerator = numerical.given.find((entry) => entry.symbol === match[2]);
  const denominator = numerical.given.find((entry) => entry.symbol === match[4]);
  if (!numerator || !denominator) return false;
  const value =
    operator === '/' ? numerator.value / denominator.value : numerator.value * denominator.value;
  if (!Number.isFinite(value)) return false;
  const expected = numerical.answer.value;
  if (!Number.isFinite(expected)) return false;
  return Math.abs(value - expected) <= Math.max(0.01, Math.abs(value) * 1e-6);
}

function promptIsWellFormed(question: Question): boolean {
  const prompt = question.prompt.trim();
  if (prompt.length < 8 || prompt.length > 1200) return false;
  if (!/\p{L}/u.test(prompt)) return false;
  if (/\b(undefined|null|NaN)\b/u.test(prompt)) return false;
  if (question.type !== 'fill-blank' && prompt.includes('{{')) return false;
  if (question.type === 'fill-blank' && !prompt.includes('{{')) return false;
  return true;
}

/**
 * Automatic replacement for manual approval: structural validation plus a
 * check that the stored answer really is supported by the selected source.
 */
export function verifyQuestionAgainstSource(
  question: Question,
  contexts: ReadonlyMap<string, SourceContext>,
): boolean {
  if (!promptIsWellFormed(question)) return false;
  if (validateQuestion(question).status !== 'valid') return false;
  if (question.origin === 'manual') return false;
  if (!question.source.passage.trim()) return false;

  const context = contexts.get(question.source.documentId);
  if (!context || context.status !== 'ready') return false;
  if (question.source.subjectId !== context.document.subjectId) return false;

  const passageText = question.source.passage;
  const segments = passageText
    .split(/\n+/u)
    .map(normalizeForSource)
    .filter((segment) => segment.length > 0);
  if (segments.length === 0) return false;
  const meaningful = segments.filter((segment) => segment.length >= 8);
  const required = meaningful.length > 0 ? meaningful : segments;
  if (!required.every((segment) => context.haystack.includes(segment))) return false;

  const normalizedPassage = normalizeForSource(passageText);
  if (!normalizedPassage) return false;

  switch (question.type) {
    case 'mcq': {
      const options = question.options ?? [];
      const correct = options.find((option) => option.id === question.correctOptionId);
      if (!correct) return false;
      const answer = normalizeForSource(correct.text);
      if (!answer || !normalizedPassage.includes(answer)) return false;
      return options.every((option) => {
        if (option.id === correct.id) return true;
        const distractor = normalizeForSource(option.text);
        return distractor.length === 0 || !normalizedPassage.includes(distractor);
      });
    }
    case 'multiple-answer': {
      const ids = new Set(question.correctOptionIds ?? []);
      const correct = (question.options ?? []).filter((option) => ids.has(option.id));
      return (
        correct.length >= 2 &&
        correct.every((option) => normalizedPassage.includes(normalizeForSource(option.text)))
      );
    }
    case 'true-false': {
      if (typeof question.answerBoolean !== 'boolean') return false;
      const statement = quotedStatement(question.prompt);
      if (!statement) return false;
      const normalizedStatement = normalizeForSource(statement);
      if (question.answerBoolean) {
        return (
          normalizedStatement.length > 0 &&
          (normalizedPassage.includes(normalizedStatement) ||
            normalizedStatement.includes(normalizedPassage))
        );
      }
      return (
        normalizedStatement !== normalizedPassage &&
        Boolean(question.explanation?.toLowerCase().includes('substitutes'))
      );
    }
    case 'fill-blank': {
      const blanks = question.blanks ?? [];
      return (
        blanks.length > 0 &&
        blanks.every((blank) => {
          const answer = normalizeForSource(blank.answer);
          return answer.length > 0 && normalizedPassage.includes(answer);
        })
      );
    }
    case 'definition':
    case 'short-answer':
    case 'essay': {
      const reference = normalizeForSource(question.referenceAnswer ?? '');
      if (!reference) return false;
      if (question.answerCriteria && question.answerCriteria.length > 0) {
        return question.answerCriteria.every((criterion) =>
          context.haystack.includes(normalizeForSource(criterion)),
        );
      }
      return context.haystack.includes(reference);
    }
    case 'matching': {
      const pairs = question.pairs ?? [];
      return (
        pairs.length >= 3 &&
        pairs.every(
          (pair) =>
            context.haystack.includes(normalizeForSource(pair.left)) &&
            context.haystack.includes(normalizeForSource(pair.right)),
        )
      );
    }
    case 'numerical': {
      const numerical = question.numerical;
      if (!numerical) return false;
      return (
        context.haystack.includes(normalizeForSource(numerical.formula)) &&
        recomputeNumerical(question)
      );
    }
    default:
      return false;
  }
}

function stableQuestionOrder(questions: readonly Question[]): Question[] {
  return [...questions].sort((a, b) => {
    const promptOrder = a.prompt.localeCompare(b.prompt);
    if (promptOrder !== 0) return promptOrder;
    return a.type.localeCompare(b.type);
  });
}

/** Round-robin across lectures, then across question types, for real coverage. */
function interleaveByDocument(questions: readonly Question[]): Question[] {
  const groups = new Map<string, Question[]>();
  for (const question of stableQuestionOrder(questions)) {
    const list = groups.get(question.documentId) ?? [];
    list.push(question);
    groups.set(question.documentId, list);
  }
  const queues = [...groups.values()];
  const result: Question[] = [];
  let index = 0;
  while (result.length < questions.length) {
    let added = false;
    for (const queue of queues) {
      const next = queue[index];
      if (next) {
        result.push(next);
        added = true;
      }
    }
    if (!added) break;
    index += 1;
  }
  return result;
}

function pickDiverse(
  pool: readonly Question[],
  limit: number,
  types: readonly QuestionType[],
): Question[] {
  if (limit <= 0 || pool.length === 0) return [];
  const buckets = new Map<QuestionType, Question[]>();
  for (const type of types) buckets.set(type, []);
  for (const question of pool) {
    buckets.get(question.type)?.push(question);
  }
  const queues = types
    .map((type) => interleaveByDocument(buckets.get(type) ?? []))
    .filter((queue) => queue.length > 0);
  const offsets = queues.map(() => 0);
  const picked: Question[] = [];
  while (picked.length < limit) {
    let added = false;
    for (let queueIndex = 0; queueIndex < queues.length; queueIndex += 1) {
      const queue = queues[queueIndex]!;
      const offset = offsets[queueIndex]!;
      const next = queue[offset];
      if (!next) continue;
      offsets[queueIndex] = offset + 1;
      picked.push(next);
      added = true;
      if (picked.length >= limit) break;
    }
    if (!added) break;
  }
  return picked;
}

function selectCandidates(
  pool: readonly Question[],
  settings: ExamGenerationSettings,
): Question[] {
  const types = settings.types;
  if (settings.difficulty !== 'mixed') {
    const preferred = pickDiverse(
      pool.filter((question) => question.difficulty === settings.difficulty),
      settings.questionCount,
      types,
    );
    if (preferred.length >= settings.questionCount) return preferred;
    const chosen = new Set(preferred.map((question) => question.id));
    preferred.push(
      ...pickDiverse(
        pool.filter((question) => !chosen.has(question.id)),
        settings.questionCount - preferred.length,
        types,
      ),
    );
    return preferred;
  }

  const count = settings.questionCount;
  const base = Math.floor(count / 3);
  const remainder = count % 3;
  const targets: Record<QuestionDifficulty, number> = {
    easy: base + (remainder > 0 ? 1 : 0),
    medium: base + (remainder > 1 ? 1 : 0),
    hard: base,
  };
  const selected: Question[] = [];
  const chosen = new Set<string>();
  for (const difficulty of DIFFICULTIES) {
    const picked = pickDiverse(
      pool.filter(
        (question) => question.difficulty === difficulty && !chosen.has(question.id),
      ),
      targets[difficulty],
      types,
    );
    for (const question of picked) {
      selected.push(question);
      chosen.add(question.id);
    }
  }
  if (selected.length < count) {
    selected.push(
      ...pickDiverse(
        pool.filter((question) => !chosen.has(question.id)),
        count - selected.length,
        types,
      ),
    );
  }
  return selected.slice(0, count);
}

function countTypes(questions: readonly Question[]): Partial<Record<QuestionType, number>> {
  const counts: Partial<Record<QuestionType, number>> = {};
  for (const question of questions) {
    counts[question.type] = (counts[question.type] ?? 0) + 1;
  }
  return counts;
}

function countDifficulties(questions: readonly Question[]): Record<QuestionDifficulty, number> {
  const counts: Record<QuestionDifficulty, number> = { easy: 0, medium: 0, hard: 0 };
  for (const question of questions) {
    counts[question.difficulty] += 1;
  }
  return counts;
}

function isReusable(question: Question): boolean {
  if (question.status === 'approved') return true;
  return (
    question.origin !== 'manual' &&
    question.status === 'draft' &&
    question.validation.status === 'valid' &&
    !question.reportedAmbiguous
  );
}

/**
 * Prepares a complete exam from the selected lectures:
 * read content → generate → validate against sources → remove duplicates →
 * select with difficulty/type coverage → freeze the exam.
 *
 * No approval step is involved. Questions are stored in the local bank as
 * drafts so they keep their source references and remain inspectable.
 */
export async function generateExam(
  request: ExamGenerationRequest,
  database: StudyMateDatabase = getDatabase(),
  onProgress: (progress: ExamGenerationProgress) => void = () => {},
): Promise<ExamGenerationResult> {
  const settings = normalizeSettings(request);
  if (settings.questionCount < 1) throw new ExamGenerationError('invalid-settings');

  const subject: Subject | undefined = await database.subjects.get(request.subjectId);
  if (!subject) throw new ExamGenerationError('no-subject');

  const subjectDocuments = await database.documents
    .where('subjectId')
    .equals(subject.id)
    .toArray();
  const allowedIds =
    request.documentIds && request.documentIds.length > 0
      ? new Set(request.documentIds)
      : new Set(subjectDocuments.map((document) => document.id));
  const documents = subjectDocuments
    .filter((document) => allowedIds.has(document.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (documents.length === 0) throw new ExamGenerationError('no-sources');

  const contexts = new Map<string, SourceContext>();
  for (let index = 0; index < documents.length; index += 1) {
    const document = documents[index]!;
    onProgress({
      stage: 'reading',
      documentName: document.name,
      index: index + 1,
      total: documents.length,
    });
    contexts.set(document.id, await loadSource(document, database));
  }

  const readyContexts = [...contexts.values()].filter((context) => context.status === 'ready');
  if (readyContexts.length === 0) {
    throw new ExamGenerationError(
      'no-content',
      documents.map((document) => ({
        documentId: document.id,
        documentName: document.name,
        status: contexts.get(document.id)?.status ?? 'error',
        questionCount: 0,
      })),
    );
  }

  const sharedTerms = subjectTermsFromContexts(readyContexts);
  const rejectedSources: ExamSourceSummary[] = [];
  const generated: Question[] = [];
  for (const context of readyContexts) {
    onProgress({
      stage: 'generating',
      documentName: context.document.name,
      index: readyContexts.indexOf(context) + 1,
      total: readyContexts.length,
    });
    try {
      generated.push(
        ...generateQuestions(
          {
            documentId: context.document.id,
            subjectId: subject.id,
            sections: context.sections,
            items: context.items,
            formulas: context.formulas,
            passages: context.passages,
            subjectTerms: sharedTerms,
          },
          { density: 'exam' },
        ),
      );
    } catch {
      rejectedSources.push({
        documentId: context.document.id,
        documentName: context.document.name,
        status: 'error',
        questionCount: 0,
      });
    }
  }

  onProgress({ stage: 'validating' });
  const existing = await database.questions
    .where('documentId')
    .anyOf(readyContexts.map((context) => context.document.id))
    .toArray();
  const existingFingerprints = new Set(existing.map((question) => question.fingerprint));

  const pool = new Map<string, Question>();
  let rejectedCount = 0;
  const consider = (question: Question) => {
    if (pool.has(question.fingerprint)) return;
    if (!verifyQuestionAgainstSource(question, contexts)) {
      rejectedCount += 1;
      return;
    }
    pool.set(question.fingerprint, question);
  };

  for (const question of existing) {
    if (isReusable(question)) consider(question);
  }
  for (const question of generated) {
    consider(question);
  }

  const fresh = [...pool.values()].filter(
    (question) => !existingFingerprints.has(question.fingerprint),
  );
  if (fresh.length > 0) {
    await database.questions.bulkPut(
      fresh.map((question) => ({
        ...question,
        status: 'draft' as const,
        validation: validateQuestion(question),
      })),
    );
  }

  onProgress({ stage: 'assembling' });
  const selected = selectCandidates([...pool.values()], settings);
  if (selected.length === 0) {
    throw new ExamGenerationError(
      'no-content',
      documents.map((document) => {
        const context = contexts.get(document.id);
        const official = rejectedSources.find((entry) => entry.documentId === document.id);
        return {
          documentId: document.id,
          documentName: document.name,
          status: official?.status ?? context?.status ?? 'error',
          questionCount: 0,
        };
      }),
    );
  }

  const reusedCount = selected.filter((question) => existingFingerprints.has(question.fingerprint))
    .length;
  const newlyGeneratedCount = selected.length - reusedCount;

  const difficultyCounts = countDifficulties(selected);
  const config: ExamConfig = {
    subjectIds: [subject.id],
    documentIds: documents.map((document) => document.id),
    topics: [],
    types: [...settings.types],
    difficultyCounts,
    durationMinutes: settings.durationMinutes,
    marksPerQuestion: 1,
    randomizeQuestions: true,
    randomizeOptions: true,
  };

  const coverage = documents.map((document) => ({
    documentId: document.id,
    documentName: document.name,
    questionCount: selected.filter((question) => question.documentId === document.id).length,
  }));
  const sources: ExamSourceSummary[] = documents.map((document) => {
    const context = contexts.get(document.id);
    const official = rejectedSources.find((entry) => entry.documentId === document.id);
    return {
      documentId: document.id,
      documentName: document.name,
      status: official?.status ?? context?.status ?? 'error',
      questionCount: coverage.find((entry) => entry.documentId === document.id)?.questionCount ?? 0,
    };
  });

  const title = request.title?.trim() || subject.name;
  const generation: ExamGenerationSummary = {
    subjectId: subject.id,
    subjectName: subject.name,
    documentIds: documents.map((document) => document.id),
    documentNames: documents.map((document) => document.name),
    requestedCount: settings.questionCount,
    actualCount: selected.length,
    difficulty: settings.difficulty,
    types: [...settings.types],
    reusedCount,
    newlyGeneratedCount,
    rejectedCount,
    coverage,
    createdAt: Date.now(),
  };

  let exam: ExamRecord;
  try {
    exam = await createExam(
      {
        title,
        config,
        candidates: selected,
        generation,
      },
      database,
    );
  } catch (error) {
    if (error instanceof ExamError && error.code === 'empty') {
      throw new ExamGenerationError('no-content', sources);
    }
    throw error;
  }

  return {
    exam,
    subjectName: subject.name,
    requestedCount: settings.questionCount,
    actualCount: selected.length,
    shortfall: Math.max(0, settings.questionCount - selected.length),
    shortfallReason: selected.length < settings.questionCount ? 'insufficient-content' : null,
    sources,
    typeCounts: countTypes(selected),
    difficultyCounts,
    reusedCount,
    newlyGeneratedCount,
    rejectedCount,
  };
}
