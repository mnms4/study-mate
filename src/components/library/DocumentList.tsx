import type { ReactNode } from 'react';
import { DocumentRow } from './DocumentRow';
import type { DocumentMeta } from '@/types';

export interface DocumentListProps {
  documents: DocumentMeta[];
  subjectNames?: Record<string, string>;
  showSubject?: boolean;
  onRename: (document: DocumentMeta) => void;
  onDelete: (document: DocumentMeta) => void;
  empty?: ReactNode;
  label: string;
}

export function DocumentList({
  documents,
  subjectNames,
  showSubject = false,
  onRename,
  onDelete,
  empty,
  label,
}: DocumentListProps) {
  if (documents.length === 0) {
    return <>{empty}</>;
  }

  return (
    <ul aria-label={label} className="divide-y divide-border/70">
      {documents.map((document) => (
        <DocumentRow
          key={document.id}
          document={document}
          subjectName={subjectNames?.[document.subjectId]}
          showSubject={showSubject}
          onRename={onRename}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
}
