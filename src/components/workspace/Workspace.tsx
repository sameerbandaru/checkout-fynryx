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

type SpeechLang = 'te-IN' | 'hi-IN' | 'en-IN';

export function Workspace({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [view, setView] = React.useState<SessionViewData | null>(null);
  const [loadError, setLoadError] = React.useState<{ status: number; message: string } | null>(null);
  const [previewCheckOut, setPreviewCheckOut] = React.useState<string | null>(null);
  const [drawerTarget, setDrawerTarget] = React.useState<DrawerTarget | null>(null);
  const [correctionTarget, setCorrectionTarget] = React.useState<{ offerId: OfferId; term: TermKey } | null>(null);
  const [addEvidence, setAddEvidence] = React.useState<{ open: boolean; offerId: OfferId; tab?: 'listing' | 'voice' | 'doc' | 'record' | 'manual' }>({ open: false, offerId: 'A' });
  const [busy, setBusy] = React.useState(false);
  const [listening, setListening] = React.useState(false);
  const [speechLang, setSpeechLang] = React.useState<SpeechLang>('te-IN');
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
      'Could not update the stay.',
    );
    if (next) {
      applyView(next);
      setPreviewCheckOut(null);
      toast(`Stay updated: ${formatDateShort(view.session.stay.checkIn)} → ${formatDateShort(checkOut)}. ${next.comparison.summary}`, 'success');
    }
  }

  async function renameOffer(offerId: OfferId, name: string) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/offers`, { method: 'PATCH', ...jsonBody({ offerId, name }) }), 'Could not rename this PG.');
    if (next) applyView(next);
  }

  async function chooseClaim(offerId: OfferId, term: TermKey, claimId: string) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/claims`, { method: 'POST', ...jsonBody({ action: 'choose', offerId, term, claimId }) }), 'Could not set the basis.');
    if (next) {
      applyView(next);
      toast(`Basis updated. ${next.comparison.summary}`, 'success');
    }
  }

  async function revertTerm(offerId: OfferId, term: TermKey) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/claims`, { method: 'POST', ...jsonBody({ action: 'revert', offerId, term }) }), 'Could not revert.');
    if (next) {
      applyView(next);
      toast(`Reverted to the evidence. ${next.comparison.summary}`, 'info');
    }
  }

  async function assumeNoFees(offerId: OfferId) {
    const next = await run(() => apiFetch<SessionViewData>(`/api/sessions/${sessionId}/claims`, { method: 'POST', ...jsonBody({ action: 'assume-no-other-fees', offerId, term: 'other_fees' }) }), 'Could not save that assumption.');
    if (next) {
      applyView(next);
      toast(`Assumed no other charges for ${view?.session.offers[offerId].name}. ${next.comparison.summary}`, 'success');
    }
  }

  async function selectRevision(offerId: OfferId, revisionId: string | null) {
    setBusy(true);
    try {
      const next = await apiFetch<SessionViewData>(`/api/sessions/${sessionId}/revisions`, { method: 'POST', ...jsonBody({ offerId, revisionId }) });
      applyView(next);
      setDrawerTarget(null);
      toast(revisionId ? `Now using the revised written offer. ${next.comparison.summary}` : `Original terms restored. ${next.comparison.summary}`, 'success');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not change the comparison basis.', 'error');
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
        body: JSON.stringify({ language: speechLang, checkOut: previewCheckOut ?? undefined }),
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
      toast(e instanceof Error ? e.message : 'Spoken playback is unavailable.', 'error');
    }
  }

  async function deleteComparison() {
    if (!window.confirm('Delete this comparison and all its recordings, documents and replies? This cannot be undone.')) return;
    try {
      await apiFetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
      router.push('/');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not delete this comparison.', 'error');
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
          <h1 className="mt-4 font-display text-[28px] font-semibold">This comparison isn’t open in this browser</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
            {loadError.status === 404
              ? 'Comparisons are private to the browser that created them. If you opened a shared link, use the shared report instead. Or start a fresh comparison — the sample is one click away.'
              : loadError.message}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/" className="inline-flex h-11 items-center gap-2 rounded-lg bg-exit px-4 text-sm font-medium text-white hover:bg-exit-2">
              <Icon name="arrow-right" size={16} /> Go to CHECKOUT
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
          <p className="mt-4 text-[15px] text-ink-2">Opening your comparison…</p>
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
              <span className="sr-only">Language for spoken summaries and questions</span>
              <Icon name="speaker" size={15} className="pointer-events-none absolute left-2.5 text-ink-2" />
              <Select
                value={speechLang}
                onChange={(e) => setSpeechLang(e.target.value as SpeechLang)}
                className="!h-9 !w-[84px] !pl-7 !pr-5 !text-[12px] sm:!w-auto sm:!pl-8 sm:!pr-7 sm:!text-[12.5px]"
                aria-label="Language for spoken summaries and questions"
              >
                <option value="te-IN">తెలుగు</option>
                <option value="hi-IN">हिंदी</option>
                <option value="en-IN">English</option>
              </Select>
            </label>
            <Link
              href={`/c/${session.id}/export`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink px-3 text-[13px] font-medium text-paper hover:bg-exit-2"
            >
              <Icon name="share" size={14} />
              <span className="hidden md:inline">Share &amp; export</span>
              <span className="md:hidden">Export</span>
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
                <strong>Synthetic sample</strong>
                <span className="sm:hidden"> — fictional PG, voice note and documents.</span>
                <span className="hidden sm:inline">
                  {' '}— Sai Krupa PG, Lakeview PG, the voice note and the documents are fictional and created for this demo.{' '}
                  {session.replay ? 'Saved real results are shown because the live AI service was unavailable.' : 'Every artifact still runs through the live pipeline.'}
                </span>
              </span>
            </span>
            <Link href="/" className="shrink-0 font-medium underline underline-offset-2 hover:text-ink">
              Start my own
            </Link>
          </div>
        ) : null}
        {session.replay ? (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-stamp/30 bg-stamp-tint/70 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-stamp-2" role="status">
            <Icon name="clock" size={15} className="mt-0.5 shrink-0" />
            <span>
              <strong>Saved real run, not live processing.</strong> The live AI service was unavailable when this sample opened. The transcripts, extracted terms and conflict signals were produced by a real Sarvam run on {formatDateShort(session.replay.savedAt.slice(0, 10))} and are labelled as saved results. New questions, translations and replies will run live when the provider is available.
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
            <Eyebrow>Bring the evidence together</Eyebrow>
            <h2 className="mt-1 font-display text-[24px] font-semibold leading-tight">Start with what the operator told you</h2>
            <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-2">
              Add the listing, the operator’s voice note and the written terms for each PG. CHECKOUT extracts every term, ties it to its source and flags contradictions — then you can compare.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-4">
              {[
                { label: 'Paste a listing', icon: 'text' as const, offer: 'A' as OfferId, tab: 'listing' as const },
                { label: 'Add a voice note', icon: 'mic' as const, offer: 'A' as OfferId, tab: 'voice' as const },
                { label: 'Add an agreement', icon: 'photo' as const, offer: 'B' as OfferId, tab: 'doc' as const },
                { label: 'Enter terms by hand', icon: 'edit' as const, offer: 'B' as OfferId, tab: 'manual' as const },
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
                <strong className="text-ink-2">Privacy:</strong> your recordings, documents and replies are private to this browser session. Operator links show only the question, their PG’s name and your stay dates. Nothing is shared unless you create a share link, and shared reports exclude recordings and personal details.
              </p>
              <p>
                <strong className="text-ink-2">Not legal advice:</strong> CHECKOUT compares the terms you provide. It cannot establish whether a clause is enforceable or guarantee that a deposit will be refunded.
              </p>
              <p>
                <strong className="text-ink-2">AI usage:</strong> {view.aiSummary.calls} Sarvam calls for this comparison · est. ₹{view.aiSummary.estCostInr.toFixed(2)} · {(view.aiSummary.latencyMs / 1000).toFixed(1)}s total model time. Money is calculated by deterministic code, not by a model.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <Link href={`/c/${session.id}/export`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-rule-strong bg-surface px-3 text-[13px] font-medium text-ink hover:border-ink">
                <Icon name="printer" size={14} /> Export &amp; print
              </Link>
              <button type="button" onClick={deleteComparison} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-stamp/30 bg-surface px-3 text-[13px] font-medium text-stamp hover:bg-stamp-tint">
                <Icon name="trash" size={14} /> Delete everything
              </button>
            </div>
          </div>
        </footer>
      </main>

      {/* Mobile quick bar */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-surface/95 px-3 py-2 backdrop-blur lg:hidden" aria-label="Quick navigation">
        <div className="mx-auto flex max-w-md items-center gap-2">
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-2 hover:bg-surface-2">
            <Icon name="scale" size={16} /> Verdict
          </button>
          <button type="button" onClick={() => scrollTo('departure')} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-2 hover:bg-surface-2">
            <Icon name="clock" size={16} /> Departure
          </button>
          {decisiveOffer ? (
            <button type="button" onClick={() => scrollTo('question')} className="flex h-11 flex-[1.3] items-center justify-center gap-1.5 rounded-lg bg-exit text-[13px] font-medium text-white hover:bg-exit-2">
              <Icon name="question" size={16} /> Ask PG {decisiveOffer}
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
          toast(`Stay saved. ${next.comparison.summary}`, 'success');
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
      setError(err instanceof ApiError ? err.message : 'Could not save the stay.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} width="max-w-md" side="bottom" title="Your stay">
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Check-in" htmlFor="stay-ci">
            <input id="stay-ci" type="date" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Check-out (exclusive)" htmlFor="stay-co" hint="The day you hand the keys back — that night is not charged.">
            <input id="stay-co" type="date" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="City (optional)" htmlFor="stay-city">
          <input id="stay-city" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} maxLength={60} />
        </Field>
        {error ? <div className="rounded-lg border border-stamp/30 bg-stamp-tint px-3 py-2 text-sm text-stamp-2">{error}</div> : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy} icon="check">
            Save stay
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
