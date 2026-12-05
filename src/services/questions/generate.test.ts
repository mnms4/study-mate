import { describe, expect, it } from 'vitest';
import type {
  DocumentBookmark,
  ExtractedItem,
  FormulaEntry,
  Question,
  StudySection,
} from '@/types';
import { answersMatch, deriveAnswerReference, normalizeAnswer } from './answers';
import {
  collectDefinitionPairs,
  generateQuestions,
  type QuestionGenerationInput,
  type SubjectTerm,
} from './generate';
import { validateQuestion, validateQuestionSet } from './validate';

function section(
  id: string,
  title: string,
  page: number,
  blocks: StudySection['blocks'],
): StudySection {
  return {
    id,
    documentId: 'doc-1',
    subjectId: 'sub-1',
    index: 0,
    title,
    level: 1,
    page,
    blocks,
    text: blocks.map((block) => block.text).join('\n'),
  };
}

function item(
  id: string,
  type: ExtractedItem['type'],
  text: string,
  sectionId = 's1',
  sectionTitle = 'Cell Biology',
  page = 1,
): ExtractedItem {
  return {
    id,
    documentId: 'doc-1',
    subjectId: 'sub-1',
    type,
    text,
    normalized: text.toLowerCase(),
    page,
    sectionId,
    sectionTitle,
    method: type === 'definition' ? 'definition-pattern-v1' : 'term-repetition-v1',
    confidence: 'high',
    validated: type !== 'scientific-term',
  };
}

const SECTIONS: StudySection[] = [
  section('s1', 'Cell Biology', 1, [
    {
      id: 'b1',
      type: 'paragraph',
      text: 'Photosynthesis converts light energy into chemical energy in plants.',
      page: 1,
    },
    {
      id: 'b2',
      type: 'paragraph',
      text: 'The cell membrane controls what enters and leaves the cell.',
      page: 1,
    },
    {
      id: 'b3',
      type: 'paragraph',
      text: 'Photosynthesis uses chlorophyll to capture light energy in plants.',
      page: 1,
    },
    {
      id: 'b4',
      type: 'list',
      text: 'Place a drop of water on the slide.\nAdd a coverslip.\nObserve under the microscope.',
      ordered: true,
      page: 1,
      items: [
        'Place a drop of water on the slide.',
        'Add a coverslip.',
        'Observe under the microscope.',
      ],
    },
  ]),
  section('s2', 'Measurements', 2, [
    { id: 'b4', type: 'paragraph', text: 'The sample mass is 5 kg.', page: 2 },
  ]),
];

const ITEMS: ExtractedItem[] = [
  item('d1', 'definition', 'Photosynthesis is the process by which plants convert light into chemical energy.'),
  item('d2', 'definition', 'Osmosis is the movement of water across a selectively permeable membrane.'),
  item('d3', 'definition', 'Mitochondria are the organelles that produce energy for the cell.'),
  item('d4', 'definition', 'Nucleus is the control center of the cell.'),
  item('d5', 'definition', 'الخلية هي الوحدة الأساسية للحياة.'),
  item('t1', 'scientific-term', 'chlorophyll'),
  item('t2', 'scientific-term', 'ATP'),
  item('t3', 'scientific-term', 'ribosome'),
  item('t4', 'scientific-term', 'enzyme'),
  item('t5', 'scientific-term', 'cell membrane'),
  item('t6', 'scientific-term', 'cell'),
  item('u1', 'unit', '5 kg', 's2', 'Measurements', 2),
];

const TERMS: SubjectTerm[] = [
  { term: 'chlorophyll', category: 'scientific-term' },
  { term: 'ATP', category: 'abbreviation' },
  { term: 'ribosome', category: 'scientific-term' },
  { term: 'enzyme', category: 'scientific-term' },
  { term: 'cell membrane', category: 'scientific-term' },
  { term: 'cell', category: 'scientific-term' },
];

const FORMULA: FormulaEntry = {
  id: 'f1',
  documentId: 'doc-1',
  subjectId: 'sub-1',
  formula: 'v = d / t',
  originalFormula: 'v = d / t',
  variables: [
    { symbol: 'v', meaning: 'speed', unit: 'm/s', detected: true },
    { symbol: 'd', meaning: 'distance', unit: 'm', detected: true },
    { symbol: 't', meaning: 'time', unit: 's', detected: true },
  ],
  explanation: '',
  sourceSectionId: 's2',
  sourceTitle: 'Measurements',
  page: 2,
  generated: true,
  createdAt: 1,
  updatedAt: 1,
};

const PASSAGES: DocumentBookmark[] = [
  {
    id: 'p1',
    documentId: 'doc-1',
    subjectId: 'sub-1',
    sectionId: 's1',
    sectionIndex: 0,
    sectionTitle: 'Cell Biology',
    text: 'Student bookmark: chlorophyll absorbs light for photosynthesis.',
    page: 1,
    createdAt: 1,
  },
];

