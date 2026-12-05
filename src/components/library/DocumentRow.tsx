import { Download, Eye, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DocumentIcon, DocumentKindBadge } from '@/components/documents/DocumentBadges';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useI18n } from '@/i18n/context';
import { useToast } from '@/hooks/useToast';
import { getDocumentBlob } from '@/services/storage/documents';
import { documentKindLabel } from '@/features/library/presentation';
import type { DocumentMeta } from '@/types';
import { downloadBlob } from '@/utils/files';
import { formatBytes, formatDate } from '@/utils/format';

export interface DocumentRowProps {
  document: DocumentMeta;
  subjectName?: string;
  showSubject?: boolean;
  onRename: (document: DocumentMeta) => void;
  onDelete: (document: DocumentMeta) => void;
}

export function DocumentRow({
  document,
  subjectName,
  showSubject = false,
  onRename,
  onDelete,
}: DocumentRowProps) {
  const { t, locale } = useI18n();
  const { toast } = useToast();

  async function handleDownload() {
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

  const metaLine = [
    documentKindLabel(document.kind, t),
    formatBytes(document.size, locale),
    formatDate(document.createdAt, locale),
  ].join(' · ');

  return (
    <li className="group flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-card text-accent">
        <DocumentIcon kind={document.kind} />
      </span>

      <div className="min-w-0 flex-1">
        <Link
          to={`/app/documents/${document.id}`}
          className="block truncate text-sm font-medium text-foreground transition-colors hover:text-accent"
        >
          {document.name}
        </Link>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {metaLine}
          {showSubject && subjectName ? ` · ${t('library.documents.inSubject', { subject: subjectName })}` : ''}
        </p>
      </div>

      <div className="hidden shrink-0 items-center gap-2 sm:flex">
        <DocumentKindBadge kind={document.kind} />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground"
            aria-label={`${t('common.actions')}: ${document.name}`}
          >
            <MoreVertical className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem asChild>
            <Link to={`/app/documents/${document.id}`}>
              <Eye className="size-4" aria-hidden="true" />
              {t('common.open')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void handleDownload()}>
            <Download className="size-4" aria-hidden="true" />
            {t('common.download')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onRename(document)}>
            <Pencil className="size-4" aria-hidden="true" />
            {t('common.rename')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => onDelete(document)}>
            <Trash2 className="size-4" aria-hidden="true" />
            {t('common.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
