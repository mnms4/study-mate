import type { DraftBlock, RawDocument } from './types';
import { readPackageTitleFromBuffer } from './package-title';
import {
  matchElements,
  splitTopLevelElements,
  textFromMarkup,
} from './xml';
import { firstHeadingText } from './structure-utils';

function parseTable(markup: string): DraftBlock | null {
  const rows = matchElements(markup, 'tr').map((row) =>
    matchElements(row, 'td')
      .concat(matchElements(row, 'th'))
      .map((cell) => textFromMarkup(cell)),
  );
  const nonEmptyRows = rows.filter((row) => row.some((cell) => cell.trim().length > 0));
  if (nonEmptyRows.length === 0) return null;
  const width = Math.max(...nonEmptyRows.map((row) => row.length));
  const normalizedRows = nonEmptyRows.map((row) =>
    Array.from({ length: width }, (_unused, index) => row[index] ?? ''),
  );
  const hasHeader = /<th\b/i.test(markup) || /<thead\b/i.test(markup);
  return {
    type: 'table',
    text: normalizedRows.map((row) => row.join(' | ')).join('\n'),
    table: { rows: normalizedRows, hasHeader },
  };
}

function parseList(markup: string, ordered: boolean): DraftBlock | null {
  const items = matchElements(markup, 'li')
    .map((item) => textFromMarkup(item))
    .filter((item) => item.length > 0);
  if (items.length === 0) return null;
  return { type: 'list', text: items.join('\n'), items, ordered };
}

function parseHtmlBlocks(html: string): { blocks: DraftBlock[]; warnings: RawDocument['warnings'] } {
  const blocks: DraftBlock[] = [];
  const elements = splitTopLevelElements(html);

  for (const element of elements) {
    const headingMatch = /^h([1-6])$/.exec(element.tag);
    if (headingMatch) {
      const text = textFromMarkup(element.inner);
      if (text) {
        blocks.push({ type: 'heading', text, level: Number(headingMatch[1]) });
      }
      continue;
    }

    switch (element.tag) {
      case 'p': {
        const text = textFromMarkup(element.inner);
        if (text) blocks.push({ type: 'paragraph', text });
        break;
      }
      case 'ul': {
        const block = parseList(element.inner, false);
        if (block) blocks.push(block);
        break;
      }
      case 'ol': {
        const block = parseList(element.inner, true);
        if (block) blocks.push(block);
        break;
      }
      case 'table': {
        const block = parseTable(element.inner);
        if (block) blocks.push(block);
        break;
      }
      case 'blockquote': {
        const text = textFromMarkup(element.inner);
        if (text) blocks.push({ type: 'paragraph', text });
        break;
      }
      case 'pre': {
        const text = textFromMarkup(element.inner);
        if (text) blocks.push({ type: 'code', text });
        break;
      }
      default:
        break;
    }
  }

  const warnings: RawDocument['warnings'] = [];
  const images = (html.match(/<img\b/gi) ?? []).length;
  if (images > 0) warnings.push({ code: 'images-skipped', detail: String(images) });

  return { blocks, warnings };
}

/**
 * DOCX extraction with Mammoth: Mammoth emits clean HTML, which is parsed by
 * our own deterministic block reader (workers have no DOMParser).
 */
export async function buildDocxStructure(
  blob: Blob,
  fallbackTitle: string,
): Promise<RawDocument> {
  const buffer = await blob.arrayBuffer();
  const packageTitle = await readPackageTitleFromBuffer(buffer.slice(0));

  const mammoth = await import('mammoth/mammoth.browser');
  // Mammoth's bundled zip reader needs a typed array view; a raw ArrayBuffer
  // from some Blob implementations is rejected as unreadable.
  const result = await mammoth.default.convertToHtml({ arrayBuffer: new Uint8Array(buffer) });
  const parsed = parseHtmlBlocks(result.value);

  const warnings: RawDocument['warnings'] = [...parsed.warnings];
  if (result.messages.length > 0) {
    warnings.push({
      code: 'formatting-notes',
      detail: result.messages
        .slice(0, 2)
        .map((message) => message.message)
        .join('; '),
    });
  }

  return {
    title: packageTitle ?? firstHeadingText(parsed.blocks) ?? fallbackTitle,
    blocks: parsed.blocks,
    warnings,
    engine: 'mammoth-html-v1',
  };
}
