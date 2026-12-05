import type { ActivityEntry, ActivityType } from '@/types';
import { newId } from '@/utils/id';
import { getDatabase, type StudyMateDatabase } from './database';

export type NewActivity = {
  type: ActivityType;
  subjectId?: string;
  subjectName?: string;
  documentId?: string;
  documentName?: string;
};

export function buildActivityEntry(input: NewActivity): ActivityEntry {
  const entry: ActivityEntry = { id: newId(), type: input.type, at: Date.now() };
  if (input.subjectId) entry.subjectId = input.subjectId;
  if (input.subjectName) entry.subjectName = input.subjectName;
  if (input.documentId) entry.documentId = input.documentId;
  if (input.documentName) entry.documentName = input.documentName;
  return entry;
}

export async function logActivity(
  input: NewActivity,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.activity.add(buildActivityEntry(input));
}

export async function listActivity(
  limit = 8,
  database: StudyMateDatabase = getDatabase(),
): Promise<ActivityEntry[]> {
  return database.activity.orderBy('at').reverse().limit(limit).toArray();
}

export async function pruneActivity(
  keep = 200,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  const count = await database.activity.count();
  if (count <= keep) return;
  const staleIds = await database.activity
    .orderBy('at')
    .reverse()
    .offset(keep)
    .primaryKeys();
  await database.activity.bulkDelete(staleIds);
}
