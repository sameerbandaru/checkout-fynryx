import type { NextRequest } from 'next/server';
import { viewForRequest, checkOrigin, errorResponse, handleError, json, readJsonBody, requireSession } from '@/lib/api';
import { assumeNoOtherFees, chooseClaim, clearResolution, correctClaim, SessionValidationError, loadSession } from '@/lib/session/service';
import type { ClaimValue, DeductionRule, OfferId, TermKey } from '@/lib/engine/types';
import { TERM_KEYS } from '@/lib/engine/types';

export const runtime = 'nodejs';

function toPaise(v: unknown): number {
  const n = typeof v === 'string' ? Number(v.replace(/[₹,\s]/g, '')) : Number(v);
  if (!Number.isFinite(n)) throw new SessionValidationError('Enter a valid rupee amount.');
  return Math.round(n * 100);
}

function buildValue(term: TermKey, body: Record<string, unknown>): ClaimValue {
  switch (term) {
    case 'rent': {
      const p = toPaise(body.amountRupees);
      if (p <= 0 || p > 100_000_000) throw new SessionValidationError('Enter a monthly rent between ₹1 and ₹10,00,000.');
      return { kind: 'money', amountPaise: p };
    }
    case 'deposit': {
      const p = toPaise(body.amountRupees);
      if (p < 0 || p > 500_000_000) throw new SessionValidationError('Enter a deposit between ₹0 and ₹50,00,000.');
      return { kind: 'deposit', amountPaise: p, describedRefundable: null };
    }
    case 'minimum_stay': {
      const m = Number(body.months);
      if (!Number.isInteger(m) || m < 1 || m > 60) throw new SessionValidationError('Enter a minimum stay between 1 and 60 months.');
      return { kind: 'months', months: m };
    }
    case 'notice_period': {
      const d = Number(body.days);
      if (!Number.isInteger(d) || d < 0 || d > 365) throw new SessionValidationError('Enter a notice period between 0 and 365 days.');
      return { kind: 'days', days: d };
    }
    case 'early_exit_deduction': {
      const kind = String(body.ruleKind ?? '');
      let rule: DeductionRule;
      if (kind === 'none') rule = { kind: 'none' };
      else if (kind === 'unknown') rule = { kind: 'unknown' };
      else if (kind === 'full_deposit_before_months') {
        const m = Number(body.months);
        if (!Number.isInteger(m) || m < 1 || m > 60) throw new SessionValidationError('Enter the lock-in length in months.');
        rule = { kind: 'full_deposit_before_months', months: m };
      } else if (kind === 'fixed_before_months') {
        const m = Number(body.months);
        if (!Number.isInteger(m) || m < 1 || m > 60) throw new SessionValidationError('Enter the lock-in length in months.');
        const p = toPaise(body.amountRupees);
        if (p < 0 || p > 500_000_000) throw new SessionValidationError('Enter a deduction amount.');
        rule = { kind: 'fixed_before_months', months: m, amountPaise: p };
      } else if (kind === 'unknown_before_months') {
        const m = Number(body.months);
        if (!Number.isInteger(m) || m < 1 || m > 60) throw new SessionValidationError('Enter the lock-in length in months.');
        rule = { kind: 'unknown_before_months', months: m };
      } else {
        throw new SessionValidationError('Choose what happens to the deposit on early exit.');
      }
      return { kind: 'deduction_rule', rule };
    }
    case 'other_fees': {
      if (body.noOtherFees === true) return { kind: 'fees', fees: { items: [], noOtherFees: true } };
      throw new SessionValidationError('Only "no other charges" can be assumed here.');
    }
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const originErr = checkOrigin(req);
  if (originErr) return originErr;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  try {
    const body = await readJsonBody<Record<string, unknown>>(req);
    const action = String(body.action ?? 'correct');
    const offerId = body.offerId as OfferId;
    if (offerId !== 'A' && offerId !== 'B') return errorResponse(400, 'invalid', 'Unknown offer.');

    if (action === 'assume-no-other-fees') {
      const session = await assumeNoOtherFees(id, offerId);
      return json(await viewForRequest(session, req));
    }
    const term = body.term as TermKey;
    if (!TERM_KEYS.includes(term)) return errorResponse(400, 'invalid', 'Unknown term.');
    if (action === 'revert') {
      const session = await clearResolution(id, offerId, term);
      return json(await viewForRequest(session, req));
    }
    if (action === 'choose') {
      const claimId = String(body.claimId ?? '');
      if (!claimId) return errorResponse(400, 'invalid', 'Missing claim.');
      const session = await chooseClaim(id, offerId, term, claimId);
      return json(await viewForRequest(session, req));
    }
    if (action === 'correct') {
      const value = buildValue(term, body);
      const session = await correctClaim(id, { offerId, term, value, note: typeof body.note === 'string' ? body.note.slice(0, 300) : undefined });
      return json(await viewForRequest(session, req));
    }
    return errorResponse(400, 'invalid', 'Unknown action.');
  } catch (e) {
    return handleError(e);
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const auth = await requireSession(req, id);
  if (auth instanceof Response) return auth;
  const s = await loadSession(id);
  return json({ claims: s?.claims ?? [] });
}
