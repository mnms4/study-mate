import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n/context';
import {
  createFlashcard,
  updateFlashcard,
} from '@/services/flashcards/flashcards';
import type { Flashcard, FlashcardDeck, Subject } from '@/types';

export interface FlashcardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  card?: Flashcard | null;
  decks: FlashcardDeck[];
  subjects: Subject[];
  defaultDeckId?: string;
  onSaved?: () => void;
}

export function FlashcardDialog({
  open,
  onOpenChange,
  card,
  decks,
  subjects,
  defaultDeckId,
  onSaved,
}: FlashcardDialogProps) {
  const { t } = useI18n();
  const [deckId, setDeckId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDeckId(card?.deckId ?? defaultDeckId ?? decks[0]?.id ?? '');
    setSubjectId(card?.subjectId ?? '');
    setFront(card?.front ?? '');
    setBack(card?.back ?? '');
    setError(null);
  }, [open, card, defaultDeckId, decks]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deckId || !front.trim() || !back.trim()) return;
    setPending(true);
    setError(null);
    try {
      if (card) {
        await updateFlashcard(card.id, { deckId, subjectId, front, back });
      } else {
        await createFlashcard({
          deckId,
          subjectId: subjectId || undefined,
          front,
          back,
          origin: 'manual',
        });
      }
      onSaved?.();
      onOpenChange(false);
    } catch {
      setError(t('common.error'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{card ? t('flashcards.editCard') : t('flashcards.newCard')}</DialogTitle>
          <DialogDescription>{t('flashcards.cardHint')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('flashcards.deck')}
              <Select
                value={deckId}
                onChange={(event) => setDeckId(event.target.value)}
                className="mt-1 h-9"
              >
                {decks.map((deck) => (
                  <option key={deck.id} value={deck.id}>
                    {deck.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('flashcards.subject')}
              <Select
                value={subjectId}
                onChange={(event) => setSubjectId(event.target.value)}
                className="mt-1 h-9"
              >
                <option value="">{t('flashcards.noSubject')}</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('flashcards.front')}
            <Textarea
              value={front}
              onChange={(event) => setFront(event.target.value)}
              rows={3}
              className="mt-1"
            />
          </label>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('flashcards.back')}
            <Textarea
              value={back}
              onChange={(event) => setBack(event.target.value)}
              rows={4}
              className="mt-1"
            />
          </label>
          {error ? <p className="text-xs text-danger">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending || !deckId || !front.trim() || !back.trim()}>
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
