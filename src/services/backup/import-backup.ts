import JSZip from 'jszip';
import type {
  ActivityEntry,
  ActivityType,
  DocumentBookmark,
  DocumentContent,
  DocumentKind,
  DocumentMeta,
  ExamAnswer,
  ExamAttempt,
  ExamConfig,
  ExamGenerationSummary,
  ExamQuestionSnapshot,
  ExamRecord,
  ExamResult,
  ExamTemplate,
  Flashcard,
  FlashcardDeck,
  FlashcardRating,
  FlashcardReview,
  FlashcardSchedule,
  FormulaEntry,
  FormulaVariable,
  Locale,
  ManualReview,
  NoteComment,
  NoteHighlight,
  NoteKind,
  NoteSectionKind,
  Question,
  QuestionBlank,
  QuestionMatchPair,
  QuestionNumerical,
  QuestionOption,
  QuestionOrigin,
  QuestionReport,
  QuestionResult,
  QuestionRubric,
  QuestionSource,
  QuestionSourceType,
  QuestionStatus,
  QuestionType,
  RubricCriterion,
  StudyNoteEntry,
  StudyNoteSection,
  StudyTable,
  StudyTask,
  Subject,
  ThemePreference,
  TopicPerformance,
} from '@/types';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  type BackupManifest,
  type BackupPreferences,
} from './format';
import { deriveAnswerReference } from '@/services/questions/answers';
import { questionFingerprint, validateQuestion } from '@/services/questions/validate';

export type BackupErrorCode = 'unreadable' | 'invalid' | 'version' | 'empty';

export class BackupError extends Error {
  readonly code: BackupErrorCode;
  readonly version?: number;

  constructor(code: BackupErrorCode, version?: number) {
    super(code);
    this.name = 'BackupError';
    this.code = code;
    this.version = version;
  }
}

export interface ParsedBackupDocument {
  meta: DocumentMeta;
  blob: Blob | null;
}

export interface ParsedBackup {
  manifest: BackupManifest;
  subjects: Subject[];
  documents: ParsedBackupDocument[];
  contents: DocumentContent[];
  bookmarks: DocumentBookmark[];
  noteSections: StudyNoteSection[];
  noteEntries: StudyNoteEntry[];
  noteComments: NoteComment[];
  noteHighlights: NoteHighlight[];
  formulas: FormulaEntry[];
  questions: Question[];
  questionReports: QuestionReport[];
  exams: ExamRecord[];
  examTemplates: ExamTemplate[];
  examAttempts: ExamAttempt[];
  flashcardDecks: FlashcardDeck[];
  flashcards: Flashcard[];
  flashcardReviews: FlashcardReview[];
  studyTasks: StudyTask[];
  activity: ActivityEntry[];
}

type UnknownRecord = Record<string, unknown>;

const KINDS: readonly DocumentKind[] = ['pdf', 'docx', 'pptx', 'txt', 'md', 'unsupported'];
const STATUSES: readonly DocumentContent['status'][] = ['ready', 'empty', 'unsupported', 'error'];
const ACTIVITY_TYPES: readonly ActivityType[] = [
  'subject.created',
  'subject.updated',
  'subject.deleted',
  'subject.viewed',
  'document.added',
  'document.renamed',
  'document.deleted',
  'document.viewed',
  'library.exported',
  'library.imported',
  'library.cleared',
];
const THEMES: readonly ThemePreference[] = ['light', 'dark', 'system'];
const LOCALES: readonly Locale[] = ['en', 'ar'];
const NOTE_SECTION_KINDS: readonly NoteSectionKind[] = [
  'outline',
  'key-terms',
  'definitions',
  'equations',
  'units',
  'procedures',
  'lists',
  'tables',
  'passages',
  'personal',
];
const QUESTION_TYPES: readonly QuestionType[] = [
  'mcq',
  'true-false',
  'fill-blank',
  'definition',
  'matching',
  'short-answer',
  'numerical',
  'multiple-answer',
  'essay',
];
const QUESTION_STATUSES: readonly QuestionStatus[] = [
  'draft',
  'needs-review',
  'approved',
  'rejected',
];
const QUESTION_DIFFICULTIES: readonly Question['difficulty'][] = ['easy', 'medium', 'hard'];
const QUESTION_SOURCE_TYPES: readonly QuestionSourceType[] = [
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

const NOTE_KINDS: readonly NoteKind[] = [
  'heading',
  'key-term',
  'definition',
  'equation',
  'formula',
  'unit',
  'procedure',
  'list',
  'table',
  'passage',
  'personal',
];

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toSubject(raw: unknown): Subject | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const name = asString(raw.name);
  if (!id || !name) return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  const updatedAt = asNumber(raw.updatedAt) ?? createdAt;
  const subject: Subject = { id, name, createdAt, updatedAt };
  const description = asString(raw.description);
  if (description) subject.description = description;
  const courseCode = asString(raw.courseCode);
  if (courseCode) subject.courseCode = courseCode;
  const lastAccessedAt = asNumber(raw.lastAccessedAt);
  if (lastAccessedAt !== null) subject.lastAccessedAt = lastAccessedAt;
  return subject;
}

function toDocumentMeta(raw: unknown): DocumentMeta | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const subjectId = asString(raw.subjectId);
  const name = asString(raw.name);
  const kind = asString(raw.kind) as DocumentKind | null;
  if (!id || !subjectId || !name || !kind || !KINDS.includes(kind)) return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  const updatedAt = asNumber(raw.updatedAt) ?? createdAt;
  const fileName = asString(raw.fileName) ?? name;
  const meta: DocumentMeta = {
    id,
    subjectId,
    name,
    fileName,
    mimeType: asString(raw.mimeType) ?? 'application/octet-stream',
    kind,
    size: asNumber(raw.size) ?? 0,
    createdAt,
    updatedAt,
  };
  const lastAccessedAt = asNumber(raw.lastAccessedAt);
  if (lastAccessedAt !== null) meta.lastAccessedAt = lastAccessedAt;
  return meta;
}

function toContent(raw: unknown): DocumentContent | null {
  if (!isRecord(raw)) return null;
  const documentId = asString(raw.documentId);
  const kind = asString(raw.kind) as DocumentKind | null;
  const status = asString(raw.status) as DocumentContent['status'] | null;
  if (!documentId || !kind || !KINDS.includes(kind) || !status || !STATUSES.includes(status)) {
    return null;
  }
  const content: DocumentContent = {
    documentId,
    kind,
    status,
    text: typeof raw.text === 'string' ? raw.text : '',
    extractedAt: asNumber(raw.extractedAt) ?? Date.now(),
    engine: asString(raw.engine) ?? 'restored',
  };
  const pageCount = asNumber(raw.pageCount);
  if (pageCount !== null) content.pageCount = pageCount;
  if (raw.noTextLayer === true) content.noTextLayer = true;
  const error = asString(raw.error);
  if (error) content.error = error;
  return content;
}

function toBookmark(raw: unknown): DocumentBookmark | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const documentId = asString(raw.documentId);
  const subjectId = asString(raw.subjectId);
  const sectionId = asString(raw.sectionId);
  const sectionTitle = asString(raw.sectionTitle);
  if (!id || !documentId || !subjectId || !sectionId || !sectionTitle) return null;
  const bookmark: DocumentBookmark = {
    id,
    documentId,
    subjectId,
    sectionId,
    sectionIndex: asNumber(raw.sectionIndex) ?? 0,
    sectionTitle,
    text: typeof raw.text === 'string' ? raw.text : '',
    createdAt: asNumber(raw.createdAt) ?? Date.now(),
  };
  const page = asNumber(raw.page);
  if (page !== null) bookmark.page = page;
  return bookmark;
}

