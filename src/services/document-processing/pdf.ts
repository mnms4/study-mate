import type { DocumentContent, DocumentMeta } from '@/types';
import { pdfjsLib } from './pdf-client';
import { normalizeText } from './text';

const TEXT_SAMPLE_PAGES = 5;

export interface PdfTextSample {
  pageCount: number;
  text: string;
}

/** Extracts a text sample from the first pages, used to detect scanned PDFs. */
export async function samplePdfText(blob: Blob): Promise<PdfTextSample> {
  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data, isEvalSupported: false });
  const pdf = await loadingTask.promise;
  const chunks: string[] = [];

  try {
    const pageLimit = Math.min(pdf.numPages, TEXT_SAMPLE_PAGES);
    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const items = textContent.items as Array<{ str?: string }>;
      chunks.push(items.map((item) => item.str ?? '').join(' '));
      page.cleanup();
    }
    return { pageCount: pdf.numPages, text: normalizeText(chunks.join('\n\n')) };
  } finally {
    await pdf.destroy();
  }
}

export async function extractPdfText(
  meta: DocumentMeta,
  blob: Blob,
): Promise<DocumentContent> {
  const sample = await samplePdfText(blob);
  const hasTextLayer = sample.text.trim().length > 0;

  return {
    documentId: meta.id,
    kind: meta.kind,
    status: sample.pageCount === 0 ? 'empty' : 'ready',
    text: sample.text,
    pageCount: sample.pageCount,
    noTextLayer: !hasTextLayer,
    extractedAt: Date.now(),
    engine: 'pdf.js',
  };
}
