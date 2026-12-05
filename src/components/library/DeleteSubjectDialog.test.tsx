import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/providers/I18nProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import type { StudyMateDatabase } from '@/services/storage/database';
import { addDocuments } from '@/services/storage/documents';
import { createSubject } from '@/services/storage/subjects';
import {
  activateTestDatabase,
  createTestDatabase,
  disposeTestDatabase,
} from '@/test/database';
import type { Subject } from '@/types';
import { DeleteSubjectDialog } from './DeleteSubjectDialog';

let database: StudyMateDatabase;
let subject: Subject;

beforeEach(async () => {
  database = activateTestDatabase(createTestDatabase());
  window.localStorage.clear();
  subject = await createSubject({ name: 'Physics' }, database);
  await addDocuments(
    subject.id,
    [new File(['content'], 'mechanics.txt', { type: 'text/plain' })],
    database,
  );
});

afterEach(async () => {
  await disposeTestDatabase(database);
});

function renderDialog(onDeleted = vi.fn(), onOpenChange = vi.fn()) {
  render(
    <I18nProvider>
      <ToastProvider>
        <DeleteSubjectDialog
          subject={subject}
          documentCount={1}
          open
          onOpenChange={onOpenChange}
          onDeleted={onDeleted}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return { onDeleted, onOpenChange };
}

describe('subject deletion confirmation', () => {
  it('explains the cascade and deletes only after confirmation', async () => {
    const user = userEvent.setup();
    const { onDeleted } = renderDialog();

    expect(
      screen.getByText('Delete “Physics”?'),
    ).toBeInTheDocument();
    expect(screen.getByText(/documents \(1 document\)/)).toBeInTheDocument();
    expect(screen.queryByText(/document documents/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete subject and documents' }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(await database.subjects.get(subject.id)).toBeUndefined();
    expect(await database.documents.count()).toBe(0);
  });

  it('keeps the subject when the confirmation is cancelled', async () => {
    const user = userEvent.setup();
    const { onDeleted, onOpenChange } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(await database.subjects.get(subject.id)).toBeDefined();
    expect(await database.documents.count()).toBe(1);
    expect(screen.getByText('Delete “Physics”?')).toBeInTheDocument();
  });
});