function toNoteSection(raw: unknown): StudyNoteSection | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const documentId = asString(raw.documentId);
  const subjectId = asString(raw.subjectId);
  const kind = asString(raw.kind) as NoteSectionKind | null;
  const title = asString(raw.title);
  if (!id || !documentId || !subjectId || !kind || !title) return null;
  if (!NOTE_SECTION_KINDS.includes(kind)) return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  return {
    id,
    documentId,
    subjectId,
    kind,
    title,
    generated: raw.generated !== false,
    bookmarked: raw.bookmarked === true,
    order: asNumber(raw.order) ?? 0,
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
}

function toNoteTable(raw: unknown): StudyTable | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.rows)) return undefined;
  const rows: string[][] = [];
  for (const rowRaw of raw.rows) {
    if (!Array.isArray(rowRaw)) continue;
    const row = rowRaw.filter((cell): cell is string => typeof cell === 'string');
    if (row.length > 0) rows.push(row);
  }
  if (rows.length === 0) return undefined;
  return { rows, hasHeader: raw.hasHeader === true };
}

function toNoteEntry(raw: unknown): StudyNoteEntry | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const documentId = asString(raw.documentId);
  const subjectId = asString(raw.subjectId);
  const sectionId = asString(raw.sectionId);
  const kind = asString(raw.kind) as NoteKind | null;
  if (!id || !documentId || !subjectId || !sectionId || !kind) return null;
  if (!NOTE_KINDS.includes(kind)) return null;
  if (typeof raw.text !== 'string') return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  const entry: StudyNoteEntry = {
    id,
    documentId,
    subjectId,
    sectionId,
    kind,
    text: raw.text,
    generated: raw.generated !== false,
    order: asNumber(raw.order) ?? 0,
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
  const originalText = asString(raw.originalText);
  if (originalText) entry.originalText = originalText;
  const note = asString(raw.note);
  if (note) entry.note = note;
  if (Array.isArray(raw.items)) {
    const items = raw.items.filter((item): item is string => typeof item === 'string');
    if (items.length > 0) entry.items = items;
  }
  const table = toNoteTable(raw.table);
  if (table) entry.table = table;
  const sourceSectionId = asString(raw.sourceSectionId);
  if (sourceSectionId) entry.sourceSectionId = sourceSectionId;
  const sourceTitle = asString(raw.sourceTitle);
  if (sourceTitle) entry.sourceTitle = sourceTitle;
  const page = asNumber(raw.page);
  if (page !== null) entry.page = page;
  const level = asNumber(raw.level);
  if (level !== null) entry.level = level;
  const itemType = asString(raw.itemType) as StudyNoteEntry['itemType'];
  if (itemType) entry.itemType = itemType;
  return entry;
}

function toNoteComment(raw: unknown): NoteComment | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const documentId = asString(raw.documentId);
  const entryId = asString(raw.entryId);
  const body = asString(raw.body);
  if (!id || !documentId || !entryId || !body) return null;
  return { id, documentId, entryId, body, createdAt: asNumber(raw.createdAt) ?? Date.now() };
}

function toNoteHighlight(raw: unknown): NoteHighlight | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const documentId = asString(raw.documentId);
  const entryId = asString(raw.entryId);
  const start = asNumber(raw.start);
  const end = asNumber(raw.end);
  if (!id || !documentId || !entryId || start === null || end === null) return null;
  if (start < 0 || end <= start) return null;
  return {
    id,
    documentId,
    entryId,
    start,
    end,
    text: typeof raw.text === 'string' ? raw.text : '',
    createdAt: asNumber(raw.createdAt) ?? Date.now(),
  };
}

function toFormulaVariable(raw: unknown): FormulaVariable | null {
  if (!isRecord(raw)) return null;
  const symbol = asString(raw.symbol);
  if (!symbol) return null;
  return {
    symbol,
    meaning: typeof raw.meaning === 'string' ? raw.meaning : '',
    unit: typeof raw.unit === 'string' ? raw.unit : '',
    detected: raw.detected === true,
  };
}

function toFormulaEntry(raw: unknown): FormulaEntry | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const documentId = asString(raw.documentId);
  const subjectId = asString(raw.subjectId);
  const formula = asString(raw.formula);
  if (!id || !documentId || !subjectId || !formula) return null;
  const variables = Array.isArray(raw.variables)
    ? raw.variables
        .map(toFormulaVariable)
        .filter((variable): variable is FormulaVariable => variable !== null)
    : [];
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  const entry: FormulaEntry = {
    id,
    documentId,
    subjectId,
    formula,
    variables,
    explanation: typeof raw.explanation === 'string' ? raw.explanation : '',
    generated: raw.generated !== false,
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
  const originalFormula = asString(raw.originalFormula);
  if (originalFormula) entry.originalFormula = originalFormula;
  const sourceSectionId = asString(raw.sourceSectionId);
  if (sourceSectionId) entry.sourceSectionId = sourceSectionId;
  const sourceTitle = asString(raw.sourceTitle);
  if (sourceTitle) entry.sourceTitle = sourceTitle;
  const page = asNumber(raw.page);
  if (page !== null) entry.page = page;
  return entry;
}

function toQuestionSource(raw: unknown): QuestionSource | null {
  if (!isRecord(raw)) return null;
  const type = asString(raw.type) as QuestionSourceType | null;
  const documentId = asString(raw.documentId);
  const subjectId = asString(raw.subjectId);
  const passage = typeof raw.passage === 'string' ? raw.passage : '';
  if (
    !type ||
    !QUESTION_SOURCE_TYPES.includes(type) ||
    !documentId ||
    !subjectId ||
    (!passage && type !== 'manual')
  ) {
    return null;
  }
  const source: QuestionSource = { type, documentId, subjectId, passage };
  const reference = asString(raw.reference);
  if (reference) source.reference = reference;
  const page = asNumber(raw.page);
  if (page !== null) source.page = page;
  const sectionId = asString(raw.sectionId);
  if (sectionId) source.sectionId = sectionId;
  const sectionTitle = asString(raw.sectionTitle);
  if (sectionTitle) source.sectionTitle = sectionTitle;
  const itemId = asString(raw.itemId);
  if (itemId) source.itemId = itemId;
  const itemType = asString(raw.itemType) as QuestionSource['itemType'];
  if (itemType) source.itemType = itemType;
  const term = asString(raw.term);
  if (term) source.term = term;
  const definition = asString(raw.definition);
  if (definition) source.definition = definition;
  return source;
}

function toQuestionOption(raw: unknown): QuestionOption | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const text = asString(raw.text);
  if (!id || !text) return null;
  return { id, text };
}

function toQuestionBlank(raw: unknown): QuestionBlank | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const answer = asString(raw.answer);
  if (!id || !answer) return null;
  const alternatives = Array.isArray(raw.alternatives)
    ? raw.alternatives.filter((value): value is string => typeof value === 'string')
    : [];
  return { id, answer, alternatives };
}

