import type { ComparisonResult, OfferScenario, PairOutcome } from '@/lib/engine/types';
import type { TKey } from './index';

type TFn = (key: TKey, vars?: Record<string, string | number>) => string;

/** Localized short label for a scenario, derived from the basis of the claims it uses. */
export function scenarioLabelLocal(s: OfferScenario | undefined, t: TFn): string {
  if (!s) return t('verdict.scenario.stated');
  const bases = Object.values(s.basisByTerm).map((b) => b.basis);
  if (bases.includes('promise')) return t('verdict.scenario.promise');
  if (bases.includes('revision')) return t('verdict.scenario.revision');
  if (bases.includes('user')) return t('verdict.scenario.user');
  if (bases.includes('message')) return t('verdict.scenario.message');
  if (bases.includes('listing') && !bases.includes('written')) return t('verdict.scenario.listing');
  if (bases.includes('written')) return t('verdict.scenario.written');
  return t('verdict.scenario.stated');
}

/** Localized label for a pair outcome, reconstructed from the scenarios it compares. */
export function pairLabelLocal(p: PairOutcome, c: ComparisonResult, t: TFn): string {
  const sa = c.offers.A.scenarios.find((s) => s.key === p.aKey);
  const sb = c.offers.B.scenarios.find((s) => s.key === p.bKey);
  const parts: string[] = [];
  if (c.offers.A.scenarios.length > 1 && sa) parts.push(scenarioLabelLocal(sa, t));
  if (c.offers.B.scenarios.length > 1 && sb) parts.push(scenarioLabelLocal(sb, t));
  if (parts.length > 0) return parts.join(' · ');
  const stated = t('verdict.scenario.stated');
  // Both offers have a single reading: name the one that is not the default written/listing baseline
  // (a selected revision, a message, a spoken promise or your own assumption).
  const interesting = (s: OfferScenario | undefined) =>
    !!s && Object.values(s.basisByTerm).some((b) => ['revision', 'user', 'message', 'promise'].includes(b.basis));
  if (interesting(sa)) return scenarioLabelLocal(sa, t);
  if (interesting(sb)) return scenarioLabelLocal(sb, t);
  return stated;
}

/** Localized duration like "4 months" or "3 months 14 days". */
export function durationLocal(stay: { wholeMonths: number; extraDays: number }, t: TFn): string {
  const parts: string[] = [];
  if (stay.wholeMonths > 0) parts.push(stay.wholeMonths === 1 ? t('dep.oneMonth') : t('dep.monthsN', { n: stay.wholeMonths }));
  if (stay.extraDays > 0) parts.push(stay.extraDays === 1 ? t('unit.dayOne') : t('unit.daysN', { n: stay.extraDays }));
  return parts.join(' ');
}

/** Generic localized reason for a missing term (used when the engine ran client-side in a preview). */
export function missingReasonLocal(term: string, t: TFn): string {
  switch (term) {
    case 'rent':
      return t('missing.rent');
    case 'deposit':
      return t('missing.deposit');
    case 'early_exit_deduction':
      return t('missing.early_exit_deduction');
    case 'minimum_stay':
      return t('missing.minimum_stay');
    case 'notice_period':
      return t('missing.notice_period');
    case 'other_fees':
      return t('missing.other_fees');
    default:
      return t('missing.early_exit_deduction');
  }
}
