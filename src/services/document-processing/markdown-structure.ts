import type { DraftBlock, RawDocument } from './types';
import { normalizeText } from './text';
import { firstHeadingText } from './structure-utils';

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/;
const HORIZONTAL_RULE = /^\s*(\*{3,}|-{3,}|_{3,})\s*$/;

function stripInlineMarkdown(value: string): { text: string; images: number } {
  let images = 0;
  const text = value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_match, alt: string) => {
      images += 1;
      return alt.trim().length > 0 ? `[image: ${alt.trim()}]` : '[image]';
    })
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
  return { text, images };
}

function splitTableRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|')) row = row.slice(0, -1);
  return row.split('|').map((cell) => stripInlineMarkdown(cell).text);
}

function parseTable(lines: string[], start: number): { block: DraftBlock; next: number } | null {
  const header = lines[start];
  const separator = lines[start + 1];
  if (header === undefined || separator === undefined) return null;
  if (!header.includes('|') || !TABLE_SEPARATOR.test(separator)) return null;

  const rows: string[][] = [splitTableRow(header)];
  let cursor = start + 2;
  while (cursor < lines.length) {
    const line = lines[cursor] ?? '';
    if (!line.trim() || !line.includes('|')) break;
    rows.push(splitTableRow(line));
    cursor += 1;
  }
  const width = Math.max(...rows.map((row) => row.length));
  const normalizedRows = rows.map((row) =>
    Array.from({ length: width }, (_unused, cellIndex) => row[cellIndex] ?? ''),
  );
  return {
    block: {
      type: 'table',
      text: normalizedRows.map((row) => row.join(' | ')).join('\n'),
      table: { rows: normalizedRows, hasHeader: true },
    },
    next: cursor,
  };
}

/** Deterministic block-level Markdown parser (headings, lists, tables, code). */
export function buildMarkdownStructure(markdown: string, fallbackTitle: string): RawDocument {
  const lines = normalizeText(markdown).split('\n');
  const blocks: DraftBlock[] = [];
  let imagesSkipped = 0;
  let paragraph: string[] = [];

  const pushParagraph = () => {
    if (paragraph.length === 0) return;
    const combined = paragraph.join(' ').replace(/\s+/g, ' ').trim();
    if (combined) blocks.push({ type: 'paragraph', text: combined });
    paragraph = [];
  };

  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      pushParagraph();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? '').trim().startsWith('```')) {
        code.push(lines[index] ?? '');
        index += 1;
      }
      if (index < lines.length) index += 1;
      const text = code.join('\n').trim();
      if (text) blocks.push({ type: 'code', text });
      continue;
    }

    if (!trimmed) {
      pushParagraph();
      index += 1;
      continue;
    }

    if (HORIZONTAL_RULE.test(trimmed)) {
      pushParagraph();
      index += 1;
      continue;
    }

    const atxHeading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (atxHeading) {
      pushParagraph();
      const heading = stripInlineMarkdown(atxHeading[2] ?? '');
      blocks.push({
        type: 'heading',
        text: heading.text,
        level: (atxHeading[1] ?? '#').length,
      });
      imagesSkipped += heading.images;
      index += 1;
      continue;
    }

    const next = (lines[index + 1] ?? '').trim();
    const setext = /^(=+|-+)$/.exec(next);
    if (setext && trimmed.length <= 120) {
      pushParagraph();
      const heading = stripInlineMarkdown(trimmed);
      blocks.push({
        type: 'heading',
        text: heading.text,
        level: setext[1]?.startsWith('=') ? 1 : 2,
      });
      imagesSkipped += heading.images;
      index += 2;
      continue;
    }

    const table = parseTable(lines, index);
    if (table) {
      pushParagraph();
      blocks.push(table.block);
      index = table.next;
      continue;
    }

    const listItem = LIST_ITEM.exec(line);
    if (listItem) {
      pushParagraph();
      const ordered = /^\d+[.)]$/.test(listItem[2] ?? '');
      const items: string[] = [];
      while (index < lines.length) {
        const match = LIST_ITEM.exec(lines[index] ?? '');
        if (!match) break;
        if (/^\d+[.)]$/.test(match[2] ?? '') !== ordered) break;
        const item = stripInlineMarkdown(match[3] ?? '');
        imagesSkipped += item.images;
        if (item.text) items.push(item.text);
        index += 1;
      }
      if (items.length > 0) {
        blocks.push({ type: 'list', text: items.join('\n'), items, ordered });
      }
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      pushParagraph();
      const quoted: string[] = [];
      while (index < lines.length) {
        const match = /^>\s?(.*)$/.exec((lines[index] ?? '').trim());
        if (!match) break;
        const item = stripInlineMarkdown(match[1] ?? '');
        imagesSkipped += item.images;
        if (item.text) quoted.push(item.text);
        index += 1;
      }
      if (quoted.length > 0) {
        blocks.push({ type: 'paragraph', text: quoted.join(' ') });
      }
      continue;
    }

    const inline = stripInlineMarkdown(trimmed);
    imagesSkipped += inline.images;
    if (inline.text) paragraph.push(inline.text);
    index += 1;
  }
  pushParagraph();

  const warnings: RawDocument['warnings'] = [];
  if (imagesSkipped > 0) {
    warnings.push({ code: 'images-skipped', detail: String(imagesSkipped) });
  }

  return {
    title: firstHeadingText(blocks) ?? fallbackTitle,
    blocks,
    warnings,
    engine: 'markdown-blocks-v1',
  };
}
