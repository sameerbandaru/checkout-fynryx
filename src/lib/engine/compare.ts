import { computeCost, applyDeductionRule, valueKey } from './cost';
import { computeStay } from './dates';
import { formatINR } from './money';
import { TERM_KEYS } from './types';
import type {
  Claim,
  ClaimBasis,
  ClaimValue,
  ComparisonResult,
  CostResult,
  DecisiveAnalysis,
  DecisiveCandidateOutcome,
  OfferId,
  OfferScenario,
  PairOutcome,
  ResolvedTerms,
  ScenarioCandidate,
  TermKey,
} from './types';

export const ENGINE_VERSION = '1.0.0';

export interface OfferClaimSet {
  offerId: OfferId;
  name: string;
  claims: Claim[];
  revisions?: { id: string; claimIds: string[]; scope: Claim['scope'] }[];
  selectedRevisionId?: string | null;
  resolutions?: Partial<Record<TermKey, string>>;
}

export interface ComparisonInput {
  stay: { checkIn: string; checkOut: string };
  offers: Record<OfferId, OfferClaimSet>;
}

const BASIS_PRIORITY: Record<ClaimBasis, number> = {
  user: 0,
  revision: 1,
  written: 2,
  listing: 3,
  message: 4,
  promise: 5,
};

const MAX_SCENARIOS = 8;

export function basisLabel(basis: ClaimBasis): string {
  switch (basis) {
    case 'promise':
      return 'voice promise';
    case 'written':
      return 'written agreement';
    case 'listing':
      return 'listing';
    case 'message':
      return 'operator message';
    case 'revision':
      return 'revised written offer';
    case 'user':
      return 'your assumption';
  }
}

export function scenarioLabelForBasis(basis: ClaimBasis, offerName: string): string {
  switch (basis) {
    case 'promise':
      return `If ${offerName}'s voice promise holds`;
    case 'written':
      return `Under ${offerName}'s written agreement`;
    case 'listing':
      return `Under ${offerName}'s listing`;
    case 'message':
      return `Using ${offerName}'s message`;
    case 'revision':
      return `With ${offerName}'s revised written offer`;
    case 'user':
      return `Using your assumption for ${offerName}`;
  }
}

/** Whether a revised offer's scope covers this stay. */
export function scopeCoversStay(scope: Claim['scope'], stay: { checkIn: string; checkOut: string; wholeMonths: number; partial: boolean }): boolean {
  if (!scope) return true;
  if (scope.checkIn && scope.checkIn !== stay.checkIn) return false;
  if (scope.checkOut && scope.checkOut !== stay.checkOut) return false;
  const effectiveMonths = stay.wholeMonths + (stay.partial ? 1 : 0);
  if (scope.minMonths !== undefined && effectiveMonths < scope.minMonths) return false;
  if (scope.maxMonths !== undefined && effectiveMonths > scope.maxMonths) return false;
  return true;
}

function claimInScope(
  offer: OfferClaimSet,
  claim: Claim,
  stay: { checkIn: string; checkOut: string; wholeMonths: number; partial: boolean },
): boolean {
  if (claim.basis === 'revision' && (!claim.revisionId || claim.revisionId !== offer.selectedRevisionId)) {
    return false;
  }
  if (claim.scope) return scopeCoversStay(claim.scope, stay);
  return true;
}

export interface CandidateMap {
  [offerId: string]: Partial<Record<TermKey, ScenarioCandidate[]>>;
}

interface OfferBuild {
  scenarios: OfferScenario[];
  warnings: string[];
  candidates: Partial<Record<TermKey, ScenarioCandidate[]>>;
  resolvedPrimary: ResolvedTerms;
}

function dedupeCandidates(claims: Claim[]): ScenarioCandidate[] {
  const seen = new Map<string, ScenarioCandidate>();
  const sorted = [...claims].sort((a, b) => {
    const p = BASIS_PRIORITY[a.basis] - BASIS_PRIORITY[b.basis];
    if (p !== 0) return p;
    // Higher confidence first within a basis.
    return b.confidence - a.confidence;
  });
  for (const c of sorted) {
    const k = valueKey(c.value);
    if (!seen.has(k)) {
      seen.set(k, { claimId: c.id, basis: c.basis, label: c.label, valueKey: k, value: c.value });
    }
  }
  return [...seen.values()];
}

