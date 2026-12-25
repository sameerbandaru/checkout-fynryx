'use client';

import React from 'react';
import Link from 'next/link';
import type { ComparisonResult, OfferId, OfferScenario } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { formatDateShort, formatDuration } from '@/lib/engine/dates';
import { Button, Eyebrow, Icon, Money, Stamp } from '../ui';
import type { DrawerTarget } from './EvidenceDrawer';

function scenarioShortLabel(s: OfferScenario): string {
  const bases = Object.values(s.basisByTerm).map((b) => b.basis);
  if (bases.includes('promise')) return 'If the voice promise holds';
  if (bases.includes('revision')) return 'With the revised written offer';
  if (bases.includes('user')) return 'Using your assumption';
  if (bases.includes('message')) return 'Using the operator’s message';
  if (bases.includes('listing')) return 'From the listing';
  if (bases.includes('written')) return 'Under the written agreement';
  return 'Stated terms';
}

function billLines(s: OfferScenario, months: number) {
  const c = s.cost;
  const rent = s.resolved.rent?.amountPaise;
  return {
    rentLabel: rent && months > 0 ? `${months} × ₹${new Intl.NumberFormat('en-IN').format(rent / 100)}` : 'Rent',
    rentPaise: c.rentPaise,
    feesPaise: c.feesPaise,
    deductionPaise: c.deductionPaise,
    netPaise: c.netPaise,
    upfrontPaise: c.upfrontPaise,
    depositReturnPaise: c.depositReturnPaise,
    missing: c.missing,
  };
}

