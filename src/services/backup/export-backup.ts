import JSZip from 'jszip';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { readPersistedPreferences } from '@/services/storage/preferences';
import { sanitizeFileName } from '@/utils/files';
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  BACKUP_MIME_TYPE,
  type BackupDocumentEntry,
  type BackupManifest,
} from './format';

export interface BackupExportResult {
  blob: Blob;
  fileName: string;
  manifest: BackupManifest;
}

function stamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

export function backupFileName(date = new Date()): string {
  return `study-mate-backup-${stamp(date)}.smbak`;
}

/** Builds a complete, self-contained backup archive entirely in the browser. */
export async function createBackup(
  database: StudyMateDatabase = getDatabase(),
): Promise<BackupExportResult> {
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

  const zip = new JSZip();
  const documentEntries: BackupDocumentEntry[] = [];
  let filesIncluded = 0;

  for (const meta of documents) {
    const fileRecord = await database.documentFiles.get(meta.id);
    const blob = fileRecord?.blob;
    const filePath = blob ? `files/${meta.id}/${sanitizeFileName(meta.fileName)}` : null;
    if (blob && filePath) {
      zip.file(filePath, await blob.arrayBuffer());
      filesIncluded += 1;
    }
    documentEntries.push({ meta, filePath });
  }

  const manifest: BackupManifest = {
    app: BACKUP_APP_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    preferences,
    counts: {
      subjects: subjects.length,
      documents: documents.length,
      files: filesIncluded,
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
    },
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('subjects.json', JSON.stringify(subjects, null, 2));
  zip.file('documents.json', JSON.stringify(documentEntries, null, 2));
  zip.file('contents.json', JSON.stringify(contents, null, 2));
  zip.file('bookmarks.json', JSON.stringify(bookmarks, null, 2));
  zip.file(
    'notes.json',
    JSON.stringify(
      { sections: noteSections, entries: noteEntries, comments: noteComments, highlights: noteHighlights },
      null,
      2,
    ),
  );
  zip.file('formulas.json', JSON.stringify(formulas, null, 2));
  zip.file('questions.json', JSON.stringify(questions, null, 2));
  zip.file('questionReports.json', JSON.stringify(questionReports, null, 2));
  zip.file('exams.json', JSON.stringify(exams, null, 2));
  zip.file('examTemplates.json', JSON.stringify(examTemplates, null, 2));
  zip.file('examAttempts.json', JSON.stringify(examAttempts, null, 2));
  zip.file('flashcardDecks.json', JSON.stringify(flashcardDecks, null, 2));
  zip.file('flashcards.json', JSON.stringify(flashcards, null, 2));
  zip.file('flashcardReviews.json', JSON.stringify(flashcardReviews, null, 2));
  zip.file('studyTasks.json', JSON.stringify(studyTasks, null, 2));
  zip.file('activity.json', JSON.stringify(activity, null, 2));

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob: new Blob([new Uint8Array(bytes)], { type: BACKUP_MIME_TYPE }),
    fileName: backupFileName(),
    manifest,
  };
}
