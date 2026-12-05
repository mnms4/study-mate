import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  Check,
  Layers,
  Pencil,
  Plus,
  SearchX,
  Shuffle,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { DeckDialog } from '@/components/flashcards/DeckDialog';
import { FlashcardDialog } from '@/components/flashcards/FlashcardDialog';
import { GenerateFlashcardsDialog } from '@/components/flashcards/GenerateFlashcardsDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/useToast';
import { useI18n } from '@/i18n/context';
import {
  deleteDeck,
  deleteFlashcard,
  listCards,
  listDecks,
  rateFlashcard,
} from '@/services/flashcards/flashcards';
import { getDatabase } from '@/services/storage/database';
import type {
  Flashcard,
  FlashcardDeck,
  FlashcardRating,
  Subject,
} from '@/types';
import { formatDate } from '@/utils/format';
import { cn } from '@/utils/cn';

function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap]!, result[index]!];
  }
  return result;
}

interface PendingDelete {
  kind: 'deck' | 'card';
  id: string;
  label: string;
}

export function FlashcardsPage() {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const data = useLiveQuery(async () => {
    const database = getDatabase();
    const [decks, cards, subjects] = await Promise.all([
      listDecks(database),
      listCards(undefined, database),
      database.subjects.toArray(),
    ]);
    return {
      decks,
      cards,
      subjects: subjects.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, []);
  const [selectedDeckId, setSelectedDeckId] = useState('');
  const [query, setQuery] = useState('');
  const [deckDialogOpen, setDeckDialogOpen] = useState(false);
  const [editingDeck, setEditingDeck] = useState<FlashcardDeck | null>(null);
  const [cardDialogOpen, setCardDialogOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [studyMode, setStudyMode] = useState(false);
  const [studyAll, setStudyAll] = useState(false);
  const [studyQueue, setStudyQueue] = useState<Flashcard[]>([]);
  const [studyIndex, setStudyIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [rating, setRating] = useState<FlashcardRating | null>(null);

  const decks = useMemo(() => data?.decks ?? [], [data?.decks]);
  const cards = useMemo(() => data?.cards ?? [], [data?.cards]);
  const subjects: Subject[] = useMemo(() => data?.subjects ?? [], [data?.subjects]);
  const subjectNames = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject.name])),
    [subjects],
  );

  useEffect(() => {
    if (decks.length === 0) {
      setSelectedDeckId('');
      return;
    }
    if (!decks.some((deck) => deck.id === selectedDeckId)) {
      setSelectedDeckId(decks[0]?.id ?? '');
    }
  }, [decks, selectedDeckId]);

  const selectedDeck = decks.find((deck) => deck.id === selectedDeckId);
  const deckCards = cards.filter((card) => card.deckId === selectedDeckId);
  const dueCards = deckCards.filter((card) => card.schedule.dueAt <= Date.now());
  const filteredCards = deckCards.filter((card) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return `${card.front} ${card.back}`.toLowerCase().includes(needle);
  });
  const currentStudyCard = studyQueue[studyIndex];

  function startStudy(all: boolean) {
    const pool = all ? deckCards : dueCards;
    if (pool.length === 0) {
      toast({ title: t('flashcards.nothingDue'), variant: 'error' });
      return;
    }
    setStudyAll(all);
    setStudyQueue(shuffle(pool));
    setStudyIndex(0);
    setRevealed(false);
    setStudyMode(true);
  }

  async function rate(ratingValue: FlashcardRating) {
    if (!currentStudyCard) return;
    setRating(ratingValue);
    try {
      await rateFlashcard(currentStudyCard.id, ratingValue);
      setStudyIndex((index) => index + 1);
      setRevealed(false);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setRating(null);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (pendingDelete.kind === 'deck') {
        await deleteDeck(pendingDelete.id);
        if (pendingDelete.id === selectedDeckId) setSelectedDeckId('');
      } else {
        await deleteFlashcard(pendingDelete.id);
      }
      setPendingDelete(null);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setDeleting(false);
    }
  }

  function openNewDeck() {
    setEditingDeck(null);
    setDeckDialogOpen(true);
  }

  function openEditDeck(deck: FlashcardDeck) {
    setEditingDeck(deck);
    setDeckDialogOpen(true);
  }

  function openNewCard() {
    setEditingCard(null);
    setCardDialogOpen(true);
  }

  function openEditCard(card: Flashcard) {
    setEditingCard(card);
    setCardDialogOpen(true);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5">
            <Layers className="size-3.5" aria-hidden="true" />
            {t('nav.flashcards')}
          </span>
        }
        title={t('flashcards.title')}
        description={t('flashcards.subtitle')}
        actions={
          <>
            <Button variant="outline" onClick={openNewDeck}>
              <Plus aria-hidden="true" />
              {t('flashcards.newDeck')}
            </Button>
            <Button
              variant="outline"
              onClick={() => setGenerateOpen(true)}
              disabled={decks.length === 0}
            >
              <Wand2 aria-hidden="true" />
              {t('flashcards.generate')}
            </Button>
            <Button onClick={openNewCard} disabled={decks.length === 0}>
              <Plus aria-hidden="true" />
              {t('flashcards.newCard')}
            </Button>
          </>
        }
      />

      {data === undefined ? (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      ) : decks.length === 0 ? (
        <Card>
          <EmptyState
            icon={Layers}
            title={t('flashcards.emptyTitle')}
            description={t('flashcards.emptyBody')}
            action={
              <Button onClick={openNewDeck}>
                <Plus aria-hidden="true" />
                {t('flashcards.newDeck')}
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr] lg:items-start">
          <Card className="lg:sticky lg:top-4">
            <CardHeader>
              <CardTitle className="text-sm">{t('flashcards.decks')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {decks.map((deck) => {
                const count = cards.filter((card) => card.deckId === deck.id).length;
                const due = cards.filter(
                  (card) => card.deckId === deck.id && card.schedule.dueAt <= Date.now(),
                ).length;
                return (
                  <div
                    key={deck.id}
                    className={cn(
                      'group flex items-center gap-1 rounded-lg border px-2 py-1.5',
                      deck.id === selectedDeckId
                        ? 'border-accent/40 bg-accent-soft/50'
                        : 'border-transparent hover:bg-muted/50',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDeckId(deck.id);
                        setStudyMode(false);
                        setQuery('');
                      }}
                      className="min-w-0 flex-1 text-start"
                    >
                      <span className="block truncate text-xs font-medium text-foreground">
                        {deck.name}
                      </span>
                      <span className="block text-[10px] text-muted-foreground">
                        {t('flashcards.cardCount', { count })} · {due} {t('flashcards.due')}
                      </span>
                    </button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 text-muted-foreground"
                      aria-label={t('flashcards.editDeck')}
                      onClick={() => openEditDeck(deck)}
                    >
                      <Pencil className="size-3" aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 text-danger"
                      aria-label={t('flashcards.deleteDeck')}
                      onClick={() =>
                        setPendingDelete({ kind: 'deck', id: deck.id, label: deck.name })
                      }
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>{selectedDeck?.name ?? t('flashcards.decks')}</CardTitle>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {selectedDeck?.subjectId
                      ? subjectNames.get(selectedDeck.subjectId)
                      : t('flashcards.noSubject')}
                    {' · '}
                    {t('flashcards.dueCount', { count: dueCards.length })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => startStudy(false)}>
                    <BookOpen aria-hidden="true" />
                    {t('flashcards.studyDue')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => startStudy(true)}>
                    <Shuffle aria-hidden="true" />
                    {t('flashcards.shuffleAll')}
                  </Button>
                </div>
              </CardHeader>
              {studyMode ? (
                <CardContent>
                  {!currentStudyCard ? (
                    <EmptyState
                      icon={Check}
                      title={t('flashcards.sessionComplete')}
                      description={t('flashcards.sessionCompleteBody')}
                      action={
                        <Button variant="outline" onClick={() => setStudyMode(false)}>
                          {t('flashcards.backToDeck')}
                        </Button>
                      }
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>
                          {t('flashcards.studyProgress', {
                            current: studyIndex + 1,
                            total: studyQueue.length,
                          })}
                        </span>
                        <span>
                          {studyAll ? t('flashcards.allCards') : t('flashcards.dueCards')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRevealed(true)}
                        className="min-h-44 w-full rounded-2xl border border-border bg-muted/25 p-6 text-center transition-colors hover:bg-muted/40"
                      >
                        <p className="whitespace-pre-line text-lg font-medium leading-relaxed text-foreground">
                          {currentStudyCard.front}
                        </p>
                        {!revealed ? (
                          <p className="mt-4 text-xs text-muted-foreground">
                            {t('flashcards.revealHint')}
                          </p>
                        ) : (
                          <p className="mt-4 whitespace-pre-line border-t border-border pt-4 text-sm leading-relaxed text-foreground">
                            {currentStudyCard.back}
                          </p>
                        )}
                      </button>
                      {revealed ? (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {(
                            [
                              ['again', 'text-danger'],
                              ['hard', 'text-warning'],
                              ['good', 'text-success'],
                              ['easy', 'text-accent'],
                            ] as const
                          ).map(([value, tone]) => (
                            <Button
                              key={value}
                              variant="outline"
                              className={tone}
                              disabled={rating !== null}
                              onClick={() => void rate(value)}
                            >
                              {t(`flashcards.rating.${value}`)}
                            </Button>
                          ))}
                        </div>
                      ) : null}
                      <Button variant="ghost" size="sm" onClick={() => setStudyMode(false)}>
                        {t('flashcards.endSession')}
                      </Button>
                    </div>
                  )}
                </CardContent>
              ) : (
                <CardContent className="space-y-3">
                  <div className="flex items-center gap-2">
                    <SearchInput
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onClear={() => setQuery('')}
                      placeholder={t('flashcards.searchPlaceholder')}
                      aria-label={t('flashcards.searchPlaceholder')}
                    />
                    <Button size="sm" onClick={openNewCard}>
                      <Plus aria-hidden="true" />
                      {t('flashcards.newCard')}
                    </Button>
                  </div>
                  {filteredCards.length === 0 ? (
                    <EmptyState
                      icon={query ? SearchX : Layers}
                      title={query ? t('flashcards.noMatch') : t('flashcards.noCards')}
                      description={query ? undefined : t('flashcards.noCardsBody')}
                      action={
                        query ? undefined : (
                          <Button size="sm" onClick={openNewCard}>
                            <Plus aria-hidden="true" />
                            {t('flashcards.newCard')}
                          </Button>
                        )
                      }
                    />
                  ) : (
                    <ul className="space-y-2">
                      {filteredCards.map((card) => (
                        <li key={card.id} className="rounded-xl border border-border p-3">
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="whitespace-pre-line text-sm font-medium text-foreground">
                                {card.front}
                              </p>
                              <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">
                                {card.back}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <Badge variant="neutral">
                                  {t(`flashcards.origin.${card.origin}`)}
                                </Badge>
                                <span className="text-[10px] text-muted-foreground">
                                  {t('flashcards.dueOn', {
                                    date: formatDate(card.schedule.dueAt, locale),
                                  })}
                                  {' · '}
                                  {t('flashcards.repetitions', {
                                    count: card.schedule.repetitions,
                                  })}
                                </span>
                              </div>
                            </div>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              aria-label={t('flashcards.editCard')}
                              onClick={() => openEditCard(card)}
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7 text-danger"
                              aria-label={t('flashcards.deleteCard')}
                              onClick={() =>
                                setPendingDelete({ kind: 'card', id: card.id, label: card.front })
                              }
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              )}
            </Card>
          </div>
        </div>
      )}

      <DeckDialog
        open={deckDialogOpen}
        onOpenChange={setDeckDialogOpen}
        deck={editingDeck}
        subjects={subjects}
      />
      <FlashcardDialog
        open={cardDialogOpen}
        onOpenChange={setCardDialogOpen}
        card={editingCard}
        decks={decks}
        subjects={subjects}
        defaultDeckId={selectedDeckId}
      />
      <GenerateFlashcardsDialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        decks={decks}
        subjects={subjects}
        defaultDeckId={selectedDeckId}
      />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={
          pendingDelete?.kind === 'deck'
            ? t('flashcards.deleteDeckTitle')
            : t('flashcards.deleteCardTitle')
        }
        description={
          pendingDelete?.kind === 'deck'
            ? t('flashcards.deleteDeckBody')
            : t('flashcards.deleteCardBody')
        }
        confirmLabel={t('common.delete')}
        pending={deleting}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
