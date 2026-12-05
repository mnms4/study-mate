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
import { Textarea } from '@/components/ui/textarea';
import { validationMessage } from '@/features/library/presentation';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { createSubject, updateSubject } from '@/services/storage/subjects';
import { ValidationError } from '@/services/storage/errors';
import type { Subject } from '@/types';

export interface SubjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subject?: Subject;
  onSaved?: (subject: Subject) => void;
}

interface FormState {
  name: string;
  courseCode: string;
  description: string;
}

const EMPTY_FORM: FormState = { name: '', courseCode: '', description: '' };

export function SubjectDialog({ open, onOpenChange, subject, onSaved }: SubjectDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const isEditing = Boolean(subject);

  useEffect(() => {
    if (!open) return;
    setForm(
      subject
        ? {
            name: subject.name,
            courseCode: subject.courseCode ?? '',
            description: subject.description ?? '',
          }
        : EMPTY_FORM,
    );
    setError(undefined);
    setPending(false);
  }, [open, subject]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const input = {
        name: form.name,
        description: form.description,
        courseCode: form.courseCode,
      };
      const saved = subject
        ? await updateSubject(subject.id, input)
        : await createSubject(input);
      toast({
        title: isEditing ? t('toast.subjectUpdated') : t('toast.subjectCreated'),
        variant: 'success',
      });
      onSaved?.(saved);
      onOpenChange(false);
    } catch (caught) {
      if (caught instanceof ValidationError) {
        setError(validationMessage(caught.code, t));
      } else {
        setError(t('common.error'));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isEditing ? t('subject.editTitle') : t('subjectForm.createTitle')}
          </DialogTitle>
          <DialogDescription>
            {isEditing ? t('subjectForm.editBody') : t('subjectForm.createBody')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Field
            id="subject-name"
            label={t('subjectForm.name')}
            error={error}
          >
            <Input
              id="subject-name"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder={t('subjectForm.namePlaceholder')}
              autoFocus
              maxLength={140}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'subject-name-error' : undefined}
              required
            />
          </Field>
          <Field
            id="subject-code"
            label={t('subjectForm.courseCode')}
            optionalLabel={t('common.optional')}
          >
            <Input
              id="subject-code"
              value={form.courseCode}
              onChange={(event) =>
                setForm((current) => ({ ...current, courseCode: event.target.value }))
              }
              placeholder={t('subjectForm.courseCodePlaceholder')}
              maxLength={40}
              dir="ltr"
            />
          </Field>
          <Field
            id="subject-description"
            label={t('subjectForm.description')}
            optionalLabel={t('common.optional')}
          >
            <Textarea
              id="subject-description"
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({ ...current, description: event.target.value }))
              }
              placeholder={t('subjectForm.descriptionPlaceholder')}
              maxLength={500}
              rows={3}
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending}>
              {isEditing ? t('common.saveChanges') : t('subjectForm.createAction')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
