/** Small, dependency-free XML/HTML helpers safe to run inside a Web Worker. */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  times: '×',
  divide: '÷',
  deg: '°',
  micro: 'µ',
  plusmn: '±',
  sup2: '²',
  sup3: '³',
  middot: '·',
  rarr: '→',
  larr: '←',
  harr: '↔',
  le: '≤',
  ge: '≥',
  ne: '≠',
  asymp: '≈',
  infin: '∞',
  sum: '∑',
  radic: '√',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  mu: 'μ',
  pi: 'π',
  omega: 'ω',
  Delta: 'Δ',
  Omega: 'Ω',
};

const ENTITY_PATTERN = /&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g;

function fromCodePointSafe(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

export function decodeXmlEntities(value: string): string {
  return value.replace(ENTITY_PATTERN, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return fromCodePointSafe(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith('#')) {
      return fromCodePointSafe(Number.parseInt(entity.slice(1), 10));
    }
    return NAMED_ENTITIES[entity] ?? NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Converts an HTML/XML fragment into readable text without losing content. */
export function textFromMarkup(markup: string): string {
  return decodeXmlEntities(
    markup
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const VOID_TAGS = new Set(['img', 'br', 'hr', 'meta', 'link', 'input', 'col', 'area', 'base']);
const TAG_PATTERN = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>])*?)(\/?)>/g;

export interface MarkupElement {
  tag: string;
  inner: string;
}

/**
 * Returns the depth-0 elements of a markup string. Used to read Mammoth's HTML
 * output (headings, paragraphs, lists, tables) without a DOM parser, since Web
 * Workers have no DOMParser.
 */
export function splitTopLevelElements(markup: string): MarkupElement[] {
  const elements: MarkupElement[] = [];
  let depth = 0;
  let current: { tag: string; contentStart: number } | null = null;

  TAG_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_PATTERN.exec(markup)) !== null) {
    const closing = match[1] === '/';
    const tag = (match[2] ?? '').toLowerCase();
    const selfClosing = match[4] === '/' || VOID_TAGS.has(tag);

    if (closing) {
      if (depth === 0) continue;
      depth -= 1;
      if (depth === 0 && current) {
        elements.push({ tag: current.tag, inner: markup.slice(current.contentStart, match.index) });
        current = null;
      }
    } else if (!selfClosing) {
      if (depth === 0) current = { tag, contentStart: TAG_PATTERN.lastIndex };
      depth += 1;
    }
  }
  return elements;
}

export function matchElements(markup: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
  return Array.from(markup.matchAll(pattern), (match) => match[0]);
}

export function matchTagContents(markup: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  return Array.from(markup.matchAll(pattern), (match) => match[1] ?? '');
}
