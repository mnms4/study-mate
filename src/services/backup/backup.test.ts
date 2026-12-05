import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudyMateDatabase } from '@/services/storage/database';
import { addDocuments, ensureDocumentContent } from '@/services/storage/documents';
import { persistPreferences } from '@/services/storage/preferences';
import { createSubject } from '@/services/storage/subjects';
import { createTestDatabase } from '@/test/database';
import { createBackup } from './export-backup';
import { BACKUP_APP_ID, BACKUP_FORMAT_VERSION } from './format';
import {
  BackupError,
  readBackupArchive,
  restoreBackup,
  type RestoreMode,
} from './import-backup';

async function makeArchive(files: Record<string, string>): Promise<Blob> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) zip.file(path, content);
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new Blob([new Uint8Array(bytes)], { type: 'application/zip' });
}

const validManifest = {
  app: BACKUP_APP_ID,
  formatVersion: BACKUP_FORMAT_VERSION,
  exportedAt: new Date('2026-01-02T03:04:05.000Z').toISOString(),
  preferences: { theme: 'dark', language: 'ar' },
  counts: { subjects: 0, documents: 0, files: 0 },
};

let source: StudyMateDatabase;
let target: StudyMateDatabase;

beforeEach(() => {
  source = createTestDatabase();
  target = createTestDatabase();
});

afterEach(async () => {
  await source.delete();
  await target.delete();
});

describe('backup export and import', () => {
  it('round-trips subjects, documents, binaries and extracted text', async () => {
    const subject = await createSubject(
      { name: 'Biochemistry', courseCode: 'BIO 210' },
      source,
    );
    const { added } = await addDocuments(
      subject.id,
      [new File(['Enzyme kinetics notes'], 'enzymes.txt', { type: 'text/plain' })],
      source,
    );
    const documentId = added[0]!.id;
    await ensureDocumentContent(documentId, source);

    const backup = await createBackup(source);
    expect(backup.manifest.counts).toMatchObject({ subjects: 1, documents: 1, files: 1 });
    expect(backup.fileName.endsWith('.smbak')).toBe(true);

    const parsed = await readBackupArchive(backup.blob);
    expect(parsed.subjects).toHaveLength(1);
    expect(parsed.documents).toHaveLength(1);
    expect(parsed.documents[0]?.blob).toBeInstanceOf(Blob);
    expect(await parsed.documents[0]?.blob?.text()).toBe('Enzyme kinetics notes');
    expect(parsed.contents[0]?.text).toContain('Enzyme kinetics');

    const summary = await restoreBackup(parsed, 'merge', target);
    expect(summary.subjectsAdded).toBe(1);
    expect(summary.documentsAdded).toBe(1);

    const restoredSubject = await target.subjects.get(subject.id);
    expect(restoredSubject?.name).toBe('Biochemistry');
    const restoredBlob = await target.documentFiles.get(documentId);
    expect(await restoredBlob?.blob.text()).toBe('Enzyme kinetics notes');
    expect(await target.documentContents.count()).toBe(1);
  });

  it('preserves existing data when merging and skips duplicates', async () => {
    const existing = await createSubject({ name: 'Existing course' }, target);
    const imported = await createSubject({ name: 'Imported course' }, source);
    const backup = await createBackup(source);

    const parsed = await readBackupArchive(backup.blob);
    const summary = await restoreBackup(parsed, 'merge', target);

    expect(summary.subjectsAdded).toBe(1);
    expect(await target.subjects.count()).toBe(2);
    expect(await target.subjects.get(existing.id)).toBeDefined();
    expect(await target.subjects.get(imported.id)).toBeDefined();

    const second = await restoreBackup(parsed, 'merge', target);
    expect(second.subjectsAdded).toBe(0);
    expect(second.subjectsSkipped).toBe(1);
    expect(await target.subjects.count()).toBe(2);
  });

  it('only removes existing data in replace mode', async () => {
    const existing = await createSubject({ name: 'Will be replaced' }, target);
    await createSubject({ name: 'Imported course' }, source);
    await persistPreferences({ theme: 'dark', language: 'ar' }, source);
    const parsed = await readBackupArchive((await createBackup(source)).blob);

    const mode: RestoreMode = 'replace';
    await restoreBackup(parsed, mode, target);

    expect(await target.subjects.get(existing.id)).toBeUndefined();
    expect(await target.subjects.count()).toBe(1);
    const preferences = await target.settings.toArray();
    expect(preferences.find((record) => record.key === 'theme')?.value).toBe('dark');
    expect(preferences.find((record) => record.key === 'language')?.value).toBe('ar');
  });

  it('restores original file bytes exactly', async () => {
    const subject = await createSubject({ name: 'Binary test' }, source);
    const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
    await addDocuments(
      subject.id,
      [new File([bytes], 'syllabus.pdf', { type: 'application/pdf' })],
      source,
    );

    const parsed = await readBackupArchive((await createBackup(source)).blob);
    await restoreBackup(parsed, 'merge', target);

    const documents = await target.documents.toArray();
    const record = await target.documentFiles.get(documents[0]!.id);
    const restored = new Uint8Array(await record!.blob.arrayBuffer());
    expect(Array.from(restored)).toEqual(Array.from(bytes));
  });
});

describe('backup validation', () => {
  it('rejects files that are not archives', async () => {
    await expect(readBackupArchive(new Blob(['not a zip']))).rejects.toMatchObject({
      code: 'unreadable',
    });
  });

  it('rejects archives without a valid manifest', async () => {
    const archive = await makeArchive({
      'subjects.json': '[]',
      'documents.json': '[]',
    });
    await expect(readBackupArchive(archive)).rejects.toBeInstanceOf(BackupError);
  });

  it('rejects archives from another application', async () => {
    const archive = await makeArchive({
      'manifest.json': JSON.stringify({ ...validManifest, app: 'someone-else' }),
      'subjects.json': '[]',
      'documents.json': '[]',
    });
    await expect(readBackupArchive(archive)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('rejects incompatible backup versions', async () => {
    const archive = await makeArchive({
      'manifest.json': JSON.stringify({ ...validManifest, formatVersion: 99 }),
      'subjects.json': '[]',
      'documents.json': '[]',
    });
    await expect(readBackupArchive(archive)).rejects.toMatchObject({
      code: 'version',
      version: 99,
    });
  });

  it('reports backups that contain no library data', async () => {
    const archive = await makeArchive({
      'manifest.json': JSON.stringify(validManifest),
      'subjects.json': '[]',
      'documents.json': '[]',
    });
    await expect(readBackupArchive(archive)).rejects.toMatchObject({ code: 'empty' });
  });

  it('ignores malformed records instead of failing the whole file', async () => {
    const archive = await makeArchive({
      'manifest.json': JSON.stringify(validManifest),
      'subjects.json': JSON.stringify([
        { id: 'valid', name: 'Valid subject', createdAt: 1, updatedAt: 2 },
        { id: 'broken' },
        null,
        'text',
      ]),
      'documents.json': JSON.stringify([{ meta: { id: 'x' } }, 42]),
    });
    const parsed = await readBackupArchive(archive);
    expect(parsed.subjects).toHaveLength(1);
    expect(parsed.documents).toHaveLength(0);
  });
});
