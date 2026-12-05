import type {
  ExtractedItem,
  Flashcard,
  FlashcardDeck,
  FlashcardRating,
  FlashcardReview,
  FlashcardSchedule,
} from '@/types';
import { newId } from '@/utils/id';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { normalizeAnswer } from '@/services/questions/answers';
import { applySm2, initialSchedule } from './sm2';

export interface CreateDeckInput {
  name: string;
  subjectId?: string;
}

export interface CreateFlashcardInput {
  deckId: string;
  front: string;
  back: string;
  subjectId?: string;
  documentId?: string;
  origin?: Flashcard['origin'];
  sourceId?: string;
  sourceReference?: string;
}

export interface GenerateFlashcardsOptions {
  deckId: string;
  subjectId?: string;
  includeDefinitions: boolean;
  includeApprovedQuestions: boolean;
  includeTerminology: boolean;
}

export interface GenerateFlashcardsResult {
  created: number;
  skipped: number;
}

function clean(value: string | undefined): string {
  return value?.trim() ?? '';
}

export async function createDeck(
  input: CreateDeckInput,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<FlashcardDeck> {
  const name = clean(input.name);
  if (!name) throw new Error('A deck name is required.');
  const deck: FlashcardDeck = {
    id: newId(),
    name: name.slice(0, 100),
    ...(input.subjectId ? { subjectId: input.subjectId } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await database.flashcardDecks.put(deck);
  return deck;
}

export async function updateDeck(
  id: string,
  patch: Partial<Pick<FlashcardDeck, 'name' | 'subjectId'>>,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<FlashcardDeck | null> {
  const deck = await database.flashcardDecks.get(id);
  if (!deck) return null;
  const name = patch.name === undefined ? deck.name : clean(patch.name);
  if (!name) return null;
  const updated: FlashcardDeck = {
    ...deck,
    name: name.slice(0, 100),
    updatedAt: now,
  };
  if (patch.subjectId !== undefined) {
    if (patch.subjectId) updated.subjectId = patch.subjectId;
    else delete updated.subjectId;
  }
  await database.flashcardDecks.put(updated);
  return updated;
}

export async function deleteDeck(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.transaction(
    'rw',
    [database.flashcardDecks, database.flashcards, database.flashcardReviews],
    async () => {
      const cards = await database.flashcards.where('deckId').equals(id).toArray();
      const cardIds = cards.map((card) => card.id);
      await database.flashcards.where('deckId').equals(id).delete();
      for (const cardId of cardIds) {
        await database.flashcardReviews.where('cardId').equals(cardId).delete();
      }
      await database.flashcardDecks.delete(id);
    },
  );
}

export async function listDecks(
  database: StudyMateDatabase = getDatabase(),
): Promise<FlashcardDeck[]> {
  const decks = await database.flashcardDecks.toArray();
  return decks.sort((a, b) => a.name.localeCompare(b.name));
}

export async function listCards(
  deckId: string | undefined,
  database: StudyMateDatabase = getDatabase(),
): Promise<Flashcard[]> {
  const cards = deckId
    ? await database.flashcards.where('deckId').equals(deckId).toArray()
    : await database.flashcards.toArray();
  return cards.sort((a, b) => a.createdAt - b.createdAt);
}

export async function listDueCards(
  deckId: string | undefined,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<Flashcard[]> {
  const cards = await listCards(deckId, database);
  return cards
    .filter((card) => card.schedule.dueAt <= now)
    .sort((a, b) => a.schedule.dueAt - b.schedule.dueAt || a.createdAt - b.createdAt);
}

export async function createFlashcard(
  input: CreateFlashcardInput,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<Flashcard> {
  const deck = await database.flashcardDecks.get(input.deckId);
  if (!deck) throw new Error('Choose an existing deck.');
  const front = clean(input.front);
  const back = clean(input.back);
  if (!front || !back) throw new Error('A flashcard needs a front and a back.');
  const card: Flashcard = {
    id: newId(),
    deckId: input.deckId,
    ...(input.subjectId ? { subjectId: input.subjectId } : deck.subjectId ? { subjectId: deck.subjectId } : {}),
    ...(input.documentId ? { documentId: input.documentId } : {}),
    origin: input.origin ?? 'manual',
    front: front.slice(0, 5000),
    back: back.slice(0, 10000),
    ...(input.sourceId ? { sourceId: input.sourceId } : {}),
    ...(input.sourceReference ? { sourceReference: input.sourceReference } : {}),
    schedule: initialSchedule(now),
    createdAt: now,
    updatedAt: now,
  };
  await database.flashcards.put(card);
  return card;
}

export async function updateFlashcard(
  id: string,
  patch: Partial<Pick<Flashcard, 'front' | 'back' | 'deckId' | 'subjectId'>>,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<Flashcard | null> {
  const card = await database.flashcards.get(id);
  if (!card) return null;
  const updated: Flashcard = { ...card, updatedAt: now };
  if (patch.front !== undefined) {
    const front = clean(patch.front);
    if (!front) return null;
    updated.front = front.slice(0, 5000);
  }
  if (patch.back !== undefined) {
    const back = clean(patch.back);
    if (!back) return null;
    updated.back = back.slice(0, 10000);
  }
  if (patch.deckId !== undefined) {
    if (!(await database.flashcardDecks.get(patch.deckId))) return null;
    updated.deckId = patch.deckId;
  }
  if (patch.subjectId !== undefined) {
    if (patch.subjectId) updated.subjectId = patch.subjectId;
    else delete updated.subjectId;
  }
  await database.flashcards.put(updated);
  return updated;
}

export async function deleteFlashcard(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.transaction('rw', [database.flashcards, database.flashcardReviews], async () => {
    await database.flashcardReviews.where('cardId').equals(id).delete();
    await database.flashcards.delete(id);
  });
}

export async function rateFlashcard(
  id: string,
  rating: FlashcardRating,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<{ card: Flashcard; review: FlashcardReview }> {
  const card = await database.flashcards.get(id);
  if (!card) throw new Error('Flashcard not found.');
  const previous = { ...card.schedule };
  const next: FlashcardSchedule = applySm2(previous, rating, now);
  const review: FlashcardReview = {
    id: newId(),
    cardId: id,
    rating,
    reviewedAt: now,
    previous,
    next,
  };
  const updated: Flashcard = {
    ...card,
    schedule: next,
    updatedAt: now,
  };
  await database.transaction('rw', [database.flashcards, database.flashcardReviews], async () => {
    await database.flashcards.put(updated);
    await database.flashcardReviews.put(review);
  });
  return { card: updated, review };
}

export async function listReviews(
  cardId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<FlashcardReview[]> {
  const reviews = await database.flashcardReviews.where('cardId').equals(cardId).toArray();
  return reviews.sort((a, b) => b.reviewedAt - a.reviewedAt);
}

function terminologyParts(item: ExtractedItem): { front: string; back: string } {
  const text = item.text.trim();
  const separator = text.match(/^(.+?)(?:\s*[:–—-]\s+|\s+is\s+)(.+)$/i);
  if (separator?.[1] && separator[2]) {
    return { front: separator[1].trim(), back: separator[2].trim() };
  }
  return {
    front: text,
    back: `Review this term in “${item.sectionTitle}”.`,
  };
}

/**
 * Creates cards from local sources. Existing cards in the same deck are not
 * duplicated by normalized front text. This is rule-based extraction only.
 */
export async function generateFlashcards(
  options: GenerateFlashcardsOptions,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<GenerateFlashcardsResult> {
  const deck = await database.flashcardDecks.get(options.deckId);
  if (!deck) throw new Error('Choose an existing deck.');
  const deckId = deck.id;
  const deckSubjectId = deck.subjectId;
  const [approvedQuestions, allItems, existing] = await Promise.all([
    database.questions.where('status').equals('approved').toArray(),
    database.documentItems.toArray(),
    database.flashcards.where('deckId').equals(options.deckId).toArray(),
  ]);
  const seen = new Set(existing.map((card) => normalizeAnswer(card.front)));
  const cards: Flashcard[] = [];
  let skipped = 0;

  function add(
    front: string,
    back: string,
    input: Omit<CreateFlashcardInput, 'deckId' | 'front' | 'back'>,
  ): void {
    const cleanFront = clean(front);
    const cleanBack = clean(back);
    const key = normalizeAnswer(cleanFront);
    if (!cleanFront || !cleanBack || seen.has(key)) {
      skipped += 1;
      return;
    }
    seen.add(key);
    cards.push({
      id: newId(),
      deckId,
      ...(input.subjectId || deckSubjectId
        ? { subjectId: input.subjectId ?? deckSubjectId }
        : {}),
      ...(input.documentId ? { documentId: input.documentId } : {}),
      origin: input.origin ?? 'manual',
      front: cleanFront.slice(0, 5000),
      back: cleanBack.slice(0, 10000),
      ...(input.sourceId ? { sourceId: input.sourceId } : {}),
      ...(input.sourceReference ? { sourceReference: input.sourceReference } : {}),
      schedule: initialSchedule(now),
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const question of approvedQuestions) {
    if (options.subjectId && question.subjectId !== options.subjectId) continue;
    if (question.type === 'definition' && options.includeDefinitions) {
      add(question.prompt, question.answerReference, {
        subjectId: question.subjectId,
        documentId: question.documentId,
        origin: 'definition',
        sourceId: question.id,
        sourceReference:
          question.source.reference ??
          question.source.term ??
          question.source.passage.slice(0, 500),
      });
    } else if (options.includeApprovedQuestions) {
      add(question.prompt, question.answerReference, {
        subjectId: question.subjectId,
        documentId: question.documentId,
        origin: 'question',
        sourceId: question.id,
        sourceReference:
          question.source.reference ??
          question.source.sectionTitle ??
          question.source.passage.slice(0, 500),
      });
    }
  }

  if (options.includeTerminology) {
    for (const item of allItems) {
      if (!item.validated) continue;
      if (options.subjectId && item.subjectId !== options.subjectId) continue;
      if (!['definition', 'scientific-term', 'abbreviation'].includes(item.type)) continue;
      const parts = terminologyParts(item);
      add(parts.front, parts.back, {
        subjectId: item.subjectId,
        documentId: item.documentId,
        origin: 'terminology',
        sourceId: item.id,
        sourceReference: `${item.sectionTitle}${item.page ? ` · page ${item.page}` : ''}`,
      });
    }
  }

  if (cards.length > 0) await database.flashcards.bulkPut(cards);
  return { created: cards.length, skipped };
}
