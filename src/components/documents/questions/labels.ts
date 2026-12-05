import type { TranslationKey } from '@/i18n/en';
import type {
  QuestionDifficulty,
  QuestionIssueCode,
  QuestionSourceType,
  QuestionStatus,
  QuestionType,
  QuestionValidationStatus,
} from '@/types';

export const QUESTION_TYPE_KEYS: Record<QuestionType, TranslationKey> = {
  mcq: 'questions.type.mcq',
  'true-false': 'questions.type.trueFalse',
  'fill-blank': 'questions.type.fillBlank',
  definition: 'questions.type.definition',
  matching: 'questions.type.matching',
  'short-answer': 'questions.type.shortAnswer',
  numerical: 'questions.type.numerical',
  'multiple-answer': 'questions.type.multipleAnswer',
  essay: 'questions.type.essay',
};

export const QUESTION_STATUS_KEYS: Record<QuestionStatus, TranslationKey> = {
  draft: 'questions.status.draft',
  'needs-review': 'questions.status.needsReview',
  approved: 'questions.status.approved',
  rejected: 'questions.status.rejected',
};

export const QUESTION_DIFFICULTY_KEYS: Record<QuestionDifficulty, TranslationKey> = {
  easy: 'questions.difficulty.easy',
  medium: 'questions.difficulty.medium',
  hard: 'questions.difficulty.hard',
};

export const QUESTION_SOURCE_KEYS: Record<QuestionSourceType, TranslationKey> = {
  definition: 'questions.source.type.definition',
  'scientific-term': 'questions.source.type.scientific-term',
  abbreviation: 'questions.source.type.abbreviation',
  statement: 'questions.source.type.statement',
  'numbered-process': 'questions.source.type.numbered-process',
  formula: 'questions.source.type.formula',
  unit: 'questions.source.type.unit',
  'student-passage': 'questions.source.type.student-passage',
  manual: 'questions.source.type.manual',
};

export const QUESTION_VALIDATION_KEYS: Record<QuestionValidationStatus, TranslationKey> = {
  valid: 'questions.validation.valid',
  'needs-review': 'questions.validation.needs-review',
  invalid: 'questions.validation.invalid',
};

export const QUESTION_ISSUE_KEYS: Record<QuestionIssueCode, TranslationKey> = {
  'missing-answer': 'questions.issue.missing-answer',
  'missing-source': 'questions.issue.missing-source',
  'invalid-options': 'questions.issue.invalid-options',
  'duplicate-options': 'questions.issue.duplicate-options',
  'multiple-correct-options': 'questions.issue.multiple-correct-options',
  'ambiguous-answer': 'questions.issue.ambiguous-answer',
  'duplicate-question': 'questions.issue.duplicate-question',
  'invalid-blank': 'questions.issue.invalid-blank',
  'invalid-matching': 'questions.issue.invalid-matching',
  'invalid-numerical': 'questions.issue.invalid-numerical',
  'unsupported-type': 'questions.issue.unsupported-type',
  'reported-ambiguous': 'questions.issue.reported-ambiguous',
};
