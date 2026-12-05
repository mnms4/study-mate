import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StudyMateDatabase } from './database';
import { ValidationError } from './errors';
import {
  createSubject,
  deleteSubject,
  listSubjects,
  updateSubject,
} from './subjects';
import { addDocuments, ensureDocumentContent } from './documents';
import { createTestDatabase } from '@/test/database';

let database: StudyMateDatabase;

beforeEach(() => {
  database = createTestDatabase();
});

afterEach(async () => {
  await database.delete();
});

describe('subject management', () => {
  it('creates a subject, trims input and records activity', async () => {
    const subject = await createSubject(
      { name: '  Organic Chemistry  ', courseCode: ' CHEM 201 ', description: ' Reactions ' },
      database,
    );

    expect(subject.name).toBe('Organic Chemistry');
    expect(subject.courseCode).toBe('CHEM 201');
    expect(subject.description).toBe('Reactions');
    expect(subject.id).toMatch(/[0-9a-f-]{8,}/);
    expect(await listSubjects(database)).toHaveLength(1);

    const activity = await database.activity.toArray();
    expect(activity[0]?.type).toBe('subject.created');
    expect(activity[0]?.subjectName).toBe('Organic Chemistry');
  });

  it('rejects an empty subject name', async () => {
    await expect(createSubject({ name: '   ' }, database)).rejects.toBeInstanceOf(ValidationError);
    await expect(createSubject({ name: '' }, database)).rejects.toMatchObject({
      code: 'name-required',
    });
    expect(await database.subjects.count()).toBe(0);
  });

  it('edits a subject and can clear optional fields', async () => {
    const subject = await createSubject(
      { name: 'Physics', description: 'Mechanics', courseCode: 'PHY 101' },
      database,
    );

    const updated = await updateSubject(
      subject.id,
      { name: 'Physics II', description: '', courseCode: '' },
      database,
    );

    expect(updated.name).toBe('Physics II');
    expect(updated.description).toBeUndefined();
    expect(updated.courseCode).toBeUndefined();
    expect(updated.createdAt).toBe(subject.createdAt);
    expect(updated.updatedAt).toBeGreaterThanOrEqual(subject.updatedAt);
  });

  it('deletes a subject together with its documents, files and extracted text', async () => {
    const subject = await createSubject({ name: 'Biology' }, database);
    const { added } = await addDocuments(
      subject.id,
      [new File(['Cell structure notes'], 'cells.txt', { type: 'text/plain' })],
      database,
    );
    expect(added).toHaveLength(1);
    const documentId = added[0]?.id ?? '';
    await ensureDocumentContent(documentId, database);

    expect(await database.documents.count()).toBe(1);
    expect(await database.documentFiles.count()).toBe(1);
    expect(await database.documentContents.count()).toBe(1);

    const result = await deleteSubject(subject.id, database);

    expect(result.deletedDocuments).toBe(1);
    expect(await database.subjects.count()).toBe(0);
    expect(await database.documents.count()).toBe(0);
    expect(await database.documentFiles.count()).toBe(0);
    expect(await database.documentContents.count()).toBe(0);
  });

  it('persists subjects across database instances', async () => {
    const subject = await createSubject({ name: 'Persistent Subject' }, database);
    database.close();

    const reopened = new StudyMateDatabase(database.name);
    const stored = await reopened.subjects.get(subject.id);
    expect(stored?.name).toBe('Persistent Subject');

    reopened.close();
    await reopened.delete();
  });
});
