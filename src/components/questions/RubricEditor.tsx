import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n/context';
import type { QuestionRubric, RubricCriterion } from '@/types';
import { newId } from '@/utils/id';

export interface RubricEditorProps {
  rubric: QuestionRubric | undefined;
  marks: number;
  onChange: (rubric: QuestionRubric | undefined) => void;
}

export function RubricEditor({ rubric, marks, onChange }: RubricEditorProps) {
  const { t } = useI18n();
  const criteria = rubric?.criteria ?? [];

  function update(criteriaNext: RubricCriterion[]) {
    onChange(
      criteriaNext.length > 0
        ? {
            ...(rubric?.note ? { note: rubric.note } : {}),
            criteria: criteriaNext,
          }
        : undefined,
    );
  }

  function add() {
    const points = Math.max(0.25, Math.round((marks / Math.max(1, criteria.length + 1)) * 100) / 100);
    update([
      ...criteria,
      {
        id: newId(),
        label: '',
        keywords: [],
        required: false,
        points,
      },
    ]);
  }

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/15 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('rubric.title')}
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {t('rubric.body')}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={add}>
          <Plus aria-hidden="true" />
          {t('rubric.addCriterion')}
        </Button>
      </div>
      {criteria.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-2 text-[11px] text-muted-foreground">
          {t('rubric.empty')}
        </p>
      ) : (
        <div className="space-y-2">
          {criteria.map((criterion, index) => (
            <div
              key={criterion.id}
              className="grid gap-2 rounded-lg border border-border bg-card p-2 sm:grid-cols-[1.2fr_1.4fr_80px_auto]"
            >
              <Input
                value={criterion.label}
                onChange={(event) =>
                  update(
                    criteria.map((entry, position) =>
                      position === index ? { ...entry, label: event.target.value } : entry,
                    ),
                  )
                }
                placeholder={t('rubric.concept')}
                aria-label={t('rubric.concept')}
                className="h-8 text-xs"
              />
              <Input
                value={criterion.keywords.join(', ')}
                onChange={(event) =>
                  update(
                    criteria.map((entry, position) =>
                      position === index
                        ? {
                            ...entry,
                            keywords: event.target.value
                              .split(',')
                              .map((keyword) => keyword.trim())
                              .filter(Boolean),
                          }
                        : entry,
                    ),
                  )
                }
                placeholder={t('rubric.keywords')}
                aria-label={t('rubric.keywords')}
                className="h-8 text-xs"
              />
              <Input
                type="number"
                min={0}
                step={0.25}
                value={criterion.points}
                onChange={(event) =>
                  update(
                    criteria.map((entry, position) =>
                      position === index
                        ? { ...entry, points: Number(event.target.value) }
                        : entry,
                    ),
                  )
                }
                aria-label={t('rubric.points')}
                className="h-8 text-xs"
              />
              <div className="flex items-center gap-1">
                <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={criterion.required}
                    onChange={(event) =>
                      update(
                        criteria.map((entry, position) =>
                          position === index
                            ? { ...entry, required: event.target.checked }
                            : entry,
                        ),
                      )
                    }
                    className="size-3.5 accent-accent"
                  />
                  {t('rubric.required')}
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 text-danger"
                  aria-label={t('rubric.removeCriterion')}
                  onClick={() => update(criteria.filter((_, position) => position !== index))}
                >
                  <Trash2 className="size-3" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {criteria.length > 0 ? (
        <p className="text-[10px] text-muted-foreground">
          {t('rubric.pointsTotal', {
            points: criteria.reduce((sum, criterion) => sum + criterion.points, 0),
            marks,
          })}
        </p>
      ) : null}
    </div>
  );
}
