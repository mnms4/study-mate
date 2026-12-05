import type { FlashcardRating, FlashcardSchedule } from '@/types';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MIN_EASE_FACTOR = 1.3;
export const MAX_EASE_FACTOR = 2.8;
export const INITIAL_EASE_FACTOR = 2.5;

/**
 * SM-2-inspired scheduling.
 *
 * Quality maps to the standard SM-2 grades: Again=2, Hard=3, Good=4, Easy=5.
 * A failed recall resets repetitions and schedules the card for the next day.
 * Successful recalls use the first two intervals (1 and 6 days) and then the
 * previous interval multiplied by the ease factor. Hard uses a 1.2 multiplier;
 * Easy uses a 1.3 multiplier and raises the ease factor. The ease factor is
 * clamped to 1.3–2.8.
 */
export const RATING_QUALITY: Record<FlashcardRating, number> = {
  again: 2,
  hard: 3,
  good: 4,
  easy: 5,
};

export function initialSchedule(now = Date.now()): FlashcardSchedule {
  return {
    easeFactor: INITIAL_EASE_FACTOR,
    intervalDays: 0,
    repetitions: 0,
    dueAt: now,
  };
}

function nextEaseFactor(easeFactor: number, quality: number): number {
  const next =
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  return Math.min(MAX_EASE_FACTOR, Math.max(MIN_EASE_FACTOR, Math.round(next * 100) / 100));
}

/** Applies one recall rating and returns an updated schedule. */
export function applySm2(
  previous: FlashcardSchedule,
  rating: FlashcardRating,
  now = Date.now(),
): FlashcardSchedule {
  const quality = RATING_QUALITY[rating];
  const easeFactor = nextEaseFactor(previous.easeFactor || INITIAL_EASE_FACTOR, quality);
  const repetitions = previous.repetitions + 1;

  if (rating === 'again') {
    return {
      easeFactor,
      intervalDays: 1,
      repetitions: 0,
      dueAt: now + DAY_MS,
      lastReviewedAt: now,
    };
  }

  let intervalDays: number;
  if (previous.repetitions === 0) {
    intervalDays = rating === 'easy' ? 4 : 1;
  } else if (previous.repetitions === 1) {
    intervalDays = 6;
  } else {
    const multiplier = rating === 'hard' ? 1.2 : rating === 'easy' ? 1.3 : 1;
    intervalDays = Math.max(
      1,
      Math.round(previous.intervalDays * easeFactor * multiplier),
    );
  }

  return {
    easeFactor,
    intervalDays,
    repetitions,
    dueAt: now + intervalDays * DAY_MS,
    lastReviewedAt: now,
  };
}
