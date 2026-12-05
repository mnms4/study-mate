import type { DocumentStructure } from '@/types';
import { analyzeDocument, documentFingerprint } from '@/services/document-processing/analyze';
import { failedStructure } from '@/services/document-processing/analyze-core';
import type { AnalysisProgress } from '@/services/document-processing/types';
import { readableError } from '@/utils/files';
import type { StudyMateDatabase } from './database';
import { getDatabase } from './database';
import { saveAnalysisResult } from './intelligence';

/** In-flight analyses, so double-clicks cannot process the same file twice. */
const inFlight = new Map<string, Promise<DocumentStructure>>();

export interface AnalysisCallbacks {
  onProgress?: (progress: AnalysisProgress) => void;
}

async function runAnalysis(
  documentId: string,
  force: boolean,
  database: StudyMateDatabase,
  callbacks: AnalysisCallbacks,
): Promise<DocumentStructure> {
  const meta = await database.documents.get(documentId);
  if (!meta) throw new Error('Document not found in the local library.');

  const file = await database.documentFiles.get(documentId);
  if (!file) {
    const result = failedStructure(
      meta,
      '',
      new Error('Original file is missing from local storage.'),
      'none',
    );
    await saveAnalysisResult(result, database);
    return result.structure;
  }

  const fingerprint = await documentFingerprint(meta, file.blob);
  const cached = await database.documentStructures.get(documentId);
  if (!force && cached && cached.fingerprint === fingerprint && cached.status !== 'error') {
    return cached;
  }

  const result = await analyzeDocument(
    { meta, blob: file.blob, fingerprint },
    { onProgress: callbacks.onProgress },
  );
  await saveAnalysisResult(result, database);
  return result.structure;
}

/**
 * Analyzes a stored document and persists sections, items and the search index.
 * Concurrent calls for one document share the same promise; an unchanged file
 * reuses its cached structure.
 */
export async function analyzeStoredDocument(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
  options: AnalysisCallbacks & { force?: boolean } = {},
): Promise<DocumentStructure> {
  const existing = inFlight.get(documentId);
  if (existing) return existing;

  const promise = runAnalysis(documentId, options.force ?? false, database, options);
  inFlight.set(documentId, promise);
  try {
    return await promise;
  } catch (error) {
    const meta = await database.documents.get(documentId);
    if (!meta) throw error;
    const failed = failedStructure(meta, '', readableError(error), 'none');
    try {
      await saveAnalysisResult(failed, database);
    } catch {
      // The caller still gets the failure structure even if caching failed.
    }
    return failed.structure;
  } finally {
    inFlight.delete(documentId);
  }
}

/** Returns cached intelligence, running analysis only when it is missing. */
export async function ensureDocumentStructure(
  documentId: string,
  database: StudyMateDatabase = getDatabase(),
  options: AnalysisCallbacks = {},
): Promise<DocumentStructure> {
  const cached = await database.documentStructures.get(documentId);
  if (cached) return cached;
  return analyzeStoredDocument(documentId, database, options);
}
