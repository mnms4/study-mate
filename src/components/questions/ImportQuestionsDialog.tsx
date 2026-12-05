import { useLiveQuery } from 'dexie-react-hooks';
import { FileJson, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { getDatabase } from '@/services/storage/database';
import {
  importQuestionBank,
  parseQuestionBankJson,
  QuestionExchangeError,
  type ImportQuestionBankResult,
  type QuestionExchangeFile,
} from '@/services/questions/exchange';

export interface ImportQuestionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported?: (result: ImportQuestionBankResult) => void;
}

export function ImportQuestionsDialog({
  open,
  onOpenChange,
  onImported,
}: ImportQuestionsDialogProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const data = useLiveQuery(async () => {
    const database = getDatabase();
    const [documents, subjects] = await Promise.all([
      database.documents.toArray(),
      database.subjects.toArray(),
    ]);
    return {
      documents: documents.sort((a, b) => a.name.localeCompare(b.name)),
      subjects: new Map(subjects.map((subject) => [subject.id, subject.name])),
    };
  }, []);
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<QuestionExchangeFile | null>(null);
  const [targetDocumentId, setTargetDocumentId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const documents = useMemo(() => data?.documents ?? [], [data?.documents]);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setParsed(null);
    setError(null);
    setTargetDocumentId(documents[0]?.id ?? '');
  }, [open, documents]);

  function describeError(caught: unknown): string {
    if (caught instanceof QuestionExchangeError) {
      if (caught.code === 'version') {
        return t('bank.error.version', {
          version: caught.version ?? 1,
        });
      }
      if (caught.code === 'unreadable') return t('bank.error.unreadable');
      if (caught.code === 'too-large') return t('bank.error.tooLarge');
      if (caught.code === 'empty') return t('bank.error.empty');
    }
    return t('bank.error.invalid');
  }

  async function readFile(file: File) {
    setError(null);
    setParsed(null);
    setFileName(file.name);
    try {
      const content = await file.text();
      setParsed(parseQuestionBankJson(content));
    } catch (caught) {
      setError(describeError(caught));
    }
  }

  async function confirmImport() {
    if (!parsed || !targetDocumentId) return;
    setPending(true);
    setError(null);
    try {
      const result = await importQuestionBank(parsed, targetDocumentId);
      onImported?.(result);
      onOpenChange(false);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('bank.import.title')}</DialogTitle>
          <DialogDescription>{t('bank.import.body')}</DialogDescription>
        </DialogHeader>
        {documents.length === 0 ? (
          <Notice tone="warning">
            <span className="block font-medium">{t('bank.import.noLectures')}</span>
            {t('bank.import.noLecturesBody')}
          </Notice>
        ) : (
          <div className="space-y-4">
            <input
              ref={inputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label={t('bank.import.choose')}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void readFile(file);
                event.target.value = '';
              }}
            />
            <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
              <FileJson aria-hidden="true" />
              {t('bank.import.choose')}
            </Button>
            {fileName ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Upload className="size-3.5" aria-hidden="true" />
                {fileName}
              </p>
            ) : null}
            {parsed ? (
              <Notice tone="success">
                {t('bank.import.summary', {
                  count: parsed.questions.length,
                  version: parsed.schemaVersion,
                })}
              </Notice>
            ) : null}
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('bank.import.target')}
              <Select
                value={targetDocumentId}
                onChange={(event) => setTargetDocumentId(event.target.value)}
                className="mt-1 h-9"
              >
                {documents.map((document) => (
                  <option key={document.id} value={document.id}>
                    {data?.subjects.get(document.subjectId) ?? ''} · {document.name}
                  </option>
                ))}
              </Select>
            </label>
            {error ? (
              <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={pending}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                onClick={() => void confirmImport()}
                disabled={pending || !parsed || !targetDocumentId}
              >
                {t('bank.import.confirm')}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
