import { describe, expect, it } from 'vitest';
import { claimLabelLocalized } from '@/lib/i18n/claim-labels';
import type { Claim } from '@/lib/engine/types';

const TE = /[ఀ-౿]/;
const HI = /[ऀ-ॿ]/;

function claim(value: Claim['value'], extra: Partial<Claim> = {}): Pick<Claim, 'value' | 'basis' | 'scope' | 'revisionId'> {
  return { value, basis: 'written', scope: null, revisionId: null, ...extra };
}

describe('deterministic Telugu/Hindi claim labels', () => {
  it('localizes money and deposit values with amounts intact', () => {
    const rent = claim({ kind: 'money', amountPaise: 800000 });
    expect(claimLabelLocalized(rent, 'te-IN')).toMatch(TE);
    expect(claimLabelLocalized(rent, 'te-IN')).toContain('₹8,000');
    expect(claimLabelLocalized(rent, 'hi-IN')).toMatch(HI);
    expect(claimLabelLocalized(rent, 'hi-IN')).toContain('₹8,000');

    const dep = claim({ kind: 'deposit', amountPaise: 1000000, describedRefundable: true });
    expect(claimLabelLocalized(dep, 'te-IN')).toContain('₹10,000');
    expect(claimLabelLocalized(dep, 'te-IN')).toMatch(TE);
    expect(claimLabelLocalized(dep, 'hi-IN')).toContain('₹10,000');
    expect(claimLabelLocalized(dep, 'hi-IN')).toMatch(HI);
  });

  it('localizes every deduction rule kind', () => {
    const rules: Claim['value'][] = [
      { kind: 'deduction_rule', rule: { kind: 'none' } },
      { kind: 'deduction_rule', rule: { kind: 'full_deposit_before_months', months: 6 } },
      { kind: 'deduction_rule', rule: { kind: 'fixed_before_months', months: 6, amountPaise: 250000 } },
      { kind: 'deduction_rule', rule: { kind: 'unknown_before_months', months: 3 } },
      { kind: 'deduction_rule', rule: { kind: 'unknown' } },
    ];
    for (const v of rules) {
      const te = claimLabelLocalized(claim(v), 'te-IN')!;
      const hi = claimLabelLocalized(claim(v), 'hi-IN')!;
      expect(te).toMatch(TE);
      expect(hi).toMatch(HI);
    }
    expect(claimLabelLocalized(claim(rules[1]), 'te-IN')).toContain('6');
    expect(claimLabelLocalized(claim(rules[2]), 'hi-IN')).toContain('₹2,500');
    expect(claimLabelLocalized(claim(rules[2]), 'hi-IN')).toContain('6');
  });

  it('localizes revision-scoped and message claims differently from written rules', () => {
    const fixed = { kind: 'deduction_rule' as const, rule: { kind: 'fixed_before_months' as const, months: 5, amountPaise: 250000 } };
    const rev = claim(fixed, { basis: 'revision', scope: { checkIn: '2027-01-01', checkOut: '2027-05-01' }, revisionId: 'r1' });
    const msg = claim(fixed, { basis: 'message', scope: { checkIn: '2027-01-01', checkOut: '2027-05-01' } });
    const written = claim(fixed);
    const teRev = claimLabelLocalized(rev, 'te-IN')!;
    const teMsg = claimLabelLocalized(msg, 'te-IN')!;
    const teWritten = claimLabelLocalized(written, 'te-IN')!;
    expect(teRev).toContain('₹2,500');
    expect(teMsg).toContain('₹2,500');
    expect(teRev).not.toBe(teWritten);
    expect(teMsg).not.toBe(teWritten);
    expect(claimLabelLocalized(msg, 'hi-IN')).toMatch(HI);
  });

  it('localizes months, days and fees, and leaves free text for translation', () => {
    expect(claimLabelLocalized(claim({ kind: 'months', months: 6 }), 'te-IN')).toContain('6');
    expect(claimLabelLocalized(claim({ kind: 'days', days: 30 }), 'hi-IN')).toContain('30');
    const noFees = claim({ kind: 'fees', fees: { items: [], noOtherFees: true } });
    expect(claimLabelLocalized(noFees, 'te-IN')).toMatch(TE);
    expect(claimLabelLocalized(noFees, 'hi-IN')).toMatch(HI);
    const fees = claim({
      kind: 'fees',
      fees: {
        noOtherFees: false,
        items: [
          { label: 'Maintenance', amountPaise: 50000, cadence: 'monthly', includedInRent: false },
          { label: 'Electricity', amountPaise: 100000, cadence: 'monthly', includedInRent: true },
        ],
      },
    });
    const teFees = claimLabelLocalized(fees, 'te-IN')!;
    expect(teFees).toContain('₹500');
    expect(teFees).not.toContain('₹1,000'); // included-in-rent items are not extra costs
    expect(claimLabelLocalized(claim({ kind: 'text', text: 'anything' }), 'te-IN')).toBeNull();
  });
});
