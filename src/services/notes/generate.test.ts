import { describe, expect, it } from 'vitest';
import type { ExtractedItem, StudySection } from '@/types';
import { detectFormulaVariables, generateSmartNotes, looksLikeChemicalFormula } from './generate';

function section(
  id: string,
  title: string,
  level: number,
  page: number | undefined,
  blocks: StudySection['blocks'],
): StudySection {
  return {
    id,
    documentId: 'doc-1',
    subjectId: 'sub-1',
    index: 0,
    title,
    level,
    ...(page !== undefined ? { page } : {}),
    blocks,
    text: blocks.map((block) => block.text).join('\n'),
  };
}

function item(
  type: ExtractedItem['type'],
  text: string,
  sectionId: string,
  sectionTitle: string,
  page?: number,
): ExtractedItem {
  return {
    id: `${type}-${text}`,
    documentId: 'doc-1',
    subjectId: 'sub-1',
    type,
    text,
    normalized: text.toLowerCase(),
    ...(page !== undefined ? { page } : {}),
    sectionId,
    sectionTitle,
    method:
      type === 'definition'
        ? 'definition-pattern-v1'
        : type === 'scientific-term'
          ? 'term-repetition-v1'
          : type === 'equation' || type === 'formula'
            ? 'equation-pattern-v1'
            : 'unit-pattern-v1',
    confidence: 'high',
    validated: type !== 'scientific-term',
  };
}

const SECTIONS: StudySection[] = [
  section('s1', 'Cell Biology', 1, 1, [
    {
      id: 'b1',
      type: 'paragraph',
      text: 'Photosynthesis is the process by which plants convert light into chemical energy.',
    },
    { id: 'b2', type: 'list', text: '1. Prepare a slide.\n2. Add a drop of water.', ordered: true, page: 1, items: ['Prepare a slide.', 'Add a drop of water.'] },
    { id: 'b3', type: 'list', text: 'Nucleus\nMitochondria', ordered: false, page: 1, items: ['Nucleus', 'Mitochondria'] },
    {
      id: 'b4',
      type: 'table',
      text: 'Organelle | Function',
      page: 2,
      table: {
        hasHeader: true,
        rows: [
          ['Organelle', 'Function'],
          ['Nucleus', 'Stores DNA'],
        ],
      },
    },
  ]),
  section('s2', 'Measurements', 2, 2, [
    { id: 'b5', type: 'paragraph', text: 'The sample mass is 5 kg.' },
  ]),
  section('s3', 'الخلية', 1, 3, [
    { id: 'b6', type: 'paragraph', text: 'الخلية هي الوحدة الأساسية للحياة.' },
  ]),
];

const ITEMS: ExtractedItem[] = [
  item('definition', 'Photosynthesis is the process by which plants convert light into chemical energy.', 's1', 'Cell Biology', 1),
  item('scientific-term', 'osmosis', 's1', 'Cell Biology', 1),
  item('abbreviation', 'ATP', 's2', 'Measurements', 2),
  item('unit', '5 kg', 's2', 'Measurements', 2),
  item('equation', 'v = d / t', 's2', 'Measurements', 2),
  item('formula', 'H2O', 's1', 'Cell Biology', 1),
  item('important-phrase', 'Energy is conserved.', 's2', 'Measurements', 2),
  item('definition', 'الخلية هي الوحدة الأساسية للحياة.', 's3', 'الخلية', 3),
];

describe('deterministic smart-note generation', () => {
  const generated = generateSmartNotes({
    documentId: 'doc-1',
    subjectId: 'sub-1',
    sections: SECTIONS,
    items: ITEMS,
  });

  it('creates every requested section plus an empty personal section', () => {
    expect(generated.sections.map((entry) => entry.kind)).toEqual([
      'outline',
      'key-terms',
      'definitions',
      'equations',
      'units',
      'procedures',
      'lists',
      'tables',
      'passages',
      'personal',
    ]);
    expect(generated.sections.at(-1)).toMatchObject({
      kind: 'personal',
      generated: false,
      bookmarked: false,
    });
  });

  it('preserves heading hierarchy and section/page source references', () => {
    const outline = generated.sections.find((entry) => entry.kind === 'outline');
    const headings = generated.entries.filter((entry) => entry.sectionId === outline?.id);
    expect(headings.map((entry) => entry.text)).toEqual([
      'Cell Biology',
      'Measurements',
      'الخلية',
    ]);
    expect(headings.map((entry) => entry.level)).toEqual([1, 2, 1]);
    expect(headings.map((entry) => entry.page)).toEqual([1, 2, 3]);
    expect(headings.every((entry) => entry.sourceTitle !== undefined)).toBe(true);
  });

  it('groups definitions, key terms, units, lists, procedures, tables and passages', () => {
    const byKind = (kind: string) => generated.entries.filter((entry) => entry.kind === kind);
    expect(byKind('definition')).toHaveLength(2);
    expect(byKind('definition').map((entry) => entry.text)).toContain(
      'الخلية هي الوحدة الأساسية للحياة.',
    );
    expect(byKind('key-term').map((entry) => entry.text)).toEqual(
      expect.arrayContaining(['osmosis', 'ATP']),
    );
    expect(byKind('unit')[0]?.text).toBe('5 kg');
    expect(byKind('procedure')).toHaveLength(2);
    expect(byKind('list')[0]?.items).toEqual(['Nucleus', 'Mitochondria']);
    expect(byKind('table')[0]?.table?.rows[1]).toEqual(['Nucleus', 'Stores DNA']);
    expect(byKind('passage')[0]?.text).toBe('Energy is conserved.');
  });

  it('keeps the exact extracted text as the restorable original', () => {
    const generatedEntries = generated.entries.filter((entry) => entry.generated);
    expect(generatedEntries.length).toBeGreaterThan(0);
    expect(generatedEntries.every((entry) => entry.originalText === entry.text)).toBe(true);
    expect(generated.entries.every((entry) => entry.text.length > 0)).toBe(true);
  });

  it('collects equations without interpreting their variables', () => {
    expect(generated.formulas).toHaveLength(2);
    const speed = generated.formulas.find((entry) => entry.formula === 'v = d / t');
    expect(speed?.variables.map((variable) => variable.symbol)).toEqual(['v', 'd', 't']);
    expect(speed?.variables.every((variable) => variable.meaning === '' && variable.unit === '')).toBe(
      true,
    );
    expect(speed?.sourceTitle).toBe('Measurements');
    expect(speed?.page).toBe(2);
    expect(speed?.originalFormula).toBe('v = d / t');

    const water = generated.formulas.find((entry) => entry.formula === 'H2O');
    expect(water?.variables).toEqual([]);
  });

  it('detects only symbol-like variables and skips functions and chemical formulas', () => {
    expect(detectFormulaVariables('F = m a')).toEqual(['F', 'm', 'a']);
    expect(detectFormulaVariables('sin(x) + y')).toEqual(['x', 'y']);
    expect(detectFormulaVariables('CO2 + H2O')).toEqual([]);
    expect(looksLikeChemicalFormula('H2SO4')).toBe(true);
    expect(looksLikeChemicalFormula('v = d / t')).toBe(false);
  });

  it('handles an empty document without inventing content', () => {
    const empty = generateSmartNotes({
      documentId: 'doc-empty',
      subjectId: 'sub-1',
      sections: [],
      items: [],
    });
    expect(empty.entries).toHaveLength(0);
    expect(empty.formulas).toHaveLength(0);
    expect(empty.sections).toHaveLength(10);
  });
});
