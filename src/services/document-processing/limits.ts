/** Upper bounds that keep processing graceful for very large documents. */
export const ANALYSIS_LIMITS = {
  maxBlocks: 3000,
  maxSections: 500,
  maxTotalChars: 4_000_000,
  maxItems: 600,
  maxIndexTerms: 20_000,
  maxPdfPages: 300,
} as const;
