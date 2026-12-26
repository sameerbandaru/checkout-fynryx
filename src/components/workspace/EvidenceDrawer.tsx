'use client';

import React from 'react';
import type { Claim, OfferId, TermKey } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { Badge, Button, Icon, Sheet, Stamp, langClass } from '../ui';
import { TranscriptPlayer } from './TranscriptPlayer';
import { useI18n } from '@/lib/i18n';
import type { TKey } from '@/lib/i18n';
import { DocumentViewer } from './DocumentViewer';

export const TERM_LABELS: Record<TermKey, string> = {
  rent: 'Monthly rent',
  deposit: 'Security deposit',
  early_exit_deduction: 'Deposit if you leave early',
  minimum_stay: 'Minimum stay',
  notice_period: 'Notice period',
  other_fees: 'Other charges',
};

const BASIS_BADGE: Record<string, { label: string; tone: 'carbon' | 'stamp' | 'amber' | 'neutral' | 'exit' }> = {
  written: { label: 'Written', tone: 'carbon' },
  promise: { label: 'Spoken promise', tone: 'stamp' },
  listing: { label: 'Listing', tone: 'neutral' },
  message: { label: 'Message', tone: 'amber' },
  revision: { label: 'Revised written offer', tone: 'exit' },
  user: { label: 'Your assumption', tone: 'amber' },
};

const STATUS_STAMP: Record<string, { label: string; tone: 'stamp' | 'exit' | 'amber' | 'carbon' | 'muted' }> = {
  conflict: { label: 'Conflict', tone: 'stamp' },
  agree: { label: 'Agrees', tone: 'exit' },
  incomplete: { label: 'Incomplete', tone: 'amber' },
  conditional: { label: 'Conditional', tone: 'amber' },
  different_scope: { label: 'Different scope', tone: 'carbon' },
};

export interface DrawerTarget {
  offerId: OfferId;
  term: TermKey;
  claimId?: string;
}

