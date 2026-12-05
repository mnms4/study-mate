import type {
  QuestionBlank,
  QuestionDifficulty,
  QuestionMatchPair,
  QuestionNumerical,
  QuestionOption,
  QuestionRubric,
  QuestionSource,
  QuestionType,
} from './questions';

export type ExamStatus = 'ready' | 'completed';

export interface ExamConfig {
  subjectIds: string[];
  documentIds: string[];
  topics: string[];
  types: QuestionType[];
  /** Number of questions to target per difficulty in auto-selection. */
  difficultyCounts: Record<QuestionDifficulty, number>;
  durationMinutes: number;
  marksPerQuestion: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
}

/** A frozen copy of the question data used by a saved exam. */
export interface ExamQuestionSnapshot {
  questionId: string;
  type: QuestionType;
  prompt: string;
  difficulty: QuestionDifficulty;
  marks: number;
  answerReference: string;
  correctOptionId?: string;
  correctOptionIds?: string[];
  answerBoolean?: boolean;
  blanks?: QuestionBlank[];
  pairs?: QuestionMatchPair[];
  numerical?: QuestionNumerical;
  referenceAnswer?: string;
  answerCriteria?: string[];
  gradingRules?: string;
  rubric?: QuestionRubric;
  explanation?: string;
  source?: QuestionSource;
  topics: string[];
  subjectId?: string;
  subjectName: string;
  documentId?: string;
  documentName: string;
  /** Options in presentation order. Empty for non-option question types. */
  options: QuestionOption[];
}

export interface ExamRecord {
  id: string;
  title: string;
  status: ExamStatus;
  config: ExamConfig;
  questions: ExamQuestionSnapshot[];
  totalMarks: number;
  durationMinutes: number;
  randomSeed: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface ExamTemplate {
  id: string;
  name: string;
  config: ExamConfig;
  createdAt: number;
  updatedAt: number;
}
