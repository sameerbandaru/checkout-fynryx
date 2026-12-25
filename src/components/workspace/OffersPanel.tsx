'use client';

import React from 'react';
import type { Claim, ComparisonResult, OfferId, TermKey } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { TERM_KEYS } from '@/lib/engine/types';
import { valueKey } from '@/lib/engine/cost';
import { formatDateShort } from '@/lib/engine/dates';
import { Badge, Button, Card, Eyebrow, Icon, Stamp, langClass } from '../ui';
import type { DrawerTarget } from './EvidenceDrawer';
import { useI18n } from '@/lib/i18n';
import type { TKey } from '@/lib/i18n';

const TERM_ORDER: TermKey[] = ['rent', 'deposit', 'early_exit_deduction', 'minimum_stay', 'notice_period', 'other_fees'];

function sourceChip(claim: Claim, t: (k: TKey, v?: Record<string, string | number>) => string): string {
  const where =
    claim.sourceKind === 'voice'
      ? claim.startSec != null
        ? `0:${String(Math.floor(claim.startSec)).padStart(2, '0')}`
        : t('offers.where.audio')
      : claim.sourceKind === 'document' || claim.sourceKind === 'revised_offer'
        ? claim.page
          ? `p.${claim.page}`
          : t('offers.where.document')
        : claim.sourceKind === 'listing'
          ? t('offers.where.listing')
          : claim.sourceKind === 'operator_reply'
            ? t('offers.where.reply')
            : t('offers.where.you');
  const basis = t(`offers.basis.${claim.basis}` as TKey);
  return `${basis} · ${where}`;
}

export function OffersPanel({
  view,
  comparison,
  onOpenEvidence,
  onCorrect,
  onAddEvidence,
  onSelectRevision,
  onAssumeNoFees,
  onRename,
  busy,
}: {
  view: SessionViewData;
  comparison: ComparisonResult;
  onOpenEvidence: (t: DrawerTarget) => void;
  onCorrect: (offerId: OfferId, term: TermKey) => void;
  onAddEvidence: (offerId: OfferId) => void;
  onSelectRevision: (offerId: OfferId, revisionId: string | null) => void;
  onAssumeNoFees: (offerId: OfferId) => void;
  onRename: (offerId: OfferId, name: string) => void;
  busy?: boolean;
}) {
  const { t } = useI18n();
  return (
    <section id="offers" aria-labelledby="offers-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <Eyebrow>{t('offers.eyebrow')}</Eyebrow>
          <h2 id="offers-title" className="mt-1 font-display text-[26px] font-semibold leading-tight sm:text-[30px]" style={{ fontSize: 'clamp(24px, 3vw, 30px)' }}>
            {t('offers.title')}
          </h2>
        </div>
        <p className="max-w-sm text-[13px] leading-snug text-ink-3">{t('offers.hint')}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {(['A', 'B'] as const).map((offerId) => (
          <OfferCard
            key={offerId}
            offerId={offerId}
            view={view}
            comparison={comparison}
            onOpenEvidence={onOpenEvidence}
            onCorrect={onCorrect}
            onAddEvidence={onAddEvidence}
            onSelectRevision={onSelectRevision}
            onAssumeNoFees={onAssumeNoFees}
            onRename={onRename}
            busy={busy}
          />
        ))}
      </div>
    </section>
  );
}

