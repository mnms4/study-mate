import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useI18n } from '@/i18n/context';
import { createDeck, updateDeck } from '@/services/flashcards/flashcards';
import type { FlashcardDeck, Subject } from '@/types';

export interface DeckDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deck?: FlashcardDeck | null;
  subjects: Subject[];
  onSaved?: () => void;
}

export function DeckDialog({
  open,
  onOpenChange,
  deck,
  subjects,
  onSaved,
}: DeckDialogProps) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(deck?.name ?? '');
    setSubjectId(deck?.subjectId ?? '');
    setError(null);
  }, [open, deck]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    setPending(true);
    setError(null);
    try {
      if (deck) {
        await updateDeck(deck.id, { name, subjectId });
      } else {
        await createDeck({ name, subjectId: subjectId || undefined });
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deck ? t('flashcards.editDeck') : t('flashcards.newDeck')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('flashcards.deckName')}
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1"
              autoFocus
            />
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
          {error ? <p className="text-xs text-danger">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
