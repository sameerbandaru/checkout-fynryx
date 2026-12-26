/**
 * Live checks for the Sarvam-native input paths added on 26 Dec 2026:
 *  - Dictate: "speak your stay" (structured dates from Telugu and Hindi speech)
 *  - Dictate: operator voice reply → classified like a written reply
 *  - Clef: document triage (kind + legibility)
 * Run: RUN_LIVE=1 npx vitest run tests/voice-inputs-live.test.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { hasSarvamKey, newTracker } from '@/lib/sarvam/client';
import { parseStayFromAudio } from '@/lib/session/stay-voice';
import { triageDocumentImage } from '@/lib/pipeline/triage';
import { createSession, deleteSession } from '@/lib/session/service';
import { submitOperatorReply } from '@/lib/session/operator';
import { KEYS, getStore } from '@/lib/store';
import type { OperatorRequest } from '@/lib/engine/types';

const LIVE = process.env.RUN_LIVE === '1' && hasSarvamKey();
const d = LIVE ? describe : describe.skip;
const fx = (f: string) => path.resolve('fixtures/sample', f);

d('Sarvam Dictate + Clef', () => {
  const created: string[] = [];
  afterAll(async () => {
    for (const id of created) await deleteSession(id);
  });

  it('Dictate turns a spoken Telugu stay into validated dates', async () => {
    const tracker = newTracker();
    const res = await parseStayFromAudio({
      buffer: fs.readFileSync(fx('stay-voice-te.wav')),
      filename: 'stay-voice-te.wav',
      mime: 'audio/wav',
      tracker,
    });
    console.log('STAY TE:', JSON.stringify(res));
    console.log('CALLS:', JSON.stringify(tracker.calls.map((c) => ({ service: c.service, latencyMs: c.latencyMs, est: c.estCostInr, usage: c.usage }))));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.checkIn).toBe('2027-01-01');
      expect(res.checkOut).toBe('2027-05-01');
      expect(res.city?.toLowerCase()).toContain('hyderabad');
      expect(res.transcript.length).toBeGreaterThan(10);
    }
  });

  it('Dictate works for Hindi speech too', async () => {
    const res = await parseStayFromAudio({
      buffer: fs.readFileSync(fx('stay-voice-hi.wav')),
      filename: 'stay-voice-hi.wav',
      mime: 'audio/wav',
    });
    console.log('STAY HI:', JSON.stringify(res));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.checkIn).toBe('2027-02-01');
      expect(res.checkOut).toBe('2027-06-01');
    }
  });

  it('Clef classifies document images and estimates legibility', async () => {
    const tracker = newTracker();
    const agreement = await triageDocumentImage({ buffer: fs.readFileSync(fx('agreement-A.png')), mime: 'image/png', tracker });
    const revised = await triageDocumentImage({ buffer: fs.readFileSync(fx('revised-offer-A.png')), mime: 'image/png', tracker });
    const blurry = await triageDocumentImage({ buffer: fs.readFileSync(path.resolve('fixtures/adversarial/blurry-terms.png')), mime: 'image/png', tracker });
    console.log('CLEF agreement:', JSON.stringify(agreement));
    console.log('CLEF revised:', JSON.stringify(revised));
    console.log('CLEF blurry:', JSON.stringify(blurry));
    console.log('CLEF calls:', JSON.stringify(tracker.calls.map((c) => ({ service: c.service, latencyMs: c.latencyMs, est: c.estCostInr }))));
    expect(agreement?.docKind).toBe('original_agreement');
    expect(agreement?.docKindProb).toBeGreaterThan(0.7);
    expect(agreement?.legibleProb).toBeGreaterThan(0.7);
    expect(revised?.docKind).toBe('revised_offer');
    expect(revised?.docKindProb).toBeGreaterThan(0.5);
    // A heavily blurred photo must not look legible to Clef.
    expect(blurry?.legibleProb).not.toBeNull();
    expect(blurry!.legibleProb!).toBeLessThan(0.5);
  });

  it('an operator voice reply is transcribed by Dictate and classified like a written reply', async () => {
    const s = await createSession({ stay: { checkIn: '2027-01-01', checkOut: '2027-05-01' }, offers: { A: { name: 'Voice PG' }, B: { name: 'Other PG' } } });
    created.push(s.id);
    const token = 'tok_' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    const req: OperatorRequest = {
      id: 'req_voice',
      token,
      offerId: 'A',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'open',
      questionEnglish: 'How much of my ₹10,000 deposit will you deduct in total?',
      questionLocal: 'నా ₹10,000 డిపాజిట్‌లో ఎంత కట్ చేస్తారు?',
      questionLanguage: 'te-IN',
      askedForStay: { checkIn: '2027-01-01', checkOut: '2027-05-01' },
      stayMonths: 4,
      offerName: 'Voice PG',
      replyIds: [],
    };
    const { mutateSession } = await import('@/lib/session/service');
    await mutateSession(s.id, (sess) => {
      sess.operatorRequests.push(req);
    });
    await getStore().putJSON(KEYS.operator(token), { requestId: req.id, sessionId: s.id, offerId: 'A', expiresAt: req.expiresAt, createdAt: req.createdAt });

    const res = await submitOperatorReply({
      channel: 'operator_link',
      token,
      audio: { buffer: fs.readFileSync(fx('operator-reply-voice.wav')), filename: 'operator-reply-voice.wav', mime: 'audio/wav' },
      idempotencyKey: 'voice-1',
    });
    console.log('VOICE REPLY:', JSON.stringify({ kind: res.reply.kind, text: res.reply.text, translation: res.reply.textTranslation, amount: res.reply.deductionAmountPaise, expl: res.reply.kindExplanation }));
    expect(res.reply.kind).toBe('specific_claim');
    expect(res.reply.deductionAmountPaise).toBe(250000);
  });
});
