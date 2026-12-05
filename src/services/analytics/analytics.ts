import type {
  ActivityEntry,
  ActivityType,
  DailyActivity,
  DocumentMeta,
  ExamAttempt,
  ExamHistoryEntry,
  ExamRecord,
  Flashcard,
  FlashcardDeck,
  FlashcardRating,
  FlashcardReview,
  LearningAnalytics,
  LectureProgress,
  LectureProgressStatus,
  Question,
  QuestionMistake,
  QuestionType,
  RevisionDay,
  StudyTask,
  Subject,
  SubjectProgress,
  TopicAnalytics,
  TopicConfidence,
  UpcomingRevision,
} from '@/types';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { UNCLASSIFIED_TOPIC } from './topic-label';

export const TOPIC_MIN_SAMPLES = 3;
export const TOPIC_STRONG_PERCENT = 80;
export const TOPIC_WEAK_PERCENT = 60;
export const ACTIVITY_DAYS = 14;

export interface AnalyticsData {
  subjects: Subject[];
  documents: DocumentMeta[];
  questions: Question[];
  exams: ExamRecord[];
  attempts: ExamAttempt[];
  decks: FlashcardDeck[];
  cards: Flashcard[];
  reviews: FlashcardReview[];
  activity: ActivityEntry[];
  tasks: StudyTask[];
}

