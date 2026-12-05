import type {
  ManualQuestionInput,
  Question,
  QuestionContentPatch,
  QuestionReport,
  QuestionStatus,
} from '@/types';
import { newId } from '@/utils/id';
import { ensureDocumentStructure } from './analysis';
import type { StudyMateDatabase } from './database';
import { getDatabase } from './database';
import { listDocumentItems, listDocumentSections } from './intelligence';
import { listFormulaEntries } from './notes';
import {
  collectDefinitionPairs,
  generateQuestions,
  type SubjectTerm,
} from '@/services/questions/generate';
import { deriveAnswerReference } from '@/services/questions/answers';
import { questionFingerprint, validateQuestion } from '@/services/questions/validate';
import { regenerateQuestionTemplate } from '@/services/questions/regenerate';

const inFlight = new Map<string, Promise<void>>();

export async function listQuestions(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question[]> {
  const questions = await database.questions.where('documentId').equals(documentId).toArray();
  return questions.sort((a, b) => b.createdAt - a.createdAt);
}

export async function listAllQuestions(
  database: StudyMateDatabase = getDatabase(),
): Promise<Question[]> {
  const questions = await database.questions.toArray();
  return questions.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function listQuestionReports(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<QuestionReport[]> {
  return database.questionReports.where('documentId').equals(documentId).toArray();
}

function subjectTermsFromItems(
  items: Awaited<ReturnType<typeof listDocumentItems>>,
): SubjectTerm[] {
  const terms: SubjectTerm[] = [];
  for (const item of items) {
    if (item.type === 'scientific-term' || item.type === 'abbreviation') {
      terms.push({ term: item.text, category: item.type });
    }
  }
  for (const definition of collectDefinitionPairs(items)) {
    terms.push({ term: definition.term, category: 'definition' });
  }
  return terms;
}

async function createQuestions(
  documentId: string,
  database: StudyMateDatabase,
): Promise<void> {
  const existing = await database.questions.where('documentId').equals(documentId).count();
  if (existing > 0) return;

  const meta = await database.documents.get(documentId);
  if (!meta) throw new Error('Document not found in the local library.');

  const structure = await ensureDocumentStructure(documentId, database);
  if (structure.status !== 'ready') return;

  const [sections, items, formulas, passages, subjectItems] = await Promise.all([
    listDocumentSections(documentId, database),
    listDocumentItems(documentId, database),
    listFormulaEntries(documentId, database),
    database.documentBookmarks.where('documentId').equals(documentId).toArray(),
    database.documentItems.where('subjectId').equals(meta.subjectId).toArray(),
  ]);

  const generated = generateQuestions({
    documentId,
    subjectId: meta.subjectId,
    sections,
    items,
    formulas,
    passages,
    subjectTerms: subjectTermsFromItems(subjectItems),
    subjectDefinitions: collectDefinitionPairs(subjectItems),
  });
  if (generated.length === 0) return;

  await database.transaction('rw', [database.questions], async () => {
    const again = await database.questions.where('documentId').equals(documentId).count();
    if (again > 0) return;
    await database.questions.bulkPut(generated);
  });
}

/** Generates a deterministic bank the first time questions are opened. */
export async function ensureDocumentQuestions(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const pending = inFlight.get(documentId);
  if (pending) return pending;
  const promise = createQuestions(documentId, database);
  inFlight.set(documentId, promise);
  try {
    await promise;
  } finally {
    inFlight.delete(documentId);
  }
}

async function applyDuplicateCheck(
  question: Question,
  database: StudyMateDatabase,
): Promise<Question> {
  const siblings = await database.questions.where('documentId').equals(question.documentId).toArray();
  if (!siblings.some((other) => other.id !== question.id && other.fingerprint === question.fingerprint)) {
    return question;
  }
  if (question.validation.issues.some((issue) => issue.code === 'duplicate-question')) {
    return question;
  }
  return {
    ...question,
    status: 'needs-review',
    validation: {
      ...question.validation,
      status: 'invalid',
      issues: [
        ...question.validation.issues,
        {
          code: 'duplicate-question',
          message: 'This question duplicates another question in this document.',
          severity: 'error',
        },
      ],
      checkedAt: Date.now(),
    },
  };
}

function normalizeTopics(topics: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  for (const topic of topics ?? []) {
    const value = topic.trim();
    if (value.length > 0 && value.length <= 60) seen.add(value);
    if (seen.size >= 20) break;
  }
  return [...seen];
}

function normalizeMarks(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return Math.min(1000, Math.max(0, Math.round(value)));
}

async function prepareContent(
  existing: Question,
  patch: QuestionContentPatch,
): Promise<Question> {
  const now = Date.now();
  const { sourceReference, ...content } = patch;
  const updated: Question = {
    ...existing,
    ...content,
    ...(content.topics !== undefined ? { topics: normalizeTopics(content.topics) } : {}),
    ...(content.marks !== undefined ? { marks: normalizeMarks(content.marks) } : {}),
    updatedAt: now,
    answerReference: '',
    fingerprint: '',
    validation: { status: 'valid', issues: [], checkedAt: now },
  };
  if (sourceReference !== undefined) {
    const source = { ...updated.source };
    const reference = sourceReference.trim();
    if (reference) source.reference = reference;
    else delete source.reference;
    updated.source = source;
  }
  updated.answerReference = deriveAnswerReference(updated);
  updated.validation = validateQuestion(updated, now);
  updated.fingerprint = questionFingerprint(updated);
  updated.status =
    existing.status === 'draft' && updated.validation.status === 'valid'
      ? 'draft'
      : 'needs-review';
  delete updated.approvedAt;
  return updated;
}

/** Content edits require a new review; an approved question cannot stay approved. */
export async function updateQuestion(
  id: string,
  patch: QuestionContentPatch,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question | null> {
  const existing = await database.questions.get(id);
  if (!existing) return null;
  const prepared = await prepareContent(existing, patch);
  const updated = await applyDuplicateCheck(prepared, database);
  await database.questions.put(updated);
  return updated;
}

export async function setQuestionStatus(
  id: string,
  status: QuestionStatus,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question | null> {
  const existing = await database.questions.get(id);
  if (!existing) return null;
  if (status === 'approved' && existing.validation.status === 'invalid') return null;
  const updated: Question = {
    ...existing,
    status,
    updatedAt: Date.now(),
  };
  if (status === 'approved') updated.approvedAt = Date.now();
  else delete updated.approvedAt;
  await database.questions.put(updated);
  return updated;
}

export async function approveQuestion(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question | null> {
  return setQuestionStatus(id, 'approved', database);
}

export async function rejectQuestion(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question | null> {
  return setQuestionStatus(id, 'rejected', database);
}

export async function reportQuestionAmbiguity(
  id: string,
  note: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const body = note.trim();
  const existing = await database.questions.get(id);
  if (!existing || body.length === 0) return;
  const now = Date.now();
  const report: QuestionReport = {
    id: newId(),
    questionId: id,
    documentId: existing.documentId,
    note: body,
    createdAt: now,
  };
  const issues = existing.validation.issues.some((issue) => issue.code === 'reported-ambiguous')
    ? existing.validation.issues
    : [
        ...existing.validation.issues,
        {
          code: 'reported-ambiguous' as const,
          message: 'Ambiguity reported by the student.',
          severity: 'warning' as const,
        },
      ];
  const updated: Question = {
    ...existing,
    status: 'needs-review',
    reportedAmbiguous: true,
    validation: {
      ...existing.validation,
      status: existing.validation.status === 'invalid' ? 'invalid' : 'needs-review',
      issues,
      checkedAt: now,
    },
    updatedAt: now,
  };
  await database.transaction('rw', [database.questions, database.questionReports], async () => {
    await database.questionReports.put(report);
    await database.questions.put(updated);
  });
}

/** Re-renders the same source with another template and resets approval. */
export async function regenerateQuestion(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question | null> {
  const existing = await database.questions.get(id);
  if (!existing) return null;
  const regenerated = regenerateQuestionTemplate(existing);
  const now = Date.now();
  const prepared = await prepareContent(existing, regenerated.patch);
  const updated = await applyDuplicateCheck(prepared, database);
  updated.template = regenerated.template;
  updated.status = 'needs-review';
  updated.updatedAt = now;
  await database.questions.put(updated);
  return updated;
}

export async function getQuestion(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question | undefined> {
  return database.questions.get(id);
}

/** Creates a manual question tied to an existing subject lecture. */
export async function createManualQuestion(
  input: ManualQuestionInput,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question> {
  const document = await database.documents.get(input.documentId);
  if (!document) throw new Error('Choose a lecture for this question.');
  const now = Date.now();
  const topics = normalizeTopics(input.topics);
  const sourcePassage = input.sourcePassage?.trim() ?? '';
  const sourceReference = input.sourceReference?.trim() ?? '';
  const question: Question = {
    id: newId(),
    documentId: document.id,
    subjectId: document.subjectId,
    type: input.type,
    origin: 'manual',
    topics,
    marks: normalizeMarks(input.marks) ?? 1,
    status: 'draft',
    difficulty: input.difficulty,
    prompt: input.prompt.trim(),
    answerReference: '',
    source: {
      type: 'manual',
      documentId: document.id,
      subjectId: document.subjectId,
      passage: sourcePassage || sourceReference,
      ...(sourceReference ? { reference: sourceReference } : {}),
      ...(input.page !== undefined ? { page: input.page } : {}),
    },
    rule: 'manual-entry-v1',
    template: 'manual-entry-v1',
    validation: { status: 'valid', issues: [], checkedAt: now },
    fingerprint: '',
    createdAt: now,
    updatedAt: now,
  };
  if (input.options) question.options = input.options.map((option) => ({ ...option }));
  if (input.correctOptionId) question.correctOptionId = input.correctOptionId;
  if (input.correctOptionIds) question.correctOptionIds = [...input.correctOptionIds];
  if (input.answerBoolean !== undefined) question.answerBoolean = input.answerBoolean;
  if (input.blanks) question.blanks = input.blanks.map((blank) => ({ ...blank }));
  if (input.pairs) question.pairs = input.pairs.map((pair) => ({ ...pair }));
  if (input.referenceAnswer !== undefined) question.referenceAnswer = input.referenceAnswer.trim();
  if (input.answerCriteria) {
    question.answerCriteria = input.answerCriteria.map((value) => value.trim()).filter(Boolean);
  }
  if (input.numerical) question.numerical = input.numerical;
  if (input.explanation?.trim()) question.explanation = input.explanation.trim();
  if (input.gradingRules?.trim()) question.gradingRules = input.gradingRules.trim();
  if (input.rubric) question.rubric = input.rubric;

  question.answerReference = deriveAnswerReference(question);
  question.validation = validateQuestion(question, now);
  question.fingerprint = questionFingerprint(question);
  question.status = question.validation.status === 'valid' ? 'draft' : 'needs-review';
  const checked = await applyDuplicateCheck(question, database);
  await database.questions.put(checked);
  return checked;
}

export async function deleteQuestion(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.transaction('rw', [database.questions, database.questionReports], async () => {
    await database.questions.delete(id);
    await database.questionReports.where('questionId').equals(id).delete();
  });
}

/** Used by the subject overview; notes are not involved in official exam state. */
export async function listApprovedQuestions(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Question[]> {
  return database.questions
    .where('[documentId+status]')
    .equals([documentId, 'approved'])
    .toArray();
}