function resolveTerm(
  resolved: ResolvedTerms,
  term: TermKey,
  candidate: ScenarioCandidate,
): void {
  const base = { claimId: candidate.claimId, basis: candidate.basis, label: candidate.label };
  switch (term) {
    case 'rent':
      if (candidate.value.kind === 'money') {
        resolved.rent = { ...base, amountPaise: candidate.value.amountPaise };
      }
      break;
    case 'deposit':
      if (candidate.value.kind === 'deposit') {
        resolved.deposit = {
          ...base,
          amountPaise: candidate.value.amountPaise,
          describedRefundable: candidate.value.describedRefundable,
        };
      }
      break;
    case 'early_exit_deduction':
      if (candidate.value.kind === 'deduction_rule') {
        resolved.deductionRule = { ...base, rule: candidate.value.rule };
      }
      break;
    case 'minimum_stay':
      if (candidate.value.kind === 'months') {
        resolved.minimumStay = { ...base, months: candidate.value.months };
      }
      break;
    case 'notice_period':
      if (candidate.value.kind === 'days') {
        resolved.noticePeriod = { ...base, days: candidate.value.days };
      }
      break;
    case 'other_fees':
      if (candidate.value.kind === 'fees') {
        resolved.fees = { ...base, fees: candidate.value.fees };
      }
      break;
  }
}

function ruleYieldsUnknownAt(rule: Extract<ClaimValue, { kind: 'deduction_rule' }>['rule'], wholeMonths: number): boolean {
  if (rule.kind === 'unknown') return true;
  if (rule.kind === 'unknown_before_months') return wholeMonths < rule.months;
  return false;
}

function buildOffer(
  offer: OfferClaimSet,
  stayMath: ReturnType<typeof computeStay>,
): OfferBuild {
  const warnings: string[] = [];
  const active = offer.claims.filter((c) => c.active);
  const candidatesByTerm: Partial<Record<TermKey, ScenarioCandidate[]>> = {};

  for (const term of TERM_KEYS) {
    const termClaims = active.filter(
      (c) => c.term === term && claimInScope(offer, c, stayMath),
    );
    const resolvedId = offer.resolutions?.[term];
    let candidates: ScenarioCandidate[];
    if (resolvedId) {
      const chosen = termClaims.find((c) => c.id === resolvedId);
      candidates = chosen
        ? [{ claimId: chosen.id, basis: chosen.basis, label: chosen.label, valueKey: valueKey(chosen.value), value: chosen.value }]
        : dedupeCandidates(termClaims);
    } else {
      candidates = dedupeCandidates(termClaims);
    }

    // A selected revision that covers this term settles the dispute for this stay.
    if (offer.selectedRevisionId && !resolvedId) {
      const revClaim = candidates.find((c) => c.basis === 'revision');
      if (revClaim) candidates = [revClaim];
    }

    if (candidates.length > 0) candidatesByTerm[term] = candidates;
  }

  // Warn when a selected revision exists but its scope excludes the current stay.
  if (offer.selectedRevisionId) {
    const revClaims = active.filter((c) => c.revisionId === offer.selectedRevisionId);
    const anyInScope = revClaims.some((c) => scopeCoversStay(c.scope, stayMath));
    if (revClaims.length > 0 && !anyInScope) {
      const s = revClaims[0].scope;
      const covers = s?.checkIn && s?.checkOut ? `${s.checkIn} → ${s.checkOut}` : 'a different stay length';
      warnings.push(
        `The revised written offer covers ${covers} only, so it does not apply to these dates. The original terms are used instead.`,
      );
    }
  }

  // Cartesian product of candidate lists, capped.
  const varying = TERM_KEYS.filter((t) => (candidatesByTerm[t]?.length ?? 0) > 1);
  const combos: { term: TermKey; candidate: ScenarioCandidate }[][] = [];
  let overflow = false;
  const walk = (idx: number, acc: { term: TermKey; candidate: ScenarioCandidate }[]) => {
    if (combos.length >= MAX_SCENARIOS) {
      overflow = true;
      return;
    }
    if (idx === varying.length) {
      combos.push([...acc]);
      return;
    }
    const term = varying[idx];
    for (const cand of candidatesByTerm[term]!) {
      acc.push({ term, candidate: cand });
      walk(idx + 1, acc);
      acc.pop();
    }
  };
  walk(0, []);
  if (overflow) {
    warnings.push('Many conflicting values were found; only the first few combinations are shown. Correct the evidence to narrow this down.');
  }

  const scenarios: OfferScenario[] = combos.map((combo, i) => {
    const resolved: ResolvedTerms = {};
    const basisByTerm: OfferScenario['basisByTerm'] = {};
    for (const term of TERM_KEYS) {
      const list = candidatesByTerm[term];
      if (!list || list.length === 0) continue;
      const chosen = combo.find((c) => c.term === term)?.candidate ?? list[0];
      resolveTerm(resolved, term, chosen);
      basisByTerm[term] = { claimId: chosen.claimId, basis: chosen.basis, label: chosen.label };
    }
    const cost = computeCost(resolved, stayMath);
    const key = combo.length > 0 ? combo.map((c) => `${c.term}:${c.candidate.basis}:${c.candidate.valueKey}`).join('|') : 'single';
    const allBases = new Set(Object.values(basisByTerm).map((b) => b.basis));
    const label =
      combo.length > 0
        ? combo
            .map((c) => scenarioLabelForBasis(c.candidate.basis, offer.name))
            .filter((v, idx, arr) => arr.indexOf(v) === idx)
            .join(' · ')
        : allBases.has('revision')
          ? scenarioLabelForBasis('revision', offer.name)
          : allBases.has('user')
            ? scenarioLabelForBasis('user', offer.name)
            : 'Stated terms';
    return { key: key || `s${i}`, label, basisByTerm, resolved, cost };
  });

  // Stable order: explicit/chosen bases first, spoken promises last.
  const rank = (s: OfferScenario): number => {
    const bases = Object.values(s.basisByTerm).map((b) => b.basis);
    if (bases.includes('promise')) return 5;
    if (bases.includes('revision')) return 1;
    if (bases.includes('user')) return 0;
    if (bases.includes('written')) return 2;
    if (bases.includes('listing')) return 3;
    if (bases.includes('message')) return 4;
    return 2;
  };
  scenarios.sort((a, b) => rank(a) - rank(b));

  const resolvedPrimary = scenarios[0]?.resolved ?? {};

  return { scenarios, warnings, candidates: candidatesByTerm, resolvedPrimary };
}

