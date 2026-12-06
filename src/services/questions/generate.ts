import type {
  DocumentBookmark,
  ExtractedItem,
  FormulaEntry,
  FormulaVariable,
  Question,
  QuestionDifficulty,
  QuestionMatchPair,
  QuestionNumerical,
  QuestionOption,
  QuestionSource,
  QuestionSourceType,
  StudyBlock,
  StudySection,
} from '@/types';
import { newId } from '@/utils/id';
import { normalizeTerm } from '@/services/document-processing/normalize';
import { deriveAnswerReference, formatNumber, normalizeAnswer } from './answers';
import { questionFingerprint, validateQuestion } from './validate';

export interface DefinitionPair {
  term: string;
  definition: string;
  passage: string;
  sectionId: string;
  sectionTitle: string;
  page?: number;
  itemId: string;
}

export type TermCategory = 'definition' | 'scientific-term' | 'abbreviation';

export interface SubjectTerm {
  term: string;
  category: TermCategory;
}

export interface QuestionGenerationInput {
  documentId: string;
  subjectId: string;
  sections: readonly StudySection[];
  items: readonly ExtractedItem[];
  formulas: readonly FormulaEntry[];
  passages: readonly DocumentBookmark[];
  subjectTerms?: readonly SubjectTerm[];
  subjectDefinitions?: readonly DefinitionPair[];
}

export interface QuestionGenerationOptions {
  /**
   * The question bank keeps a small curated set per lecture. Automatic exam
   * generation reads the same source more deeply, still with the same rules
   * and without inventing content.
   */
  density?: 'bank' | 'exam';
}

type QuestionDraft = Omit<
  Question,
  | 'id'
  | 'status'
  | 'answerReference'
  | 'fingerprint'
  | 'validation'
  | 'createdAt'
  | 'updatedAt'
>;

const DEFINITION_STOPWORDS = new Set([
  'the',
  'this',
  'that',
  'these',
  'those',
  'it',
  'they',
  'note',
  'example',
  'figure',
  'table',
  'chapter',
  'section',
  'definition',
  'هذه',
  'هذا',
  'ملاحظة',
  'مثال',
  'شكل',
  'جدول',
  'الفصل',
  'القسم',
  'تعريف',
]);

const DEFINITION_PATTERNS = [
  /^(.{2,80}?)\s*[:–—]\s*(.{8,})$/u,
  /^(.{2,80}?)\s+(?:is|are|means|refers to|is defined as|are defined as)\s+(.{8,})$/iu,
  /^(.{2,80}?)\s+(?:هي|هو|هما|يعني|تعني|تُعرف بأنها|يعرف بأنه)\s+(.{8,})$/u,
];

const UNIT_RANGES: Record<string, { min: number; max: number; step: number }> = {
  m: { min: 10, max: 100, step: 10 },
  s: { min: 2, max: 12, step: 1 },
  kg: { min: 2, max: 20, step: 2 },
  'm/s': { min: 2, max: 30, step: 2 },
  'm/s^2': { min: 2, max: 10, step: 1 },
};

function isArabic(value: string): boolean {
  return /[\u0600-\u06FF]/.test(value);
}

