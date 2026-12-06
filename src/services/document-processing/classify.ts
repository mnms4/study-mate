import type {
  ExtractedItem,
  ExtractedItemType,
  ExtractionMethod,
  ItemConfidence,
  StudySection,
} from '@/types';
import { newId } from '@/utils/id';
import { normalizeTerm, tokenize } from './normalize';
import { ANALYSIS_LIMITS } from './limits';

interface ItemDraft {
  type: ExtractedItemType;
  text: string;
  sectionId: string;
  sectionTitle: string;
  page?: number;
  method: ExtractionMethod;
  confidence: ItemConfidence;
  validated: boolean;
}

const MAX_ITEM_TEXT = 400;

const DEFINITION_LABELS = new Set([
  'note',
  'notes',
  'example',
  'examples',
  'figure',
  'fig',
  'table',
  'chapter',
  'section',
  'exercise',
  'answer',
  'hint',
  'ملاحظه',
  'مثال',
  'شكل',
  'جدول',
  'تمرين',
  'الجواب',
  'الفصل',
]);

const STOPWORDS = new Set([
  'the', 'and', 'that', 'this', 'with', 'from', 'have', 'has', 'had', 'were', 'was',
  'are', 'for', 'not', 'but', 'they', 'their', 'there', 'these', 'those', 'which',
  'when', 'where', 'what', 'will', 'would', 'could', 'should', 'into', 'than',
  'then', 'them', 'also', 'such', 'each', 'more', 'most', 'some', 'other', 'using',
  'used', 'use', 'can', 'may', 'between', 'because', 'about', 'only', 'very',
  'كذلك', 'ايضا', 'ولكن', 'لكن', 'هذا', 'هذه', 'ذلك', 'التي', 'الذي', 'الذين',
  'من', 'في', 'على', 'عن', 'الى', 'إلى', 'مع', 'هو', 'هي', 'هم', 'كان', 'كانت',
  'يكون', 'تكون', 'بين', 'حيث', 'كما', 'كل', 'بعض', 'او', 'أو', 'ثم', 'قد',
]);

const UNIT_SYMBOLS = new Set([
  'kg', 'g', 'mg', 'µg', 'ug', 'ng', 'm', 'cm', 'mm', 'km', 'nm', 'µm',
  's', 'ms', 'min', 'h', 'hr', 'hz', 'khz', 'mhz', 'ghz',
  'pa', 'kpa', 'mpa', 'j', 'kj', 'cal', 'kcal', 'w', 'kw', 'mw',
  'v', 'mv', 'kv', 'a', 'ma', 'mol', 'mmol', 'l', 'ml', 'µl',
  '°c', '°f', 'k', '%', 'rpm', 'bar', 'atm', 'ppm', 'db', 'ω', 'ohm', 'n',
]);

const DEFINITION_COLON = /^([^:：–—]{2,60})[:：–—]\s+(.{8,400})$/;
const DEFINITION_VERBAL =
  /^(.{2,60}?)\s+(?:is defined as|is called|refers to|means|is known as)\s+(.{5,300})$/i;
/**
 * Plain "X is …" / "X are …" sentences are the most common lecture definition.
 * They are accepted only when the subject reads like a concept term, so
 * "The sky is blue" is not turned into a definition of "The sky".
 */
const DEFINITION_PLAIN = /^(.{2,60}?)\s+(?:is|are)\s+(.{20,300})$/i;
const NON_TERM_START =
  /^(?:the|a|an|this|that|these|those|it|they|there|here|we|you|i|he|she|all|some|many|most|each|every|no|not)\b/i;
const DEFINITION_ARABIC =
  /^(.{2,60}?)\s*(?:هو|هي|يعرف بأنه|تعرف بأنه|يُعرف بأنه|يعني|تعني)\s+(.{5,300})$/;

const ABBREVIATION_LONG =
  /\b([A-Z][A-Za-z0-9]{1,7})\s*\(([^)]{3,80})\)/;
const ABBREVIATION_SHORT = /\(([A-Z]{2,10})\)/;
const ABBREVIATION_COLON = /\b([A-Z]{2,8})\s*[:–-]\s*([A-Za-z][^.;\n]{2,80})/;

