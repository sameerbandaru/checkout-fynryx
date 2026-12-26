import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const fx = (f: string) => path.resolve('fixtures/sample', f);

test.describe('voice inputs and Clef triage', () => {
  test('"Speak your stay" parses a spoken Telugu stay into dates via Dictate', async ({ request }) => {
    const res = await request.post('/api/parse-stay', {
      multipart: { file: { name: 'stay-voice-te.wav', mimeType: 'audio/wav', buffer: fs.readFileSync(fx('stay-voice-te.wav')) } },
    });
    expect(res.status()).toBe(200);
    const j = await res.json();
    expect(j.ok).toBe(true);
    expect(j.checkIn).toBe('2027-01-01');
    expect(j.checkOut).toBe('2027-05-01');
    expect(j.transcript.length).toBeGreaterThan(10);
  });

  test('the landing form offers voice input', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Start with my own stay/ }).click();
    await expect(page.getByRole('button', { name: /Speak your dates/ })).toBeVisible();
  });

  test('a document upload gets Clef triage (kind + legibility) and the evidence card shows it', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
    await page.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(page.locator('#verdict-title')).toContainText('No winner yet', { timeout: 60_000 });
    const sessionId = page.url().split('/c/')[1];

    // Upload the revised offer image to PG A as an ordinary document: Document AI + Clef triage run.
    const upload = await ctx.request.post(`/api/sessions/${sessionId}/evidence`, {
      multipart: {
        offerId: 'A',
        kind: 'document',
        file: { name: 'revised-offer-A.png', mimeType: 'image/png', buffer: fs.readFileSync(fx('revised-offer-A.png')) },
        title: 'Revised offer (triage test)',
      },
    });
    expect(upload.status()).toBe(201);
    const body = await upload.json();
    const ev = body.view.session.evidence.find((e: { title: string }) => e.title === 'Revised offer (triage test)');
    expect(ev.triage).toBeTruthy();
    expect(ev.triage.docKind).toBe('revised_offer');
    expect(ev.triage.docKindProb).toBeGreaterThan(0.5);
    expect(ev.triage.legibleProb).toBeGreaterThan(0.5);
    // Clef saw a revised offer even though it was uploaded as an ordinary document → a revision exists.
    expect(body.view.session.revisions.length).toBeGreaterThan(0);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#verdict-title');
    await expect(page.locator('#evidence')).toContainText(/Clef: revised offer/i, { timeout: 20_000 });
    await ctx.close();
  });

  test('operator can reply by voice; Dictate transcribes and the reply is classified', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
    await page.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(page.locator('#verdict-title')).toContainText('No winner yet', { timeout: 60_000 });
    const sessionId = page.url().split('/c/')[1];

    const created = await (await ctx.request.post(`/api/sessions/${sessionId}/operator-requests`, { data: { offerId: 'A', language: 'te-IN' } })).json();
    const token = created.url.split('/o/')[1];

    // Operator page (Telugu) shows the voice reply card.
    const opCtx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
    const op = await opCtx.newPage();
    await op.goto(`/o/${token}`);
    await expect(op.getByTestId('operator-voice-start')).toBeVisible({ timeout: 30_000 });

    // Submit a voice reply through the same endpoint the recorder uses.
    const res = await opCtx.request.post(`/api/operator/${token}`, {
      multipart: {
        audio: { name: 'operator-reply-voice.wav', mimeType: 'audio/wav', buffer: fs.readFileSync(fx('operator-reply-voice.wav')) },
        idempotencyKey: 'e2e-voice-reply',
      },
    });
    expect(res.status()).toBe(200);
    const j = await res.json();
    expect(j.kind).toBe('specific_claim');

    const view = await (await ctx.request.get(`/api/sessions/${sessionId}`)).json();
    const reply = view.replies[view.replies.length - 1];
    expect(reply.kind).toBe('specific_claim');
    expect(reply.deductionAmountPaise).toBe(250000);
    expect(view.session.claims.some((c: { basis: string; term: string }) => c.basis === 'message' && c.term === 'early_exit_deduction')).toBe(true);
    await opCtx.close();
    await ctx.close();
  });
});
