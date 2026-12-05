export type FlashcardOrigin = 'manual' | 'definition' | 'question' | 'terminology';
export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';

export interface FlashcardDeck {
  id: string;
  name: string;
  subjectId?: string;
  createdAt: number;
  updatedAt: number;
}

/** SM-2 scheduling state stored on each card. */
export interface FlashcardSchedule {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  dueAt: number;
  lastReviewedAt?: number;
}

export interface Flashcard {
  id: string;
  deckId: string;
  subjectId?: string;
  documentId?: string;
  origin: FlashcardOrigin;
  front: string;
  back: string;
  sourceId?: string;
  sourceReference?: string;
  schedule: FlashcardSchedule;
  createdAt: number;
  updatedAt: number;
}

/** Immutable review history used to audit scheduling. */
export interface FlashcardReview {
  id: string;
  cardId: string;
  rating: FlashcardRating;
  reviewedAt: number;
  previous: FlashcardSchedule;
  next: FlashcardSchedule;
}
