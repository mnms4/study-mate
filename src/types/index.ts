/** Shared domain types for Study Mate. All data lives on the user's device. */

export type Locale = 'en' | 'ar';

export type ThemePreference = 'light' | 'dark' | 'system';

export type ResolvedTheme = 'light' | 'dark';

export interface Subject {
  id: string;
  name: string;
  description?: string;
  courseCode?: string;
  createdAt: number;
  updatedAt: number;
  lastAccessedAt?: number;
}

export type DocumentKind = 'pdf' | 'docx' | 'pptx' | 'txt' | 'md' | 'unsupported';

export const SUPPORTED_KINDS: readonly DocumentKind[] = ['pdf', 'docx', 'pptx', 'txt', 'md'];

/** Document metadata. Binary data is stored separately in `documentFiles`. */
export interface DocumentMeta {
  id: string;
  subjectId: string;
  name: string;
  fileName: string;
  mimeType: string;
  kind: DocumentKind;
  size: number;
  createdAt: number;
  updatedAt: number;
  lastAccessedAt?: number;
}

/** Original uploaded binary, stored as a Blob (never Base64). */
export interface DocumentFile {
  documentId: string;
  blob: Blob;
}

export type ExtractionStatus = 'ready' | 'empty' | 'unsupported' | 'error';

export interface DocumentSection {
  label: string;
  text: string;
}

/** Extracted text for a document. Binary originals are never modified. */
export interface DocumentContent {
  documentId: string;
  kind: DocumentKind;
  status: ExtractionStatus;
  text: string;
  sections?: DocumentSection[];
  pageCount?: number;
  /** True when a PDF has no selectable text (likely a scan). OCR is not supported. */
  noTextLayer?: boolean;
  /** Technical detail for extraction failures, shown as supplementary information. */
  error?: string;
  extractedAt: number;
  engine: string;
}

export type ActivityType =
  | 'subject.created'
  | 'subject.updated'
  | 'subject.deleted'
  | 'subject.viewed'
  | 'document.added'
  | 'document.renamed'
  | 'document.deleted'
  | 'document.viewed'
  | 'library.exported'
  | 'library.imported'
  | 'library.cleared';

export interface ActivityEntry {
  id: string;
  type: ActivityType;
  at: number;
  subjectId?: string;
  subjectName?: string;
  documentId?: string;
  documentName?: string;
}

export interface SettingRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface LibraryStats {
  subjectCount: number;
  documentCount: number;
  totalBytes: number;
}

export interface AddDocumentFailure {
  fileName: string;
  reason: 'too-large' | 'empty' | 'quota' | 'failed';
  detail?: string;
}

export interface AddDocumentsResult {
  added: DocumentMeta[];
  failed: AddDocumentFailure[];
}

export * from './intelligence';
export * from './notes';
export * from './questions';
export * from './exams';
export * from './attempts';
export * from './flashcards';
export * from './analytics';
