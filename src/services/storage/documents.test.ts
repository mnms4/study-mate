import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudyMateDatabase } from './database';
import { createSubject } from './subjects';
import {
  addDocuments,
  deleteDocument,
  ensureDocumentContent,
  getDocumentBlob,
  MAX_DOCUMENT_BYTES,
  renameDocument,
} from './documents';
import { createTestDatabase } from '@/test/database';

let database: StudyMateDatabase;
let subjectId: string;

beforeEach(async () => {
  database = createTestDatabase();
  const subject = await createSubject({ name: 'Cell Biology' }, database);
  subjectId = subject.id;
});

afterEach(async () => {
  await database.delete();
});

describe('document upload', () => {
  it('stores metadata separately from the original file', async () => {
    const file = new File(['hello local storage'], 'Lecture 1.txt', { type: 'text/plain' });
    const result = await addDocuments(subjectId, [file], database);

    expect(result.failed).toHaveLength(0);
    expect(result.added).toHaveLength(1);
    const document = result.added[0]!;
    expect(document.name).toBe('Lecture 1');
    expect(document.fileName).toBe('Lecture 1.txt');
    expect(document.kind).toBe('txt');
    expect(document.size).toBe(file.size);

    const stored = await database.documents.get(document.id);
    expect(stored).toBeDefined();
    expect('blob' in (stored as object)).toBe(false);

    const blob = await getDocumentBlob(document.id, database);
    expect(blob).toBeInstanceOf(Blob);
    expect(await blob?.text()).toBe('hello local storage');
  });

  it('accepts unsupported formats but marks them clearly', async () => {
    const result = await addDocuments(
      subjectId,
      [new File(['zip bytes'], 'archive.zip', { type: 'application/zip' })],
      database,
    );

    expect(result.added[0]?.kind).toBe('unsupported');
    expect(await getDocumentBlob(result.added[0]!.id, database)).toBeDefined();
  });

  it('skips empty and oversized files', async () => {
    const oversized = {
      name: 'huge.pdf',
      size: MAX_DOCUMENT_BYTES + 1,
      type: 'application/pdf',
    } as File;

    const result = await addDocuments(
      subjectId,
      [new File([], 'empty.txt', { type: 'text/plain' }), oversized],
      database,
    );

    expect(result.added).toHaveLength(0);
    expect(result.failed.map((failure) => failure.reason)).toEqual(['empty', 'too-large']);
    expect(await database.documents.count()).toBe(0);
  });

  it('rejects uploads for a subject that does not exist', async () => {
    await expect(
      addDocuments('missing-subject', [new File(['x'], 'x.txt')], database),
    ).rejects.toMatchObject({ code: 'subject-missing' });
  });
});

describe('document management', () => {
  it('renames a document without touching the original file name', async () => {
    const { added } = await addDocuments(
      subjectId,
      [new File(['notes'], 'week-1.txt', { type: 'text/plain' })],
      database,
    );
    const document = added[0]!;

    const renamed = await renameDocument(document.id, '  Week 1 — Introduction  ', database);

    expect(renamed.name).toBe('Week 1 — Introduction');
    expect(renamed.fileName).toBe('week-1.txt');
    expect(await getDocumentBlob(document.id, database)).toBeDefined();
  });

  it('caches extracted text and removes it when the document is deleted', async () => {
    const { added } = await addDocuments(
      subjectId,
      [new File(['First paragraph.\nSecond paragraph.'], 'notes.md', { type: 'text/markdown' })],
      database,
    );
    const document = added[0]!;

    const content = await ensureDocumentContent(document.id, database);
    expect(content.status).toBe('ready');
    expect(content.text).toContain('Second paragraph');

    const cached = await ensureDocumentContent(document.id, database);
    expect(cached.extractedAt).toBe(content.extractedAt);
    expect(await database.documentContents.count()).toBe(1);

    await deleteDocument(document.id, database);

    expect(await database.documents.count()).toBe(0);
    expect(await database.documentFiles.count()).toBe(0);
    expect(await database.documentContents.count()).toBe(0);
  });
});
