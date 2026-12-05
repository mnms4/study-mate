import { FileText, FolderOpen, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { documentCountLabel } from '@/features/library/presentation';
import { useI18n } from '@/i18n/context';
import type { Subject } from '@/types';
import { formatDate } from '@/utils/format';

export interface SubjectCardProps {
  subject: Subject;
  documentCount: number;
  onEdit: (subject: Subject) => void;
  onDelete: (subject: Subject) => void;
}

export function SubjectCard({ subject, documentCount, onEdit, onDelete }: SubjectCardProps) {
  const { t, locale } = useI18n();

  return (
    <Card className="group flex h-full flex-col transition-shadow hover:shadow-lg">
      <div className="flex items-start justify-between gap-2 p-5 pb-0">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
          <FolderOpen className="size-[18px]" aria-hidden="true" />
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="-me-2 -mt-1 size-8 text-muted-foreground"
              aria-label={`${t('common.actions')}: ${subject.name}`}
            >
              <MoreVertical className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => onEdit(subject)}>
              <Pencil className="size-4" aria-hidden="true" />
              {t('common.edit')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => onDelete(subject)}>
              <Trash2 className="size-4" aria-hidden="true" />
              {t('common.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5 pt-3">
        <div className="min-w-0">
          <Link
            to={`/app/library/${subject.id}`}
            className="line-clamp-2 text-base font-semibold leading-snug text-foreground transition-colors hover:text-accent"
          >
            {subject.name}
          </Link>
          {subject.courseCode ? (
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {subject.courseCode}
            </p>
          ) : null}
        </div>

        <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {subject.description || t('subject.noDescription')}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="size-3.5" aria-hidden="true" />
            {documentCountLabel(documentCount, t)}
          </span>
          <span>{formatDate(subject.createdAt, locale)}</span>
        </div>
      </div>
    </Card>
  );
}
