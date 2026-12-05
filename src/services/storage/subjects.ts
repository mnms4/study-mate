import type { Subject } from '@/types';
import { newId } from '@/utils/id';
import { getDatabase, type StudyMateDatabase } from './database';
import { logActivity } from './activity';
import {
  SUBJECT_CODE_MAX,
  SUBJECT_DESCRIPTION_MAX,
  SUBJECT_NAME_MAX,
  ValidationError,
} from './errors';

export interface SubjectInput {
  name: string;
  description?: string;
  courseCode?: string;
}

function normalizeInput(input: SubjectInput): SubjectInput {
  const name = input.name.trim();
  if (name.length === 0) throw new ValidationError('name-required');
  if (name.length > SUBJECT_NAME_MAX) throw new ValidationError('name-too-long');

  const description = input.description?.trim() ?? '';
  if (description.length > SUBJECT_DESCRIPTION_MAX) {
    throw new ValidationError('description-too-long');
  }
  const courseCode = input.courseCode?.trim() ?? '';
  if (courseCode.length > SUBJECT_CODE_MAX) throw new ValidationError('course-code-too-long');

  const normalized: SubjectInput = { name };
  if (description) normalized.description = description;
  if (courseCode) normalized.courseCode = courseCode;
  return normalized;
}

export async function createSubject(
  input: SubjectInput,
  database: StudyMateDatabase = getDatabase(),
): Promise<Subject> {
  const normalized = normalizeInput(input);
  const now = Date.now();
  const subject: Subject = {
    id: newId(),
    name: normalized.name,
    createdAt: now,
    updatedAt: now,
  };
  if (normalized.description) subject.description = normalized.description;
  if (normalized.courseCode) subject.courseCode = normalized.courseCode;

  await database.subjects.add(subject);
  await logActivity(
    { type: 'subject.created', subjectId: subject.id, subjectName: subject.name },
    database,
  );
  return subject;
}

export async function updateSubject(
  id: string,
  input: SubjectInput,
  database: StudyMateDatabase = getDatabase(),
): Promise<Subject> {
  const existing = await database.subjects.get(id);
  if (!existing) throw new ValidationError('subject-missing');

  const normalized = normalizeInput(input);
  const updated: Subject = {
    ...existing,
    name: normalized.name,
    updatedAt: Date.now(),
  };
  if (normalized.description) updated.description = normalized.description;
  else delete updated.description;
  if (normalized.courseCode) updated.courseCode = normalized.courseCode;
  else delete updated.courseCode;

  await database.subjects.put(updated);
  return updated;
}

/**
 * Deletion policy: removing a subject also removes every document inside it,
 * including original files and extracted text. The UI must confirm this
 * explicitly before calling this function.
 */
export async function deleteSubject(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<{ deletedDocuments: number }> {
  const subject = await database.subjects.get(id);
  const documentIds = await database.documents.where('subjectId').equals(id).primaryKeys();

  await database.transaction(
    'rw',
    [
      database.subjects,
      database.documents,
      database.documentFiles,
      database.documentContents,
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
      database.studyTasks,
    ],
    async () => {
      await database.documentFiles.bulkDelete(documentIds);
      await database.documentContents.bulkDelete(documentIds);
      await database.documentStructures.bulkDelete(documentIds);
      await database.documentSections.where('subjectId').equals(id).delete();
      await database.documentItems.where('subjectId').equals(id).delete();
      await database.documentSearchIndex.where('subjectId').equals(id).delete();
      await database.documentBookmarks.where('subjectId').equals(id).delete();
      await database.noteSections.where('subjectId').equals(id).delete();
      await database.noteEntries.where('subjectId').equals(id).delete();
      if (documentIds.length > 0) {
        await database.noteComments.where('documentId').anyOf(documentIds).delete();
        await database.noteHighlights.where('documentId').anyOf(documentIds).delete();
      }
      await database.formulaEntries.where('subjectId').equals(id).delete();
      await database.questions.where('subjectId').equals(id).delete();
      await database.studyTasks.where('subjectId').equals(id).delete();
      if (documentIds.length > 0) {
        await database.questionReports.where('documentId').anyOf(documentIds).delete();
      }
      await database.documents.bulkDelete(documentIds);
      await database.subjects.delete(id);
      await database.activity.where('subjectId').equals(id).delete();
      if (subject) {
        await logActivity(
          {
            type: 'subject.deleted',
            subjectName: subject.name,
          },
          database,
        );
      }
    },
  );

  return { deletedDocuments: documentIds.length };
}

export async function touchSubjectAccess(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const subject = await database.subjects.get(id);
  if (!subject) return;
  await database.subjects.update(id, { lastAccessedAt: Date.now() });
  await logActivity(
    { type: 'subject.viewed', subjectId: id, subjectName: subject.name },
    database,
  );
}

export async function getSubject(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Subject | undefined> {
  return database.subjects.get(id);
}

export async function listSubjects(
  database: StudyMateDatabase = getDatabase(),
): Promise<Subject[]> {
  return database.subjects.toArray();
}
