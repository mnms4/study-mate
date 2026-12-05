import type { DocumentMeta } from '@/types';
import type { AnalysisResult } from './analyze-core';
import type { AnalysisProgress } from './types';

export interface AnalyzeWorkerRequest {
  type: 'analyze';
  meta: DocumentMeta;
  blob: Blob;
  fingerprint: string;
}

export type AnalyzeWorkerResponse =
  | { type: 'progress'; progress: AnalysisProgress }
  | { type: 'done'; result: AnalysisResult }
  | { type: 'error'; message: string };
