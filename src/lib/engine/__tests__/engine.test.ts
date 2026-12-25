import { describe, expect, it } from 'vitest';
import { addMonthsISO, computeStay, formatDuration, formatStayRange, daysBetween } from '../dates';
import { formatINR, parseRupeesInput, rupeesToPaise } from '../money';
import { buildComparison, type OfferClaimSet } from '../compare';
import { deductionWhatIf, explainStep } from '../explain';
import { computeCost } from '../cost';
import type { } from '../types';
import type { Claim, ClaimValue, DeductionRule, OfferId, TermKey } from '../types';

let counter = 0;
function claim(
  offerId: OfferId,
  term: TermKey,
  value: ClaimValue,
  basis: Claim['basis'],
  extra: Partial<Claim> = {},
): Claim {
  counter++;
  return {
    id: `c${counter}`,
    offerId,
    term,
    basis,
    value,
    label: `${term} (${basis})`,
    quote: `${term} quote`,
    sourceKind:
      basis === 'promise' ? 'voice' : basis === 'revision' ? 'revised_offer' : basis === 'listing' ? 'listing' : basis === 'user' ? 'user' : 'document',
    evidenceId: null,
    confidence: 0.95,
    active: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    ...extra,
  };
}

const money = (rupees: number): ClaimValue => ({ kind: 'money', amountPaise: rupeesToPaise(rupees) });
const deposit = (rupees: number, describedRefundable: boolean | null = true): ClaimValue => ({
  kind: 'deposit',
  amountPaise: rupeesToPaise(rupees),
  describedRefundable,
});
const rule = (r: DeductionRule): ClaimValue => ({ kind: 'deduction_rule', rule: r });
const noFees: ClaimValue = { kind: 'fees', fees: { items: [], noOtherFees: true } };

const STAY = { checkIn: '2027-01-01', checkOut: '2027-05-01' };

/** Reference fixture claims, matching the brief's ₹2,800 question. */
function referenceOffers(): Record<OfferId, OfferClaimSet> {
  const aClaims: Claim[] = [
    claim('A', 'rent', money(8000), 'listing'),
    claim('A', 'deposit', deposit(10000), 'listing'),
    claim('A', 'minimum_stay', { kind: 'months', months: 6 }, 'written'),
    claim('A', 'early_exit_deduction', rule({ kind: 'full_deposit_before_months', months: 6 }), 'written'),
    claim('A', 'early_exit_deduction', rule({ kind: 'none' }), 'promise'),
    claim('A', 'other_fees', noFees, 'listing'),
  ];
  const bClaims: Claim[] = [
    claim('B', 'rent', money(8700), 'listing'),
    claim('B', 'deposit', deposit(5000), 'listing'),
    claim('B', 'minimum_stay', { kind: 'months', months: 3 }, 'written'),
    claim('B', 'early_exit_deduction', rule({ kind: 'unknown_before_months', months: 3 }), 'written'),
    claim('B', 'other_fees', noFees, 'listing'),
  ];
  return {
    A: { offerId: 'A', name: 'Sai Krupa PG', claims: aClaims },
    B: { offerId: 'B', name: 'Lakeview PG', claims: bClaims },
  };
}

describe('dates', () => {
  it('counts exactly four full billing months for 1 Jan → 1 May', () => {
    const s = computeStay('2027-01-01', '2027-05-01');
    expect(s.wholeMonths).toBe(4);
    expect(s.extraDays).toBe(0);
    expect(s.totalDays).toBe(120);
    expect(s.partial).toBe(false);
  });

  it('handles partial months and cycle length', () => {
    const s = computeStay('2027-01-01', '2027-05-16');
    expect(s.wholeMonths).toBe(4);
    expect(s.extraDays).toBe(15);
    expect(s.cycleDays).toBe(31);
    expect(s.partial).toBe(true);
  });

  it('clamps month-end anniversaries', () => {
    expect(addMonthsISO('2027-01-31', 1)).toBe('2027-02-28');
    expect(computeStay('2027-01-31', '2027-02-28').wholeMonths).toBe(1);
  });

  it('rejects invalid stays', () => {
    expect(() => computeStay('2027-05-01', '2027-01-01')).toThrow();
    expect(() => computeStay('2027-01-01', '2027-01-01')).toThrow();
    expect(() => computeStay('bad', '2027-01-01')).toThrow();
  });

  it('formats ranges and durations', () => {
    expect(formatStayRange('2027-01-01', '2027-05-01')).toBe('1 Jan → 1 May 2027');
    expect(formatDuration({ wholeMonths: 4, extraDays: 0 })).toBe('4 months');
    expect(formatDuration({ wholeMonths: 3, extraDays: 1 })).toBe('3 months 1 day');
    expect(daysBetween('2027-01-01', '2027-05-01')).toBe(120);
  });
});

