import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { getDatabase } from '@/services/storage/database';
import {
  ensureDocumentQuestions,
  listQuestionReports,
  listQuestions,
} from '@/services/storage/questions';
import type { DocumentMeta, Question, QuestionReport } from '@/types';
import { readableError } from '@/utils/files';

export interface QuestionsSnapshot {
  questions: Question[];
  reports: QuestionReport[];
}

export interface QuestionsState {
  data: QuestionsSnapshot | undefined;
  preparing: boolean;
  error: string | null;
}

export function useDocumentQuestions(document: DocumentMeta | undefined): QuestionsState {
  const documentId = document?.id;
  const kind = document?.kind;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!documentId || kind === 'unsupported') return;
    let cancelled = false;
    ensureDocumentQuestions(documentId).catch((cause: unknown) => {
      if (!cancelled) setError(readableError(cause));
    });
    return () => {
      cancelled = true;
    };
  }, [documentId, kind]);

  const data = useLiveQuery(async (): Promise<QuestionsSnapshot | undefined> => {
    if (!documentId) return undefined;
    const database = getDatabase();
    const [questions, reports] = await Promise.all([
      listQuestions(documentId, database),
      listQuestionReports(documentId, database),
    ]);
    return { questions, reports };
  }, [documentId]);

  return {
    data,
    preparing: Boolean(documentId) && kind !== 'unsupported' && !data && !error,
    error,
  };
}
