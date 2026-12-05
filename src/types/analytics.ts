import type { ExamAttemptStatus } from './attempts';
import type { FlashcardRating } from './flashcards';
import type { QuestionType } from './questions';

export type StudyTaskStatus = 'open' | 'completed';

/** A local planner task. Deadlines are stored as local end-of-day timestamps. */
export interface StudyTask {
  id: string;
  title: string;
  subjectId?: string;
  subjectName?: string;
  notes?: string;
  dueAt: number;
  status: StudyTaskStatus;
  completedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type TopicConfidence = 'strong' | 'developing' | 'weak' | 'insufficient';

export interface TopicAnalytics {
  topic: string;
  questions: number;
  attempts: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  needsReview: number;
  earned: number;
  max: number;
  percentage: number;
  confidence: TopicConfidence;
  repeatedMistakes: number;
  /** True when the source question had no reliable topic tag. */
  unclassified?: boolean;
  /** Lectures that supplied questions for this topic. */
  documentNames?: string[];
  /** Incorrect answers grouped by question type. */
  incorrectTypes?: Partial<Record<QuestionType, number>>;
}

export type LectureProgressStatus =
  | 'not-studied'
  | 'studied-not-assessed'
  | 'insufficient'
  | 'developing'
  | 'strong'
  | 'weak';

export interface LectureProgress {
  documentId: string;
  name: string;
  subjectId?: string;
  subjectName?: string;
  /** Graded questions, excluding unanswered questions. */
  assessedQuestions: number;
  attempts: number;
  earned: number;
  max: number;
  /** Null when no graded evidence exists; never treated as zero performance. */
  percentage: number | null;
  status: LectureProgressStatus;
  weakTopics: string[];
}

export interface QuestionMistake {
  questionId: string;
  prompt: string;
  subjectName: string;
  topics: string[];
  attempts: number;
  incorrect: number;
  accuracy: number;
  lastIncorrectAt?: number;
}

export interface SubjectProgress {
  subjectId: string;
  name: string;
  documents: number;
  questions: number;
  approvedQuestions: number;
  attempts: number;
  averageScore: number | null;
  bestScore: number | null;
  cards: number;
  dueCards: number;
  openTasks: number;
  lastActivityAt?: number;
}

export interface ExamHistoryEntry {
  attemptId: string;
  examId: string;
  examTitle: string;
  submittedAt: number;
  status: ExamAttemptStatus;
  score: number;
  maxScore: number;
  percentage: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  timeSpentSeconds: number;
}

export interface DailyActivity {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  at: number;
  activityEvents: number;
  exams: number;
  reviews: number;
  tasksCompleted: number;
  total: number;
}

export interface RevisionDay {
  date: string;
  at: number;
  total: number;
  ratings: Record<FlashcardRating, number>;
}

export interface UpcomingRevision {
  date: string;
  at: number;
  count: number;
}

export interface LearningAnalytics {
  generatedAt: number;
  subjectCount: number;
  documentCount: number;
  questionCount: number;
  completedExams: number;
  completedAttempts: number;
  averageScore: number | null;
  bestScore: number | null;
  totalStudySeconds: number;
  reviewCount: number;
  pendingCards: number;
  currentStreak: number;
  longestStreak: number;
  topics: TopicAnalytics[];
  questionPerformance: QuestionMistake[];
  repeatedMistakes: QuestionMistake[];
  subjectProgress: SubjectProgress[];
  lectures?: LectureProgress[];
  examHistory: ExamHistoryEntry[];
  scoreTrend: ExamHistoryEntry[];
  dailyActivity: DailyActivity[];
  revisionHistory: RevisionDay[];
  upcomingRevisions: UpcomingRevision[];
  tasks: StudyTask[];
}
