/**
 * Date handling for stays. All dates are calendar dates (YYYY-MM-DD), computed in UTC
 * so a browser timezone can never shift a billing boundary.
 */

export interface StayMath {
  checkIn: string;
  checkOut: string;
  /** Whole billing months completed (anniversary to anniversary). */
  wholeMonths: number;
  /** Extra days after the last monthly anniversary. */
  extraDays: number;
  /** Days in the billing cycle that the extra days fall into (for proration). */
  cycleDays: number;
  /** Total nights/days; checkout is exclusive. */
  totalDays: number;
  /** True when checkout is not on a monthly anniversary. */
  partial: boolean;
}

export function isValidISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Days from a to b (b - a), using calendar days. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
}

/** Adds calendar months, clamping the day to the last day of the target month. */
export function addMonthsISO(startISO: string, months: number): string {
  const d = utc(startISO);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const targetMonth = m + months;
  const ty = y + Math.floor(targetMonth / 12);
  const tm = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(ty, tm, Math.min(day, lastDay))));
}

export function computeStay(checkIn: string, checkOut: string): StayMath {
  if (!isValidISODate(checkIn) || !isValidISODate(checkOut)) {
    throw new Error('Invalid stay dates');
  }
  const totalDays = daysBetween(checkIn, checkOut);
  if (totalDays <= 0) throw new Error('Check-out must be after check-in');

  let wholeMonths = 0;
  // Cap at 600 months to avoid pathological loops on far-future dates.
  while (wholeMonths < 600 && addMonthsISO(checkIn, wholeMonths + 1) <= checkOut) {
    wholeMonths++;
  }
  const lastAnniversary = addMonthsISO(checkIn, wholeMonths);
  const nextAnniversary = addMonthsISO(checkIn, wholeMonths + 1);
  const extraDays = daysBetween(lastAnniversary, checkOut);
  const cycleDays = daysBetween(lastAnniversary, nextAnniversary);

  return {
    checkIn,
    checkOut,
    wholeMonths,
    extraDays,
    cycleDays,
    totalDays,
    partial: extraDays > 0,
  };
}

/** Adds whole months to the check-in date, keeping checkout exclusive. */
export function checkoutAfterMonths(checkIn: string, months: number): string {
  return addMonthsISO(checkIn, months);
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "1 Jan 2027" — unambiguous across locales, no timezone drift. */
export function formatDateShort(isoDate: string): string {
  const d = utc(isoDate);
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "1 Jan → 1 May 2027" */
export function formatStayRange(checkIn: string, checkOut: string): string {
  const a = utc(checkIn);
  const b = utc(checkOut);
  const left = `${a.getUTCDate()} ${MONTHS_SHORT[a.getUTCMonth()]}`;
  const right = `${b.getUTCDate()} ${MONTHS_SHORT[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  if (a.getUTCFullYear() !== b.getUTCFullYear()) {
    return `${left} ${a.getUTCFullYear()} → ${right}`;
  }
  return `${left} → ${right}`;
}

/** Human duration: "4 months", "3 months 14 days", "1 month". */
export function formatDuration(stay: Pick<StayMath, 'wholeMonths' | 'extraDays'>): string {
  const m = stay.wholeMonths;
  const parts: string[] = [];
  if (m > 0) parts.push(`${m} month${m === 1 ? '' : 's'}`);
  if (stay.extraDays > 0) parts.push(`${stay.extraDays} day${stay.extraDays === 1 ? '' : 's'}`);
  if (parts.length === 0) return '0 days';
  return parts.join(' ');
}
