import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { RubricEditor } from '@/components/questions/RubricEditor';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { getDatabase } from '@/services/storage/database';
import { createManualQuestion } from '@/services/storage/questions';
import type {
  DocumentMeta,
  QuestionDifficulty,
  QuestionMatchPair,
  QuestionNumerical,
  QuestionOption,
  QuestionRubric,
  QuestionType,
  Subject,
} from '@/types';
import { newId } from '@/utils/id';
import { useI18n } from '@/i18n/context';

const TYPES: QuestionType[] = [
  'mcq',
  'multiple-answer',
  'true-false',
  'fill-blank',
  'short-answer',
  'essay',
  'matching',
  'numerical',
  'definition',
];

const EMPTY_NUMERICAL: QuestionNumerical = {
  formula: '',
  targetSymbol: '',
  targetMeaning: '',
  given: [],
  answer: { value: 0, unit: '', tolerance: 0 },
  solutionSteps: [],
  ranges: [],
};

function defaultOptions(): QuestionOption[] {
  return Array.from({ length: 4 }, () => ({ id: newId(), text: '' }));
}

function defaultPairs(): QuestionMatchPair[] {
  return Array.from({ length: 3 }, () => ({ id: newId(), left: '', right: '' }));
}

export interface ManualQuestionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultSubjectId?: string;
  defaultDocumentId?: string;
  onCreated?: () => void;
}

