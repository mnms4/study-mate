import { useState } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { documentCountLabel } from '@/features/library/presentation';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { deleteSubject } from '@/services/storage/subjects';
import type { Subject } from '@/types';

export interface DeleteSubjectDialogProps {
  subject: Subject;
  documentCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}

export function DeleteSubjectDialog({
  subject,
  documentCount,
  open,
  onOpenChange,
  onDeleted,
}: DeleteSubjectDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);

  async function handleConfirm() {
    setPending(true);
    try {
      await deleteSubject(subject.id);
      toast({ title: t('toast.subjectDeleted'), variant: 'success' });
      onDeleted?.();
      onOpenChange(false);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('confirm.deleteSubject.title', { name: subject.name })}
      description={t('confirm.deleteSubject.body', {
        count: documentCountLabel(documentCount, t),
      })}
      confirmLabel={t('confirm.deleteSubject.action')}
      pending={pending}
      onConfirm={() => void handleConfirm()}
    />
  );
}
