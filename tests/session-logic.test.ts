/**
 * Session-level logic that needs no AI calls: operator link expiry, scoped tokens,
 * session isolation, and stale-reply handling.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { KEYS, getStore } from '@/lib/store';
import { createSession, deleteSession, getComparison, loadSession } from '@/lib/session/service';
import { getOperatorView, submitOperatorReply } from '@/lib/session/operator';
import type { OperatorRequest } from '@/lib/engine/types';

const created: string[] = [];
afterEach(async () => {
  for (const id of created.splice(0)) await deleteSession(id);
});

async function makeSessionWithRequest(expiresAt: string): Promise<{ sessionId: string; token: string }> {
  const s = await createSession({ stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' }, offers: { A: { name: 'PG One' }, B: { name: 'PG Two' } } });
  created.push(s.id);
  const token = 'tok_' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  const req: OperatorRequest = {
    id: 'req_test',
    token,
    offerId: 'A',
    createdAt: new Date().toISOString(),
    expiresAt,
    status: 'open',
    questionEnglish: 'How much of my ₹10,000 deposit will you deduct?',
    questionLocal: 'నా ₹10,000 డిపాజిట్‌లో ఎంత కట్ చేస్తారు?',
    questionLanguage: 'te-IN',
    askedForStay: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
    stayMonths: 4,
    offerName: 'PG One',
    replyIds: [],
  };
  const { mutateSession } = await import('@/lib/session/service');
  await mutateSession(s.id, (sess) => {
    sess.operatorRequests.push(req);
  });
  await getStore().putJSON(KEYS.operator(token), { requestId: req.id, sessionId: s.id, offerId: 'A', expiresAt, createdAt: req.createdAt });
  return { sessionId: s.id, token };
}

describe('operator links', () => {
  it('rejects an expired link for both viewing and replying', async () => {
    const { token } = await makeSessionWithRequest(new Date(Date.now() - 60_000).toISOString());
    const view = await getOperatorView(token);
    expect(view).not.toBeNull();
    expect(view?.expired).toBe(true);
    await expect(submitOperatorReply({ channel: 'operator_link', token, text: '₹2,500 will be deducted.' })).rejects.toThrow(/expired/i);
  });

  it('rejects an unknown or malformed token', async () => {
    expect(await getOperatorView('not-a-real-token-but-long-enough-123')).toBeNull();
    expect(await getOperatorView('short')).toBeNull();
    await expect(submitOperatorReply({ channel: 'operator_link', token: 'short', text: 'hello' })).rejects.toThrow(/not valid/i);
  });

  it('the operator view exposes only the scoped question, offer name and stay — never evidence or the other offer', async () => {
    const { token } = await makeSessionWithRequest(new Date(Date.now() + 60_000).toISOString());
    const view = await getOperatorView(token);
    expect(view).not.toBeNull();
    const json = JSON.stringify(view);
    expect(json).not.toMatch(/evidence|transcript|claims|Lakeview|PG Two|session/i);
    expect(Object.keys(view!).sort()).toEqual(
      ['answered', 'expiresAt', 'expired', 'language', 'offerName', 'questionEnglish', 'questionLocal', 'reply', 'stay', 'stayText', 'synthetic'].sort(),
    );
  });

  it('the operator pointer never includes the session id in the view', async () => {
    const { sessionId, token } = await makeSessionWithRequest(new Date(Date.now() + 60_000).toISOString());
    const view = await getOperatorView(token);
    expect(JSON.stringify(view)).not.toContain(sessionId);
  });
});

describe('stale replies (stay changed after the question was asked)', () => {
  it('a reply scoped to the old stay does not change the comparison at the new stay', async () => {
    const s = await createSession({ stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' }, offers: { A: { name: 'PG One' }, B: { name: 'PG Two' } } });
    created.push(s.id);
    const now = new Date().toISOString();
    const base = { label: 'x', quote: 'q', confidence: 0.9, createdAt: now, active: true, evidenceId: null } as const;
    const { mutateSession } = await import('@/lib/session/service');
    await mutateSession(s.id, (sess) => {
      sess.claims.push(
        { ...base, id: 'c1', offerId: 'A', term: 'rent', basis: 'written', sourceKind: 'document', value: { kind: 'money', amountPaise: 800000 } },
        { ...base, id: 'c2', offerId: 'A', term: 'deposit', basis: 'written', sourceKind: 'document', value: { kind: 'deposit', amountPaise: 1000000, describedRefundable: true } },
        { ...base, id: 'c3', offerId: 'A', term: 'early_exit_deduction', basis: 'written', sourceKind: 'document', value: { kind: 'deduction_rule', rule: { kind: 'full_deposit_before_months', months: 6 } } },
        { ...base, id: 'c4', offerId: 'A', term: 'other_fees', basis: 'written', sourceKind: 'document', value: { kind: 'fees', fees: { items: [], noOtherFees: true } } },
        { ...base, id: 'c5', offerId: 'B', term: 'rent', basis: 'written', sourceKind: 'document', value: { kind: 'money', amountPaise: 870000 } },
        { ...base, id: 'c6', offerId: 'B', term: 'deposit', basis: 'written', sourceKind: 'document', value: { kind: 'deposit', amountPaise: 500000, describedRefundable: true } },
        { ...base, id: 'c7', offerId: 'B', term: 'early_exit_deduction', basis: 'written', sourceKind: 'document', value: { kind: 'deduction_rule', rule: { kind: 'unknown_before_months', months: 3 } } },
        { ...base, id: 'c8', offerId: 'B', term: 'other_fees', basis: 'written', sourceKind: 'document', value: { kind: 'fees', fees: { items: [], noOtherFees: true } } },
      );
      // A message claim from the operator, scoped to the 4-month stay only.
      sess.claims.push({
        ...base,
        id: 'c9',
        offerId: 'A',
        term: 'early_exit_deduction',
        basis: 'message',
        sourceKind: 'operator_reply',
        value: { kind: 'deduction_rule', rule: { kind: 'fixed_before_months', months: 5, amountPaise: 250000 } },
        scope: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
      });
    });
    // At the asked-for stay, the message is a live scenario.
    const at4 = getComparison((await loadSession(s.id))!);
    expect(at4.pairs.some((p) => p.label.includes('message'))).toBe(true);
    // Change the stay to 5 months: the scoped message must no longer apply.
    const { setStay } = await import('@/lib/session/service');
    await setStay(s.id, { checkIn: '2027-01-01', checkOut: '2027-06-01' });
    const at5 = getComparison((await loadSession(s.id))!);
    expect(at5.pairs.some((p) => p.label.includes('message'))).toBe(false);
    expect(at5.offers.A.scenarios.every((sc) => sc.basisByTerm.early_exit_deduction?.basis === 'written')).toBe(true);
  });
});
