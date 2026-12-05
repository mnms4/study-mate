import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '@/services/backup/export-backup';
import { readBackupArchive, restoreBackup } from '@/services/backup/import-backup';
import { searchLibrary } from '@/services/search/search';
import { analyzeStoredDocument } from '@/services/storage/analysis';
import { toggleBookmark } from '@/services/storage/bookmarks';
import { createSubject } from '@/services/storage/subjects';
import { addDocuments, deleteDocument } from '@/services/storage/documents';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';
import { listDocumentSections } from '@/services/storage/intelligence';
import { activateTestDatabase, createTestDatabase, disposeTestDatabase } from './database';
import { createTextFile } from './fixtures';

const CONTENT = `Cell Biology
============

Photosynthesis: the process by which plants convert light into chemical energy.
The sample mass is 5 kg.

- Nucleus
- Mitochondria
`;

describe('document intelligence persistence', () => {
  let database: StudyMateDatabase;
  let documentId: string;
  let subjectId: string;

  beforeEach(async () => {
    database = activateTestDatabase(createTestDatabase());
    const subject = await createSubject({ name: 'Biology' }, database);
    subjectId = subject.id;
    const result = await addDocuments(
      subject.id,
      [createTextFile('cells.txt', CONTENT)],
      database,
    );
    const added = result.added[0];
    if (!added) throw new Error('fixture document was not added');
    documentId = added.id;
  });

  afterEach(async () => {
    await disposeTestDatabase(database);
  });

  it('persists sections, items and index entries, then reuses the analysis', async () => {
    const first = await analyzeStoredDocument(documentId, database);
    expect(first.status).toBe('ready');
    expect(first.sectionCount).toBeGreaterThan(0);

    const sections = await listDocumentSections(documentId, database);
    expect(sections.length).toBe(first.sectionCount);
    expect(await database.documentItems.where('documentId').equals(documentId).count()).toBe(
      first.itemCount,
    );
    expect(
      await database.documentSearchIndex.where('documentId').equals(documentId).count(),
    ).toBeGreaterThan(0);

    const second = await analyzeStoredDocument(documentId, database);
    expect(second.processedAt).toBe(first.processedAt);
    expect(second.fingerprint).toBe(first.fingerprint);
  });

  it('finds passages inside a subject and highlights the matching tokens', async () => {
    await analyzeStoredDocument(documentId, database);
    const results = await searchLibrary('photosynthesis', { subjectId }, database);
    expect(results).toHaveLength(1);
    const occurrence = results[0]?.occurrences[0];
    expect(occurrence?.documentId).toBe(documentId);
    expect(occurrence?.sectionTitle.length).toBeGreaterThan(0);
    expect(occurrence?.highlights.length).toBeGreaterThan(0);
    expect(occurrence?.snippet.toLowerCase()).toContain('photosynthesis');
  });

  it('finds Arabic terms after normalization', async () => {
    const arabic = await createSubject({ name: 'أحياء' }, database);
    const result = await addDocuments(
      arabic.id,
      [createTextFile('الخلية.txt', 'الخَلِيَّة هي الوحدة الأساسية للحياة.')],
      database,
    );
    const doc = result.added[0];
    if (!doc) throw new Error('arabic fixture was not added');
    await analyzeStoredDocument(doc.id, database);

    const results = await searchLibrary('خلية', { subjectId: arabic.id }, database);
    expect(results[0]?.occurrences.length).toBeGreaterThan(0);
  });

  it('includes bookmarks in backups and restores them', async () => {
    await analyzeStoredDocument(documentId, database);
    const sections = await listDocumentSections(documentId, database);
    const section = sections[0];
    if (!section) throw new Error('no section to bookmark');
    expect(await toggleBookmark(section, database)).toBe(true);

    const backup = await createBackup(database);
    expect(backup.manifest.formatVersion).toBe(7);
    expect(backup.manifest.counts.bookmarks).toBe(1);

    const parsed = await readBackupArchive(backup.blob);
    expect(parsed.bookmarks).toHaveLength(1);
    expect(parsed.bookmarks[0]?.sectionId).toBe(section.id);

    const restored = createTestDatabase();
    try {
      const summary = await restoreBackup(parsed, 'replace', restored);
      expect(summary.subjectsAdded).toBe(1);
      expect(await restored.documentBookmarks.count()).toBe(1);
    } finally {
      await restored.delete();
    }
  });

  it('removes derived analysis, index entries and bookmarks with the document', async () => {
    await analyzeStoredDocument(documentId, database);
    const sections = await listDocumentSections(documentId, database);
    const section = sections[0];
    if (section) await toggleBookmark(section, database);

    await deleteDocument(documentId, database);

    expect(await database.documentStructures.count()).toBe(0);
    expect(await database.documentSections.count()).toBe(0);
    expect(await database.documentItems.count()).toBe(0);
    expect(await database.documentSearchIndex.count()).toBe(0);
    expect(await database.documentBookmarks.count()).toBe(0);
    expect(await getDatabase().documents.count()).toBe(0);
  });
});
