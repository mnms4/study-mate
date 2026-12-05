import JSZip from 'jszip';
import type {
  ActivityEntry,
  DocumentBookmark,
  DocumentContent,
  DocumentMeta,
  ExamAttempt,
  ExamRecord,
  ExamTemplate,
  Flashcard,
  FlashcardDeck,
  FlashcardReview,
  FormulaEntry,
  NoteComment,
  NoteHighlight,
  Question,
  QuestionReport,
  StudyNoteEntry,
  StudyNoteSection,
  StudyTask,
  Subject,
} from '@/types';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { readPersistedPreferences } from '@/services/storage/preferences';
import { sanitizeFileName } from '@/utils/files';
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  type BackupManifest,
  type BackupPreferences,
} from './format';
import { BackupError, readBackupArchive, type ParsedBackup } from './import-backup';

interface JsonDocument {
  meta: DocumentMeta;
  filePath: string | null;
  fileName: string | null;
  mimeType: string | null;
  base64: string | null;
}

export interface JsonBackupData {
  app: typeof BACKUP_APP_ID;
  schema: 'study-mate-json-backup';
  formatVersion: number;
  exportedAt: string;
  preferences: BackupPreferences;
  counts: BackupManifest['counts'];
  subjects: Subject[];
  documents: JsonDocument[];
  contents: DocumentContent[];
  bookmarks: DocumentBookmark[];
  notes: {
    sections: StudyNoteSection[];
    entries: StudyNoteEntry[];
    comments: NoteComment[];
    highlights: NoteHighlight[];
  };
  formulas: FormulaEntry[];
  questions: Question[];
  questionReports: QuestionReport[];
  exams: ExamRecord[];
  examTemplates: ExamTemplate[];
  examAttempts: ExamAttempt[];
  flashcardDecks: FlashcardDeck[];
  flashcards: Flashcard[];
  flashcardReviews: FlashcardReview[];
  studyTasks: StudyTask[];
  activity: ActivityEntry[];
}

export interface JsonBackupResult {
  data: JsonBackupData;
  blob: Blob;
  fileName: string;
}

function stamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Collects every user-owned record, including original file bytes. */
export async function createJsonBackup(
  database: StudyMateDatabase = getDatabase(),
): Promise<JsonBackupResult> {
  const [
    subjects,
    documents,
    contents,
    bookmarks,
    noteSections,
    noteEntries,
    noteComments,
    noteHighlights,
    formulas,
    questions,
    questionReports,
    exams,
    examTemplates,
    examAttempts,
    flashcardDecks,
    flashcards,
    flashcardReviews,
    studyTasks,
    activity,
    preferences,
  ] = await Promise.all([
    database.subjects.toArray(),
    database.documents.toArray(),
    database.documentContents.toArray(),
    database.documentBookmarks.toArray(),
    database.noteSections.toArray(),
    database.noteEntries.toArray(),
    database.noteComments.toArray(),
    database.noteHighlights.toArray(),
    database.formulaEntries.toArray(),
    database.questions.toArray(),
    database.questionReports.toArray(),
    database.exams.toArray(),
    database.examTemplates.toArray(),
    database.examAttempts.toArray(),
    database.flashcardDecks.toArray(),
    database.flashcards.toArray(),
    database.flashcardReviews.toArray(),
    database.studyTasks.toArray(),
    database.activity.toArray(),
    readPersistedPreferences(database),
  ]);

  const jsonDocuments: JsonDocument[] = [];
  let fileCount = 0;
  for (const meta of documents) {
    const record = await database.documentFiles.get(meta.id);
    if (!record) {
      jsonDocuments.push({ meta, filePath: null, fileName: null, mimeType: null, base64: null });
      continue;
    }
    fileCount += 1;
    jsonDocuments.push({
      meta,
      filePath: `files/${meta.id}/${sanitizeFileName(meta.fileName)}`,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      base64: bytesToBase64(new Uint8Array(await record.blob.arrayBuffer())),
    });
  }

  const counts: BackupManifest['counts'] = {
    subjects: subjects.length,
    documents: documents.length,
    files: fileCount,
    bookmarks: bookmarks.length,
    notes: noteSections.length,
    formulas: formulas.length,
    questions: questions.length,
    questionReports: questionReports.length,
    exams: exams.length,
    examTemplates: examTemplates.length,
    examAttempts: examAttempts.length,
    flashcardDecks: flashcardDecks.length,
    flashcards: flashcards.length,
    flashcardReviews: flashcardReviews.length,
    studyTasks: studyTasks.length,
  };

  const data: JsonBackupData = {
    app: BACKUP_APP_ID,
    schema: 'study-mate-json-backup',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    preferences,
    counts,
    subjects,
    documents: jsonDocuments,
    contents,
    bookmarks,
    notes: {
      sections: noteSections,
      entries: noteEntries,
      comments: noteComments,
      highlights: noteHighlights,
    },
    formulas,
    questions,
    questionReports,
    exams,
    examTemplates,
    examAttempts,
    flashcardDecks,
    flashcards,
    flashcardReviews,
    studyTasks,
    activity,
  };

  return {
    data,
    blob: new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    fileName: `study-mate-backup-${stamp()}.json`,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates a complete JSON backup and converts it into the same parsed shape
 * used by archive restore. Version and application checks are identical.
 */
export async function readJsonBackup(source: Blob | string): Promise<ParsedBackup> {
  let raw: unknown;
  try {
    raw = JSON.parse(typeof source === 'string' ? source : await source.text()) as unknown;
  } catch {
    throw new BackupError('unreadable');
  }
  if (!isRecord(raw) || raw.app !== BACKUP_APP_ID) throw new BackupError('invalid');
  const version = raw.formatVersion;
  if (typeof version !== 'number' || !Number.isFinite(version) || version < 1) {
    throw new BackupError('invalid');
  }
  if (version > BACKUP_FORMAT_VERSION) throw new BackupError('version', version);
  if (
    !Array.isArray(raw.subjects) ||
    !Array.isArray(raw.documents) ||
    !isRecord(raw.notes) ||
    !Array.isArray(raw.flashcardReviews)
  ) {
    throw new BackupError('invalid');
  }

  const preferences = isRecord(raw.preferences)
    ? {
        theme:
          raw.preferences.theme === 'light' || raw.preferences.theme === 'dark'
            ? raw.preferences.theme
            : ('system' as const),
        language: raw.preferences.language === 'ar' ? ('ar' as const) : ('en' as const),
      }
    : { theme: 'system' as const, language: 'en' as const };
  const manifest = {
    app: BACKUP_APP_ID,
    formatVersion: version,
    exportedAt:
      typeof raw.exportedAt === 'string' && !Number.isNaN(Date.parse(raw.exportedAt))
        ? raw.exportedAt
        : new Date().toISOString(),
    preferences,
    counts: isRecord(raw.counts) ? (raw.counts as BackupManifest['counts']) : {},
  };

  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(manifest));
  const arrayKeys = [
    'subjects',
    'contents',
    'bookmarks',
    'formulas',
    'questions',
    'questionReports',
    'exams',
    'examTemplates',
    'examAttempts',
    'flashcardDecks',
    'flashcards',
    'flashcardReviews',
    'studyTasks',
    'activity',
  ] as const;
  for (const key of arrayKeys) {
    zip.file(`${key}.json`, JSON.stringify(Array.isArray(raw[key]) ? raw[key] : []));
  }
  zip.file('notes.json', JSON.stringify(raw.notes));
  zip.file(
    'documents.json',
    JSON.stringify(
      (raw.documents as unknown[]).map((entry) => {
        if (!isRecord(entry)) return entry;
        return {
          meta: entry.meta,
          filePath: entry.filePath,
        };
      }),
    ),
  );
  for (const entry of raw.documents as unknown[]) {
    if (!isRecord(entry) || typeof entry.filePath !== 'string' || typeof entry.base64 !== 'string') {
      continue;
    }
    try {
      zip.file(entry.filePath, base64ToBytes(entry.base64));
    } catch {
      throw new BackupError('invalid');
    }
  }
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return readBackupArchive(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
}

export function validateJsonBackup(data: unknown): data is JsonBackupData {
  return (
    isRecord(data) &&
    data.app === BACKUP_APP_ID &&
    data.schema === 'study-mate-json-backup' &&
    typeof data.formatVersion === 'number' &&
    data.formatVersion <= BACKUP_FORMAT_VERSION
  );
}