export function VerdictCard({
  view,
  comparison,
  previewCheckOut,
  onAsk,
  onExplore,
  onOpenEvidence,
  onListen,
  listening,
  onSetStay,
  onResetPreview,
}: {
  view: SessionViewData;
  comparison: ComparisonResult;
  previewCheckOut?: string | null;
  onAsk: () => void;
  onExplore: () => void;
  onOpenEvidence: (t: DrawerTarget) => void;
  onListen: () => void;
  listening: boolean;
  onSetStay?: () => void;
  onResetPreview?: () => void;
}) {
  const { session } = view;
  const name = (id: OfferId) => session.offers[id].name;
  const duration = formatDuration(comparison.stayMath);
  const months = comparison.stayMath.wholeMonths;
  const isPreview = !!previewCheckOut && previewCheckOut !== session.stay.checkOut;

  const stamp =
    comparison.status === 'unresolved'
      ? { label: 'No winner yet', tone: 'stamp' as const }
      : comparison.status === 'winner'
        ? { label: 'Decided', tone: 'exit' as const }
        : comparison.status === 'tie'
          ? { label: 'Exact tie', tone: 'amber' as const }
          : { label: 'Not enough info', tone: 'amber' as const };

  const decisive = comparison.decisive;
  const decisiveOffer = decisive?.offerId;
  const decisiveClaimId =
    decisiveOffer ? comparison.offers[decisiveOffer].scenarios[0]?.basisByTerm.early_exit_deduction?.claimId : undefined;

  const primaryA = comparison.offers.A.scenarios[0];
  const primaryB = comparison.offers.B.scenarios[0];
  const upfrontA = primaryA?.cost.upfrontPaise;
  const upfrontB = primaryB?.cost.upfrontPaise;

  return (
    <section className="relative" aria-labelledby="verdict-title">
      <div className="scallop rounded-t-2xl border border-rule bg-surface px-5 pb-9 pt-5 shadow-lift sm:px-7 sm:pt-6" style={{ ['--scallop-color' as string]: 'var(--color-surface)' }}>
        {/* Preview bar */}
        {isPreview ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-carbon/30 bg-carbon-tint px-3 py-2 text-[13px] text-carbon-2">
            <span className="flex items-center gap-2">
              <Icon name="clock" size={15} />
              Previewing a check-out on <strong>{formatDateShort(previewCheckOut!)}</strong> ({duration}). Your saved stay is still {formatDateShort(session.stay.checkOut)}.
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="carbon" onClick={onSetStay}>Use this date</Button>
              <Button size="sm" variant="ghost" onClick={onResetPreview}>Reset</Button>
            </span>
          </div>
        ) : null}

        {/* Top row */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>The verdict</Eyebrow>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[12px] text-ink-2">
              <span className="font-medium text-ink">{formatDateShort(comparison.stay.checkIn)} → {formatDateShort(comparison.stay.checkOut)}</span>
              <span className="text-ink-3">·</span>
              <span>{duration}</span>
              {session.stay.city ? (<><span className="text-ink-3">·</span><span>{session.stay.city}</span></>) : null}
              {session.isSample ? (
                <span className="ml-1 rounded border border-amber/40 bg-amber-tint px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-amber">Synthetic sample</span>
              ) : null}
            </div>
          </div>
          <Stamp tone={stampTone(stamp.tone)} key={stamp.label + comparison.status} className="animate-stamp mt-1">
            {stamp.label}
          </Stamp>
        </div>

        {/* Headline + outcomes */}
        <div className="mt-5">
          {comparison.status === 'unresolved' ? (
            <>
              <h1 id="verdict-title" className="max-w-3xl font-display text-[30px] font-semibold leading-[1.1] tracking-[-0.01em] sm:text-[40px]">
                No winner yet — <span className="whitespace-nowrap">one number</span> decides it.
              </h1>
              <div className="mt-4 space-y-2">
                {comparison.pairs.map((p) => {
                  const winnerName = p.winner === 'A' || p.winner === 'B' ? name(p.winner) : p.winner === 'tie' ? 'Exact tie' : 'Cannot compare';
                  const tone = p.winner === 'A' ? 'text-carbon' : p.winner === 'B' ? 'text-[#a84a17]' : 'text-ink-2';
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => {
                        const offerId: OfferId = p.label.includes(name('B')) && !p.label.includes(name('A')) ? 'B' : 'A';
                        const claimId = comparison.offers[offerId].scenarios.find((s) => s.key === (offerId === 'A' ? p.aKey : p.bKey))?.basisByTerm.early_exit_deduction?.claimId;
                        onOpenEvidence({ offerId, term: 'early_exit_deduction', claimId });
                      }}
                      className="group flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg border border-transparent px-0 py-1.5 text-left hover:border-rule hover:bg-surface-2/60 hover:px-2.5 sm:flex-nowrap"
                    >
                      <span className="text-[14.5px] text-ink-2 group-hover:text-ink">{p.label}</span>
                      <span className="flex items-baseline gap-2 whitespace-nowrap">
                        <span className={`text-[15px] font-medium ${tone}`}>{winnerName} costs less</span>
                        <span className="font-display text-[22px] font-semibold leading-none text-ink sm:text-[25px]">
                          by <Money paise={p.marginPaise} />
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {decisive ? (
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-ink/15 bg-surface-2/80 px-4 py-3">
                  <Icon name="scale" size={18} className="text-ink-2" />
                  <span className="text-[14.5px] text-ink-2">The answer depends on one number:</span>
                  <button
                    type="button"
                    onClick={() => onOpenEvidence({ offerId: decisive.offerId, term: 'early_exit_deduction', claimId: decisiveClaimId })}
                    className="font-display text-[26px] font-semibold leading-none text-ink underline decoration-rule-strong decoration-2 underline-offset-4 hover:decoration-ink"
                  >
                    <Money paise={decisive.thresholdPaise} />
                  </button>
                  <span className="text-[13px] text-ink-3">the deduction from {name(decisive.offerId)}’s deposit at which the two offers tie.</span>
                </div>
              ) : null}
            </>
          ) : comparison.status === 'winner' && comparison.dependableWinner ? (
            <>
              <h1 id="verdict-title" className="max-w-3xl font-display text-[32px] font-semibold leading-[1.08] tracking-[-0.01em] sm:text-[44px]">
                {name(comparison.dependableWinner)} costs less
                {comparison.marginRange && comparison.marginRange.minPaise !== comparison.marginRange.maxPaise ? (
                  <>
                    {' '}by <Money paise={comparison.marginRange.minPaise} /> to <Money paise={comparison.marginRange.maxPaise} />
                  </>
                ) : (
                  <>
                    {' '}by <Money paise={comparison.marginRange?.minPaise ?? 0} />
                  </>
                )}
              </h1>
              <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-2">
                {comparison.marginRange && comparison.marginRange.minPaise !== comparison.marginRange.maxPaise
                  ? 'Under every reading of the evidence — the same offer wins.'
                  : (() => {
                      const pair = comparison.pairs.find((p) => p.winner === comparison.dependableWinner);
                      return pair && pair.label !== 'Stated terms' ? `${pair.label}.` : 'Every stated term is consistent.';
                    })()}{' '}
                {comparison.decisive ? '' : comparison.noQuestionReason && comparison.unresolvedTerms.length > 0 ? comparison.noQuestionReason : ''}
              </p>
            </>
          ) : comparison.status === 'tie' ? (
            <>
              <h1 id="verdict-title" className="max-w-3xl font-display text-[32px] font-semibold leading-[1.08] sm:text-[44px]">
                Exact tie — <Money paise={comparison.pairs[0]?.aNetPaise ?? 0} /> each
              </h1>
              <p className="mt-2 text-[15px] text-ink-2">{comparison.noQuestionReason ?? 'Both offers cost exactly the same for this stay.'}</p>
            </>
          ) : (
            <>
              <h1 id="verdict-title" className="max-w-3xl font-display text-[32px] font-semibold leading-[1.08] sm:text-[42px]">
                Can’t compare yet
              </h1>
              <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-2">
                {comparison.pairs[0]?.reason ?? 'Some terms are missing. Add the evidence or enter the missing terms.'}
              </p>
              {comparison.noQuestionReason ? <p className="mt-1.5 text-[13.5px] text-ink-3">{comparison.noQuestionReason}</p> : null}
            </>
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {comparison.status === 'unresolved' && decisive ? (
            <Button variant="primary" size="lg" icon="question" onClick={onAsk} iconRight="arrow-right">
              Ask {name(decisive.offerId)} the question
            </Button>
          ) : null}
          <Button variant={comparison.status === 'unresolved' && decisive ? 'secondary' : 'primary'} size="lg" icon="scale" onClick={onExplore}>
            Explore departure dates
          </Button>
          <Button variant="ghost" size="lg" icon="speaker" onClick={onListen} loading={listening}>
            Listen
          </Button>
          <Link
            href={`/c/${session.id}/export`}
            className="inline-flex h-12 items-center gap-2 rounded-lg border border-transparent px-4 text-[15px] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="share" size={17} />
            Share &amp; export
          </Link>
        </div>

        {/* The arithmetic */}
        <div className="mt-6 border-t border-dashed border-rule-strong pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Eyebrow>The bill for this stay · check the arithmetic</Eyebrow>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-3">
              <span>Cash due at move-in: <strong className="text-ink-2">A <Money paise={upfrontA} /></strong> · <strong className="text-ink-2">B <Money paise={upfrontB} /></strong></span>
            </div>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {(['A', 'B'] as const).map((id) => (
              <div key={id} className="rounded-xl border border-rule bg-white/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`inline-block h-2.5 w-2.5 rounded-full ${id === 'A' ? 'bg-[#2a78d6]' : 'bg-[#eb6834]'}`} aria-hidden="true" />
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-2">PG {id} · {name(id)}</span>
                  </div>
                  {comparison.offers[id].warnings.length > 0 ? (
                    <span className="text-[11px] font-medium text-amber">Revision out of scope</span>
                  ) : null}
                </div>
                <div className="mt-2.5 space-y-2.5">
                  {comparison.offers[id].scenarios.map((s) => {
                    const b = billLines(s, months);
                    return (
                      <div key={s.key}>
                        {comparison.offers[id].scenarios.length > 1 ? (
                          <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-3">
                            <Icon name="chevron-right" size={11} />
                            {scenarioShortLabel(s)}
                          </div>
                        ) : null}
                        <div className="space-y-1 text-[13.5px]">
                          <BillRow label={`Rent · ${b.rentLabel}`} value={b.rentPaise} />
                          <BillRow label="Other charges" value={b.feesPaise} />
                          <BillRow
                            label="Deposit deduction"
                            value={b.deductionPaise}
                            tone={b.deductionPaise && b.deductionPaise > 0 ? 'stamp' : 'muted'}
                            unknownText="Not stated"
                          />
                          <div className="flex items-baseline border-t border-ink/60 pt-1.5 font-semibold text-ink">
                            <span>Net cost to leave</span>
                            <span className="leader" />
                            <span className="font-display text-[20px] leading-none"><Money paise={b.netPaise} /></span>
                          </div>
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[12px] text-ink-3">
                            <span>Deposit returned <Money paise={b.depositReturnPaise} /></span>
                            <span>Cash at move-in <Money paise={b.upfrontPaise} /></span>
                          </div>
                          {b.missing.length > 0 && b.netPaise === null ? (
                            <div className="rounded-md bg-amber-tint px-2 py-1.5 text-[12px] leading-snug text-amber">{b.missing[0].reason}</div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                  {comparison.offers[id].scenarios.length === 1 && comparison.offers[id].warnings.length === 0 ? (
                    <div className="mt-1.5 text-[12px] leading-snug text-ink-3">
                      No conflicting readings in the evidence for this stay.
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2.5 text-[12px] leading-relaxed text-ink-3">
            The refundable deposit is your money coming back — it is not counted as a cost. Only a deduction or forfeiture is. Check-out is exclusive: the night of {formatDateShort(comparison.stay.checkOut)} is not charged.
          </p>
        </div>
      </div>
    </section>
  );
}

function stampTone(t: 'stamp' | 'exit' | 'amber' | 'carbon' | 'muted'): 'stamp' | 'exit' | 'amber' | 'carbon' | 'ink' | 'muted' {
  return t;
}

function BillRow({ label, value, tone = 'default', unknownText = '—' }: { label: string; value: number | null | undefined; tone?: 'default' | 'stamp' | 'muted'; unknownText?: string }) {
  return (
    <div className="flex items-baseline">
      <span className={tone === 'stamp' ? 'text-stamp' : tone === 'muted' ? 'text-ink-2' : 'text-ink-2'}>{label}</span>
      <span className="leader" />
      <span className={tone === 'stamp' ? 'font-medium text-stamp' : tone === 'muted' ? 'text-ink-2' : 'text-ink'}>
        {value === null || value === undefined ? <span className="font-mono text-[11.5px] uppercase tracking-wide text-amber">{unknownText}</span> : <Money paise={value} />}
      </span>
    </div>
  );
}
