import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { DocumentKind, DocumentMeta } from '@/types';
import { extractDocumentContent } from './extract';
import { detectDocumentKind, documentDisplayName } from './kinds';

function meta(fileName: string, kind?: DocumentKind): DocumentMeta {
  return {
    id: 'document-1',
    subjectId: 'subject-1',
    name: documentDisplayName(fileName),
    fileName,
    mimeType: 'application/octet-stream',
    kind: kind ?? detectDocumentKind(fileName),
    size: 1,
    createdAt: 1,
    updatedAt: 1,
  };
}

const SLIDE_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:txBody>
          <a:p><a:r><a:t>Photosynthesis</a:t></a:r></a:p>
          <a:p><a:r><a:t>Light reactions</a:t></a:r></a:p>
          <a:p><a:r><a:t>Calvin cycle</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;

async function pptxBlob(slides: Record<string, string>): Promise<Blob> {
  const zip = new JSZip();
  for (const [path, xml] of Object.entries(slides)) zip.file(path, xml);
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new Blob([new Uint8Array(bytes)], { type: 'application/zip' });
}

describe('document kind detection', () => {
  it('detects supported formats and falls back to unsupported', () => {
    expect(detectDocumentKind('notes.pdf')).toBe('pdf');
    expect(detectDocumentKind('ESSAY.DOCX')).toBe('docx');
    expect(detectDocumentKind('slides.pptx')).toBe('pptx');
    expect(detectDocumentKind('readme.md')).toBe('md');
    expect(detectDocumentKind('notes.txt')).toBe('txt');
    expect(detectDocumentKind('archive.zip')).toBe('unsupported');
    expect(detectDocumentKind('image.png', 'image/png')).toBe('unsupported');
  });

  it('derives a readable document name', () => {
    expect(documentDisplayName('Lecture 4 - Alkenes.pdf')).toBe('Lecture 4 - Alkenes');
    expect(documentDisplayName('no-extension')).toBe('no-extension');
  });
});

describe('text extraction', () => {
  it('reads TXT files', async () => {
    const content = await extractDocumentContent(
      meta('notes.txt'),
      new Blob(['Line one\r\nLine two']),
    );
    expect(content.status).toBe('ready');
    expect(content.text).toBe('Line one\nLine two');
  });

  it('reads Markdown files', async () => {
    const content = await extractDocumentContent(
      meta('notes.md'),
      new Blob(['# Heading\n\nBody text']),
    );
    expect(content.status).toBe('ready');
    expect(content.text).toContain('# Heading');
  });

  it('reports empty text files instead of pretending they were read', async () => {
    const content = await extractDocumentContent(meta('blank.txt'), new Blob(['   \n ']));
    expect(content.status).toBe('empty');
    expect(content.text).toBe('');
  });

  it('extracts slide text from PPTX', async () => {
    const blob = await pptxBlob({ 'ppt/slides/slide1.xml': SLIDE_XML });
    const content = await extractDocumentContent(meta('deck.pptx'), blob);

    expect(content.status).toBe('ready');
    expect(content.sections?.[0]?.text).toContain('Photosynthesis');
    expect(content.sections?.[0]?.text).toContain('Calvin cycle');
    expect(content.text).toContain('Light reactions');
  });

  it('reports a PPTX with no slides as an extraction error', async () => {
    const blob = await pptxBlob({ 'docProps/app.xml': '<Properties />' });
    const content = await extractDocumentContent(meta('deck.pptx'), blob);

    expect(content.status).toBe('error');
    expect(content.error).toContain('No slides');
  });

  it('reports corrupt DOCX files as an extraction error', async () => {
    const content = await extractDocumentContent(
      meta('broken.docx'),
      new Blob(['this is not a zip archive']),
    );

    expect(content.status).toBe('error');
    expect(content.error).toBeTruthy();
    expect(content.text).toBe('');
  });

  it('marks unsupported formats without attempting extraction', async () => {
    const content = await extractDocumentContent(
      meta('archive.zip', 'unsupported'),
      new Blob(['bytes']),
    );
    expect(content.status).toBe('unsupported');
    expect(content.engine).toBe('none');
  });
});