describe('money', () => {
  it('uses Indian grouping and integer paise', () => {
    expect(formatINR(rupeesToPaise(34800))).toBe('₹34,800');
    expect(formatINR(rupeesToPaise(120000))).toBe('₹1,20,000');
    expect(formatINR(-rupeesToPaise(7200))).toBe('−₹7,200');
    expect(formatINR(rupeesToPaise(34500.5))).toBe('₹34,501');
  });

  it('parses user input safely', () => {
    expect(parseRupeesInput('2,500')).toBe(250000);
    expect(parseRupeesInput('₹2,500.50')).toBe(250050);
    expect(parseRupeesInput('abc')).toBeNull();
    expect(parseRupeesInput('-500')).toBeNull();
  });
});

describe('reference case: the ₹2,800 question', () => {
  it('matches every row of the duration table for the original written terms', () => {
    const offers = referenceOffers();
    const expected: Record<number, { a: number; b: number; winner: 'A' | 'B'; margin: number }> = {
      3: { a: 34000, b: 26100, winner: 'B', margin: 7900 },
      4: { a: 42000, b: 34800, winner: 'B', margin: 7200 },
      5: { a: 50000, b: 43500, winner: 'B', margin: 6500 },
      6: { a: 48000, b: 52200, winner: 'A', margin: 4200 },
      9: { a: 72000, b: 78300, winner: 'A', margin: 6300 },
    };
    for (const [months, exp] of Object.entries(expected)) {
      const m = Number(months);
      const c = buildComparison({
        stay: { checkIn: '2027-01-01', checkOut: addMonthsISO('2027-01-01', m) },
        offers,
      });
      const writtenPair = c.pairs.find((p) => p.label.includes('written agreement') || c.pairs.length === 1)!;
      expect(writtenPair.aNetPaise, `A at ${m}m`).toBe(rupeesToPaise(exp.a));
      expect(writtenPair.bNetPaise, `B at ${m}m`).toBe(rupeesToPaise(exp.b));
      expect(writtenPair.winner, `winner at ${m}m`).toBe(exp.winner);
      expect(writtenPair.marginPaise, `margin at ${m}m`).toBe(rupeesToPaise(exp.margin));
    }
  });

  it('at four months presents both outcomes and no unconditional winner', () => {
    const c = buildComparison({ stay: STAY, offers: referenceOffers() });
    expect(c.status).toBe('unresolved');
    expect(c.dependableWinner).toBeUndefined();
    expect(c.pairs).toHaveLength(2);
    const written = c.pairs.find((p) => p.label.includes('written agreement'))!;
    const promise = c.pairs.find((p) => p.label.includes('voice promise'))!;
    expect(written.aNetPaise).toBe(4200000);
    expect(written.bNetPaise).toBe(3480000);
    expect(written.winner).toBe('B');
    expect(written.marginPaise).toBe(720000);
    expect(promise.aNetPaise).toBe(3200000);
    expect(promise.bNetPaise).toBe(3480000);
    expect(promise.winner).toBe('A');
    expect(promise.marginPaise).toBe(280000);
  });

  it('finds the ₹2,800 break-even and both candidate outcomes', () => {
    const c = buildComparison({ stay: STAY, offers: referenceOffers() });
    expect(c.decisive).not.toBeNull();
    const d = c.decisive!;
    expect(d.offerId).toBe('A');
    expect(d.term).toBe('early_exit_deduction');
    expect(d.thresholdPaise).toBe(280000);
    expect(d.offerBasePaise).toBe(3200000);
    expect(d.otherOfferNetPaise).toBe(3480000);
    const byDeduction = new Map(d.candidateOutcomes.map((o) => [o.deductionPaise, o]));
    expect(byDeduction.get(0)?.winner).toBe('A');
    expect(byDeduction.get(0)?.marginPaise).toBe(280000);
    expect(byDeduction.get(1000000)?.winner).toBe('B');
    expect(byDeduction.get(1000000)?.marginPaise).toBe(720000);
    expect(d.flips).toBe(true);
  });

  it.each([
    [0, 'A', 2800],
    [2500, 'A', 300],
    [2800, 'tie', 0],
    [3000, 'B', 200],
    [10000, 'B', 7200],
  ] as const)('what-if deduction ₹%i → %s by ₹%i', (rupees, winner, margin) => {
    const c = buildComparison({ stay: STAY, offers: referenceOffers() });
    const w = deductionWhatIf(c, 'A', rupeesToPaise(rupees))!;
    expect(w.thresholdPaise).toBe(280000);
    expect(w.outcomes).toHaveLength(1);
    expect(w.outcomes[0].winner).toBe(winner);
    expect(w.outcomes[0].marginPaise).toBe(rupeesToPaise(margin));
    expect(w.offerNetPaise).toBe(rupeesToPaise(32000 + rupees));
  });

  it('explains the ₹2,000 drop from five to six months', () => {
    const offers = referenceOffers();
    const at = (m: number) =>
      buildComparison({ stay: { checkIn: '2027-01-01', checkOut: addMonthsISO('2027-01-01', m) }, offers });
    const five = at(5).offers.A.scenarios.find((s) => s.basisByTerm.early_exit_deduction?.basis === 'written')!;
    const six = at(6).offers.A.scenarios.find((s) => s.basisByTerm.early_exit_deduction?.basis === 'written')!;
    const ex = explainStep('Sai Krupa PG', { months: 5, scenario: five }, { months: 6, scenario: six });
    expect(ex.isDrop).toBe(true);
    expect(ex.deltaPaise).toBe(-rupeesToPaise(2000));
    expect(ex.headline).toContain('₹2,000 less');
    expect(ex.detail).toContain('₹10,000');
  });

  it('shows move-in cash separately from net cost', () => {
    const c = buildComparison({ stay: STAY, offers: referenceOffers() });
    const aWritten = c.offers.A.scenarios.find((s) => s.basisByTerm.early_exit_deduction?.basis === 'written')!;
    const b = c.offers.B.scenarios[0];
    expect(aWritten.cost.upfrontPaise).toBe(1800000);
    expect(b.cost.upfrontPaise).toBe(1370000);
    expect(aWritten.cost.depositReturnPaise).toBe(0);
    expect(b.cost.depositReturnPaise).toBe(500000);
  });
});

