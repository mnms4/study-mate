import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n/context';
import { paginateItems, splitOversizedBlocks } from '@/services/documents/pagination';
import type { DocumentKind, StudyBlock, StudySection } from '@/types';
import { HighlightedText } from './HighlightedText';

export interface StudySectionReaderProps {
  section: StudySection;
  kind: DocumentKind;
  terms: readonly string[];
  bookmarked: boolean;
  onToggleBookmark: (section: StudySection) => void;
  onOpenPage?: (page: number) => void;
}

function BlockView({
  block,
  terms,
  locale,
}: {
  block: StudyBlock;
  terms: readonly string[];
  locale: 'en' | 'ar';
}) {
  switch (block.type) {
    case 'heading':
      return (
        <h4 className="text-sm font-semibold text-foreground">
          <HighlightedText text={block.text} terms={terms} />
        </h4>
      );
    case 'list':
      if (block.items && block.items.length > 0) {
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List
            className={`space-y-1 ps-5 text-[15px] leading-7 text-foreground ${
              block.ordered ? 'list-decimal' : 'list-disc'
            }`}
          >
            {block.items.map((item, index) => (
              <li key={`${index}-${item.slice(0, 12)}`}>
                <HighlightedText text={item} terms={terms} />
              </li>
            ))}
          </List>
        );
      }
      return (
        <p className="document-text whitespace-pre-line text-[15px] leading-7 text-foreground">
          <HighlightedText text={block.text} terms={terms} />
        </p>
      );
    case 'table': {
      const rows = block.table?.rows ?? [];
      if (rows.length === 0) {
        return (
          <pre className="overflow-x-auto rounded-lg bg-muted/60 p-3 text-xs text-foreground">
            {block.text}
          </pre>
        );
      }
      return (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-start text-xs">
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-border last:border-b-0">
                  {row.map((cell, cellIndex) => {
                    const header = block.table?.hasHeader === true && rowIndex === 0;
                    const Tag = header ? 'th' : 'td';
                    return (
                      <Tag
                        key={cellIndex}
                        className={`border-e border-border px-3 py-2 align-top last:border-e-0 ${
                          header
                            ? 'bg-muted/60 font-semibold text-foreground'
                            : 'text-muted-foreground'
                        }`}
                      >
                        <HighlightedText text={cell} terms={terms} />
                      </Tag>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case 'code':
      return (
        <pre
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="overflow-x-auto rounded-lg bg-muted/60 p-3 text-xs leading-6 text-foreground"
        >
          {block.text}
        </pre>
      );
    default:
      return (
        <p className="document-text whitespace-pre-line text-[15px] leading-7 text-foreground">
          <HighlightedText text={block.text} terms={terms} />
        </p>
      );
  }
}

export function StudySectionReader({
  section,
  kind,
  terms,
  bookmarked,
  onToggleBookmark,
  onOpenPage,
}: StudySectionReaderProps) {
  const { t, locale } = useI18n();
  const pageLabel =
    section.page === undefined
      ? null
      : kind === 'pptx'
        ? t('study.reader.slide', { page: section.page })
        : t('study.reader.page', { page: section.page });
  const canOpenOriginal = kind === 'pdf' && section.page !== undefined && onOpenPage;
  const renderBlocks = useMemo(
    () => splitOversizedBlocks(section.blocks),
    [section.blocks],
  );
  const blockPages = useMemo(
    () => paginateItems(renderBlocks, (block) => block.text),
    [renderBlocks],
  );
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    setPageIndex(0);
  }, [section.id]);

  useEffect(() => {
    setPageIndex((current) => Math.min(current, Math.max(0, blockPages.length - 1)));
  }, [blockPages.length]);

  const currentPage = blockPages[pageIndex];
  const visibleBlocks = currentPage
    ? renderBlocks.slice(currentPage.start, currentPage.end)
    : renderBlocks;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold text-foreground">{section.title}</h3>
          <p className="text-[11px] text-muted-foreground">
            {pageLabel ? `${pageLabel} · ` : ''}
            {t('study.reader.blocks', { count: section.blocks.length })}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canOpenOriginal ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenPage(section.page as number)}
            >
              <ExternalLink aria-hidden="true" />
              {t('study.reader.openOriginal', { page: section.page as number })}
            </Button>
          ) : null}
          <Button
            variant={bookmarked ? 'default' : 'outline'}
            size="sm"
            aria-pressed={bookmarked}
            onClick={() => onToggleBookmark(section)}
          >
            {bookmarked ? (
              <BookmarkCheck aria-hidden="true" />
            ) : (
              <Bookmark aria-hidden="true" />
            )}
            {bookmarked ? t('study.reader.bookmarked') : t('study.reader.bookmark')}
          </Button>
        </div>
      </div>

      {blockPages.length > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2">
          <p className="text-[11px] text-muted-foreground" aria-live="polite">
            {t('study.reader.partOf', {
              part: pageIndex + 1,
              total: blockPages.length,
            })}
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              className="size-7"
              disabled={pageIndex === 0}
              aria-label={t('document.viewer.previousPage')}
              onClick={() => setPageIndex((current) => Math.max(0, current - 1))}
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="size-7"
              disabled={pageIndex >= blockPages.length - 1}
              aria-label={t('document.viewer.nextPage')}
              onClick={() =>
                setPageIndex((current) => Math.min(blockPages.length - 1, current + 1))
              }
            >
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      <div className="max-h-[60vh] space-y-4 overflow-y-auto pe-1">
        {visibleBlocks.map((block, index) => {
          if (
            pageIndex === 0 &&
            index === 0 &&
            block.type === 'heading' &&
            block.text === section.title
          ) {
            return null;
          }
          return <BlockView key={block.id} block={block} terms={terms} locale={locale} />;
        })}
        {blockPages.length > 1 ? (
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            {t('study.reader.paginationNote')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
