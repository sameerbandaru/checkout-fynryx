'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { SessionViewData } from '@/lib/client/types';
import { reportFromView } from '@/lib/client/report';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';
import { ReportView } from '@/components/report/ReportView';
import { Wordmark } from '@/components/SiteHeader';
import { Button, Icon, Spinner, ToastStack, type ToastMessage } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

export default function ExportPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { t } = useI18n();
  const [view, setView] = React.useState<SessionViewData | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [shareUrl, setShareUrl] = React.useState<string | null>(null);
  const [sharing, setSharing] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [toasts, setToasts] = React.useState<ToastMessage[]>([]);
  const toastId = React.useRef(0);

  const toast = (text: string, tone: 'info' | 'error' | 'success' = 'info') => {
    const tid = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id: tid, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== tid)), 5000);
  };

  React.useEffect(() => {
    apiFetch<SessionViewData>(`/api/sessions/${id}`)
      .then(setView)
      .catch((e) => setError(e instanceof ApiError ? e.message : t('export.error')));
  }, [id]);

  async function createShare() {
    setSharing(true);
    try {
      const res = await apiFetch<{ token: string; url: string }>(`/api/sessions/${id}/export`, { method: 'POST', ...jsonBody({}) });
      setShareUrl(`${window.location.origin}${res.url}`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t('export.shareError'), 'error');
    } finally {
      setSharing(false);
    }
  }

  async function copyShare() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(t('q.toast.copyFailed'), 'error');
    }
  }

  const report = React.useMemo(() => (view ? reportFromView(view) : null), [view]);

  return (
    <div className="min-h-full bg-paper">
      <header className="no-print sticky top-0 z-40 border-b border-rule bg-paper/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <Wordmark />
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/c/${id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
              ← {t('export.back').replace('← ', '')}
            </Link>
            <Button size="sm" variant="secondary" icon="printer" onClick={() => window.print()} disabled={!report}>
              {t('export.print')}
            </Button>
            <a href={`/api/sessions/${id}/export`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rule-strong bg-surface px-3 text-[13px] font-medium text-ink hover:border-ink">
              <Icon name="download" size={14} /> {t('export.download')}
            </a>
            <Button size="sm" variant="primary" icon="link" onClick={createShare} loading={sharing} disabled={!report}>
              {t('export.createShare')}
            </Button>
          </div>
        </div>
        {shareUrl ? (
          <div className="border-t border-rule bg-carbon-tint/60">
            <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-2 px-4 py-2 text-[12.5px] text-carbon-2 sm:px-6">
              <Icon name="shield" size={14} />
              <span className="font-medium">{t('export.shareReady')}</span>
              <code className="min-w-0 flex-1 truncate rounded border border-carbon/25 bg-white px-2 py-1 font-mono text-[11.5px]">{shareUrl}</code>
              <Button size="sm" variant="secondary" icon={copied ? 'check' : 'copy'} onClick={copyShare}>
                {copied ? t('export.copied') : t('export.copy')}
              </Button>
              <a href={shareUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-lg border border-rule-strong bg-surface px-2.5 text-[12.5px] font-medium text-ink hover:border-ink">
                <Icon name="external" size={13} /> {t('export.open')}
              </a>
            </div>
          </div>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-5xl px-3 py-5 sm:px-6 sm:py-7 print:p-0">
        {error ? (
          <div className="mx-auto max-w-md rounded-xl border border-stamp/30 bg-stamp-tint p-5 text-center">
            <p className="text-[15px] text-stamp-2">{error}</p>
            <Link href="/" className="mt-3 inline-flex text-[14px] font-medium text-ink underline">{t('ws.notFoundGo')}</Link>
          </div>
        ) : !report ? (
          <div className="flex flex-col items-center py-24 text-ink-2">
            <Spinner size={24} />
            <p className="mt-3 text-[14px]">{t('export.loading')}</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-rule shadow-slip print:rounded-none print:border-0 print:shadow-none">
            <ReportView report={report} />
          </div>
        )}
      </main>
      <ToastStack toasts={toasts} onDismiss={(tid) => setToasts((t) => t.filter((x) => x.id !== tid))} />
    </div>
  );
}