describe('revisions and resolutions', () => {
  function withRevision(selected: boolean, scope = { checkIn: '2027-01-01', checkOut: '2027-05-01' }): Record<OfferId, OfferClaimSet> {
    const offers = referenceOffers();
    const rev = claim('A', 'early_exit_deduction', rule({ kind: 'fixed_before_months', months: 6, amountPaise: 250000 }), 'revision', {
      revisionId: 'rev1',
      scope,
    });
    offers.A.claims = [...offers.A.claims, rev];
    offers.A.revisions = [{ id: 'rev1', claimIds: [rev.id], scope }];
    offers.A.selectedRevisionId = selected ? 'rev1' : null;
    return offers;
  }

  it('a selected revised written offer resolves the dispute: A by ₹300 at four months', () => {
    const c = buildComparison({ stay: STAY, offers: withRevision(true) });
    expect(c.status).toBe('winner');
    expect(c.dependableWinner).toBe('A');
    expect(c.marginRange).toEqual({ minPaise: 30000, maxPaise: 30000 });
    expect(c.offers.A.scenarios).toHaveLength(1);
    expect(c.offers.A.scenarios[0].cost.netPaise).toBe(3450000);
    expect(c.offers.A.scenarios[0].cost.deductionPaise).toBe(250000);
    expect(c.offers.A.scenarios[0].basisByTerm.early_exit_deduction?.basis).toBe('revision');
    expect(c.decisive).toBeNull();
  });

  it('keeps the original written claim intact when a revision is selected', () => {
    const offers = withRevision(true);
    const written = offers.A.claims.find((cl) => cl.basis === 'written' && cl.term === 'early_exit_deduction');
    expect(written?.active).toBe(true);
  });

  it('does not apply a revised offer outside the dates it covers', () => {
    const c = buildComparison({
      stay: { checkIn: '2027-01-01', checkOut: addMonthsISO('2027-01-01', 5) },
      offers: withRevision(true),
    });
    expect(c.offers.A.warnings.join(' ')).toContain('does not apply');
    expect(c.offers.A.scenarios.some((s) => s.basisByTerm.early_exit_deduction?.basis === 'written')).toBe(true);
    expect(c.status).toBe('unresolved');
  });

  it('an unselected revision has no effect on the comparison', () => {
    const c = buildComparison({ stay: STAY, offers: withRevision(false) });
    expect(c.status).toBe('unresolved');
    expect(c.offers.A.scenarios).toHaveLength(2);
  });

  it('a student resolution overrides competing claims', () => {
    const offers = referenceOffers();
    const user = claim('A', 'early_exit_deduction', rule({ kind: 'fixed_before_months', months: 6, amountPaise: 300000 }), 'user');
    offers.A.claims.push(user);
    offers.A.resolutions = { early_exit_deduction: user.id };
    const c = buildComparison({ stay: STAY, offers });
    expect(c.status).toBe('winner');
    expect(c.dependableWinner).toBe('B');
    expect(c.marginRange).toEqual({ minPaise: 20000, maxPaise: 20000 });
    expect(c.offers.A.scenarios[0].cost.netPaise).toBe(3500000);
  });
});

