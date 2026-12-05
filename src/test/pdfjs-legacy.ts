import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as legacyPdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * PDF.js's browser build expects a browser worker. Under Vitest/Node the
 * legacy build is the supported entry point; tests inject it in place of the
 * production client so the real PDF parser still runs.
 */
const require = createRequire(import.meta.url);
legacyPdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
  require.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
).href;

export { legacyPdfjs };
