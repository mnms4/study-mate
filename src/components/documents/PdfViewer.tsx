import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { useI18n } from '@/i18n/context';
import { pdfjsLib } from '@/services/document-processing/pdf-client';
import { readableError } from '@/utils/files';
import { cn } from '@/utils/cn';

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.4;
const ZOOM_STEP = 0.2;

export interface PdfViewerProps {
  blob: Blob;
  /** Controlled page. Omit to let the viewer manage its own page. */
  page?: number;
  onPageChange?: (page: number) => void;
}

export function PdfViewer({ blob, page: controlledPage, onPageChange }: PdfViewerProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [internalPage, setInternalPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const page = controlledPage ?? internalPage;
  const goToPage = (next: number) => {
    setInternalPage(next);
    onPageChange?.(next);
  };

  useEffect(() => {
    let cancelled = false;
    let loading: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    let loadedDocument: PDFDocumentProxy | null = null;

    setPdf(null);
    setError(null);
    setInternalPage(1);
    setZoom(1);

    void (async () => {
      try {
        const data = new Uint8Array(await blob.arrayBuffer());
        loading = pdfjsLib.getDocument({ data, isEvalSupported: false });
        loadedDocument = await loading.promise;
        if (cancelled) {
          void loadedDocument.destroy();
          return;
        }
        setPdf(loadedDocument);
      } catch (caught) {
        if (!cancelled) setError(readableError(caught));
      }
    })();

    return () => {
      cancelled = true;
      void loading?.destroy();
    };
  }, [blob]);

  // Fit the page to the available width; zoom multiplies on top of that.
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    void pdf.getPage(page).then((pdfPage) => {
      if (cancelled) return;
      const width = containerRef.current?.clientWidth ?? 0;
      const baseWidth = pdfPage.getViewport({ scale: 1 }).width;
      if (width > 0 && baseWidth > 0) setFitScale(width / baseWidth);
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, page]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | null =
      null;

    void (async () => {
      setRendering(true);
      try {
        const pdfPage = await pdf.getPage(page);
        if (cancelled) return;
        const viewport = pdfPage.getViewport({ scale: fitScale * zoom });
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        renderTask = pdfPage.render({
          canvasContext: context,
          viewport,
          transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
        });
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      } catch (caught) {
        const name = (caught as { name?: string }).name ?? '';
        if (!cancelled && name !== 'RenderingCancelledException') {
          setError(readableError(caught));
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, page, zoom, fitScale]);

  if (error) {
    return (
      <Notice tone="danger" title={t('document.viewer.renderError')}>
        <p className="break-words">{error}</p>
      </Notice>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('document.viewer.previousPage')}
            disabled={page <= 1}
            onClick={() => goToPage(Math.max(1, page - 1))}
          >
            <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
          <span aria-live="polite" className="min-w-28 text-center text-xs font-medium text-muted-foreground">
            {t('document.viewer.page', { current: page, total: pdf?.numPages ?? 0 })}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('document.viewer.nextPage')}
            disabled={!pdf || page >= pdf.numPages}
            onClick={() => goToPage(Math.min(pdf?.numPages ?? page, page + 1))}
          >
            <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('document.viewer.zoomOut')}
            disabled={zoom <= MIN_ZOOM}
            onClick={() => setZoom((current) => Math.max(MIN_ZOOM, Number((current - ZOOM_STEP).toFixed(2))))}
          >
            <Minus className="size-4" aria-hidden="true" />
          </Button>
          <span className="min-w-12 text-center text-xs font-medium tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('document.viewer.zoomIn')}
            disabled={zoom >= MAX_ZOOM}
            onClick={() => setZoom((current) => Math.min(MAX_ZOOM, Number((current + ZOOM_STEP).toFixed(2))))}
          >
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative max-h-[72vh] overflow-auto rounded-xl border border-border bg-muted/50 p-3 sm:p-4"
      >
        {!pdf ? <Skeleton className="mx-auto h-[60vh] w-full max-w-2xl" /> : null}
        <canvas
          ref={canvasRef}
          className={cn('mx-auto block max-w-none rounded-md bg-white shadow-sm', !pdf && 'hidden')}
          aria-label={t('document.viewer.page', { current: page, total: pdf?.numPages ?? 0 })}
        />
        {pdf && rendering ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="rounded-full bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-sm">
              {t('common.loading')}
            </span>
          </div>
        ) : null}
      </div>
      <p className="text-center text-[11px] text-muted-foreground">{t('document.viewer.localNote')}</p>
    </div>
  );
}