function toQuestionPair(raw: unknown): QuestionMatchPair | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const left = asString(raw.left);
  const right = asString(raw.right);
  if (!id || !left || !right) return null;
  return { id, left, right };
}

function toQuestionNumerical(raw: unknown): QuestionNumerical | null {
  if (!isRecord(raw)) return null;
  const formula = asString(raw.formula);
  const targetSymbol = asString(raw.targetSymbol);
  const targetMeaning = asString(raw.targetMeaning);
  const answerRaw = raw.answer;
  if (!formula || !targetSymbol || !targetMeaning || !isRecord(answerRaw)) return null;
  const value = asNumber(answerRaw.value);
  const unit = asString(answerRaw.unit);
  if (value === null || !unit) return null;
  const given = Array.isArray(raw.given)
    ? raw.given
        .map((entry): { symbol: string; meaning: string; value: number; unit: string } | null => {
          if (!isRecord(entry)) return null;
          const symbol = asString(entry.symbol);
          const meaning = asString(entry.meaning);
          const entryValue = asNumber(entry.value);
          const entryUnit = asString(entry.unit);
          if (!symbol || !meaning || entryValue === null || !entryUnit) return null;
          return { symbol, meaning, value: entryValue, unit: entryUnit };
        })
        .filter(
          (entry): entry is { symbol: string; meaning: string; value: number; unit: string } =>
            entry !== null,
        )
    : [];
  const solutionSteps = Array.isArray(raw.solutionSteps)
    ? raw.solutionSteps.filter((step): step is string => typeof step === 'string')
    : [];
  const ranges = Array.isArray(raw.ranges)
    ? raw.ranges
        .map((entry): { symbol: string; min: number; max: number; unit: string } | null => {
          if (!isRecord(entry)) return null;
          const symbol = asString(entry.symbol);
          const min = asNumber(entry.min);
          const max = asNumber(entry.max);
          const entryUnit = asString(entry.unit);
          if (!symbol || min === null || max === null || !entryUnit) return null;
          return { symbol, min, max, unit: entryUnit };
        })
        .filter(
          (entry): entry is { symbol: string; min: number; max: number; unit: string } =>
            entry !== null,
        )
    : [];
  return {
    formula,
    targetSymbol,
    targetMeaning,
    given,
    answer: { value, unit, tolerance: asNumber(answerRaw.tolerance) ?? 0 },
    solutionSteps,
    ranges,
  };
}

function toRubricCriterion(raw: unknown): RubricCriterion | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const label = asString(raw.label);
  if (!id || !label) return null;
  const keywords = Array.isArray(raw.keywords)
    ? raw.keywords.filter((keyword): keyword is string => typeof keyword === 'string')
    : [];
  return {
    id,
    label,
    keywords,
    required: raw.required === true,
    points: Math.max(0, asNumber(raw.points) ?? 0),
  };
}

function toQuestionRubric(raw: unknown): QuestionRubric | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.criteria)) return undefined;
  const criteria = raw.criteria
    .map(toRubricCriterion)
    .filter((criterion): criterion is RubricCriterion => criterion !== null);
  if (criteria.length === 0) return undefined;
  return {
    criteria,
    ...(asString(raw.note) ? { note: asString(raw.note)! } : {}),
  };
}

function toQuestion(raw: unknown): Question | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const documentId = asString(raw.documentId);
  const subjectId = asString(raw.subjectId);
  const type = asString(raw.type) as QuestionType | null;
  const status = asString(raw.status) as QuestionStatus | null;
  const difficulty = asString(raw.difficulty) as Question['difficulty'] | null;
  const prompt = asString(raw.prompt);
  const rule = asString(raw.rule);
  if (
    !id ||
    !documentId ||
    !subjectId ||
    !type ||
    !QUESTION_TYPES.includes(type) ||
    !status ||
    !QUESTION_STATUSES.includes(status) ||
    !difficulty ||
    !QUESTION_DIFFICULTIES.includes(difficulty) ||
    !prompt ||
    !rule
  ) {
    return null;
  }
  const source = toQuestionSource(raw.source);
  if (!source) return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  const origin = asString(raw.origin) as QuestionOrigin | null;
  const question: Question = {
    id,
    documentId,
    subjectId,
    type,
    origin:
      origin === 'manual' || origin === 'imported' || origin === 'generated'
        ? origin
        : 'generated',
    topics: Array.isArray(raw.topics)
      ? raw.topics.filter((topic): topic is string => typeof topic === 'string').slice(0, 20)
      : [],
    marks: asNumber(raw.marks) ?? 1,
    status,
    difficulty,
    prompt,
    source,
    rule,
    template: asString(raw.template) ?? rule,
    answerReference: '',
    validation: { status: 'valid', issues: [], checkedAt: createdAt },
    fingerprint: '',
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
  if (Array.isArray(raw.options)) {
    const options = raw.options
      .map(toQuestionOption)
      .filter((option): option is QuestionOption => option !== null);
    if (options.length > 0) question.options = options;
  }
  const correctOptionId = asString(raw.correctOptionId);
  if (correctOptionId) question.correctOptionId = correctOptionId;
  if (Array.isArray(raw.correctOptionIds)) {
    const correctOptionIds = raw.correctOptionIds.filter(
      (id): id is string => typeof id === 'string',
    );
    if (correctOptionIds.length > 0) question.correctOptionIds = correctOptionIds;
  }
  if (typeof raw.answerBoolean === 'boolean') question.answerBoolean = raw.answerBoolean;
  if (Array.isArray(raw.blanks)) {
    const blanks = raw.blanks
      .map(toQuestionBlank)
      .filter((blank): blank is QuestionBlank => blank !== null);
    if (blanks.length > 0) question.blanks = blanks;
  }
  if (Array.isArray(raw.pairs)) {
    const pairs = raw.pairs
      .map(toQuestionPair)
      .filter((pair): pair is QuestionMatchPair => pair !== null);
    if (pairs.length > 0) question.pairs = pairs;
  }
  const referenceAnswer = asString(raw.referenceAnswer);
  if (referenceAnswer) question.referenceAnswer = referenceAnswer;
  if (Array.isArray(raw.answerCriteria)) {
    const criteria = raw.answerCriteria.filter(
      (criterion): criterion is string => typeof criterion === 'string',
    );
    if (criteria.length > 0) question.answerCriteria = criteria;
  }
  const numerical = toQuestionNumerical(raw.numerical);
  if (numerical) question.numerical = numerical;
  const explanation = asString(raw.explanation);
  if (explanation) question.explanation = explanation;
  const gradingRules = asString(raw.gradingRules);
  if (gradingRules) question.gradingRules = gradingRules;
  const rubric = toQuestionRubric(raw.rubric);
  if (rubric) question.rubric = rubric;
  if (raw.reportedAmbiguous === true) question.reportedAmbiguous = true;
  const approvedAt = asNumber(raw.approvedAt);
  if (approvedAt !== null) question.approvedAt = approvedAt;

  question.answerReference = deriveAnswerReference(question);
  question.validation = validateQuestion(question, createdAt);
  question.fingerprint = questionFingerprint(question);
  if (question.status === 'approved' && question.validation.status === 'invalid') {
    question.status = 'needs-review';
    delete question.approvedAt;
  }
  return question;
}

