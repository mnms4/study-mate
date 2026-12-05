import { useLiveQuery } from 'dexie-react-hooks';
import { getDatabase } from '@/services/storage/database';
import type { ActivityEntry, DocumentMeta, Subject } from '@/types';

export interface LibrarySnapshot {
  subjects: Subject[];
  documents: DocumentMeta[];
  activity: ActivityEntry[];
}

/** One live query for everything the dashboard and library need. */
export function useLibrarySnapshot(): LibrarySnapshot | undefined {
  return useLiveQuery(async () => {
    const database = getDatabase();
    const [subjects, documents, activity] = await Promise.all([
      database.subjects.toArray(),
      database.documents.toArray(),
      database.activity.orderBy('at').reverse().limit(25).toArray(),
    ]);
    return { subjects, documents, activity };
  }, []);
}

export type SubjectDetail =
  | { status: 'found'; subject: Subject; documents: DocumentMeta[] }
  | { status: 'missing' };

export function useSubjectDetail(subjectId: string | undefined): SubjectDetail | undefined {
  return useLiveQuery(async () => {
    if (!subjectId) return { status: 'missing' as const };
    const database = getDatabase();
    const subject = await database.subjects.get(subjectId);
    if (!subject) return { status: 'missing' as const };
    const documents = await database.documents.where('subjectId').equals(subjectId).toArray();
    return { status: 'found' as const, subject, documents };
  }, [subjectId]);
}

export type DocumentDetail =
  | { status: 'found'; document: DocumentMeta; subject: Subject | undefined }
  | { status: 'missing' };

export function useDocumentDetail(documentId: string | undefined): DocumentDetail | undefined {
  return useLiveQuery(async () => {
    if (!documentId) return { status: 'missing' as const };
    const database = getDatabase();
    const document = await database.documents.get(documentId);
    if (!document) return { status: 'missing' as const };
    const subject = await database.subjects.get(document.subjectId);
    return { status: 'found' as const, document, subject };
  }, [documentId]);
}

export function useSubjectOptions(): Subject[] | undefined {
  return useLiveQuery(async () => getDatabase().subjects.toArray(), []);
}
