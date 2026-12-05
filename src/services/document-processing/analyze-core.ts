import type {
  DocumentMeta,
  DocumentStructure,
  ExtractedItem,
  ProcessingWarning,
  SearchIndexEntry,
  StudySection,
} from '@/types';
import { readableError } from '@/utils/files';
import { assembleDocument } from './assemble';
import { classifySections } from './classify';
import { buildSearchIndex } from './search-index';
import { dedupeWarnings } from './structure-utils';
import type { RawDocument } from './types';

export interface AnalysisResult {
  structure: DocumentStructure;
  sections: StudySection[];
  items: ExtractedItem[];
  indexEntries: SearchIndexEntry[];
}

/** Combines structure, classification and index into the persisted result. */
export function buildAnalysis(
  meta: DocumentMeta,
  raw: RawDocument,
  fingerprint: string,
  startedAt: number,
): AnalysisResult {
  const assembled = assembleDocument(raw, meta);
  const classification = classifySections(assembled.sections, meta.id, meta.subjectId);
  const index = buildSearchIndex(meta, assembled.sections);

  const warnings: ProcessingWarning[] = [...assembled.warnings];
  if (classification.truncated) warnings.push({ code: 'items-truncated' });
  if (index.truncated) warnings.push({ code: 'index-truncated' });
  if (assembled.blockCount === 0) warnings.push({ code: 'no-text' });

  const structure: DocumentStructure = {
    documentId: meta.id,
    subjectId: meta.subjectId,
    title: assembled.title,
    fingerprint,
    status: assembled.blockCount === 0 ? 'empty' : 'ready',
    kind: meta.kind,
    sectionCount: assembled.sections.length,
    blockCount: assembled.blockCount,
    itemCount: classification.items.length,
    wordCount: assembled.wordCount,
    warnings: dedupeWarnings(warnings),
    engine: raw.engine,
    processedAt: Date.now(),
    durationMs: Date.now() - startedAt,
  };
  if (raw.pageCount !== undefined) structure.pageCount = raw.pageCount;

  return {
    structure,
    sections: assembled.sections,
    items: classification.items,
    indexEntries: index.entries,
  };
}

export function failedStructure(
  meta: DocumentMeta,
  fingerprint: string,
  error: unknown,
  engine: string,
  status: DocumentStructure['status'] = 'error',
): AnalysisResult {
  return {
    structure: {
      documentId: meta.id,
      subjectId: meta.subjectId,
      title: meta.name,
      fingerprint,
      status,
      kind: meta.kind,
      sectionCount: 0,
      blockCount: 0,
      itemCount: 0,
      wordCount: 0,
      warnings: [],
      error: readableError(error),
      engine,
      processedAt: Date.now(),
    },
    sections: [],
    items: [],
    indexEntries: [],
  };
}
