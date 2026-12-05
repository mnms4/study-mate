import type { ExtractedItemType } from './intelligence';

export type QuestionType =
  | 'mcq'
  | 'true-false'
  | 'fill-blank'
  | 'definition'
  | 'matching'
  | 'short-answer'
  | 'numerical'
  | 'multiple-answer'
  | 'essay';

export type QuestionOrigin = 'generated' | 'manual' | 'imported';

export type QuestionStatus = 'draft' | 'needs-review' | 'approved' | 'rejected';

export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

export type QuestionSourceType =
  | 'definition'
  | 'scientific-term'
  | 'abbreviation'
  | 'statement'
  | 'numbered-process'
  | 'formula'
  | 'unit'
  | 'student-passage'
  | 'manual';

export type QuestionValidationStatus = 'valid' | 'needs-review' | 'invalid';

export type QuestionIssueCode =
  | 'missing-answer'
  | 'missing-source'
  | 'invalid-options'
  | 'duplicate-options'
  | 'multiple-correct-options'
  | 'ambiguous-answer'
  | 'duplicate-question'
  | 'invalid-blank'
  | 'invalid-matching'
  | 'invalid-numerical'
  | 'unsupported-type'
  | 'reported-ambiguous';

export interface QuestionValidationIssue {
  code: QuestionIssueCode;
  message: string;
  severity: 'warning' | 'error';
}

export interface QuestionValidation {
  status: QuestionValidationStatus;
  issues: QuestionValidationIssue[];
  checkedAt: number;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface QuestionBlank {
  id: string;
  answer: string;
  alternatives: string[];
}

export interface QuestionMatchPair {
  id: string;
  left: string;
  right: string;
}

export interface NumericalGivenValue {
  symbol: string;
  meaning: string;
  value: number;
  unit: string;
}

export interface NumericalInputRange {
  symbol: string;
  min: number;
  max: number;
  unit: string;
}

export interface NumericalAnswer {
  value: number;
  unit: string;
  tolerance: number;
}

export interface QuestionNumerical {
  formula: string;
  targetSymbol: string;
  targetMeaning: string;
  given: NumericalGivenValue[];
  answer: NumericalAnswer;
  solutionSteps: string[];
  ranges: NumericalInputRange[];
}

/**
 * A question's traceable origin. `passage` is the exact extracted text (or the
 * student-selected passage) used to build the question.
 */
export interface QuestionSource {
  type: QuestionSourceType;
  documentId: string;
  subjectId: string;
  page?: number;
  sectionId?: string;
  sectionTitle?: string;
  passage: string;
  /** Optional external citation for a manually authored question. */
  reference?: string;
  itemId?: string;
  itemType?: ExtractedItemType;
  term?: string;
  definition?: string;
}

export interface RubricCriterion {
  id: string;
  label: string;
  /** Alternative accepted keywords/phrases for this concept. */
  keywords: string[];
  required: boolean;
  points: number;
}

/** Structured rubric for short-answer and essay review. */
export interface QuestionRubric {
  criteria: RubricCriterion[];
  /** Shown to reviewers to avoid overstating what keyword matching can prove. */
  note?: string;
}

export interface Question {
  id: string;
  documentId: string;
  subjectId: string;
  type: QuestionType;
  origin?: QuestionOrigin;
  topics?: string[];
  marks?: number;
  gradingRules?: string;
  rubric?: QuestionRubric;
  status: QuestionStatus;
  difficulty: QuestionDifficulty;
  prompt: string;
  options?: QuestionOption[];
  correctOptionId?: string;
  correctOptionIds?: string[];
  answerBoolean?: boolean;
  blanks?: QuestionBlank[];
  pairs?: QuestionMatchPair[];
  referenceAnswer?: string;
  answerCriteria?: string[];
  /** Human-readable answer key, always derived from the structured answer. */
  answerReference: string;
  numerical?: QuestionNumerical;
  explanation?: string;
  source: QuestionSource;
  /** Named deterministic generator rule. */
  rule: string;
  /** Prompt/option template used by this question. */
  template: string;
  validation: QuestionValidation;
  fingerprint: string;
  reportedAmbiguous?: boolean;
  createdAt: number;
  updatedAt: number;
  approvedAt?: number;
}

export interface QuestionReport {
  id: string;
  questionId: string;
  documentId: string;
  note: string;
  createdAt: number;
}

export type QuestionContentPatch = Partial<
  Pick<
    Question,
    | 'prompt'
    | 'options'
    | 'correctOptionId'
    | 'correctOptionIds'
    | 'answerBoolean'
    | 'blanks'
    | 'pairs'
    | 'referenceAnswer'
    | 'answerCriteria'
    | 'numerical'
    | 'explanation'
    | 'difficulty'
    | 'topics'
    | 'gradingRules'
    | 'rubric'
    | 'marks'
  >
> & {
  /** Optional external citation; manual questions may have no source. */
  sourceReference?: string;
};

export interface ManualQuestionInput {
  documentId: string;
  type: QuestionType;
  difficulty: QuestionDifficulty;
  prompt: string;
  topics?: string[];
  marks?: number;
  options?: QuestionOption[];
  correctOptionId?: string;
  correctOptionIds?: string[];
  answerBoolean?: boolean;
  blanks?: QuestionBlank[];
  pairs?: QuestionMatchPair[];
  referenceAnswer?: string;
  answerCriteria?: string[];
  numerical?: QuestionNumerical;
  explanation?: string;
  gradingRules?: string;
  rubric?: QuestionRubric;
  sourceReference?: string;
  sourcePassage?: string;
  page?: number;
}
