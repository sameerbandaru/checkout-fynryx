'use client';

import React from 'react';
import type { ComparisonResult, OfferScenario } from '@/lib/engine/types';
import type { SessionViewData } from '@/lib/client/types';
import { buildComparison } from '@/lib/engine/compare';
import { buildComparisonInput } from '@/lib/engine/explain';
import { addMonthsISO, computeStay, formatDateShort } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';
import { useI18n } from '@/lib/i18n';
import { durationLocal, missingReasonLocal } from '@/lib/i18n/labels';
import { Button, Card, Eyebrow, Icon, Money } from '../ui';
import { CostChart, type ChartRow } from './CostChart';

const MAX_MONTHS = 12;

function primaryScenario(c: ComparisonResult, id: 'A' | 'B'): OfferScenario | undefined {
  const list = c.offers[id].scenarios;
  return list.find((s) => !Object.values(s.basisByTerm).some((b) => b.basis === 'promise')) ?? list[0];
}
function altScenario(c: ComparisonResult, id: 'A' | 'B'): OfferScenario | undefined {
  const list = c.offers[id].scenarios;
  return list.find((s) => Object.values(s.basisByTerm).some((b) => b.basis === 'promise'));
}

export function DepartureExplorer({
  view,
  previewCheckOut,
  onPreviewCheckOut,
  onPersistStay,
  busy,
}: {
  view: SessionViewData;
  previewCheckOut: string | null;
  onPreviewCheckOut: (iso: string | null) => void;
  onPersistStay: (checkOut: string) => Promise<void>;
  busy?: boolean;
}) {
  const { t } = useI18n();
  const { session } = view;
  const nameA = session.offers.A.name;
  const nameB = session.offers.B.name;
  const checkIn = session.stay.checkIn;
  const [saving, setSaving] = React.useState(false);

  const rows: ChartRow[] = React.useMemo(() => {
    const out: ChartRow[] = [];
    for (let m = 1; m <= MAX_MONTHS; m++) {
      const checkOut = addMonthsISO(checkIn, m);
      const comparison = buildComparison(buildComparisonInput({ ...session, stay: { ...session.stay, checkOut } }));
      out.push({ months: m, checkOut, comparison });
    }
    return out;
  }, [session, checkIn]);

  const selectedCheckOut = previewCheckOut ?? session.stay.checkOut;
  const selectedRow = rows.find((r) => r.checkOut === selectedCheckOut);
  const selectedComparison: ComparisonResult = React.useMemo(() => {
    if (selectedRow) return selectedRow.comparison;
    return buildComparison(buildComparisonInput({ ...session, stay: { ...session.stay, checkOut: selectedCheckOut } }));
  }, [selectedRow, session, selectedCheckOut]);

  const selectedMonths = selectedComparison.stayMath.wholeMonths;
  const selectedIsExact = !!selectedRow;
  const chartMonth = Math.min(MAX_MONTHS, Math.max(1, selectedMonths || 1));
  const isPreview = selectedCheckOut !== session.stay.checkOut;

  // Find discontinuities (a month that costs less than the previous month).
  const drops = React.useMemo(() => {
    const out: { offerId: 'A' | 'B'; months: number; dropPaise: number }[] = [];
    for (const id of ['A', 'B'] as const) {
      for (let i = 1; i < rows.length; i++) {
        const prev = primaryScenario(rows[i - 1].comparison, id);
        const cur = primaryScenario(rows[i].comparison, id);
        if (!prev || !cur) continue;
        if (prev.cost.netPaise !== null && cur.cost.netPaise !== null && cur.cost.netPaise < prev.cost.netPaise) {
          out.push({ offerId: id, months: rows[i].months, dropPaise: prev.cost.netPaise - cur.cost.netPaise });
        }
      }
    }
    return out;
  }, [rows]);

  const selectedDrop = drops.find((d) => d.months === selectedMonths && selectedIsExact);
  const upcomingDrop = drops.find((d) => d.months > selectedMonths) ?? null;

  const stepExplain = React.useMemo(() => {
    if (!selectedIsExact || selectedMonths < 2) return null;
    const idx = rows.findIndex((r) => r.months === selectedMonths);
    if (idx < 1) return null;
    const prevRow = rows[idx - 1];
    const curRow = rows[idx];
    const res: { offerId: 'A' | 'B'; offerName: string; drop: boolean; headline: string; detail: string }[] = [];
    for (const id of ['A', 'B'] as const) {
      const prev = primaryScenario(prevRow.comparison, id);
      const cur = primaryScenario(curRow.comparison, id);
      if (!prev || !cur) continue;
      const a = prev.cost;
      const b = cur.cost;
      if (a.netPaise === null || b.netPaise === null) continue;
      const delta = b.netPaise - a.netPaise;
      const rentAdded = (b.rentPaise ?? 0) - (a.rentPaise ?? 0);
      const dedA = a.deductionPaise ?? 0;
      const dedB = b.deductionPaise ?? 0;
      const dedChange = dedB - dedA;
      const offerName = id === 'A' ? nameA : nameB;
      const vars = { name: offerName, to: curRow.months, from: prevRow.months, amount: formatINR(Math.abs(delta)) };
      if (delta < 0 && dedChange < 0) {
        res.push({
          offerId: id,
          offerName,
          drop: true,
          headline: t('dep.step.dropHeadline', vars),
          detail: t('dep.step.dropDetail', { to: curRow.months, deduction: formatINR(-dedChange), rent: formatINR(rentAdded) }),
        });
      } else if (delta < 0) {
        res.push({ offerId: id, offerName, drop: true, headline: t('dep.step.lowerHeadline', vars), detail: t('dep.step.lowerDetail') });
      } else if (dedChange > 0) {
        res.push({
          offerId: id,
          offerName,
          drop: false,
          headline: t('dep.step.jumpHeadline', vars),
          detail: t('dep.step.jumpDetail', { to: curRow.months, deduction: formatINR(dedChange), rent: formatINR(rentAdded) }),
        });
      } else {
        res.push({
          offerId: id,
          offerName,
          drop: false,
          headline: t('dep.step.addHeadline', vars),
          detail: t('dep.step.addDetail', { rent: formatINR(rentAdded) }),
        });
      }
    }
    return res;
  }, [rows, selectedMonths, selectedIsExact, nameA, nameB, t]);

  async function persist() {
    setSaving(true);
    try {
      await onPersistStay(selectedCheckOut);
    } finally {
      setSaving(false);
    }
  }

  function selectMonths(m: number) {
    const co = addMonthsISO(checkIn, m);
    onPreviewCheckOut(co === session.stay.checkOut ? null : co);
  }

  const maxDate = addMonthsISO(checkIn, MAX_MONTHS);
  const minDate = (() => {
    const d = new Date(`${checkIn}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  })();

  return (
    <section id="departure" aria-labelledby="departure-title">
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>{t('dep.eyebrow')}</Eyebrow>
            <h2 id="departure-title" className="mt-1 font-display text-[26px] font-semibold leading-tight sm:text-[30px]">
              {t('dep.title')}
            </h2>
            <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-2">{t('dep.sub')}</p>
          </div>
          <div className="rounded-lg border border-rule bg-surface-2/70 px-3 py-2 text-[12.5px] leading-snug text-ink-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-3">{t('dep.checkIn')}</div>
            <div className="font-medium text-ink">{formatDateShort(checkIn)}</div>
          </div>
        </div>

        {/* Controls */}
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">{t('dep.leaveAfter')}</div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('dep.leaveAfter')}>
              {rows.map((r) => {
                const active = selectedIsExact && selectedMonths === r.months;
                return (
                  <button
                    key={r.months}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectMonths(r.months)}
                    className={`h-9 min-w-[42px] rounded-lg border px-2 font-mono text-[13px] font-medium transition-colors ${
                      active ? 'border-ink bg-ink text-paper' : 'border-rule-strong bg-white text-ink-2 hover:border-ink hover:text-ink'
                    }`}
                  >
                    {r.months}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-end gap-2">
            <label className="block">
              <span className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">{t('dep.orPickDate')}</span>
              <input
                type="date"
                value={selectedCheckOut}
                min={minDate}
                max={maxDate}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  onPreviewCheckOut(v === session.stay.checkOut ? null : v);
                }}
                className="h-10 rounded-lg border border-rule-strong bg-white px-2.5 text-[13.5px] text-ink focus:border-carbon focus:outline-none focus:ring-2 focus:ring-carbon/25"
              />
            </label>
          </div>
        </div>

        {/* Preview bar */}
        {isPreview ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-carbon/30 bg-carbon-tint px-3 py-2 text-[13px] text-carbon-2">
            <span>
              {t('dep.preview', {
                date: formatDateShort(selectedCheckOut),
                duration: durationLocal(selectedComparison.stayMath, t),
                partial: selectedComparison.stayMath.partial ? t('dep.partial') : '',
                saved: formatDateShort(session.stay.checkOut),
              })}
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="carbon" onClick={persist} loading={saving || busy}>
                {t('dep.useThisDate')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onPreviewCheckOut(null)}>
                {t('dep.reset')}
              </Button>
            </span>
          </div>
        ) : null}

        {/* Chart + selected detail */}
        <div className="mt-5 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <CostChart rows={rows} selectedMonths={chartMonth} onSelect={selectMonths} nameA={nameA} nameB={nameB} />
            <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">{t('dep.chartNote')}</p>
          </div>

          {/* Selected month detail */}
          <div className="rounded-xl border border-rule bg-surface-2/60 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">{t('dep.selected')}</div>
                <div className="mt-1 font-display text-[22px] font-semibold leading-tight">
                  {durationLocal(selectedComparison.stayMath, t)}
                </div>
                <div className="text-[12.5px] text-ink-3">
                  {t('dep.checkoutOn', { date: formatDateShort(selectedCheckOut) })}
                </div>
              </div>
              <span className="stamp stamp-flat text-ink-3">{t('dep.monthsUnit', { n: selectedMonths })}</span>
            </div>

            <div className="mt-3 space-y-1.5 text-[13.5px]">
              {(['A', 'B'] as const).map((id) => {
                const p = primaryScenario(selectedComparison, id);
                const alt = altScenario(selectedComparison, id);
                if (!p) return null;
                return (
                  <div key={id} className="rounded-lg border border-rule bg-white px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <span className="inline-block h-2 w-2 rounded-full" style={{ background: id === 'A' ? '#2a78d6' : '#eb6834' }} />
                        {id === 'A' ? nameA : nameB}
                      </span>
                      <span className="font-display text-[19px] font-semibold"><Money paise={p.cost.netPaise} /></span>
                    </div>
                    {alt && alt.cost.netPaise !== p.cost.netPaise ? (
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[12px] text-ink-3">
                        <span>{t('dep.ifPromise')}</span>
                        <span className="tnum font-medium text-ink-2"><Money paise={alt.cost.netPaise} /></span>
                      </div>
                    ) : null}
                    {p.cost.netPaise === null ? (
                      <div className="mt-1 text-[12px] leading-snug text-amber">{missingReasonLocal(p.cost.missing[0]?.term ?? 'early_exit_deduction', t)}</div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Jump / drop explanation */}
            {stepExplain && stepExplain.length > 0 ? (
              <div className="mt-3 space-y-2">
                {stepExplain.map((e) => (
                  <div key={e.offerId} className={`rounded-lg border px-3 py-2.5 ${e.drop ? 'border-exit/30 bg-exit-tint/70' : 'border-amber/30 bg-amber-tint/60'}`}>
                    <div className={`flex items-start gap-2 text-[13.5px] font-medium ${e.drop ? 'text-exit-2' : 'text-amber'}`}>
                      <Icon name={e.drop ? 'arrow-right' : 'alert'} size={15} className="mt-0.5 shrink-0" />
                      <span>{e.headline}</span>
                    </div>
                    <p className="mt-1 pl-[23px] text-[12.5px] leading-relaxed text-ink-2">{e.detail}</p>
                  </div>
                ))}
              </div>
            ) : selectedMonths === 1 ? (
              <p className="mt-3 text-[12.5px] leading-relaxed text-ink-3">{t('dep.oneMonthNote')}</p>
            ) : null}

            {upcomingDrop ? (
              <button
                type="button"
                onClick={() => selectMonths(upcomingDrop.months)}
                className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-rule-strong bg-white px-3 py-2 text-left text-[13px] text-ink-2 hover:border-ink hover:text-ink"
              >
                <span>
                  {t('dep.worthKnowing', {
                    n: upcomingDrop.months,
                    name: upcomingDrop.offerId === 'A' ? nameA : nameB,
                    amount: formatINR(upcomingDrop.dropPaise),
                    prev: upcomingDrop.months - 1,
                  })}
                </span>
                <Icon name="arrow-right" size={15} className="shrink-0" />
              </button>
            ) : null}

            {selectedDrop && !stepExplain?.length ? (
              <div className="mt-3 rounded-lg border border-exit/30 bg-exit-tint/70 px-3 py-2.5 text-[13px] text-exit-2">
                {t('dep.cliff', { amount: formatINR(selectedDrop.dropPaise) })}
              </div>
            ) : null}
          </div>
        </div>

        {/* Table */}
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <Eyebrow>{t('dep.tableEyebrow')}</Eyebrow>
            <span className="hidden text-[11.5px] text-ink-3 sm:inline">{t('dep.tapRow')}</span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-rule">
            <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-rule bg-surface-2 text-left font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-3">
                  <th className="px-3 py-2 font-medium">{t('dep.thLeaveAfter')}</th>
                  <th className="px-3 py-2 font-medium">{t('dep.thCheckout')}</th>
                  <th className="px-3 py-2 text-right font-medium">{nameA}</th>
                  <th className="px-3 py-2 text-right font-medium">{nameB}</th>
                  <th className="px-3 py-2 font-medium">{t('dep.thCheaper')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const aP = primaryScenario(r.comparison, 'A');
                  const aAlt = altScenario(r.comparison, 'A');
                  const bP = primaryScenario(r.comparison, 'B');
                  const known = r.comparison.pairs.filter((p) => p.winner !== null);
                  const winners = new Set(known.map((p) => p.winner));
                  const selected = r.checkOut === selectedCheckOut;
                  const drop = drops.find((d) => d.months === r.months);
                  let cheaper: React.ReactNode;
                  if (known.length === 0) cheaper = <span className="text-amber" title={r.comparison.pairs[0]?.reason}>{t('dep.cannotCompare')}</span>;
                  else if (winners.size > 1) {
                    cheaper = (
                      <span className="text-stamp">
                        {t('dep.unresolved')}
                      </span>
                    );
                  } else {
                    const w = known[0].winner;
                    cheaper =
                      w === 'tie' ? (
                        <span className="text-ink-2">{t('dep.exactTie')}</span>
                      ) : (
                        <span className={w === 'A' ? 'text-carbon' : 'text-[#a84a17]'}>
                          {t('dep.by', { name: w === 'A' ? nameA : nameB, amount: formatINR(known[0].marginPaise ?? 0) })}
                        </span>
                      );
                  }
                  return (
                    <tr
                      key={r.months}
                      onClick={() => selectMonths(r.months)}
                      className={`cursor-pointer border-b border-rule/70 last:border-0 ${selected ? 'bg-carbon-tint/60' : 'hover:bg-surface-2/70'}`}
                      aria-selected={selected}
                    >
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="font-medium">{r.months === 1 ? t('dep.oneMonth') : t('dep.monthsN', { n: r.months })}</span>
                        {drop ? (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-exit-tint px-1.5 py-0.5 font-mono text-[10px] font-medium text-exit-2">
                            ↓ {formatINR(drop.dropPaise)} {t('dep.vsPrev', { n: r.months - 1 })}
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-ink-2">{formatDateShort(r.checkOut)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <span className="tnum font-medium"><Money paise={aP?.cost.netPaise} /></span>
                        {aAlt && aAlt.cost.netPaise !== aP?.cost.netPaise ? (
                          <span className="block text-[11.5px] text-ink-3">{t('dep.ifPromiseShort', { amount: formatINR(aAlt.cost.netPaise ?? 0) })}</span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tnum font-medium"><Money paise={bP?.cost.netPaise} /></td>
                      <td className="px-3 py-2">{cheaper}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">{t('dep.footnote', { date: formatDateShort(checkIn) })}</p>
        </div>
      </Card>
    </section>
  );
}