function toQuestionReport(raw: unknown): QuestionReport | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const questionId = asString(raw.questionId);
  const documentId = asString(raw.documentId);
  const note = asString(raw.note);
  if (!id || !questionId || !documentId || !note) return null;
  return {
    id,
    questionId,
    documentId,
    note,
    createdAt: asNumber(raw.createdAt) ?? Date.now(),
  };
}

const EXAM_STATUSES: readonly ExamRecord['status'][] = ['ready', 'completed'];
const EXAM_DIFFICULTIES: readonly ExamGenerationSummary['difficulty'][] = [
  'easy',
  'medium',
  'hard',
  'mixed',
];

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function toExamConfig(raw: unknown): ExamConfig | null {
  if (!isRecord(raw)) return null;
  const durationMinutes = asNumber(raw.durationMinutes);
  const marksPerQuestion = asNumber(raw.marksPerQuestion);
  if (durationMinutes === null || marksPerQuestion === null) return null;
  const counts = isRecord(raw.difficultyCounts) ? raw.difficultyCounts : {};
  return {
    subjectIds: toStringArray(raw.subjectIds),
    documentIds: toStringArray(raw.documentIds),
    topics: toStringArray(raw.topics),
    types: toStringArray(raw.types).filter((type): type is QuestionType =>
      QUESTION_TYPES.includes(type as QuestionType),
    ),
    difficultyCounts: {
      easy: asNumber(counts.easy) ?? 0,
      medium: asNumber(counts.medium) ?? 0,
      hard: asNumber(counts.hard) ?? 0,
    },
    durationMinutes,
    marksPerQuestion,
    randomizeQuestions: raw.randomizeQuestions !== false,
    randomizeOptions: raw.randomizeOptions !== false,
  };
}

function toExamQuestion(raw: unknown): ExamQuestionSnapshot | null {
  if (!isRecord(raw)) return null;
  const questionId = asString(raw.questionId);
  const type = asString(raw.type) as QuestionType | null;
  const prompt = asString(raw.prompt);
  const difficulty = asString(raw.difficulty) as Question['difficulty'] | null;
  if (
    !questionId ||
    !type ||
    !QUESTION_TYPES.includes(type) ||
    !prompt ||
    !difficulty ||
    !QUESTION_DIFFICULTIES.includes(difficulty)
  ) {
    return null;
  }
  const source = toQuestionSource(raw.source);
  return {
    questionId,
    type,
    prompt,
    difficulty,
    marks: asNumber(raw.marks) ?? 1,
    answerReference: typeof raw.answerReference === 'string' ? raw.answerReference : '',
    topics: toStringArray(raw.topics),
    ...(asString(raw.subjectId) ? { subjectId: asString(raw.subjectId)! } : {}),
    subjectName: asString(raw.subjectName) ?? 'Unknown subject',
    ...(asString(raw.documentId) ? { documentId: asString(raw.documentId)! } : {}),
    documentName: asString(raw.documentName) ?? 'Unknown lecture',
    options: Array.isArray(raw.options)
      ? raw.options
          .map(toQuestionOption)
          .filter((option): option is QuestionOption => option !== null)
      : [],
    ...(asString(raw.correctOptionId) ? { correctOptionId: asString(raw.correctOptionId)! } : {}),
    ...(toStringArray(raw.correctOptionIds).length > 0
      ? { correctOptionIds: toStringArray(raw.correctOptionIds) }
      : {}),
    ...(typeof raw.answerBoolean === 'boolean' ? { answerBoolean: raw.answerBoolean } : {}),
    ...(Array.isArray(raw.blanks)
      ? {
          blanks: raw.blanks
            .map(toQuestionBlank)
            .filter((blank): blank is QuestionBlank => blank !== null),
        }
      : {}),
    ...(Array.isArray(raw.pairs)
      ? {
          pairs: raw.pairs
            .map(toQuestionPair)
            .filter((pair): pair is QuestionMatchPair => pair !== null),
        }
      : {}),
    ...(toQuestionNumerical(raw.numerical)
      ? { numerical: toQuestionNumerical(raw.numerical)! }
      : {}),
    ...(asString(raw.referenceAnswer) ? { referenceAnswer: asString(raw.referenceAnswer)! } : {}),
    ...(toStringArray(raw.answerCriteria).length > 0
      ? { answerCriteria: toStringArray(raw.answerCriteria) }
      : {}),
    ...(asString(raw.gradingRules) ? { gradingRules: asString(raw.gradingRules)! } : {}),
    ...(toQuestionRubric(raw.rubric) ? { rubric: toQuestionRubric(raw.rubric)! } : {}),
    ...(asString(raw.explanation) ? { explanation: asString(raw.explanation)! } : {}),
    ...(source ? { source } : {}),
  };
}

function toExamGeneration(raw: unknown): ExamGenerationSummary | null {
  if (!isRecord(raw)) return null;
  const subjectId = asString(raw.subjectId);
  const subjectName = asString(raw.subjectName);
  const difficulty = asString(raw.difficulty) as ExamGenerationSummary['difficulty'] | null;
  const requestedCount = asNumber(raw.requestedCount);
  const actualCount = asNumber(raw.actualCount);
  if (
    !subjectId ||
    !subjectName ||
    !difficulty ||
    !EXAM_DIFFICULTIES.includes(difficulty) ||
    requestedCount === null ||
    actualCount === null
  ) {
    return null;
  }
  const coverage = Array.isArray(raw.coverage)
    ? raw.coverage
        .map((entry) => {
          if (!isRecord(entry)) return null;
          const documentId = asString(entry.documentId);
          const documentName = asString(entry.documentName);
          const questionCount = asNumber(entry.questionCount);
          return documentId && documentName && questionCount !== null
            ? { documentId, documentName, questionCount }
            : null;
        })
        .filter((entry): entry is ExamGenerationSummary['coverage'][number] => entry !== null)
    : [];
  return {
    subjectId,
    subjectName,
    documentIds: toStringArray(raw.documentIds),
    documentNames: toStringArray(raw.documentNames),
    requestedCount,
    actualCount,
    difficulty,
    types: toStringArray(raw.types).filter((type): type is QuestionType =>
      QUESTION_TYPES.includes(type as QuestionType),
    ),
    reusedCount: asNumber(raw.reusedCount) ?? 0,
    newlyGeneratedCount: asNumber(raw.newlyGeneratedCount) ?? 0,
    rejectedCount: asNumber(raw.rejectedCount) ?? 0,
    coverage,
    createdAt: asNumber(raw.createdAt) ?? Date.now(),
  };
}

function toExamRecord(raw: unknown): ExamRecord | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const title = asString(raw.title);
  const status = asString(raw.status) as ExamRecord['status'] | null;
  const config = toExamConfig(raw.config);
  if (!id || !title || !status || !EXAM_STATUSES.includes(status) || !config) return null;
  const questions = Array.isArray(raw.questions)
    ? raw.questions
        .map(toExamQuestion)
        .filter((question): question is ExamQuestionSnapshot => question !== null)
    : [];
  if (questions.length === 0) return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  const generation = toExamGeneration(raw.generation);
  return {
    id,
    title,
    status,
    config,
    questions,
    totalMarks: asNumber(raw.totalMarks) ?? questions.reduce((sum, question) => sum + question.marks, 0),
    durationMinutes: asNumber(raw.durationMinutes) ?? config.durationMinutes,
    randomSeed: asNumber(raw.randomSeed) ?? 0,
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
    ...(asNumber(raw.completedAt) !== null ? { completedAt: asNumber(raw.completedAt)! } : {}),
    ...(generation ? { generation } : {}),
  };
}

