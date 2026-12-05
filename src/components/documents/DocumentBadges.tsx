import { FileQuestion, FileText, FileType2, Presentation } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useI18n } from '@/i18n/context';
import { cn } from '@/utils/cn';
import type { DocumentKind } from '@/types';

const ICONS = {
  pdf: FileText,
  docx: FileType2,
  pptx: Presentation,
  txt: FileText,
  md: FileText,
  unsupported: FileQuestion,
} as const;

export function DocumentIcon({
  kind,
  className,
}: {
  kind: DocumentKind;
  className?: string;
}) {
  const Icon = ICONS[kind];
  return <Icon className={cn('size-4', className)} aria-hidden="true" />;
}

const BADGE_VARIANTS = {
  pdf: 'default',
  docx: 'default',
  pptx: 'default',
  txt: 'neutral',
  md: 'neutral',
  unsupported: 'warning',
} as const;

export function DocumentKindBadge({ kind }: { kind: DocumentKind }) {
  const { t } = useI18n();
  return (
    <Badge variant={BADGE_VARIANTS[kind]}>
      {kind === 'unsupported' ? t('docType.unsupported') : kind.toUpperCase()}
    </Badge>
  );
}