const UNIT_PATTERN = /(?:^|[\s(])([+-]?\d+(?:[.,]\d+)?)\s*(%|°[CFcf]?|[A-Za-zµμΩ]{1,6})(?=$|[\s).,;:])/g;

const IMPORTANT_CUE =
  /\b(important|note that|remember|essential|key point|must|never|always|law of)\b|(?:ملاحظة|مهم|يجب|تذكر|القاعدة|قانون|تعريف)/i;

const MATH_CUE = /\b(?:sin|cos|tan|log|ln|exp|lim|sqrt)\s*\(|√|∫|∑|\^/;
const SCIENTIFIC_SUFFIX = /(ology|osis|itis|ase|tion|sion|ism|ity|sis|ics|emia|uria)$/i;

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_TEXT);
}

function definitionTermIsUsable(term: string): boolean {
  const cleaned = term.trim();
  if (cleaned.length < 2 || cleaned.length > 60) return false;
  if (!/\p{L}/u.test(cleaned)) return false;
  if (NON_TERM_START.test(cleaned)) return false;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 5;
}

function splitSentences(text: string): string[] {
  return (text.match(/[^.!?؟\n]+[.!?؟]?/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 8);
}

function sentenceWith(text: string, token: string): string {
  const sentences = splitSentences(text);
  const match = sentences.find((sentence) => sentence.includes(token));
  return clean(match ?? text);
}

function chemicalFormula(token: string): boolean {
  if (!/\d/.test(token) || token.length > 15) return false;
  if (!/^(?:[A-Z][a-z]?\d{0,3}){2,}$/.test(token)) return false;
  const symbols = token.match(/[A-Z][a-z]?/g) ?? [];
  return new Set(symbols).size >= 2;
}

function equationLike(line: string): boolean {
  if (!/[=<>≤≥≈≠]/.test(line) || line.length > 90) return false;
  return !/\b(the|and|of|are|is|was|were|في|من|هو|هي|هذا|هذه)\b/i.test(line);
}

interface TermStat {
  term: string;
  count: number;
  sectionIds: Set<string>;
  sectionId: string;
  sectionTitle: string;
  page?: number;
}

function collectTermStats(sections: readonly StudySection[]): Map<string, TermStat> {
  const stats = new Map<string, TermStat>();
  for (const section of sections) {
    for (const token of tokenize(section.text)) {
      const raw = token.raw;
      if (STOPWORDS.has(token.term)) continue;
      if (token.term.length < 4 || /^\d+$/.test(token.term)) continue;
      if (UNIT_SYMBOLS.has(token.term)) continue;
      const existing = stats.get(token.term);
      if (existing) {
        existing.count += 1;
        existing.sectionIds.add(section.id);
      } else {
        stats.set(token.term, {
          term: raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''),
          count: 1,
          sectionIds: new Set([section.id]),
          sectionId: section.id,
          sectionTitle: section.title,
          ...(section.page !== undefined ? { page: section.page } : {}),
        });
      }
    }
  }
  return stats;
}