function toExamTemplate(raw: unknown): ExamTemplate | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const name = asString(raw.name);
  const config = toExamConfig(raw.config);
  if (!id || !name || !config) return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  return {
    id,
    name,
    config,
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
}

function toExamAnswer(raw: unknown): ExamAnswer | null {
  if (!isRecord(raw)) return null;
  const answer: ExamAnswer = {};
  if (typeof raw.selectedOptionId === 'string') answer.selectedOptionId = raw.selectedOptionId;
  if (Array.isArray(raw.selectedOptionIds)) {
    answer.selectedOptionIds = raw.selectedOptionIds.filter(
      (value): value is string => typeof value === 'string',
    );
  }
  if (typeof raw.answerBoolean === 'boolean') answer.answerBoolean = raw.answerBoolean;
  if (Array.isArray(raw.blanks)) {
    answer.blanks = raw.blanks.filter((value): value is string => typeof value === 'string');
  }
  if (isRecord(raw.pairs)) {
    const pairs: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw.pairs)) {
      if (typeof value === 'string') pairs[key] = value;
    }
    answer.pairs = pairs;
  }
  if (asNumber(raw.numericValue) !== null) answer.numericValue = asNumber(raw.numericValue)!;
  if (typeof raw.unit === 'string') answer.unit = raw.unit;
  if (typeof raw.text === 'string') answer.text = raw.text;
  return answer;
}

function toAnswerMap(raw: unknown): Record<string, ExamAnswer> {
  if (!isRecord(raw)) return {};
  const answers: Record<string, ExamAnswer> = {};
  for (const [key, value] of Object.entries(raw)) {
    const answer = toExamAnswer(value);
    if (answer) answers[key] = answer;
  }
  return answers;
}

function toManualReview(raw: unknown): ManualReview | null {
  if (!isRecord(raw)) return null;
  const score = asNumber(raw.score);
  if (score === null || score < 0) return null;
  return {
    score,
    ...(asString(raw.note) ? { note: asString(raw.note)! } : {}),
    reviewedAt: asNumber(raw.reviewedAt) ?? Date.now(),
  };
}

function toReviewMap(raw: unknown): Record<string, ManualReview> {
  if (!isRecord(raw)) return {};
  const reviews: Record<string, ManualReview> = {};
  for (const [key, value] of Object.entries(raw)) {
    const review = toManualReview(value);
    if (review) reviews[key] = review;
  }
  return reviews;
}

function toRubricResult(raw: unknown) {
  if (!isRecord(raw)) return null;
  const criterionId = asString(raw.criterionId);
  const label = asString(raw.label);
  if (!criterionId || !label) return null;
  return {
    criterionId,
    label,
    required: raw.required === true,
    points: asNumber(raw.points) ?? 0,
    earned: asNumber(raw.earned) ?? 0,
    matchedKeywords: Array.isArray(raw.matchedKeywords)
      ? raw.matchedKeywords.filter((value): value is string => typeof value === 'string')
      : [],
  };
}

function toQuestionResult(raw: unknown): QuestionResult | null {
  if (!isRecord(raw)) return null;
  const questionId = asString(raw.questionId);
  const outcome = asString(raw.outcome) as QuestionResult['outcome'] | null;
  if (
    !questionId ||
    !outcome ||
    !['correct', 'incorrect', 'unanswered', 'needs-review'].includes(outcome)
  ) {
    return null;
  }
  return {
    questionId,
    outcome,
    earned: asNumber(raw.earned) ?? 0,
    max: asNumber(raw.max) ?? 0,
    answer: toExamAnswer(raw.answer) ?? {},
    correctAnswer: typeof raw.correctAnswer === 'string' ? raw.correctAnswer : '',
    feedback: typeof raw.feedback === 'string' ? raw.feedback : '',
    ...(Array.isArray(raw.rubric)
      ? {
          rubric: raw.rubric
            .map(toRubricResult)
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
        }
      : {}),
    ...(toQuestionSource(raw.source) ? { source: toQuestionSource(raw.source)! } : {}),
    ...(asString(raw.explanation) ? { explanation: asString(raw.explanation)! } : {}),
    ...(toManualReview(raw.reviewed) ? { reviewed: toManualReview(raw.reviewed)! } : {}),
  };
}

function toTopicPerformance(raw: unknown): TopicPerformance | null {
  if (!isRecord(raw)) return null;
  const topic = asString(raw.topic);
  if (!topic) return null;
  return {
    topic,
    total: asNumber(raw.total) ?? 0,
    correct: asNumber(raw.correct) ?? 0,
    needsReview: asNumber(raw.needsReview) ?? 0,
    earned: asNumber(raw.earned) ?? 0,
    max: asNumber(raw.max) ?? 0,
    percentage: asNumber(raw.percentage) ?? 0,
  };
}

function toExamResult(raw: unknown): ExamResult | undefined {
  if (!isRecord(raw)) return undefined;
  const questionResults = Array.isArray(raw.questionResults)
    ? raw.questionResults
        .map(toQuestionResult)
        .filter((result): result is QuestionResult => result !== null)
    : [];
  if (questionResults.length === 0) return undefined;
  return {
    totalScore: asNumber(raw.totalScore) ?? 0,
    maxScore: asNumber(raw.maxScore) ?? 0,
    percentage: asNumber(raw.percentage) ?? 0,
    correct: asNumber(raw.correct) ?? 0,
    incorrect: asNumber(raw.incorrect) ?? 0,
    unanswered: asNumber(raw.unanswered) ?? 0,
    needsReview: asNumber(raw.needsReview) ?? 0,
    timeSpentSeconds: asNumber(raw.timeSpentSeconds) ?? 0,
    topics: Array.isArray(raw.topics)
      ? raw.topics
          .map(toTopicPerformance)
          .filter((topic): topic is TopicPerformance => topic !== null)
      : [],
    questionResults,
    gradedAt: asNumber(raw.gradedAt) ?? Date.now(),
    gradingNote: typeof raw.gradingNote === 'string' ? raw.gradingNote : '',
  };
}

function toExamAttempt(raw: unknown): ExamAttempt | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const examId = asString(raw.examId);
  const status = asString(raw.status) as ExamAttempt['status'] | null;
  if (
    !id ||
    !examId ||
    !status ||
    !['in-progress', 'submitted', 'expired'].includes(status)
  ) {
    return null;
  }
  const startedAt = asNumber(raw.startedAt) ?? Date.now();
  const deadlineAt = asNumber(raw.deadlineAt) ?? startedAt;
  const result = toExamResult(raw.result);
  return {
    id,
    examId,
    status,
    startedAt,
    deadlineAt,
    ...(asNumber(raw.submittedAt) !== null ? { submittedAt: asNumber(raw.submittedAt)! } : {}),
    updatedAt: asNumber(raw.updatedAt) ?? startedAt,
    answers: toAnswerMap(raw.answers),
    reviews: toReviewMap(raw.reviews),
    ...(result ? { result } : {}),
  };
}

