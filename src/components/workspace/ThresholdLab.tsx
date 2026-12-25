'use client';

import React from 'react';
import type { ComparisonResult, OfferId } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { deductionWhatIf } from '@/lib/engine/explain';
import { formatINR, parseRupeesInput } from '@/lib/engine/money';
import { Card, Eyebrow, Icon, Money } from '../ui';

/**
 * "What would change the answer?" — drag the deduction to see the exact point where the winner flips.
 * The arithmetic is recomputed by the same deterministic engine that produces the verdict.
 */
export function ThresholdLab({
  view,
  comparison,
  onOpenEvidence,
}: {
  view: SessionViewData;
  comparison: ComparisonResult;
  onOpenEvidence: (offerId: OfferId) => void;
}) {
  const { session } = view;
  const name = (id: OfferId) => session.offers[id].name;

  // Choose the offer whose deposit deduction is the lever: the decisive offer, else A, else B.
  const leverOffer: OfferId | null = React.useMemo(() => {
    if (comparison.decisive) return comparison.decisive.offerId;
    for (const id of ['A', 'B'] as const) {
      const s = comparison.offers[id].scenarios[0];
      if (s?.cost.depositPaise != null && s.cost.netPaise != null) return id;
    }
    return null;
  }, [comparison]);

  const primary = leverOffer ? comparison.offers[leverOffer].scenarios[0] : null;
  const deposit = primary?.cost.depositPaise ?? null;
  const base = primary && primary.cost.rentPaise !== null && primary.cost.feesPaise !== null ? primary.cost.rentPaise + primary.cost.feesPaise : null;
  const otherId: OfferId | null = leverOffer === 'A' ? 'B' : leverOffer === 'B' ? 'A' : null;
  const otherPrimary = otherId ? comparison.offers[otherId].scenarios[0] : null;
  const otherNet = otherPrimary?.cost.netPaise ?? null;
  const threshold = base !== null && otherNet !== null ? otherNet - base : null;

  const [valuePaise, setValuePaise] = React.useState<number>(0);
  const [inputText, setInputText] = React.useState('');
  const [touched, setTouched] = React.useState(false);

  // Initial value: current deduction in the comparison, else half the deposit.
  React.useEffect(() => {
    if (deposit === null) return;
    const current = primary?.cost.deductionPaise;
    const initial = typeof current === 'number' ? current : comparison.decisive?.thresholdPaise ?? Math.round(deposit / 2);
    setValuePaise(initial);
    setInputText(String(Math.round(initial / 100)));
    setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leverOffer, deposit, session.stay.checkOut, session.version]);

  if (!leverOffer || !primary || deposit === null || base === null || !otherId) {
    return (
      <Card className="p-5">
        <Eyebrow>What would change the answer?</Eyebrow>
        <p className="mt-2 text-[14px] text-ink-2">Once both offers have a deposit and a stated cost, this panel shows the exact deduction at which the cheaper offer flips.</p>
      </Card>
    );
  }

  const sliderMax = Math.max(deposit, threshold !== null ? Math.ceil(threshold / 100) * 100 : deposit, 100000);
  const whatIf = deductionWhatIf(comparison, leverOffer, valuePaise);
  const outcomes = whatIf?.outcomes ?? [];
  const first = outcomes[0];
  const clamped = Math.min(Math.max(valuePaise, 0), Math.max(deposit, sliderMax));

  const quickValues = Array.from(
    new Set(
      [
        0,
        2500,
        2800,
        3000,
        5000,
        deposit / 100,
        threshold !== null ? Math.round(threshold / 100) : null,
      ].filter((v): v is number => typeof v === 'number' && v >= 0 && v <= sliderMax / 100),
    ),
  ).sort((a, b) => a - b);

  function setFromRupees(rupees: number) {
    const p = Math.round(rupees * 100);
    setValuePaise(p);
    setInputText(String(rupees));
    setTouched(true);
  }

  return (
    <Card className="p-5" as="section" aria-labelledby="lab-title">
      <div className="flex items-start justify-between gap-2">
        <div>
          <Eyebrow>What would change the answer?</Eyebrow>
          <h2 id="lab-title" className="mt-1 font-display text-[22px] font-semibold leading-tight">
            Try any deduction from {name(leverOffer)}’s deposit
          </h2>
        </div>
        <button
          type="button"
          onClick={() => onOpenEvidence(leverOffer)}
          className="shrink-0 rounded-lg p-2 text-ink-3 hover:bg-surface-2 hover:text-ink"
          aria-label="Inspect the deposit deduction evidence"
          title="Inspect the evidence"
        >
          <Icon name="eye" size={17} />
        </button>
      </div>

      {/* Threshold ruler */}
      <div className="mt-4">
        <div className="relative h-8 overflow-hidden rounded-lg border border-rule" aria-hidden="true">
          {threshold !== null ? (
            <>
              <div className="absolute inset-y-0 left-0 bg-exit-tint" style={{ width: `${(Math.min(Math.max(threshold, 0), sliderMax) / sliderMax) * 100}%` }} />
              <div className="absolute inset-y-0 right-0 bg-[#f7e3d6]" style={{ left: `${(Math.min(Math.max(threshold, 0), sliderMax) / sliderMax) * 100}%` }} />
              {threshold >= 0 && threshold <= sliderMax ? (
                <div className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-amber" style={{ left: `${(threshold / sliderMax) * 100}%` }} />
              ) : null}
            </>
          ) : null}
          <div className="absolute top-0 h-full w-[2px] bg-ink" style={{ left: `${(clamped / sliderMax) * 100}%` }} />
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.06em]">
          <span className="text-exit-2">← {name(leverOffer)} cheaper</span>
          {threshold !== null && threshold >= 0 && threshold <= sliderMax ? (
            <span className="text-amber">tie at {formatINR(threshold)}</span>
          ) : null}
          <span className="text-[#a84a17]">{name(otherId)} cheaper →</span>
        </div>
        <input
          type="range"
          min={0}
          max={sliderMax / 100}
          step={100}
          value={Math.min(sliderMax / 100, Math.max(0, Math.round(valuePaise / 100)))}
          onChange={(e) => setFromRupees(Number(e.target.value))}
          aria-label={`Deduction from ${name(leverOffer)} deposit in rupees`}
          aria-valuetext={`${formatINR(valuePaise)} deduction`}
          className="mt-2 w-full accent-[color:var(--color-ink)]"
        />
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-ink-3">
          <span>₹0</span>
          <span>{formatINR(sliderMax)}</span>
        </div>
      </div>

      {/* Quick values + input */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {quickValues.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setFromRupees(r)}
            className={`h-8 rounded-lg border px-2.5 font-mono text-[12px] transition-colors ${
              Math.round(valuePaise / 100) === r ? 'border-ink bg-ink text-paper' : 'border-rule-strong bg-white text-ink-2 hover:border-ink hover:text-ink'
            }`}
          >
            ₹{new Intl.NumberFormat('en-IN').format(r)}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <span className="sr-only">Custom deduction in rupees</span>
          <span className="font-mono text-ink-3">₹</span>
          <input
            inputMode="numeric"
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              const p = parseRupeesInput(e.target.value);
              if (p !== null) {
                setValuePaise(Math.min(p, sliderMax));
                setTouched(true);
              }
            }}
            className="h-8 w-24 rounded-lg border border-rule-strong bg-white px-2 text-right font-mono text-[13px] focus:border-carbon focus:outline-none focus:ring-2 focus:ring-carbon/25"
            aria-label="Enter a deduction amount in rupees"
          />
        </label>
      </div>

      {/* Live result */}
      {first ? (
        <div className={`mt-4 rounded-xl border px-4 py-3 ${first.winner === 'tie' ? 'border-amber/40 bg-amber-tint/70' : 'border-rule bg-surface-2/70'}`} aria-live="polite">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">If the deduction is {formatINR(clamped)}</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            {first.winner === 'tie' ? (
              <span className="font-display text-[24px] font-semibold leading-tight text-ink">Exact tie at {formatINR(first.otherNetPaise)}</span>
            ) : (
              <>
                <span className="font-display text-[24px] font-semibold leading-tight text-ink">{name(first.winner as OfferId)} costs less</span>
                <span className="font-display text-[24px] font-semibold leading-tight text-exit">
                  by <Money paise={first.marginPaise} />
                </span>
              </>
            )}
          </div>
          <div className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
            {name(leverOffer)}: {formatINR(base)} rent &amp; charges + {formatINR(clamped)} deduction = <strong className="tnum text-ink">{formatINR(base + clamped)}</strong>.
            {' '}{name(otherId)}: <strong className="tnum text-ink">{formatINR(first.otherNetPaise)}</strong>.
          </div>
          {outcomes.length > 1 ? (
            <div className="mt-2 space-y-1 border-t border-rule pt-2 text-[12.5px] text-ink-2">
              {outcomes.map((o) => (
                <div key={o.scenarioKey} className="flex flex-wrap justify-between gap-2">
                  <span>{o.label}</span>
                  <span>{o.winner === 'tie' ? 'tie' : `${name(o.winner as OfferId)} by ${formatINR(o.marginPaise)}`}</span>
                </div>
              ))}
            </div>
          ) : null}
          {threshold !== null ? (
            <div className="mt-2 border-t border-rule pt-2 text-[12.5px] leading-relaxed text-ink-2">
              <Icon name="scale" size={13} className="mr-1 inline -translate-y-px" />
              Break-even: <strong className="text-ink">{formatINR(threshold)}</strong>. Below it, {name(leverOffer)} is cheaper; above it, {name(otherId)} is. At exactly {formatINR(threshold)} they tie.
            </div>
          ) : null}
          {touched ? (
            <div className="mt-2 text-[11.5px] text-ink-3">
              This is a what-if. To change the actual comparison, correct the term or use a revised offer from the operator.
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-amber/30 bg-amber-tint/60 px-4 py-3 text-[13px] text-amber">
          The other offer’s cost is not fully known at this stay length, so this what-if cannot compare them yet.
        </div>
      )}
    </Card>
  );
}