function classifySection(section: StudySection): {
  definitions: ItemDraft[];
  abbreviations: ItemDraft[];
  equations: ItemDraft[];
  units: ItemDraft[];
  lists: ItemDraft[];
  formulas: ItemDraft[];
  cues: ItemDraft[];
} {
  const definitions: ItemDraft[] = [];
  const abbreviations: ItemDraft[] = [];
  const equations: ItemDraft[] = [];
  const units: ItemDraft[] = [];
  const lists: ItemDraft[] = [];
  const formulas: ItemDraft[] = [];
  const cues: ItemDraft[] = [];

  const base = { sectionId: section.id, sectionTitle: section.title };

  for (const block of section.blocks) {
    if (block.type === 'heading') continue;
    const blockPage = block.page ?? section.page;

    if (block.type === 'list' && block.ordered && block.items) {
      for (const item of block.items) {
        const text = clean(item);
        if (text.length === 0) continue;
        lists.push({
          type: 'numbered-list',
          text,
          ...base,
          ...(blockPage !== undefined ? { page: blockPage } : {}),
          method: 'list-pattern-v1',
          confidence: 'high',
          validated: true,
        });
      }
    }

    const sources = block.type === 'list' && block.items ? block.items : [block.text];

    for (const source of sources) {
      for (const sentence of splitSentences(source)) {
        const colon = DEFINITION_COLON.exec(sentence);
        const term = colon?.[1]?.trim() ?? '';
        if (colon && term.length > 1 && !DEFINITION_LABELS.has(normalizeTerm(term))) {
          definitions.push({
            type: 'definition',
            text: clean(sentence),
            ...base,
            ...(blockPage !== undefined ? { page: blockPage } : {}),
            method: 'definition-pattern-v1',
            confidence: 'high',
            validated: true,
          });
        } else {
          const labelled = DEFINITION_VERBAL.exec(sentence) ?? DEFINITION_ARABIC.exec(sentence);
          const plain = labelled ? null : DEFINITION_PLAIN.exec(sentence);
          const verbal =
            labelled ?? (plain && definitionTermIsUsable(plain[1] ?? '') ? plain : null);
          if (verbal) {
            definitions.push({
              type: 'definition',
              text: clean(sentence),
              ...base,
              ...(blockPage !== undefined ? { page: blockPage } : {}),
              method: 'definition-pattern-v1',
              confidence: 'medium',
              validated: false,
            });
          }
        }

        const longAbbreviation = ABBREVIATION_LONG.exec(sentence);
        const shortAbbreviation = ABBREVIATION_SHORT.exec(sentence);
        if (longAbbreviation ?? shortAbbreviation) {
          abbreviations.push({
            type: 'abbreviation',
            text: clean(sentence),
            ...base,
            ...(blockPage !== undefined ? { page: blockPage } : {}),
            method: 'abbreviation-pattern-v1',
            confidence: 'high',
            validated: true,
          });
        } else {
          const colonAbbreviation = ABBREVIATION_COLON.exec(sentence);
          if (colonAbbreviation) {
            abbreviations.push({
              type: 'abbreviation',
              text: clean(sentence),
              ...base,
              ...(blockPage !== undefined ? { page: blockPage } : {}),
              method: 'abbreviation-pattern-v1',
              confidence: 'medium',
              validated: false,
            });
          }
        }

        UNIT_PATTERN.lastIndex = 0;
        let unitMatch: RegExpExecArray | null;
        let hasUnit = false;
        while ((unitMatch = UNIT_PATTERN.exec(sentence)) !== null) {
          const unit = (unitMatch[2] ?? '').toLowerCase();
          if (!UNIT_SYMBOLS.has(unit)) continue;
          hasUnit = true;
          break;
        }
        if (hasUnit) {
          units.push({
            type: 'unit',
            text: clean(sentence),
            ...base,
            ...(blockPage !== undefined ? { page: blockPage } : {}),
            method: 'unit-pattern-v1',
            confidence: 'high',
            validated: true,
          });
        }

        if (/=/.test(sentence) && sentence.length <= 200) {
          const isolated = equationLike(sentence);
          equations.push({
            type: 'equation',
            text: clean(sentence),
            ...base,
            ...(blockPage !== undefined ? { page: blockPage } : {}),
            method: 'equation-pattern-v1',
            confidence: isolated ? 'high' : 'medium',
            validated: isolated,
          });
        }

        for (const token of tokenize(sentence)) {
          const value = token.raw;
          if (chemicalFormula(value)) {
            formulas.push({
              type: 'formula',
              text: clean(value),
              ...base,
              ...(blockPage !== undefined ? { page: blockPage } : {}),
              method: 'formula-pattern-v1',
              confidence: 'medium',
              validated: false,
            });
            break;
          }
        }
        if (MATH_CUE.test(sentence) && !definitions.some((item) => item.text === clean(sentence))) {
          formulas.push({
            type: 'formula',
            text: clean(sentence),
            ...base,
            ...(blockPage !== undefined ? { page: blockPage } : {}),
            method: 'formula-pattern-v1',
            confidence: 'medium',
            validated: false,
          });
        }

        if (IMPORTANT_CUE.test(sentence) && sentence.length >= 15) {
          cues.push({
            type: 'important-phrase',
            text: clean(sentence),
            ...base,
            ...(blockPage !== undefined ? { page: blockPage } : {}),
            method: 'emphasis-cue-v1',
            confidence: 'medium',
            validated: false,
          });
        }
      }
    }
  }

  return { definitions, abbreviations, equations, units, lists, formulas, cues };
}