describe('uncertainty and edge cases', () => {
  it('does not infer what PG B does before its 3-month lock-in', () => {
    const c = buildComparison({
      stay: { checkIn: '2027-01-01', checkOut: addMonthsISO('2027-01-01', 2) },
      offers: referenceOffers(),
    });
    expect(c.status).toBe('cannot_compare');
    expect(c.summary).toContain('PG B');
    expect(c.offers.B.scenarios[0].cost.missing.some((m) => m.term === 'early_exit_deduction')).toBe(true);
  });

  it('treats a missing fee statement as unknown, not zero', () => {
    const offers = referenceOffers();
    offers.A.claims = offers.A.claims.filter((cl) => cl.term !== 'other_fees');
    const c = buildComparison({ stay: STAY, offers });
    const sc = c.offers.A.scenarios[0];
    expect(sc.cost.netPaise).toBeNull();
    expect(sc.cost.missing.some((m) => m.term === 'other_fees')).toBe(true);
  });

  it('"refundable deposit" wording alone does not establish no deduction', () => {
    const offers = referenceOffers();
    offers.A.claims = offers.A.claims.filter((cl) => !(cl.term === 'early_exit_deduction' && cl.basis === 'promise'));
    offers.A.claims = offers.A.claims.filter((cl) => cl.term !== 'early_exit_deduction');
    const c = buildComparison({ stay: STAY, offers });
    expect(c.status).toBe('cannot_compare');
    expect(c.offers.A.scenarios[0].cost.missing.some((m) => m.term === 'early_exit_deduction')).toBe(true);
  });

  it('when both readings favour the same property, no question is asked', () => {
    const offers = referenceOffers();
    offers.B.claims = offers.B.claims.map((cl) => (cl.term === 'rent' ? { ...cl, value: money(12000) } : cl));
    const c = buildComparison({ stay: STAY, offers });
    expect(c.status).toBe('winner');
    expect(c.dependableWinner).toBe('A');
    expect(c.decisive).toBeNull();
    expect(c.noQuestionReason).toContain('no clarification');
  });

  it('reports an exact tie when net costs match', () => {
    const offers = referenceOffers();
    const rev = claim('A', 'early_exit_deduction', rule({ kind: 'fixed_before_months', months: 6, amountPaise: 280000 }), 'revision', {
      revisionId: 'rev1',
      scope: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
    });
    offers.A.claims.push(rev);
    offers.A.selectedRevisionId = 'rev1';
    const c = buildComparison({ stay: STAY, offers });
    expect(c.status).toBe('tie');
    expect(c.pairs[0].marginPaise).toBe(0);
  });

  it('is symmetric when the offers are reversed', () => {
    const base = referenceOffers();
    const swapped: Record<OfferId, OfferClaimSet> = {
      A: {
        ...base.B,
        offerId: 'A',
        claims: base.B.claims.map((cl) => ({ ...cl, offerId: 'A' as const })),
      },
      B: {
        ...base.A,
        offerId: 'B',
        claims: base.A.claims.map((cl) => ({ ...cl, offerId: 'B' as const })),
      },
    };
    const c = buildComparison({ stay: STAY, offers: swapped });
    expect(c.status).toBe('unresolved');
    expect(c.decisive?.offerId).toBe('B');
    expect(c.decisive?.thresholdPaise).toBe(280000);
    const promise = c.pairs.find((p) => p.label.includes('voice promise'))!;
    expect(promise.winner).toBe('B');
    expect(promise.marginPaise).toBe(280000);
  });

  it('prorates partial months and surfaces the assumption', () => {
    const c = buildComparison({
      stay: { checkIn: '2027-01-01', checkOut: '2027-05-16' },
      offers: referenceOffers(),
    });
    const sc = c.offers.A.scenarios[0];
    expect(sc.cost.assumptions.join(' ')).toContain('prorated');
    // 4 full months + 15/31 of the 5th month: 32000 + 3871 = 35871; + forfeited deposit 10000
    expect(sc.cost.rentPaise).toBe(3200000 + Math.round((800000 * 15) / 31));
    expect(sc.cost.deductionPaise).toBe(1000000);
  });

  it('caps a fixed deduction at the deposit amount', () => {
    const res = computeCost(
      {
        rent: { claimId: 'r', amountPaise: 800000, basis: 'written', label: 'rent' },
        deposit: { claimId: 'd', amountPaise: 500000, describedRefundable: true, basis: 'written', label: 'dep' },
        deductionRule: { claimId: 'x', rule: { kind: 'fixed_before_months', months: 6, amountPaise: 900000 }, basis: 'written', label: 'rule' },
        fees: { claimId: 'f', fees: { items: [], noOtherFees: true }, basis: 'written', label: 'fees' },
      },
      computeStay('2027-01-01', '2027-05-01'),
    );
    expect(res.deductionPaise).toBe(500000);
    expect(res.depositReturnPaise).toBe(0);
    expect(res.notes.join(' ')).toContain('capped');
  });

  it('adds one-time fees once and recurring fees per month, excluding included-in-rent items', () => {
    const res = computeCost(
      {
        rent: { claimId: 'r', amountPaise: 800000, basis: 'written', label: 'rent' },
        deposit: { claimId: 'd', amountPaise: 500000, describedRefundable: true, basis: 'written', label: 'dep' },
        deductionRule: { claimId: 'x', rule: { kind: 'none' }, basis: 'written', label: 'rule' },
        fees: {
          claimId: 'f',
          fees: {
            noOtherFees: false,
            items: [
              { label: 'Maintenance', amountPaise: 50000, cadence: 'monthly', includedInRent: false },
              { label: 'Electricity', amountPaise: 100000, cadence: 'monthly', includedInRent: true },
              { label: 'Registration', amountPaise: 100000, cadence: 'one_time', includedInRent: false },
            ],
          },
          basis: 'written',
          label: 'fees',
        },
      },
      computeStay('2027-01-01', '2027-05-01'),
    );
    expect(res.feesPaise).toBe(50000 * 4 + 100000);
    expect(res.netPaise).toBe(3200000 + 300000);
    expect(res.upfrontPaise).toBe(500000 + 800000 + 50000 + 100000);
  });

  it('requires a deposit amount for a deposit-linked rule', () => {
    const res = computeCost(
      {
        rent: { claimId: 'r', amountPaise: 800000, basis: 'written', label: 'rent' },
        deductionRule: { claimId: 'x', rule: { kind: 'full_deposit_before_months', months: 6 }, basis: 'written', label: 'rule' },
        fees: { claimId: 'f', fees: { items: [], noOtherFees: true }, basis: 'written', label: 'fees' },
      },
      computeStay('2027-01-01', '2027-05-01'),
    );
    expect(res.netPaise).toBeNull();
    expect(res.missing.map((m) => m.term)).toContain('deposit');
  });

  it('uses the promise scenario for durations under the lock-in', () => {
    const c = buildComparison({
      stay: { checkIn: '2027-01-01', checkOut: addMonthsISO('2027-01-01', 5) },
      offers: referenceOffers(),
    });
    const promise = c.pairs.find((p) => p.label.includes('voice promise'))!;
    expect(promise.aNetPaise).toBe(rupeesToPaise(40000));
    expect(promise.winner).toBe('A');
    expect(promise.marginPaise).toBe(rupeesToPaise(3500));
  });

  it('at six months both readings agree on A', () => {
    const c = buildComparison({
      stay: { checkIn: '2027-01-01', checkOut: addMonthsISO('2027-01-01', 6) },
      offers: referenceOffers(),
    });
    expect(c.status).toBe('winner');
    expect(c.dependableWinner).toBe('A');
    expect(c.marginRange).toEqual({ minPaise: 420000, maxPaise: 420000 });
    expect(c.decisive).toBeNull();
    expect(c.noQuestionReason).toContain('no clarification');
  });
});