function describeUnknown(cost: CostResult): string {
  if (cost.missing.length === 0) return 'Cost could not be calculated.';
  return cost.missing[0].reason;
}

export function buildComparison(input: ComparisonInput): ComparisonResult {
  const stayMath = computeStay(input.stay.checkIn, input.stay.checkOut);
  const a = buildOffer(input.offers.A, stayMath);
  const b = buildOffer(input.offers.B, stayMath);

  const pairs: PairOutcome[] = [];
  for (const sa of a.scenarios) {
    for (const sb of b.scenarios) {
      const aNet = sa.cost.netPaise;
      const bNet = sb.cost.netPaise;
      let winner: PairOutcome['winner'] = null;
      let marginPaise: number | null = null;
      let reason: string | undefined;
      if (aNet === null || bNet === null) {
        reason =
          aNet === null && bNet === null
            ? `PG A: ${describeUnknown(sa.cost)} PG B: ${describeUnknown(sb.cost)}`
            : aNet === null
              ? `PG A: ${describeUnknown(sa.cost)}`
              : `PG B: ${describeUnknown(sb.cost)}`;
      } else if (aNet === bNet) {
        winner = 'tie';
        marginPaise = 0;
      } else if (aNet < bNet) {
        winner = 'A';
        marginPaise = bNet - aNet;
      } else {
        winner = 'B';
        marginPaise = aNet - bNet;
      }
      const parts: string[] = [];
      if (a.scenarios.length > 1) parts.push(sa.label);
      if (b.scenarios.length > 1) parts.push(sb.label);
      let pairLabel = parts.join(' · ');
      if (!pairLabel) {
        const distinct = [sa.label, sb.label].filter((l) => l !== 'Stated terms');
        pairLabel = distinct.length > 0 ? [...new Set(distinct)].join(' · ') : 'Stated terms';
      }
      pairs.push({
        key: `${sa.key}::${sb.key}`,
        label: pairLabel,
        aKey: sa.key,
        bKey: sb.key,
        aNetPaise: aNet,
        bNetPaise: bNet,
        winner,
        marginPaise,
        reason,
      });
    }
  }

  const knownPairs = pairs.filter((p) => p.winner !== null);
  const winners = [...new Set(knownPairs.map((p) => p.winner!))];

  let status: ComparisonResult['status'];
  let dependableWinner: OfferId | undefined;
  let marginRange: ComparisonResult['marginRange'];

  if (knownPairs.length === 0) {
    status = 'cannot_compare';
  } else if (winners.length === 1) {
    const w = winners[0];
    if (w === 'tie') {
      status = 'tie';
    } else {
      status = 'winner';
      dependableWinner = w;
      const margins = knownPairs.filter((p) => p.winner === w).map((p) => p.marginPaise!);
      marginRange = { minPaise: Math.min(...margins), maxPaise: Math.max(...margins) };
    }
  } else {
    status = 'unresolved';
  }

  // Which terms are unresolved at this stay?
  const unresolvedTerms: { offerId: OfferId; term: TermKey }[] = [];
  for (const [offerId, build] of [
    ['A', a],
    ['B', b],
  ] as const) {
    for (const term of TERM_KEYS) {
      const cands = build.candidates[term];
      if (!cands || cands.length === 0) continue;
      const multi = cands.length > 1;
      const unknownRule =
        term === 'early_exit_deduction' &&
        cands.some((c) => c.value.kind === 'deduction_rule' && ruleYieldsUnknownAt(c.value.rule, stayMath.wholeMonths));
      if (multi || unknownRule) unresolvedTerms.push({ offerId, term });
    }
  }

  const decisive = findDecisive(a, b, stayMath, unresolvedTerms);

  let noQuestionReason: string | null = null;
  if (!decisive) {
    if (status === 'winner' && unresolvedTerms.length > 0) {
      noQuestionReason = `Both readings point to ${input.offers[dependableWinner!].name} — no clarification is needed to decide.`;
    } else if (status === 'winner') {
      noQuestionReason = 'Every stated term is consistent. No question is needed to decide.';
    } else if (status === 'tie') {
      noQuestionReason = 'Both offers cost exactly the same under the stated terms.';
    } else if (status === 'cannot_compare') {
      noQuestionReason = 'Information is missing. Add or correct the missing terms first.';
    } else if (unresolvedTerms.length > 0) {
      noQuestionReason = 'The unresolved terms do not change which offer costs less at this stay length.';
    }
  }

  const summary = buildSummary(status, pairs, input, dependableWinner, marginRange, decisive);

  return {
    stay: { ...input.stay },
    stayMath,
    offers: {
      A: { scenarios: a.scenarios, warnings: a.warnings },
      B: { scenarios: b.scenarios, warnings: b.warnings },
    },
    pairs,
    status,
    winners,
    dependableWinner,
    marginRange,
    unresolvedTerms,
    decisive,
    noQuestionReason,
    summary,
  };
}

