'use client';

import React from 'react';
import type { ComparisonResult, OfferScenario } from '@/lib/engine/types';
import { formatDateShort } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';
import { useI18n } from '@/lib/i18n';

export interface ChartRow {
  months: number;
  checkOut: string;
  comparison: ComparisonResult;
}

const COLOR_A = '#2a78d6';
const COLOR_B = '#eb6834';

function primaryScenario(c: ComparisonResult, id: 'A' | 'B'): OfferScenario | undefined {
  const list = c.offers[id].scenarios;
  return list.find((s) => !Object.values(s.basisByTerm).some((b) => b.basis === 'promise')) ?? list[0];
}

function altPromiseScenario(c: ComparisonResult, id: 'A' | 'B'): OfferScenario | undefined {
  const list = c.offers[id].scenarios;
  return list.find((s) => Object.values(s.basisByTerm).some((b) => b.basis === 'promise'));
}

function formatAxis(paise: number): string {
  const r = Math.round(paise / 100);
  if (r === 0) return '₹0';
  if (r >= 100000) {
    const lakhs = r / 100000;
    return `₹${lakhs.toFixed(2).replace(/\.?0+$/, '')}L`;
  }
  if (r >= 1000) return `₹${Math.round(r / 1000)}k`;
  return `₹${r}`;
}

function niceStep(maxPaise: number): number {
  const maxRupees = maxPaise / 100;
  const steps = [2000, 5000, 10000, 20000, 25000, 50000, 100000, 200000];
  for (const s of steps) {
    if (maxRupees / s <= 5) return s * 100;
  }
  return 500000 * 100;
}

function findLockInBoundary(rows: ChartRow[], id: 'A' | 'B'): number | null {
  for (let i = 1; i < rows.length; i++) {
    const prev = primaryScenario(rows[i - 1].comparison, id)?.cost.deductionPaise;
    const cur = primaryScenario(rows[i].comparison, id)?.cost.deductionPaise;
    if (typeof prev === 'number' && prev > 0 && cur === 0) return rows[i].months;
  }
  return null;
}

