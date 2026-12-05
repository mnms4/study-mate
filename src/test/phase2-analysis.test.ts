import { describe, expect, it } from 'vitest';
import { analyzeDocument } from '@/services/document-processing/analyze';
import { normalizeTerm } from '@/services/document-processing/normalize';
import { createTextFile, makeMeta } from './fixtures';

async function analyzeText(content: string, name = 'notes.txt') {
  return analyzeDocument({
    meta: makeMeta({ kind: 'txt', name: 'notes', fileName: name }),
    blob: createTextFile(name, content),
  });
}

const TXT = `BIOLOGY NOTES
=============

Chapter 1 Cells

Photosynthesis: the process by which plants convert light energy into chemical energy.
The sample mass is 5 kg and the force is 10 N.
F = m a
Water has the formula H2O.
- Nucleus
- Mitochondria
- Ribosome

Term\tMeaning
Cell\tBasic unit of life
Nucleus\tContains DNA
`;

describe('TXT structure and classification', () => {
  it('extracts headings, paragraphs, lists, tables and definitions', async () => {
    const result = await analyzeText(TXT);
    const { structure, sections, items } = result;

    expect(structure.status).toBe('ready');
    expect(structure.engine).toBe('text-layout-v1');
    expect(sections.map((section) => section.title)).toContain('BIOLOGY NOTES');
    expect(sections.map((section) => section.title)).toContain('Chapter 1 Cells');

    const blocks = sections.flatMap((section) => section.blocks);
    expect(blocks.some((block) => block.type === 'list')).toBe(true);
    const table = blocks.find((block) => block.type === 'table');
    expect(table?.table?.rows[1]).toEqual(['Cell', 'Basic unit of life']);

    expect(items.some((item) => item.type === 'definition')).toBe(true);
    expect(items.some((item) => item.type === 'unit')).toBe(true);
    expect(items.some((item) => item.type === 'equation')).toBe(true);
    expect(items.some((item) => item.type === 'formula')).toBe(true);
    expect(items.some((item) => item.type === 'heading')).toBe(true);
  });

  it('records provenance for every item and never claims heuristics are certain', async () => {
    const result = await analyzeText(TXT);
    expect(result.items.length).toBeGreaterThan(0);
    for (const item of result.items) {
      expect(item.documentId).toBe('doc-1');
      expect(item.subjectId).toBe('sub-1');
      expect(item.sectionId.length).toBeGreaterThan(0);
      expect(item.method.length).toBeGreaterThan(0);
      expect(['high', 'medium', 'low']).toContain(item.confidence);
      expect(typeof item.validated).toBe('boolean');
      expect(item.text.length).toBeGreaterThan(0);
    }
    const heuristic = result.items.filter((item) => !item.validated);
    expect(heuristic.every((item) => item.confidence !== 'high')).toBe(true);
  });

  it('builds a normalized search index that keeps scientific symbols', async () => {
    const result = await analyzeText(`${TXT}\nConcentration is 12 % at 25 °C with 5 µm gaps.\n`);
    const terms = result.indexEntries.map((entry) => entry.term);
    expect(terms).toContain('photosynthesis');
    expect(terms).toContain('%');
    expect(terms).toContain('°c');
    expect(terms).toContain('µm');
    expect(result.indexEntries.every((entry) => entry.sectionIds.length > 0)).toBe(true);
  });

  it('handles Arabic text with harakat, tatweel and the definite article', async () => {
    const result = await analyzeText(
      `الفصل الأول: الخلية\n\nالخَلِيَّة هي الوحدة الأساسية للحياة.\nتحتوي الخلية على النواة.\nالخـــلية تتكون من غشاء.\n`,
    );
    expect(result.sections[0]?.title).toContain('الفصل الأول');
    const terms = result.indexEntries.map((entry) => entry.term);
    expect(terms).toContain('خليه');
    expect(normalizeTerm('الخَلِيَّة')).toBe('خليه');
    expect(normalizeTerm('الخـــلية')).toBe('خليه');
  });

  it('caps very large documents and reports the truncation', async () => {
    const paragraphs = Array.from(
      { length: 3200 },
      (_unused, index) => `Paragraph ${index} explains cell structure and membrane transport.`,
    );
    const result = await analyzeText(paragraphs.join('\n\n'));
    expect(result.structure.blockCount).toBeLessThanOrEqual(3000);
    expect(result.structure.warnings.map((warning) => warning.code)).toContain(
      'content-truncated',
    );
  });

  it('returns an empty status for whitespace-only files instead of failing', async () => {
    const result = await analyzeText('   \n\n \t ');
    expect(result.structure.status).toBe('empty');
    expect(result.structure.warnings.map((warning) => warning.code)).toContain('no-text');
  });
});

describe('Markdown structure', () => {
  it('reads headings, ordered lists, tables, code and image warnings', async () => {
    const markdown = `# Cells

**Photosynthesis** is essential for life. Note that plants use light.

1. Nucleus
2. Membrane

| Term | Meaning |
| --- | --- |
| Cell | Unit of life |
| Nucleus | Contains DNA |

![Diagram](diagram.png)

\`\`\`
H2O
\`\`\`
`;
    const result = await analyzeDocument({
      meta: makeMeta({ kind: 'md', name: 'cells', fileName: 'cells.md' }),
      blob: createTextFile('cells.md', markdown),
    });

    expect(result.sections[0]?.title).toBe('Cells');
    const blocks = result.sections.flatMap((section) => section.blocks);
    expect(blocks.find((block) => block.type === 'list')?.ordered).toBe(true);
    const table = blocks.find((block) => block.type === 'table');
    expect(table?.table?.hasHeader).toBe(true);
    expect(table?.table?.rows[1]).toEqual(['Cell', 'Unit of life']);
    expect(blocks.some((block) => block.type === 'code')).toBe(true);
    expect(result.structure.warnings.map((warning) => warning.code)).toContain('images-skipped');
    expect(result.items.some((item) => item.type === 'important-phrase')).toBe(true);
  });
});
