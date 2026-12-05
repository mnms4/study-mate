import { getDatabase, type StudyMateDatabase } from './database';
import { LANGUAGE_STORAGE_KEY, THEME_STORAGE_KEY } from './preferences';

/** Removes every local record created by Study Mate. Requires explicit confirmation in the UI. */
export async function clearAllLocalData(
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.subjects,
      database.documents,
      database.documentFiles,
      database.documentContents,
      database.settings,
      database.activity,
      database.documentStructures,
      database.documentSections,
      database.documentItems,
      database.documentSearchIndex,
      database.documentBookmarks,
      database.noteSections,
      database.noteEntries,
      database.noteComments,
      database.noteHighlights,
      database.formulaEntries,
      database.questions,
      database.questionReports,
      database.exams,
      database.examTemplates,
      database.examAttempts,
      database.flashcardDecks,
      database.flashcards,
      database.flashcardReviews,
      database.studyTasks,
    ],
    async () => {
      await Promise.all([
        database.subjects.clear(),
        database.documents.clear(),
        database.documentFiles.clear(),
        database.documentContents.clear(),
        database.settings.clear(),
        database.activity.clear(),
        database.documentStructures.clear(),
        database.documentSections.clear(),
        database.documentItems.clear(),
        database.documentSearchIndex.clear(),
        database.documentBookmarks.clear(),
        database.noteSections.clear(),
        database.noteEntries.clear(),
        database.noteComments.clear(),
        database.noteHighlights.clear(),
        database.formulaEntries.clear(),
        database.questions.clear(),
        database.questionReports.clear(),
        database.exams.clear(),
        database.examTemplates.clear(),
        database.examAttempts.clear(),
        database.flashcardDecks.clear(),
        database.flashcards.clear(),
        database.flashcardReviews.clear(),
        database.studyTasks.clear(),
      ]);
    },
  );

  try {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  } catch {
    /* localStorage may be unavailable */
  }
}