export function ManualQuestionDialog({
  open,
  onOpenChange,
  defaultSubjectId,
  defaultDocumentId,
  onCreated,
}: ManualQuestionDialogProps) {
  const { t } = useI18n();
  const data = useLiveQuery(async () => {
    const database = getDatabase();
    const [subjects, documents] = await Promise.all([
      database.subjects.toArray(),
      database.documents.toArray(),
    ]);
    return {
      subjects: subjects.sort((a, b) => a.name.localeCompare(b.name)),
      documents: documents.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, []);

  const [subjectId, setSubjectId] = useState(defaultSubjectId ?? '');
  const [documentId, setDocumentId] = useState(defaultDocumentId ?? '');
  const [type, setType] = useState<QuestionType>('mcq');
  const [prompt, setPrompt] = useState('');
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>('easy');
  const [topics, setTopics] = useState('');
  const [marks, setMarks] = useState(1);
  const [options, setOptions] = useState<QuestionOption[]>(defaultOptions);
  const [correctOptionId, setCorrectOptionId] = useState('');
  const [correctOptionIds, setCorrectOptionIds] = useState<string[]>([]);
  const [answerBoolean, setAnswerBoolean] = useState<boolean | undefined>();
  const [blanks, setBlanks] = useState([{ id: newId(), answer: '', alternatives: [] as string[] }]);
  const [pairs, setPairs] = useState<QuestionMatchPair[]>(defaultPairs);
  const [referenceAnswer, setReferenceAnswer] = useState('');
  const [gradingRules, setGradingRules] = useState('');
  const [rubric, setRubric] = useState<QuestionRubric | undefined>();
  const [numerical, setNumerical] = useState<QuestionNumerical>(EMPTY_NUMERICAL);
  const [explanation, setExplanation] = useState('');
  const [sourceReference, setSourceReference] = useState('');
  const [sourcePassage, setSourcePassage] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subjects: Subject[] = useMemo(() => data?.subjects ?? [], [data?.subjects]);
  const documents: DocumentMeta[] = useMemo(() => data?.documents ?? [], [data?.documents]);
  const lectures = useMemo(
    () => documents.filter((document) => document.subjectId === subjectId),
    [documents, subjectId],
  );

  useEffect(() => {
    if (!open) return;
    setSubjectId(defaultSubjectId ?? subjects[0]?.id ?? '');
    setDocumentId(defaultDocumentId ?? '');
    setType('mcq');
    setPrompt('');
    setDifficulty('easy');
    setTopics('');
    setMarks(1);
    setOptions(defaultOptions());
    setCorrectOptionId('');
    setCorrectOptionIds([]);
    setAnswerBoolean(undefined);
    setBlanks([{ id: newId(), answer: '', alternatives: [] }]);
    setPairs(defaultPairs());
    setReferenceAnswer('');
    setGradingRules('');
    setRubric(undefined);
    setNumerical(EMPTY_NUMERICAL);
    setExplanation('');
    setSourceReference('');
    setSourcePassage('');
    setError(null);
  }, [open, defaultSubjectId, defaultDocumentId, subjects]);

  useEffect(() => {
    if (!subjectId) return;
    const stillValid = lectures.some((document) => document.id === documentId);
    if (!stillValid) setDocumentId(lectures[0]?.id ?? '');
  }, [subjectId, lectures, documentId]);

  function updateOption(id: string, text: string) {
    setOptions((current) => current.map((option) => (option.id === id ? { ...option, text } : option)));
  }

  function addOption() {
    const option = { id: newId(), text: '' };
    setOptions((current) => [...current, option]);
    if (type === 'mcq' && !correctOptionId) setCorrectOptionId(option.id);
  }

  function removeOption(id: string) {
    setOptions((current) => current.filter((option) => option.id !== id));
    setCorrectOptionId((current) => (current === id ? '' : current));
    setCorrectOptionIds((current) => current.filter((value) => value !== id));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!documentId || !prompt.trim()) {
      setError(t('manual.promptRequired'));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const common = {
        documentId,
        type,
        prompt,
        difficulty,
        topics: topics.split(',').map((topic) => topic.trim()).filter(Boolean),
        marks,
        explanation: explanation.trim() || undefined,
        gradingRules: gradingRules.trim() || undefined,
        ...(rubric ? { rubric } : {}),
        sourceReference: sourceReference.trim() || undefined,
        sourcePassage: sourcePassage.trim() || undefined,
      };
      const criteria = referenceAnswer
        .split('\n')
        .map((line) => line.replace(/^\d+[.)]\s*/, '').trim())
        .filter(Boolean);
      let input = common;
      switch (type) {
        case 'mcq':
          input = { ...common, ...{ options, correctOptionId } } as typeof input;
          break;
        case 'multiple-answer':
          input = { ...common, ...{ options, correctOptionIds } } as typeof input;
          break;
        case 'true-false':
          input = { ...common, ...{ answerBoolean } } as typeof input;
          break;
        case 'fill-blank':
          input = { ...common, ...{ blanks } } as typeof input;
          break;
        case 'matching':
          input = { ...common, ...{ pairs } } as typeof input;
          break;
        case 'numerical':
          input = { ...common, ...{ numerical } } as typeof input;
          break;
        case 'definition':
          input = {
            ...common,
            ...{ referenceAnswer, answerCriteria: [referenceAnswer] },
          } as typeof input;
          break;
        case 'short-answer':
        case 'essay':
          input = { ...common, ...{ referenceAnswer, answerCriteria: criteria } } as typeof input;
          break;
        default:
          break;
      }
      await createManualQuestion(input);
      onCreated?.();
      onOpenChange(false);
    } catch {
      setError(t('common.error'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('manual.createTitle')}</DialogTitle>
          <DialogDescription>{t('manual.createBody')}</DialogDescription>
        </DialogHeader>
        {subjects.length === 0 ? (
          <Notice tone="warning">{t('manual.noSubjects')}</Notice>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.subject')}
                <Select
                  value={subjectId}
                  onChange={(event) => setSubjectId(event.target.value)}
                  className="mt-1 h-9"
                >
                  <option value="">{t('manual.chooseSubject')}</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.lecture')}
                <Select
                  value={documentId}
                  onChange={(event) => setDocumentId(event.target.value)}
                  className="mt-1 h-9"
                >
                  <option value="">{t('manual.chooseLecture')}</option>
                  {lectures.map((document) => (
                    <option key={document.id} value={document.id}>
                      {document.name}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            {lectures.length === 0 ? (
              <Notice tone="warning">{t('manual.noLectures')}</Notice>
            ) : null}

            <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('manual.type')}
              <Select
                value={type}
                onChange={(event) => setType(event.target.value as QuestionType)}
                className="mt-1 h-9"
              >
                {TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(`questions.type.${value === 'true-false' ? 'trueFalse' : value === 'fill-blank' ? 'fillBlank' : value === 'short-answer' ? 'shortAnswer' : value === 'multiple-answer' ? 'multipleAnswer' : value}`)}
                  </option>
                ))}
              </Select>
            </label>

            <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('manual.prompt')}
              <Textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                rows={3}
                className="mt-1"
                placeholder={t('manual.promptPlaceholder')}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.difficulty')}
                <Select
                  value={difficulty}
                  onChange={(event) => setDifficulty(event.target.value as QuestionDifficulty)}
                  className="mt-1 h-9"
                >
                  <option value="easy">{t('exams.easy')}</option>
                  <option value="medium">{t('exams.medium')}</option>
                  <option value="hard">{t('exams.hard')}</option>
                </Select>
              </label>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.marks')}
                <Input
                  type="number"
                  min={0}
                  max={1000}
                  value={marks}
                  onChange={(event) => setMarks(Number(event.target.value))}
                  className="mt-1 h-9"
                />
              </label>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.topics')}
                <Input
                  value={topics}
                  onChange={(event) => setTopics(event.target.value)}
                  className="mt-1 h-9"
                  placeholder={t('manual.topicsHint')}
                />
              </label>
            </div>

            {type === 'mcq' || type === 'multiple-answer' ? (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {type === 'multiple-answer' ? t('manual.correctAnswers') : t('manual.options')}
                </p>
                {options.map((option) => (
                  <div key={option.id} className="flex items-center gap-2">
                    <input
                      type={type === 'multiple-answer' ? 'checkbox' : 'radio'}
                      checked={
                        type === 'multiple-answer'
                          ? correctOptionIds.includes(option.id)
                          : correctOptionId === option.id
                      }
                      onChange={() =>
                        type === 'multiple-answer'
                          ? setCorrectOptionIds((current) =>
                              current.includes(option.id)
                                ? current.filter((value) => value !== option.id)
                                : [...current, option.id],
                            )
                          : setCorrectOptionId(option.id)
                      }
                      aria-label={t('manual.correct')}
                      className="size-4 shrink-0 accent-accent"
                    />
                    <Input
                      value={option.text}
                      onChange={(event) => updateOption(option.id, event.target.value)}
                      className="h-8 text-xs"
                      aria-label={t('manual.options')}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={t('manual.removeOption')}
                      onClick={() => removeOption(option.id)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={addOption}>
                  <Plus aria-hidden="true" />
                  {t('manual.addOption')}
                </Button>
              </div>
            ) : null}

            {type === 'true-false' ? (
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.answerKey')}
                <Select
                  value={answerBoolean === true ? 'true' : answerBoolean === false ? 'false' : ''}
                  onChange={(event) =>
                    setAnswerBoolean(event.target.value === '' ? undefined : event.target.value === 'true')
                  }
                  className="mt-1 h-9"
                >
                  <option value="">—</option>
                  <option value="true">{t('questions.true')}</option>
                  <option value="false">{t('questions.false')}</option>
                </Select>
              </label>
            ) : null}

            {type === 'fill-blank' ? (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground">{t('manual.fillHint')}</p>
                {blanks.map((blank, index) => (
                  <div key={blank.id} className="grid gap-2 sm:grid-cols-2">
                    <label className="text-[11px] text-muted-foreground">
                      {t('manual.blank', { number: index + 1 })}
                      <Input
                        value={blank.answer}
                        onChange={(event) =>
                          setBlanks((current) =>
                            current.map((value, position) =>
                              position === index ? { ...value, answer: event.target.value } : value,
                            ),
                          )
                        }
                        className="mt-1 h-8 text-xs"
                      />
                    </label>
                    <label className="text-[11px] text-muted-foreground">
                      {t('manual.alternatives')}
                      <Input
                        value={blank.alternatives.join(', ')}
                        onChange={(event) =>
                          setBlanks((current) =>
                            current.map((value, position) =>
                              position === index
                                ? {
                                    ...value,
                                    alternatives: event.target.value
                                      .split(',')
                                      .map((entry) => entry.trim())
                                      .filter(Boolean),
                                  }
                                : value,
                            ),
                          )
                        }
                        className="mt-1 h-8 text-xs"
                      />
                    </label>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() =>
                    setBlanks((current) => [
                      ...current,
                      { id: newId(), answer: '', alternatives: [] },
                    ])
                  }
                >
                  <Plus aria-hidden="true" />
                  {t('manual.addBlank')}
                </Button>
              </div>
            ) : null}

            {type === 'short-answer' || type === 'essay' || type === 'definition' ? (
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.answerKey')}
                <Textarea
                  value={referenceAnswer}
                  onChange={(event) => setReferenceAnswer(event.target.value)}
                  rows={3}
                  className="mt-1"
                />
              </label>
            ) : null}

            {type === 'essay' ? (
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.rubric')}
                <Textarea
                  value={gradingRules}
                  onChange={(event) => setGradingRules(event.target.value)}
                  rows={2}
                  className="mt-1"
                />
              </label>
            ) : null}

            {type === 'short-answer' || type === 'essay' ? (
              <RubricEditor rubric={rubric} marks={marks} onChange={setRubric} />
            ) : null}

            {type === 'matching' ? (
              <div className="space-y-2">
                {pairs.map((pair, index) => (
                  <div key={pair.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                    <Input
                      value={pair.left}
                      onChange={(event) =>
                        setPairs((current) =>
                          current.map((value, position) =>
                            position === index ? { ...value, left: event.target.value } : value,
                          ),
                        )
                      }
                      placeholder={t('manual.term')}
                      aria-label={t('manual.term')}
                      className="h-8 text-xs"
                    />
                    <Input
                      value={pair.right}
                      onChange={(event) =>
                        setPairs((current) =>
                          current.map((value, position) =>
                            position === index ? { ...value, right: event.target.value } : value,
                          ),
                        )
                      }
                      placeholder={t('manual.definition')}
                      aria-label={t('manual.definition')}
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={t('manual.removeOption')}
                      onClick={() => setPairs((current) => current.filter((_, position) => position !== index))}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() =>
                    setPairs((current) => [...current, { id: newId(), left: '', right: '' }])
                  }
                >
                  <Plus aria-hidden="true" />
                  {t('manual.addPair')}
                </Button>
              </div>
            ) : null}

            {type === 'numerical' ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <Input
                    value={numerical.formula}
                    onChange={(event) => setNumerical({ ...numerical, formula: event.target.value })}
                    placeholder={t('manual.formula')}
                    aria-label={t('manual.formula')}
                    className="h-9"
                  />
                  <Input
                    value={numerical.targetSymbol}
                    onChange={(event) => setNumerical({ ...numerical, targetSymbol: event.target.value })}
                    placeholder={t('manual.targetSymbol')}
                    aria-label={t('manual.targetSymbol')}
                    className="h-9"
                  />
                  <Input
                    value={numerical.targetMeaning}
                    onChange={(event) => setNumerical({ ...numerical, targetMeaning: event.target.value })}
                    placeholder={t('manual.targetMeaning')}
                    aria-label={t('manual.targetMeaning')}
                    className="h-9"
                  />
                </div>
                {numerical.given.map((given, index) => (
                  <div key={index} className="grid grid-cols-4 gap-2">
                    {(['symbol', 'meaning', 'value', 'unit'] as const).map((field) => (
                      <Input
                        key={field}
                        value={String(given[field])}
                        onChange={(event) =>
                          setNumerical({
                            ...numerical,
                            given: numerical.given.map((value, position) =>
                              position === index
                                ? {
                                    ...value,
                                    [field]: field === 'value' ? Number(event.target.value) : event.target.value,
                                  }
                                : value,
                            ),
                          })
                        }
                        placeholder={t(`manual.${field}` as 'manual.symbol')}
                        aria-label={t(`manual.${field}` as 'manual.symbol')}
                        className="h-8 text-xs"
                      />
                    ))}
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() =>
                    setNumerical({
                      ...numerical,
                      given: [
                        ...numerical.given,
                        { symbol: '', meaning: '', value: 0, unit: '' },
                      ],
                    })
                  }
                >
                  <Plus aria-hidden="true" />
                  {t('manual.addGiven')}
                </Button>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Input
                    type="number"
                    step="any"
                    value={numerical.answer.value}
                    onChange={(event) =>
                      setNumerical({
                        ...numerical,
                        answer: { ...numerical.answer, value: Number(event.target.value) },
                      })
                    }
                    placeholder={t('manual.answerValue')}
                    aria-label={t('manual.answerValue')}
                    className="h-9"
                  />
                  <Input
                    value={numerical.answer.unit}
                    onChange={(event) =>
                      setNumerical({
                        ...numerical,
                        answer: { ...numerical.answer, unit: event.target.value },
                      })
                    }
                    placeholder={t('manual.answerUnit')}
                    aria-label={t('manual.answerUnit')}
                    className="h-9"
                  />
                  <Input
                    type="number"
                    step="any"
                    value={numerical.answer.tolerance}
                    onChange={(event) =>
                      setNumerical({
                        ...numerical,
                        answer: { ...numerical.answer, tolerance: Number(event.target.value) },
                      })
                    }
                    placeholder={t('manual.tolerance')}
                    aria-label={t('manual.tolerance')}
                    className="h-9"
                  />
                </div>
                <Textarea
                  value={numerical.solutionSteps.join('\n')}
                  onChange={(event) =>
                    setNumerical({
                      ...numerical,
                      solutionSteps: event.target.value.split('\n').map((step) => step.trim()).filter(Boolean),
                    })
                  }
                  rows={2}
                  placeholder={t('manual.steps')}
                  aria-label={t('manual.steps')}
                />
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.sourceReference')}
                <Input
                  value={sourceReference}
                  onChange={(event) => setSourceReference(event.target.value)}
                  className="mt-1 h-9"
                />
              </label>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('manual.sourcePassage')}
                <Input
                  value={sourcePassage}
                  onChange={(event) => setSourcePassage(event.target.value)}
                  className="mt-1 h-9"
                />
              </label>
            </div>

            <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('manual.explanation')}
              <Textarea
                value={explanation}
                onChange={(event) => setExplanation(event.target.value)}
                rows={2}
                className="mt-1"
              />
            </label>

            {error ? <p className="text-xs text-danger">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={pending || !subjectId || !documentId || !prompt.trim()}>
                {t('manual.save')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
