import type { RawDocument, DraftBlock } from './types';
import { normalizeText } from './text';
import { firstHeadingText } from './structure-utils';

const BULLET = /^(?:[-*•▪◦‣]|\d+[.)]|[\u0660-\u0669\u06F0-\u06F9]+[.)])\s+(.*)$/;
const ORDERED = /^(?:\d+[.)]|[\u0660-\u0669\u06F0-\u06F9]+[.)])/;
const TAB_ROWS = /^[^\t]+\t[^\t]+/;

function isHeadingLine(line: string): number {
  if (line.length > 90) return 0;
  if (/^(chapter|section|unit|part|lecture|lesson|module|appendix)\s+[\divxlIVXLC]+[.:)\s-]/i.test(line)) {
    return 1;
  }
  if (/^(الفصل|الوحدة|القسم|المحاضرة|الدرس|الباب)\s+/.test(line) && !/[.!?؟]$/.test(line)) {
    return 1;
  }
  const numbered = /^(\d+(?:\.\d+)*)[.)]?\s+\S/.exec(line);
  if (numbered && line.split(/\s+/).length <= 12 && !/[.!?؟]$/.test(line)) {
    return Math.min(3, numbered[1].split('.').length);
  }
  const letters = line.replace(/[^A-Za-z]/g, '');
  if (
    letters.length >= 3 &&
    line === line.toUpperCase() &&
    line.split(/\s+/).length <= 10
  ) {
    return 2;
  }
  return 0;
}

/**
 * TXT has no intrinsic structure, so headings, lists and tab-separated tables
 * are inferred with explicit layout rules and marked as inferred.
 */
export function buildTextStructure(text: string, fallbackTitle: string): RawDocument {
  const lines = normalizeText(text).split('\n');
  const blocks: DraftBlock[] = [];
  const warnings: RawDocument['warnings'] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const combined = paragraph.join(' ').replace(/\s+/g, ' ').trim();
    if (combined) blocks.push({ type: 'paragraph', text: combined });
    paragraph = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      continue;
    }

    const nextLine = (lines[index + 1] ?? '').trim();
    const underline = /^([=-])\1{2,}$/.exec(nextLine);
    if (underline) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        text: trimmed,
        level: underline[1] === '=' ? 1 : 2,
      });
      index += 1;
      continue;
    }

    const headingLevel = isHeadingLine(trimmed);
    if (headingLevel > 0) {
      flushParagraph();
      blocks.push({ type: 'heading', text: trimmed, level: headingLevel });
      continue;
    }

    const listMatch = BULLET.exec(trimmed);
    if (listMatch) {
      flushParagraph();
      const items: string[] = [];
      let cursor = index;
      while (cursor < lines.length) {
        const candidate = (lines[cursor] ?? '').trim();
        const match = BULLET.exec(candidate);
        if (!match) break;
        if (match[1]) items.push(match[1].trim());
        cursor += 1;
      }
      if (items.length > 0) {
        blocks.push({
          type: 'list',
          text: items.join('\n'),
          items,
          ordered: ORDERED.test(trimmed),
        });
        index = cursor - 1;
        continue;
      }
    }

    if (TAB_ROWS.test(trimmed)) {
      const rows: string[][] = [];
      let cursor = index;
      while (cursor < lines.length) {
        const candidate = (lines[cursor] ?? '').trim();
        if (!candidate || !TAB_ROWS.test(candidate)) break;
        rows.push(candidate.split('\t').map((cell) => cell.trim()));
        cursor += 1;
      }
      if (rows.length >= 2) {
        flushParagraph();
        blocks.push({
          type: 'table',
          text: rows.map((row) => row.join(' | ')).join('\n'),
          table: { rows, hasHeader: false },
        });
        index = cursor - 1;
        continue;
      }
    }

    paragraph.push(trimmed);
  }
  flushParagraph();

  if (blocks.some((block) => block.type === 'heading')) {
    warnings.push({ code: 'headings-inferred' });
  }

  return {
    title: firstHeadingText(blocks) ?? fallbackTitle,
    blocks,
    warnings,
    engine: 'text-layout-v1',
  };
}
