import type { Question, QuestionType } from '@/types';
import { normalizeTerm } from '@/services/document-processing/normalize';

export const QUESTION_TYPES: readonly QuestionType[] = [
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

/** Comparison for typed answers. This is exact normalization, not semantic grading. */
export function normalizeAnswer(value: string): string {
  return normalizeTerm(value.replace(/\s+/g, ' ').trim());
}

function numericValue(value: string): number | null {
  const normalized = value.replace(',', '.').replace(/[^\d.+-]/g, '').trim();
  if (normalized.length === 0) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function answersMatch(
  expected: string,
  given: string,
  alternatives: readonly string[] = [],
): boolean {
  const candidate = normalizeAnswer(given);
  if (candidate.length === 0) return false;
  const accepted = [expected, ...alternatives].map(normalizeAnswer);
  if (accepted.includes(candidate)) return true;

  const numericGiven = numericValue(given);
  if (numericGiven === null) return false;
  return accepted.some((answer) => {
    const numericExpected = numericValue(answer);
    return numericExpected !== null && Math.abs(numericExpected - numericGiven) < 1e-9;
  });
}

export function formatNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toFixed(2)));
}

export function deriveAnswerReference(question: Question): string {
  switch (question.type) {
    case 'mcq': {
      const option = question.options?.find((candidate) => candidate.id === question.correctOptionId);
      return option?.text.trim() ?? '';
    }
    case 'multiple-answer': {
      const ids = new Set(question.correctOptionIds ?? []);
      return (question.options ?? [])
        .filter((option) => ids.has(option.id))
        .map((option) => option.text.trim())
        .join('; ');
    }
    case 'true-false':
      if (typeof question.answerBoolean !== 'boolean') return '';
      return question.answerBoolean ? 'True' : 'False';
    case 'fill-blank':
      return (question.blanks ?? [])
        .map((blank, index) => `${index + 1}. ${blank.answer.trim()}`)
        .join('; ');
    case 'definition':
    case 'short-answer':
    case 'essay':
      return question.referenceAnswer?.trim() ?? '';
    case 'matching':
      return (question.pairs ?? [])
        .map((pair) => `${pair.left.trim()} → ${pair.right.trim()}`)
        .join('; ');
    case 'numerical': {
      if (!question.numerical) return '';
      return `${formatNumber(question.numerical.answer.value)} ${question.numerical.answer.unit}`.trim();
    }
    default:
      return '';
  }
}
