import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { generateFlashcards } from '@/services/flashcards/flashcards';
import type { FlashcardDeck, Subject } from '@/types';

export interface GenerateFlashcardsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  decks: FlashcardDeck[];
  subjects: Subject[];
  defaultDeckId?: string;
  onGenerated?: () => void;
}

export function GenerateFlashcardsDialog({
  open,
  onOpenChange,
  decks,
  subjects,
  defaultDeckId,
  onGenerated,
}: GenerateFlashcardsDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [deckId, setDeckId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [definitions, setDefinitions] = useState(true);
  const [questions, setQuestions] = useState(true);
  const [terminology, setTerminology] = useState(true);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDeckId(defaultDeckId ?? decks[0]?.id ?? '');
    setSubjectId('');
    setDefinitions(true);
    setQuestions(true);
    setTerminology(true);
  }, [open, defaultDeckId, decks]);

  async function generate() {
    if (!deckId) return;
    setPending(true);
    try {
      const result = await generateFlashcards({
        deckId,
        subjectId: subjectId || undefined,
        includeDefinitions: definitions,
        includeApprovedQuestions: questions,
        includeTerminology: terminology,
      });
      toast({
        title: t('flashcards.generated', {
          created: result.created,
          skipped: result.skipped,
        }),
        variant: result.created > 0 ? 'success' : 'error',
      });
      onGenerated?.();
      onOpenChange(false);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('flashcards.generateTitle')}</DialogTitle>
          <DialogDescription>{t('flashcards.generateBody')}</DialogDescription>
        </DialogHeader>
        {decks.length === 0 ? (
          <Notice tone="warning">{t('flashcards.createDeckFirst')}</Notice>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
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
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('flashcards.subject')}
                <Select
                  value={subjectId}
                  onChange={(event) => setSubjectId(event.target.value)}
                  className="mt-1 h-9"
                >
                  <option value="">{t('flashcards.allSubjects')}</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            <div className="space-y-2 text-sm text-foreground">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={definitions}
                  onChange={(event) => setDefinitions(event.target.checked)}
                  className="size-4 accent-accent"
                />
                {t('flashcards.fromDefinitions')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={questions}
                  onChange={(event) => setQuestions(event.target.checked)}
                  className="size-4 accent-accent"
                />
                {t('flashcards.fromQuestions')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={terminology}
                  onChange={(event) => setTerminology(event.target.checked)}
                  className="size-4 accent-accent"
                />
                {t('flashcards.fromTerminology')}
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                onClick={() => void generate()}
                disabled={pending || !deckId || (!definitions && !questions && !terminology)}
              >
                {t('flashcards.generateAction')}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
