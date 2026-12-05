import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarDays, Clock, Download, HardDrive, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DocumentKindBadge } from '@/components/documents/DocumentBadges';
import { SmartNotesPanel } from '@/components/documents/notes/SmartNotesPanel';
import { QuestionStudio } from '@/components/documents/questions/QuestionStudio';
import { StudyWorkspace } from '@/components/documents/study/StudyWorkspace';
import { DeleteDocumentDialog } from '@/components/documents/DeleteDocumentDialog';
import { DocumentPreview } from '@/components/documents/DocumentPreview';
import { RenameDocumentDialog } from '@/components/documents/RenameDocumentDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocumentContent } from '@/hooks/useDocumentContent';
import { useDocumentDetail } from '@/hooks/useLibrary';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { getDatabase } from '@/services/storage/database';
import { getDocumentBlob, touchDocumentAccess } from '@/services/storage/documents';
import { downloadBlob } from '@/utils/files';
import { formatBytes, formatDate, formatDateTime } from '@/utils/format';

export function DocumentPage() {
  const { documentId } = useParams<{ documentId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const detail = useDocumentDetail(documentId);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [originalPage, setOriginalPage] = useState<number | undefined>(undefined);
  const focusSectionId = searchParams.get('section') ?? undefined;
  const initialQuery = searchParams.get('q') ?? undefined;
  const notesRequested = searchParams.get('tab') === 'notes';
  const questionsRequested = searchParams.get('tab') === 'questions';

  const blobState = useLiveQuery(async () => {
    if (!documentId) return { blob: null };
    const record = await getDatabase().documentFiles.get(documentId);
    return { blob: record?.blob ?? null };
  }, [documentId]);

  const found = detail?.status === 'found' ? detail : null;
  const document = found?.document;
  const subject = found?.subject;
  const contentState = useDocumentContent(document);
  const activeDocumentId = document?.id;

  useEffect(() => {
    if (!activeDocumentId) return;
    void touchDocumentAccess(activeDocumentId);
  }, [activeDocumentId]);

  useEffect(() => {
    setOriginalPage(undefined);
  }, [documentId]);

  useEffect(() => {
    if ((!notesRequested && !questionsRequested) || !activeDocumentId) return;
    const target = notesRequested ? 'smart-notes' : 'question-bank';
    const timer = window.setTimeout(() => {
      window.document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [notesRequested, questionsRequested, activeDocumentId]);

  function handleOpenPage(page: number) {
    setOriginalPage(page);
    window.document
      .getElementById('document-original')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleDownload() {
    if (!document) return;
    try {
      const blob = await getDocumentBlob(document.id);
      if (!blob) {
        toast({ title: t('document.viewer.noneFound.body'), variant: 'error' });
        return;
      }
      downloadBlob(blob, document.fileName);
    } catch {
      toast({ title: t('common.error'), variant: 'error' });
    }
  }

  if (!detail) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-2/3 max-w-md" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-80 w-full rounded-card" />
      </div>
    );
  }

  if (!found || !document) {
    return (
      <Card>
        <EmptyState
          icon={HardDrive}
          title={t('document.viewer.noneFound.title')}
          description={t('document.viewer.noneFound.body')}
          action={
            <Link to="/app/library">
              <Button variant="outline">{t('document.backAll')}</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  const backTo = subject ? `/app/library/${subject.id}` : '/app/library';

  return (
    <div className="space-y-6">
      <div className="space-y-3 border-b border-border pb-5">
        <Link
          to={backTo}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
          {subject ? `${t('document.back')} · ${subject.name}` : t('document.backAll')}
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <DocumentKindBadge kind={document.kind} />
              <span className="text-xs text-muted-foreground">{document.fileName}</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {document.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="size-3.5" aria-hidden="true" />
                {formatBytes(document.size, locale)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5" aria-hidden="true" />
                {t('document.added', { date: formatDate(document.createdAt, locale) })}
              </span>
              {document.lastAccessedAt ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-3.5" aria-hidden="true" />
                  {t('document.lastAccessed', {
                    date: formatDateTime(document.lastAccessedAt, locale),
                  })}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" onClick={() => void handleDownload()}>
              <Download aria-hidden="true" />
              {t('document.openOriginal')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`${t('common.actions')}: ${document.name}`}
                >
                  <MoreVertical className="size-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setRenameOpen(true)}>
                  <Pencil className="size-4" aria-hidden="true" />
                  {t('common.rename')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => setDeleteOpen(true)}>
                  <Trash2 className="size-4" aria-hidden="true" />
                  {t('document.deleteTitle')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <div id="document-original">
        <DocumentPreview
          document={document}
          blob={blobState?.blob}
          contentState={contentState}
          page={originalPage}
          onPageChange={setOriginalPage}
        />
      </div>

      {document.kind !== 'unsupported' ? (
        <StudyWorkspace
          document={document}
          focusSectionId={focusSectionId}
          initialQuery={initialQuery}
          onOpenPage={handleOpenPage}
        />
      ) : null}

      {document.kind !== 'unsupported' ? (
        <SmartNotesPanel document={document} onOpenPage={handleOpenPage} />
      ) : null}

      {document.kind !== 'unsupported' ? (
        <QuestionStudio document={document} onOpenPage={handleOpenPage} />
      ) : null}

      <p className="text-center text-[11px] text-muted-foreground">
        {t('landing.footer.note')}
      </p>

      <RenameDocumentDialog
        document={document}
        open={renameOpen}
        onOpenChange={setRenameOpen}
      />
      <DeleteDocumentDialog
        document={document}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => navigate(backTo)}
      />
    </div>
  );
}