function toFlashcardSchedule(raw: unknown, now: number): FlashcardSchedule {
  if (!isRecord(raw)) {
    return { easeFactor: 2.5, intervalDays: 0, repetitions: 0, dueAt: now };
  }
  return {
    easeFactor: Math.max(1.3, Math.min(2.8, asNumber(raw.easeFactor) ?? 2.5)),
    intervalDays: Math.max(0, asNumber(raw.intervalDays) ?? 0),
    repetitions: Math.max(0, Math.floor(asNumber(raw.repetitions) ?? 0)),
    dueAt: asNumber(raw.dueAt) ?? now,
    ...(asNumber(raw.lastReviewedAt) !== null
      ? { lastReviewedAt: asNumber(raw.lastReviewedAt)! }
      : {}),
  };
}

function toFlashcardDeck(raw: unknown): FlashcardDeck | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const name = asString(raw.name);
  if (!id || !name) return null;
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  return {
    id,
    name,
    ...(asString(raw.subjectId) ? { subjectId: asString(raw.subjectId)! } : {}),
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
}

function toFlashcard(raw: unknown): Flashcard | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const deckId = asString(raw.deckId);
  const front = asString(raw.front);
  const back = asString(raw.back);
  const origin = asString(raw.origin) as Flashcard['origin'] | null;
  if (
    !id ||
    !deckId ||
    !front ||
    !back ||
    !origin ||
    !['manual', 'definition', 'question', 'terminology'].includes(origin)
  ) {
    return null;
  }
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  return {
    id,
    deckId,
    ...(asString(raw.subjectId) ? { subjectId: asString(raw.subjectId)! } : {}),
    ...(asString(raw.documentId) ? { documentId: asString(raw.documentId)! } : {}),
    origin,
    front,
    back,
    ...(asString(raw.sourceId) ? { sourceId: asString(raw.sourceId)! } : {}),
    ...(asString(raw.sourceReference)
      ? { sourceReference: asString(raw.sourceReference)! }
      : {}),
    schedule: toFlashcardSchedule(raw.schedule, createdAt),
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
}

function toFlashcardReview(raw: unknown): FlashcardReview | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const cardId = asString(raw.cardId);
  const rating = asString(raw.rating) as FlashcardRating | null;
  if (!id || !cardId || !rating || !['again', 'hard', 'good', 'easy'].includes(rating)) {
    return null;
  }
  const reviewedAt = asNumber(raw.reviewedAt) ?? Date.now();
  return {
    id,
    cardId,
    rating,
    reviewedAt,
    previous: toFlashcardSchedule(raw.previous, reviewedAt),
    next: toFlashcardSchedule(raw.next, reviewedAt),
  };
}

function toStudyTask(raw: unknown): StudyTask | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const title = asString(raw.title);
  const dueAt = asNumber(raw.dueAt);
  const status = asString(raw.status) as StudyTask['status'] | null;
  if (!id || !title || dueAt === null || (status !== 'open' && status !== 'completed')) {
    return null;
  }
  const createdAt = asNumber(raw.createdAt) ?? Date.now();
  return {
    id,
    title,
    ...(asString(raw.subjectId) ? { subjectId: asString(raw.subjectId)! } : {}),
    ...(asString(raw.subjectName) ? { subjectName: asString(raw.subjectName)! } : {}),
    ...(asString(raw.notes) ? { notes: asString(raw.notes)! } : {}),
    dueAt,
    status,
    ...(asNumber(raw.completedAt) !== null ? { completedAt: asNumber(raw.completedAt)! } : {}),
    createdAt,
    updatedAt: asNumber(raw.updatedAt) ?? createdAt,
  };
}

function toActivity(raw: unknown): ActivityEntry | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  const type = asString(raw.type) as ActivityType | null;
  const at = asNumber(raw.at);
  if (!id || !type || at === null || !ACTIVITY_TYPES.includes(type)) return null;
  const entry: ActivityEntry = { id, type, at };
  const subjectId = asString(raw.subjectId);
  if (subjectId) entry.subjectId = subjectId;
  const subjectName = asString(raw.subjectName);
  if (subjectName) entry.subjectName = subjectName;
  const documentId = asString(raw.documentId);
  if (documentId) entry.documentId = documentId;
  const documentName = asString(raw.documentName);
  if (documentName) entry.documentName = documentName;
  return entry;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) map.set(item.id, item);
  return [...map.values()];
}

async function readJson(zip: JSZip, path: string): Promise<unknown> {
  const file = zip.file(path);
  if (!file) return null;
  try {
    return JSON.parse(await file.async('string')) as unknown;
  } catch {
    throw new BackupError('invalid');
  }
}

function readManifest(raw: unknown): BackupManifest {
  if (!isRecord(raw) || raw.app !== BACKUP_APP_ID) throw new BackupError('invalid');
  const formatVersion = asNumber(raw.formatVersion);
  if (formatVersion === null || formatVersion < 1) throw new BackupError('invalid');
  if (formatVersion > BACKUP_FORMAT_VERSION) throw new BackupError('version', formatVersion);

  const preferencesRaw = isRecord(raw.preferences) ? raw.preferences : {};
  const theme = THEMES.includes(preferencesRaw.theme as ThemePreference)
    ? (preferencesRaw.theme as ThemePreference)
    : 'system';
  const language = LOCALES.includes(preferencesRaw.language as Locale)
    ? (preferencesRaw.language as Locale)
    : 'en';
  const countsRaw = isRecord(raw.counts) ? raw.counts : {};

  return {
    app: BACKUP_APP_ID,
    formatVersion,
    exportedAt:
      typeof raw.exportedAt === 'string' && !Number.isNaN(Date.parse(raw.exportedAt))
        ? raw.exportedAt
        : new Date().toISOString(),
    preferences: { theme, language },
    counts: {
      subjects: asNumber(countsRaw.subjects) ?? 0,
      documents: asNumber(countsRaw.documents) ?? 0,
      files: asNumber(countsRaw.files) ?? 0,
      bookmarks: asNumber(countsRaw.bookmarks) ?? 0,
    },
  };
}

/**
 * Reads and validates a backup archive without touching the database, so the
 * UI can explain its contents before the user approves a restore.
 */
