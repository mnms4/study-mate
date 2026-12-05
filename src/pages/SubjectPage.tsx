import {
  ArrowLeft,
  CalendarDays,
  FilePlus2,
  FileText,
  FolderOpen,
  MoreVertical,
  Pencil,
  SearchX,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { DeleteDocumentDialog } from '@/components/documents/DeleteDocumentDialog';
import { RenameDocumentDialog } from '@/components/documents/RenameDocumentDialog';
import { DeleteSubjectDialog } from '@/components/library/DeleteSubjectDialog';
import { DocumentList } from '@/components/library/DocumentList';
import { SubjectContentSearch } from '@/components/library/SubjectContentSearch';
import { SubjectNotesOverview } from '@/components/library/SubjectNotesOverview';
import { SubjectQuestionsOverview } from '@/components/library/SubjectQuestionsOverview';
import { SubjectDialog } from '@/components/library/SubjectDialog';
import { UploadDocumentsDialog } from '@/components/library/UploadDocumentsDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { documentCountLabel, documentKindLabel } from '@/features/library/presentation';
import { matchesDocument } from '@/features/library/search';
import { sortDocuments, type SortOption } from '@/features/library/sorting';
import { useSubjectDetail, useSubjectOptions } from '@/hooks/useLibrary';
import { useI18n } from '@/i18n/context';
import { touchSubjectAccess } from '@/services/storage/subjects';
import type { DocumentMeta } from '@/types';
import { formatBytes, formatDate } from '@/utils/format';

export function SubjectPage() {
  const { subjectId } = useParams<{ subjectId: string }>();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const detail = useSubjectDetail(subjectId);
  const subjectOptions = useSubjectOptions();

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOption>('created');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteSubjectOpen, setDeleteSubjectOpen] = useState(false);
  const [renamingDocument, setRenamingDocument] = useState<DocumentMeta | null>(null);
  const [deletingDocument, setDeletingDocument] = useState<DocumentMeta | null>(null);

  const found = detail?.status === 'found' ? detail : null;
  const subject = found?.subject;
  const documents = useMemo(() => found?.documents ?? [], [found]);
  const activeSubjectId = subject?.id;

  useEffect(() => {
    if (!activeSubjectId) return;
    void touchSubjectAccess(activeSubjectId);
  }, [activeSubjectId]);

  const filteredDocuments = useMemo(
    () =>
      sortDocuments(
        documents.filter((document) => matchesDocument(document, subject?.name, query)),
        sort,
        locale,
      ),
    [documents, subject?.name, query, sort, locale],
  );

  const recentlyAdded = useMemo(
    () => [...documents].sort((a, b) => b.createdAt - a.createdAt).slice(0, 3),
    [documents],
  );

  if (!detail) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-10 w-2/3 max-w-md" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-64 w-full rounded-card" />
      </div>
    );
  }

  if (!found || !subject) {
    return (
      <Card>
        <EmptyState
          icon={FolderOpen}
          title={t('subject.notFound.title')}
          description={t('subject.notFound.body')}
          action={
            <Link to="/app/library">
              <Button variant="outline">{t('subject.back')}</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link
            to="/app/library"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
            {t('subject.back')}
          </Link>
        }
        title={subject.name}
        description={subject.description || t('subject.noDescription')}
        actions={
          <>
            <Button variant="outline" onClick={() => setUploadOpen(true)}>
              <FilePlus2 aria-hidden="true" />
              {t('subject.documents.add')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`${t('common.actions')}: ${subject.name}`}
                >
                  <MoreVertical className="size-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                  <Pencil className="size-4" aria-hidden="true" />
                  {t('common.edit')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => setDeleteSubjectOpen(true)}>
                  <Trash2 className="size-4" aria-hidden="true" />
                  {t('subject.deleteTitle')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {subject.courseCode ? <Badge variant="neutral">{subject.courseCode}</Badge> : null}
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="size-3.5" aria-hidden="true" />
          {t('subject.created', { date: formatDate(subject.createdAt, locale) })}
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          <FileText className="size-3.5" aria-hidden="true" />
          {documentCountLabel(documents.length, t)}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr] lg:items-start">
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-semibold text-foreground">
              {t('subject.documents.title')}
              <span className="ms-2 font-normal text-muted-foreground">{documents.length}</span>
            </h2>
            <div className="flex items-center gap-2">
              <SearchInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={() => setQuery('')}
                placeholder={t('common.search')}
                aria-label={t('common.search')}
                className="w-full sm:w-44"
              />
              <Select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortOption)}
                aria-label={t('library.sort.label')}
                containerClassName="w-36"
                className="h-9"
              >
                <option value="name">{t('library.sort.name')}</option>
                <option value="created">{t('library.sort.created')}</option>
                <option value="accessed">{t('library.sort.accessed')}</option>
              </Select>
            </div>
          </div>
          <div className="p-2 sm:p-3">
            <DocumentList
              label={t('subject.documents.title')}
              documents={filteredDocuments}
              onRename={(document) => setRenamingDocument(document)}
              onDelete={(document) => setDeletingDocument(document)}
              empty={
                <EmptyState
                  icon={query ? SearchX : FilePlus2}
                  title={query ? t('library.documents.noMatch') : t('subject.documents.empty')}
                  description={query ? undefined : t('subject.documents.emptyBody')}
                  action={
                    <Button size="sm" onClick={() => setUploadOpen(true)}>
                      <FilePlus2 aria-hidden="true" />
                      {t('subject.documents.add')}
                    </Button>
                  }
                />
              }
            />
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('subject.recent.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              {recentlyAdded.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('subject.documents.emptyBody')}</p>
              ) : (
                <ul className="space-y-2">
                  {recentlyAdded.map((document) => (
                    <li key={document.id}>
                      <Link
                        to={`/app/documents/${document.id}`}
                        className="block rounded-lg border border-border p-3 transition-colors hover:bg-muted/60"
                      >
                        <span className="block truncate text-sm font-medium text-foreground">
                          {document.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {documentKindLabel(document.kind, t)}
                          {' · '}
                          {formatBytes(document.size, locale)}
                          {' · '}
                          {formatDate(document.createdAt, locale)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5 pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('subject.description')}
              </h3>
              <p className="text-sm leading-relaxed text-foreground">
                {subject.description || t('subject.noDescription')}
              </p>
              {subject.courseCode ? (
                <p className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                  <span>{t('subject.courseCode')}</span>
                  <span className="font-medium text-foreground">{subject.courseCode}</span>
                </p>
              ) : null}
              <p className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t('common.added')}</span>
                <span className="font-medium text-foreground">
                  {formatDate(subject.createdAt, locale)}
                </span>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <SubjectNotesOverview subjectId={subject.id} />

      <SubjectQuestionsOverview subjectId={subject.id} />

      <SubjectContentSearch subjectId={subject.id} />

      <UploadDocumentsDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        subjects={subjectOptions ?? [subject]}
        defaultSubjectId={subject.id}
      />

      <SubjectDialog open={editOpen} onOpenChange={setEditOpen} subject={subject} />

      <DeleteSubjectDialog
        subject={subject}
        documentCount={documents.length}
        open={deleteSubjectOpen}
        onOpenChange={setDeleteSubjectOpen}
        onDeleted={() => navigate('/app/library')}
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
