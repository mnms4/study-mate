import type { AddDocumentsResult, DocumentMeta, DocumentContent } from '@/types';
import { detectDocumentKind, documentDisplayName, guessMimeType } from '@/services/document-processing/kinds';
import { extractDocumentContent } from '@/services/document-processing/extract';
import { isQuotaExceededError, readableError } from '@/utils/files';
import { newId } from '@/utils/id';
import { getDatabase, type StudyMateDatabase } from './database';
import { logActivity } from './activity';
import { DOCUMENT_NAME_MAX, ValidationError } from './errors';

export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

function buildDocumentMeta(subjectId: string, file: File, now: number): DocumentMeta {
  const kind = detectDocumentKind(file.name, file.type);
  const mimeType = file.type || guessMimeType(kind);
  return {
    id: newId(),
    subjectId,
    name: documentDisplayName(file.name),
    fileName: file.name,
    mimeType,
    kind,
    size: file.size,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Stores uploaded files locally: metadata in `documents`, the untouched binary
 * in `documentFiles`. Text extraction is lazy, so uploading never depends on a
 * successful parse. Unsupported formats are kept (downloadable) and flagged.
 */
export async function addDocuments(
  subjectId: string,
  files: readonly File[],
  database: StudyMateDatabase = getDatabase(),
): Promise<AddDocumentsResult> {
  const subject = await database.subjects.get(subjectId);
  if (!subject) throw new ValidationError('subject-missing');

  const added: DocumentMeta[] = [];
  const failed: AddDocumentsResult['failed'] = [];

  for (const file of files) {
    if (file.size === 0) {
      failed.push({ fileName: file.name, reason: 'empty' });
      continue;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      failed.push({ fileName: file.name, reason: 'too-large' });
      continue;
    }

    const now = Date.now();
    const meta = buildDocumentMeta(subjectId, file, now);

    try {
      await database.transaction(
        'rw',
        [database.documents, database.documentFiles],
        async () => {
          await database.documents.add(meta);
          await database.documentFiles.add({ documentId: meta.id, blob: file });
        },
      );
      added.push(meta);
    } catch (error) {
      failed.push({
        fileName: file.name,
        reason: isQuotaExceededError(error) ? 'quota' : 'failed',
        detail: readableError(error),
      });
      if (isQuotaExceededError(error)) break;
    }
  }

  if (added.length > 0) {
    await logActivity(
      {
        type: 'document.added',
        subjectId,
        subjectName: subject.name,
        documentId: added[0]?.id,
        documentName:
          added.length === 1 ? added[0]?.name : `${added.length} documents`,
      },
      database,
    );
  }

  return { added, failed };
}

export async function getDocument(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentMeta | undefined> {
  return database.documents.get(id);
}

export async function listDocuments(
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentMeta[]> {
  return database.documents.toArray();
}

export async function listDocumentsForSubject(
  subjectId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentMeta[]> {
  return database.documents.where('subjectId').equals(subjectId).toArray();
}

export async function getDocumentBlob(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<Blob | undefined> {
  const record = await database.documentFiles.get(documentId);
  return record?.blob;
}

export async function renameDocument(
  id: string,
  name: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentMeta> {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new ValidationError('document-name-required');
  const existing = await database.documents.get(id);
  if (!existing) throw new ValidationError('document-missing');

  const updated: DocumentMeta = {
    ...existing,
    name: trimmed.slice(0, DOCUMENT_NAME_MAX),
    updatedAt: Date.now(),
  };
  await database.documents.put(updated);
  await logActivity(
    {
      type: 'document.renamed',
      subjectId: updated.subjectId,
      documentId: id,
      documentName: updated.name,
    },
    database,
  );
  return updated;
}

/**
 * Deletes the metadata, the original binary, extracted text, derived analysis,
 * search index entries, bookmarks and all smart notes for one document.
 */
export async function deleteDocument(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const existing = await database.documents.get(id);
  await database.transaction(
    'rw',
    [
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
    ],
    async () => {
      await database.documents.delete(id);
      await database.documentFiles.delete(id);
      await database.documentContents.delete(id);
      await database.documentStructures.delete(id);
      await database.documentSections.where('documentId').equals(id).delete();
      await database.documentItems.where('documentId').equals(id).delete();
      await database.documentSearchIndex.where('documentId').equals(id).delete();
      await database.documentBookmarks.where('documentId').equals(id).delete();
      await database.noteSections.where('documentId').equals(id).delete();
      await database.noteEntries.where('documentId').equals(id).delete();
      await database.noteComments.where('documentId').equals(id).delete();
      await database.noteHighlights.where('documentId').equals(id).delete();
      await database.formulaEntries.where('documentId').equals(id).delete();
      await database.questions.where('documentId').equals(id).delete();
      await database.questionReports.where('documentId').equals(id).delete();
      await database.activity.where('documentId').equals(id).delete();
      if (existing) {
        await logActivity(
          {
            type: 'document.deleted',
            subjectId: existing.subjectId,
            documentName: existing.name,
          },
          database,
        );
      }
    },
  );
}

export async function touchDocumentAccess(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const existing = await database.documents.get(id);
  if (!existing) return;
  const at = Date.now();
  await database.documents.update(id, { lastAccessedAt: at });
  await logActivity(
    {
      type: 'document.viewed',
      subjectId: existing.subjectId,
      documentId: id,
      documentName: existing.name,
    },
    database,
  );
}

const EMPTY_CONTENT = (meta: DocumentMeta, status: DocumentContent['status']): DocumentContent => ({
  documentId: meta.id,
  kind: meta.kind,
  status,
  text: '',
  extractedAt: Date.now(),
  engine: 'none',
});

/**
 * Returns cached extracted text, computing it on first read. Extraction
 * failures are stored as an `error` record so the viewer can explain what
 * happened without losing the original file.
 *
 * This is the text source for the viewer and for any future deterministic
 * analysis (notes, key terms, questions): callers never parse files twice.
 */
export async function ensureDocumentContent(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<DocumentContent> {
  const cached = await database.documentContents.get(documentId);
  if (cached) return cached;

  const meta = await database.documents.get(documentId);
  if (!meta) throw new ValidationError('document-missing');

  const blob = await getDocumentBlob(documentId, database);
  let content: DocumentContent;
  if (!blob) {
    content = { ...EMPTY_CONTENT(meta, 'error'), error: 'Original file is missing from local storage.' };
  } else {
    content = await extractDocumentContent(meta, blob);
  }

  try {
    await database.documentContents.put(content);
  } catch (error) {
    if (isQuotaExceededError(error)) {
      // Keep the extraction usable for this session even if caching fails.
      return content;
    }
    throw error;
  }
  return content;
}

export async function deleteDocumentContent(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.documentContents.delete(documentId);
}
