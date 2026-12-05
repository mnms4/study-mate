import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * jsdom's Blob is not structured-cloneable, so it cannot round-trip through
 * fake-indexeddb. Node's Blob/File implementations are, and behave the same for
 * the APIs this project uses (text, arrayBuffer, slice, size).
 */
Object.defineProperty(globalThis, 'Blob', {
  value: NodeBlob,
  writable: true,
  configurable: true,
});
Object.defineProperty(globalThis, 'File', {
  value: NodeFile,
  writable: true,
  configurable: true,
});

afterEach(() => {
  cleanup();
});
