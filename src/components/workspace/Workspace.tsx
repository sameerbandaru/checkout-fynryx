'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OfferId, TermKey } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { buildComparison } from '@/lib/engine/compare';
import { buildComparisonInput } from '@/lib/engine/explain';
import { formatDateShort } from '@/lib/engine/dates';
import { ApiError, apiFetch, jsonBody } from '@/lib/client/api';
import { SiteHeader } from '../SiteHeader';
import { Button, Card, Eyebrow, Field, Icon, Select, Sheet, Spinner, ToastStack, inputClass, type ToastMessage } from '../ui';
import { VerdictCard } from './VerdictCard';
import { OffersPanel } from './OffersPanel';
import { EvidenceDrawer, type DrawerTarget } from './EvidenceDrawer';
import { CorrectionDialog } from './CorrectionDialog';
import { DepartureExplorer } from './DepartureExplorer';
import { ThresholdLab } from './ThresholdLab';
import { QuestionSection } from './QuestionSection';
import { AddEvidenceSheet } from './AddEvidenceSheet';
import { EvidencePanel, HistoryPanel } from './EvidencePanel';
import { VoiceStayInput } from '../VoiceStayInput';
import { useI18n } from '@/lib/i18n';
import type { UiLang } from '@/lib/i18n';

export function Workspace({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const { lang, setLang, t, apiLang } = useI18n();
  const [view, setView] = React.useState<SessionViewData | null>(null);
  const [loadError, setLoadError] = React.useState<{ status: number; message: string } | null>(null);
  const [previewCheckOut, setPreviewCheckOut] = React.useState<string | null>(null);
  const [drawerTarget, setDrawerTarget] = React.useState<DrawerTarget | null>(null);
  const [correctionTarget, setCorrectionTarget] = React.useState<{ offerId: OfferId; term: TermKey } | null>(null);
  const [addEvidence, setAddEvidence] = React.useState<{ open: boolean; offerId: OfferId; tab?: 'listing' | 'voice' | 'doc' | 'record' | 'manual' }>({ open: false, offerId: 'A' });
  const [busy, setBusy] = React.useState(false);
  const [listening, setListening] = React.useState(false);
  const [translating, setTranslating] = React.useState(false);
  const [stayEditorOpen, setStayEditorOpen] = React.useState(false);
  const [toasts, setToasts] = React.useState<ToastMessage[]>([]);
  const toastId = React.useRef(0);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const versionRef = React.useRef(0);

  const toast = React.useCallback((text: string, tone: 'info' | 'error' | 'success' = 'info') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 8000 : 5500);
  }, []);

  const applyView = React.useCallback((next: SessionViewData) => {
    versionRef.current = next.session.version;
    setView(next);
  }, []);

  // When the UI language changes, re-fetch the session view so dynamic strings
  // (verdict, findings, claim labels, history) come back localized from the server.
  const langRef = React.useRef(lang);
  React.useEffect(() => {
    if (langRef.current === lang) return;
    langRef.current = lang;
    if (lang === 'en') {
      // English is the canonical language stored on the session: re-fetch it untranslated.
      let cancelled = false;
      apiFetch<SessionViewData>(`/api/sessions/${sessionId}`)
        .then((v) => {
          if (!cancelled) applyView(v);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }
    let cancelled = false;
    setTranslating(true);
    apiFetch<SessionViewData>(`/api/sessions/${sessionId}`)
      .then((v) => {
        if (!cancelled) applyView(v);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setTranslating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lang, sessionId, applyView]);

  React.useEffect(() => {
    let cancelled = false;
    apiFetch<SessionViewData>(`/api/sessions/${sessionId}`)
      .then((v) => {
        if (!cancelled) applyView(v);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError) setLoadError({ status: e.status, message: e.message });
        else setLoadError({ status: 0, message: 'Could not load this comparison.' });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, applyView]);

  // Poll for operator replies while a request is open, so the student sees answers arrive.
  const hasOpenRequest = !!view?.session.operatorRequests.some((r) => r.status === 'open');
  React.useEffect(() => {
    if (!hasOpenRequest) return;
    const t = setInterval(() => {
      apiFetch<SessionViewData>(`/api/sessions/${sessionId}`)
        .then((v) => {
          if (v.session.version !== versionRef.current) applyView(v);
        })
        .catch(() => undefined);
    }, 12000);
    return () => clearInterval(t);
  }, [hasOpenRequest, sessionId, applyView]);

  const displayComparison = React.useMemo(() => {
    if (!view) return null;
    if (previewCheckOut && previewCheckOut !== view.session.stay.checkOut) {
      try {
        return buildComparison(buildComparisonInput({ ...view.session, stay: { ...view.session.stay, checkOut: previewCheckOut } }));
      } catch {
        return view.comparison;
      }
    }
    return view.comparison;
  }, [view, previewCheckOut]);

  async function run<T>(fn: () => Promise<T>, errFallback: string): Promise<T | null> {
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : errFallback, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function persistStay(checkOut: string) {
    if (!view) return;
    const next = await run(
      () => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/stay`, { method: 'PATCH', ...jsonBody({ checkIn: view.session.stay.checkIn, checkOut }) }),
      t('ws.toast.stayError'),
    );
    if (next) {
      applyView(next);
      setPreviewCheckOut(null);
      toast(`${t('ws.toast.stayUpdated', { from: formatDateShort(view.session.stay.checkIn), to: formatDateShort(checkOut) })} ${next.comparison.summary}`, 'success');
    }
  }

  async function renameOffer(offerId: OfferId, name: string) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/offers`, { method: 'PATCH', ...jsonBody({ offerId, name }) }), t('ws.toast.renameError'));
    if (next) applyView(next);
  }

  async function chooseClaim(offerId: OfferId, term: TermKey, claimId: string) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/claims`, { method: 'POST', ...jsonBody({ action: 'choose', offerId, term, claimId }) }), t('ws.toast.basisError'));
    if (next) {
      applyView(next);
      toast(`${t('ws.toast.basisUpdated')} ${next.comparison.summary}`, 'success');
    }
  }

  async function revertTerm(offerId: OfferId, term: TermKey) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/claims`, { method: 'POST', ...jsonBody({ action: 'revert', offerId, term }) }), t('ws.toast.revertError'));
    if (next) {
      applyView(next);
      toast(`${t('ws.toast.reverted')} ${next.comparison.summary}`, 'info');
    }
  }

  async function assumeNoFees(offerId: OfferId) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/claims`, { method: 'POST', ...jsonBody({ action: 'assume-no-other-fees', offerId, term: 'other_fees' }) }), t('ws.toast.assumeError'));
    if (next) {
      applyView(next);
      toast(`${t('ws.toast.assumedNoFees', { name: view?.session.offers[offerId].name ?? '' })} ${next.comparison.summary}`, 'success');
    }
  }

  async function selectRevision(offerId: OfferId, revisionId: string | null) {
    setBusy(true);
    try {
      const next = await apiFetch<SessionViewData>(`/api/sessions/${sessionId}/revisions`, { method: 'POST', ...jsonBody({ offerId, revisionId }) });
      applyView(next);
      setDrawerTarget(null);
      toast(`${revisionId ? t('ws.toast.revisionOn') : t('ws.toast.revisionOff')} ${next.comparison.summary}`, 'success');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t('ws.toast.revisionError'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function listen() {
    if (!view || listening) return;
    setListening(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ language: apiLang, checkOut: previewCheckOut ?? undefined }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error?.message ?? 'Spoken playback is unavailable.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      audioRef.current?.pause();
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setListening(false);
      audio.onerror = () => setListening(false);
      await audio.play();
      // Reset after the clip ends (audio 'ended' handles it; fallback timer).
      setTimeout(() => setListening(false), 45000);
    } catch (e) {
      setListening(false);
      toast(e instanceof Error ? e.message : t('ws.toast.listenError'), 'error');
    }
  }

  async function deleteComparison() {
    if (!window.confirm(t('ws.footer.deleteConfirm'))) return;
    try {
      await apiFetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
      router.push('/');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t('ws.toast.deleteError'), 'error');
    }
  }

  if (loadError) {
    return (
      <div className="min-h-full">
        <SiteHeader />
        <main className="mx-auto max-w-xl px-4 py-16 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-rule bg-surface">
            <Icon name="lock" size={24} className="text-ink-2" />
          </div>
          <h1 className="mt-4 font-display text-[28px] font-semibold">{t('ws.notFoundTitle')}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
            {loadError.status === 404 ? t('ws.notFoundBody') : loadError.message}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/" className="inline-flex h-11 items-center gap-2 rounded-lg bg-exit px-4 text-sm font-medium text-white hover:bg-exit-2">
              <Icon name="arrow-right" size={16} /> {t('ws.notFoundGo')}
            </Link>
          </div>
        </main>
      </div>
    );
  }

  if (!view || !displayComparison) {
    return (
      <div className="min-h-full">
        <SiteHeader />
        <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
          <Spinner size={26} className="text-ink-2" />
          <p className="mt-4 text-[15px] text-ink-2">{t('ws.opening')}</p>
        </main>
      </div>
    );
  }

  const { session } = view;
  const cmp = displayComparison;
  const decisiveOffer = cmp.decisive?.offerId;
  const isEmpty = session.evidence.length === 0;

  function scrollTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="min-h-full pb-20 lg:pb-0">
      <SiteHeader
        right={
          <>
            <button
              type="button"
              onClick={() => setStayEditorOpen(true)}
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-rule-strong bg-surface px-2.5 font-mono text-[11.5px] text-ink-2 hover:border-ink hover:text-ink sm:inline-flex"
            >
              <Icon name="clock" size={14} />
              {formatDateShort(session.stay.checkIn)} → {formatDateShort(session.stay.checkOut)}
            </button>
            <label className="relative inline-flex items-center">
              <span className="sr-only">{t('ws.langLabel')}</span>
              <Icon name="speaker" size={15} className="pointer-events-none absolute left-2.5 text-ink-2" />
              <Select
                value={lang}
                onChange={(e) => setLang(e.target.value as UiLang)}
                className="!h-9 !w-[84px] !pl-7 !pr-5 !text-[12px] sm:!w-auto sm:!pl-8 sm:!pr-7 sm:!text-[12.5px]"
                aria-label={t('ws.langLabel')}
              >
                <option value="te">తెలుగు</option>
                <option value="hi">हिंदी</option>
                <option value="en">English</option>
              </Select>
            </label>
            {translating ? (
              <span className="hidden items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-3 sm:inline-flex" role="status">
                <Spinner size={12} /> {t('ws.translating')}
              </span>
            ) : null}
            <Link
              href={`/c/${session.id}/export`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink px-3 text-[13px] font-medium text-paper hover:bg-exit-2"
            >
              <Icon name="share" size={14} />
              <span className="hidden md:inline">{t('ws.export')}</span>
              <span className="md:hidden">{t('ws.exportShort')}</span>
            </Link>
          </>
        }
      />

      <main className="mx-auto w-full max-w-6xl px-3 pt-4 sm:px-6 sm:pt-6">
        {session.isSample ? (
          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/30 bg-amber-wash px-3.5 py-2.5 text-[12.5px] leading-snug text-amber" style={{ background: 'var(--color-amber-tint)' }}>
            <span className="flex items-start gap-2">
              <Icon name="info" size={15} className="mt-0.5 shrink-0" />
              <span>
                <strong>{t('ws.sampleStrong')}</strong>
                <span className="sm:hidden">{t('ws.sampleShort')}</span>
                <span className="hidden sm:inline">{session.replay ? t('ws.sampleLongReplay') : t('ws.sampleLong')}</span>
              </span>
            </span>
            <Link href="/" className="shrink-0 font-medium underline underline-offset-2 hover:text-ink">
              {t('ws.startMine')}
            </Link>
          </div>
        ) : null}
        {session.replay ? (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-stamp/30 bg-stamp-tint/70 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-stamp-2" role="status">
            <Icon name="clock" size={15} className="mt-0.5 shrink-0" />
            <span>
              <strong>{t('ws.replayTitle')}</strong>
              {t('ws.replayBody', { date: formatDateShort(session.replay.savedAt.slice(0, 10)) })}
            </span>
          </div>
        ) : null}

        <VerdictCard
          view={view}
          comparison={cmp}
          previewCheckOut={previewCheckOut}
          onAsk={() => scrollTo('question')}
          onExplore={() => scrollTo('departure')}
          onOpenEvidence={setDrawerTarget}
          onListen={listen}
          listening={listening}
          onSetStay={() => previewCheckOut && persistStay(previewCheckOut)}
          onResetPreview={() => setPreviewCheckOut(null)}
        />

        {isEmpty ? (
          <Card className="mt-8 border-dashed p-5 sm:p-6">
            <Eyebrow>{t('ws.onboard.eyebrow')}</Eyebrow>
            <h2 className="mt-1 font-display text-[24px] font-semibold leading-tight">{t('ws.onboard.title')}</h2>
            <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-2">{t('ws.onboard.body')}</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-4">
              {[
                { label: t('ws.onboard.listing'), icon: 'text' as const, offer: 'A' as OfferId, tab: 'listing' as const },
                { label: t('ws.onboard.voice'), icon: 'mic' as const, offer: 'A' as OfferId, tab: 'voice' as const },
                { label: t('ws.onboard.agreement'), icon: 'photo' as const, offer: 'B' as OfferId, tab: 'doc' as const },
                { label: t('ws.onboard.manual'), icon: 'edit' as const, offer: 'B' as OfferId, tab: 'manual' as const },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => setAddEvidence({ open: true, offerId: b.offer, tab: b.tab })}
                  className="flex items-center gap-2 rounded-xl border border-rule-strong bg-white px-3 py-3 text-left text-[14px] font-medium text-ink hover:border-ink"
                >
                  <Icon name={b.icon} size={18} className="text-ink-2" />
                  {b.label}
                </button>
              ))}
            </div>
          </Card>
        ) : null}

        <div className="mt-8">
          <OffersPanel
            view={view}
            comparison={cmp}
            onOpenEvidence={setDrawerTarget}
            onCorrect={(offerId, term) => setCorrectionTarget({ offerId, term })}
            onAddEvidence={(offerId) => setAddEvidence({ open: true, offerId })}
            onSelectRevision={selectRevision}
            onAssumeNoFees={assumeNoFees}
            onRename={renameOffer}
            busy={busy}
          />
        </div>

        <div className="mt-8">
          <DepartureExplorer
            view={view}
            previewCheckOut={previewCheckOut}
            onPreviewCheckOut={setPreviewCheckOut}
            onPersistStay={persistStay}
            busy={busy}
          />
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_0.65fr] lg:items-start">
          <QuestionSection
            view={view}
            onUpdated={applyView}
            onToast={toast}
            onOpenEvidence={setDrawerTarget}
            onSelectRevision={selectRevision}
            busy={busy}
            highlight
          />
          <div className="space-y-6">
            <ThresholdLab view={view} comparison={cmp} onOpenEvidence={(offerId) => setDrawerTarget({ offerId, term: 'early_exit_deduction' })} />
            <HistoryPanel view={view} />
          </div>
        </div>

        <div className="mt-8">
          <EvidencePanel
            view={view}
            onOpenEvidence={setDrawerTarget}
            onAddEvidence={(offerId) => setAddEvidence({ open: true, offerId })}
            onUpdated={applyView}
            onToast={toast}
          />
        </div>

        {/* Trust footer */}
        <footer className="mt-8 rounded-xl border border-rule bg-surface/70 px-4 py-4 text-[12px] leading-relaxed text-ink-3 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-2xl space-y-1.5">
              <p>
                <strong className="text-ink-2">{t('ws.footer.privacyTitle')}</strong>{t('ws.footer.privacy')}
              </p>
              <p>
                <strong className="text-ink-2">{t('ws.footer.legalTitle')}</strong>{t('ws.footer.legal')}
              </p>
              <p>
                <strong className="text-ink-2">{t('ws.footer.aiTitle')}</strong>
                {t('ws.footer.ai', { calls: view.aiSummary.calls, cost: view.aiSummary.estCostInr.toFixed(2), secs: (view.aiSummary.latencyMs / 1000).toFixed(1) })}
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <Link href={`/c/${session.id}/export`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-rule-strong bg-surface px-3 text-[13px] font-medium text-ink hover:border-ink">
                <Icon name="printer" size={14} /> {t('ws.footer.exportPrint')}
              </Link>
              <button type="button" onClick={deleteComparison} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-stamp/30 bg-surface px-3 text-[13px] font-medium text-stamp hover:bg-stamp-tint">
                <Icon name="trash" size={14} /> {t('ws.footer.delete')}
              </button>
            </div>
          </div>
        </footer>
      </main>

      {/* Mobile quick bar */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-surface/95 px-3 py-2 backdrop-blur lg:hidden" aria-label="Quick navigation">
        <div className="mx-auto flex max-w-md items-center gap-2">
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-2 hover:bg-surface-2">
            <Icon name="scale" size={16} /> {t('ws.nav.verdict')}
          </button>
          <button type="button" onClick={() => scrollTo('departure')} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-2 hover:bg-surface-2">
            <Icon name="clock" size={16} /> {t('ws.nav.departure')}
          </button>
          {decisiveOffer ? (
            <button type="button" onClick={() => scrollTo('question')} className="flex h-11 flex-[1.3] items-center justify-center gap-1.5 rounded-lg bg-exit text-[13px] font-medium text-white hover:bg-exit-2">
              <Icon name="question" size={16} /> {t('ws.nav.ask', { id: decisiveOffer })}
            </button>
          ) : null}
        </div>
      </nav>

      {/* Sheets */}
      <EvidenceDrawer
        view={view}
        target={drawerTarget}
        onClose={() => setDrawerTarget(null)}
        onChooseClaim={chooseClaim}
        onCorrect={(offerId, term) => setCorrectionTarget({ offerId, term })}
        onRevert={revertTerm}
        onSelectRevision={selectRevision}
        busy={busy}
      />
      <CorrectionDialog
        view={view}
        target={correctionTarget}
        onClose={() => setCorrectionTarget(null)}
        onUpdated={(v) => {
          applyView(v);
          setDrawerTarget(null);
        }}
        onToast={toast}
      />
      <AddEvidenceSheet
        view={view}
        open={addEvidence.open}
        initialOfferId={addEvidence.offerId}
        initialTab={addEvidence.tab ?? 'listing'}
        onClose={() => setAddEvidence((a) => ({ ...a, open: false }))}
        onUpdated={applyView}
        onToast={toast}
      />
      <StayEditorSheet
        open={stayEditorOpen}
        onClose={() => setStayEditorOpen(false)}
        view={view}
        onSaved={(next) => {
          applyView(next);
          setPreviewCheckOut(null);
          setStayEditorOpen(false);
          toast(`${t('corr.saved')} ${next.comparison.summary}`, 'success');
        }}
      />

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}

function StayEditorSheet({
  open,
  onClose,
  view,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  view: SessionViewData;
  onSaved: (v: SessionViewData) => void;
}) {
  const { t } = useI18n();
  const [checkIn, setCheckIn] = React.useState(view.session.stay.checkIn);
  const [checkOut, setCheckOut] = React.useState(view.session.stay.checkOut);
  const [city, setCity] = React.useState(view.session.stay.city ?? '');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setCheckIn(view.session.stay.checkIn);
      setCheckOut(view.session.stay.checkOut);
      setCity(view.session.stay.city ?? '');
      setError(null);
    }
  }, [open, view.session.stay]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const next = await apiFetch<SessionViewData>(`/api/sessions/${view.session.id}/stay`, { method: 'PATCH', ...jsonBody({ checkIn, checkOut, city }) });
      onSaved(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('ws.stayError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} width="max-w-md" side="bottom" title={t('ws.stay.title')}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('landing.checkIn')} htmlFor="stay-ci">
            <input id="stay-ci" type="date" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className={inputClass} />
          </Field>
          <Field label={t('landing.checkOut')} htmlFor="stay-co" hint={t('ws.stay.checkOutHint')}>
            <input id="stay-co" type="date" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <VoiceStayInput
          onParsed={(p) => {
            setCheckIn(p.checkIn);
            setCheckOut(p.checkOut);
            if (p.city) setCity(p.city);
          }}
        />
        <Field label={t('landing.cityOptional')} htmlFor="stay-city">
          <input id="stay-city" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} maxLength={60} />
        </Field>
        {error ? <div className="rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-sm text-stamp-2">{error}</div> : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('ws.stay.cancel')}
          </Button>
          <Button type="submit" variant="primary" loading={busy} icon="check">
            {t('ws.stay.save')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
