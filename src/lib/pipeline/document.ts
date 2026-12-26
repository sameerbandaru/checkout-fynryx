import { docAiExtract, PG_TERMS_SCHEMA, PG_TERMS_INSTRUCTIONS, type DocAiAnnotation, type DocAiExtractResult } from '@/lib/sarvam/docai';
import type { Tracker } from '@/lib/sarvam/client';
import type { Claim, ClaimScope, DeductionRule, OfferId, TermKey } from '@/lib/engine/types';
import { TERM_KEYS } from '@/lib/engine/types';
import { buildClaim, deductionLabel, refineDeductionRule } from './claims';
import { randomId } from '@/lib/ids';
import { computeStay, isValidISODate } from '@/lib/engine/dates';
import { formatINR } from '@/lib/engine/money';

export interface RevisionDraft {
  title: string;
  summary: string;
  scope: ClaimScope;
  termsReplaced: TermKey[];
  rawText?: string;
}

export interface DocumentPipelineResult {
  claims: Claim[];
  isRevision: boolean;
  revision?: RevisionDraft;
  warnings: string[];
  meta: { propertyName?: string; operatorName?: string; documentType?: string };
  rawResult: Record<string, unknown>;
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[₹,\s]/g, '');
    if (/^-?\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  }
  return null;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function sourceOf(ann: DocAiAnnotation | undefined): { page: number | null; bbox: [number, number, number, number] | null } {
  const s = ann?.sources?.[0];
  if (!s) return { page: null, bbox: null };
  const bbox = s.bbox_norm ?? s.region_norm ?? null;
  return {
    page: typeof s.page_num === 'number' ? s.page_num : 1,
    bbox: Array.isArray(bbox) && bbox.length === 4 ? [bbox[0], bbox[1], bbox[2], bbox[3]] : null,
  };
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

/** Parses common Indian/English date formats into YYYY-MM-DD. Returns null if unsure. */
export function parseDateLoose(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (isValidISODate(s)) return s;
  // 1 January 2027 / 1 Jan 2027 / 1st January 2027
  let m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})$/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon) {
      const iso = `${m[3]}-${String(mon).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
      if (isValidISODate(iso)) return iso;
    }
  }
  // January 1, 2027
  m = s.match(/^([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    if (mon) {
      const iso = `${m[3]}-${String(mon).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
      if (isValidISODate(iso)) return iso;
    }
  }
  // DD/MM/YYYY or DD-MM-YYYY (Indian convention: day first)
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const iso = `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (isValidISODate(iso)) return iso;
    }
  }
  return null;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

function parseMonthsFromText(text: string): number | null {
  const m = text.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:\(\d+\)\s*)?months?\b/i);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const n = WORD_NUMBERS[raw] ?? Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 60 ? n : null;
}

function parseScopeFromDoc(result: Record<string, unknown>, fallbackStay?: { checkIn: string; checkOut: string }): ClaimScope {
  const from = parseDateLoose(str(result.effective_from_date));
  const to = parseDateLoose(str(result.effective_to_date));
  const stayText = str(result.revised_offer_for_stay);
  const scope: ClaimScope = {};
  if (from && to) {
    scope.checkIn = from;
    scope.checkOut = to;
  } else {
    // Try two dates inside the stay text.
    const dateLike = stayText.match(/\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}/g) ?? [];
    const parsed = dateLike.map(parseDateLoose).filter((d): d is string => !!d);
    if (parsed.length >= 2) {
      const sorted = [...parsed].sort();
      scope.checkIn = sorted[0];
      scope.checkOut = sorted[sorted.length - 1];
    } else {
      const months = parseMonthsFromText(stayText);
      if (months) scope.maxMonths = months;
    }
  }
  if (!scope.checkIn && !scope.checkOut && scope.maxMonths === undefined && fallbackStay) {
    // A revision that names no scope is treated as covering the stay it was requested for.
    scope.checkIn = fallbackStay.checkIn;
    scope.checkOut = fallbackStay.checkOut;
    scope.note = 'No dates were printed on the revision; scoped to the stay you asked about.';
  }
  if (stayText) scope.note = scope.note ? `${scope.note} ${stayText}` : stayText;
  return scope;
}

function classifyRuleFromClause(clause: string, months: number | null): DeductionRule {
  const lower = clause.toLowerCase();
  if (/forfeit/i.test(lower)) {
    return months ? { kind: 'full_deposit_before_months', months } : { kind: 'unknown' };
  }
  if (/(no deduction|not be forfeited|refunded in full|full refund|entire .* refunded)/i.test(lower)) {
    return { kind: 'none' };
  }
  const amt = clause.match(/₹\s*([\d,]+)|rs\.?\s*([\d,]+)|rupees\s+([\w\s]+?)\s+only/i);
  if (amt && /deduct|adjust|retain/i.test(lower) && months) {
    const raw = (amt[1] ?? amt[2] ?? '').replace(/,/g, '');
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return { kind: 'fixed_before_months', months, amountPaise: Math.round(n * 100) };
  }
  return { kind: 'unknown' };
}

/** Runs Document AI Extract (the provider call only). */
export async function extractDocumentRaw(opts: {
  buffer: Buffer;
  filename: string;
  mime: string;
  tracker?: Tracker;
  language?: string;
}): Promise<DocAiExtractResult> {
  return docAiExtract({
    buffer: opts.buffer,
    filename: opts.filename,
    mime: opts.mime,
    schema: PG_TERMS_SCHEMA,
    instructions: PG_TERMS_INSTRUCTIONS,
    language: opts.language ?? 'en-IN',
    tracker: opts.tracker,
  });
}

/** Normalizes a Document AI Extract result into claims with page/bbox provenance. */
export function documentResultToClaims(
  res: DocAiExtractResult,
  opts: {
    offerId: OfferId;
    evidenceId: string;
    revisionId?: string;
    scopeOverride?: ClaimScope;
    language?: string;
    forceRevision?: boolean;
    /** When forcing a revision, which terms it replaces (default: early-exit deduction only). */
    forceRevisionTerms?: TermKey[];
    /** Stay used as the default scope when a revision names no dates. */
    fallbackStay?: { checkIn: string; checkOut: string };
  },
): DocumentPipelineResult {
  const r = res.result;
  const ann = res.annotations;
  const warnings: string[] = [];
  const claims: Claim[] = [];
  const prefix = randomId('doc');
  let idx = 0;

  const meta = {
    propertyName: str(r.property_name) || undefined,
    operatorName: str(r.operator_name) || undefined,
    documentType: str(r.document_type) || undefined,
  };

  const docTypeLower = str(r.document_type).toLowerCase();
  const termsReplacedRaw = str(r.terms_replaced)
    .toLowerCase()
    .split(/[,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const isRevision =
    opts.forceRevision ||
    docTypeLower.includes('revised') ||
    !!str(r.revised_offer_for_stay) ||
    termsReplacedRaw.length > 0;

  const termsReplaced: TermKey[] = [];
  for (const t of termsReplacedRaw) {
    const norm = t.replace(/\s+/g, '_') as TermKey;
    if ((TERM_KEYS as readonly string[]).includes(norm) && !termsReplaced.includes(norm)) termsReplaced.push(norm);
  }
  if (isRevision && termsReplaced.length === 0 && opts.forceRevision) {
    for (const t of opts.forceRevisionTerms ?? ['early_exit_deduction']) termsReplaced.push(t);
  }

  const basis = isRevision ? 'revision' : 'written';
  const revisionId = isRevision ? opts.revisionId ?? randomId('rev') : null;
  const scope = isRevision ? opts.scopeOverride ?? parseScopeFromDoc(r, opts.fallbackStay) : undefined;

  const allowedTerms = (term: TermKey): boolean =>
    !isRevision || termsReplaced.length === 0 || termsReplaced.includes(term);

  const add = (
    term: TermKey,
    value: Claim['value'],
    quote: string,
    annKey: string,
    confidenceFallback: number,
    extra: Partial<Parameters<typeof buildClaim>[2]> = {},
  ) => {
    if (!allowedTerms(term)) return;
    const a = ann[annKey];
    const src = sourceOf(a);
    const conf = typeof a?.confidence === 'number' ? a.confidence : confidenceFallback;
    claims.push(
      buildClaim(term, value, {
        id: `${prefix}_${++idx}`,
        offerId: opts.offerId,
        evidenceId: opts.evidenceId,
        sourceKind: isRevision ? 'revised_offer' : 'document',
        basis,
        quote,
        language: opts.language ?? 'en-IN',
        page: src.page,
        bbox: src.bbox,
        confidence: conf,
        lowConfidence: conf < 0.6,
        scope: isRevision ? scope : undefined,
        revisionId,
        extractedBy: 'document-ai',
        ...extra,
      }),
    );
  };

  // ---- Rent ----
  const rent = num(r.monthly_rent_rupees);
  if (rent !== null && rent > 0) {
    const clause = str(r.rent_clause_text);
    add('rent', { kind: 'money', amountPaise: Math.round(rent * 100) }, clause || `Monthly rent: ${formatINR(Math.round(rent * 100))}`, clause ? 'rent_clause_text' : 'monthly_rent_rupees', 0.85);
  }

  // ---- Deposit ----
  const dep = num(r.security_deposit_rupees);
  if (dep !== null && dep > 0) {
    const clause = str(r.deposit_clause_text);
    const refundText = str(r.deposit_refund_text);
    const combined = `${clause} ${refundText}`.toLowerCase();
    let describedRefundable: boolean | null = null;
    if (/non[-\s]?refundable/.test(combined)) describedRefundable = false;
    else if (/refundable|refund/.test(combined)) describedRefundable = true;
    add(
      'deposit',
      { kind: 'deposit', amountPaise: Math.round(dep * 100), describedRefundable },
      clause || `Security deposit: ${formatINR(Math.round(dep * 100))}`,
      clause ? 'deposit_clause_text' : 'security_deposit_rupees',
      0.85,
    );
  }

  // ---- Minimum stay ----
  const minStay = num(r.minimum_stay_months);
  if (minStay !== null && minStay > 0) {
    const clause = str(r.minimum_stay_clause_text);
    add('minimum_stay', { kind: 'months', months: Math.round(minStay) }, clause || `Minimum stay: ${minStay} months`, clause ? 'minimum_stay_clause_text' : 'minimum_stay_months', 0.85);
  }

  // ---- Notice period ----
  const notice = num(r.notice_period_days);
  if (notice !== null && notice > 0) {
    const clause = str(r.notice_clause_text);
    add('notice_period', { kind: 'days', days: Math.round(notice) }, clause || `Notice period: ${notice} days`, clause ? 'notice_clause_text' : 'notice_period_days', 0.85);
  }

  // ---- Early-exit deduction ----
  const exitClause = str(r.early_exit_clause_text);
  if (exitClause) {
    const monthsRaw = num(r.early_exit_applies_before_months);
    let coveredMonths: number | null = null;
    if (isRevision && scope?.checkIn && scope?.checkOut) {
      try {
        coveredMonths = computeStay(scope.checkIn, scope.checkOut).wholeMonths;
      } catch {
        coveredMonths = null;
      }
    }
    const months =
      monthsRaw !== null && monthsRaw > 0
        ? Math.round(monthsRaw)
        : minStay !== null && minStay > 0
          ? Math.round(minStay)
          : parseMonthsFromText(exitClause) ?? coveredMonths;
    const type = str(r.early_exit_deduction_type).toLowerCase();
    const amountRaw = num(r.early_exit_deduction_rupees);
    let rule: DeductionRule;
    if (type === 'none') rule = { kind: 'none' };
    else if (type === 'full_deposit') rule = months ? { kind: 'full_deposit_before_months', months } : { kind: 'unknown' };
    else if (type === 'fixed_amount' && months && amountRaw !== null && amountRaw >= 0) {
      rule = { kind: 'fixed_before_months', months, amountPaise: Math.round(amountRaw * 100) };
    } else if (type === 'unknown_before_months' && months) rule = { kind: 'unknown_before_months', months };
    else rule = classifyRuleFromClause(exitClause, months);

    // The verbatim clause wins over the model's label for known misreadings.
    rule = refineDeductionRule(rule, exitClause);

    // A revised offer scoped to exact dates applies to that stay: make sure a deduction
    // stated for the covered stay is not accidentally scheduled to start after it.
    if (isRevision && coveredMonths !== null) {
      if ((rule.kind === 'fixed_before_months' || rule.kind === 'full_deposit_before_months') && rule.months <= coveredMonths) {
        rule = { ...rule, months: coveredMonths + 1 };
      }
    }

    let labelOverride = deductionLabel(rule);
    if (isRevision && coveredMonths !== null) {
      if (rule.kind === 'fixed_before_months') labelOverride = `${formatINR(rule.amountPaise)} deducted from the deposit for this stay`;
      else if (rule.kind === 'full_deposit_before_months') labelOverride = 'Entire deposit forfeited for this stay';
      else if (rule.kind === 'none') labelOverride = 'Full deposit returned for this stay';
    }
    add('early_exit_deduction', { kind: 'deduction_rule', rule }, exitClause, 'early_exit_clause_text', 0.8, {
      labelOverride,
    });
    if (rule.kind === 'unknown') {
      warnings.push('An early-exit clause was found, but its effect on the deposit is unclear. Check the highlighted passage.');
    }
  }

  // ---- Other fees ----
  const noOther = str(r.no_other_charges).toUpperCase() === 'YES';
  const recurring = num(r.other_charges_rupees);
  const oneTime = num(r.other_charges_one_time_rupees);
  const feesText = str(r.other_charges_text);
  if (noOther) {
    add(
      'other_fees',
      { kind: 'fees', fees: { items: [], noOtherFees: true } },
      feesText || 'No other charges',
      feesText ? 'other_charges_text' : 'no_other_charges',
      0.8,
    );
  } else if ((recurring !== null && recurring > 0) || (oneTime !== null && oneTime > 0)) {
    const items: { label: string; amountPaise: number; cadence: 'one_time' | 'monthly'; includedInRent: boolean }[] = [];
    if (recurring && recurring > 0) items.push({ label: 'Recurring charge', amountPaise: Math.round(recurring * 100), cadence: 'monthly', includedInRent: false });
    if (oneTime && oneTime > 0) items.push({ label: 'One-time charge', amountPaise: Math.round(oneTime * 100), cadence: 'one_time', includedInRent: false });
    add('other_fees', { kind: 'fees', fees: { items, noOtherFees: false } }, feesText || 'Other charges apply', 'other_charges_text', 0.7);
  }

  let revision: RevisionDraft | undefined;
  if (isRevision) {
    const replaced = termsReplaced.length > 0 ? termsReplaced : (['early_exit_deduction'] as TermKey[]);
    const ruleClaim = claims.find((c) => c.term === 'early_exit_deduction');
    const scopeText = scope && (scope.checkIn || scope.checkOut)
      ? `${scope.checkIn} → ${scope.checkOut}`
      : scope?.maxMonths
        ? `stays up to ${scope.maxMonths} months`
        : 'the stay asked about';
    revision = {
      title: 'Revised written offer',
      summary: ruleClaim ? `${ruleClaim.label} · applies to ${scopeText}` : `Revised terms · applies to ${scopeText}`,
      scope: scope ?? {},
      termsReplaced: replaced,
      rawText: exitClause || undefined,
    };
  }

  return { claims, isRevision, revision, warnings, meta, rawResult: r };
}

/** Convenience: run the provider and normalize in one call. */
export async function runDocumentPipeline(opts: {
  buffer: Buffer;
  filename: string;
  mime: string;
  offerId: OfferId;
  evidenceId: string;
  tracker?: Tracker;
  revisionId?: string;
  scopeOverride?: ClaimScope;
  language?: string;
  forceRevision?: boolean;
}): Promise<DocumentPipelineResult> {
  const res = await extractDocumentRaw(opts);
  return documentResultToClaims(res, opts);
}

export { num as numberOf, str as stringOf };
