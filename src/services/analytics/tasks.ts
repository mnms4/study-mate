import type { StudyTask } from '@/types';
import { newId } from '@/utils/id';
import { getDatabase, type StudyMateDatabase } from '@/services/storage/database';

export interface StudyTaskInput {
  title: string;
  subjectId?: string;
  notes?: string;
  dueAt: number;
}

function clean(value: string | undefined): string {
  return value?.trim() ?? '';
}

/** A local calendar date (YYYY-MM-DD) at the end of that day. */
export function dueAtFromDateInput(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 23, 59, 59, 999);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

/** Formats a timestamp as a local YYYY-MM-DD date for <input type="date">. */
export function dateInputValue(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export async function createStudyTask(
  input: StudyTaskInput,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<StudyTask> {
  const title = clean(input.title);
  if (!title) throw new Error('A task title is required.');
  if (!Number.isFinite(input.dueAt)) throw new Error('A task deadline is required.');
  const subject = input.subjectId ? await database.subjects.get(input.subjectId) : undefined;
  const task: StudyTask = {
    id: newId(),
    title: title.slice(0, 200),
    ...(input.subjectId ? { subjectId: input.subjectId } : {}),
    ...(subject ? { subjectName: subject.name } : {}),
    ...(clean(input.notes) ? { notes: clean(input.notes).slice(0, 2000) } : {}),
    dueAt: input.dueAt,
    status: 'open',
    createdAt: now,
    updatedAt: now,
  };
  await database.studyTasks.put(task);
  return task;
}

export async function updateStudyTask(
  id: string,
  patch: Partial<Pick<StudyTask, 'title' | 'subjectId' | 'notes' | 'dueAt'>>,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<StudyTask | null> {
  const existing = await database.studyTasks.get(id);
  if (!existing) return null;
  const updated: StudyTask = { ...existing, updatedAt: now };
  if (patch.title !== undefined) {
    const title = clean(patch.title);
    if (!title) return null;
    updated.title = title.slice(0, 200);
  }
  if (patch.subjectId !== undefined) {
    if (patch.subjectId) {
      const subject = await database.subjects.get(patch.subjectId);
      if (!subject) return null;
      updated.subjectId = subject.id;
      updated.subjectName = subject.name;
    } else {
      delete updated.subjectId;
      delete updated.subjectName;
    }
  }
  if (patch.notes !== undefined) {
    const notes = clean(patch.notes);
    if (notes) updated.notes = notes.slice(0, 2000);
    else delete updated.notes;
  }
  if (patch.dueAt !== undefined) {
    if (!Number.isFinite(patch.dueAt)) return null;
    updated.dueAt = patch.dueAt;
  }
  await database.studyTasks.put(updated);
  return updated;
}

export async function setStudyTaskCompleted(
  id: string,
  completed: boolean,
  database: StudyMateDatabase = getDatabase(),
  now = Date.now(),
): Promise<StudyTask | null> {
  const existing = await database.studyTasks.get(id);
  if (!existing) return null;
  const updated: StudyTask = {
    ...existing,
    status: completed ? 'completed' : 'open',
    updatedAt: now,
  };
  if (completed) updated.completedAt = now;
  else delete updated.completedAt;
  await database.studyTasks.put(updated);
  return updated;
}

export async function deleteStudyTask(
  id: string,
  database: StudyMateDatabase = getDatabase(),
): Promise<void> {
  await database.studyTasks.delete(id);
}

export async function listStudyTasks(
  database: StudyMateDatabase = getDatabase(),
): Promise<StudyTask[]> {
  const tasks = await database.studyTasks.toArray();
  return tasks.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
    return a.dueAt - b.dueAt || a.createdAt - b.createdAt;
  });
}
