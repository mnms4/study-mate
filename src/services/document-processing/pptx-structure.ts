import JSZip from 'jszip';
import type { DraftBlock, RawDocument } from './types';
import { readPackageTitleFromZip } from './package-title';
import { decodeXmlEntities, matchElements, matchTagContents } from './xml';

const SLIDE_PATTERN = /^ppt\/slides\/slide(\d+)\.xml$/i;
const DRAWING_PREFIX = 'a';

function slideNumber(path: string): number {
  const match = SLIDE_PATTERN.exec(path);
  return match?.[1] ? Number(match[1]) : 0;
}

function paragraphText(paragraphXml: string): string {
  const runs = matchTagContents(paragraphXml, `${DRAWING_PREFIX}:t`);
  return decodeXmlEntities(runs.join('').replace(/\s+/g, ' ')).trim();
}

function isBulletParagraph(paragraphXml: string): 'bullet' | 'ordered' | 'none' {
  if (/<a:buAutoNum\b/.test(paragraphXml)) return 'ordered';
  if (/<a:buChar\b/.test(paragraphXml) || /<a:buBlip\b/.test(paragraphXml)) return 'bullet';
  return 'none';
}

function parseTables(shapeXml: string, page: number): DraftBlock[] {
  return matchElements(shapeXml, 'a:tbl').flatMap((tableXml) => {
    const rows = matchElements(tableXml, 'a:tr').map((rowXml) =>
      matchElements(rowXml, 'a:tc').map((cellXml) => paragraphText(cellXml)),
    );
    const normalized = rows.filter((row) => row.some((cell) => cell.trim().length > 0));
    if (normalized.length === 0) return [];
    const width = Math.max(...normalized.map((row) => row.length));
    const cells = normalized.map((row) =>
      Array.from({ length: width }, (_unused, index) => row[index] ?? ''),
    );
    return [
      {
        type: 'table' as const,
        text: cells.map((row) => row.join(' | ')).join('\n'),
        table: { rows: cells, hasHeader: false },
        page,
      },
    ];
  });
}

interface SlideContent {
  title?: string;
  blocks: DraftBlock[];
  imageCount: number;
}

function parseSlideXml(xml: string, page: number): SlideContent {
  const blocks: DraftBlock[] = [];
  let title: string | undefined;
  const imageCount = (xml.match(/<p:pic\b/g) ?? []).length;

  for (const shape of matchElements(xml, 'p:sp')) {
    if (/<a:tbl\b/.test(shape)) {
      blocks.push(...parseTables(shape, page));
      continue;
    }

    const paragraphs = matchElements(shape, 'a:p').map((paragraphXml) => ({
      text: paragraphText(paragraphXml),
      bullet: isBulletParagraph(paragraphXml),
    }));

    const isTitle = /<p:ph\b[^>]*type="(?:title|ctrTitle)"/.test(shape);
    if (isTitle) {
      const text = paragraphs
        .map((paragraph) => paragraph.text)
        .filter(Boolean)
        .join(' ');
      if (!title && text) title = text;
      continue;
    }

    let listItems: string[] = [];
    let listOrdered = false;
    const flushList = () => {
      if (listItems.length === 0) return;
      blocks.push({
        type: 'list',
        text: listItems.join('\n'),
        items: [...listItems],
        ordered: listOrdered,
        page,
      });
      listItems = [];
      listOrdered = false;
    };

    for (const paragraph of paragraphs) {
      if (!paragraph.text) continue;
      if (paragraph.bullet !== 'none') {
        if (listItems.length > 0 && listOrdered !== (paragraph.bullet === 'ordered')) {
          flushList();
        }
        listOrdered = paragraph.bullet === 'ordered';
        listItems.push(paragraph.text);
        continue;
      }
      flushList();
      blocks.push({ type: 'paragraph', text: paragraph.text, page });
    }
    flushList();
  }

  return { title, blocks, imageCount };
}

/** PPTX extraction straight from DrawingML text runs, tables and titles. */
export async function buildPptxStructure(
  blob: Blob,
  fallbackTitle: string,
): Promise<RawDocument> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const slidePaths = Object.keys(zip.files)
    .filter((path) => SLIDE_PATTERN.test(path))
    .sort((a, b) => slideNumber(a) - slideNumber(b));

  if (slidePaths.length === 0) {
    throw new Error('No slides were found inside this presentation.');
  }

  const blocks: DraftBlock[] = [];
  let imageCount = 0;
  let firstSlideTitle: string | undefined;

  for (const [index, path] of slidePaths.entries()) {
    const file = zip.file(path);
    if (!file) continue;
    const page = index + 1;
    const slide = parseSlideXml(await file.async('string'), page);
    imageCount += slide.imageCount;
    if (!firstSlideTitle && slide.title) firstSlideTitle = slide.title;
    if (!slide.title && slide.blocks.length === 0) continue;

    // Every slide opens a section so navigation matches the original deck.
    blocks.push({ type: 'heading', text: slide.title ?? `Slide ${page}`, level: 1, page });
    blocks.push(...slide.blocks);
  }

  const warnings: RawDocument['warnings'] = [];
  if (imageCount > 0) warnings.push({ code: 'images-skipped', detail: String(imageCount) });
  if (Object.keys(zip.files).some((path) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(path))) {
    warnings.push({ code: 'speaker-notes-skipped' });
  }

  const packageTitle = await readPackageTitleFromZip(zip);

  return {
    title: packageTitle ?? firstSlideTitle ?? fallbackTitle,
    pageCount: slidePaths.length,
    blocks,
    warnings,
    engine: 'pptx-xml-v1',
  };
}
