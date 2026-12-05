import { useMemo, type ReactNode } from 'react';
import { findTermHighlights } from '@/services/document-processing/normalize';

export interface HighlightedTextProps {
  text: string;
  terms: readonly string[];
}

/** Renders text with every normalized term match highlighted. */
export function HighlightedText({ text, terms }: HighlightedTextProps) {
  const parts = useMemo<ReactNode[]>(() => {
    const highlights = findTermHighlights(text, terms);
    if (highlights.length === 0) return [text];
    const nodes: ReactNode[] = [];
    let cursor = 0;
    highlights.forEach((highlight, index) => {
      if (highlight.start > cursor) nodes.push(text.slice(cursor, highlight.start));
      nodes.push(
        <mark
          key={`${highlight.start}-${index}`}
          className="rounded bg-warning-soft px-0.5 text-foreground"
        >
          {text.slice(highlight.start, highlight.end)}
        </mark>,
      );
      cursor = highlight.end;
    });
    if (cursor < text.length) nodes.push(text.slice(cursor));
    return nodes;
  }, [text, terms]);

  return <>{parts}</>;
}
