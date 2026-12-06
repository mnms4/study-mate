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

/** Student-facing difficulty preference for automatic exam generation. */
export type ExamDifficultyPreference = 'easy' | 'medium' | 'hard' | 'mixed';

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

/**
 * A record of how an automatically prepared exam was built. Optional so exams
 * created before this feature, and restored backups, remain valid.
 */
export interface ExamGenerationSummary {
  subjectId: string;
  subjectName: string;
  documentIds: string[];
  documentNames: string[];
  requestedCount: number;
  actualCount: number;
  difficulty: ExamDifficultyPreference;
  types: QuestionType[];
  reusedCount: number;
  newlyGeneratedCount: number;
  rejectedCount: number;
  coverage: { documentId: string; documentName: string; questionCount: number }[];
  createdAt: number;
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
  generation?: ExamGenerationSummary;
}

export interface ExamTemplate {
  id: string;
  name: string;
  config: ExamConfig;
  createdAt: number;
  updatedAt: number;
}