export function EvidenceDrawer({
  view,
  target,
  onClose,
  onChooseClaim,
  onCorrect,
  onRevert,
  onSelectRevision,
  busy,
}: {
  view: SessionViewData;
  target: DrawerTarget | null;
  onClose: () => void;
  onChooseClaim: (offerId: OfferId, term: TermKey, claimId: string) => Promise<void>;
  onCorrect: (offerId: OfferId, term: TermKey) => void;
  onRevert: (offerId: OfferId, term: TermKey) => Promise<void>;
  onSelectRevision: (offerId: OfferId, revisionId: string | null) => Promise<void>;
  busy?: boolean;
}) {
  const { session, comparison } = view;
  const { t } = useI18n();
  const termLabel = (term: TermKey) => t(`term.${term}` as TKey);
  const statusLabel = (status: string) => t(`drawer.status.${status}` as TKey);
  const offer = target ? session.offers[target.offerId] : null;
  const claims = React.useMemo(() => {
    if (!target) return [];
    const list = session.claims.filter((c) => c.offerId === target.offerId && c.term === target.term && c.active);
    const effectiveIds = new Set<string>();
    for (const s of comparison.offers[target.offerId].scenarios) {
      const b = s.basisByTerm[target.term];
      if (b) effectiveIds.add(b.claimId);
    }
    const resolution = session.resolutions[target.offerId]?.[target.term];
    const rank = (c: Claim) => {
      if (target.claimId && c.id === target.claimId) return 0;
      if (resolution && c.id === resolution) return 1;
      if (effectiveIds.has(c.id)) return 2;
      return 3;
    };
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [session, comparison, target]);

  const finding = target ? session.findings.find((f) => f.offerId === target.offerId && f.term === target.term) : null;
  const resolution = target ? session.resolutions[target.offerId]?.[target.term] : undefined;
  const effectiveIds = React.useMemo(() => {
    const set = new Set<string>();
    if (!target) return set;
    for (const s of comparison.offers[target.offerId].scenarios) {
      const b = s.basisByTerm[target.term];
      if (b) set.add(b.claimId);
    }
    return set;
  }, [comparison, target]);

  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      width="max-w-2xl"
      title={
        target && offer ? (
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-3">
              PG {target.offerId} · {offer.name}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="font-display text-[22px] font-semibold leading-tight">{termLabel(target.term)}</span>
              {finding ? <Stamp tone={STATUS_STAMP[finding.status].tone} flat>{statusLabel(finding.status)}</Stamp> : null}
            </div>
          </div>
        ) : (
          ''
        )
      }
      footer={
        target && offer ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon="edit" onClick={() => onCorrect(target.offerId, target.term)}>
                {t('drawer.correctTerm')}
              </Button>
              {resolution ? (
                <Button variant="ghost" size="sm" icon="rotate" onClick={() => onRevert(target.offerId, target.term)} loading={busy}>
                  {t('drawer.revert')}
                </Button>
              ) : null}
            </div>
            <Button variant="ghost" size="sm" onClick={onClose}>
              {t('drawer.close')}
            </Button>
          </div>
        ) : null
      }
    >
      {target && offer ? (
        <div className="space-y-4">
          {/* Finding */}
          {finding ? (
            <div
              className={`rounded-xl border px-4 py-3.5 ${
                finding.status === 'conflict'
                  ? 'border-stamp/30 bg-stamp-tint/60'
                  : finding.status === 'agree'
                    ? 'border-exit/25 bg-exit-tint/60'
                    : 'border-amber/30 bg-amber-tint/60'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <Icon name={finding.status === 'conflict' ? 'alert' : finding.status === 'agree' ? 'check' : 'info'} size={18} className={`mt-0.5 shrink-0 ${finding.status === 'conflict' ? 'text-stamp' : finding.status === 'agree' ? 'text-exit' : 'text-amber'}`} />
                <div className="min-w-0">
                  <p className="text-[15px] font-medium leading-snug text-ink">{finding.explanation}</p>
                  {finding.prism ? (
                    <div className="mt-2.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-2">
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-3">{t('drawer.prismSignal')}</span>
                        {Object.entries(finding.prism.probabilities)
                          .sort((a, b) => b[1] - a[1])
                          .slice(0, 3)
                          .map(([k, v]) => (
                            <span key={k} className="inline-flex items-center gap-1.5">
                              <span className={`inline-block h-1.5 w-6 rounded-full ${k === 'conflict' ? 'bg-stamp' : 'bg-carbon'}`} style={{ opacity: 0.35 + 0.65 * v }} />
                              <span>{t(`drawer.prob.${k}` as TKey)}</span>
                              <span className="tnum font-mono text-ink">{Math.round(v * 100)}%</span>
                            </span>
                          ))}
                      </div>
                      <p className="mt-1 text-[11.5px] leading-snug text-ink-3">
                        {t('drawer.prismNote')}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {resolution ? (
            <div className="flex items-center gap-2 rounded-lg border border-exit/25 bg-exit-tint/50 px-3 py-2 text-[13px] text-exit-2">
              <Icon name="check" size={15} />
              {t('drawer.chooseNote')}
            </div>
          ) : null}

          {claims.length === 0 ? (
            <div className="rounded-xl border border-dashed border-rule-strong bg-surface-2/50 px-4 py-6 text-center">
              <p className="text-[15px] text-ink-2">{t('drawer.noSource')}</p>
              <Button variant="secondary" size="sm" icon="edit" className="mt-3" onClick={() => onCorrect(target.offerId, target.term)}>
                {t('drawer.enterYourself')}
              </Button>
            </div>
          ) : null}

          {claims.map((claim) => {
            const ev = claim.evidenceId ? session.evidence.find((e) => e.id === claim.evidenceId) : null;
            const inUse = effectiveIds.has(claim.id);
            const badge = BASIS_BADGE[claim.basis] ?? { label: claim.basis, tone: 'neutral' as const };
            const isRevision = claim.basis === 'revision';
            const revisionSelected = claim.revisionId && session.selectedRevision[target.offerId] === claim.revisionId;
            const revision = claim.revisionId ? session.revisions.find((r) => r.id === claim.revisionId) : null;
            return (
              <div key={claim.id} className={`rounded-xl border ${inUse ? 'border-ink/25 bg-white' : 'border-rule bg-surface-2/40'} overflow-hidden`}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                    {ev ? <span className="text-[12.5px] text-ink-2">{ev.title}</span> : <span className="text-[12.5px] text-ink-2">{t('drawer.enteredByYou')}</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {inUse ? <Badge tone="exit" icon="check">{t('drawer.inUse')}</Badge> : <Badge tone="neutral">{t('drawer.notInUse')}</Badge>}
                    {claim.lowConfidence ? <Badge tone="amber" icon="alert">{t('drawer.checkThis')}</Badge> : null}
                  </div>
                </div>

                <div className="space-y-3 px-4 py-3.5">
                  {claim.scope && (claim.scope.checkIn || claim.scope.maxMonths) ? (
                    <div className="rounded-lg bg-carbon-tint/60 px-3 py-2 text-[12.5px] text-carbon-2">
                      <strong>{t('drawer.scopeLabel')}</strong>{' '}
                      {claim.scope.checkIn && claim.scope.checkOut
                        ? t('drawer.scopeStay', { from: claim.scope.checkIn, to: claim.scope.checkOut })
                        : claim.scope.maxMonths
                          ? t('drawer.scopeMax', { n: claim.scope.maxMonths })
                          : t('drawer.scopeLimited')}
                      {claim.scope.note ? ` — ${claim.scope.note}` : ''}
                    </div>
                  ) : null}

                  {ev?.triage ? (
                    <div className="flex items-start gap-1.5 rounded-lg border border-carbon/25 bg-carbon-tint/60 px-3 py-2 text-[12.5px] leading-snug text-carbon-2">
                      <Icon name="zap" size={14} className="mt-0.5 shrink-0" />
                      <span>
                        {t('drawer.clefLine', {
                          kind: t(`ev.clefKind.${ev.triage.docKind}` as never),
                          p: Math.round(ev.triage.docKindProb * 100),
                          l: ev.triage.legibleProb !== null ? Math.round(ev.triage.legibleProb * 100) : '—',
                        })}
                      </span>
                    </div>
                  ) : null}
                  {ev?.qualityNote ? (
                    <div className="flex items-start gap-1.5 rounded-lg border border-amber/40 bg-amber-tint/70 px-3 py-2 text-[12.5px] leading-snug text-amber">
                      <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                      <span>{ev.qualityNote} Compare the highlighted passage with the extracted value before relying on it.</span>
                    </div>
                  ) : null}

                  {/* Source viewer */}
                  {ev?.kind === 'voice' && ev.words && ev.transcript ? (
                    <TranscriptPlayer
                      sessionId={session.id}
                      evidenceId={ev.id}
                      words={ev.words}
                      transcript={ev.transcript}
                      transcriptTranslation={ev.transcriptTranslation}
                      language={ev.language}
                      startSec={claim.startSec}
                      endSec={claim.endSec}
                    />
                  ) : ev?.kind === 'document' ? (
                    <DocumentViewer
                      sessionId={session.id}
                      evidenceId={ev.id}
                      mime={ev.mime}
                      page={claim.page}
                      pageCount={ev.pageCount}
                      bbox={claim.bbox}
                      title={ev.title}
                    />
                  ) : ev?.kind === 'text' && ev.text ? (
                    <QuoteFromText text={ev.text} quote={claim.quote} translation={ev.textTranslation} language={ev.language} />
                  ) : (
                    <div className="rounded-lg border border-rule bg-surface-2 px-3 py-2.5 text-[13.5px] text-ink-2">
                      <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-3">{t('drawer.yourNote')}</span>
                      <p className="mt-1">{claim.quote}</p>
                    </div>
                  )}

                  {/* Claim summary */}
                  <div>
                    <div className="font-display text-[19px] font-semibold leading-snug text-ink">{claim.label}</div>
                    {ev?.kind !== 'voice' && ev?.kind !== 'text' ? (
                      <blockquote className={`mt-1.5 border-l-2 border-carbon/60 pl-3 text-[14px] leading-relaxed text-ink-2 ${langClass(claim.language)}`} lang={claim.language?.startsWith('te') ? 'te' : claim.language?.startsWith('hi') ? 'hi' : undefined}>
                        “{claim.quote}”
                        {claim.quoteTranslation && claim.quoteTranslation !== claim.quote ? <span className="mt-1 block text-ink-3">{claim.quoteTranslation}</span> : null}
                      </blockquote>
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-3">
                      <span>{t('drawer.confidence', { p: Math.round(claim.confidence * 100) })}</span>
                      {claim.page ? <span>{t('drawer.page', { n: claim.page })}</span> : null}
                      {claim.startSec !== null && claim.startSec !== undefined ? <span>{t('drawer.audio', { a: claim.startSec.toFixed(1), b: (claim.endSec ?? claim.startSec).toFixed(1) })}</span> : null}
                      {claim.extractedBy ? (
                        <span>
                          {claim.extractedBy === 'user'
                            ? t('drawer.enteredByYou')
                            : claim.extractedBy === 'document-ai'
                              ? t('drawer.extractedBy.document')
                              : claim.extractedBy === 'operator-reply'
                                ? t('drawer.extractedBy.reply')
                                : t('drawer.extractedBy.sarvam')}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {isRevision && revision && !revisionSelected ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-exit/25 bg-exit-tint/50 px-3 py-2.5 text-[13px] text-exit-2">
                      <span>{t('drawer.revisionNotApplied')}</span>
                      <Button variant="primary" size="sm" onClick={() => onSelectRevision(target.offerId, revision.id)} loading={busy}>
                        {t('drawer.useRevision')}
                      </Button>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {!resolution && claims.length > 1 && !inUse ? (
                      <Button variant="secondary" size="sm" icon="check" onClick={() => onChooseClaim(target.offerId, target.term, claim.id)} loading={busy}>
                        {t('drawer.useAsBasis')}
                      </Button>
                    ) : null}
                    {!resolution && claims.length > 1 && inUse ? (
                      <span className="text-[12px] text-ink-3">{t('drawer.oneOfReadings')}</span>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          <p className="text-[12px] leading-relaxed text-ink-3">{t('drawer.footerNote')}</p>
        </div>
      ) : null}
    </Sheet>
  );
}

function QuoteFromText({ text, quote, translation, language }: { text: string; quote: string; translation?: string; language?: string }) {
  const { t } = useI18n();
  const idx = React.useMemo(() => {
    const direct = text.indexOf(quote);
    if (direct >= 0) return direct;
    // Case-insensitive fallback
    const lower = text.toLowerCase();
    return lower.indexOf(quote.toLowerCase());
  }, [text, quote]);
  const before = idx >= 0 ? text.slice(0, idx) : '';
  const hit = idx >= 0 ? text.slice(idx, idx + quote.length) : quote;
  const after = idx >= 0 ? text.slice(idx + quote.length) : '';
  return (
    <div className="rounded-xl border border-rule bg-white px-4 py-3.5">
      <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">{t('drawer.fromPasted')}</div>
      <p className={`whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink-2 ${langClass(language)}`} lang={language?.startsWith('te') ? 'te' : language?.startsWith('hi') ? 'hi' : undefined}>
        {before}
        <mark className="rounded-sm bg-amber-tint px-0.5 text-ink decoration-amber decoration-2 underline-offset-4">{hit}</mark>
        {after}
      </p>
      {translation ? (
        <details className="mt-2 text-[13px] text-ink-2">
          <summary className="cursor-pointer font-medium text-carbon">{t('player.showTranslation')}</summary>
          <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">{translation}</p>
        </details>
      ) : null}
    </div>
  );
}
