import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

/**
 * PDF.js renders locally: the worker is bundled with the app and no document
 * bytes are ever sent anywhere. The worker URL is produced by Vite as an asset.
 */
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjsLib };
