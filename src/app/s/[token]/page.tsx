'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { reportFromSnapshot, type ShareSnapshotData } from '@/lib/client/report';
import { ReportView } from '@/components/report/ReportView';
import { Wordmark } from '@/components/SiteHeader';
import { Spinner } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

export default function SharedReportPage() {
  const params = useParams<{ token: string }>();
  const { t } = useI18n();
  const [snap, setSnap] = React.useState<ShareSnapshotData | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetch(`/api/share/${params.token}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j?.error?.message ?? 'This shared comparison was not found.');
        setSnap(j as ShareSnapshotData);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'This shared comparison was not found.'));
  }, [params.token]);

  const report = React.useMemo(() => (snap ? reportFromSnapshot(snap) : null), [snap]);

  return (
    <div className="min-h-full bg-paper">
      <header className="no-print sticky top-0 z-40 border-b border-rule bg-paper/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <Wordmark />
          <div className="flex items-center gap-2">
            <span className="hidden font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-3 sm:inline">{t('share.badge')}</span>
            <Link href="/" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-exit px-3 text-[13px] font-medium text-white hover:bg-exit-2">
              {t('share.cta')}
            </Link>
          </div>
        </div>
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
            <p className="mt-3 text-[14px]">{t('share.loading')}</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-rule shadow-slip print:rounded-none print:border-0 print:shadow-none">
            <ReportView report={report} />
          </div>
        )}
      </main>
    </div>
  );
}