function OfferCard({
  offerId,
  view,
  comparison,
  onOpenEvidence,
  onCorrect,
  onAddEvidence,
  onSelectRevision,
  onAssumeNoFees,
  onRename,
  busy,
}: {
  offerId: OfferId;
  view: SessionViewData;
  comparison: ComparisonResult;
  onOpenEvidence: (t: DrawerTarget) => void;
  onCorrect: (offerId: OfferId, term: TermKey) => void;
  onAddEvidence: (offerId: OfferId) => void;
  onSelectRevision: (offerId: OfferId, revisionId: string | null) => void;
  onAssumeNoFees: (offerId: OfferId) => void;
  onRename: (offerId: OfferId, name: string) => void;
  busy?: boolean;
}) {
  const { session } = view;
  const { t } = useI18n();
  const offer = session.offers[offerId];
  const [editing, setEditing] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState(offer.name);

  const selectedRev = session.selectedRevision[offerId] ?? null;
  const revisions = session.revisions.filter((r) => r.offerId === offerId);
  const selectedRevision = revisions.find((r) => r.id === selectedRev);
  const pendingRevision = revisions.filter((r) => r.id !== selectedRev).slice(-1)[0];
  const resolution = session.resolutions[offerId] ?? {};
  const warnings = comparison.offers[offerId].warnings;

  const conflictTerms = TERM_KEYS.filter((t) => session.findings.some((f) => f.offerId === offerId && f.term === t && f.status === 'conflict'));
  const incompleteTerms = TERM_KEYS.filter((t) => session.findings.some((f) => f.offerId === offerId && f.term === t && f.status === 'incomplete'));

  function submitName() {
    const n = nameDraft.trim();
    setEditing(false);
    if (n && n !== offer.name) onRename(offerId, n);
    else setNameDraft(offer.name);
  }

  return (
    <Card className="flex flex-col overflow-hidden">
      {/* Header */}
      <div className="border-b border-rule px-4 py-3.5 sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={`inline-flex h-6 items-center rounded-md px-1.5 font-mono text-[11px] font-semibold tracking-[0.08em] text-white ${offerId === 'A' ? 'bg-[#2a78d6]' : 'bg-[#c2551c]'}`}>
                PG {offerId}
              </span>
              {editing ? (
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <input
                    autoFocus
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitName();
                      if (e.key === 'Escape') {
                        setNameDraft(offer.name);
                        setEditing(false);
                      }
                    }}
                    onBlur={submitName}
                    maxLength={60}
                    aria-label={t('offers.rename', { name: `PG ${offerId}` })}
                    className="h-8 min-w-0 flex-1 rounded-md border border-rule-strong bg-white px-2 text-[16px] font-semibold"
                  />
                </span>
              ) : (
                <>
                  <h3 className="truncate font-display text-[21px] font-semibold leading-tight">{offer.name}</h3>
                  <button type="button" aria-label={t('offers.rename', { name: offer.name })} onClick={() => { setNameDraft(offer.name); setEditing(true); }} className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink">
                    <Icon name="edit" size={14} />
                  </button>
                </>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-3">
              {offer.location ? <span>{offer.location}</span> : null}
              {offer.synthetic ? <Badge tone="amber">{t('offers.synthetic')}</Badge> : null}
              {conflictTerms.length > 0 ? (
                <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-stamp">{t('offers.conflicts', { n: conflictTerms.length })}</span>
              ) : null}
              {incompleteTerms.length > 0 && conflictTerms.length === 0 ? (
                <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-amber">{t('offers.missing', { n: incompleteTerms.length })}</span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Revision banners */}
        {selectedRevision ? (
          <div className="mt-3 rounded-lg border border-exit/30 bg-exit-tint/70 px-3 py-2 text-[12.5px] leading-snug text-exit-2">
            <div className="flex items-start justify-between gap-2">
              <span className="flex items-start gap-1.5">
                <Icon name="file-check" size={15} className="mt-0.5 shrink-0" />
                <span>
                  <strong>{t('offers.usingRevision')}</strong> — {selectedRevision.summary}.
                </span>
              </span>
              <button type="button" onClick={() => onSelectRevision(offerId, null)} disabled={busy} className="shrink-0 font-medium underline underline-offset-2 hover:text-exit">
                {t('offers.stopUsing')}
              </button>
            </div>
            {warnings.map((w) => (
              <div key={w} className="mt-2 flex items-start gap-1.5 rounded-md bg-amber-tint px-2 py-1.5 text-amber">
                <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        ) : pendingRevision ? (
          <div className="mt-3 rounded-lg border border-exit/30 bg-exit-tint/60 px-3 py-2 text-[12.5px] leading-snug text-exit-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-start gap-1.5">
                <Icon name="file-check" size={15} className="mt-0.5 shrink-0" />
                <span>
                  <strong>{t('offers.revisionReceived')}</strong> — {pendingRevision.summary}. {t('offers.notApplied')}
                </span>
              </span>
              <Button data-testid="offers-use-revision" size="sm" variant="primary" onClick={() => onSelectRevision(offerId, pendingRevision.id)} loading={busy}>
                {t('offers.useRevision')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Terms */}
      <div className="flex-1 divide-y divide-rule/70">
        {TERM_ORDER.map((term) => {
          const all = session.claims.filter((c) => c.offerId === offerId && c.term === term && c.active);
          const visible = all.filter((c) => c.basis !== 'revision' || (c.revisionId && c.revisionId === selectedRev));
          const resolvedId = resolution[term];
          let rows: Claim[];
          const revVisible = visible.filter((c) => c.basis === 'revision');
          const nonRevVisible = visible.filter((c) => c.basis !== 'revision');
          if (resolvedId) {
            const chosen = visible.find((c) => c.id === resolvedId);
            rows = chosen ? [chosen] : [];
          } else if (selectedRev && revVisible.length > 0) {
            rows = revVisible;
          } else {
            const seen = new Map<string, Claim>();
            for (const c of nonRevVisible) {
              const k = valueKey(c.value);
              if (!seen.has(k)) seen.set(k, c);
            }
            rows = [...seen.values()];
          }
          const finding = session.findings.find((f) => f.offerId === offerId && f.term === term);
          const hasConflict = !resolvedId && rows.length > 1;
          const isMissing = rows.length === 0;

          return (
            <div key={term} className="px-4 py-2.5 sm:px-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">{t(`term.${term}` as TKey)}</span>
                  {hasConflict ? <Stamp tone="stamp" className="!text-[9px] !px-1.5 !py-0.5">{t('offers.conflict')}</Stamp> : null}
                  {resolvedId ? <Badge tone="exit">{t('offers.yourBasis')}</Badge> : null}
                  {finding?.status === 'incomplete' && !resolvedId ? <Badge tone="amber">{t('offers.notStated')}</Badge> : null}
                </div>
                {!isMissing && all.length > (resolvedId ? 1 : rows.length) ? (
                  <button type="button" onClick={() => onOpenEvidence({ offerId, term })} className="font-mono text-[10px] uppercase tracking-[0.08em] text-carbon underline underline-offset-2 hover:text-carbon-2">
                    {t('offers.allSources')}
                  </button>
                ) : null}
              </div>

              {isMissing ? (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] text-ink-3">{t('offers.notStatedYet')}</span>
                  <div className="flex gap-1.5">
                    {term === 'other_fees' ? (
                      <Button size="sm" variant="secondary" onClick={() => onAssumeNoFees(offerId)} disabled={busy}>
                        {t('offers.assumeNone')}
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" icon="edit" onClick={() => onCorrect(offerId, term)}>
                      {t('offers.enter')}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-1 space-y-1">
                  {rows.map((claim) => (
                    <button
                      key={claim.id}
                      type="button"
                      onClick={() => onOpenEvidence({ offerId, term, claimId: claim.id })}
                      className="group flex w-full items-center justify-between gap-3 rounded-lg border border-transparent px-1.5 py-1.5 text-left transition-colors hover:border-rule hover:bg-surface-2/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[14.5px] font-medium leading-snug text-ink ${langClass(claim.language)}`}>{claim.label}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-3">
                          <span className={claim.basis === 'promise' ? 'text-stamp' : claim.basis === 'revision' ? 'text-exit' : claim.basis === 'user' ? 'text-amber' : 'text-carbon'}>
                            {sourceChip(claim, t)}
                          </span>
                          {claim.lowConfidence ? <span className="text-amber">· {t('offers.checkConfidence')}</span> : null}
                        </span>
                      </span>
                      <Icon name="chevron-right" size={16} className="shrink-0 text-ink-3 group-hover:text-ink" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-rule bg-surface-2/50 px-4 py-2.5 sm:px-5">
        <Button size="sm" variant="secondary" icon="plus" onClick={() => onAddEvidence(offerId)}>
          {t('offers.addEvidence')}
        </Button>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-3">
          {t('offers.sourcesOnRecord', { n: session.evidence.filter((e) => e.offerId === offerId).length })}
        </span>
      </div>
    </Card>
  );
}
