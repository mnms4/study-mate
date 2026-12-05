import { FileUp, Paperclip, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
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
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { detectDocumentKind } from '@/services/document-processing/kinds';
import { addDocuments, MAX_DOCUMENT_BYTES } from '@/services/storage/documents';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { formatBytes } from '@/utils/format';
import { cn } from '@/utils/cn';
import type { AddDocumentFailure, Subject } from '@/types';

export interface UploadDocumentsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subjects: Subject[];
  defaultSubjectId?: string;
  onUploaded?: (subjectId: string) => void;
}

export function UploadDocumentsDialog({
  open,
  onOpenChange,
  subjects,
  defaultSubjectId,
  onUploaded,
}: UploadDocumentsDialogProps) {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [subjectId, setSubjectId] = useState(defaultSubjectId ?? '');
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState(false);
  const [failures, setFailures] = useState<AddDocumentFailure[]>([]);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setFailures([]);
    setPending(false);
    setDragging(false);
    setSubjectId(defaultSubjectId ?? subjects[0]?.id ?? '');
  }, [open, defaultSubjectId, subjects]);

  function appendFiles(incoming: FileList | null) {
    if (!incoming) return;
    const next = Array.from(incoming).filter(
      (file) => !files.some((existing) => existing.name === file.name && existing.size === file.size),
    );
    setFiles((current) => [...current, ...next]);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    appendFiles(event.dataTransfer.files);
  }

  const unsupportedCount = files.filter(
    (file) => detectDocumentKind(file.name, file.type) === 'unsupported',
  ).length;

  async function handleUpload() {
    if (!subjectId || files.length === 0) return;
    setPending(true);
    setFailures([]);
    try {
      const result = await addDocuments(subjectId, files);
      if (result.added.length > 0) {
        toast({
          title: t('toast.documentAdded', { count: result.added.length }),
          variant: 'success',
        });
        onUploaded?.(subjectId);
      }
      if (result.failed.length > 0) {
        setFailures(result.failed);
        toast({ title: t('toast.documentAddFailed'), variant: 'error' });
        setFiles([]);
      } else {
        onOpenChange(false);
      }
    } catch (error) {
      console.error(error);
      toast({ title: t('toast.storageUnavailable'), variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  const canUpload = subjects.length > 0 && files.length > 0 && Boolean(subjectId) && !pending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('upload.title')}</DialogTitle>
          <DialogDescription>{t('upload.body')}</DialogDescription>
        </DialogHeader>

        {subjects.length === 0 ? (
          <Notice tone="warning">{t('upload.noSubjects')}</Notice>
        ) : (
          <div className="space-y-4">
            <Field id="upload-subject" label={t('upload.subject')}>
              <Select
                id="upload-subject"
                value={subjectId}
                onChange={(event) => setSubjectId(event.target.value)}
              >
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </Select>
            </Field>

            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={cn(
                'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors',
                dragging ? 'border-accent bg-accent-soft' : 'border-border bg-muted/40',
              )}
            >
              <span className="grid size-10 place-items-center rounded-xl bg-card text-accent shadow-sm">
                <FileUp className="size-5" aria-hidden="true" />
              </span>
              <p className="text-sm text-foreground">{t('upload.dropzone')}</p>
              <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
                {t('upload.browse')}
              </Button>
              <p className="text-xs text-muted-foreground">
                {t('upload.supported', { size: formatBytes(MAX_DOCUMENT_BYTES, locale) })}
              </p>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.pptx,.txt,.md,.markdown,text/plain,text/markdown,application/pdf"
                className="sr-only"
                aria-label={t('upload.browse')}
                onChange={(event) => {
                  appendFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </div>

            {files.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('upload.selected', { count: files.length })}
                </p>
                <ul className="max-h-44 space-y-1.5 overflow-y-auto">
                  {files.map((file) => (
                    <li
                      key={`${file.name}-${file.size}`}
                      className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2"
                    >
                      <Paperclip className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                        {file.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatBytes(file.size, locale)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setFiles((current) => current.filter((item) => item !== file))}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-danger"
                        aria-label={`${t('upload.remove')}: ${file.name}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
                {unsupportedCount > 0 ? (
                  <Notice tone="warning">{t('upload.unsupportedWarning')}</Notice>
                ) : null}
                <p className="text-xs text-muted-foreground">{t('upload.duplicateHint')}</p>
              </div>
            ) : null}

            {failures.length > 0 ? (
              <Notice tone="danger" title={t('toast.documentAddFailed')}>
                <ul className="ms-4 list-disc space-y-1">
                  {failures.map((failure) => (
                    <li key={`${failure.fileName}-${failure.reason}`}>
                      {failure.fileName} —{' '}
                      {failure.reason === 'too-large'
                        ? t('upload.tooLarge', {
                            name: failure.fileName,
                            size: formatBytes(MAX_DOCUMENT_BYTES, locale),
                          })
                        : failure.reason === 'quota'
                          ? t('toast.quota')
                          : t('document.viewer.error.title')}
                    </li>
                  ))}
                </ul>
              </Notice>
            ) : null}

            {pending ? (
              <Notice tone="info">
                <span className="inline-flex items-center gap-2">
                  <TriangleAlert className="size-4" aria-hidden="true" />
                  {t('upload.uploading')}
                </span>
              </Notice>
            ) : null}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void handleUpload()} disabled={!canUpload}>
            {files.length === 1
              ? t('upload.actionUploadOne')
              : t('upload.actionUpload', { count: files.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
