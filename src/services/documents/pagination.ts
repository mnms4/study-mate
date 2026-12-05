/**
 * Large extracted documents are split into bounded pages for rendering. The
 * offsets are contiguous, so every character of the source remains reachable
 * without duplicating the whole text in memory.
 */

export const DOCUMENT_PAGE_CHARS = 12_000;
const PAGE_BREAK_MIN_RATIO = 0.6;

export interface DocumentPage {
  /** The source text. Pages hold a reference, not a copy. */
  text: string;
  start: number;
  end: number;
  /** Optional source label, such as a slide or section heading. */
  label?: string;
  /** 1-based index within this source. */
  part: number;
  /** Total parts within this source. */
  parts: number;
}

function pageEnd(text: string, start: number, maxChars: number): number {
  const limit = Math.min(text.length, start + maxChars);
  if (limit >= text.length) return text.length;
  const minimum = start + Math.floor(maxChars * PAGE_BREAK_MIN_RATIO);

  // Prefer a paragraph, then a line, then a word boundary near the limit.
  if (limit - start >= 2) {
    const paragraph = text.lastIndexOf('\n\n', limit - 2);
    if (paragraph >= minimum && paragraph + 2 <= limit) return paragraph + 2;
  }
  const line = text.lastIndexOf('\n', limit - 1);
  if (line >= minimum && line + 1 <= limit) return line + 1;
  const space = text.lastIndexOf(' ', limit - 1);
  if (space >= minimum && space + 1 <= limit) return space + 1;
  return limit;
}

/** Returns contiguous page descriptors covering the entire text. */
export function paginateText(
  text: string,
  maxChars = DOCUMENT_PAGE_CHARS,
): DocumentPage[] {
  if (text.length === 0) return [];
  const size = Math.max(1, Math.floor(maxChars));
  const descriptors: Omit<DocumentPage, 'part' | 'parts'>[] = [];
  let start = 0;
  while (start < text.length) {
    const end = pageEnd(text, start, size);
    descriptors.push({ text, start, end });
    start = end;
  }
  return descriptors.map((page, index) => ({
    ...page,
    part: index + 1,
    parts: descriptors.length,
  }));
}

/**
 * Paginates labeled sections independently so a single large slide, section or
 * extracted block cannot force the whole section list into the DOM at once.
 */
export function paginateSections(
  sections: readonly { label: string; text: string }[],
  maxChars = DOCUMENT_PAGE_CHARS,
): DocumentPage[] {
  const pages: DocumentPage[] = [];
  for (const section of sections) {
    const sectionPages = paginateText(section.text, maxChars);
    if (sectionPages.length === 0) {
      pages.push({
        text: section.text,
        start: 0,
        end: 0,
        label: section.label,
        part: 1,
        parts: 1,
      });
      continue;
    }
    pages.push(
      ...sectionPages.map((page) => ({
        ...page,
        label: section.label,
      })),
    );
  }
  return pages;
}

export function pageText(page: DocumentPage): string {
  return page.text.slice(page.start, page.end);
}

export interface ItemPage {
  start: number;
  end: number;
  part: number;
  parts: number;
}

/**
 * Groups ordered items into pages by their text length. Item boundaries stay
 * intact, and every item belongs to exactly one page.
 */
export function paginateItems<T>(
  items: readonly T[],
  textOf: (item: T) => string,
  maxChars = DOCUMENT_PAGE_CHARS,
): ItemPage[] {
  if (items.length === 0) return [];
  const size = Math.max(1, Math.floor(maxChars));
  const ranges: { start: number; end: number }[] = [];
  let start = 0;
  let chars = 0;
  for (let index = 0; index < items.length; index += 1) {
    const length = textOf(items[index]!).length;
    if (index > start && chars + length > size) {
      ranges.push({ start, end: index });
      start = index;
      chars = 0;
    }
    chars += length;
  }
  ranges.push({ start, end: items.length });
  return ranges.map((range, index) => ({
    ...range,
    part: index + 1,
    parts: ranges.length,
  }));
}
