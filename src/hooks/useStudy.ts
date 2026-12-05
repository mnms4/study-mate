import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useState } from 'react';
import type {
  DocumentBookmark,
  DocumentMeta,
  DocumentStructure,
  ExtractedItem,
  StudySection,
} from '@/types';
import { getDatabase } from '@/services/storage/database';
import {
  analyzeStoredDocument,
  ensureDocumentStructure,
} from '@/services/storage/analysis';
import {
  listDocumentBookmarks,
  listDocumentItems,
  listDocumentSections,
} from '@/services/storage/intelligence';
import type { AnalysisProgress } from '@/services/document-processing/types';
import { readableError } from '@/utils/files';

export interface StudyState {
  loading: boolean;
  structure: DocumentStructure | undefined;
  sections: StudySection[];
  items: ExtractedItem[];
  bookmarks: DocumentBookmark[];
  analyzing: boolean;
  progress: AnalysisProgress | null;
  error: string | null;
  retry: () => void;
}

/**
 * Live document intelligence. Analysis starts automatically the first time a
 * document is opened, reports progress, and reuses the cached result afterwards.
 */
export function useStudy(document: DocumentMeta | undefined): StudyState {
  const documentId = document?.id;
  const data = useLiveQuery(async () => {
    if (!documentId) {
      return { structure: undefined, sections: [], items: [], bookmarks: [] };
    }
    const database = getDatabase();
    const [structure, sections, items, bookmarks] = await Promise.all([
      database.documentStructures.get(documentId),
      listDocumentSections(documentId, database),
      listDocumentItems(documentId, database),
      listDocumentBookmarks(documentId, database),
    ]);
    return { structure, sections, items, bookmarks };
  }, [documentId]);

  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAnalysis = useCallback(
    async (force: boolean, isCancelled: () => boolean) => {
      if (!document) return;
      setAnalyzing(true);
      setProgress(null);
      setError(null);
      try {
        const structure = force
          ? await analyzeStoredDocument(document.id, undefined, {
              force: true,
              onProgress: (next) => {
                if (!isCancelled()) setProgress(next);
              },
            })
          : await ensureDocumentStructure(document.id, undefined, {
              onProgress: (next) => {
                if (!isCancelled()) setProgress(next);
              },
            });
        if (!isCancelled() && structure.status === 'error') {
          setError(structure.error ?? 'Analysis failed.');
        }
      } catch (caught) {
        if (!isCancelled()) setError(readableError(caught));
      } finally {
        if (!isCancelled()) {
          setAnalyzing(false);
          setProgress(null);
        }
      }
    },
    [document],
  );

  useEffect(() => {
    if (!document || data === undefined || data.structure) return;
    let cancelled = false;
    void runAnalysis(false, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [document, data, runAnalysis]);

  const retry = useCallback(() => {
    void runAnalysis(true, () => false);
  }, [runAnalysis]);

  return {
    loading: data === undefined,
    structure: data?.structure,
    sections: data?.sections ?? [],
    items: data?.items ?? [],
    bookmarks: data?.bookmarks ?? [],
    analyzing,
    progress,
    error,
    retry,
  };
}