export function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function localDateKey(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addLocalDays(timestamp: number, days: number): number {
  const date = new Date(timestamp);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function completedAttempts(attempts: readonly ExamAttempt[]): ExamAttempt[] {
  return attempts.filter(
    (attempt) => attempt.status !== 'in-progress' && attempt.result !== undefined,
  );
}

function topicConfidence(questions: number, percentage: number): TopicConfidence {
  if (questions < TOPIC_MIN_SAMPLES) return 'insufficient';
  if (percentage >= TOPIC_STRONG_PERCENT) return 'strong';
  if (percentage < TOPIC_WEAK_PERCENT) return 'weak';
  return 'developing';
}

export function calculateStreaks(
  activeDays: ReadonlySet<string>,
  now = Date.now(),
): { current: number; longest: number } {
  if (activeDays.size === 0) return { current: 0, longest: 0 };
  const sorted = [...activeDays].sort();
  let longest = 1;
  let run = 1;
  for (let index = 1; index < sorted.length; index += 1) {
    const [previousYear, previousMonth, previousDay] = sorted[index - 1]!.split('-').map(Number);
    const previous = new Date(previousYear!, previousMonth! - 1, previousDay!).getTime();
    const [currentYear, currentMonth, currentDay] = sorted[index]!.split('-').map(Number);
    const current = new Date(currentYear!, currentMonth! - 1, currentDay!).getTime();
    if (addLocalDays(previous, 1) === current) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 1;
    }
  }

  let cursor = startOfLocalDay(now);
  if (!activeDays.has(localDateKey(cursor))) {
    cursor = addLocalDays(cursor, -1);
    if (!activeDays.has(localDateKey(cursor))) return { current: 0, longest };
  }
  let current = 0;
  while (activeDays.has(localDateKey(cursor))) {
    current += 1;
    cursor = addLocalDays(cursor, -1);
  }
  return { current, longest };
}

export function analyzeLearning(data: AnalyticsData, now = Date.now()): LearningAnalytics {
  const completed = completedAttempts(data.attempts);
  const examsById = new Map(data.exams.map((exam) => [exam.id, exam]));
  const deckSubjectById = new Map(data.decks.map((deck) => [deck.id, deck.subjectId]));
  const documentNameById = new Map(data.documents.map((document) => [document.id, document.name]));
  const subjectNameById = new Map(data.subjects.map((subject) => [subject.id, subject.name]));

  const percentages = completed.map((attempt) => attempt.result!.percentage);
  const averageScore =
    percentages.length > 0
      ? round(percentages.reduce((sum, value) => sum + value, 0) / percentages.length)
      : null;
  const bestScore = percentages.length > 0 ? Math.max(...percentages) : null;

  const examHistory: ExamHistoryEntry[] = completed
    .map((attempt) => {
      const result = attempt.result!;
      const exam = examsById.get(attempt.examId);
      return {
        attemptId: attempt.id,
        examId: attempt.examId,
        examTitle: exam?.title ?? 'Deleted exam',
        submittedAt: attempt.submittedAt ?? result.gradedAt,
        status: attempt.status,
        score: result.totalScore,
        maxScore: result.maxScore,
        percentage: result.percentage,
        correct: result.correct,
        incorrect: result.incorrect,
        unanswered: result.unanswered,
        timeSpentSeconds: result.timeSpentSeconds,
      };
    })
    .sort((a, b) => b.submittedAt - a.submittedAt);

  const topicMap = new Map<
    string,
    {
      questions: number;
      attempts: Set<string>;
      correct: number;
      incorrect: number;
      unanswered: number;
      needsReview: number;
      earned: number;
      max: number;
      repeatedMistakes: number;
      documents: Set<string>;
      incorrectTypes: Partial<Record<QuestionType, number>>;
    }
  >();
  const questionMap = new Map<
    string,
    {
      prompt: string;
      subjectName: string;
      topics: string[];
      attempts: number;
      incorrect: number;
      lastIncorrectAt?: number;
    }
  >();

  const viewedDocumentIds = new Set(
    data.activity
      .filter((entry) => entry.type === 'document.viewed' && entry.documentId)
      .map((entry) => entry.documentId as string),
  );
  const lectureMap = new Map<
    string,
    {
      documentId: string;
      name: string;
      subjectId?: string;
      subjectName?: string;
      assessedQuestions: number;
      attempts: Set<string>;
      earned: number;
      max: number;
      studied: boolean;
      topics: Map<string, { assessed: number; earned: number; max: number }>;
    }
  >();
  const ensureLecture = (
    documentId: string,
    fallbackName: string,
    subjectId?: string,
    fallbackSubjectName?: string,
  ) => {
    const existing = lectureMap.get(documentId);
    if (existing) return existing;
    const metadata = data.documents.find((document) => document.id === documentId);
    const subjectName =
      (metadata ? subjectNameById.get(metadata.subjectId) : undefined) ??
      (subjectId ? subjectNameById.get(subjectId) : undefined) ??
      fallbackSubjectName;
    const entry = {
      documentId,
      name: metadata?.name ?? fallbackName,
      ...(metadata?.subjectId ?? subjectId ? { subjectId: metadata?.subjectId ?? subjectId } : {}),
      ...(subjectName ? { subjectName } : {}),
      assessedQuestions: 0,
      attempts: new Set<string>(),
      earned: 0,
      max: 0,
      studied:
        Boolean(metadata?.lastAccessedAt) || viewedDocumentIds.has(documentId),
      topics: new Map<string, { assessed: number; earned: number; max: number }>(),
    };
    lectureMap.set(documentId, entry);
    return entry;
  };

  for (const document of data.documents) {
    ensureLecture(document.id, document.name, document.subjectId);
  }

  for (const attempt of completed) {
    const exam = examsById.get(attempt.examId);
    if (!exam) continue;
    const snapshots = new Map(exam.questions.map((question) => [question.questionId, question]));
    for (const result of attempt.result!.questionResults) {
      const question = snapshots.get(result.questionId);
      if (!question) continue;
      const topics = question.topics.length > 0 ? question.topics : [UNCLASSIFIED_TOPIC];
      const documentName = question.documentId
        ? (documentNameById.get(question.documentId) ?? question.documentName)
        : question.documentName;
      topics.forEach((topic) => {
        const current = topicMap.get(topic) ?? {
          questions: 0,
          attempts: new Set<string>(),
          correct: 0,
          incorrect: 0,
          unanswered: 0,
          needsReview: 0,
          earned: 0,
          max: 0,
          repeatedMistakes: 0,
          documents: new Set<string>(),
          incorrectTypes: {},
        };
        if (result.outcome !== 'unanswered') current.questions += 1;
        current.attempts.add(attempt.id);
        current.earned += result.earned;
        current.max += result.max;
        current.documents.add(documentName);
        if (result.outcome === 'correct') current.correct += 1;
        if (result.outcome === 'incorrect') {
          current.incorrect += 1;
          current.incorrectTypes[question.type] =
            (current.incorrectTypes[question.type] ?? 0) + 1;
        }
        if (result.outcome === 'unanswered') current.unanswered += 1;
        if (result.outcome === 'needs-review') current.needsReview += 1;
        topicMap.set(topic, current);
      });

      if (question.documentId) {
        const lecture = ensureLecture(
          question.documentId,
          question.documentName,
          question.subjectId,
          question.subjectName,
        );
        lecture.attempts.add(attempt.id);
        lecture.earned += result.earned;
        lecture.max += result.max;
        if (result.outcome !== 'unanswered') lecture.assessedQuestions += 1;
        for (const topic of topics) {
          if (topic === UNCLASSIFIED_TOPIC) continue;
          const topicEntry = lecture.topics.get(topic) ?? { assessed: 0, earned: 0, max: 0 };
          if (result.outcome !== 'unanswered') topicEntry.assessed += 1;
          topicEntry.earned += result.earned;
          topicEntry.max += result.max;
          lecture.topics.set(topic, topicEntry);
        }
      }

      const questionEntry = questionMap.get(result.questionId) ?? {
        prompt: question.prompt,
        subjectName: question.subjectName,
        topics,
        attempts: 0,
        incorrect: 0,
      };
      questionEntry.attempts += 1;
      if (result.outcome === 'incorrect') {
        questionEntry.incorrect += 1;
        questionEntry.lastIncorrectAt = attempt.submittedAt ?? attempt.result!.gradedAt;
      }
      questionMap.set(result.questionId, questionEntry);
    }
  }

  const questionPerformance: QuestionMistake[] = [...questionMap.entries()]
    .map(([questionId, value]) => ({
      questionId,
      prompt: value.prompt,
      subjectName: value.subjectName,
      topics: value.topics,
      attempts: value.attempts,
      incorrect: value.incorrect,
      accuracy: value.attempts > 0 ? round(((value.attempts - value.incorrect) / value.attempts) * 100) : 0,
      ...(value.lastIncorrectAt !== undefined ? { lastIncorrectAt: value.lastIncorrectAt } : {}),
    }))
    .sort((a, b) => b.incorrect - a.incorrect || a.accuracy - b.accuracy);
  const repeatedMistakes = questionPerformance.filter((question) => question.incorrect >= 2);

  for (const entry of topicMap.values()) {
    entry.repeatedMistakes = repeatedMistakes.filter((mistake) =>
      mistake.topics.some((topic) => topicMap.get(topic) === entry),
    ).length;
  }

  const topics: TopicAnalytics[] = [...topicMap.entries()]
    .map(([topic, value]) => {
      const percentage = value.max > 0 ? round((value.earned / value.max) * 100) : 0;
      return {
        topic,
        questions: value.questions,
        attempts: value.attempts.size,
        correct: value.correct,
        incorrect: value.incorrect,
        unanswered: value.unanswered,
        needsReview: value.needsReview,
        earned: round(value.earned, 2),
        max: round(value.max, 2),
        percentage,
        confidence: topicConfidence(value.questions, percentage),
        repeatedMistakes: value.repeatedMistakes,
        unclassified: topic === UNCLASSIFIED_TOPIC,
        documentNames: [...value.documents].sort(),
        incorrectTypes: value.incorrectTypes,
      };
    })
    .sort((a, b) => {
      if (a.unclassified !== b.unclassified) return a.unclassified ? 1 : -1;
      return a.topic.localeCompare(b.topic);
    });

  const lectures: LectureProgress[] = [...lectureMap.values()]
    .map((lecture) => {
      const percentage =
        lecture.assessedQuestions > 0 && lecture.max > 0
          ? round((lecture.earned / lecture.max) * 100)
          : null;
      let status: LectureProgressStatus;
      if (lecture.assessedQuestions === 0) {
        status = lecture.studied ? 'studied-not-assessed' : 'not-studied';
      } else if (percentage === null || lecture.assessedQuestions < TOPIC_MIN_SAMPLES) {
        status = 'insufficient';
      } else if (percentage >= TOPIC_STRONG_PERCENT) {
        status = 'strong';
      } else if (percentage < TOPIC_WEAK_PERCENT) {
        status = 'weak';
      } else {
        status = 'developing';
      }
      const weakTopics = [...lecture.topics.entries()]
        .filter(([, value]) => {
          return (
            value.assessed >= TOPIC_MIN_SAMPLES &&
            value.max > 0 &&
            (value.earned / value.max) * 100 < TOPIC_WEAK_PERCENT
          );
        })
        .map(([topic]) => topic)
        .sort();
      return {
        documentId: lecture.documentId,
        name: lecture.name,
        ...(lecture.subjectId ? { subjectId: lecture.subjectId } : {}),
        ...(lecture.subjectName ? { subjectName: lecture.subjectName } : {}),
        assessedQuestions: lecture.assessedQuestions,
        attempts: lecture.attempts.size,
        earned: round(lecture.earned, 2),
        max: round(lecture.max, 2),
        percentage,
        status,
        weakTopics,
      };
    })
    .sort(
      (a, b) =>
        (a.subjectName ?? '').localeCompare(b.subjectName ?? '') ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );

  const subjectProgress: SubjectProgress[] = data.subjects.map((subject) => {
    const documents = data.documents.filter((document) => document.subjectId === subject.id);
    const questions = data.questions.filter((question) => question.subjectId === subject.id);
    const attempts = new Set<string>();
    let earned = 0;
    let max = 0;
    let best: number | null = null;
    for (const attempt of completed) {
      const exam = examsById.get(attempt.examId);
      if (!exam) continue;
      let attemptEarned = 0;
      let attemptMax = 0;
      for (const result of attempt.result!.questionResults) {
        const question = exam.questions.find((entry) => entry.questionId === result.questionId);
        if (
          !question ||
          (question.subjectId !== subject.id && question.subjectName !== subject.name)
        ) {
          continue;
        }
        attemptEarned += result.earned;
        attemptMax += result.max;
      }
      if (attemptMax > 0) {
        attempts.add(attempt.id);
        earned += attemptEarned;
        max += attemptMax;
        const percentage = round((attemptEarned / attemptMax) * 100);
        best = best === null ? percentage : Math.max(best, percentage);
      }
    }
    const cards = data.cards.filter(
      (card) =>
        card.subjectId === subject.id ||
        (!card.subjectId && deckSubjectById.get(card.deckId) === subject.id),
    );
    const lastActivityCandidates = [
      subject.lastAccessedAt ?? 0,
      ...documents.map((document) => document.lastAccessedAt ?? document.updatedAt),
      ...data.reviews
        .filter((review) => cards.some((card) => card.id === review.cardId))
        .map((review) => review.reviewedAt),
      ...data.tasks
        .filter((task) => task.subjectId === subject.id)
        .map((task) => task.updatedAt),
      ...completed
        .filter((attempt) => attempts.has(attempt.id))
        .map((attempt) => attempt.submittedAt ?? attempt.result!.gradedAt),
    ];
    const lastActivityAt = Math.max(0, ...lastActivityCandidates);
    return {
      subjectId: subject.id,
      name: subject.name,
      documents: documents.length,
      questions: questions.length,
      approvedQuestions: questions.filter((question) => question.status === 'approved').length,
      attempts: attempts.size,
      averageScore: max > 0 ? round((earned / max) * 100) : null,
      bestScore: best,
      cards: cards.length,
      dueCards: cards.filter((card) => card.schedule.dueAt <= now).length,
      openTasks: data.tasks.filter((task) => task.subjectId === subject.id && task.status === 'open')
        .length,
      ...(lastActivityAt > 0 ? { lastActivityAt } : {}),
    };
  });

  const dayStarts: number[] = [];
  for (let offset = ACTIVITY_DAYS - 1; offset >= 0; offset -= 1) {
    dayStarts.push(startOfLocalDay(addLocalDays(now, -offset)));
  }
  const dailyMap = new Map<string, DailyActivity>();
  for (const start of dayStarts) {
    const date = localDateKey(start);
    dailyMap.set(date, {
      date,
      at: start,
      activityEvents: 0,
      exams: 0,
      reviews: 0,
      tasksCompleted: 0,
      total: 0,
    });
  }
  const bump = (timestamp: number, field: 'activityEvents' | 'exams' | 'reviews' | 'tasksCompleted') => {
    const entry = dailyMap.get(localDateKey(timestamp));
    if (!entry) return;
    entry[field] += 1;
    entry.total += 1;
  };
  for (const entry of data.activity) bump(entry.at, 'activityEvents');
  for (const attempt of completed) {
    bump(attempt.submittedAt ?? attempt.result!.gradedAt, 'exams');
  }
  for (const review of data.reviews) bump(review.reviewedAt, 'reviews');
  for (const task of data.tasks) {
    if (task.status === 'completed' && task.completedAt) bump(task.completedAt, 'tasksCompleted');
  }
  const dailyActivity = [...dailyMap.values()];

  const revisionMap = new Map<string, RevisionDay>();
  const emptyRatings = (): Record<FlashcardRating, number> => ({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });
  for (const start of dayStarts) {
    const date = localDateKey(start);
    revisionMap.set(date, { date, at: start, total: 0, ratings: emptyRatings() });
  }
  for (const review of data.reviews) {
    const entry = revisionMap.get(localDateKey(review.reviewedAt));
    if (!entry) continue;
    entry.total += 1;
    entry.ratings[review.rating] += 1;
  }
  const revisionHistory = [...revisionMap.values()];

  const upcomingMap = new Map<string, UpcomingRevision>();
  for (const card of data.cards) {
    const dueAt = card.schedule.dueAt;
    if (dueAt < startOfLocalDay(now) || dueAt > addLocalDays(now, 14)) continue;
    const date = localDateKey(dueAt);
    const current = upcomingMap.get(date) ?? {
      date,
      at: startOfLocalDay(dueAt),
      count: 0,
    };
    current.count += 1;
    upcomingMap.set(date, current);
  }
  const upcomingRevisions = [...upcomingMap.values()].sort((a, b) => a.at - b.at);

  const activeDays = new Set<string>();
  const studyActivity: ReadonlySet<ActivityType> = new Set(['subject.viewed', 'document.viewed']);
  for (const entry of data.activity) {
    if (studyActivity.has(entry.type)) activeDays.add(localDateKey(entry.at));
  }
  for (const attempt of completed) {
    activeDays.add(localDateKey(attempt.submittedAt ?? attempt.result!.gradedAt));
  }
  for (const review of data.reviews) activeDays.add(localDateKey(review.reviewedAt));
  for (const task of data.tasks) {
    if (task.status === 'completed' && task.completedAt) {
      activeDays.add(localDateKey(task.completedAt));
    }
  }
  const streaks = calculateStreaks(activeDays, now);

  const completedExamIds = new Set(completed.map((attempt) => attempt.examId));

  return {
    generatedAt: now,
    subjectCount: data.subjects.length,
    documentCount: data.documents.length,
    questionCount: data.questions.length,
    completedExams: completedExamIds.size,
    completedAttempts: completed.length,
    averageScore,
    bestScore,
    totalStudySeconds: completed.reduce(
      (sum, attempt) => sum + attempt.result!.timeSpentSeconds,
      0,
    ),
    reviewCount: data.reviews.length,
    pendingCards: data.cards.filter((card) => card.schedule.dueAt <= now).length,
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
    topics,
    questionPerformance,
    repeatedMistakes,
    subjectProgress,
    lectures,
    examHistory,
    scoreTrend: [...examHistory.slice(0, 12)].reverse(),
    dailyActivity,
    revisionHistory,
    upcomingRevisions,
    tasks: [...data.tasks].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return a.dueAt - b.dueAt || a.createdAt - b.createdAt;
    }),
  };
}

export async function loadLearningAnalytics(
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<LearningAnalytics> {
  const [subjects, documents, questions, exams, attempts, decks, cards, reviews, activity, tasks] =
    await Promise.all([
      database.subjects.toArray(),
      database.documents.toArray(),
      database.questions.toArray(),
      database.exams.toArray(),
      database.examAttempts.toArray(),
      database.flashcardDecks.toArray(),
      database.flashcards.toArray(),
      database.flashcardReviews.toArray(),
      database.activity.toArray(),
      database.studyTasks.toArray(),
    ]);
  return analyzeLearning(
    { subjects, documents, questions, exams, attempts, decks, cards, reviews, activity, tasks },
    now,
  );
}
