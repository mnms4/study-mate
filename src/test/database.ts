import { setDatabase, StudyMateDatabase } from '@/services/storage/database';

let counter = 0;

export function createTestDatabase(): StudyMateDatabase {
  counter += 1;
  return new StudyMateDatabase(
    `study-mate-test-${Date.now()}-${counter}-${Math.random().toString(36).slice(2, 8)}`,
  );
}

export function activateTestDatabase(database: StudyMateDatabase): StudyMateDatabase {
  setDatabase(database);
  return database;
}

export async function disposeTestDatabase(database: StudyMateDatabase): Promise<void> {
  setDatabase(null);
  await database.delete();
}
