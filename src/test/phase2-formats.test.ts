import { describe, expect, it, vi } from 'vitest';
import { analyzeDocument } from '@/services/document-processing/analyze';

vi.mock('@/services/document-processing/pdf-client', async () => {
  const { legacyPdfjs } = await import('./pdfjs-legacy');
  return { pdfjsLib: legacyPdfjs };
});
import {
  createDocxBlob,
  createPdfBlob,
  createPptxBlob,
  docxHeading,
  docxParagraph,
  docxTable,
  makeMeta,
  pptxBulletSlide,
  pptxTableSlide,
} from './fixtures';

describe('DOCX extraction (Mammoth)', () => {
  it('reads the package title, headings, paragraphs, tables and units', async () => {
    const body = [
      docxHeading('Cell Biology', 1),
      docxParagraph(
        'Photosynthesis: the process by which plants convert light energy into chemical energy.',
      ),
      docxHeading('Measurements', 2),
      docxParagraph('The sample mass is 5 kg.'),
      docxTable([
        ['Term', 'Meaning'],
        ['Cell', 'Basic unit of life'],
      ]),
    ].join('');

    const result = await analyzeDocument({
      meta: makeMeta({ kind: 'docx', name: 'biology', fileName: 'biology.docx' }),
      blob: await createDocxBlob(body, 'Cell Biology'),
    });

    expect(result.structure.status).toBe('ready');
    expect(result.sections.map((section) => section.title)).toContain('Cell Biology');
    expect(result.sections.map((section) => section.title)).toContain('Measurements');
    const table = result.sections
      .flatMap((section) => section.blocks)
      .find((block) => block.type === 'table');
    expect(table?.table?.rows[1]).toEqual(['Cell', 'Basic unit of life']);
    expect(result.items.some((item) => item.type === 'unit')).toBe(true);
    expect(result.items.find((item) => item.type === 'definition')?.text).toContain(
      'Photosynthesis',
    );
  });
});

describe('PPTX extraction (JSZip + XML)', () => {
  it('preserves slide numbers for sections, lists, tables and items', async () => {
    const slides = [
      pptxBulletSlide('Cell Structure', ['Nucleus', 'Mitochondria', 'Ribosome']),
      pptxTableSlide('Cell Parts', [
        ['Part', 'Function'],
        ['Nucleus', 'Stores DNA'],
      ]),
    ];

    const result = await analyzeDocument({
      meta: makeMeta({ kind: 'pptx', name: 'cells', fileName: 'cells.pptx' }),
      blob: await createPptxBlob(slides, 'Cell Structure'),
    });

    expect(result.structure.status).toBe('ready');
    expect(result.structure.pageCount).toBe(2);
    expect(result.sections[0]?.title).toBe('Cell Structure');
    expect(result.sections[0]?.page).toBe(1);
    expect(result.sections[1]?.title).toBe('Cell Parts');
    expect(result.sections[1]?.page).toBe(2);

    const list = result.sections[0]?.blocks.find((block) => block.type === 'list');
    expect(list?.items).toEqual(['Nucleus', 'Mitochondria', 'Ribosome']);
    const table = result.sections[1]?.blocks.find((block) => block.type === 'table');
    expect(table?.table?.rows[1]).toEqual(['Nucleus', 'Stores DNA']);

    const headingItems = result.items.filter((item) => item.type === 'heading');
    expect(headingItems.some((item) => item.page === 2)).toBe(true);
  });
});

describe('PDF extraction (PDF.js)', () => {
  it('keeps page references from the PDF text layer', async () => {
    const result = await analyzeDocument({
      meta: makeMeta({ kind: 'pdf', name: 'lecture', fileName: 'lecture.pdf' }),
      blob: createPdfBlob(['Cell Biology', 'The cell is the basic unit of life.', 'Mass is 5 kg.']),
    });

    expect(result.structure.status).toBe('ready');
    expect(result.structure.pageCount).toBe(1);
    const blocks = result.sections.flatMap((section) => section.blocks);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.every((block) => block.page === 1)).toBe(true);
    expect(blocks.map((block) => block.text).join(' ')).toContain('basic unit of life');
    expect(result.structure.warnings.map((warning) => warning.code)).toContain(
      'tables-unavailable',
    );
  }, 30_000);
});

describe('malformed documents', () => {
  it('reports a corrupted PPTX without throwing', async () => {
    const result = await analyzeDocument({
      meta: makeMeta({ kind: 'pptx', name: 'broken', fileName: 'broken.pptx' }),
      blob: new Blob(['this is not a zip archive'], { type: 'application/zip' }),
    });
    expect(result.structure.status).toBe('error');
    expect(result.structure.error?.length).toBeGreaterThan(0);
    expect(result.sections).toEqual([]);
  });

  it('reports a corrupted DOCX without throwing', async () => {
    const result = await analyzeDocument({
      meta: makeMeta({ kind: 'docx', name: 'broken', fileName: 'broken.docx' }),
      blob: new Blob(['not a word package'], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
    });
    expect(result.structure.status).toBe('error');
  });

  it('reports a corrupted PDF without throwing', async () => {
    const result = await analyzeDocument({
      meta: makeMeta({ kind: 'pdf', name: 'broken', fileName: 'broken.pdf' }),
      blob: new Blob(['%PDF-1.4 broken'], { type: 'application/pdf' }),
    });
    expect(result.structure.status).toBe('error');
  });
});
