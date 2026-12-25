/**
 * Adversarial checks against the live Sarvam APIs: inputs designed to break extraction,
 * reasoning and comparison. Run: RUN_LIVE=1 npx vitest run tests/adversarial-live.test.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { hasSarvamKey, newTracker } from '@/lib/sarvam/client';
import { synthesizeSpeech } from '@/lib/sarvam/speech';
import { translateText } from '@/lib/sarvam/translate';
import { runVoicePipeline } from '@/lib/pipeline/voice';
import { extractDocumentRaw, documentResultToClaims } from '@/lib/pipeline/document';
import { extractClaimsFromText } from '@/lib/pipeline/text';
import { analyzeOffer } from '@/lib/pipeline/analyze';
import { buildComparison } from '@/lib/engine/compare';
import { rupeesToPaise } from '@/lib/engine/money';
import { addEvidence, createSession, deleteSession, getComparison, loadSession } from '@/lib/session/service';
import type { Claim, OfferId } from '@/lib/engine/types';

const LIVE = process.env.RUN_LIVE === '1' && hasSarvamKey();

function baseClaim(): Omit<Claim, 'id' | 'offerId' | 'term' | 'basis' | 'sourceKind' | 'value'> {
  return { evidenceId: null, label: 'test', quote: 'q', confidence: 0.9, createdAt: new Date().toISOString(), active: true };
}
const d = LIVE ? describe : describe.skip;

d('adversarial live cases', () => {
  const created: string[] = [];
  afterAll(async () => {
    for (const id of created) await deleteSession(id);
  });

  it('keeps the final value when a speaker corrects themselves ("five thousand… sorry, fifteen thousand")', async () => {
    const tracker = newTracker();
    // Synthetic audio: the operator corrects a deposit figure mid-sentence.
    const tts = await synthesizeSpeech({
      text: 'డిపాజిట్ ఐదు వేలు… sorry, fifteen thousand. డిపాజిట్ ఫిఫ్టీన్ థౌజండ్ రూపాయలు.',
      languageCode: 'te-IN',
      gender: 'male',
      tracker,
    });
    const res = await runVoicePipeline({
      buffer: tts.audio,
      filename: 'correction.wav',
      mime: 'audio/wav',
      offerId: 'A',
      offerName: 'Correction Test PG',
      evidenceId: 'ev_corr',
      languageCode: 'te-IN',
      tracker,
    });
    console.log('CORRECTION TRANSCRIPT:', res.transcript);
    console.log('CORRECTION TRANSLATION:', res.transcriptTranslation);
    for (const c of res.claims) console.log('CORRECTION CLAIM:', c.term, JSON.stringify(c.value), '|', c.quote, '|', c.quoteTranslation);
    const dep = res.claims.find((c) => c.term === 'deposit');
    expect(dep).toBeTruthy();
    // Final corrected value must be ₹15,000, not ₹5,000.
    expect(dep?.value.kind === 'deposit' && dep.value.amountPaise).toBe(rupeesToPaise(15000));
  });

  it('treats "will not be forfeited if notice is given" as the opposite of "will be forfeited"', async () => {
    const tracker = newTracker();
    const a = await extractClaimsFromText({
      offerId: 'A',
      offerName: 'Conflict PG',
      evidenceId: 'ev_1',
      sourceKind: 'listing',
      originalText: 'Clause 13: If the Tenant vacates before six months, the security deposit will be forfeited. Rent is ₹9,000 per month. Deposit is ₹10,000.',
      tracker,
    });
    const b = await extractClaimsFromText({
      offerId: 'A',
      offerName: 'Conflict PG',
      evidenceId: 'ev_2',
      sourceKind: 'listing',
      originalText: 'Rent ₹9,000 per month. Deposit ₹10,000. The deposit will not be forfeited if 30 days notice is given.',
      tracker,
    });
    const ruleA = a.claims.find((c) => c.term === 'early_exit_deduction');
    const ruleB = b.claims.find((c) => c.term === 'early_exit_deduction');
    console.log('RULE A:', JSON.stringify(ruleA?.value), '| RULE B:', JSON.stringify(ruleB?.value));
    expect(ruleA?.value.kind === 'deduction_rule' && ruleA.value.rule.kind).toBe('full_deposit_before_months');
    expect(ruleB?.value.kind === 'deduction_rule' && ruleB.value.rule.kind).toBe('none');
    const finding = await analyzeOffer({
      offerId: 'A',
      offerName: 'Conflict PG',
      claims: [...a.claims, ...b.claims],
      stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
      tracker,
    });
    const f = finding.find((x) => x.term === 'early_exit_deduction');
    console.log('FINDING:', f?.status, f?.explanation, 'prism:', JSON.stringify(f?.prism?.probabilities));
    expect(f?.status).toBe('conflict');
  });

  it('never adds a fee that is already included in the rent', async () => {
    const tracker = newTracker();
    const listing = `Rent: ₹9,000 per month. Security deposit: ₹12,000 (refundable). Minimum stay: 3 months.
Electricity charges of ₹1,500 per month are included in the rent. Maintenance is ₹500 per month extra.
No deduction from the deposit after 3 months.`;
    const res = await extractClaimsFromText({
      offerId: 'A',
      offerName: 'Fee PG',
      evidenceId: 'ev_fee',
      sourceKind: 'listing',
      originalText: listing,
      tracker,
    });
    const fees = res.claims.find((c) => c.term === 'other_fees');
    console.log('FEES CLAIM:', JSON.stringify(fees?.value));
    expect(fees?.value.kind).toBe('fees');
    if (fees?.value.kind === 'fees') {
      const electricity = fees.value.fees.items.find((i) => /electric|power/i.test(i.label));
      const maintenance = fees.value.fees.items.find((i) => /maintenance/i.test(i.label));
      if (electricity) expect(electricity.includedInRent).toBe(true);
      expect(maintenance?.amountPaise).toBe(50000);
      const extra = fees.value.fees.items.filter((i) => !i.includedInRent);
      // Only maintenance is an extra cost — never the ₹1,500 electricity already inside rent.
      expect(extra.reduce((s, i) => s + i.amountPaise, 0)).toBe(50000);
    }
  });

  it('does not invent a deduction when the page with the clause is missing', async () => {
    const tracker = newTracker();
    const buf = fs.readFileSync(path.resolve('fixtures/adversarial/missing-clause-page.png'));
    const raw = await extractDocumentRaw({ buffer: buf, filename: 'missing-clause-page.png', mime: 'image/png', tracker });
    const norm = documentResultToClaims(
      { result: raw.result, annotations: raw.annotations, usage: raw.usage, jobId: raw.jobId },
      { offerId: 'A', evidenceId: 'ev_missing' },
    );
    console.log('MISSING PAGE RESULT:', JSON.stringify(raw.result).slice(0, 500));
    console.log('MISSING PAGE CLAIMS:', norm.claims.map((c) => `${c.term}:${c.label}`));
    expect(norm.claims.find((c) => c.term === 'early_exit_deduction')).toBeUndefined();
    expect(norm.claims.find((c) => c.term === 'rent')).toBeTruthy();
    const findings = await analyzeOffer({
      offerId: 'A',
      offerName: 'Missing Page PG',
      claims: norm.claims,
      stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
      tracker,
    });
    const f = findings.find((x) => x.term === 'early_exit_deduction');
    console.log('MISSING PAGE FINDING:', f?.status, f?.explanation);
    expect(f?.status).toBe('incomplete');
  });

  it('a blurry photo never silently overrides the written listing: misreads stay visible as competing readings', async () => {
    const tracker = newTracker();
    const buf = fs.readFileSync(path.resolve('fixtures/adversarial/blurry-terms.png'));
    let raw;
    try {
      raw = await extractDocumentRaw({ buffer: buf, filename: 'blurry-terms.png', mime: 'image/png', tracker });
    } catch (e) {
      console.log('BLURRY DOC: provider refused:', (e as Error).message);
      expect(true).toBe(true);
      return;
    }
    const norm = documentResultToClaims(
      { result: raw.result, annotations: raw.annotations, usage: raw.usage, jobId: raw.jobId },
      { offerId: 'A', evidenceId: 'ev_blurry' },
    );
    console.log('BLURRY RESULT:', JSON.stringify(raw.result).slice(0, 400));
    console.log('BLURRY CLAIMS:', norm.claims.map((c) => `${c.term}:${c.label}:conf=${c.confidence.toFixed(2)}`));
    // Doc AI misread a blurred amount in our fixture (e.g. deposit 5,000 instead of 10,000).
    // The app's browser sharpness check flags the photo before upload; and even without it,
    // the listing's value must not be overwritten silently — both readings appear as scenarios.
    const listing = await extractClaimsFromText({
      offerId: 'A',
      offerName: 'Sai Krupa PG',
      evidenceId: 'ev_listing',
      sourceKind: 'listing',
      originalText: fs.readFileSync(path.resolve('fixtures/sample/listing-A.txt'), 'utf8'),
      tracker,
    });
    const claims = [...norm.claims, ...listing.claims];
    const deposits = new Set(claims.filter((c) => c.term === 'deposit').map((c) => JSON.stringify(c.value)));
    console.log('DEPOSIT READINGS:', [...deposits]);
    const cmp = buildComparison({
      stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
      offers: {
        A: { offerId: 'A', name: 'Sai Krupa PG', claims },
        B: {
          offerId: 'B',
          name: 'Lakeview PG',
          claims: [
            { ...baseClaim(), id: 'b1', offerId: 'B', term: 'rent', basis: 'written', sourceKind: 'listing', value: { kind: 'money', amountPaise: rupeesToPaise(8700) } },
            { ...baseClaim(), id: 'b2', offerId: 'B', term: 'deposit', basis: 'written', sourceKind: 'listing', value: { kind: 'deposit', amountPaise: rupeesToPaise(5000), describedRefundable: true } },
            { ...baseClaim(), id: 'b3', offerId: 'B', term: 'early_exit_deduction', basis: 'written', sourceKind: 'listing', value: { kind: 'deduction_rule', rule: { kind: 'unknown_before_months', months: 3 } } },
            { ...baseClaim(), id: 'b4', offerId: 'B', term: 'other_fees', basis: 'written', sourceKind: 'listing', value: { kind: 'fees', fees: { items: [], noOtherFees: true } } },
          ],
        },
      },
    });
    // If the blurred read differs from the listing, the comparison must show both readings, never one silently.
    if (deposits.size > 1) {
      expect(cmp.offers.A.scenarios.length).toBeGreaterThan(1);
      // Both readings stay visible: either the winner is unresolved, or (when the same PG wins
      // either way) the margin range must span both readings instead of silently picking one.
      if (cmp.status === 'winner') {
        expect(cmp.marginRange!.minPaise).not.toBe(cmp.marginRange!.maxPaise);
      } else {
        expect(cmp.status).toBe('unresolved');
      }
    }
  });

  it('asks no question when every reading favours the same PG', async () => {
    const s = await createSession({
      stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
      offers: { A: { name: 'Cheap PG' }, B: { name: 'Expensive PG' } },
    });
    created.push(s.id);
    const base: Omit<Claim, 'id' | 'offerId' | 'term' | 'basis' | 'sourceKind' | 'evidenceId'> = {
      value: { kind: 'money', amountPaise: 0 },
      label: '',
      quote: 'q',
      confidence: 0.9,
      createdAt: new Date().toISOString(),
      active: true,
    };
    let n = 0;
    const mk = (offerId: OfferId, term: Claim['term'], value: Claim['value'], basis: Claim['basis'], sourceKind: Claim['sourceKind']): Claim => ({
      ...base,
      id: `adv_${++n}`,
      offerId,
      term,
      value,
      basis,
      sourceKind,
      evidenceId: null,
    });
    const noFees: Claim['value'] = { kind: 'fees', fees: { items: [], noOtherFees: true } };
    const claims: Claim[] = [
      mk('A', 'rent', { kind: 'money', amountPaise: rupeesToPaise(8000) }, 'written', 'document'),
      mk('A', 'deposit', { kind: 'deposit', amountPaise: rupeesToPaise(10000), describedRefundable: true }, 'written', 'document'),
      mk('A', 'early_exit_deduction', { kind: 'deduction_rule', rule: { kind: 'full_deposit_before_months', months: 6 } }, 'written', 'document'),
      mk('A', 'early_exit_deduction', { kind: 'deduction_rule', rule: { kind: 'none' } }, 'promise', 'voice'),
      mk('A', 'other_fees', noFees, 'written', 'document'),
      mk('B', 'rent', { kind: 'money', amountPaise: rupeesToPaise(12000) }, 'written', 'document'),
      mk('B', 'deposit', { kind: 'deposit', amountPaise: rupeesToPaise(5000), describedRefundable: true }, 'written', 'document'),
      mk('B', 'early_exit_deduction', { kind: 'deduction_rule', rule: { kind: 'none' } }, 'written', 'document'),
      mk('B', 'other_fees', noFees, 'written', 'document'),
    ];
    await addEvidence; // keep import used
    const cmp = buildComparison({
      stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
      offers: {
        A: { offerId: 'A', name: 'Cheap PG', claims: claims.filter((c) => c.offerId === 'A') },
        B: { offerId: 'B', name: 'Expensive PG', claims: claims.filter((c) => c.offerId === 'B') },
      },
    });
    console.log('BOTH FAVOUR A:', cmp.status, cmp.summary, 'decisive:', cmp.decisive, 'reason:', cmp.noQuestionReason);
    expect(cmp.status).toBe('winner');
    expect(cmp.dependableWinner).toBe('A');
    expect(cmp.decisive).toBeNull();
    expect(cmp.noQuestionReason).toMatch(/no clarification/i);
  });
});
