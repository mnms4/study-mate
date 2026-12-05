import type { DocumentBookmark, StudySection } from '@/types';
import { newId } from '@/utils/id';
import type { StudyMateDatabase } from './database';
import { getDatabase } from './database';

export async function toggleBookmark(
  section: StudySection,
  database: StudyMateDatabase = getDatabase(),
): Promise<boolean> {
  const existing = await database.documentBookmarks
    .where('[documentId+sectionId]')
    .equals([section.documentId, section.id])
    .first();

  if (existing) {
    await database.documentBookmarks.delete(existing.id);
    return false;
  }

  const bookmark: DocumentBookmark = {
    id: newId(),
    documentId: section.documentId,
    subjectId: section.subjectId,
    sectionId: section.id,
    sectionIndex: section.index,
    sectionTitle: section.title,
    text: section.text.slice(0, 280),
    createdAt: Date.now(),
  };
  if (section.page !== undefined) bookmark.page = section.page;
  await database.documentBookmarks.put(bookmark);
  return true;
}

export async function removeBookmark(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.documentBookmarks.delete(id);
}

export async function listBookmarksForSubject(
  subjectId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentBookmark[]> {
  return database.documentBookmarks.where('subjectId').equals(subjectId).toArray();
}
