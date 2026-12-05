import { buildAnalysis } from './analyze-core';
import { buildDocxStructure } from './docx-structure';
import { buildMarkdownStructure } from './markdown-structure';
import { buildPptxStructure } from './pptx-structure';
import { buildTextStructure } from './text-structure';
import type { RawDocument } from './types';
import type { AnalyzeWorkerRequest, AnalyzeWorkerResponse } from './worker-protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent<AnalyzeWorkerRequest>) => void) | null;
  postMessage: (message: AnalyzeWorkerResponse) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  void handle(event.data);
};

async function handle(request: AnalyzeWorkerRequest): Promise<void> {
  const startedAt = Date.now();
  try {
    const { meta, blob, fingerprint } = request;
    const progress = (stage: 'reading' | 'structuring' | 'indexing', current: number, total: number) => {
      scope.postMessage({ type: 'progress', progress: { stage, current, total } });
    };

    progress('reading', 0, 1);
    let raw: RawDocument;
    switch (meta.kind) {
      case 'md':
        raw = buildMarkdownStructure(await blob.text(), meta.name);
        break;
      case 'txt':
        raw = buildTextStructure(await blob.text(), meta.name);
        break;
      case 'docx':
        raw = await buildDocxStructure(blob, meta.name);
        break;
      case 'pptx':
        raw = await buildPptxStructure(blob, meta.name);
        break;
      default:
        throw new Error('Unsupported document format.');
    }

    progress('indexing', 1, 1);
    scope.postMessage({
      type: 'done',
      result: buildAnalysis(meta, raw, fingerprint, startedAt),
    });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
