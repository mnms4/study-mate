import type { ExamAnswer, ExamAttempt, ManualReview } from '@/types';
import { newId } from '@/utils/id';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { gradeAttempt } from './grade';

export class AttemptError extends Error {
  readonly code: 'missing-exam' | 'missing-attempt' | 'not-in-progress' | 'invalid-review';

  constructor(code: AttemptError['code']) {
    super(code);
    this.name = 'AttemptError';
    this.code = code;
  }
}

export function remainingSeconds(attempt: Pick<ExamAttempt, 'deadlineAt'>, now = Date.now()): number {
  return Math.max(0, Math.ceil((attempt.deadlineAt - now) / 1000));
}

export function isAttemptExpired(
  attempt: Pick<ExamAttempt, 'deadlineAt'>,
  now = Date.now(),
): boolean {
  return now >= attempt.deadlineAt;
}

export async function getAttempt(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamAttempt | undefined> {
  return database.examAttempts.get(id);
}

export async function getActiveAttempt(
  examId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamAttempt | undefined> {
  return database.examAttempts.where('[examId+status]').equals([examId, 'in-progress']).first();
}

export async function listAttemptsForExam(
  examId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExamAttempt[]> {
  const attempts = await database.examAttempts.where('examId').equals(examId).toArray();
  return attempts.sort((a, b) => b.startedAt - a.startedAt);
}

/**
 * Starts a new attempt or resumes the unfinished one. If an unfinished attempt
 * is already past its deadline it is graded immediately and returned, so a
 * refresh cannot create a second clock.
 */
export async function startAttempt(
  examId: string,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<ExamAttempt> {
  await database.transaction(
    'rw',
    [database.exams, database.examAttempts],
    async () => {
      const exam = await database.exams.get(examId);
      if (!exam) throw new AttemptError('missing-exam');
      const active = await database.examAttempts
        .where('[examId+status]')
        .equals([examId, 'in-progress'])
        .first();
      if (active) {
        if (active.deadlineAt <= now) {
          if (!active.result) {
            const result = gradeAttempt(exam, active, active.deadlineAt);
            await database.examAttempts.put({
              ...active,
              status: 'expired',
              submittedAt: active.deadlineAt,
              updatedAt: now,
              result,
            });
            if (exam.status === 'ready') {
              await database.exams.put({
                ...exam,
                status: 'completed',
                completedAt: active.deadlineAt,
                updatedAt: now,
              });
            }
          }
        }
        return;
      }
      const startedAt = now;
      const attempt: ExamAttempt = {
        id: newId(),
        examId,
        status: 'in-progress',
        startedAt,
        deadlineAt: startedAt + exam.durationMinutes * 60 * 1000,
        updatedAt: startedAt,
        answers: {},
        reviews: {},
      };
      await database.examAttempts.put(attempt);
    },
  );
  const active = await getActiveAttempt(examId, database);
  if (active) return active;
  const latest = (await listAttemptsForExam(examId, database))[0];
  if (!latest) throw new AttemptError('missing-attempt');
  return latest;
}

/** Persists the full answer map; called after a short autosave debounce. */
export async function saveAttemptAnswers(
  attemptId: string,
  answers: Record<string, ExamAnswer>,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<ExamAttempt | null> {
  const attempt = await database.examAttempts.get(attemptId);
  if (!attempt) return null;
  if (attempt.status !== 'in-progress') return attempt;
  if (attempt.deadlineAt <= now) {
    return submitAttempt(attemptId, database, now, true);
  }
  const updated: ExamAttempt = {
    ...attempt,
    answers: { ...answers },
    updatedAt: now,
  };
  await database.examAttempts.put(updated);
  return updated;
}

export async function submitAttempt(
  attemptId: string,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
  forceExpired = false,
): Promise<ExamAttempt> {
  const attempt = await database.examAttempts.get(attemptId);
  if (!attempt) throw new AttemptError('missing-attempt');
  if (attempt.status !== 'in-progress') return attempt;
  const exam = await database.exams.get(attempt.examId);
  if (!exam) throw new AttemptError('missing-exam');

  const expired = forceExpired || attempt.deadlineAt <= now;
  const submittedAt = expired ? Math.min(now, attempt.deadlineAt) : now;
  const finalized: ExamAttempt = {
    ...attempt,
    status: expired ? 'expired' : 'submitted',
    submittedAt,
    updatedAt: now,
  };
  finalized.result = gradeAttempt(exam, finalized, submittedAt);
  await database.examAttempts.put(finalized);
  if (exam.status === 'ready') {
    await database.exams.put({
      ...exam,
      status: 'completed',
      completedAt: submittedAt,
      updatedAt: now,
    });
  }
  return finalized;
}

/** Allows a person to override a provisional short-answer/essay score. */
export async function reviewAttemptQuestion(
  attemptId: string,
  questionId: string,
  score: number,
  note: string | undefined,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<ExamAttempt> {
  const attempt = await database.examAttempts.get(attemptId);
  if (!attempt) throw new AttemptError('missing-attempt');
  if (attempt.status === 'in-progress') throw new AttemptError('not-in-progress');
  const exam = await database.exams.get(attempt.examId);
  if (!exam) throw new AttemptError('missing-exam');
  const question = exam.questions.find((entry) => entry.questionId === questionId);
  if (!question) throw new AttemptError('invalid-review');
  if (!Number.isFinite(score) || score < 0 || score > question.marks) {
    throw new AttemptError('invalid-review');
  }
  const review: ManualReview = {
    score,
    ...(note?.trim() ? { note: note.trim() } : {}),
    reviewedAt: now,
  };
  const updated: ExamAttempt = {
    ...attempt,
    reviews: { ...attempt.reviews, [questionId]: review },
    updatedAt: now,
  };
  updated.result = gradeAttempt(exam, updated, attempt.submittedAt ?? now);
  await database.examAttempts.put(updated);
  return updated;
}