const INPUT: QuestionGenerationInput = {
  documentId: 'doc-1',
  subjectId: 'sub-1',
  sections: SECTIONS,
  items: ITEMS,
  formulas: [FORMULA],
  passages: PASSAGES,
  subjectTerms: TERMS,
  subjectDefinitions: [],
};

function questionsOfType(questions: readonly Question[], type: Question['type']): Question[] {
  return questions.filter((question) => question.type === type);
}

describe('deterministic question generation', () => {
  const questions = generateQuestions(INPUT);

  it('generates every requested question type from verified source content', () => {
    const types = new Set(questions.map((question) => question.type));
    expect(types).toEqual(
      new Set(['mcq', 'true-false', 'fill-blank', 'definition', 'matching', 'short-answer', 'numerical']),
    );
    expect(questions.length).toBeGreaterThan(10);
  });

  it('keeps traceable source metadata on every question', () => {
    for (const question of questions) {
      expect(question.source.documentId).toBe('doc-1');
      expect(question.source.subjectId).toBe('sub-1');
      expect(question.source.passage.length).toBeGreaterThan(0);
      expect(question.rule.length).toBeGreaterThan(0);
      expect(question.answerReference.length).toBeGreaterThan(0);
      expect(question.validation.status).not.toBe('invalid');
      expect(question.status).toBe('draft');
    }
    const studentPassage = questions.find((question) => question.source.type === 'student-passage');
    expect(studentPassage).toBeDefined();
    expect(studentPassage?.source.page).toBe(1);
  });

  it('creates MCQs with one answer and distinct same-subject distractors', () => {
    const mcqs = questionsOfType(questions, 'mcq');
    expect(mcqs.length).toBeGreaterThan(0);
    for (const mcq of mcqs) {
      expect(mcq.options?.length).toBeGreaterThanOrEqual(3);
      const correct = mcq.options?.filter((option) => option.id === mcq.correctOptionId) ?? [];
      expect(correct).toHaveLength(1);
      const normalized = mcq.options?.map((option) => normalizeAnswer(option.text)) ?? [];
      expect(new Set(normalized).size).toBe(normalized.length);
      expect(mcq.difficulty).toBe('easy');
      expect(mcq.source.type).toBe('definition');
    }
  });

  it('emits true and controlled false statements with exact source references', () => {
    const trueFalse = questionsOfType(questions, 'true-false');
    expect(trueFalse.some((question) => question.answerBoolean === true)).toBe(true);
    const falseQuestion = trueFalse.find((question) => question.answerBoolean === false);
    expect(falseQuestion).toBeDefined();
    expect(falseQuestion?.source.passage).toContain(falseQuestion?.source.term ?? '__missing__');
    expect(falseQuestion?.prompt).not.toContain(falseQuestion?.source.passage ?? '__missing__');
    expect(falseQuestion?.rule).toBe('tf-known-alternative-v1');
  });

  it('creates fill-in questions with exact answers and normalized comparison', () => {
    const fills = questionsOfType(questions, 'fill-blank');
    expect(fills.length).toBeGreaterThan(0);
    for (const fill of fills) {
      expect(fill.blanks?.length).toBeGreaterThan(0);
      for (const blank of fill.blanks ?? []) {
        expect(blank.answer.length).toBeGreaterThan(0);
        expect(fill.prompt).toContain('{{');
      }
    }
    const multi = fills.find((fill) => (fill.blanks?.length ?? 0) > 1);
    expect(multi).toBeDefined();
    expect(answersMatch(multi!.blanks![0]!.answer, `  ${multi!.blanks![0]!.answer.toUpperCase()}  `)).toBe(
      true,
    );
    expect(answersMatch('Photosynthesis', 'photosynthesis')).toBe(true);
    expect(answersMatch('Photosynthesis', 'respiration')).toBe(false);
    expect(answersMatch('30', '30.0')).toBe(true);
  });

  it('creates definition questions with the original definition available for grading', () => {
    const definitions = questionsOfType(questions, 'definition');
    expect(definitions.length).toBeGreaterThan(0);
    for (const definition of definitions) {
      expect(definition.referenceAnswer).toBe(definition.source.passage);
      expect(definition.answerCriteria?.length).toBeGreaterThan(0);
      expect(deriveAnswerReference(definition)).toBe(definition.referenceAnswer?.trim());
    }
    expect(definitions.some((question) => /[\u0600-\u06FF]/.test(question.prompt))).toBe(true);
  });

  it('creates an unambiguous matching set', () => {
    const matching = questionsOfType(questions, 'matching');
    expect(matching).toHaveLength(1);
    const pairs = matching[0]!.pairs ?? [];
    expect(pairs.length).toBeGreaterThanOrEqual(3);
    expect(new Set(pairs.map((pair) => normalizeAnswer(pair.left))).size).toBe(pairs.length);
    expect(new Set(pairs.map((pair) => normalizeAnswer(pair.right))).size).toBe(pairs.length);
    expect(matching[0]!.answerReference).toContain('→');
  });

  it('creates short answer only from a numbered process with exact criteria', () => {
    const shortAnswers = questionsOfType(questions, 'short-answer');
    expect(shortAnswers).toHaveLength(1);
    expect(shortAnswers[0]!.answerCriteria).toEqual([
      'Place a drop of water on the slide.',
      'Add a coverslip.',
      'Observe under the microscope.',
    ]);
    expect(shortAnswers[0]!.referenceAnswer).toContain('1. Place a drop of water');
    expect(shortAnswers[0]!.source.type).toBe('numbered-process');
  });

  it('creates a numerical exercise only with formula, meanings, units and ranges', () => {
    const numerical = questionsOfType(questions, 'numerical');
    expect(numerical).toHaveLength(1);
    const question = numerical[0]!;
    expect(question.numerical?.formula).toBe('v = d / t');
    expect(question.numerical?.given).toHaveLength(2);
    expect(question.numerical?.answer.unit).toBe('m/s');
    expect(question.numerical?.ranges).toHaveLength(2);
    expect(question.numerical?.solutionSteps).toHaveLength(3);
    const distance = question.numerical!.given.find((value) => value.symbol === 'd')!.value;
    const time = question.numerical!.given.find((value) => value.symbol === 't')!.value;
    expect(question.numerical!.answer.value).toBeCloseTo(distance / time, 5);
    expect(question.prompt).toContain('v = d / t');
    expect(question.difficulty).toBe('hard');
  });

  it('does not create an MCQ when valid distractors are unavailable', () => {
    const pairs = collectDefinitionPairs([ITEMS[0]!]);
    const sparse = generateQuestions({
      ...INPUT,
      items: [ITEMS[0]!],
      subjectTerms: [],
      subjectDefinitions: pairs,
      sections: [],
      formulas: [],
      passages: [],
    });
    expect(questionsOfType(sparse, 'mcq')).toHaveLength(0);
    expect(questionsOfType(sparse, 'definition')).toHaveLength(1);
  });

  it('skips numerical generation when variable meanings or units are missing', () => {
    const incomplete: FormulaEntry = {
      ...FORMULA,
      variables: FORMULA.variables.map((variable) =>
        variable.symbol === 'd' ? { ...variable, unit: '' } : variable,
      ),
    };
    const sparse = generateQuestions({
      ...INPUT,
      formulas: [incomplete],
      sections: [],
      items: [],
      passages: [],
      subjectTerms: [],
    });
    expect(questionsOfType(sparse, 'numerical')).toHaveLength(0);
  });
});