/**
 * Deterministic classification. Structural findings (headings, numbered lists)
 * are marked validated; everything inferred from wording stays heuristic and is
 * surfaced with a confidence label plus its rule name.
 */
export function classifySections(
  sections: readonly StudySection[],
  documentId: string,
  subjectId: string,
): { items: ExtractedItem[]; truncated: boolean } {
  const headings: ItemDraft[] = sections
    .filter((section) => section.level > 0 && section.title.trim().length > 0)
    .map((section) => ({
      type: 'heading' as const,
      text: clean(section.title),
      sectionId: section.id,
      sectionTitle: section.title,
      ...(section.page !== undefined ? { page: section.page } : {}),
      method: 'heading-structure-v1' as const,
      confidence: 'high' as const,
      validated: true,
    }));

  const buckets = {
    definitions: [] as ItemDraft[],
    abbreviations: [] as ItemDraft[],
    equations: [] as ItemDraft[],
    units: [] as ItemDraft[],
    lists: [] as ItemDraft[],
    formulas: [] as ItemDraft[],
    cues: [] as ItemDraft[],
  };

  for (const section of sections) {
    const result = classifySection(section);
    buckets.definitions.push(...result.definitions);
    buckets.abbreviations.push(...result.abbreviations);
    buckets.equations.push(...result.equations);
    buckets.units.push(...result.units);
    buckets.lists.push(...result.lists);
    buckets.formulas.push(...result.formulas);
    buckets.cues.push(...result.cues);
  }

  const stats = collectTermStats(sections);
  const repeated = [...stats.values()].filter(
    (stat) =>
      stat.count >= 3 &&
      stat.sectionIds.size >= 2 &&
      !stat.term.includes(' '),
  );
  const scientific = repeated
    .filter((stat) => SCIENTIFIC_SUFFIX.test(stat.term) || stat.count >= 6)
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, 40)
    .map<ItemDraft>((stat) => ({
      type: 'scientific-term',
      text: clean(stat.term),
      sectionId: stat.sectionId,
      sectionTitle: stat.sectionTitle,
      ...(stat.page !== undefined ? { page: stat.page } : {}),
      method: 'term-repetition-v1',
      confidence: 'medium',
      validated: false,
    }));

  const phrases = repeated
    .filter((stat) => stat.term.split(/\s+/).length >= 2 && stat.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 20)
    .map<ItemDraft>((stat) => ({
      type: 'important-phrase',
      text: clean(stat.term),
      sectionId: stat.sectionId,
      sectionTitle: stat.sectionTitle,
      ...(stat.page !== undefined ? { page: stat.page } : {}),
      method: 'term-repetition-v1',
      confidence: 'low',
      validated: false,
    }));

  const ordered: ItemDraft[] = [
    ...headings,
    ...buckets.definitions,
    ...buckets.abbreviations,
    ...buckets.equations,
    ...buckets.units,
    ...buckets.lists,
    ...buckets.formulas,
    ...buckets.cues,
    ...scientific,
    ...phrases,
  ];

  const seen = new Set<string>();
  const items: ExtractedItem[] = [];
  let truncated = false;

  for (const draft of ordered) {
    const text = clean(draft.text);
    if (text.length === 0) continue;
    const key = `${draft.type}|${normalizeTerm(text)}|${draft.sectionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (items.length >= ANALYSIS_LIMITS.maxItems) {
      truncated = true;
      break;
    }
    const item: ExtractedItem = {
      id: newId(),
      documentId,
      subjectId,
      type: draft.type,
      text,
      normalized: normalizeTerm(text).slice(0, 240),
      sectionId: draft.sectionId,
      sectionTitle: draft.sectionTitle,
      method: draft.method,
      confidence: draft.confidence,
      validated: draft.validated,
    };
    if (draft.page !== undefined) item.page = draft.page;
    items.push(item);
  }

  return { items, truncated };
}

export { sentenceWith };