export function CostChart({
  rows,
  selectedMonths,
  onSelect,
  nameA,
  nameB,
}: {
  rows: ChartRow[];
  selectedMonths: number;
  onSelect: (months: number) => void;
  nameA: string;
  nameB: string;
}) {
  const { t } = useI18n();
  const [hover, setHover] = React.useState<number | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const W = 720;
  const H = 290;
  const padL = 58;
  const padR = 92;
  const padT = 26;
  const padB = 38;

  const series = React.useMemo(() => {
    const aPrimary = rows.map((r) => primaryScenario(r.comparison, 'A')?.cost.netPaise ?? null);
    const aPromise = rows.map((r) => altPromiseScenario(r.comparison, 'A')?.cost.netPaise ?? null);
    const bPrimary = rows.map((r) => primaryScenario(r.comparison, 'B')?.cost.netPaise ?? null);
    const bPromise = rows.map((r) => altPromiseScenario(r.comparison, 'B')?.cost.netPaise ?? null);
    return {
      aPrimary,
      aPromise: aPromise.some((v) => v !== null) ? aPromise : null,
      bPrimary,
      bPromise: bPromise.some((v) => v !== null) ? bPromise : null,
    };
  }, [rows]);

  const maxVal = Math.max(
    1,
    ...[...series.aPrimary, ...series.bPrimary, ...(series.aPromise ?? []), ...(series.bPromise ?? [])].filter((v): v is number => v !== null),
  );
  const step = niceStep(maxVal);
  const yMax = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= yMax; v += step) ticks.push(v);

  const maxMonths = rows[rows.length - 1]?.months ?? 12;
  const x = (m: number) => padL + ((m - 1) / Math.max(1, maxMonths - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - v / yMax) * (H - padT - padB);

  const lockA = findLockInBoundarySafe(rows, 'A');
  const lockB = findLockInBoundarySafe(rows, 'B');

  function pathFor(values: (number | null)[]): string {
    let d = '';
    let pen = false;
    values.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      const px = x(rows[i].months);
      const py = y(v);
      d += `${pen ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)} `;
      pen = true;
    });
    return d.trim();
  }

  function lastKnown(values: (number | null)[]): { m: number; v: number } | null {
    for (let i = values.length - 1; i >= 0; i--) {
      if (values[i] !== null) return { m: rows[i].months, v: values[i] as number };
    }
    return null;
  }

  const endA = lastKnown(series.aPrimary);
  const endAPromise = series.aPromise ? lastKnown(series.aPromise) : null;
  const endB = lastKnown(series.bPrimary);
  const endBPromise = series.bPromise ? lastKnown(series.bPromise) : null;

  // Only label an alternate line at its end when it actually ends at a different value.
  const showAPromiseLabel = !!endAPromise && !!endA && Math.abs(endAPromise.v - endA.v) > 100;
  const showBPromiseLabel = !!endBPromise && !!endB && Math.abs(endBPromise.v - endB.v) > 100;

  // Avoid label collisions: nudge apart if too close.
  function nudge(a: number, b: number, minGap = 14): [number, number] {
    if (Math.abs(a - b) >= minGap) return [a, b];
    const mid = (a + b) / 2;
    return [mid - minGap / 2, mid + minGap / 2];
  }
  let labelYA = endA ? y(endA.v) : 0;
  let labelYAP = showAPromiseLabel ? y(endAPromise!.v) : 0;
  if (showAPromiseLabel) [labelYA, labelYAP] = nudge(labelYA, labelYAP);
  let labelYB = endB ? y(endB.v) : 0;
  let labelYBP = showBPromiseLabel ? y(endBPromise!.v) : 0;
  if (showBPromiseLabel) [labelYB, labelYBP] = nudge(labelYB, labelYBP);
  if (endA && endB) [labelYA, labelYB] = nudge(labelYA, labelYB, 15);

  function monthFromClientX(clientX: number): number | null {
    const svg = containerRef.current?.querySelector('svg');
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const scaleX = W / rect.width;
    const px = (clientX - rect.left) * scaleX;
    let best = 1;
    let bestDist = Infinity;
    for (const r of rows) {
      const d = Math.abs(x(r.months) - px);
      if (d < bestDist) {
        bestDist = d;
        best = r.months;
      }
    }
    return best;
  }

  const hoverRow = hover !== null ? rows.find((r) => r.months === hover) : null;
  const hoverLeftPct = hover !== null ? (x(hover) / W) * 100 : 0;
  const tooltipOnLeft = hoverLeftPct > 58;

  const hoverDetails = React.useMemo(() => {
    if (!hoverRow) return null;
    const c = hoverRow.comparison;
    const a1 = primaryScenario(c, 'A');
    const a2 = altPromiseScenario(c, 'A');
    const b1 = primaryScenario(c, 'B');
    const b2 = altPromiseScenario(c, 'B');
    const known = c.pairs.filter((p) => p.winner !== null);
    let verdict = '';
    if (known.length === 0) verdict = t('chart.cannotCompare');
    else {
      const winners = new Set(known.map((p) => p.winner));
      if (winners.size === 1) {
        const w = known[0].winner;
        verdict = w === 'tie' ? t('chart.exactTie') : t('chart.cheaperBy', { name: w === 'A' ? nameA : nameB, amount: formatINR(known[0].marginPaise ?? 0) });
      } else {
        verdict = t('chart.noWinner');
      }
    }
    return { a1, a2, b1, b2, verdict };
  }, [hoverRow, nameA, nameB, t]);

  return (
    <div className="relative">
      {/* Legend */}
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke={COLOR_A} strokeWidth="2.5" /></svg>
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLOR_A }} />
          {nameA}
        </span>
        {series.aPromise ? (
          <span className="inline-flex items-center gap-1.5">
            <svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke={COLOR_A} strokeWidth="2.5" strokeDasharray="5 4" /></svg>
            {nameA} · {t('chart.ifPromiseHolds')}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5">
          <svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke={COLOR_B} strokeWidth="2.5" /></svg>
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLOR_B }} />
          {nameB}
        </span>
        {series.bPromise ? (
          <span className="inline-flex items-center gap-1.5">
            <svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke={COLOR_B} strokeWidth="2.5" strokeDasharray="5 4" /></svg>
            {nameB} · {t('chart.ifPromiseHolds')}
          </span>
        ) : null}
      </div>

      <div className="overflow-x-auto no-scrollbar">
        <div ref={containerRef} className="relative min-w-[560px]">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto select-none"
            role="img"
            aria-label={t('chart.aria', { a: nameA, b: nameB })}
            onPointerMove={(e) => {
              const m = monthFromClientX(e.clientX);
              if (m !== null) setHover(m);
            }}
            onPointerLeave={() => setHover(null)}
            onClick={(e) => {
              const m = monthFromClientX(e.clientX);
              if (m !== null) onSelect(m);
            }}
          >
            {/* Grid + y labels */}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#d2d9d3" strokeWidth={t === 0 ? 1.2 : 0.8} strokeDasharray={t === 0 ? undefined : '2 3'} />
                <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10.5" fontFamily="var(--font-mono)" fill="#66766f">
                  {formatAxis(t)}
                </text>
              </g>
            ))}

            {/* Lock-in boundaries */}
            {lockA !== null ? (
              <g>
                <line x1={x(lockA)} x2={x(lockA)} y1={padT - 4} y2={H - padB} stroke="#8fa097" strokeWidth="1" strokeDasharray="3 3" />
                <text x={x(lockA) + 4} y={padT - 8} fontSize="10" fontFamily="var(--font-mono)" fill="#4a5a55">
                  {t('chart.lockInEnds', { name: nameA.split(' ')[0] })}
                </text>
              </g>
            ) : null}
            {lockB !== null ? (
              <g>
                <line x1={x(lockB)} x2={x(lockB)} y1={padT - 4} y2={H - padB} stroke="#8fa097" strokeWidth="1" strokeDasharray="3 3" />
                <text x={x(lockB) + 4} y={padT + 6} fontSize="10" fontFamily="var(--font-mono)" fill="#4a5a55">
                  {t('chart.lockInEnds', { name: nameB.split(' ')[0] })}
                </text>
              </g>
            ) : null}

            {/* Hover crosshair */}
            {hover !== null ? <line x1={x(hover)} x2={x(hover)} y1={padT - 2} y2={H - padB} stroke="#12211e" strokeWidth="1" strokeOpacity="0.35" /> : null}

            {/* Selected month line */}
            <line x1={x(selectedMonths)} x2={x(selectedMonths)} y1={padT - 4} y2={H - padB} stroke="#12211e" strokeWidth="1.4" />
            <rect x={x(selectedMonths) - 22} y={H - padB + 6} width="44" height="20" rx="5" fill="#12211e" />
            <text x={x(selectedMonths)} y={H - padB + 20} textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fontWeight="600" fill="#fbfbf8">
              {selectedMonths} mo
            </text>

            {/* Lines */}
            {series.aPromise ? <path d={pathFor(series.aPromise)} fill="none" stroke={COLOR_A} strokeWidth="2" strokeDasharray="6 5" strokeLinecap="round" /> : null}
            <path d={pathFor(series.aPrimary)} fill="none" stroke={COLOR_A} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            {series.bPromise ? <path d={pathFor(series.bPromise)} fill="none" stroke={COLOR_B} strokeWidth="2" strokeDasharray="6 5" strokeLinecap="round" /> : null}
            <path d={pathFor(series.bPrimary)} fill="none" stroke={COLOR_B} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />

            {/* Points */}
            {rows.map((r, i) =>
              [
                { v: series.aPrimary[i], color: COLOR_A, alt: false },
                ...(series.aPromise ? [{ v: series.aPromise[i], color: COLOR_A, alt: true }] : []),
                { v: series.bPrimary[i], color: COLOR_B, alt: false },
                ...(series.bPromise ? [{ v: series.bPromise[i], color: COLOR_B, alt: true }] : []),
              ].map((p, j) => {
                if (p.v === null) return null;
                const isSel = r.months === selectedMonths;
                const isHov = r.months === hover;
                return (
                  <circle
                    key={`${r.months}-${j}`}
                    cx={x(r.months)}
                    cy={y(p.v)}
                    r={isSel || isHov ? 4.6 : 2.8}
                    fill={p.alt ? '#fbfbf8' : p.color}
                    stroke={p.alt ? p.color : '#fbfbf8'}
                    strokeWidth={p.alt ? 1.8 : 1.6}
                  />
                );
              }),
            )}

            {/* Direct labels at line ends */}
            {endA ? (
              <text x={W - padR + 8} y={labelYA + 3.5} fontSize="11" fontWeight="600" fill="#12211e">
                {nameA.length > 13 ? nameA.slice(0, 12) + '…' : nameA}
              </text>
            ) : null}
            {showAPromiseLabel ? (
              <text x={W - padR + 8} y={labelYAP + 3.5} fontSize="9.5" fontFamily="var(--font-mono)" fill="#66766f">
                {t('chart.ifPromise')}
              </text>
            ) : null}
            {endB ? (
              <text x={W - padR + 8} y={labelYB + 3.5} fontSize="11" fontWeight="600" fill="#12211e">
                {nameB.length > 13 ? nameB.slice(0, 12) + '…' : nameB}
              </text>
            ) : null}
            {showBPromiseLabel ? (
              <text x={W - padR + 8} y={labelYBP + 3.5} fontSize="9.5" fontFamily="var(--font-mono)" fill="#66766f">
                {t('chart.ifPromise')}
              </text>
            ) : null}

            {/* X labels */}
            {rows.map((r) => (
              <text
                key={r.months}
                x={x(r.months)}
                y={H - 8}
                textAnchor="middle"
                fontSize="10.5"
                fontFamily="var(--font-mono)"
                fill={r.months === selectedMonths ? '#12211e' : '#66766f'}
                fontWeight={r.months === selectedMonths ? 600 : 400}
              >
                {r.months}
              </text>
            ))}
            <text x={padL} y={H - 22} fontSize="10" fontFamily="var(--font-mono)" fill="#66766f">
              {t('chart.monthsStayed')}
            </text>
          </svg>

          {/* Tooltip */}
          {hoverRow && hoverDetails ? (
            <div
              className="pointer-events-none absolute top-6 z-10 w-[230px] rounded-xl border border-rule-strong bg-surface p-3 text-[12px] shadow-lift"
              style={tooltipOnLeft ? { right: `${100 - hoverLeftPct + 2}%` } : { left: `${hoverLeftPct + 2}%` }}
              role="status"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-3">
                {t('chart.leaveAfter', { n: hoverRow.months, date: formatDateShort(hoverRow.checkOut) })}
              </div>
              <div className="mt-2 space-y-1">
                {hoverDetails.a1 ? (
                  <div className="flex justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-ink-2"><span className="h-2 w-2 rounded-full" style={{ background: COLOR_A }} />{nameA}</span>
                    <span className="tnum font-medium">{hoverDetails.a1.cost.netPaise !== null ? `₹${new Intl.NumberFormat('en-IN').format(hoverDetails.a1.cost.netPaise / 100)}` : '—'}</span>
                  </div>
                ) : null}
                {hoverDetails.a2 ? (
                  <div className="flex justify-between gap-2 pl-3.5 text-ink-3">
                    <span>if promise holds</span>
                    <span className="tnum">{hoverDetails.a2.cost.netPaise !== null ? `₹${new Intl.NumberFormat('en-IN').format(hoverDetails.a2.cost.netPaise / 100)}` : '—'}</span>
                  </div>
                ) : null}
                {hoverDetails.b1 ? (
                  <div className="flex justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-ink-2"><span className="h-2 w-2 rounded-full" style={{ background: COLOR_B }} />{nameB}</span>
                    <span className="tnum font-medium">{hoverDetails.b1.cost.netPaise !== null ? `₹${new Intl.NumberFormat('en-IN').format(hoverDetails.b1.cost.netPaise / 100)}` : '—'}</span>
                  </div>
                ) : null}
                {hoverDetails.b2 ? (
                  <div className="flex justify-between gap-2 pl-3.5 text-ink-3">
                    <span>if promise holds</span>
                    <span className="tnum">{hoverDetails.b2.cost.netPaise !== null ? `₹${new Intl.NumberFormat('en-IN').format(hoverDetails.b2.cost.netPaise / 100)}` : '—'}</span>
                  </div>
                ) : null}
              </div>
              <div className="mt-2 border-t border-rule pt-1.5 font-medium text-ink">{hoverDetails.verdict}</div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function findLockInBoundarySafe(rows: ChartRow[], id: 'A' | 'B'): number | null {
  try {
    return findLockInBoundary(rows, id);
  } catch {
    return null;
  }
}
