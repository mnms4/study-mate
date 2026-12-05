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
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { renameDocument } from '@/services/storage/documents';
import type { DocumentMeta } from '@/types';

export interface RenameDocumentDialogProps {
  document: DocumentMeta | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenamed?: (document: DocumentMeta) => void;
}

export function RenameDocumentDialog({
  document,
  open,
  onOpenChange,
  onRenamed,
}: RenameDocumentDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(document?.name ?? '');
    setError(undefined);
    setPending(false);
  }, [open, document]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!document) return;
    if (name.trim().length === 0) {
      setError(t('subjectForm.nameRequired'));
      return;
    }
    setPending(true);
    try {
      const updated = await renameDocument(document.id, name);
      toast({ title: t('toast.documentRenamed'), variant: 'success' });
      onRenamed?.(updated);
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
          <DialogTitle>{t('document.renameTitle')}</DialogTitle>
          <DialogDescription>{document?.fileName}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Field id="document-name" label={t('document.renameLabel')} error={error}>
            <Input
              id="document-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              maxLength={160}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'document-name-error' : undefined}
              required
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending}>
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
