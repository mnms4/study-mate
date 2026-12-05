import type { QuestionSource } from './questions';

export type ExamAttemptStatus = 'in-progress' | 'submitted' | 'expired';

export type QuestionOutcome = 'correct' | 'incorrect' | 'unanswered' | 'needs-review';

/** A student's answer. Fields are used according to the question type. */
export interface ExamAnswer {
  selectedOptionId?: string;
  selectedOptionIds?: string[];
  answerBoolean?: boolean;
  blanks?: string[];
  /** Left pair id -> selected right pair id. */
  pairs?: Record<string, string>;
  numericValue?: number;
  unit?: string;
  /** Short answer, essay, definition and other typed responses. */
  text?: string;
}

export interface ManualReview {
  score: number;
  note?: string;
  reviewedAt: number;
}

export interface RubricCriterionResult {
  criterionId: string;
  label: string;
  required: boolean;
  points: number;
  earned: number;
  matchedKeywords: string[];
}

export interface QuestionResult {
  questionId: string;
  outcome: QuestionOutcome;
  earned: number;
  max: number;
  answer: ExamAnswer;
  correctAnswer: string;
  feedback: string;
  rubric?: RubricCriterionResult[];
  source?: QuestionSource;
  explanation?: string;
  reviewed?: ManualReview;
}

export interface TopicPerformance {
  topic: string;
  total: number;
  correct: number;
  needsReview: number;
  earned: number;
  max: number;
  percentage: number;
}

export interface ExamResult {
  totalScore: number;
  maxScore: number;
  percentage: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  needsReview: number;
  timeSpentSeconds: number;
  topics: TopicPerformance[];
  questionResults: QuestionResult[];
  gradedAt: number;
  /** Keyword matching is a review aid, not a claim of semantic understanding. */
  gradingNote: string;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  status: ExamAttemptStatus;
  startedAt: number;
  deadlineAt: number;
  submittedAt?: number;
  updatedAt: number;
  answers: Record<string, ExamAnswer>;
  reviews: Record<string, ManualReview>;
  result?: ExamResult;
}
