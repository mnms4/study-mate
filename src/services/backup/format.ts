import type { DocumentMeta, Locale, ThemePreference } from '@/types';

/**
 * Study Mate backup format, version 7.
 *
 * Archive layout (a ZIP file with the `.smbak` extension):
 *
 *   manifest.json     { app, formatVersion, exportedAt, preferences, counts }
 *   subjects.json     Subject[]
 *   documents.json    { meta: DocumentMeta, filePath: string | null }[]
 *   contents.json     DocumentContent[]   (cached extracted text)
 *   bookmarks.json    DocumentBookmark[]  (saved passages)
 *   notes.json        { sections, entries, comments, highlights }
 *   formulas.json     FormulaEntry[]
 *   questions.json    Question[]        (generated bank and review state)
 *   questionReports.json  QuestionReport[]
 *   exams.json        ExamRecord[]       (saved exams with frozen questions)
 *   examTemplates.json ExamTemplate[]
 *   examAttempts.json ExamAttempt[]    (answers, reviews and results)
 *   flashcardDecks.json FlashcardDeck[]
 *   flashcards.json   Flashcard[]      (SM-2 scheduling state)
 *   flashcardReviews.json FlashcardReview[]
 *   studyTasks.json   StudyTask[]       (local planner tasks)
 *   activity.json     ActivityEntry[]
 *   files/<documentId>/<original-file-name>   original binary, byte-for-byte
 *
 * Versions 1–6 archives are still accepted. Smart notes are user data from
 * version 3 onward, generated questions from version 4, exams from version 5,
 * attempts plus flashcards/review history from version 6, and planner tasks
 * from version 7. Derived analysis (sections, items and the search index) is
 * never stored: it is deterministic and regenerated locally after a restore.
 *
 * The archive is self-contained: importing it into another browser or device
 * restores the library exactly as it was exported.
 */
export const BACKUP_APP_ID = 'study-mate';
export const BACKUP_FORMAT_VERSION = 7;
export const BACKUP_FILE_EXTENSION = 'smbak';
export const BACKUP_MIME_TYPE = 'application/zip';

export interface BackupPreferences {
  theme: ThemePreference;
  language: Locale;
}

export interface BackupManifest {
  app: typeof BACKUP_APP_ID;
  formatVersion: number;
  exportedAt: string;
  preferences: BackupPreferences;
  counts: {
    subjects: number;
    documents: number;
    files: number;
    bookmarks?: number;
    notes?: number;
    formulas?: number;
    questions?: number;
    questionReports?: number;
    exams?: number;
    examTemplates?: number;
    examAttempts?: number;
    flashcardDecks?: number;
    flashcards?: number;
    flashcardReviews?: number;
    studyTasks?: number;
  };
}

export interface BackupDocumentEntry {
  meta: DocumentMeta;
  filePath: string | null;
}
