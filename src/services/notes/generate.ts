import type {
  ExtractedItem,
  FormulaEntry,
  FormulaVariable,
  NoteKind,
  NoteSectionKind,
  StudyNoteEntry,
  StudyNoteSection,
  StudySection,
} from '@/types';
import { newId } from '@/utils/id';
import { normalizeTerm } from '@/services/document-processing/normalize';

export interface NoteGenerationInput {
  documentId: string;
  subjectId: string;
  sections: readonly StudySection[];
  items: readonly ExtractedItem[];
}

export interface GeneratedNotes {
  sections: StudyNoteSection[];
  entries: StudyNoteEntry[];
  formulas: FormulaEntry[];
}

const SECTION_SPECS: readonly {
  kind: Exclude<NoteSectionKind, 'personal'>;
  title: string;
}[] = [
  { kind: 'outline', title: 'Main headings' },
  { kind: 'key-terms', title: 'Key terms' },
  { kind: 'definitions', title: 'Definitions' },
  { kind: 'equations', title: 'Equations and formulas' },
  { kind: 'units', title: 'Units and symbols' },
  { kind: 'procedures', title: 'Numbered procedures' },
  { kind: 'lists', title: 'Lists' },
  { kind: 'tables', title: 'Tables' },
  { kind: 'passages', title: 'Important passages' },
];

const FUNCTION_NAMES = new Set(['sin', 'cos', 'tan', 'log', 'ln', 'exp', 'lim', 'max', 'min', 'sqrt']);

const CHEMICAL_TOKEN = /^(?:[A-Z][a-z]?\d{0,3}){2,}$/;

export function looksLikeChemicalFormula(value: string): boolean {
  const token = value.trim();
  return /\d/.test(token) && CHEMICAL_TOKEN.test(token);
}

/**
 * Lists the symbols that look like variables in a formula. This never guesses
 * what a symbol means or which unit it has; those fields stay empty for the
 * student to fill in.
 */
export function detectFormulaVariables(formula: string): string[] {
  if (looksLikeChemicalFormula(formula)) return [];
  const symbols: string[] = [];
  const pattern = /(^|[^A-Za-z0-9_])([A-Za-z][A-Za-z0-9_]*|[\u0391-\u03C9\u0394\u03A9])(?=$|[^A-Za-z0-9_])/g;
  for (const match of formula.matchAll(pattern)) {
    const token = match[2];
    if (!token) continue;
    if (CHEMICAL_TOKEN.test(token)) continue;
    if (token.length > 1 && !token.includes('_')) {
      if (FUNCTION_NAMES.has(token.toLowerCase())) continue;
      if (/^[A-Za-z]{2,}$/.test(token)) continue;
    }
    if (!symbols.includes(token)) symbols.push(token);
    if (symbols.length >= 16) break;
  }
  return symbols;
}

