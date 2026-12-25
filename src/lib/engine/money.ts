/**
 * Money is always stored as integer paise. No floating point currency arithmetic.
 */
export type Paise = number;

export function rupeesToPaise(rupees: number): Paise {
  if (!Number.isFinite(rupees)) throw new Error('Invalid rupee amount');
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: Paise): number {
  return paise / 100;
}

/** Round to the nearest rupee (used only for display of prorated amounts). */
export function roundToRupee(paise: Paise): Paise {
  return Math.round(paise / 100) * 100;
}

const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const inrPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

/**
 * Formats paise using familiar Indian grouping (₹34,800 / ₹1,20,000).
 * Negative values render as −₹1,200.
 */
export function formatINR(paise: Paise, opts: { paise?: boolean; sign?: boolean } = {}): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const whole = abs % 100 === 0;
  let out: string;
  if (whole) {
    out = inrWhole.format(Math.round(abs / 100));
  } else if (opts.paise) {
    out = inrPaise.format(abs / 100);
  } else {
    out = inrWhole.format(Math.round(abs / 100));
  }
  // Normalise the minus sign for consistent typography.
  if (negative) return `−${out}`;
  if (opts.sign && paiseUnused(abs)) return `+${out}`;
  return out;
}

function paiseUnused(_: number): boolean {
  return false;
}

/** Parses a user-entered rupee amount like "2,500", "₹2500", "2500.50" into paise. */
export function parseRupeesInput(input: string): Paise | null {
  const cleaned = input.replace(/[₹,\s]/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const paise = parseInt(whole, 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Parses a plain integer count (months, days). */
export function parseCountInput(input: string): number | null {
  const cleaned = input.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const n = parseInt(cleaned, 10);
  return Number.isSafeInteger(n) ? n : null;
}
