import JSZip from 'jszip';
import type { DocumentContent, DocumentMeta, DocumentSection } from '@/types';
import { normalizeText } from './text';

const DRAWING_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const SLIDE_PATTERN = /^ppt\/slides\/slide(\d+)\.xml$/i;

function collectParagraphs(xml: Document): string[] {
  const paragraphs = Array.from(xml.getElementsByTagNameNS(DRAWING_NS, 'p'));
  const paragraphNodes =
    paragraphs.length > 0 ? paragraphs : Array.from(xml.getElementsByTagName('a:p'));

  return paragraphNodes
    .map((paragraph) => {
      const runs = Array.from(paragraph.getElementsByTagNameNS(DRAWING_NS, 't'));
      const fallback = runs.length > 0 ? runs : Array.from(paragraph.getElementsByTagName('a:t'));
      return fallback.map((run) => run.textContent ?? '').join('').trim();
    })
    .filter((line) => line.length > 0);
}

/**
 * PPTX text extraction: unzip the presentation, then read the DrawingML text
 * runs for each slide. No rendering is attempted, so shapes and images are not
 * reproduced — only the text a student would search for.
 */
export async function extractPptxText(
  meta: DocumentMeta,
  blob: Blob,
): Promise<DocumentContent> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const slideEntries = Object.keys(zip.files)
    .map((path) => ({ path, match: SLIDE_PATTERN.exec(path) }))
    .filter((entry): entry is { path: string; match: RegExpExecArray } => entry.match !== null)
    .sort((a, b) => Number(a.match[1]) - Number(b.match[1]));

  if (slideEntries.length === 0) {
    throw new Error('No slides were found inside this presentation.');
  }

  const parser = new DOMParser();
  const sections: DocumentSection[] = [];

  for (const [index, entry] of slideEntries.entries()) {
    const file = zip.file(entry.path);
    if (!file) continue;
    const xmlText = await file.async('string');
    const xml = parser.parseFromString(xmlText, 'application/xml');
    if (xml.getElementsByTagName('parsererror').length > 0) {
      throw new Error(`Slide ${index + 1} contains unreadable XML.`);
    }
    const lines = collectParagraphs(xml);
    sections.push({
      label: String(Number(entry.match[1]) || index + 1),
      text: lines.join('\n'),
    });
  }

  const text = normalizeText(
    sections
      .map((section) => section.text)
      .filter(Boolean)
      .join('\n\n'),
  );

  return {
    documentId: meta.id,
    kind: meta.kind,
    status: text.trim().length > 0 ? 'ready' : 'empty',
    text,
    sections,
    extractedAt: Date.now(),
    engine: 'jszip + DOMParser',
  };
}
