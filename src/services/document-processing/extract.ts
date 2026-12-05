import type { DocumentContent, DocumentMeta } from '@/types';
import { readableError } from '@/utils/files';
import { extractPlainText } from './text';

/**
 * Single extension point for document extraction.
 *
 * Each format keeps its own module under this folder; adding a format means
 * adding one branch here and one extractor. Everything is deterministic and
 * runs locally. Future deterministic modules (Smart Notes, key-term
 * extraction, rule-based questions) should read the cached text through
 * `ensureDocumentContent` instead of re-parsing files.
 *
 * Never throws: extraction problems become an `error` record so the viewer can
 * explain them while the untouched original file remains downloadable.
 */
export async function extractDocumentContent(
  meta: DocumentMeta,
  blob: Blob,
): Promise<DocumentContent> {
  try {
    switch (meta.kind) {
      case 'txt':
      case 'md':
        return await extractPlainText(meta, blob);
      case 'docx': {
        const { extractDocxText } = await import('./docx');
        return await extractDocxText(meta, blob);
      }
      case 'pptx': {
        const { extractPptxText } = await import('./pptx');
        return await extractPptxText(meta, blob);
      }
      case 'pdf': {
        const { extractPdfText } = await import('./pdf');
        return await extractPdfText(meta, blob);
      }
      default:
        return {
          documentId: meta.id,
          kind: meta.kind,
          status: 'unsupported',
          text: '',
          extractedAt: Date.now(),
          engine: 'none',
        };
    }
  } catch (error) {
    return {
      documentId: meta.id,
      kind: meta.kind,
      status: 'error',
      text: '',
      error: readableError(error),
      extractedAt: Date.now(),
      engine: 'none',
    };
  }
}
