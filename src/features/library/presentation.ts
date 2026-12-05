import type { TranslationKey } from '@/i18n';
import type { Translate } from '@/i18n';
import type { DocumentKind } from '@/types';

export const DOCUMENT_KIND_LABEL_KEYS: Record<DocumentKind, TranslationKey> = {
  pdf: 'docType.pdf',
  docx: 'docType.docx',
  pptx: 'docType.pptx',
  txt: 'docType.txt',
  md: 'docType.md',
  unsupported: 'docType.unsupported',
};

export function documentCountLabel(count: number, t: Translate): string {
  return count === 1 ? t('common.docsCountOne') : t('common.docsCount', { count });
}

export function documentKindLabel(kind: DocumentKind, t: Translate): string {
  return t(DOCUMENT_KIND_LABEL_KEYS[kind]);
}

export function validationMessage(code: string, t: Translate): string {
  switch (code) {
    case 'name-required':
    case 'document-name-required':
      return t('subjectForm.nameRequired');
    case 'name-too-long':
      return t('subjectForm.nameTooLong');
    case 'description-too-long':
      return t('subjectForm.descriptionTooLong');
    case 'course-code-too-long':
      return t('subjectForm.courseCodeTooLong');
    default:
      return t('common.error');
  }
}
