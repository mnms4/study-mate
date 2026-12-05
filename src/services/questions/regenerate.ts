import type { Question, QuestionContentPatch } from '@/types';
import { isArabicPrompt } from './language';

export interface RegeneratedQuestion {
  patch: QuestionContentPatch;
  template: string;
}

function alternate(options: Question['options']): Question['options'] {
  if (!options || options.length < 2) return options;
  return [...options.slice(1), options[0]!];
}

function withPrefix(prompt: string): string {
  const arabic = isArabicPrompt(prompt);
  if (arabic) {
    if (/^(صواب أم خطأ|حدد ما إذا كانت العبارة)/u.test(prompt)) {
      return prompt.replace(/^(صواب أم خطأ|حدد ما إذا كانت العبارة[^:：]*)[:：]\s*/u, 'حدد ما إذا كانت العبارة صحيحة أم خاطئة: ');
    }
    if (/^أكمل/u.test(prompt)) {
      return prompt.replace(/^أكمل[^:：]*[:：]\s*/u, 'املأ كل فراغ: ');
    }
    return prompt;
  }
  if (/^True or false:/i.test(prompt)) {
    return prompt.replace(/^True or false:\s*/i, 'Decide whether this statement is true or false: ');
  }
  if (/^Complete the blanks?:/i.test(prompt)) {
    return prompt.replace(/^Complete the blanks?:\s*/i, 'Fill in each blank: ');
  }
  return prompt;
}

/**
 * Deterministic alternative presentation of the same verified source item.
 * It never creates new distractors or new scientific claims.
 */
export function regenerateQuestionTemplate(question: Question): RegeneratedQuestion {
  const template = question.template.endsWith('-v2')
    ? question.template.replace(/-v2$/, '-v1')
    : `${question.template.replace(/-v1$/, '')}-v2`;

  switch (question.type) {
    case 'mcq': {
      const definition = question.source.definition ?? '';
      const arabic = isArabicPrompt(definition || question.prompt);
      const prompt = template.endsWith('-v2')
        ? arabic
          ? `اختر المصطلح الذي يصف:\n\n«${definition}»`
          : `Choose the term described by:\n\n“${definition}”`
        : arabic
          ? `أي مصطلح يطابق هذا التعريف؟\n\n«${definition}»`
          : `Which term matches this definition?\n\n“${definition}”`;
      return {
        patch: { prompt, options: alternate(question.options) },
        template,
      };
    }
    case 'true-false':
      return { patch: { prompt: withPrefix(question.prompt) }, template };
    case 'fill-blank':
      return { patch: { prompt: withPrefix(question.prompt) }, template };
    case 'definition': {
      const term = question.source.term ?? '';
      const arabic = isArabicPrompt(term || question.prompt);
      const prompt = template.endsWith('-v2')
        ? arabic
          ? `ماذا يعني «${term}»؟`
          : `What does “${term}” mean?`
        : arabic
          ? `عرّف: ${term}`
          : `Define: ${term}`;
      return { patch: { prompt }, template };
    }
    case 'matching':
      return {
        patch: {
          prompt: template.endsWith('-v2')
            ? 'Match the items in the two columns.'
            : 'Match each term with its definition.',
          pairs: question.pairs?.slice().reverse(),
        },
        template,
      };
    case 'short-answer': {
      const title = question.source.sectionTitle ?? '';
      return {
        patch: {
          prompt: template.endsWith('-v2')
            ? `Describe the numbered procedure in “${title}”.`
            : `List the numbered steps described in “${title}”.`,
        },
        template,
      };
    }
    case 'numerical':
      return {
        patch: {
          prompt: question.numerical
            ? `Calculate ${question.numerical.targetMeaning} using ${question.numerical.formula} with ${question.numerical.given
                .map((value) => `${value.symbol} = ${value.value} ${value.unit}`)
                .join(' and ')}.`
            : question.prompt,
        },
        template,
      };
    default:
      return { patch: {}, template };
  }
}
