/**
 * End-to-end ingestion pipeline test against the live Sarvam APIs using the synthetic sample.
 * Run: RUN_LIVE=1 npx vitest run tests/pipeline-live.test.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasSarvamKey } from '@/lib/sarvam/client';
import {
  addEvidence,
  createSession,
  deleteSession,
  getComparison,
  loadSession,
  selectRevision,
  setStay,
} from '@/lib/session/service';
import { createOperatorRequest, getOperatorView, submitOperatorReply } from '@/lib/session/operator';
import { rupeesToPaise } from '@/lib/engine/money';
import type { SessionData } from '@/lib/engine/types';

const LIVE = process.env.RUN_LIVE === '1' && hasSarvamKey();
const d = LIVE ? describe : describe.skip;
const fx = (f: string) => path.resolve('fixtures/sample', f);

d('live pipeline: the ₹2,800 question', () => {
  let session: SessionData;
  let id: string;

  beforeAll(async () => {
    session = await createSession({
      stay: { checkIn: '2027-01-01', checkOut: '2027-05-01', city: 'Hyderabad' },
      offers: { A: { name: 'Sai Krupa PG', location: 'Madhapur', synthetic: true }, B: { name: 'Lakeview PG', location: 'Gachibowli', synthetic: true } },
      isSample: true,
      sampleId: '2800-question',
    });
    id = session.id;

    // Listings (text, live language-ID + 105B extraction)
    const aText = fs.readFileSync(fx('listing-A.txt'), 'utf8');
    const bText = fs.readFileSync(fx('listing-B.txt'), 'utf8');
    console.log('listing A add:', await addEvidence(id, { offerId: 'A', kind: 'text', text: aText, title: 'PG A listing', synthetic: true }));
    console.log('listing B add:', await addEvidence(id, { offerId: 'B', kind: 'text', text: bText, title: 'PG B listing', synthetic: true }));

    // Voice note A (Saaras v4 codemix + word timestamps + Mayura + 105B)
    console.log('voice A add:', await addEvidence(id, {
      offerId: 'A',
      kind: 'voice',
      buffer: fs.readFileSync(fx('voice-note-A.wav')),
      filename: 'voice-note-A.wav',
      mime: 'audio/wav',
      language: 'te-IN',
      title: 'Operator voice note (synthetic sample)',
      synthetic: true,
    }));

    // Agreements (Document AI Extract)
    console.log('agreement A add:', await addEvidence(id, {
      offerId: 'A',
      kind: 'document',
      buffer: fs.readFileSync(fx('agreement-A.png')),
      filename: 'agreement-A.png',
      mime: 'image/png',
      title: 'Licence agreement (synthetic sample)',
      synthetic: true,
    }));
    console.log('agreement B add:', await addEvidence(id, {
      offerId: 'B',
      kind: 'document',
      buffer: fs.readFileSync(fx('agreement-B.png')),
      filename: 'agreement-B.png',
      mime: 'image/png',
      title: 'Accommodation terms (synthetic sample)',
      synthetic: true,
    }));
  });

  afterAll(async () => {
    if (id) await deleteSession(id);
  });

  it('extracts the expected claims from every source', async () => {
    const s = (await loadSession(id))!;
    for (const c of s.claims) {
      console.log(
        `[${c.offerId}] ${c.sourceKind}/${c.basis} ${c.term}: ${c.label} | quote="${c.quote.slice(0, 70)}" | conf=${c.confidence.toFixed(2)} | t=${c.startSec ?? '-'}-${c.endSec ?? '-'} | bbox=${c.bbox ? 'yes' : 'no'}`,
      );
    }
    const aRuleWritten = s.claims.find((c) => c.offerId === 'A' && c.term === 'early_exit_deduction' && c.basis === 'written');
    const aRulePromise = s.claims.find((c) => c.offerId === 'A' && c.term === 'early_exit_deduction' && c.basis === 'promise');
    expect(aRuleWritten?.value).toEqual({ kind: 'deduction_rule', rule: { kind: 'full_deposit_before_months', months: 6 } });
    expect(aRulePromise?.value).toEqual({ kind: 'deduction_rule', rule: { kind: 'none' } });
    expect(aRulePromise?.startSec).not.toBeNull();
    expect(aRulePromise?.endSec).not.toBeNull();
    expect(aRulePromise?.bbox).toBeNull();
    expect(aRuleWritten?.bbox).not.toBeNull();
    expect(aRuleWritten?.page).toBe(1);

    const bRule = s.claims.find((c) => c.offerId === 'B' && c.term === 'early_exit_deduction' && c.basis === 'written');
    console.log('B written rule:', JSON.stringify(bRule?.value));
    expect(bRule).toBeTruthy();
  });

  it('finds the conflict and the ₹2,800 threshold', async () => {
    const s = (await loadSession(id))!;
    const cmp = getComparison(s);
    console.log('SUMMARY:', cmp.summary);
    console.log('PAIRS:', JSON.stringify(cmp.pairs.map((p) => ({ label: p.label, a: p.aNetPaise, b: p.bNetPaise, winner: p.winner, margin: p.marginPaise }))));
    console.log('DECISIVE:', JSON.stringify(cmp.decisive, null, 1));
    console.log('FINDINGS:', JSON.stringify(s.findings.filter((f) => f.status !== 'agree'), null, 1));
    console.log('AI CALLS:', s.aiCalls.length, 'est INR', s.aiCalls.reduce((a, c) => a + c.estCostInr, 0).toFixed(3));

    expect(cmp.status).toBe('unresolved');
    const written = cmp.pairs.find((p) => p.label.includes('written agreement'));
    const promise = cmp.pairs.find((p) => p.label.includes('voice promise'));
    expect(written?.winner).toBe('B');
    expect(written?.marginPaise).toBe(rupeesToPaise(7200));
    expect(promise?.winner).toBe('A');
    expect(promise?.marginPaise).toBe(rupeesToPaise(2800));
    expect(cmp.decisive?.thresholdPaise).toBe(rupeesToPaise(2800));

    const conflict = s.findings.find((f) => f.offerId === 'A' && f.term === 'early_exit_deduction');
    expect(conflict?.status).toBe('conflict');
    expect(conflict?.prism?.probabilities.conflict).toBeGreaterThan(0.6);
  });

  it('explores departure: 5 → 6 months flips to A', async () => {
    const s = (await loadSession(id))!;
    const at = (checkOut: string) => getComparison({ ...s, stay: { ...s.stay, checkOut } });
    const five = at('2027-06-01');
    const six = at('2027-07-01');
    const fiveWritten = five.pairs.find((p) => p.label.includes('written agreement'))!;
    const sixWritten = six.pairs.find((p) => p.label.includes('written agreement'))!;
    expect(fiveWritten.aNetPaise).toBe(rupeesToPaise(50000));
    expect(fiveWritten.winner).toBe('B');
    expect(sixWritten.aNetPaise).toBe(rupeesToPaise(48000));
    expect(sixWritten.winner).toBe('A');
    expect(sixWritten.marginPaise).toBe(rupeesToPaise(4200));
    expect(six.status).toBe('winner');
  });

  it('runs the operator loop: question, vague reply, revised written offer', async () => {
    const req = await createOperatorRequest(id, 'A', 'te-IN');
    console.log('QUESTION TE:', req.request.questionLocal);
    console.log('QUESTION EN:', req.request.questionEnglish);
    expect(req.request.questionLocal).toContain('10,000');

    const view = await getOperatorView(req.token);
    expect(view?.offerName).toBe('Sai Krupa PG');
    expect(view?.questionEnglish).toContain('1 Jan 2027');

    // Vague reply changes nothing.
    const vague = await submitOperatorReply({ channel: 'operator_link', token: req.token, text: "Don't worry, we'll adjust.", idempotencyKey: 'k1' });
    console.log('VAGUE REPLY:', vague.reply.kind, vague.reply.kindExplanation);
    expect(vague.reply.kind).toBe('vague');
    let s = (await loadSession(id))!;
    expect(getComparison(s).status).toBe('unresolved');

    // Idempotent retry does not duplicate.
    const again = await submitOperatorReply({ channel: 'operator_link', token: req.token, text: "Don't worry, we'll adjust.", idempotencyKey: 'k1' });
    expect(again.reply.id).toBe(vague.reply.id);
    s = (await loadSession(id))!;
    expect(s.replies.filter((r) => r.idempotencyKey === 'k1')).toHaveLength(1);

    // Specific claim as a message: ₹2,500 → A by ₹300 as an extra scenario.
    const req2 = await createOperatorRequest(id, 'A', 'te-IN');
    const specific = await submitOperatorReply({ channel: 'operator_link', token: req2.token, text: '₹2,500 will be deducted from the deposit.', idempotencyKey: 'k2' });
    console.log('SPECIFIC REPLY:', specific.reply.kind, specific.reply.deductionAmountPaise);
    s = (await loadSession(id))!;
    const cmpMsg = getComparison(s);
    console.log('AFTER MESSAGE:', JSON.stringify(cmpMsg.pairs.map((p) => ({ label: p.label, winner: p.winner, margin: p.marginPaise }))));
    expect(cmpMsg.pairs.some((p) => p.winner === 'A' && p.marginPaise === rupeesToPaise(300))).toBe(true);

    // Revised written offer via document pipeline → not applied until selected.
    const req3 = await createOperatorRequest(id, 'A', 'te-IN');
    const revised = await submitOperatorReply({
      channel: 'operator_link',
      token: req3.token,
      file: { buffer: fs.readFileSync(fx('revised-offer-A.png')), filename: 'revised-offer-A.png', mime: 'image/png' },
      idempotencyKey: 'k3',
    });
    console.log('REVISED:', revised.reply.kind, revised.revisionId, revised.warnings);
    expect(revised.revisionId).toBeTruthy();
    s = (await loadSession(id))!;
    const rev = s.revisions.find((r) => r.id === revised.revisionId)!;
    console.log('REVISION:', JSON.stringify(rev));
    expect(rev.scope.checkIn).toBe('2027-01-01');
    expect(rev.scope.checkOut).toBe('2027-05-01');

    // Select the revision → A by ₹300, dependable.
    s = await selectRevision(id, 'A', revised.revisionId!);
    const cmp = getComparison(s);
    console.log('AFTER SELECT:', cmp.status, cmp.summary);
    expect(cmp.status).toBe('winner');
    expect(cmp.dependableWinner).toBe('A');
    expect(cmp.marginRange).toEqual({ minPaise: rupeesToPaise(300), maxPaise: rupeesToPaise(300) });
    expect(s.claims.some((c) => c.basis === 'written' && c.term === 'early_exit_deduction' && c.offerId === 'A' && c.active)).toBe(true);

    // Moving the stay outside the revision scope reverts to original terms with a warning.
    s = await setStay(id, { checkIn: '2027-01-01', checkOut: '2027-06-01' });
    const cmpOut = getComparison(s);
    console.log('OUT OF SCOPE:', cmpOut.status, cmpOut.offers.A.warnings);
    expect(cmpOut.offers.A.warnings.join(' ')).toContain('does not apply');
    s = await setStay(id, { checkIn: '2027-01-01', checkOut: '2027-05-01' });
    expect(getComparison(s).status).toBe('winner');
  });
});
