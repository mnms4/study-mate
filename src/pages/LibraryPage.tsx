import { FilePlus2, FolderPlus, LibraryBig, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { DeleteDocumentDialog } from '@/components/documents/DeleteDocumentDialog';
import { RenameDocumentDialog } from '@/components/documents/RenameDocumentDialog';
import { DeleteSubjectDialog } from '@/components/library/DeleteSubjectDialog';
import { DocumentList } from '@/components/library/DocumentList';
import { SubjectCard } from '@/components/library/SubjectCard';
import { SubjectDialog } from '@/components/library/SubjectDialog';
import { UploadDocumentsDialog } from '@/components/library/UploadDocumentsDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { hasQuery, matchesDocument, matchesSubject } from '@/features/library/search';
import { sortDocuments, sortSubjects, type SortOption } from '@/features/library/sorting';
import { useLibrarySnapshot } from '@/hooks/useLibrary';
import { useI18n } from '@/i18n/context';
import type { DocumentMeta, Subject } from '@/types';

export function LibraryPage() {
  const { t, locale } = useI18n();
  const snapshot = useLibrarySnapshot();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOption>('created');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | undefined>();
  const [deletingSubject, setDeletingSubject] = useState<Subject | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [renamingDocument, setRenamingDocument] = useState<DocumentMeta | null>(null);
  const [deletingDocument, setDeletingDocument] = useState<DocumentMeta | null>(null);

  const subjects = useMemo(() => snapshot?.subjects ?? [], [snapshot]);
  const documents = useMemo(() => snapshot?.documents ?? [], [snapshot]);

  const subjectNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const subject of subjects) map[subject.id] = subject.name;
    return map;
  }, [subjects]);

  const documentCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const document of documents) {
      map[document.subjectId] = (map[document.subjectId] ?? 0) + 1;
    }
    return map;
  }, [documents]);

  const filteredSubjects = useMemo(
    () => sortSubjects(subjects.filter((subject) => matchesSubject(subject, query)), sort, locale),
    [subjects, query, sort, locale],
  );

  const filteredDocuments = useMemo(
    () =>
      sortDocuments(
        documents.filter((document) => matchesDocument(document, subjectNames[document.subjectId], query)),
        sort,
        locale,
      ),
    [documents, subjectNames, query, sort, locale],
  );

  const isSearching = hasQuery(query);
  const isLibraryEmpty = snapshot !== undefined && subjects.length === 0 && documents.length === 0;

  function openCreate() {
    setEditingSubject(undefined);
    setCreateOpen(true);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('library.title')}
        description={t('library.subtitle')}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => setUploadOpen(true)}
              disabled={subjects.length === 0}
            >
              <FilePlus2 aria-hidden="true" />
              {t('upload.title')}
            </Button>
            <Button onClick={openCreate}>
              <FolderPlus aria-hidden="true" />
              {t('library.newSubject')}
            </Button>
          </>
        }
      />

      {!snapshot ? (
        <div className="space-y-4">
          <Skeleton className="h-10 w-full max-w-2xl" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-44 w-full rounded-card" />
            ))}
          </div>
          <p className="sr-only" role="status">
            {t('library.loading')}
          </p>
        </div>
      ) : isLibraryEmpty ? (
        <Card>
          <EmptyState
            icon={LibraryBig}
            title={t('library.empty.title')}
            description={t('library.empty.body')}
            action={
              <Button onClick={openCreate}>
                <FolderPlus aria-hidden="true" />
                {t('library.empty.cta')}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery('')}
              placeholder={t('library.searchPlaceholder')}
              aria-label={t('common.search')}
              className="w-full sm:max-w-md"
            />
            <div className="flex items-center gap-2">
              <label htmlFor="library-sort" className="whitespace-nowrap text-xs text-muted-foreground">
                {t('library.sort.label')}
              </label>
              <Select
                id="library-sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as SortOption)}
                containerClassName="w-40"
                className="h-9"
              >
                <option value="name">{t('library.sort.name')}</option>
                <option value="created">{t('library.sort.created')}</option>
                <option value="accessed">{t('library.sort.accessed')}</option>
              </Select>
            </div>
          </div>

          {isSearching ? (
            <p className="text-xs text-muted-foreground">
              {t('library.resultsFor', { query })}
              {' · '}
              {t('library.resultCount', { count: filteredSubjects.length + filteredDocuments.length })}
            </p>
          ) : null}

          <section aria-labelledby="subjects-heading" className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 id="subjects-heading" className="text-sm font-semibold text-foreground">
                {t('library.subjects.title')}
                <span className="ms-2 font-normal text-muted-foreground">
                  {filteredSubjects.length}
                </span>
              </h2>
            </div>

            {filteredSubjects.length === 0 ? (
              <Card>
                <EmptyState
                  size="sm"
                  icon={isSearching ? SearchX : FolderPlus}
                  title={isSearching ? t('library.subjects.noMatch') : t('library.subjects.empty')}
                  description={isSearching ? undefined : t('library.subjects.emptyBody')}
                  action={
                    isSearching ? undefined : (
                      <Button variant="outline" size="sm" onClick={openCreate}>
                        <FolderPlus aria-hidden="true" />
                        {t('library.newSubject')}
                      </Button>
                    )
                  }
                />
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filteredSubjects.map((subject) => (
                  <SubjectCard
                    key={subject.id}
                    subject={subject}
                    documentCount={documentCounts[subject.id] ?? 0}
                    onEdit={(selected) => {
                      setEditingSubject(selected);
                      setCreateOpen(true);
                    }}
                    onDelete={(selected) => setDeletingSubject(selected)}
                  />
                ))}
              </div>
            )}
          </section>

          <Card className="overflow-hidden">
            <div className="flex items-baseline justify-between border-b border-border px-5 py-4">
              <h2 className="text-sm font-semibold text-foreground">
                {t('library.documents.title')}
                <span className="ms-2 font-normal text-muted-foreground">
                  {filteredDocuments.length}
                </span>
              </h2>
            </div>
            <div className="p-2 sm:p-3">
              <DocumentList
                label={t('library.documents.title')}
                documents={filteredDocuments}
                subjectNames={subjectNames}
                showSubject
                onRename={(document) => setRenamingDocument(document)}
                onDelete={(document) => setDeletingDocument(document)}
                empty={
                  <EmptyState
                    size="sm"
                    icon={isSearching ? SearchX : FilePlus2}
                    title={
                      isSearching ? t('library.documents.noMatch') : t('library.documents.empty')
                    }
                    description={isSearching ? undefined : t('library.documents.emptyBody')}
                    action={
                      isSearching || subjects.length === 0 ? undefined : (
                        <Button variant="outline" size="sm" onClick={() => setUploadOpen(true)}>
                          <FilePlus2 aria-hidden="true" />
                          {t('upload.title')}
                        </Button>
                      )
                    }
                  />
                }
              />
            </div>
          </Card>

          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('library.storageWarning')}
          </p>
        </>
      )}

      <SubjectDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setEditingSubject(undefined);
        }}
        subject={editingSubject}
      />

      {deletingSubject ? (
        <DeleteSubjectDialog
          subject={deletingSubject}
          documentCount={documentCounts[deletingSubject.id] ?? 0}
          open
          onOpenChange={(open) => {
            if (!open) setDeletingSubject(null);
          }}
        />
      ) : null}

      <UploadDocumentsDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        subjects={subjects}
      />

      <RenameDocumentDialog
        document={renamingDocument}
        open={Boolean(renamingDocument)}
        onOpenChange={(open) => {
          if (!open) setRenamingDocument(null);
        }}
      />

      <DeleteDocumentDialog
        document={deletingDocument}
        open={Boolean(deletingDocument)}
        onOpenChange={(open) => {
          if (!open) setDeletingDocument(null);
        }}
      />
    </div>
  );
}
