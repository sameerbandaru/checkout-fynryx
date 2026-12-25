import { computeCost, applyDeductionRule } from './cost';
import { addMonthsISO, computeStay, formatDateShort } from './dates';
import { formatINR } from './money';
import { scopeCoversStay } from './compare';
import type {
  Claim,
  ComparisonResult,
  CostResult,
  OfferId,
  OfferScenario,
  SessionData,
  TermKey,
} from './types';
import type { OfferClaimSet } from './compare';

export function buildComparisonInput(session: SessionData): {
  stay: { checkIn: string; checkOut: string };
  offers: Record<OfferId, OfferClaimSet>;
} {
  const make = (id: OfferId): OfferClaimSet => ({
    offerId: id,
    name: session.offers[id].name,
    claims: session.claims.filter((c) => c.offerId === id),
    revisions: session.revisions
      .filter((r) => r.offerId === id)
      .map((r) => ({ id: r.id, claimIds: r.claimIds, scope: r.scope })),
    selectedRevisionId: session.selectedRevision[id] ?? null,
    resolutions: session.resolutions[id] ?? {},
  });
  return {
    stay: { checkIn: session.stay.checkIn, checkOut: session.stay.checkOut },
    offers: { A: make('A'), B: make('B') },
  };
}

export interface WhatIfOutcome {
  scenarioKey: string;
  label: string;
  otherNetPaise: number;
  winner: OfferId | 'tie';
  marginPaise: number;
}

export interface WhatIfResult {
  offerId: OfferId;
  offerBasePaise: number;
  offerNetPaise: number;
  depositPaise: number | null;
  deductionPaise: number;
  /** Deduction at which the offers tie, if the other offer's cost is known. */
  thresholdPaise: number | null;
  outcomes: WhatIfOutcome[];
}

/**
 * Pure what-if: what does offer X cost (and who wins) if the deposit deduction were D?
 * Uses the offer's primary scenario for rent, fees and deposit, and compares against
 * every scenario of the other offer so uncertainty is never hidden.
 */
export function deductionWhatIf(
  comparison: ComparisonResult,
  offerId: OfferId,
  deductionPaise: number,
): WhatIfResult | null {
  const self = comparison.offers[offerId];
  const otherId: OfferId = offerId === 'A' ? 'B' : 'A';
  const other = comparison.offers[otherId];
  const primary = self.scenarios[0];
  if (!primary) return null;
  const c = primary.cost;
  if (c.rentPaise === null || c.feesPaise === null) return null;
  const deposit = c.depositPaise;
  const capped = deposit !== null ? Math.min(Math.max(deductionPaise, 0), deposit) : Math.max(deductionPaise, 0);
  const base = c.rentPaise + c.feesPaise;
  const net = base + capped;
  const outcomes: WhatIfOutcome[] = [];
  for (const s of other.scenarios) {
    if (s.cost.netPaise === null) continue;
    const otherNet = s.cost.netPaise;
    let winner: OfferId | 'tie';
    let margin: number;
    if (net === otherNet) {
      winner = 'tie';
      margin = 0;
    } else if (net < otherNet) {
      winner = offerId;
      margin = otherNet - net;
    } else {
      winner = otherId;
      margin = net - otherNet;
    }
    outcomes.push({ scenarioKey: s.key, label: s.label, otherNetPaise: otherNet, winner, marginPaise: margin });
  }
  const threshold = outcomes.length > 0 ? outcomes[0].otherNetPaise - base : null;
  return {
    offerId,
    offerBasePaise: base,
    offerNetPaise: net,
    depositPaise: deposit,
    deductionPaise: capped,
    thresholdPaise: threshold,
    outcomes,
  };
}

export interface StepExplanation {
  fromMonths: number;
  toMonths: number;
  deltaPaise: number | null;
  isDrop: boolean;
  headline: string;
  detail: string;
}

/** Explains the change in net cost when the stay grows by one month. */
export function explainStep(
  offerName: string,
  from: { months: number; scenario: OfferScenario },
  to: { months: number; scenario: OfferScenario },
): StepExplanation {
  const a = from.scenario.cost;
  const b = to.scenario.cost;
  const base = { fromMonths: from.months, toMonths: to.months };
  if (a.netPaise === null || b.netPaise === null) {
    const reason = b.missing[0]?.reason ?? a.missing[0]?.reason ?? 'The terms do not establish the cost for one of these stays.';
    return {
      ...base,
      deltaPaise: null,
      isDrop: false,
      headline: `Can't compare ${from.months} and ${to.months} months yet`,
      detail: reason,
    };
  }
  const delta = b.netPaise - a.netPaise;
  const rentAdded = (b.rentPaise ?? 0) - (a.rentPaise ?? 0);
  const dedA = a.deductionPaise ?? 0;
  const dedB = b.deductionPaise ?? 0;
  const dedChange = dedB - dedA;

  if (delta < 0 && dedChange < 0) {
    return {
      ...base,
      deltaPaise: delta,
      isDrop: true,
      headline: `${to.months} months in ${offerName} costs ${formatINR(-delta)} less than ${from.months}`,
      detail: `At ${to.months} months the ${formatINR(-dedChange)} deposit deduction stops applying, which is more than the ${formatINR(rentAdded)} rent for the extra month. You do not have to stay longer — but if your plans might extend, leaving earlier costs more.`,
    };
  }
  if (delta < 0) {
    return {
      ...base,
      deltaPaise: delta,
      isDrop: true,
      headline: `${to.months} months costs ${formatINR(-delta)} less than ${from.months}`,
      detail: `The total falls even though the stay is longer.`,
    };
  }
  if (dedChange > 0) {
    return {
      ...base,
      deltaPaise: delta,
      isDrop: false,
      headline: `${to.months} months costs ${formatINR(delta)} more than ${from.months}`,
      detail: `A ${formatINR(dedChange)} deposit deduction starts applying at ${to.months} months, on top of ${formatINR(rentAdded)} rent.`,
    };
  }
  return {
    ...base,
    deltaPaise: delta,
    isDrop: false,
    headline: `${to.months} months costs ${formatINR(delta)} more than ${from.months}`,
    detail: `One more month adds ${formatINR(rentAdded)} rent.`,
  };
}

/** Explains the deposit rule at a stay length in plain language for a term row. */
export function describeDeductionAt(claim: Claim | undefined, depositPaise: number | null, wholeMonths: number): string | null {
  if (!claim || claim.value.kind !== 'deduction_rule' || depositPaise === null) return null;
  return applyDeductionRule(claim.value.rule, depositPaise, wholeMonths).note;
}

/** Builds the per-duration table (1..N months from check-in) using primary scenarios. */
export interface DurationRow {
  months: number;
  checkOut: string;
  comparison: ComparisonResult;
}

export function buildDurationRows(
  build: (checkOut: string) => ComparisonResult,
  checkIn: string,
  maxMonths: number,
): DurationRow[] {
  const rows: DurationRow[] = [];
  for (let m = 1; m <= maxMonths; m++) {
    const checkOut = addMonthsISO(checkIn, m);
    rows.push({ months: m, checkOut, comparison: build(checkOut) });
  }
  return rows;
}

export function stayLabel(stay: { checkIn: string; checkOut: string }): string {
  return `${formatDateShort(stay.checkIn)} → ${formatDateShort(stay.checkOut)}`;
}

export function revisionCoversStay(scope: Claim['scope'], stay: { checkIn: string; checkOut: string }): boolean {
  try {
    const m = computeStay(stay.checkIn, stay.checkOut);
    return scopeCoversStay(scope, m);
  } catch {
    return false;
  }
}
