import { Check, Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { RubricEditor } from '@/components/questions/RubricEditor';
import { useI18n } from '@/i18n/context';
import { updateQuestion } from '@/services/storage/questions';
import type {
  Question,
  QuestionBlank,
  QuestionContentPatch,
  QuestionDifficulty,
  QuestionMatchPair,
  QuestionNumerical,
  QuestionOption,
  QuestionRubric,
} from '@/types';
import { newId } from '@/utils/id';

export interface QuestionEditorProps {
  question: Question;
  onSaved: () => void;
  onCancel: () => void;
}

export function QuestionEditor({ question, onSaved, onCancel }: QuestionEditorProps) {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState(question.prompt);
  const [explanation, setExplanation] = useState(question.explanation ?? '');
  const [topics, setTopics] = useState((question.topics ?? []).join(', '));
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>(question.difficulty);
  const [marks, setMarks] = useState(question.marks ?? 1);
  const [gradingRules, setGradingRules] = useState(question.gradingRules ?? '');
  const [rubric, setRubric] = useState<QuestionRubric | undefined>(question.rubric);
  const [sourceReference, setSourceReference] = useState(question.source.reference ?? '');
  const [options, setOptions] = useState<QuestionOption[]>(question.options ?? []);
  const [correctOptionId, setCorrectOptionId] = useState(question.correctOptionId ?? '');
  const [correctOptionIds, setCorrectOptionIds] = useState<string[]>(
    question.correctOptionIds ?? [],
  );
  const [answerBoolean, setAnswerBoolean] = useState<boolean | undefined>(question.answerBoolean);
  const [blanks, setBlanks] = useState<QuestionBlank[]>(question.blanks ?? []);
  const [pairs, setPairs] = useState<QuestionMatchPair[]>(question.pairs ?? []);
  const [referenceAnswer, setReferenceAnswer] = useState(question.referenceAnswer ?? '');
  const [numerical, setNumerical] = useState<QuestionNumerical | undefined>(question.numerical);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const multiple = question.type === 'multiple-answer';

  function updateOption(id: string, text: string) {
    setOptions((current) => current.map((option) => (option.id === id ? { ...option, text } : option)));
  }

  function addOption() {
    const option = { id: newId(), text: '' };
    setOptions((current) => [...current, option]);
    if (!multiple && !correctOptionId) setCorrectOptionId(option.id);
  }

  function toggleCorrect(id: string) {
    setCorrectOptionIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  function removeOption(id: string) {
    setOptions((current) => {
      const next = current.filter((option) => option.id !== id);
      if (correctOptionId === id) setCorrectOptionId(next[0]?.id ?? '');
      setCorrectOptionIds((ids) => ids.filter((value) => value !== id));
      return next;
    });
  }

  function updateBlank(index: number, patch: Partial<QuestionBlank>) {
    setBlanks((current) =>
      current.map((blank, position) => (position === index ? { ...blank, ...patch } : blank)),
    );
  }

  function updatePair(index: number, patch: Partial<QuestionMatchPair>) {
    setPairs((current) =>
      current.map((pair, position) => (position === index ? { ...pair, ...patch } : pair)),
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const patch: QuestionContentPatch = {
      prompt,
      explanation: explanation.trim() || undefined,
      topics: topics
        .split(',')
        .map((topic) => topic.trim())
        .filter(Boolean),
      difficulty,
      marks,
      gradingRules: gradingRules.trim() || undefined,
      rubric,
      sourceReference,
    };
    switch (question.type) {
      case 'mcq':
        patch.options = options;
        patch.correctOptionId = correctOptionId;
        break;
      case 'multiple-answer':
        patch.options = options;
        patch.correctOptionIds = correctOptionIds;
        break;
      case 'true-false':
        patch.answerBoolean = answerBoolean;
        break;
      case 'fill-blank':
        patch.blanks = blanks;
        break;
      case 'definition':
        patch.referenceAnswer = referenceAnswer;
        patch.answerCriteria = [referenceAnswer];
        break;
      case 'short-answer':
      case 'essay':
        patch.referenceAnswer = referenceAnswer;
        patch.answerCriteria = referenceAnswer
          .split('\n')
          .map((line) => line.replace(/^\d+[.)]\s*/, '').trim())
          .filter(Boolean);
        break;
      case 'matching':
        patch.pairs = pairs;
        break;
      case 'numerical':
        patch.numerical = numerical;
        break;
      default:
        break;
    }

    setBusy(true);
    setError(null);
    try {
      const updated = await updateQuestion(question.id, patch);
      if (!updated) {
        setError(t('common.error'));
        return;
      }
      onSaved();
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="mt-3 space-y-3 rounded-xl border border-accent/30 bg-accent-soft/10 p-3">
      <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t('questions.editor.prompt')}
        <Textarea
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          rows={3}
          className="mt-1"
        />
      </label>

      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {t('questions.editor.difficulty')}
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
          {t('questions.editor.marks')}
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
          {t('questions.editor.topics')}
          <Input
            value={topics}
            onChange={(event) => setTopics(event.target.value)}
            className="mt-1 h-9"
            placeholder={t('questions.editor.topicsHint')}
          />
        </label>
      </div>

      {question.type === 'mcq' || question.type === 'multiple-answer' ? (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('questions.options')}
          </p>
          {multiple ? (
            <p className="text-[11px] text-muted-foreground">{t('questions.editor.multipleHint')}</p>
          ) : null}
          {options.map((option) => (
            <div key={option.id} className="flex items-center gap-2">
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={multiple ? undefined : `correct-${question.id}`}
                checked={
                  multiple ? correctOptionIds.includes(option.id) : correctOptionId === option.id
                }
                onChange={() =>
                  multiple ? toggleCorrect(option.id) : setCorrectOptionId(option.id)
                }
                aria-label={`${t('questions.editor.correct')}: ${option.text}`}
                className="size-4 shrink-0 accent-accent"
              />
              <Input
                value={option.text}
                onChange={(event) => updateOption(option.id, event.target.value)}
                aria-label={t('questions.options')}
                className="h-8 text-xs"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={t('questions.editor.removeOption')}
                onClick={() => removeOption(option.id)}
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={addOption}>
            <Plus aria-hidden="true" />
            {t('questions.editor.addOption')}
          </Button>
        </div>
      ) : null}

      {question.type === 'true-false' ? (
        <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {t('questions.editor.answer')}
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

      {question.type === 'fill-blank' ? (
        <div className="space-y-2">
          {blanks.map((blank, index) => (
            <div key={blank.id} className="grid gap-2 sm:grid-cols-2">
              <label className="text-[11px] text-muted-foreground">
                {t('questions.blank', { number: index + 1 })}
                <Input
                  value={blank.answer}
                  onChange={(event) => updateBlank(index, { answer: event.target.value })}
                  className="mt-1 h-8 text-xs"
                  aria-label={t('questions.editor.blankAnswer')}
                />
              </label>
              <label className="text-[11px] text-muted-foreground">
                {t('questions.editor.alternatives')}
                <Input
                  value={blank.alternatives.join(', ')}
                  onChange={(event) =>
                    updateBlank(index, {
                      alternatives: event.target.value
                        .split(',')
                        .map((value) => value.trim())
                        .filter(Boolean),
                    })
                  }
                  className="mt-1 h-8 text-xs"
                  aria-label={t('questions.editor.alternatives')}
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
              setBlanks((current) => [...current, { id: newId(), answer: '', alternatives: [] }])
            }
          >
            <Plus aria-hidden="true" />
            {t('manual.addBlank')}
          </Button>
        </div>
      ) : null}

      {question.type === 'definition' ||
      question.type === 'short-answer' ||
      question.type === 'essay' ? (
        <>
          {question.type === 'essay' ? (
            <p className="text-[11px] text-muted-foreground">{t('questions.editor.essayHint')}</p>
          ) : null}
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('manual.answerKey')}
            <Textarea
              value={referenceAnswer}
              onChange={(event) => setReferenceAnswer(event.target.value)}
              rows={3}
              className="mt-1"
            />
          </label>
        </>
      ) : null}

      {question.type === 'matching' ? (
        <div className="space-y-2">
          {pairs.map((pair, index) => (
            <div key={pair.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <Input
                value={pair.left}
                onChange={(event) => updatePair(index, { left: event.target.value })}
                aria-label={t('questions.matchTerm')}
                className="h-8 text-xs"
              />
              <Input
                value={pair.right}
                onChange={(event) => updatePair(index, { right: event.target.value })}
                aria-label={t('questions.matchDefinition')}
                className="h-8 text-xs"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={t('questions.editor.removePair')}
                onClick={() => setPairs((current) => current.filter((_, position) => position !== index))}
              >
                <X className="size-3.5" aria-hidden="true" />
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
            {t('questions.editor.addPair')}
          </Button>
        </div>
      ) : null}

      {question.type === 'numerical' && numerical ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-[11px] text-muted-foreground">
            {t('manual.formula')}
            <Input
              value={numerical.formula}
              onChange={(event) => setNumerical({ ...numerical, formula: event.target.value })}
              className="mt-1 h-8 text-xs"
            />
          </label>
          <label className="text-[11px] text-muted-foreground">
            {t('questions.editor.answerValue')}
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
              className="mt-1 h-8 text-xs"
            />
          </label>
          <label className="text-[11px] text-muted-foreground">
            {t('questions.editor.answerUnit')}
            <Input
              value={numerical.answer.unit}
              onChange={(event) =>
                setNumerical({
                  ...numerical,
                  answer: { ...numerical.answer, unit: event.target.value },
                })
              }
              className="mt-1 h-8 text-xs"
            />
          </label>
          <label className="text-[11px] text-muted-foreground">
            {t('manual.tolerance')}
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
              className="mt-1 h-8 text-xs"
            />
          </label>
        </div>
      ) : null}

      <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t('questions.editor.gradingRules')}
        <Textarea
          value={gradingRules}
          onChange={(event) => setGradingRules(event.target.value)}
          rows={2}
          className="mt-1"
        />
      </label>

      {question.type === 'short-answer' || question.type === 'essay' ? (
        <RubricEditor rubric={rubric} marks={marks} onChange={setRubric} />
      ) : null}

      <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t('questions.editor.sourceReference')}
        <Input
          value={sourceReference}
          onChange={(event) => setSourceReference(event.target.value)}
          className="mt-1 h-9"
        />
      </label>

      <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t('questions.editor.explanation')}
        <Textarea
          value={explanation}
          onChange={(event) => setExplanation(event.target.value)}
          rows={2}
          className="mt-1"
        />
      </label>

      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={busy || !prompt.trim()}>
          <Check aria-hidden="true" />
          {t('questions.action.save')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('questions.action.cancel')}
        </Button>
      </div>
    </form>
  );
}
