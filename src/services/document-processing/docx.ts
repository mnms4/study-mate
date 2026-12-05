import type { DocumentContent, DocumentMeta } from '@/types';
import { normalizeText } from './text';

/** Reads DOCX paragraphs with Mammoth. Formatting is intentionally not preserved. */
export async function extractDocxText(
  meta: DocumentMeta,
  blob: Blob,
): Promise<DocumentContent> {
  const mammoth = await import('mammoth/mammoth.browser');
  const arrayBuffer = await blob.arrayBuffer();
  const result = await mammoth.default.extractRawText({ arrayBuffer });
  const text = normalizeText(result.value);

  return {
    documentId: meta.id,
    kind: meta.kind,
    status: text.trim().length > 0 ? 'ready' : 'empty',
    text,
    extractedAt: Date.now(),
    engine: 'mammoth',
  };
}