describe('question quality controls', () => {
  const questions = generateQuestions(INPUT);
  const mcq = questions.find((question) => question.type === 'mcq')!;

  it('detects missing answers, duplicate options and missing source references', () => {
    const missingAnswer = validateQuestion({ ...mcq, correctOptionId: 'missing' });
    expect(missingAnswer.status).toBe('invalid');
    expect(missingAnswer.issues.map((issue) => issue.code)).toContain('multiple-correct-options');

    const duplicateOptions = validateQuestion({
      ...mcq,
      options: [
        { id: 'a', text: 'Same' },
        { id: 'b', text: 'same' },
        { id: 'c', text: 'different' },
      ],
      correctOptionId: 'a',
    });
    expect(duplicateOptions.issues.map((issue) => issue.code)).toContain('duplicate-options');

    const missingSource = validateQuestion({
      ...mcq,
      source: { ...mcq.source, documentId: '', passage: '' },
    });
    expect(missingSource.issues.map((issue) => issue.code)).toContain('missing-source');
  });

  it('detects duplicate questions in a generated set', () => {
    const withDuplicate = validateQuestionSet([
      mcq,
      { ...mcq, id: 'copy', options: mcq.options?.map((option) => ({ ...option })) },
    ]);
    expect(withDuplicate[1]?.validation.status).toBe('invalid');
    expect(withDuplicate[1]?.validation.issues.map((issue) => issue.code)).toContain(
      'duplicate-question',
    );
  });

  it('rejects unsupported question types and invalid matching sets', () => {
    const unsupported = validateQuestion({
      ...mcq,
      type: 'matrix' as Question['type'],
    });
    expect(unsupported.issues.map((issue) => issue.code)).toContain('unsupported-type');

    const matching = questions.find((question) => question.type === 'matching')!;
    const duplicateRights = validateQuestion({
      ...matching,
      pairs: matching.pairs?.map((pair, index) => ({
        ...pair,
        right: index === 1 ? matching.pairs![0]!.right : pair.right,
      })),
    });
    expect(duplicateRights.issues.map((issue) => issue.code)).toContain('invalid-matching');
  });
});
