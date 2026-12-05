import { ChevronLeft, ChevronRight, ScanText } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { useI18n } from '@/i18n/context';
import type { DocumentContentState } from '@/hooks/useDocumentContent';
import type { DocumentMeta } from '@/types';
import {
  pageText,
  paginateSections,
  paginateText,
  type DocumentPage,
} from '@/services/documents/pagination';
import { DocumentIcon } from './DocumentBadges';

const PdfViewer = lazy(async () => {
  const module = await import('./PdfViewer');
  return { default: module.PdfViewer };
});

export interface DocumentPreviewProps {
  document: DocumentMeta;
  blob: Blob | null | undefined;
  contentState: DocumentContentState;
  page?: number;
  onPageChange?: (page: number) => void;
}

export function DocumentPreview({
  document,
  blob,
  contentState,
  page,
  onPageChange,
}: DocumentPreviewProps) {
  const { t } = useI18n();
  const pages = useMemo<DocumentPage[]>(() => {
    if (contentState.status !== 'ready') return [];
    const content = contentState.content;
    if (content.status !== 'ready' || content.text.trim().length === 0) return [];
    return content.sections && content.sections.length > 0
      ? paginateSections(content.sections)
      : paginateText(content.text);
  }, [contentState]);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageInput, setPageInput] = useState('1');

  useEffect(() => {
    setPageIndex(0);
    setPageInput('1');
  }, [document.id]);

  useEffect(() => {
    setPageIndex((current) => Math.min(current, Math.max(0, pages.length - 1)));
  }, [pages.length]);

  useEffect(() => {
    setPageInput(String(pageIndex + 1));
  }, [pageIndex]);

  const currentPage = pages.length > 0 ? pages[Math.min(pageIndex, pages.length - 1)] : undefined;

  const goToPage = (value: string) => {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || pages.length === 0) {
      setPageInput(String(pageIndex + 1));
      return;
    }
    const next = Math.max(0, Math.min(pages.length - 1, parsed - 1));
    setPageIndex(next);
    setPageInput(String(next + 1));
  };

  if (blob === undefined) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (blob === null) {
    return (
      <Notice tone="danger" title={t('document.viewer.noneFound.title')}>
        {t('document.viewer.noneFound.body')}
      </Notice>
    );
  }

  if (document.kind === 'unsupported') {
    return (
      <Notice tone="warning" title={t('document.viewer.unsupported.title')}>
        {t('document.viewer.unsupported.body')}
      </Notice>
    );
  }

  if (document.kind === 'pdf') {
    const ocrHint =
      contentState.status === 'ready' ? contentState.content.noTextLayer === true : false;
    return (
      <div className="space-y-4">
        {ocrHint ? (
          <Notice tone="warning" title={t('document.viewer.ocr.title')}>
            <span className="inline-flex items-start gap-2">
              <ScanText className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{t('document.viewer.ocr.body')}</span>
            </span>
          </Notice>
        ) : null}
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <PdfViewer blob={blob} page={page} onPageChange={onPageChange} />
        </Suspense>
      </div>
    );
  }

  if (contentState.status === 'loading' || contentState.status === 'idle') {
    return (
      <div className="space-y-3" role="status" aria-live="polite">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-11/12" />
        <Skeleton className="h-3 w-10/12" />
        <Skeleton className="h-3 w-full" />
        <span className="sr-only">{t('document.viewer.loading')}</span>
      </div>
    );
  }

  if (contentState.status === 'error') {
    return (
      <Notice tone="danger" title={t('document.viewer.error.title')}>
        <p>{t('document.viewer.error.body')}</p>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs">{t('document.viewer.technicalDetail')}</summary>
          <pre className="mt-1 whitespace-pre-wrap break-words text-xs">{contentState.error}</pre>
        </details>
      </Notice>
    );
  }

  const content = contentState.content;

  if (content.status === 'error') {
    return (
      <Notice tone="danger" title={t('document.viewer.error.title')}>
        <p>{t('document.viewer.error.body')}</p>
        {content.error ? (
          <details className="mt-2">
            <summary className="cursor-pointer text-xs">
              {t('document.viewer.technicalDetail')}
            </summary>
            <pre className="mt-1 whitespace-pre-wrap break-words text-xs">{content.error}</pre>
          </details>
        ) : null}
      </Notice>
    );
  }

  if (content.status === 'unsupported') {
    return (
      <Notice tone="warning" title={t('document.viewer.unsupported.title')}>
        {t('document.viewer.unsupported.body')}
      </Notice>
    );
  }

  if (content.status === 'empty' || content.text.trim().length === 0) {
    return (
      <Notice tone="info" title={t('document.viewer.empty.title')}>
        {t('document.viewer.empty.body')}
      </Notice>
    );
  }

  const totalPages = pages.length;
  const pageNumber = totalPages > 0 ? pageIndex + 1 : 0;
  const sectionLabel = currentPage?.label
    ? t('document.viewer.slide', { number: currentPage.label })
    : null;

  return (
    <article className="rounded-xl border border-border bg-card">
      <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <DocumentIcon kind={document.kind} className="size-3.5" />
          {t('document.viewer.extractedText')}
        </span>
        <span className="text-[11px] text-muted-foreground">{t('document.viewer.localNote')}</span>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <p className="text-[11px] text-muted-foreground" aria-live="polite">
          {t('document.viewer.pageOf', { page: pageNumber, total: totalPages })}
          {currentPage && currentPage.parts > 1
            ? ` · ${t('document.viewer.partOf', {
                part: currentPage.part,
                total: currentPage.parts,
              })}`
            : ''}
        </p>
        {totalPages > 1 ? (
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              className="size-8"
              disabled={pageIndex === 0}
              aria-label={t('document.viewer.previousPage')}
              onClick={() => setPageIndex((current) => Math.max(0, current - 1))}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Input
              type="number"
              min={1}
              max={totalPages}
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value)}
              onBlur={() => goToPage(pageInput)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  goToPage(pageInput);
                }
              }}
              className="h-8 w-16 text-center"
              aria-label={t('document.viewer.pageNumber')}
            />
            <span className="text-[11px] text-muted-foreground">/ {totalPages}</span>
            <Button
              variant="outline"
              size="icon"
              className="size-8"
              disabled={pageIndex >= totalPages - 1}
              aria-label={t('document.viewer.nextPage')}
              onClick={() => setPageIndex((current) => Math.min(totalPages - 1, current + 1))}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>

      <div className="max-h-[72vh] space-y-2 overflow-y-auto p-5 sm:p-8">
        {sectionLabel ? (
          <h3 className="text-xs font-semibold uppercase tracking-wide text-accent">
            {sectionLabel}
          </h3>
        ) : null}
        {currentPage ? (
          <div className="document-text whitespace-pre-wrap break-words text-[15px] leading-7 text-foreground">
            {pageText(currentPage) || t('document.viewer.empty.body')}
          </div>
        ) : (
          <p className="text-[15px] leading-7 text-foreground">{content.text}</p>
        )}
        {totalPages > 1 ? (
          <p className="pt-2 text-[10px] leading-relaxed text-muted-foreground">
            {t('document.viewer.paginationNote')}
          </p>
        ) : null}
      </div>
    </article>
  );
}
