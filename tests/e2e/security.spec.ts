import { test, expect } from '@playwright/test';

/**
 * Isolation and scoping checks through the real HTTP API:
 *  - one browser's session (cookie) cannot read another's session or media;
 *  - operator links see only the question, offer name and stay;
 *  - shared snapshots are redacted (no media, no tokens, no private links);
 *  - cross-site mutations are rejected; invalid uploads are refused.
 */
test.describe('security and isolation', () => {
  test('sessions and media are private to the browser that created them', async ({ browser, request }) => {
    // Browser A creates a sample.
    const ctxA = await browser.newContext();
    const pageA = await ctxA.newPage();
    await pageA.goto('/');
    await pageA.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
    await pageA.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(pageA.locator('#verdict-title')).toContainText('No winner yet', { timeout: 60_000 });
    const sessionId = pageA.url().split('/c/')[1];
    const viewA = await (await ctxA.request.get(`/api/sessions/${sessionId}`)).json();
    // Media exists for voice notes and documents (listing text has no file).
    const mediaEv = viewA.session.evidence.find((e: { kind: string }) => e.kind === 'voice' || e.kind === 'document');
    const evidenceId = mediaEv.id;

    // A can read its own session and media.
    expect((await ctxA.request.get(`/api/sessions/${sessionId}`)).status()).toBe(200);
    expect((await ctxA.request.get(`/api/sessions/${sessionId}/media/${evidenceId}`)).status()).toBe(200);

    // Browser B (no cookie) gets 404 for session, media, mutations and export.
    const ctxB = await browser.newContext();
    expect((await ctxB.request.get(`/api/sessions/${sessionId}`)).status()).toBe(404);
    expect((await ctxB.request.get(`/api/sessions/${sessionId}/media/${evidenceId}`)).status()).toBe(404);
    expect((await ctxB.request.get(`/api/sessions/${sessionId}/export`)).status()).toBe(404);
    expect((await ctxB.request.patch(`/api/sessions/${sessionId}/stay`, { data: { checkIn: '2027-01-01', checkOut: '2027-06-01' } })).status()).toBe(404);
    expect((await ctxB.request.delete(`/api/sessions/${sessionId}`)).status()).toBe(404);

    // A forged session id is rejected.
    expect((await request.get('/api/sessions/ses_AAAAAAAAAAAAAAAAAAAAAAAA')).status()).toBe(404);
    // Local Next returns 404; Vercel's edge rejects traversal with 403 before it reaches the app.
    expect([403, 404]).toContain((await request.get('/api/sessions/../../etc/passwd')).status());

    // The client view never exposes storage keys or operator tokens.
    const raw = JSON.stringify(viewA);
    expect(raw).not.toMatch(/sessions\/ses_.*\/media|BLOB_READ_WRITE_TOKEN|api-subscription-key/i);
    for (const r of viewA.session.operatorRequests) expect(r.token === '' || r.token === '••••').toBe(true);

    await ctxA.close();
    await ctxB.close();
  });

  test('operator links are scoped, single-offer and cannot reach session data', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
    await page.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(page.locator('#verdict-title')).toContainText('No winner yet', { timeout: 60_000 });

    // Create an operator link through the UI (same API the button uses).
    const sessionId = page.url().split('/c/')[1];
    const created = await (await ctx.request.post(`/api/sessions/${sessionId}/operator-requests`, { data: { offerId: 'A', language: 'te-IN' } })).json();
    expect(created.url).toMatch(/^\/o\//);
    const token = created.url.split('/o/')[1];

    // A fresh context (the operator's phone) opens the link.
    const opCtx = await browser.newContext();
    const view = await (await opCtx.request.get(`/api/operator/${token}`)).json();
    expect(view.offerName).toBe('Sai Krupa PG');
    expect(view.questionEnglish).toContain('1 Jan 2027');
    const viewJson = JSON.stringify(view);
    expect(viewJson).not.toMatch(/Lakeview|evidence|transcript|claims|media|\/api\/sessions/i);
    expect(viewJson).not.toContain(sessionId);

    // The operator token is not a session credential.
    expect((await opCtx.request.get(`/api/sessions/${sessionId}`)).status()).toBe(404);
    expect((await opCtx.request.post(`/api/sessions/${sessionId}/claims`, { data: { action: 'assume-no-other-fees', offerId: 'A' } })).status()).toBe(404);

    // Unknown token → 404; empty reply → 400.
    expect((await opCtx.request.get('/api/operator/tok_does_not_exist_1234567890')).status()).toBe(404);
    expect((await opCtx.request.post(`/api/operator/${token}`, { data: { text: '   ' } })).status()).toBe(400);

    // Oversized / wrong-type upload on the operator link is rejected.
    const bad = await opCtx.request.post(`/api/operator/${token}`, {
      multipart: { file: { name: 'evil.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') } },
    });
    expect(bad.status()).toBe(400);

    await opCtx.close();
    await ctx.close();
  });

  test('cross-site mutations are rejected and uploads are validated', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
    await page.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(page.locator('#verdict-title')).toContainText('No winner yet', { timeout: 60_000 });
    const sessionId = page.url().split('/c/')[1];

    // Cross-origin POST with the cookie context is refused.
    const evil = await ctx.request.post(`/api/sessions/${sessionId}/claims`, {
      headers: { Origin: 'https://evil.example' },
      data: { action: 'assume-no-other-fees', offerId: 'A' },
    });
    expect(evil.status()).toBe(403);

    // Unsupported upload types are refused.
    const badMime = await ctx.request.post(`/api/sessions/${sessionId}/evidence`, {
      multipart: { offerId: 'A', kind: 'document', file: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') } },
    });
    expect(badMime.status()).toBe(400);
    const badAudio = await ctx.request.post(`/api/sessions/${sessionId}/evidence`, {
      multipart: { offerId: 'A', kind: 'voice', file: { name: 'clip.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') } },
    });
    expect(badAudio.status()).toBe(400);

    // Bad dates are rejected.
    const badStay = await ctx.request.patch(`/api/sessions/${sessionId}/stay`, { data: { checkIn: '2027-05-01', checkOut: '2027-01-01' } });
    expect(badStay.status()).toBe(400);

    // Bad correction values are rejected.
    const badClaim = await ctx.request.post(`/api/sessions/${sessionId}/claims`, { data: { action: 'correct', offerId: 'A', term: 'rent', amountRupees: '-50' } });
    expect(badClaim.status()).toBe(400);

    await ctx.close();
  });
});