function findDecisive(
  a: OfferBuild,
  b: OfferBuild,
  stayMath: ReturnType<typeof computeStay>,
  unresolvedTerms: { offerId: OfferId; term: TermKey }[],
): DecisiveAnalysis | null {
  let best: DecisiveAnalysis | null = null;
  let bestSwing = -1;

  for (const u of unresolvedTerms) {
    if (u.term !== 'early_exit_deduction') continue;
    const self = u.offerId === 'A' ? a : b;
    const other = u.offerId === 'A' ? b : a;
    const otherId: OfferId = u.offerId === 'A' ? 'B' : 'A';
    const cands = self.candidates.early_exit_deduction;
    if (!cands || cands.length === 0) continue;

    const base = self.resolvedPrimary;
    const deposit = base.deposit?.amountPaise;
    if (!base.rent || !base.fees || deposit === undefined) continue;

    const rentPaise =
      base.rent.amountPaise * stayMath.wholeMonths +
      (stayMath.partial
        ? Math.round((base.rent.amountPaise * stayMath.extraDays) / stayMath.cycleDays)
        : 0);
    let feesPaise = 0;
    for (const item of base.fees.fees.items) {
      if (item.includedInRent) continue;
      if (item.cadence === 'one_time') feesPaise += item.amountPaise;
      else
        feesPaise +=
          item.amountPaise * stayMath.wholeMonths +
          (stayMath.partial ? Math.round((item.amountPaise * stayMath.extraDays) / stayMath.cycleDays) : 0);
    }
    const offerBasePaise = rentPaiseSafe(rentPaise, feesPaise);

    for (const otherScenario of other.scenarios) {
      const otherNet = otherScenario.cost.netPaise;
      if (otherNet === null) continue;
      const threshold = otherNet - offerBasePaise;

      const outcomes: DecisiveCandidateOutcome[] = cands.map((c) => {
        let deduction: number | null = null;
        if (c.value.kind === 'deduction_rule') {
          deduction = applyDeductionRule(c.value.rule, deposit, stayMath.wholeMonths).deductionPaise;
        }
        const net = deduction === null ? null : offerBasePaise + deduction;
        let winner: DecisiveCandidateOutcome['winner'] = null;
        let margin: number | null = null;
        if (net !== null) {
          if (net === otherNet) {
            winner = 'tie';
            margin = 0;
          } else if (net < otherNet) {
            winner = u.offerId;
            margin = otherNet - net;
          } else {
            winner = otherId;
            margin = net - otherNet;
          }
        }
        return {
          claimId: c.claimId,
          basis: c.basis,
          label: c.label,
          deductionPaise: deduction,
          offerNetPaise: net,
          winner,
          marginPaise: margin,
        };
      });

      const unknownCandidate = outcomes.some((o) => o.deductionPaise === null);
      const knownWinners = new Set(outcomes.filter((o) => o.winner !== null).map((o) => o.winner));
      const couldFlipByUnknown = unknownCandidate && threshold >= 0 && threshold <= deposit;
      const flips = knownWinners.size > 1 || couldFlipByUnknown;

      if (!flipsOrFalse(flips)) continue;

      const knownDeductions = outcomes
        .map((o) => o.deductionPaise)
        .filter((d): d is number => d !== null);
      const lo = knownDeductions.length ? Math.min(...knownDeductions) : 0;
      const hi = knownDeductions.length ? Math.max(...knownDeductions) : deposit;
      const swing = Math.max(hi, threshold) - Math.min(lo, threshold);

      const selfName = u.offerId === 'A' ? 'PG A' : 'PG B';
      const otherName = otherId === 'A' ? 'PG A' : 'PG B';
      const explanation =
        threshold < 0
          ? `${otherName} costs less even if ${selfName} deducts nothing.`
          : `At ${stayMath.wholeMonths} months, ${selfName} costs ${formatINR(offerBasePaise)} before any deposit deduction and ${otherName} costs ${formatINR(otherNet)}. ` +
            `${selfName} is cheaper only if the deduction is below ${formatINR(threshold)}; at exactly ${formatINR(threshold)} it is a tie; above that, ${otherName} is cheaper.`;

      const analysis: DecisiveAnalysis = {
        term: u.term,
        offerId: u.offerId,
        kind: 'deduction_threshold',
        thresholdPaise: threshold,
        offerBasePaise,
        otherOfferNetPaise: otherNet,
        otherOfferScenarioKey: otherScenario.key,
        candidateOutcomes: outcomes,
        flips: true,
        unknownCandidate,
        explanation,
      };
      if (swing > bestSwing) {
        best = analysis;
        bestSwing = swing;
      }
    }
  }
  return best;
}