function formulaKey(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Deterministic note organization. It groups already-extracted structure and
 * items into study sections; it does not summarize, paraphrase or invent facts.
 */
export function generateSmartNotes(input: NoteGenerationInput): GeneratedNotes {
  const { documentId, subjectId, sections: documentSections, items } = input;
  const now = Date.now();

  const noteSections: StudyNoteSection[] = SECTION_SPECS.map((spec, index) => ({
    id: newId(),
    documentId,
    subjectId,
    kind: spec.kind,
    title: spec.title,
    generated: true,
    bookmarked: false,
    order: index,
    createdAt: now,
    updatedAt: now,
  }));

  const personal: StudyNoteSection = {
    id: newId(),
    documentId,
    subjectId,
    kind: 'personal',
    title: 'Personal notes',
    generated: false,
    bookmarked: false,
    order: noteSections.length,
    createdAt: now,
    updatedAt: now,
  };
  noteSections.push(personal);

  const sectionByKind = new Map<NoteSectionKind, StudyNoteSection>(
    noteSections.map((section) => [section.kind, section]),
  );
  const entries: StudyNoteEntry[] = [];
  const orders = new Map<string, number>();

  const addEntry = (
    kind: SectionKindForEntry,
    data: Omit<
      StudyNoteEntry,
      'id' | 'documentId' | 'subjectId' | 'sectionId' | 'kind' | 'order' | 'createdAt' | 'updatedAt' | 'generated'
    > & { kind: NoteKind },
  ) => {
    const section = sectionByKind.get(kind);
    if (!section) return;
    const order = orders.get(section.id) ?? 0;
    orders.set(section.id, order + 1);
    const entry: StudyNoteEntry = {
      id: newId(),
      documentId,
      subjectId,
      sectionId: section.id,
      generated: true,
      order,
      createdAt: now,
      updatedAt: now,
      ...data,
    };
    entries.push(entry);
  };

  // Main headings, in document order and with the heading hierarchy preserved.
  for (const section of documentSections) {
    if (!section.title.trim()) continue;
    addEntry('outline', {
      kind: 'heading',
      text: section.title,
      originalText: section.title,
      level: section.level,
      sourceSectionId: section.id,
      sourceTitle: section.title,
      ...(section.page !== undefined ? { page: section.page } : {}),
    });
  }

  const addItems = (
    kind: SectionKindForEntry,
    itemTypes: readonly ExtractedItem['type'][],
    noteKind: NoteKind,
  ) => {
    const seen = new Set<string>();
    for (const item of items) {
      if (!itemTypes.includes(item.type)) continue;
      const key = `${normalizeTerm(item.text)}|${item.sectionId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      addEntry(kind, {
        kind: noteKind,
        text: item.text,
        originalText: item.text,
        itemType: item.type,
        sourceSectionId: item.sectionId,
        sourceTitle: item.sectionTitle,
        ...(item.page !== undefined ? { page: item.page } : {}),
      });
    }
  };

  addItems('key-terms', ['scientific-term', 'abbreviation'], 'key-term');
  addItems('definitions', ['definition'], 'definition');
  addItems('units', ['unit'], 'unit');
  addItems('passages', ['important-phrase'], 'passage');

  for (const item of items) {
    if (item.type === 'equation' || item.type === 'formula') {
      addEntry('equations', {
        kind: item.type === 'equation' ? 'equation' : 'formula',
        text: item.text,
        originalText: item.text,
        itemType: item.type,
        sourceSectionId: item.sectionId,
        sourceTitle: item.sectionTitle,
        ...(item.page !== undefined ? { page: item.page } : {}),
      });
    }
  }

  // Numbered and bulleted list structure comes directly from extracted blocks.
  for (const section of documentSections) {
    for (const block of section.blocks) {
      if (block.type !== 'list' || !block.items || block.items.length === 0) continue;
      const page = block.page ?? section.page;
      if (block.ordered) {
        for (const item of block.items) {
          addEntry('procedures', {
            kind: 'procedure',
            text: item,
            originalText: item,
            sourceSectionId: section.id,
            sourceTitle: section.title,
            ...(page !== undefined ? { page } : {}),
          });
        }
      } else {
        addEntry('lists', {
          kind: 'list',
          text: block.items.join('\n'),
          originalText: block.text,
          items: [...block.items],
          sourceSectionId: section.id,
          sourceTitle: section.title,
          ...(page !== undefined ? { page } : {}),
        });
      }
    }
  }

  for (const section of documentSections) {
    for (const block of section.blocks) {
      if (block.type !== 'table' || !block.table || block.table.rows.length === 0) continue;
      const page = block.page ?? section.page;
      addEntry('tables', {
        kind: 'table',
        text: block.text,
        originalText: block.text,
        table: {
          rows: block.table.rows.map((row) => [...row]),
          hasHeader: block.table.hasHeader,
        },
        sourceSectionId: section.id,
        sourceTitle: section.title,
        ...(page !== undefined ? { page } : {}),
      });
    }
  }

  const formulas: FormulaEntry[] = [];
  const seenFormulas = new Set<string>();
  for (const item of items) {
    if (item.type !== 'equation' && item.type !== 'formula') continue;
    const key = formulaKey(item.text);
    if (seenFormulas.has(key)) continue;
    seenFormulas.add(key);
    const variables: FormulaVariable[] = detectFormulaVariables(item.text).map((symbol) => ({
      symbol,
      meaning: '',
      unit: '',
      detected: true,
    }));
    formulas.push({
      id: newId(),
      documentId,
      subjectId,
      formula: item.text,
      originalFormula: item.text,
      variables,
      explanation: '',
      sourceSectionId: item.sectionId,
      sourceTitle: item.sectionTitle,
      ...(item.page !== undefined ? { page: item.page } : {}),
      generated: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  return { sections: noteSections, entries, formulas };
}

type SectionKindForEntry = Exclude<NoteSectionKind, 'personal'>;
