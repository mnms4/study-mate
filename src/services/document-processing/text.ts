import type { DocumentContent, DocumentMeta } from '@/types';

/** Shared plain-text cleanup for TXT/Markdown inputs. */
export function normalizeText(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\u0000')
    .join('')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => word.length > 0).length;
}

/** Phase 1 extraction path for TXT and Markdown (full plain text). */
export async function extractPlainText(
  meta: DocumentMeta,
  blob: Blob,
): Promise<DocumentContent> {
  const text = normalizeText(await blob.text());
  return {
    documentId: meta.id,
    kind: meta.kind,
    status: text.trim().length > 0 ? 'ready' : 'empty',
    text,
    extractedAt: Date.now(),
    engine: 'plain-text',
  };
}
