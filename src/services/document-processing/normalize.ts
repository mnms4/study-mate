/**
 * Deterministic text normalization used by the search index and matching.
 *
 * Deliberately conservative: meaningful scientific symbols (/ % ° + = ^ µ · ×)
 * are preserved, so searches for units and formulas keep working.
 */

// Harakat, tanween, shadda, sukun, hamza/maddah marks and tatweel.
const ARABIC_MARKS = /[\u064B-\u0655\u0670\u0640]/g;
const EDGE_PUNCTUATION = /[.,;:!?()[\]{}"'«»“”‘’…،؛؟]/;
const EDGE_PUNCTUATION_GLOBAL = /^[.,;:!?()[\]{}"'«»“”‘’…،؛؟]+|[.,;:!?()[\]{}"'«»“”‘’…،؛؟]+$/g;
const WHITESPACE_RUN = /[^\s]+/gu;

export interface TextToken {
  raw: string;
  term: string;
  start: number;
  end: number;
}

export function normalizeTerm(value: string): string {
  // No Unicode normalization: it would rewrite meaningful symbols (µ → μ).
  const normalized = value
    .toLowerCase()
    .replace(ARABIC_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[’‘]/g, "'")
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(EDGE_PUNCTUATION_GLOBAL, '');

  // Arabic definite article: "الخلية" and "خلية" should find each other.
  if (/^ال[\u0600-\u06FF]{3,}$/.test(normalized)) return normalized.slice(2);
  return normalized;
}

/**
 * Splits text into searchable tokens while keeping offsets into the original
 * string, which is what highlighting uses.
 */
export function tokenize(text: string): TextToken[] {
  const tokens: TextToken[] = [];
  WHITESPACE_RUN.lastIndex = 0;
  for (const match of text.matchAll(WHITESPACE_RUN)) {
    const rawMatch = match[0];
    const baseIndex = match.index ?? 0;
    let start = 0;
    let end = rawMatch.length;
    while (start < end && EDGE_PUNCTUATION.test(rawMatch[start] ?? '')) start += 1;
    while (end > start && EDGE_PUNCTUATION.test(rawMatch[end - 1] ?? '')) end -= 1;
    if (end <= start) continue;

    const raw = rawMatch.slice(start, end);
    const term = normalizeTerm(raw);
    if (term.length === 0) continue;
    tokens.push({ raw, term, start: baseIndex + start, end: baseIndex + end });
  }
  return tokens;
}

export function queryTerms(query: string): string[] {
  const terms = tokenize(query).map((token) => token.term);
  return [...new Set(terms.filter((term) => term.length > 0))];
}

/**
 * Exact match, plus prefix matching for terms of three or more characters so
 * simple plurals ("cell" / "cells") resolve without stemming heuristics.
 */
export function termMatches(tokenTerm: string, queryTerm: string): boolean {
  if (tokenTerm === queryTerm) return true;
  return queryTerm.length >= 3 && tokenTerm.startsWith(queryTerm);
}

export function findTermHighlights(
  text: string,
  terms: readonly string[],
): { start: number; end: number }[] {
  if (terms.length === 0) return [];
  return tokenize(text)
    .filter((token) => terms.some((term) => termMatches(token.term, term)))
    .map((token) => ({ start: token.start, end: token.end }));
}
