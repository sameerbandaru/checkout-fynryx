import type { StayMath } from './dates';
import { formatDuration } from './dates';
import { formatINR } from './money';
import type { ClaimValue, CostResult, DeductionRule, ResolvedTerms } from './types';

export interface DeductionOutcome {
  /** null when the rule does not establish what happens. */
  deductionPaise: number | null;
  /** Human explanation of what the rule does at this stay length. */
  note: string;
}

/**
 * Applies a deposit deduction rule at a stay length, measured in completed billing months.
 * A stay of 5 months + 20 days has not completed 6 months; the lock-in still applies.
 */
export function applyDeductionRule(
  rule: DeductionRule,
  depositPaise: number,
  wholeMonths: number,
): DeductionOutcome {
  switch (rule.kind) {
    case 'none':
      return { deductionPaise: 0, note: 'Deposit is returned in full at any stay length.' };
    case 'full_deposit_before_months':
      if (wholeMonths < rule.months) {
        return {
          deductionPaise: depositPaise,
          note: `Leaving before ${rule.months} months forfeits the full ${formatINR(depositPaise)} deposit.`,
        };
      }
      return { deductionPaise: 0, note: `At ${rule.months}+ months the deposit is returned in full.` };
    case 'fixed_before_months':
      if (wholeMonths < rule.months) {
        const capped = Math.min(rule.amountPaise, depositPaise);
        return {
          deductionPaise: capped,
          note: `Leaving before ${rule.months} months deducts ${formatINR(capped)} from the deposit.`,
        };
      }
      return { deductionPaise: 0, note: `At ${rule.months}+ months the deposit is returned in full.` };
    case 'unknown_before_months':
      if (wholeMonths < rule.months) {
        return {
          deductionPaise: null,
          note: `Terms only say the deposit is returned at ${rule.months}+ months; leaving earlier is not addressed.`,
        };
      }
      return { deductionPaise: 0, note: `At ${rule.months}+ months the deposit is returned in full.` };
    case 'unknown':
      return { deductionPaise: null, note: 'Terms do not state what happens to the deposit on early exit.' };
  }
}

function prorate(paise: number, extraDays: number, cycleDays: number): number {
  if (extraDays <= 0) return 0;
  return Math.round((paise * extraDays) / cycleDays);
}

