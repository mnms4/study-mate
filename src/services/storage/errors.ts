export type ValidationCode =
  | 'name-required'
  | 'name-too-long'
  | 'description-too-long'
  | 'course-code-too-long'
  | 'document-name-required'
  | 'subject-missing'
  | 'document-missing';

export class ValidationError extends Error {
  readonly code: ValidationCode;

  constructor(code: ValidationCode) {
    super(code);
    this.name = 'ValidationError';
    this.code = code;
  }
}

export class StorageQuotaError extends Error {
  constructor(message = 'Browser storage is full.') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

export const SUBJECT_NAME_MAX = 120;
export const SUBJECT_DESCRIPTION_MAX = 500;
export const SUBJECT_CODE_MAX = 40;
export const DOCUMENT_NAME_MAX = 160;
