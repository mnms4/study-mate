import { useEffect, useState } from 'react';
import { ensureDocumentContent } from '@/services/storage/documents';
import { readableError } from '@/utils/files';
import type { DocumentContent, DocumentMeta } from '@/types';

export type DocumentContentState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; content: DocumentContent }
  | { status: 'error'; error: string };

/**
 * Reads cached extracted text, or extracts it once from the locally stored
 * original. Nothing leaves the browser.
 */
export function useDocumentContent(meta: DocumentMeta | undefined): DocumentContentState {
  const [state, setState] = useState<DocumentContentState>({ status: 'idle' });
  const documentId = meta?.id;
  const kind = meta?.kind;

  useEffect(() => {
    if (!documentId || !kind) {
      setState({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    ensureDocumentContent(documentId)
      .then((content) => {
        if (!cancelled) setState({ status: 'ready', content });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', error: readableError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, kind]);

  return state;
}
