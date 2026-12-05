import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { deleteDocument } from '@/services/storage/documents';
import type { DocumentMeta } from '@/types';

export interface DeleteDocumentDialogProps {
  document: DocumentMeta | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}

export function DeleteDocumentDialog({
  document,
  open,
  onOpenChange,
  onDeleted,
}: DeleteDocumentDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (open) setPending(false);
  }, [open]);

  async function handleConfirm() {
    if (!document) return;
    setPending(true);
    try {
      await deleteDocument(document.id);
      toast({ title: t('toast.documentDeleted'), variant: 'success' });
      onDeleted?.();
      onOpenChange(false);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  if (!document) return null;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('confirm.deleteDocument.title', { name: document.name })}
      description={t('confirm.deleteDocument.body')}
      confirmLabel={t('confirm.deleteDocument.action')}
      pending={pending}
      onConfirm={() => void handleConfirm()}
    />
  );
}
