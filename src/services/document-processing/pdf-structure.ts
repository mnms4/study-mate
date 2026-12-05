import type { AnalysisProgress, DraftBlock, RawDocument } from './types';
import { pdfjsLib } from './pdf-client';
import { normalizeText } from './text';
import { ANALYSIS_LIMITS } from './limits';
import { firstHeadingText, reportProgress } from './structure-utils';

interface TextItemLike {
  str?: string;
  transform?: number[];
  height?: number;
  hasEOL?: boolean;
}

interface TextLine {
  text: string;
  y: number;
  height: number;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function finishLine(parts: string[], y: number, height: number): TextLine | null {
  const text = normalizeText(parts.join(' '))
    .replace(/\s+([,.;:!?،؛])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!text) return null;
  return { text, y, height };
}

/** Groups positioned PDF text items into visual lines, preserving item order. */
function groupPageLines(items: readonly TextItemLike[]): TextLine[] {
  const lines: TextLine[] = [];
  let parts: string[] = [];
  let currentY = 0;
  let currentHeight = 0;

  const flush = () => {
    if (parts.length === 0) return;
    const line = finishLine(parts, currentY, currentHeight);
    if (line) lines.push(line);
    parts = [];
  };

  for (const item of items) {
    const value = item.str ?? '';
    if (!value) continue;
    const transform = item.transform ?? [];
    const y = transform[5] ?? 0;
    const height = Math.max(1, item.height ?? Math.abs(transform[3] ?? 10));

    if (parts.length === 0) {
      currentY = y;
      currentHeight = height;
    } else if (Math.abs(currentY - y) > Math.max(2, Math.min(height, currentHeight) * 0.5)) {
      flush();
      currentY = y;
      currentHeight = height;
    }
    parts.push(value);
    currentHeight = Math.max(currentHeight, height);
    if (item.hasEOL) flush();
  }
  flush();
  return lines;
}

/**
 * PDF structure from the text layer. Each visual line becomes a block with its
 * page number; larger lines become headings. Scanned PDFs have no text layer,
 * which is reported instead of guessed.
 */
export async function buildPdfStructure(
  blob: Blob,
  fallbackTitle: string,
  onProgress?: (progress: AnalysisProgress) => void,
): Promise<RawDocument> {
  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data, isEvalSupported: false });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = pdf.numPages;
    const pageLimit = Math.min(pageCount, ANALYSIS_LIMITS.maxPdfPages);
    const blocks: DraftBlock[] = [];
    const warnings: RawDocument['warnings'] = [];
    let metadataTitle: string | undefined;

    try {
      const metadata = await pdf.getMetadata();
      const info = metadata.info as { Title?: unknown } | undefined;
      if (typeof info?.Title === 'string' && info.Title.trim().length > 0) {
        metadataTitle = info.Title.trim();
      }
    } catch {
      metadataTitle = undefined;
    }

    let firstPageLine: string | undefined;

    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
      reportProgress(onProgress, 'extracting', pageNumber, pageLimit);
      const page = await pdf.getPage(pageNumber);
      try {
        const textContent = await page.getTextContent();
        const lines = groupPageLines(textContent.items as TextItemLike[]);
        const bodyHeight = median(lines.map((line) => line.height));

        for (const line of lines) {
          if (/^\d{1,4}$/.test(line.text)) continue;
          if (pageNumber === 1 && !firstPageLine) firstPageLine = line.text;
          const isHeading =
            bodyHeight > 0 &&
            line.height >= bodyHeight * 1.3 &&
            line.text.length <= 100 &&
            line.text.split(/\s+/).length <= 14;

          if (isHeading) {
            const ratio = line.height / bodyHeight;
            blocks.push({
              type: 'heading',
              text: line.text,
              level: ratio >= 1.8 ? 1 : ratio >= 1.5 ? 2 : 3,
              page: pageNumber,
            });
          } else {
            blocks.push({ type: 'paragraph', text: line.text, page: pageNumber });
          }
        }
      } finally {
        page.cleanup();
      }
    }

    if (pageCount > pageLimit) {
      warnings.push({ code: 'content-truncated', detail: String(pageCount) });
    }
    if (blocks.length === 0) {
      warnings.push({ code: 'no-text' });
    } else {
      // PDF tables are layout-only; cells are kept as text but not rebuilt.
      warnings.push({ code: 'tables-unavailable' });
    }

    return {
      title: metadataTitle ?? firstPageLine ?? firstHeadingText(blocks) ?? fallbackTitle,
      pageCount,
      blocks,
      warnings,
      engine: 'pdfjs-text-v1',
    };
  } finally {
    await pdf.destroy();
  }
}