function cleanTerm(value: string): string {
  return value
    .replace(/^[\s"'“”‘’\-–—•*\d.)]+/u, '')
    .replace(/[.,;:!?،؛؟\s]+$/u, '')
    .trim();
}

function hasLetters(value: string): boolean {
  return /[\p{L}]/u.test(value);
}

/** Extracts only explicit term-definition patterns; it never invents a pair. */
export function collectDefinitionPairs(items: readonly ExtractedItem[]): DefinitionPair[] {
  const byTerm = new Map<string, DefinitionPair[]>();
  for (const item of items) {
    if (item.type !== 'definition') continue;
    let parsed: { term: string; definition: string } | null = null;
    for (const pattern of DEFINITION_PATTERNS) {
      const match = item.text.match(pattern);
      if (!match?.[1] || !match[2]) continue;
      const term = cleanTerm(match[1]);
      const definition = match[2].trim().replace(/[.;،؛]+$/u, '');
      if (
        term.length < 2 ||
        term.length > 80 ||
        definition.length < 8 ||
        !hasLetters(term) ||
        DEFINITION_STOPWORDS.has(normalizeTerm(term))
      ) {
        continue;
      }
      parsed = { term, definition };
      break;
    }
    if (!parsed) continue;
    const pair: DefinitionPair = {
      ...parsed,
      passage: item.text,
      sectionId: item.sectionId,
      sectionTitle: item.sectionTitle,
      ...(item.page !== undefined ? { page: item.page } : {}),
      itemId: item.id,
    };
    const key = normalizeTerm(parsed.term);
    const existing = byTerm.get(key) ?? [];
    if (!existing.some((candidate) => normalizeTerm(candidate.definition) === normalizeTerm(parsed.definition))) {
      existing.push(pair);
    }
    byTerm.set(key, existing);
  }

  // A term with more than one extracted definition would make matching and
  // answer references ambiguous. Keep only unambiguous one-definition terms.
  return [...byTerm.values()]
    .filter((pairs) => pairs.length === 1)
    .map((pairs) => pairs[0]!)
    .sort((a, b) => a.term.localeCompare(b.term));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Finds whole-word occurrences so a term such as "cell" does not blank the
 * inside of "cellular". Arabic uses the same Unicode letter boundaries.
 */
function findTermMatches(text: string, term: string, limit = 1): { start: number; end: number }[] {
  if (!term.trim()) return [];
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])${escapeRegExp(term)}(?![\\p{L}\\p{N}_])`,
    'giu',
  );
  const matches: { start: number; end: number }[] = [];
  for (const match of text.matchAll(pattern)) {
    if (match.index === undefined) continue;
    matches.push({ start: match.index, end: match.index + match[0].length });
    if (matches.length >= limit) break;
  }
  return matches;
}

function termAppearsIn(text: string, term: string): boolean {
  return findTermMatches(text, term, 1).length > 0;
}

function uniqueTerms(input: QuestionGenerationInput, definitions: readonly DefinitionPair[]): SubjectTerm[] {
  const map = new Map<string, SubjectTerm>();
  const add = (term: string, category: TermCategory) => {
    const cleaned = cleanTerm(term);
    const key = normalizeTerm(cleaned);
    if (key.length < 2 || !hasLetters(cleaned) || map.has(key)) return;
    map.set(key, { term: cleaned, category });
  };
  for (const definition of definitions) add(definition.term, 'definition');
  for (const item of input.items) {
    if (item.type === 'scientific-term' || item.type === 'abbreviation') {
      add(item.text, item.type);
    }
  }
  for (const term of input.subjectTerms ?? []) add(term.term, term.category);
  return [...map.values()].sort((a, b) => a.term.localeCompare(b.term));
}

function makeOptions(term: string, distractors: readonly string[]): QuestionOption[] {
  const options: QuestionOption[] = [
    { id: newId(), text: term },
    ...distractors.map((text) => ({ id: newId(), text })),
  ];
  const seed = hashString(normalizeTerm(term));
  const offset = seed % options.length;
  return [...options.slice(offset), ...options.slice(0, offset)];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createQuestion(draft: QuestionDraft, now: number): Question {
  const base: Question = {
    ...draft,
    id: newId(),
    origin: 'generated',
    topics: [],
    marks: 1,
    status: 'draft',
    answerReference: '',
    fingerprint: '',
    validation: { status: 'valid', issues: [], checkedAt: now },
    createdAt: now,
    updatedAt: now,
  };
  const answerReference = deriveAnswerReference(base);
  const withAnswer = { ...base, answerReference };
  const validation = validateQuestion(withAnswer, now);
  return {
    ...withAnswer,
    fingerprint: questionFingerprint(withAnswer),
    validation,
    status: validation.status === 'valid' ? 'draft' : 'needs-review',
  };
}

function sourceForDefinition(
  input: QuestionGenerationInput,
  pair: DefinitionPair,
): QuestionSource {
  return {
    type: 'definition',
    documentId: input.documentId,
    subjectId: input.subjectId,
    ...(pair.page !== undefined ? { page: pair.page } : {}),
    sectionId: pair.sectionId,
    sectionTitle: pair.sectionTitle,
    passage: pair.passage,
    itemId: pair.itemId,
    itemType: 'definition',
    term: pair.term,
    definition: pair.definition,
  };
}

function sectionSource(
  input: QuestionGenerationInput,
  section: StudySection,
  type: QuestionSourceType,
  passage: string,
  block?: StudyBlock,
): QuestionSource {
  return {
    type,
    documentId: input.documentId,
    subjectId: input.subjectId,
    ...(block?.page !== undefined
      ? { page: block.page }
      : section.page !== undefined
        ? { page: section.page }
        : {}),
    sectionId: section.id,
    sectionTitle: section.title,
    passage,
  };
}

function generateMcqs(
  input: QuestionGenerationInput,
  definitions: readonly DefinitionPair[],
  terms: readonly SubjectTerm[],
  now: number,
  density: 'bank' | 'exam',
): Question[] {
  const questions: Question[] = [];
  const pool = terms
    .map((entry) => entry.term)
    .filter((term, index, all) => all.findIndex((candidate) => normalizeTerm(candidate) === normalizeTerm(term)) === index);

  for (const pair of definitions.slice(0, density === 'exam' ? 20 : 6)) {
    const correctKey = normalizeTerm(pair.term);
    const distractors = pool.filter(
      (term) =>
        normalizeTerm(term) !== correctKey &&
        !termAppearsIn(pair.definition, term) &&
        !termAppearsIn(pair.term, term),
    );
    if (distractors.length < 2) continue;

    const seed = hashString(`${pair.term}|${pair.definition}`);
    const start = seed % distractors.length;
    const chosen: string[] = [];
    for (let offset = 0; offset < distractors.length && chosen.length < 3; offset += 1) {
      const candidate = distractors[(start + offset) % distractors.length];
      if (candidate && !chosen.some((item) => normalizeTerm(item) === normalizeTerm(candidate))) {
        chosen.push(candidate);
      }
    }
    if (chosen.length < 2) continue;

    const options = makeOptions(pair.term, chosen);
    const correct = options.find((option) => normalizeTerm(option.text) === correctKey);
    if (!correct) continue;
    const arabic = isArabic(pair.definition);
    questions.push(
      createQuestion(
        {
          documentId: input.documentId,
          subjectId: input.subjectId,
          type: 'mcq',
          difficulty: 'easy',
          prompt: arabic
            ? `أي مصطلح يطابق هذا التعريف؟\n\n«${pair.definition}»`
            : `Which term matches this definition?\n\n“${pair.definition}”`,
          options,
          correctOptionId: correct.id,
          source: sourceForDefinition(input, pair),
          rule: 'mcq-definition-term-v1',
          template: 'mcq-term-from-definition-v1',
        },
        now,
      ),
    );
  }
  return questions;
}

function generateDefinitions(
  input: QuestionGenerationInput,
  definitions: readonly DefinitionPair[],
  now: number,
  density: 'bank' | 'exam',
): Question[] {
  return definitions.slice(0, density === 'exam' ? 20 : 8).map((pair, index) => {
    const arabic = isArabic(pair.term);
    const useMeaning = index % 2 === 1;
    return createQuestion(
      {
        documentId: input.documentId,
        subjectId: input.subjectId,
        type: 'definition',
        difficulty: 'easy',
        prompt: useMeaning
          ? arabic
            ? `ماذا يعني «${pair.term}»؟`
            : `What does “${pair.term}” mean?`
          : arabic
            ? `عرّف: ${pair.term}`
            : `Define: ${pair.term}`,
        referenceAnswer: pair.passage,
        answerCriteria: [pair.definition],
        source: sourceForDefinition(input, pair),
        rule: useMeaning ? 'definition-meaning-v1' : 'definition-define-v1',
        template: useMeaning ? 'definition-meaning-v1' : 'definition-define-v1',
      },
      now,
    );
  });
}

function generateTrueFalse(
  input: QuestionGenerationInput,
  sections: readonly StudySection[],
  definitions: readonly DefinitionPair[],
  now: number,
  density: 'bank' | 'exam',
): Question[] {
  const questions: Question[] = [];
  const statements: { text: string; section: StudySection; block: StudyBlock }[] = [];
  for (const section of sections) {
    for (const block of section.blocks) {
      if (block.type !== 'paragraph' && block.type !== 'text') continue;
      const text = block.text.trim();
      if (text.length < 24 || text.length > 500 || text.split(/\s+/u).length < 5) continue;
      statements.push({ text, section, block });
    }
  }

  for (const statement of statements.slice(0, density === 'exam' ? 6 : 2)) {
    const arabic = isArabic(statement.text);
    questions.push(
      createQuestion(
        {
          documentId: input.documentId,
          subjectId: input.subjectId,
          type: 'true-false',
          difficulty: 'easy',
          prompt: arabic
            ? `صواب أم خطأ: «${statement.text}»`
            : `True or false: “${statement.text}”`,
          answerBoolean: true,
          source: sectionSource(input, statement.section, 'statement', statement.text, statement.block),
          rule: 'tf-exact-statement-v1',
          template: 'tf-exact-statement-v1',
        },
        now,
      ),
    );
  }

  // A false statement is created only by replacing a term with a different
  // verified term whose extracted definition is different. No statement is
  // invented from outside the source.
  if (definitions.length >= 2) {
    const original = definitions[0]!;
    const alternative = definitions.find(
      (candidate) =>
        normalizeTerm(candidate.term) !== normalizeTerm(original.term) &&
        normalizeTerm(candidate.definition) !== normalizeTerm(original.definition) &&
        findTermMatches(original.passage, candidate.term, 1).length === 0,
    );
    if (alternative) {
      const matches = findTermMatches(original.passage, original.term, 1);
      const match = matches[0];
      if (match) {
        const falseStatement = `${original.passage.slice(0, match.start)}${alternative.term}${original.passage.slice(match.end)}`;
        const arabic = isArabic(falseStatement);
        questions.push(
          createQuestion(
            {
              documentId: input.documentId,
              subjectId: input.subjectId,
              type: 'true-false',
              difficulty: 'medium',
              prompt: arabic
                ? `صواب أم خطأ: «${falseStatement}»`
                : `True or false: “${falseStatement}”`,
              answerBoolean: false,
              explanation: `The source defines ${original.term} as: ${original.passage} The statement substitutes ${alternative.term}.`,
              source: sourceForDefinition(input, original),
              rule: 'tf-known-alternative-v1',
              template: 'tf-known-alternative-v1',
            },
            now,
          ),
        );
      }
    }
  }
  return questions;
}

function collectStatements(
  sections: readonly StudySection[],
  passages: readonly DocumentBookmark[],
): {
  text: string;
  sectionId?: string;
  sectionTitle?: string;
  page?: number;
  block?: StudyBlock;
  studentSelected?: boolean;
}[] {
  const statements: {
    text: string;
    sectionId?: string;
    sectionTitle?: string;
    page?: number;
    block?: StudyBlock;
    studentSelected?: boolean;
  }[] = [];
  for (const section of sections) {
    for (const block of section.blocks) {
      if (block.type !== 'paragraph' && block.type !== 'text') continue;
      const text = block.text.trim();
      if (text.length < 20 || text.length > 500) continue;
      statements.push({
        text,
        sectionId: section.id,
        sectionTitle: section.title,
        ...(block.page !== undefined
          ? { page: block.page }
          : section.page !== undefined
            ? { page: section.page }
            : {}),
        block,
      });
    }
  }
  for (const passage of passages) {
    if (passage.text.trim().length < 20) continue;
    statements.push({
      text: passage.text.trim(),
      sectionId: passage.sectionId,
      sectionTitle: passage.sectionTitle,
      ...(passage.page !== undefined ? { page: passage.page } : {}),
      studentSelected: true,
    });
  }
  const seen = new Set<string>();
  return statements.filter((statement) => {
    const key = normalizeTerm(statement.text);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function generateFillBlanks(
  input: QuestionGenerationInput,
  sections: readonly StudySection[],
  definitions: readonly DefinitionPair[],
  terms: readonly SubjectTerm[],
  now: number,
  density: 'bank' | 'exam',
): Question[] {
  const questions: Question[] = [];

  for (const pair of definitions.slice(0, density === 'exam' ? 8 : 3)) {
    const matches = findTermMatches(pair.passage, pair.term, 1);
    const first = matches[0];
    if (!first) continue;
    const prompt = `${pair.passage.slice(0, first.start)}{{1}}${pair.passage.slice(first.end)}`;
    const arabic = isArabic(pair.passage);
    questions.push(
      createQuestion(
        {
          documentId: input.documentId,
          subjectId: input.subjectId,
          type: 'fill-blank',
          difficulty: 'easy',
          prompt: `${arabic ? 'أكمل الفراغ' : 'Complete the blank'}:\n\n${prompt}`,
          blanks: [{ id: newId(), answer: pair.term, alternatives: [] }],
          source: sourceForDefinition(input, pair),
          rule: 'fill-definition-term-v1',
          template: 'fill-definition-term-v1',
        },
        now,
      ),
    );
  }

  const statements = collectStatements(sections, input.passages);
  const termPool = terms
    .filter((term) => term.term.length >= 3)
    .sort((a, b) => b.term.length - a.term.length);

  for (const statement of statements.slice(0, density === 'exam' ? 12 : 6)) {
    const matches: { start: number; end: number; term: string }[] = [];
    for (const term of termPool) {
      const found = findTermMatches(statement.text, term.term, 1)[0];
      if (!found) continue;
      if (matches.some((existing) => found.start < existing.end && existing.start < found.end)) {
        continue;
      }
      matches.push({ ...found, term: term.term });
      if (matches.length >= 2) break;
    }
    if (matches.length === 0) continue;
    matches.sort((a, b) => a.start - b.start);
    let cursor = 0;
    let prompt = '';
    const blanks = matches.map((match, index) => {
      prompt += statement.text.slice(cursor, match.start);
      prompt += `{{${index + 1}}}`;
      cursor = match.end;
      return { id: newId(), answer: match.term, alternatives: [] };
    });
    prompt += statement.text.slice(cursor);
    const arabic = isArabic(statement.text);
    questions.push(
      createQuestion(
        {
          documentId: input.documentId,
          subjectId: input.subjectId,
          type: 'fill-blank',
          difficulty: matches.length > 1 ? 'medium' : 'easy',
          prompt: `${arabic ? 'أكمل الفراغات' : 'Complete the blanks'}:\n\n${prompt}`,
          blanks,
          source: {
            type: statement.studentSelected ? 'student-passage' : 'statement',
            documentId: input.documentId,
            subjectId: input.subjectId,
            ...(statement.page !== undefined ? { page: statement.page } : {}),
            ...(statement.sectionId ? { sectionId: statement.sectionId } : {}),
            ...(statement.sectionTitle ? { sectionTitle: statement.sectionTitle } : {}),
            passage: statement.text,
          },
          rule: 'fill-statement-terms-v1',
          template: 'fill-statement-terms-v1',
        },
        now,
      ),
    );
    if (
      questions.filter((question) => question.type === 'fill-blank').length >=
      (density === 'exam' ? 16 : 8)
    ) {
      break;
    }
  }

  return questions;
}

function buildMatchingQuestion(
  input: QuestionGenerationInput,
  sourcePairs: readonly DefinitionPair[],
  now: number,
): Question | null {
  const unique: DefinitionPair[] = [];
  const terms = new Set<string>();
  const meanings = new Set<string>();
  for (const pair of sourcePairs) {
    const term = normalizeTerm(pair.term);
    const meaning = normalizeTerm(pair.definition);
    if (terms.has(term) || meanings.has(meaning)) continue;
    terms.add(term);
    meanings.add(meaning);
    unique.push(pair);
  }
  if (unique.length < 3) return null;
  const selected = unique.slice(0, 4);
  const pairs: QuestionMatchPair[] = selected.map((pair) => ({
    id: newId(),
    left: pair.term,
    right: pair.definition,
  }));
  const arabic = isArabic(selected[0]?.term ?? '');
  const first = selected[0]!;
  const source: QuestionSource = {
    type: 'definition',
    documentId: input.documentId,
    subjectId: input.subjectId,
    ...(first.page !== undefined ? { page: first.page } : {}),
    sectionId: first.sectionId,
    sectionTitle: first.sectionTitle,
    passage: selected.map((pair) => pair.passage).join('\n'),
    itemId: first.itemId,
    itemType: 'definition',
  };
  return createQuestion(
    {
      documentId: input.documentId,
      subjectId: input.subjectId,
      type: 'matching',
      difficulty: 'medium',
      prompt: arabic ? 'طابق كل مصطلح مع تعريفه.' : 'Match each term with its definition.',
      pairs,
      source,
      rule: 'matching-term-definition-v1',
      template: 'matching-term-definition-v1',
    },
    now,
  );
}

function generateMatching(
  input: QuestionGenerationInput,
  definitions: readonly DefinitionPair[],
  now: number,
  density: 'bank' | 'exam',
): Question[] {
  const bySection = new Map<string, DefinitionPair[]>();
  for (const pair of definitions) {
    const list = bySection.get(pair.sectionId) ?? [];
    list.push(pair);
    bySection.set(pair.sectionId, list);
  }
  const groups = [...bySection.values()]
    .filter((pairs) => pairs.length >= 3)
    .sort((a, b) => b.length - a.length);

  if (density === 'bank') {
    const question = buildMatchingQuestion(input, groups[0] ?? definitions, now);
    return question ? [question] : [];
  }

  const questions: Question[] = [];
  const usedSections = new Set<string>();
  for (const group of groups) {
    const sectionId = group[0]?.sectionId;
    if (!sectionId || usedSections.has(sectionId)) continue;
    const question = buildMatchingQuestion(input, group, now);
    if (!question) continue;
    usedSections.add(sectionId);
    questions.push(question);
    if (questions.length >= 3) break;
  }
  return questions;
}

function generateShortAnswer(
  input: QuestionGenerationInput,
  sections: readonly StudySection[],
  now: number,
  density: 'bank' | 'exam',
): Question[] {
  const questions: Question[] = [];
  for (const section of sections) {
    for (const block of section.blocks) {
      if (block.type !== 'list' || !block.ordered || !block.items || block.items.length < 3) {
        continue;
      }
      const arabic = isArabic(section.title);
      const steps = [...block.items];
      questions.push(
        createQuestion(
          {
            documentId: input.documentId,
            subjectId: input.subjectId,
            type: 'short-answer',
            difficulty: 'medium',
            prompt: arabic
              ? `اذكر الخطوات المرقمة في «${section.title}».`
              : `List the numbered steps described in “${section.title}”.`,
            referenceAnswer: steps.map((step, index) => `${index + 1}. ${step}`).join('\n'),
            answerCriteria: steps,
            source: sectionSource(input, section, 'numbered-process', block.text, block),
            rule: 'short-numbered-process-v1',
            template: 'short-numbered-process-v1',
          },
          now,
        ),
      );
      if (density === 'bank' || questions.length >= 3) return questions;
    }
  }
  return questions;
}

interface ParsedNumericalFormula {
  equation: string;
  target: string;
  numerator: string;
  operator: '*' | '/';
  denominator: string;
}

function parseNumericalFormula(value: string): ParsedNumericalFormula | null {
  const match = value.match(
    /([A-Za-z][A-Za-z0-9_]*)\s*=\s*([A-Za-z][A-Za-z0-9_]*)\s*([*/])\s*([A-Za-z][A-Za-z0-9_]*)/u,
  );
  if (!match?.[1] || !match[2] || !match[3] || !match[4]) return null;
  const operator = match[3] as '*' | '/';
  return {
    equation: `${match[1]} = ${match[2]} ${operator} ${match[4]}`,
    target: match[1],
    numerator: match[2],
    operator,
    denominator: match[4],
  };
}

function findVariable(
  variables: readonly FormulaVariable[],
  symbol: string,
): FormulaVariable | undefined {
  return variables.find((variable) => variable.symbol.trim() === symbol);
}

function chooseValue(unit: string, seed: number): number | null {
  const range = UNIT_RANGES[unit.trim().toLowerCase()];
  if (!range) return null;
  const steps = Math.floor((range.max - range.min) / range.step) + 1;
  return range.min + (seed % Math.max(steps, 1)) * range.step;
}

function generateNumerical(
  input: QuestionGenerationInput,
  now: number,
  density: 'bank' | 'exam',
): Question[] {
  const questions: Question[] = [];
  for (const formula of input.formulas.slice(0, density === 'exam' ? 6 : 3)) {
    const parsed = parseNumericalFormula(formula.formula);
    if (!parsed) continue;
    const targetVariable = findVariable(formula.variables, parsed.target);
    const numeratorVariable = findVariable(formula.variables, parsed.numerator);
    const denominatorVariable = findVariable(formula.variables, parsed.denominator);
    if (!targetVariable || !numeratorVariable || !denominatorVariable) continue;
    if (
      [targetVariable, numeratorVariable, denominatorVariable].some(
        (variable) => !variable.meaning.trim() || !variable.unit.trim(),
      )
    ) {
      continue;
    }

    const seed = hashString(`${formula.formula}|${input.documentId}`);
    const numerator = chooseValue(numeratorVariable.unit, seed + 1);
    const denominator = chooseValue(denominatorVariable.unit, seed + 7);
    if (numerator === null || denominator === null || denominator === 0) continue;

    const rawAnswer = parsed.operator === '/' ? numerator / denominator : numerator * denominator;
    if (!Number.isFinite(rawAnswer)) continue;
    const answerValue = Number(rawAnswer.toFixed(2));
    const answerUnit = targetVariable.unit.trim();
    const given = [
      {
        symbol: parsed.numerator,
        meaning: numeratorVariable.meaning,
        value: numerator,
        unit: numeratorVariable.unit,
      },
      {
        symbol: parsed.denominator,
        meaning: denominatorVariable.meaning,
        value: denominator,
        unit: denominatorVariable.unit,
      },
    ];
    const solutionSteps = [
      `Formula: ${parsed.equation}`,
      `Substitute: ${parsed.target} = ${numerator} ${parsed.operator} ${denominator}`,
      `Calculate: ${parsed.target} = ${formatNumber(answerValue)} ${answerUnit}`,
    ];
    const numerical: QuestionNumerical = {
      formula: parsed.equation,
      targetSymbol: parsed.target,
      targetMeaning: targetVariable.meaning,
      given,
      answer: { value: answerValue, unit: answerUnit, tolerance: 0 },
      solutionSteps,
      ranges: [
        {
          symbol: parsed.numerator,
          min: UNIT_RANGES[numeratorVariable.unit.trim().toLowerCase()]!.min,
          max: UNIT_RANGES[numeratorVariable.unit.trim().toLowerCase()]!.max,
          unit: numeratorVariable.unit,
        },
        {
          symbol: parsed.denominator,
          min: UNIT_RANGES[denominatorVariable.unit.trim().toLowerCase()]!.min,
          max: UNIT_RANGES[denominatorVariable.unit.trim().toLowerCase()]!.max,
          unit: denominatorVariable.unit,
        },
      ],
    };
    questions.push(
      createQuestion(
        {
          documentId: input.documentId,
          subjectId: input.subjectId,
          type: 'numerical',
          difficulty: 'hard',
          prompt: `Using ${parsed.equation}, calculate ${targetVariable.meaning} (${parsed.target}) when ${given
            .map((value) => `${value.symbol} = ${value.value} ${value.unit}`)
            .join(' and ')}.`,
          numerical,
          source: {
            type: 'formula',
            documentId: input.documentId,
            subjectId: input.subjectId,
            ...(formula.page !== undefined ? { page: formula.page } : {}),
            ...(formula.sourceSectionId ? { sectionId: formula.sourceSectionId } : {}),
            ...(formula.sourceTitle ? { sectionTitle: formula.sourceTitle } : {}),
            passage: formula.originalFormula ?? formula.formula,
          },
          rule: parsed.operator === '/' ? 'numerical-formula-division-v1' : 'numerical-formula-multiplication-v1',
          template: parsed.operator === '/' ? 'numerical-division-v1' : 'numerical-multiplication-v1',
        },
        now,
      ),
    );
    if (questions.length >= (density === 'exam' ? 4 : 2)) break;
  }
  return questions;
}

/**
 * Builds a deterministic question bank from extracted content only. Missing
 * prerequisites cause a type to be skipped rather than fabricated.
 */
export function generateQuestions(
  input: QuestionGenerationInput,
  options: QuestionGenerationOptions = {},
): Question[] {
  const now = Date.now();
  const density = options.density ?? 'bank';
  const definitions = collectDefinitionPairs(input.items);
  const terms = uniqueTerms(input, definitions);
  const questions: Question[] = [
    ...generateMcqs(input, definitions, terms, now, density),
    ...generateTrueFalse(input, input.sections, definitions, now, density),
    ...generateFillBlanks(input, input.sections, definitions, terms, now, density),
    ...generateDefinitions(input, definitions, now, density),
    ...generateMatching(input, definitions, now, density),
    ...generateShortAnswer(input, input.sections, now, density),
    ...generateNumerical(input, now, density),
  ];

  const seen = new Set<string>();
  return questions.filter((question) => {
    if (seen.has(question.fingerprint)) return false;
    seen.add(question.fingerprint);
    return true;
  });
}

export function difficultyLabelKey(difficulty: QuestionDifficulty): string {
  return `questions.difficulty.${difficulty}`;
}

export { normalizeAnswer };
