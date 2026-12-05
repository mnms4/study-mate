import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { deleteQuestion } from '@/services/storage/questions';
import type { Question } from '@/types';

export interface DeleteQuestionDialogProps {
  question: Question | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}

export function DeleteQuestionDialog({
  question,
  open,
  onOpenChange,
  onDeleted,
}: DeleteQuestionDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (open) setPending(false);
  }, [open]);

  async function handleConfirm() {
    if (!question) return;
    setPending(true);
    try {
      await deleteQuestion(question.id);
      toast({ title: t('questions.feedback.deleted'), variant: 'success' });
      onDeleted?.();
      onOpenChange(false);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  if (!question) return null;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('questions.delete.title')}
      description={t('questions.delete.body')}
      confirmLabel={t('questions.delete.action')}
      pending={pending}
      onConfirm={() => void handleConfirm()}
    />
  );
}
