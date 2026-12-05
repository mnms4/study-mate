import type {
  ExamAnswer,
  ExamAttempt,
  ExamQuestionSnapshot,
  ExamRecord,
  ExamResult,
  ManualReview,
  QuestionResult,
  RubricCriterionResult,
  TopicPerformance,
} from '@/types';
import type { QuestionRubric, RubricCriterion } from '@/types/questions';
import { answersMatch, normalizeAnswer } from '@/services/questions/answers';
import { UNCLASSIFIED_TOPIC } from '@/services/analytics/topic-label';

export const GRADING_NOTE =
  'Deterministic rules score objective answers. Short-answer and essay keyword matching is a review aid only; it is not equivalent to understanding the answer.';

function hasText(value: string | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isAnswerEmpty(answer: ExamAnswer | undefined): boolean {
  if (!answer) return true;
  return (
    !hasText(answer.selectedOptionId) &&
    !(answer.selectedOptionIds && answer.selectedOptionIds.length > 0) &&
    typeof answer.answerBoolean !== 'boolean' &&
    !(answer.blanks && answer.blanks.some((blank) => blank.trim().length > 0)) &&
    !(answer.pairs && Object.values(answer.pairs).some(Boolean)) &&
    !(typeof answer.numericValue === 'number' && Number.isFinite(answer.numericValue)) &&
    !hasText(answer.text)
  );
}

function rubricFromQuestion(question: ExamQuestionSnapshot): QuestionRubric | null {
  if (question.rubric && question.rubric.criteria.length > 0) return question.rubric;
  const criteria: RubricCriterion[] = [];
  const concepts = question.answerCriteria ?? [];
  if (concepts.length > 0) {
    const points = Math.max(0.01, question.marks / concepts.length);
    concepts.forEach((concept, index) => {
      criteria.push({
        id: `fallback-${index + 1}`,
        label: concept,
        keywords: concept
          .split(/[,;]/)
          .map((entry) => entry.trim())
          .filter(Boolean),
        required: true,
        points,
      });
    });
  } else if (hasText(question.referenceAnswer)) {
    criteria.push({
      id: 'fallback-reference',
      label: question.referenceAnswer,
      keywords: [question.referenceAnswer],
      required: false,
      points: question.marks,
    });
  }
  return criteria.length > 0 ? { criteria, note: question.gradingRules } : null;
}

function gradeRubric(
  question: ExamQuestionSnapshot,
  text: string,
): { earned: number; criteria: RubricCriterionResult[]; rubric: QuestionRubric | null } {
  const rubric = rubricFromQuestion(question);
  if (!rubric) return { earned: 0, criteria: [], rubric: null };
  const normalizedText = normalizeAnswer(text);
  const criteria = rubric.criteria.map((criterion) => {
    const matchedKeywords = criterion.keywords.filter((keyword) => {
      const normalized = normalizeAnswer(keyword);
      return normalized.length > 0 && normalizedText.includes(normalized);
    });
    const earned = matchedKeywords.length > 0 ? Math.max(0, criterion.points) : 0;
    return {
      criterionId: criterion.id,
      label: criterion.label,
      required: criterion.required,
      points: Math.max(0, criterion.points),
      earned,
      matchedKeywords,
    };
  });
  const earned = Math.min(
    question.marks,
    criteria.reduce((sum, criterion) => sum + criterion.earned, 0),
  );
  return { earned, criteria, rubric };
}

function rubricText(question: ExamQuestionSnapshot, text: string | undefined) {
  const result = gradeRubric(question, text ?? '');
  return {
    suggested: result.earned,
    rubric: result.criteria,
    hasRubric: result.rubric !== null,
  };
}

function gradeQuestion(
  question: ExamQuestionSnapshot,
  answer: ExamAnswer | undefined,
  review: ManualReview | undefined,
): QuestionResult {
  const base = {
    questionId: question.questionId,
    max: question.marks,
    answer: answer ?? {},
    correctAnswer: question.answerReference,
    source: question.source,
    explanation: question.explanation,
  };
  if (isAnswerEmpty(answer)) {
    return {
      ...base,
      outcome: 'unanswered',
      earned: 0,
      feedback: 'No answer was submitted.',
    };
  }
  const submitted = answer as ExamAnswer;

  if (question.type === 'mcq') {
    const correct = submitted.selectedOptionId === question.correctOptionId;
    return {
      ...base,
      outcome: correct ? 'correct' : 'incorrect',
      earned: correct ? question.marks : 0,
      feedback: correct
        ? 'Selected option matches the answer key.'
        : 'Selected option does not match the answer key.',
    };
  }

  if (question.type === 'multiple-answer') {
    const expected = [...new Set(question.correctOptionIds ?? [])].sort();
    const actual = [...new Set(submitted.selectedOptionIds ?? [])].sort();
    const correct =
      expected.length > 0 &&
      expected.length === actual.length &&
      expected.every((id, index) => id === actual[index]);
    return {
      ...base,
      outcome: correct ? 'correct' : 'incorrect',
      earned: correct ? question.marks : 0,
      feedback: correct
        ? 'All required options were selected.'
        : 'The selected options do not exactly match the answer key.',
    };
  }

  if (question.type === 'true-false') {
    const correct =
      typeof question.answerBoolean === 'boolean' &&
      submitted.answerBoolean === question.answerBoolean;
    return {
      ...base,
      outcome: correct ? 'correct' : 'incorrect',
      earned: correct ? question.marks : 0,
      feedback: correct ? 'The truth value is correct.' : 'The truth value is incorrect.',
    };
  }

  if (question.type === 'fill-blank') {
    const blanks = question.blanks ?? [];
    const answers = submitted.blanks ?? [];
    const correct =
      blanks.length > 0 &&
      blanks.every((blank, index) =>
        answersMatch(blank.answer, answers[index] ?? '', blank.alternatives),
      );
    return {
      ...base,
      outcome: correct ? 'correct' : 'incorrect',
      earned: correct ? question.marks : 0,
      feedback: correct
        ? 'Every blank matches an accepted answer.'
        : 'One or more blanks do not match the accepted answer.',
    };
  }

  if (question.type === 'matching') {
    const pairs = question.pairs ?? [];
    const provided = submitted.pairs ?? {};
    const correct =
      pairs.length > 0 &&
      pairs.every((pair) => {
        const selected = provided[pair.id];
        return selected === pair.id || selected === pair.right;
      });
    return {
      ...base,
      outcome: correct ? 'correct' : 'incorrect',
      earned: correct ? question.marks : 0,
      feedback: correct ? 'Every pair is matched correctly.' : 'One or more pairs are mismatched.',
    };
  }

  if (question.type === 'numerical') {
    const numerical = question.numerical;
    const expectedUnit = normalizeAnswer(numerical?.answer.unit ?? '');
    const actualUnit = normalizeAnswer(submitted.unit ?? '');
    const unitCorrect = expectedUnit.length === 0 || expectedUnit === actualUnit;
    const tolerance = Math.max(0, numerical?.answer.tolerance ?? 0);
    const valueCorrect =
      numerical !== undefined &&
      typeof submitted.numericValue === 'number' &&
      Number.isFinite(submitted.numericValue) &&
      Math.abs(submitted.numericValue - numerical.answer.value) <= tolerance + 1e-9;
    const correct = valueCorrect && unitCorrect;
    return {
      ...base,
      outcome: correct ? 'correct' : 'incorrect',
      earned: correct ? question.marks : 0,
      feedback: correct
        ? 'The numeric value and unit match the answer key.'
        : !unitCorrect
          ? 'The numeric unit does not match the answer key.'
          : 'The numeric value is outside the accepted tolerance.',
    };
  }

  if (question.type === 'short-answer' || question.type === 'essay') {
    const text = submitted.text ?? '';
    const graded = rubricText(question, text);
    if (review) {
      const score = Math.max(0, Math.min(question.marks, review.score));
      return {
        ...base,
        outcome: score >= question.marks ? 'correct' : 'incorrect',
        earned: score,
        feedback: review.note
          ? `Manually reviewed. ${review.note}`
          : 'Manually reviewed against the rubric.',
        rubric: graded.rubric,
        reviewed: review,
      };
    }
    return {
      ...base,
      outcome: 'needs-review',
      earned: graded.suggested,
      feedback: graded.hasRubric
        ? 'Keyword rubric suggestion only. A person must review this answer before treating the score as final.'
        : 'No rubric keywords were supplied. This answer needs manual review.',
      rubric: graded.rubric,
    };
  }

  if (question.type === 'definition') {
    const correct = answersMatch(question.referenceAnswer ?? '', submitted.text ?? '');
    return {
      ...base,
      outcome: correct ? 'correct' : 'incorrect',
      earned: correct ? question.marks : 0,
      feedback: correct
        ? 'The typed answer matches the reference answer.'
        : 'The typed answer does not match the reference answer.',
    };
  }

  return {
    ...base,
    outcome: 'needs-review',
    earned: 0,
    feedback: 'This question type cannot be scored automatically.',
  };
}

function topicPerformance(results: readonly QuestionResult[], questions: readonly ExamQuestionSnapshot[]): TopicPerformance[] {
  const byId = new Map(questions.map((question) => [question.questionId, question]));
  const topics = new Map<
    string,
    { total: number; correct: number; needsReview: number; earned: number; max: number }
  >();
  for (const result of results) {
    const question = byId.get(result.questionId);
    const names = question?.topics.length ? question.topics : [UNCLASSIFIED_TOPIC];
    for (const topic of names) {
      const current = topics.get(topic) ?? {
        total: 0,
        correct: 0,
        needsReview: 0,
        earned: 0,
        max: 0,
      };
      current.total += 1;
      current.max += result.max;
      current.earned += result.earned;
      if (result.outcome === 'correct') current.correct += 1;
      if (result.outcome === 'needs-review') current.needsReview += 1;
      topics.set(topic, current);
    }
  }
  return [...topics.entries()]
    .map(([topic, value]) => ({
      topic,
      ...value,
      percentage: value.max > 0 ? Math.round((value.earned / value.max) * 1000) / 10 : 0,
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic));
}

/**
 * Grades one attempt from its frozen snapshots. Manual reviews are applied
 * when present; short-answer/essay scores without a review remain provisional.
 */
export function gradeAttempt(
  exam: ExamRecord,
  attempt: Pick<
    ExamAttempt,
    'answers' | 'reviews' | 'startedAt' | 'deadlineAt' | 'submittedAt'
  >,
  now = Date.now(),
): ExamResult {
  const questionResults = exam.questions.map((question) =>
    gradeQuestion(question, attempt.answers[question.questionId], attempt.reviews[question.questionId]),
  );
  const totalScore = questionResults.reduce((sum, result) => sum + result.earned, 0);
  const maxScore = questionResults.reduce((sum, result) => sum + result.max, 0);
  const end = attempt.submittedAt ?? Math.min(now, attempt.deadlineAt);
  const timeSpentSeconds = Math.max(0, Math.round((end - attempt.startedAt) / 1000));
  return {
    totalScore: Math.round(totalScore * 100) / 100,
    maxScore: Math.round(maxScore * 100) / 100,
    percentage: maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0,
    correct: questionResults.filter((result) => result.outcome === 'correct').length,
    incorrect: questionResults.filter((result) => result.outcome === 'incorrect').length,
    unanswered: questionResults.filter((result) => result.outcome === 'unanswered').length,
    needsReview: questionResults.filter((result) => result.outcome === 'needs-review').length,
    timeSpentSeconds,
    topics: topicPerformance(questionResults, exam.questions),
    questionResults,
    gradedAt: now,
    gradingNote: GRADING_NOTE,
  };
}
