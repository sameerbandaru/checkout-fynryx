'use client';

import React from 'react';
import { Icon } from '../ui';
import { useI18n } from '@/lib/i18n';

/**
 * Shows the original document page with the region Document AI cited for this claim.
 * Images render directly; PDFs are rendered page-by-page on a canvas with PDF.js.
 */
export function DocumentViewer({
  sessionId,
  evidenceId,
  mime,
  page,
  pageCount,
  bbox,
  title,
}: {
  sessionId: string;
  evidenceId: string;
  mime?: string;
  page?: number | null;
  pageCount?: number;
  bbox?: [number, number, number, number] | null;
  title?: string;
}) {
  const { t } = useI18n();
  const src = `/api/sessions/${sessionId}/media/${evidenceId}`;
  const isPdf = (mime ?? '').toLowerCase().includes('pdf');
  const [zoomed, setZoomed] = React.useState(false);
  const [pdfState, setPdfState] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [pdfPage, setPdfPage] = React.useState(page ?? 1);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const [pdfPages, setPdfPages] = React.useState(pageCount ?? 1);
  const docRef = React.useRef<unknown>(null);

  React.useEffect(() => {
    setPdfPage(page ?? 1);
  }, [page, evidenceId]);

  React.useEffect(() => {
    if (!isPdf) return;
    let cancelled = false;
    setPdfState('loading');
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const loadingTask = pdfjs.getDocument({ url: src, withCredentials: true });
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        docRef.current = pdf;
        setPdfPages(pdf.numPages);
        setPdfState('ready');
      } catch {
        if (!cancelled) setPdfState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isPdf, src]);

  React.useEffect(() => {
    if (!isPdf || pdfState !== 'ready') return;
    let cancelled = false;
    (async () => {
      try {
        const pdf = docRef.current as { getPage: (n: number) => Promise<{ getViewport: (o: { scale: number }) => { width: number; height: number }; render: (o: unknown) => { promise: Promise<void>; cancel: () => void } }> } | null;
        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        if (!pdf || !canvas || !wrap) return;
        const pg = await pdf.getPage(Math.min(Math.max(1, pdfPage), pdfPages));
        const base = pg.getViewport({ scale: 1 });
        const width = Math.max(280, Math.min(wrap.clientWidth || 560, 760));
        const scale = width / base.width;
        const viewport = pg.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${Math.floor(viewport.height / (window.devicePixelRatio || 1))}px`;
        if (cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const task = pg.render({ canvasContext: ctx, viewport, canvas });
        await task.promise;
      } catch {
        if (!cancelled) setPdfState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isPdf, pdfState, pdfPage, pdfPages]);

  const box = bbox && bbox.length === 4 ? bbox : null;
  const zoomOrigin = box ? `${((box[0] + box[2]) / 2) * 100}% ${((box[1] + box[3]) / 2) * 100}%` : '50% 50%';

  return (
    <div className="rounded-xl border border-rule bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-rule bg-surface-2/70 px-3 py-2">
        <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">
          <Icon name="doc" size={14} />
          <span>{isPdf ? t('doc.pageOf', { n: pdfPage, total: pdfPages }) : t('doc.originalDocument')}</span>
          {box ? <span className="text-carbon">· {t('doc.highlight')}</span> : null}
        </div>
        <div className="flex items-center gap-1.5">
          {box ? (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-rule bg-white px-2 text-[12px] font-medium text-ink-2 hover:border-ink hover:text-ink"
            >
              <Icon name="eye" size={14} />
              {zoomed ? t('doc.fitPage') : t('doc.zoomToClause')}
            </button>
          ) : null}
          <a href={src} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-rule bg-white px-2 text-[12px] font-medium text-ink-2 hover:border-ink hover:text-ink">
            <Icon name="external" size={13} />
            {t('doc.original')}
          </a>
        </div>
      </div>

      {isPdf && pdfPages > 1 ? (
        <div className="flex items-center justify-center gap-2 border-b border-rule bg-white px-3 py-1.5 text-[12.5px]">
          <button type="button" disabled={pdfPage <= 1} onClick={() => setPdfPage((p) => p - 1)} className="rounded px-2 py-1 text-ink-2 hover:bg-surface-2 disabled:opacity-30">
            ← {t('doc.previous')}
          </button>
          <span className="font-mono text-ink-3">{pdfPage} / {pdfPages}</span>
          <button type="button" disabled={pdfPage >= pdfPages} onClick={() => setPdfPage((p) => p + 1)} className="rounded px-2 py-1 text-ink-2 hover:bg-surface-2 disabled:opacity-30">
            {t('doc.next')} →
          </button>
        </div>
      ) : null}

      <div className="relative overflow-hidden bg-[#dcd8cc]" style={{ maxHeight: zoomed ? 520 : undefined }}>
        <div
          ref={wrapRef}
          className="relative mx-auto transition-transform duration-300 ease-out"
          style={{ transform: zoomed ? 'scale(1.75)' : 'scale(1)', transformOrigin: zoomOrigin }}
        >
          {isPdf ? (
            <>
              {pdfState === 'loading' ? (
                <div className="flex h-72 items-center justify-center gap-2 p-10 text-sm text-ink-2">
                  <Icon name="doc" size={16} /> {t('doc.rendering')}
                </div>
              ) : null}
              {pdfState === 'error' ? (
                <div className="p-6 text-sm text-ink-2">
                  {t('doc.pdfError')}{' '}
                  <a className="font-medium text-carbon underline" href={src} target="_blank" rel="noreferrer">
                    {t('doc.openPdf')}
                  </a>
                  .
                </div>
              ) : null}
              <canvas ref={canvasRef} className={`mx-auto block ${pdfState === 'ready' ? '' : 'hidden'}`} aria-label={title ? `Page ${pdfPage} of ${title}` : 'Document page'} />
            </>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={title ? `Original document: ${title}` : 'Original document'} className="block h-auto w-full" />
          )}
          {box ? (
            <div
              className="pointer-events-none absolute rounded-[3px] border-2 border-stamp bg-stamp/15 shadow-[0_0_0_9999px_rgba(18,33,30,0.16)]"
              style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${(box[2] - box[0]) * 100}%`, height: `${(box[3] - box[1]) * 100}%` }}
              aria-hidden="true"
            />
          ) : null}
        </div>
      </div>
      <div className="border-t border-rule bg-surface-2/50 px-3 py-2 text-[11.5px] leading-snug text-ink-3">
        {box ? t('doc.regionNote') : t('doc.noRegionNote')}
      </div>
    </div>
  );
}