export function computeCost(resolved: ResolvedTerms, stay: StayMath): CostResult {
  const missing: CostResult['missing'] = [];
  const assumptions: string[] = [];
  const notes: string[] = [];

  if (stay.partial) {
    assumptions.push(
      `Partial month prorated by days (${stay.extraDays} of ${stay.cycleDays} days). The terms do not state a proration rule — confirm with the operator.`,
    );
  }

  // ---- Rent ----
  let rentPaise: number | null = null;
  if (resolved.rent) {
    const r = resolved.rent.amountPaise;
    rentPaise = r * stay.wholeMonths + prorate(r, stay.extraDays, stay.cycleDays);
    if (resolved.rent.basis === 'promise' || resolved.rent.basis === 'message') {
      notes.push(`Rent comes from a ${resolved.rent.basis === 'promise' ? 'spoken promise' : 'message'}, not a written term.`);
    }
  } else {
    missing.push({ term: 'rent', reason: 'Monthly rent was not found in the evidence.' });
  }

  // ---- Other fees ----
  let feesPaise: number | null = null;
  let oneTimePaise = 0;
  let monthlyFeesPaise = 0;
  if (resolved.fees) {
    let oneTime = 0;
    let monthly = 0;
    for (const item of resolved.fees.fees.items) {
      if (item.includedInRent) continue;
      if (item.cadence === 'one_time') oneTime += item.amountPaise;
      else monthly += item.amountPaise;
    }
    oneTimePaise = oneTime;
    monthlyFeesPaise = monthly;
    feesPaise = oneTime + monthly * stay.wholeMonths + prorate(monthly, stay.extraDays, stay.cycleDays);
    if (resolved.fees.basis === 'user') {
      notes.push('Other fees are based on your assumption.');
    }
  } else {
    missing.push({
      term: 'other_fees',
      reason: 'No source says whether other charges apply. A missing fee is unknown, not zero.',
    });
  }

  // ---- Deposit & deduction ----
  let depositPaise: number | null = null;
  if (resolved.deposit) {
    depositPaise = resolved.deposit.amountPaise;
  } else {
    missing.push({ term: 'deposit', reason: 'Security deposit amount was not found in the evidence.' });
  }

  let deductionPaise: number | null = null;
  if (!resolved.deductionRule) {
    missing.push({
      term: 'early_exit_deduction',
      reason: 'No source states what happens to the deposit if you leave early.',
    });
  } else {
    const rule = resolved.deductionRule.rule;
    if (rule.kind === 'none') {
      deductionPaise = 0;
      notes.push('Deposit is returned in full at any stay length.');
    } else if (depositPaise === null) {
      // Cannot evaluate a deposit-linked rule without the deposit amount.
      deductionPaise = null;
    } else {
      const outcome = applyDeductionRule(rule, depositPaise, stay.wholeMonths);
      deductionPaise = outcome.deductionPaise;
      notes.push(outcome.note);
      if (rule.kind === 'fixed_before_months' && rule.amountPaise > depositPaise) {
        notes.push(`Stated deduction ${formatINR(rule.amountPaise)} exceeds the deposit; capped at ${formatINR(depositPaise)}.`);
      }
      if (deductionPaise === null) {
        missing.push({
          term: 'early_exit_deduction',
          reason: outcome.note,
        });
      }
    }
  }

  const netPaise =
    rentPaise !== null && feesPaise !== null && deductionPaise !== null
      ? rentPaise + feesPaise + deductionPaise
      : null;

  const upfrontPaise =
    depositPaise !== null && rentPaise !== null && feesPaiseKnown(resolved)
      ? depositPaise + (resolved.rent!.amountPaise + monthlyFeesPaise) + oneTimePaise
      : null;

  const depositReturnPaise =
    depositPaise !== null && deductionPaise !== null ? depositPaise - deductionPaise : null;

  if (depositPaise !== null && deductionPaise === 0) {
    notes.push('The deposit is refundable cash, not a cost — it is returned to you.');
  }

  if (stay.partial) {
    notes.push(`Stay length: ${formatDuration(stay)}.`);
  }

  return {
    known: netPaise !== null,
    missing,
    rentPaise,
    feesPaise,
    deductionPaise,
    netPaise,
    upfrontPaise,
    depositPaise,
    depositReturnPaise,
    assumptions,
    notes,
  };
}

function feesPaiseKnown(resolved: ResolvedTerms): boolean {
  return !!resolved.fees;
}

/** Deterministic, stable key for a claim value so duplicate claims can be de-duplicated. */
export function valueKey(value: ClaimValue): string {
  switch (value.kind) {
    case 'money':
      return `money:${value.amountPaise}`;
    case 'deposit':
      return `deposit:${value.amountPaise}:${value.describedRefundable ?? 'null'}`;
    case 'deduction_rule': {
      const r = value.rule;
      switch (r.kind) {
        case 'none':
          return 'rule:none';
        case 'full_deposit_before_months':
          return `rule:full:${r.months}`;
        case 'fixed_before_months':
          return `rule:fixed:${r.months}:${r.amountPaise}`;
        case 'unknown_before_months':
          return `rule:unknown_before:${r.months}`;
        case 'unknown':
          return 'rule:unknown';
      }
      break;
    }
    case 'months':
      return `months:${value.months}`;
    case 'days':
      return `days:${value.days}`;
    case 'fees': {
      const items = [...value.fees.items]
        .map((f) => `${f.label}|${f.amountPaise}|${f.cadence}|${f.includedInRent}`)
        .sort()
        .join(';');
      return `fees:${value.fees.noOtherFees}:${items}`;
    }
    case 'text':
      return `text:${value.text.trim().toLowerCase()}`;
  }
  return 'unknown';
}

/** True when two values for the same term are materially different. */
export function valuesDiffer(a: ClaimValue, b: ClaimValue): boolean {
  if (a.kind === 'deposit' && b.kind === 'deposit') {
    // "Refundable" wording alone does not change the amount; the rule does.
    return a.amountPaise !== b.amountPaise;
  }
  return valueKey(a) !== valueKey(b);
}
