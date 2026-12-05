/** Shared types for the deterministic processing pipeline (worker-safe). */

import type { DocumentMeta, ProcessingWarning } from '@/types';

export type AnalysisStage = 'reading' | 'extracting' | 'structuring' | 'classifying' | 'indexing';

export interface AnalysisProgress {
  stage: AnalysisStage;
  current: number;
  total: number;
}

export interface DraftBlock {
  type: 'heading' | 'paragraph' | 'list' | 'table' | 'text' | 'code';
  text: string;
  level?: number;
  page?: number;
  ordered?: boolean;
  items?: string[];
  table?: { rows: string[][]; hasHeader: boolean };
}

export interface RawDocument {
  title?: string;
  pageCount?: number;
  blocks: DraftBlock[];
  warnings: ProcessingWarning[];
  engine: string;
}

export interface AnalyzeOptions {
  onProgress?: (progress: AnalysisProgress) => void;
}

export interface AnalyzeInput {
  meta: DocumentMeta;
  blob: Blob;
}

export { firstHeadingText } from './structure-utils';
