import type {
  Question,
  QuestionIssueCode,
  QuestionValidation,
  QuestionValidationIssue,
} from '@/types';
import { QUESTION_TYPES, deriveAnswerReference, normalizeAnswer } from './answers';

function issue(
  code: QuestionIssueCode,
  message: string,
  severity: QuestionValidationIssue['severity'] = 'error',
): QuestionValidationIssue {
  return { code, message, severity };
}

function hasPlaceholders(prompt: string, count: number): boolean {
  const found = new Set<string>();
  for (const match of prompt.matchAll(/\{\{(\d+)\}\}/g)) {
    if (match[1]) found.add(match[1]);
  }
  if (found.size !== count) return false;
  for (let index = 1; index <= count; index += 1) {
    if (!found.has(String(index))) return false;
  }
  return true;
}

/**
 * Structural quality checks. Semantic correctness is deliberately not claimed:
 * every question still needs a student/teacher review against its source.
 */
export function validateQuestion(question: Question, now = Date.now()): QuestionValidation {
  const issues: QuestionValidationIssue[] = [];

  if (!QUESTION_TYPES.includes(question.type)) {
    issues.push(issue('unsupported-type', 'This question type is not supported.'));
  }
  if (!question.prompt.trim()) {
    issues.push(issue('ambiguous-answer', 'The question prompt is empty.', 'warning'));
  }
  const manual = question.origin === 'manual' || question.source?.type === 'manual';
  if (
    !question.source?.documentId ||
    (!manual && !question.source?.passage?.trim())
  ) {
    issues.push(
      issue(
        'missing-source',
        manual
          ? 'A lecture and source reference are optional for manual questions.'
          : 'A source document and passage are required.',
      ),
    );
  }
  if (!question.rule.trim()) {
    issues.push(issue('missing-source', 'The generation rule is missing.'));
  }

  switch (question.type) {
    case 'mcq': {
      const options = question.options ?? [];
      if (options.length < 3) {
        issues.push(issue('invalid-options', 'An MCQ needs at least three options.'));
      }
      if (options.some((option) => option.text.trim().length === 0)) {
        issues.push(issue('invalid-options', 'Every option needs text.'));
      }
      const normalized = options.map((option) => normalizeAnswer(option.text));
      if (new Set(normalized).size !== normalized.length) {
        issues.push(issue('duplicate-options', 'MCQ options must be distinct.'));
      }
      const correct = options.filter((option) => option.id === question.correctOptionId);
      if (correct.length !== 1) {
        issues.push(
          issue(
            'multiple-correct-options',
            'Exactly one option must be marked as the correct answer.',
          ),
        );
      }
      if (correct.length === 1 && !correct[0]?.text.trim()) {
        issues.push(issue('missing-answer', 'The correct option has no answer text.'));
      }
      break;
    }
    case 'multiple-answer': {
      const options = question.options ?? [];
      if (options.length < 3) {
        issues.push(
          issue('invalid-options', 'A multiple-answer question needs at least three options.'),
        );
      }
      if (options.some((option) => option.text.trim().length === 0)) {
        issues.push(issue('invalid-options', 'Every option needs text.'));
      }
      const normalized = options.map((option) => normalizeAnswer(option.text));
      if (new Set(normalized).size !== normalized.length) {
        issues.push(issue('duplicate-options', 'Options must be distinct.'));
      }
      const correctIds = new Set(question.correctOptionIds ?? []);
      const validCorrect = options.filter((option) => correctIds.has(option.id));
      if (validCorrect.length < 2) {
        issues.push(
          issue(
            'multiple-correct-options',
            'Mark at least two options as correct answers.',
          ),
        );
      }
      if (validCorrect.some((option) => !option.text.trim())) {
        issues.push(issue('missing-answer', 'A correct option has no answer text.'));
      }
      break;
    }
    case 'true-false':
      if (typeof question.answerBoolean !== 'boolean') {
        issues.push(issue('missing-answer', 'Choose True or False.'));
      }
      break;
    case 'fill-blank': {
      const blanks = question.blanks ?? [];
      if (blanks.length === 0) {
        issues.push(issue('invalid-blank', 'At least one blank is required.'));
      }
      if (blanks.some((blank) => !blank.answer.trim())) {
        issues.push(issue('missing-answer', 'Every blank needs an expected answer.'));
      }
      if (blanks.length > 0 && !hasPlaceholders(question.prompt, blanks.length)) {
        issues.push(
          issue('invalid-blank', 'The prompt placeholders do not match the stored blanks.'),
        );
      }
      break;
    }
    case 'definition':
    case 'short-answer':
      if (!question.referenceAnswer?.trim()) {
        issues.push(issue('missing-answer', 'A reference answer is required.'));
      }
      break;
    case 'essay':
      if (!question.referenceAnswer?.trim() && !question.gradingRules?.trim()) {
        issues.push(
          issue(
            'missing-answer',
            'Add an answer key, grading rules or rubric for this essay.',
            'warning',
          ),
        );
      }
      break;
    case 'matching': {
      const pairs = question.pairs ?? [];
      if (pairs.length < 3) {
        issues.push(issue('invalid-matching', 'A matching set needs at least three pairs.'));
      }
      const left = pairs.map((pair) => normalizeAnswer(pair.left));
      const right = pairs.map((pair) => normalizeAnswer(pair.right));
      if (
        pairs.some((pair) => !pair.left.trim() || !pair.right.trim()) ||
        new Set(left).size !== left.length ||
        new Set(right).size !== right.length
      ) {
        issues.push(
          issue('invalid-matching', 'Matching terms and definitions must be unique and non-empty.'),
        );
      }
      break;
    }
    case 'numerical': {
      const numerical = question.numerical;
      if (
        !numerical ||
        !numerical.formula.trim() ||
        !Number.isFinite(numerical.answer.value) ||
        !numerical.answer.unit.trim() ||
        numerical.solutionSteps.length === 0 ||
        numerical.given.length === 0
      ) {
        issues.push(
          issue('invalid-numerical', 'Numerical questions need a formula, inputs and an answer.'),
        );
      }
      break;
    }
    default:
      break;
  }

  const answerReference = deriveAnswerReference(question);
  if (!answerReference.trim() && question.type !== 'essay') {
    issues.push(issue('missing-answer', 'The question has no answer reference.'));
  }

  const errors = issues.filter((candidate) => candidate.severity === 'error');
  const warnings = issues.filter((candidate) => candidate.severity === 'warning');
  return {
    status: errors.length > 0 ? 'invalid' : warnings.length > 0 ? 'needs-review' : 'valid',
    issues,
    checkedAt: now,
  };
}

export function questionFingerprint(question: Question): string {
  const answer = deriveAnswerReference(question);
  return [
    question.type,
    normalizeAnswer(question.prompt),
    normalizeAnswer(answer),
    ...(question.options ?? []).map((option) => normalizeAnswer(option.text)).sort(),
  ].join('|');
}

/**
 * Finds duplicates in a set and marks the later copies invalid. The generator
 * also avoids writing duplicate fingerprints in the first place.
 */
export function validateQuestionSet(questions: readonly Question[], now = Date.now()): Question[] {
  const seen = new Set<string>();
  return questions.map((question) => {
    const fingerprint = questionFingerprint(question);
    if (!seen.has(fingerprint)) {
      seen.add(fingerprint);
      return question;
    }
    const duplicate = issue('duplicate-question', 'This question duplicates another one.');
    const issues = [...question.validation.issues, duplicate];
    return {
      ...question,
      fingerprint,
      validation: {
        status: 'invalid',
        issues,
        checkedAt: now,
      },
    };
  });
}
