import { z } from 'zod';
import { formatINR } from '@/lib/engine/money';
import { valueKey } from '@/lib/engine/cost';
import type { Claim, ClaimBasis, ClaimValue, DeductionRule, OfferId, SourceKind, TermKey, TranscriptWord } from '@/lib/engine/types';

/** Tokens used for matching quotes back to their source. Keeps Indic scripts, digits and Latin letters. */
export function tokenize(s: string): string[] {
  return (s
    .replace(/[₹,]/g, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? []);
}

export interface QuoteMatch {
  found: boolean;
  score: number;
  startToken: number;
  endToken: number;
}

/**
 * Finds the quote inside the source as a contiguous token subsequence.
 * Falls back to a fuzzy window (>= 0.7 token match) so small punctuation/transcript
 * differences do not lose a claim, but a paraphrase cannot pass as a verbatim quote.
 */
export function findQuote(source: string, quote: string): QuoteMatch {
  const src = tokenize(source);
  const q = tokenize(quote);
  if (q.length === 0 || src.length === 0) return { found: false, score: 0, startToken: -1, endToken: -1 };
  if (q.length > src.length) return fuzzyFind(src, q);

  for (let i = 0; i + q.length <= src.length; i++) {
    let ok = true;
    for (let j = 0; j < q.length; j++) {
      if (src[i + j] !== q[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return { found: true, score: 1, startToken: i, endToken: i + q.length - 1 };
  }
  return fuzzyFind(src, q);
}

function fuzzyFind(src: string[], q: string[]): QuoteMatch {
  if (q.length < 3) return { found: false, score: 0, startToken: -1, endToken: -1 };
  let best = { score: 0, start: -1, end: -1 };
  for (let i = 0; i + q.length <= src.length; i++) {
    let hits = 0;
    for (let j = 0; j < q.length; j++) if (src[i + j] === q[j]) hits++;
    const score = hits / q.length;
    if (score > best.score) best = { score, start: i, end: i + q.length - 1 };
  }
  if (best.score >= 0.7) return { found: true, score: best.score, startToken: best.start, endToken: best.end };
  return { found: false, score: best.score, startToken: -1, endToken: -1 };
}

/** Maps a matched token span onto word timestamps from Saaras. */
export function mapQuoteToTimestamps(
  words: TranscriptWord[],
  match: QuoteMatch,
): { startSec: number | null; endSec: number | null; firstWord: number; lastWord: number } {
  if (!match.found) return { startSec: null, endSec: null, firstWord: -1, lastWord: -1 };
  // Build token -> word index map.
  const tokenWordIdx: number[] = [];
  words.forEach((w, wi) => {
    const toks = tokenize(w.text);
    for (let k = 0; k < toks.length; k++) tokenWordIdx.push(wi);
  });
  const firstWord = tokenWordIdx[Math.min(match.startToken, tokenWordIdx.length - 1)] ?? 0;
  const lastWord = tokenWordIdx[Math.min(match.endToken, tokenWordIdx.length - 1)] ?? words.length - 1;
  const timed = words.slice(firstWord, lastWord + 1).filter((w) => w.start !== null && w.end !== null);
  if (timed.length === 0) return { startSec: null, endSec: null, firstWord, lastWord };
  return {
    startSec: Math.min(...timed.map((w) => w.start as number)),
    endSec: Math.max(...timed.map((w) => w.end as number)),
    firstWord,
    lastWord,
  };
}

/** Plain-language label for a normalized claim value. */
export function claimLabel(value: ClaimValue): string {
  switch (value.kind) {
    case 'money':
      return `${formatINR(value.amountPaise)} per month`;
    case 'deposit':
      return value.describedRefundable
        ? `${formatINR(value.amountPaise)} deposit (described as refundable)`
        : `${formatINR(value.amountPaise)} deposit`;
    case 'deduction_rule':
      return deductionLabel(value.rule);
    case 'months':
      return `Minimum stay: ${value.months} month${value.months === 1 ? '' : 's'}`;
    case 'days':
      return `Notice period: ${value.days} day${value.days === 1 ? '' : 's'}`;
    case 'fees': {
      if (value.fees.noOtherFees && value.fees.items.filter((i) => !i.includedInRent).length === 0) {
        return 'No other charges';
      }
      const extra = value.fees.items.filter((i) => !i.includedInRent);
      if (extra.length === 0) return 'No other charges';
      return extra
        .map((f) => `${f.label} ${formatINR(f.amountPaise)}${f.cadence === 'monthly' ? '/month' : ' one-time'}`)
        .join(' + ');
    }
    case 'text':
      return value.text;
  }
}

export function deductionLabel(rule: DeductionRule): string {
  switch (rule.kind) {
    case 'none':
      return 'Full deposit returned whenever you leave';
    case 'full_deposit_before_months':
      return `Entire deposit forfeited if you leave before ${rule.months} months`;
    case 'fixed_before_months':
      return `${formatINR(rule.amountPaise)} deducted from the deposit if you leave before ${rule.months} months`;
    case 'unknown_before_months':
      return `Deposit returned at ${rule.months}+ months; leaving earlier is not addressed`;
    case 'unknown':
      return 'Early-exit deposit rule is unclear';
  }
}

const WORD_NUMBERS_LOOSE: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

function wordOrNumber(raw: string): number | null {
  const k = raw.toLowerCase();
  const n = WORD_NUMBERS_LOOSE[k] ?? Number(k);
  return Number.isInteger(n) && n > 0 && n <= 120 ? n : null;
}

/**
 * Deterministic guard over an extracted deduction rule, using the verbatim quote.
 * Prevents two known misreadings:
 *  - "full deposit return" (a refund promise) being labelled as full-deposit forfeiture;
 *  - "refunded in full after completing N months" being labelled as unconditional or forfeiture.
 */
export function refineDeductionRule(rule: DeductionRule, quote: string): DeductionRule {
  const q = quote.toLowerCase();
  const hasForfeit = /(forfeit|forfeited|not be refunded|will not be refunded|non[-\s]?refundable|not refundable|stand forfeited|shall stand|retain|जब्त)/i.test(q);
  const hasReturn = /(full deposit|refund|return|ఇచ్చే|वापस|वापसी)/i.test(q);
  const condMatch = q.match(
    /(?:after completing|after a stay of|for a stay of|only after|after staying|after staying for|on completing|completing)\s+(?:the\s+)?(?:[a-z]+\s*)?\(?(\d+|[a-z]+)\)?\s*(?:\(\d+\)\s*)?months?/i,
  );
  const condMonths = condMatch ? wordOrNumber(condMatch[1]) : null;

  if (rule.kind === 'full_deposit_before_months') {
    if (hasForfeit) return rule;
    if (hasReturn && condMonths) return { kind: 'unknown_before_months', months: condMonths };
    if (hasReturn) return { kind: 'none' };
    return { kind: 'unknown' };
  }
  if (rule.kind === 'none') {
    if (!hasForfeit && condMonths) return { kind: 'unknown_before_months', months: condMonths };
    return rule;
  }
  return rule;
}

/** Keywords that must appear in a quote for it to be a stated minimum stay (not a reassurance). */
export const MIN_STAY_KEYWORDS = /(minimum|lock[\s-]?in|at least|must stay|staying at least|కనీసం|कम से कम|लॉक[\s-]?इन)/i;

export function basisForSource(sourceKind: SourceKind): ClaimBasis {
  switch (sourceKind) {
    case 'voice':
      return 'promise';
    case 'document':
      return 'written';
    case 'listing':
      return 'listing';
    case 'operator_reply':
      return 'message';
    case 'revised_offer':
      return 'revision';
    case 'user':
      return 'user';
  }
}

// ---------- LLM extraction schema ----------

const RawFee = z.object({
  label: z.string().catch('Fee'),
  amount_rupees: z.coerce.number().catch(0),
  cadence: z.enum(['one_time', 'monthly']).catch('one_time'),
  included_in_rent: z.boolean().catch(false),
});

export const RawClaimSchema = z.object({
  term: z.enum(['rent', 'deposit', 'early_exit_deduction', 'minimum_stay', 'notice_period', 'other_fees']),
  amount_rupees: z.coerce.number().nullable().optional(),
  months: z.coerce.number().nullable().optional(),
  days: z.coerce.number().nullable().optional(),
  rule_kind: z.string().nullable().optional(),
  described_refundable: z.boolean().nullable().optional(),
  no_other_fees: z.boolean().nullable().optional(),
  fees: z.array(RawFee).nullable().optional(),
  quote: z.string().default(''),
  confidence: z.coerce.number().min(0).max(1).optional().catch(undefined),
  note: z.string().optional(),
});

export const RawExtractionSchema = z.object({
  claims: z.array(RawClaimSchema).catch([]),
  notes: z.string().optional(),
});

export type RawClaim = z.infer<typeof RawClaimSchema>;

/** Converts an LLM claim into a normalized ClaimValue. Returns null when the value is unusable. */
export function normalizeRawClaim(raw: RawClaim): ClaimValue | null {
  const num = (v: number | null | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  switch (raw.term) {
    case 'rent': {
      const r = num(raw.amount_rupees);
      if (r === null || r <= 0) return null;
      return { kind: 'money', amountPaise: Math.round(r * 100) };
    }
    case 'deposit': {
      const r = num(raw.amount_rupees);
      if (r === null || r <= 0) return null;
      return { kind: 'deposit', amountPaise: Math.round(r * 100), describedRefundable: raw.described_refundable ?? null };
    }
    case 'minimum_stay': {
      const m = num(raw.months);
      if (m === null || m <= 0 || !Number.isInteger(m)) return null;
      return { kind: 'months', months: m };
    }
    case 'notice_period': {
      const d = num(raw.days);
      if (d === null || d <= 0) return null;
      return { kind: 'days', days: Math.round(d) };
    }
    case 'other_fees': {
      const items = (raw.fees ?? [])
        .filter((f) => f.amount_rupees > 0)
        .map((f) => ({
          label: f.label,
          amountPaise: Math.round(f.amount_rupees * 100),
          cadence: f.cadence,
          includedInRent: f.included_in_rent,
        }));
      const noOther = raw.no_other_fees === true;
      if (!noOther && items.length === 0) return null;
      return { kind: 'fees', fees: { items, noOtherFees: noOther } };
    }
    case 'early_exit_deduction': {
      const months = num(raw.months ?? raw.months);
      const amount = num(raw.amount_rupees);
      const kind = (raw.rule_kind ?? '').toLowerCase().trim();
      let rule: DeductionRule;
      switch (kind) {
        case 'none':
          rule = { kind: 'none' };
          break;
        case 'full_deposit_before_months':
        case 'full_deposit':
          if (!months || months <= 0) return null;
          rule = { kind: 'full_deposit_before_months', months: Math.round(months) };
          break;
        case 'fixed_before_months':
        case 'fixed_amount':
          if (!months || months <= 0 || amount === null || amount < 0) return null;
          rule = { kind: 'fixed_before_months', months: Math.round(months), amountPaise: Math.round(amount * 100) };
          break;
        case 'unknown_before_months':
          if (!months || months <= 0) return null;
          rule = { kind: 'unknown_before_months', months: Math.round(months) };
          break;
        case 'unknown':
          rule = { kind: 'unknown' };
          break;
        default:
          // A rule without a recognised kind is not usable.
          return null;
      }
      return { kind: 'deduction_rule', rule };
    }
  }
}

export interface BuildClaimOpts {
  id: string;
  offerId: OfferId;
  evidenceId: string | null;
  sourceKind: SourceKind;
  basis: ClaimBasis;
  quote: string;
  quoteTranslation?: string;
  language?: string;
  startSec?: number | null;
  endSec?: number | null;
  page?: number | null;
  bbox?: [number, number, number, number] | null;
  confidence: number;
  lowConfidence?: boolean;
  speaker?: 'operator' | 'student' | 'unknown';
  scope?: Claim['scope'];
  revisionId?: string | null;
  extractedBy?: string;
  labelOverride?: string;
}

export function buildClaim(term: TermKey, value: ClaimValue, opts: BuildClaimOpts): Claim {
  return {
    id: opts.id,
    offerId: opts.offerId,
    term,
    basis: opts.basis,
    value,
    label: opts.labelOverride ?? claimLabel(value),
    quote: opts.quote,
    quoteTranslation: opts.quoteTranslation,
    language: opts.language,
    sourceKind: opts.sourceKind,
    evidenceId: opts.evidenceId,
    startSec: opts.startSec ?? null,
    endSec: opts.endSec ?? null,
    page: opts.page ?? null,
    bbox: opts.bbox ?? null,
    confidence: Math.max(0, Math.min(1, opts.confidence)),
    lowConfidence: opts.lowConfidence ?? opts.confidence < 0.6,
    speaker: opts.speaker,
    scope: opts.scope ?? null,
    revisionId: opts.revisionId ?? null,
    createdAt: new Date().toISOString(),
    active: true,
    extractedBy: opts.extractedBy,
  };
}

export { valueKey };