export async function readBackupArchive(source: Blob): Promise<ParsedBackup> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await source.arrayBuffer());
  } catch {
    throw new BackupError('unreadable');
  }

  const manifest = readManifest(await readJson(zip, 'manifest.json'));

  const subjectsRaw = await readJson(zip, 'subjects.json');
  const documentsRaw = await readJson(zip, 'documents.json');
  if (!Array.isArray(subjectsRaw) || !Array.isArray(documentsRaw)) {
    throw new BackupError('invalid');
  }

  const subjects = dedupeById(
    subjectsRaw.map(toSubject).filter((subject): subject is Subject => subject !== null),
  );

  const documents: ParsedBackupDocument[] = [];
  const seenDocuments = new Set<string>();
  for (const entryRaw of documentsRaw) {
    if (!isRecord(entryRaw)) continue;
    const meta = toDocumentMeta(entryRaw.meta);
    if (!meta || seenDocuments.has(meta.id)) continue;
    seenDocuments.add(meta.id);

    let blob: Blob | null = null;
    const filePath = typeof entryRaw.filePath === 'string' ? entryRaw.filePath : null;
    const file = filePath ? zip.file(filePath) : null;
    if (file) {
      try {
        const bytes = await file.async('uint8array');
        blob = new Blob([new Uint8Array(bytes)], { type: meta.mimeType });
      } catch {
        blob = null;
      }
    }
    documents.push({ meta, blob });
  }

  const contentsRaw = await readJson(zip, 'contents.json');
  const contents = Array.isArray(contentsRaw)
    ? contentsRaw.map(toContent).filter((content): content is DocumentContent => content !== null)
    : [];

  const bookmarksRaw = await readJson(zip, 'bookmarks.json');
  const bookmarks = Array.isArray(bookmarksRaw)
    ? dedupeById(
        bookmarksRaw
          .map(toBookmark)
          .filter((bookmark): bookmark is DocumentBookmark => bookmark !== null),
      )
    : [];

  const activityRaw = await readJson(zip, 'activity.json');
  const activity = Array.isArray(activityRaw)
    ? dedupeById(activityRaw.map(toActivity).filter((entry): entry is ActivityEntry => entry !== null))
    : [];

  const notesRaw = await readJson(zip, 'notes.json');
  const notes = isRecord(notesRaw) ? notesRaw : {};
  const noteSections = Array.isArray(notes.sections)
    ? dedupeById(
        notes.sections
          .map(toNoteSection)
          .filter((section): section is StudyNoteSection => section !== null),
      )
    : [];
  const noteEntries = Array.isArray(notes.entries)
    ? dedupeById(
        notes.entries.map(toNoteEntry).filter((entry): entry is StudyNoteEntry => entry !== null),
      )
    : [];
  const noteComments = Array.isArray(notes.comments)
    ? dedupeById(
        notes.comments.map(toNoteComment).filter((comment): comment is NoteComment => comment !== null),
      )
    : [];
  const noteHighlights = Array.isArray(notes.highlights)
    ? dedupeById(
        notes.highlights
          .map(toNoteHighlight)
          .filter((highlight): highlight is NoteHighlight => highlight !== null),
      )
    : [];

  const formulasRaw = await readJson(zip, 'formulas.json');
  const formulas = Array.isArray(formulasRaw)
    ? dedupeById(
        formulasRaw.map(toFormulaEntry).filter((entry): entry is FormulaEntry => entry !== null),
      )
    : [];

  if (subjects.length === 0 && documents.length === 0) {
    throw new BackupError('empty');
  }

  const questionsRaw = await readJson(zip, 'questions.json');
  const questions = Array.isArray(questionsRaw)
    ? dedupeById(
        questionsRaw.map(toQuestion).filter((question): question is Question => question !== null),
      )
    : [];
  const questionReportsRaw = await readJson(zip, 'questionReports.json');
  const questionReports = Array.isArray(questionReportsRaw)
    ? dedupeById(
        questionReportsRaw
          .map(toQuestionReport)
          .filter((report): report is QuestionReport => report !== null),
      )
    : [];

  const examsRaw = await readJson(zip, 'exams.json');
  const exams = Array.isArray(examsRaw)
    ? dedupeById(
        examsRaw.map(toExamRecord).filter((exam): exam is ExamRecord => exam !== null),
      )
    : [];
  const examTemplatesRaw = await readJson(zip, 'examTemplates.json');
  const examTemplates = Array.isArray(examTemplatesRaw)
    ? dedupeById(
        examTemplatesRaw
          .map(toExamTemplate)
          .filter((template): template is ExamTemplate => template !== null),
      )
    : [];

  const examAttemptsRaw = await readJson(zip, 'examAttempts.json');
  const examAttempts = Array.isArray(examAttemptsRaw)
    ? dedupeById(
        examAttemptsRaw
          .map(toExamAttempt)
          .filter((attempt): attempt is ExamAttempt => attempt !== null),
      )
    : [];
  const decksRaw = await readJson(zip, 'flashcardDecks.json');
  const flashcardDecks = Array.isArray(decksRaw)
    ? dedupeById(
        decksRaw.map(toFlashcardDeck).filter((deck): deck is FlashcardDeck => deck !== null),
      )
    : [];
  const cardsRaw = await readJson(zip, 'flashcards.json');
  const flashcards = Array.isArray(cardsRaw)
    ? dedupeById(cardsRaw.map(toFlashcard).filter((card): card is Flashcard => card !== null))
    : [];
  const reviewsRaw = await readJson(zip, 'flashcardReviews.json');
  const flashcardReviews = Array.isArray(reviewsRaw)
    ? dedupeById(
        reviewsRaw
          .map(toFlashcardReview)
          .filter((review): review is FlashcardReview => review !== null),
      )
    : [];
  const tasksRaw = await readJson(zip, 'studyTasks.json');
  const studyTasks = Array.isArray(tasksRaw)
    ? dedupeById(tasksRaw.map(toStudyTask).filter((task): task is StudyTask => task !== null))
    : [];

  return {
    manifest,
    subjects,
    documents,
    contents,
    bookmarks,
    noteSections,
    noteEntries,
    noteComments,
    noteHighlights,
    formulas,
    questions,
    questionReports,
    exams,
    examTemplates,
    examAttempts,
    flashcardDecks,
    flashcards,
    flashcardReviews,
    studyTasks,
    activity,
  };
}

export type RestoreMode = 'merge' | 'replace';

export interface RestoreSummary {
  mode: RestoreMode;
  subjectsAdded: number;
  documentsAdded: number;
  subjectsSkipped: number;
  documentsSkipped: number;
  preferences: BackupPreferences;
}

/**
 * Restores a validated archive. Merge mode never removes or overwrites data;
 * replace mode clears the library first (the UI must confirm this explicitly).
 */