function rentPaiseSafe(rent: number, fees: number): number {
  return rent + fees;
}

function flipsOrFalse(v: boolean): boolean {
  return v;
}

function buildSummary(
  status: ComparisonResult['status'],
  pairs: PairOutcome[],
  input: ComparisonInput,
  dependableWinner: OfferId | undefined,
  marginRange: ComparisonResult['marginRange'],
  decisive: DecisiveAnalysis | null,
): string {
  const nameA = input.offers.A.name;
  const nameB = input.offers.B.name;
  const known = pairs.filter((p) => p.winner !== null);
  if (status === 'cannot_compare') {
    const p = pairs[0];
    return `Can't compare yet — ${p?.reason ?? 'terms are missing.'}`;
  }
  if (status === 'tie') {
    return `Exact tie: ${nameA} and ${nameB} both cost ${formatINR(known[0].aNetPaise!)} for this stay.`;
  }
  if (status === 'winner' && dependableWinner) {
    const name = dependableWinner === 'A' ? nameA : nameB;
    if (marginRange && marginRange.minPaise !== marginRange.maxPaise) {
      return `${name} costs less under every reading — by ${formatINR(marginRange.minPaise)} to ${formatINR(marginRange.maxPaise)}.`;
    }
    return `${name} costs less by ${formatINR(marginRange?.minPaise ?? known[0].marginPaise!)}.`;
  }
  if (status === 'unresolved') {
    const lines = known.map((p) => {
      const w = p.winner === 'A' ? nameA : p.winner === 'B' ? nameB : 'Tie';
      const margin = p.marginPaise ? ` by ${formatINR(p.marginPaise)}` : '';
      const cond = p.label && p.label !== 'Stated terms' ? `${p.label}: ` : '';
      return `${cond}${w} costs less${margin}`;
    });
    return `No winner yet — ${lines.join('; ')}.${decisive ? ` The answer depends on one number: ${formatINR(decisive.thresholdPaise)}.` : ''}`;
  }
  return '';
}
