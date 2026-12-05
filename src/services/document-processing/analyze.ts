import type { DocumentMeta } from '@/types';
import { buildAnalysis, failedStructure, type AnalysisResult } from './analyze-core';
import { buildMarkdownStructure } from './markdown-structure';
import { buildTextStructure } from './text-structure';
import type { AnalyzeOptions, RawDocument } from './types';
import type { AnalyzeWorkerRequest, AnalyzeWorkerResponse } from './worker-protocol';

export interface AnalyzeDocumentInput {
  meta: DocumentMeta;
  blob: Blob;
  fingerprint?: string;
}

/** Bump when extraction rules change so cached analyses are invalidated. */
export const ANALYSIS_VERSION = 'intelligence-v1';

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Stable content fingerprint (SHA-256 when available). The original file never
 * changes after upload, so an unchanged fingerprint means the cached analysis is
 * still valid and the document does not need processing again.
 */
export async function documentFingerprint(meta: DocumentMeta, blob: Blob): Promise<string> {
  const fallback = `${ANALYSIS_VERSION}:${meta.kind}:${meta.size}:${meta.fileName}`;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return fallback;
  try {
    const digest = await subtle.digest('SHA-256', await blob.arrayBuffer());
    return `${ANALYSIS_VERSION}:${meta.kind}:${meta.size}:${toHex(digest)}`;
  } catch {
    return fallback;
  }
}

async function buildRawDocument(
  meta: DocumentMeta,
  blob: Blob,
  options: AnalyzeOptions,
): Promise<RawDocument> {
  options.onProgress?.({ stage: 'extracting', current: 0, total: 1 });
  switch (meta.kind) {
    case 'pdf': {
      const { buildPdfStructure } = await import('./pdf-structure');
      return buildPdfStructure(blob, meta.name, (progress) => options.onProgress?.(progress));
    }
    case 'md':
      return buildMarkdownStructure(await blob.text(), meta.name);
    case 'txt':
      return buildTextStructure(await blob.text(), meta.name);
    case 'docx': {
      const { buildDocxStructure } = await import('./docx-structure');
      return buildDocxStructure(blob, meta.name);
    }
    case 'pptx': {
      const { buildPptxStructure } = await import('./pptx-structure');
      return buildPptxStructure(blob, meta.name);
    }
    default:
      throw new Error('Unsupported document format.');
  }
}

/**
 * Runs DOCX/PPTX parsing in a module Web Worker so the UI stays responsive.
 * Returns null when workers are unavailable (older browsers, jsdom tests) or
 * the worker fails, which falls back to the same pipeline on the main thread.
 */
async function analyzeInWorker(
  meta: DocumentMeta,
  blob: Blob,
  fingerprint: string,
  options: AnalyzeOptions,
): Promise<AnalysisResult | null> {
  if (typeof Worker === 'undefined') return null;

  let worker: Worker;
  try {
    worker = new Worker(new URL('./document.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }

  try {
    return await new Promise<AnalysisResult>((resolve, reject) => {
      const finish = () => worker.terminate();
      worker.onmessage = (event: MessageEvent<AnalyzeWorkerResponse>) => {
        const message = event.data;
        if (message.type === 'progress') {
          options.onProgress?.(message.progress);
          return;
        }
        finish();
        if (message.type === 'done') resolve(message.result);
        else reject(new Error(message.message));
      };
      worker.onerror = (event) => {
        finish();
        reject(new Error(event.message || 'Document worker failed.'));
      };
      const request: AnalyzeWorkerRequest = { type: 'analyze', meta, blob, fingerprint };
      worker.postMessage(request);
    });
  } catch {
    return null;
  }
}

/**
 * Deterministic analysis entry point. Never throws: failures become an `error`
 * structure so the viewer can explain the problem and keep the original usable.
 */
export async function analyzeDocument(
  input: AnalyzeDocumentInput,
  options: AnalyzeOptions = {},
): Promise<AnalysisResult> {
  const startedAt = Date.now();
  const { meta, blob } = input;
  const fingerprint = input.fingerprint ?? (await documentFingerprint(meta, blob));

  if (meta.kind === 'unsupported') {
    return failedStructure(meta, fingerprint, 'Unsupported document format.', 'none', 'unsupported');
  }

  try {
    // PDF.js already uses its own worker; every other format is parsed in the
    // module worker so large documents never block the interface.
    if (meta.kind !== 'pdf') {
      const fromWorker = await analyzeInWorker(meta, blob, fingerprint, options);
      if (fromWorker) return fromWorker;
    }
    const raw = await buildRawDocument(meta, blob, options);
    return buildAnalysis(meta, raw, fingerprint, startedAt);
  } catch (error) {
    return failedStructure(meta, fingerprint, error, 'none');
  }
}
