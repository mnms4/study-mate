import type {
  DocumentBookmark,
  ExtractedItem,
  SearchIndexEntry,
  StudySection,
  DocumentStructure,
} from '@/types';
import type { StudyMateDatabase } from './database';
import { getDatabase } from './database';

/**
 * Cached document intelligence, keyed by document id. Derived sections, items
 * and index entries are rebuilt as one unit, so a failed re-analysis never
 * leaves mismatched parts behind.
 */
export async function listDocumentSections(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<StudySection[]> {
  const sections = await database.documentSections.where('documentId').equals(documentId).toArray();
  return sections.sort((a, b) => a.index - b.index);
}

export async function listDocumentItems(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<ExtractedItem[]> {
  return database.documentItems.where('documentId').equals(documentId).toArray();
}

export async function listDocumentBookmarks(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentBookmark[]> {
  const bookmarks = await database.documentBookmarks
    .where('documentId')
    .equals(documentId)
    .toArray();
  return bookmarks.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteDocumentAnalysis(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.documentStructures,
      database.documentSections,
      database.documentItems,
      database.documentSearchIndex,
      database.documentBookmarks,
    ],
    async () => {
      await database.documentStructures.delete(documentId);
      await database.documentSections.where('documentId').equals(documentId).delete();
      await database.documentItems.where('documentId').equals(documentId).delete();
      await database.documentSearchIndex.where('documentId').equals(documentId).delete();
      await database.documentBookmarks.where('documentId').equals(documentId).delete();
    },
  );
}

export async function saveAnalysisResult(
  result: {
    structure: DocumentStructure;
    sections: StudySection[];
    items: ExtractedItem[];
    indexEntries: SearchIndexEntry[];
  },
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const { structure, sections, items, indexEntries } = result;
  await database.transaction(
    'rw',
    [
      database.documentStructures,
      database.documentSections,
      database.documentItems,
      database.documentSearchIndex,
    ],
    async () => {
      await database.documentSections.where('documentId').equals(structure.documentId).delete();
      await database.documentItems.where('documentId').equals(structure.documentId).delete();
      await database.documentSearchIndex.where('documentId').equals(structure.documentId).delete();
      await database.documentStructures.put(structure);
      if (sections.length > 0) await database.documentSections.bulkPut(sections);
      if (items.length > 0) await database.documentItems.bulkPut(items);
      if (indexEntries.length > 0) await database.documentSearchIndex.bulkPut(indexEntries);
    },
  );
}