export async function restoreBackup(
  parsed: ParsedBackup,
  mode: RestoreMode,
  database: StudyMateDatabase = getDatabase(),
): Promise<RestoreSummary> {
  const summary: RestoreSummary = {
    mode,
    subjectsAdded: 0,
    documentsAdded: 0,
    subjectsSkipped: 0,
    documentsSkipped: 0,
    preferences: parsed.manifest.preferences,
  };

  await database.transaction(
    'rw',
    [
      database.subjects,
      database.documents,
      database.documentFiles,
      database.documentContents,
      database.settings,
      database.activity,
      database.documentStructures,
      database.documentSections,
      database.documentItems,
      database.documentSearchIndex,
      database.documentBookmarks,
      database.noteSections,
      database.noteEntries,
      database.noteComments,
      database.noteHighlights,
      database.formulaEntries,
      database.questions,
      database.questionReports,
      database.exams,
      database.examTemplates,
      database.examAttempts,
      database.flashcardDecks,
      database.flashcards,
      database.flashcardReviews,
      database.studyTasks,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          database.subjects.clear(),
          database.documents.clear(),
          database.documentFiles.clear(),
          database.documentContents.clear(),
          database.activity.clear(),
          database.documentStructures.clear(),
          database.documentSections.clear(),
          database.documentItems.clear(),
          database.documentSearchIndex.clear(),
          database.documentBookmarks.clear(),
          database.noteSections.clear(),
          database.noteEntries.clear(),
          database.noteComments.clear(),
          database.noteHighlights.clear(),
          database.formulaEntries.clear(),
          database.questions.clear(),
          database.questionReports.clear(),
          database.exams.clear(),
          database.examTemplates.clear(),
          database.examAttempts.clear(),
          database.flashcardDecks.clear(),
          database.flashcards.clear(),
          database.flashcardReviews.clear(),
          database.studyTasks.clear(),
        ]);
      }

      const existingSubjectIds = new Set(await database.subjects.toCollection().primaryKeys());
      const existingDocumentIds = new Set(await database.documents.toCollection().primaryKeys());
      const existingActivityIds = new Set(await database.activity.toCollection().primaryKeys());
      const skippedSubjects = new Set<string>();

      for (const subject of parsed.subjects) {
        if (existingSubjectIds.has(subject.id)) {
          skippedSubjects.add(subject.id);
          summary.subjectsSkipped += 1;
          continue;
        }
        await database.subjects.add(subject);
        existingSubjectIds.add(subject.id);
        summary.subjectsAdded += 1;
      }

      const contentByDocument = new Map(parsed.contents.map((content) => [content.documentId, content]));

      for (const entry of parsed.documents) {
        const { meta, blob } = entry;
        if (skippedSubjects.has(meta.subjectId) || !existingSubjectIds.has(meta.subjectId)) {
          summary.documentsSkipped += 1;
          continue;
        }
        if (existingDocumentIds.has(meta.id)) {
          summary.documentsSkipped += 1;
          continue;
        }

        await database.documents.add(meta);
        if (blob) {
          await database.documentFiles.put({ documentId: meta.id, blob });
        }
        const content = contentByDocument.get(meta.id);
        if (content) {
          await database.documentContents.put({ ...content, documentId: meta.id });
        }
        existingDocumentIds.add(meta.id);
        summary.documentsAdded += 1;
      }

      const existingBookmarkIds = new Set(
        await database.documentBookmarks.toCollection().primaryKeys(),
      );
      for (const bookmark of parsed.bookmarks) {
        if (!existingDocumentIds.has(bookmark.documentId)) continue;
        if (existingBookmarkIds.has(bookmark.id)) continue;
        await database.documentBookmarks.add(bookmark);
        existingBookmarkIds.add(bookmark.id);
      }

      const existingNoteSectionIds = new Set(
        await database.noteSections.toCollection().primaryKeys(),
      );
      for (const section of parsed.noteSections) {
        if (!existingDocumentIds.has(section.documentId)) continue;
        if (existingNoteSectionIds.has(section.id)) continue;
        await database.noteSections.add(section);
        existingNoteSectionIds.add(section.id);
      }

      const existingNoteEntryIds = new Set(await database.noteEntries.toCollection().primaryKeys());
      for (const entry of parsed.noteEntries) {
        if (!existingDocumentIds.has(entry.documentId)) continue;
        if (!existingNoteSectionIds.has(entry.sectionId)) continue;
        if (existingNoteEntryIds.has(entry.id)) continue;
        await database.noteEntries.add(entry);
        existingNoteEntryIds.add(entry.id);
      }

      const existingCommentIds = new Set(
        await database.noteComments.toCollection().primaryKeys(),
      );
      for (const comment of parsed.noteComments) {
        if (!existingNoteEntryIds.has(comment.entryId)) continue;
        if (existingCommentIds.has(comment.id)) continue;
        await database.noteComments.add(comment);
        existingCommentIds.add(comment.id);
      }

      const existingHighlightIds = new Set(
        await database.noteHighlights.toCollection().primaryKeys(),
      );
      for (const highlight of parsed.noteHighlights) {
        if (!existingNoteEntryIds.has(highlight.entryId)) continue;
        if (existingHighlightIds.has(highlight.id)) continue;
        await database.noteHighlights.add(highlight);
        existingHighlightIds.add(highlight.id);
      }

      const existingFormulaIds = new Set(
        await database.formulaEntries.toCollection().primaryKeys(),
      );
      for (const formula of parsed.formulas) {
        if (!existingDocumentIds.has(formula.documentId)) continue;
        if (existingFormulaIds.has(formula.id)) continue;
        await database.formulaEntries.add(formula);
        existingFormulaIds.add(formula.id);
      }

      const existingQuestionIds = new Set(await database.questions.toCollection().primaryKeys());
      for (const question of parsed.questions) {
        if (!existingDocumentIds.has(question.documentId)) continue;
        if (existingQuestionIds.has(question.id)) continue;
        await database.questions.add(question);
        existingQuestionIds.add(question.id);
      }

      const existingReportIds = new Set(
        await database.questionReports.toCollection().primaryKeys(),
      );
      for (const report of parsed.questionReports) {
        if (!existingQuestionIds.has(report.questionId)) continue;
        if (existingReportIds.has(report.id)) continue;
        await database.questionReports.add(report);
        existingReportIds.add(report.id);
      }

      const existingExamIds = new Set(await database.exams.toCollection().primaryKeys());
      for (const exam of parsed.exams) {
        if (existingExamIds.has(exam.id)) continue;
        await database.exams.add(exam);
        existingExamIds.add(exam.id);
      }

      const existingTemplateIds = new Set(
        await database.examTemplates.toCollection().primaryKeys(),
      );
      for (const template of parsed.examTemplates) {
        if (existingTemplateIds.has(template.id)) continue;
        await database.examTemplates.add(template);
        existingTemplateIds.add(template.id);
      }

      const existingAttemptIds = new Set(
        await database.examAttempts.toCollection().primaryKeys(),
      );
      for (const attempt of parsed.examAttempts) {
        if (!existingExamIds.has(attempt.examId)) continue;
        if (existingAttemptIds.has(attempt.id)) continue;
        await database.examAttempts.add(attempt);
        existingAttemptIds.add(attempt.id);
      }

      const existingDeckIds = new Set(
        await database.flashcardDecks.toCollection().primaryKeys(),
      );
      for (const deck of parsed.flashcardDecks) {
        if (deck.subjectId && !existingSubjectIds.has(deck.subjectId)) continue;
        if (existingDeckIds.has(deck.id)) continue;
        await database.flashcardDecks.add(deck);
        existingDeckIds.add(deck.id);
      }

      const existingCardIds = new Set(await database.flashcards.toCollection().primaryKeys());
      for (const card of parsed.flashcards) {
        if (!existingDeckIds.has(card.deckId)) continue;
        if (existingCardIds.has(card.id)) continue;
        await database.flashcards.add(card);
        existingCardIds.add(card.id);
      }

      const existingReviewIds = new Set(
        await database.flashcardReviews.toCollection().primaryKeys(),
      );
      for (const review of parsed.flashcardReviews) {
        if (!existingCardIds.has(review.cardId)) continue;
        if (existingReviewIds.has(review.id)) continue;
        await database.flashcardReviews.add(review);
        existingReviewIds.add(review.id);
      }

      const existingTaskIds = new Set(
        await database.studyTasks.toCollection().primaryKeys(),
      );
      for (const task of parsed.studyTasks) {
        if (existingTaskIds.has(task.id)) continue;
        await database.studyTasks.add(task);
        existingTaskIds.add(task.id);
      }

      for (const entry of parsed.activity) {
        if (existingActivityIds.has(entry.id)) continue;
        await database.activity.add(entry);
        existingActivityIds.add(entry.id);
      }

      if (mode === 'replace') {
        const now = Date.now();
        await database.settings.bulkPut([
          { key: 'theme', value: parsed.manifest.preferences.theme, updatedAt: now },
          { key: 'language', value: parsed.manifest.preferences.language, updatedAt: now },
          { key: 'lastRestore', value: new Date().toISOString(), updatedAt: now },
        ]);
      }
    },
  );

  return summary;
}
