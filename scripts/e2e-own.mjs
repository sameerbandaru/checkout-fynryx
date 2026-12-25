/**
 * Tests the "bring your own evidence" flow end-to-end: create a session, add listing text,
 * voice note, agreement images via the UI, correct a term, edit the stay, add a manual reply, delete.
 */
import { chromium } from 'playwright';
import path from 'node:path';

const base = process.env.BASE_URL || 'http://localhost:3000';
const fx = (f) => path.resolve('fixtures/sample', f);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 220)); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 220)));
page.on('dialog', (d) => d.accept());
const log = (...a) => console.log(...a);

await page.goto(base, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Start with my own stay/ }).click();
await page.locator('#ci').fill('2027-02-01');
await page.locator('#co').fill('2027-06-01');
await page.locator('#na').fill('Test PG One');
await page.locator('#nb').fill('Test PG Two');
await page.getByRole('button', { name: /Start comparison/ }).click();
await page.waitForURL(/\/c\/ses_/, { timeout: 30000 });
await page.waitForSelector('text=Bring the evidence together');
await page.waitForTimeout?.(100);
log('created own session:', page.url());
await page.screenshot({ path: 'scripts/tmp/own-01-empty.png' });

// 1. Paste listing A
await page.getByRole('button', { name: /Paste a listing/ }).click();
await page.waitForSelector('[role="dialog"]');
await page.locator('#listing-text').fill(await (await import('node:fs/promises')).readFile(fx('listing-A.txt'), 'utf8'));
await page.locator('#listing-title').fill('PG One listing');
await page.getByRole('button', { name: /Read this listing/ }).click();
await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 60000 });
await page.waitForTimeout(800);
log('listing A added; verdict:', await page.locator('#verdict-title').innerText());

// 2. Add agreement B
await page.getByRole('button', { name: /Add for PG B/ }).first().click();
await page.waitForSelector('[role="dialog"]');
await page.getByRole('tab', { name: /Agreement photo/ }).click();
await page.locator('#doc-file').setInputFiles(fx('agreement-B.png'));
await page.locator('#doc-title').fill('PG Two terms');
await page.getByRole('button', { name: /Read this document/ }).click();
await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 90000 });
await page.waitForTimeout(600);
log('doc B added');

// 3. Add voice A
await page.getByRole('button', { name: /Add for PG A/ }).first().click();
await page.waitForSelector('[role="dialog"]');
await page.getByRole('tab', { name: /Voice note/ }).click();
await page.locator('#voice-file').setInputFiles(fx('voice-note-A.wav'));
await page.getByRole('button', { name: /Transcribe & extract terms/ }).click();
await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 90000 });
await page.waitForTimeout(600);
log('voice A added');

// 4. Add agreement A
await page.getByRole('button', { name: /Add for PG A/ }).first().click();
await page.waitForSelector('[role="dialog"]');
await page.getByRole('tab', { name: /Agreement photo/ }).click();
await page.locator('#doc-file').setInputFiles(fx('agreement-A.png'));
await page.getByRole('button', { name: /Read this document/ }).click();
await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 90000 });
await page.waitForTimeout(1200);
const v1 = await page.locator('#verdict-title').innerText();
log('verdict after evidence:', v1);
if (!/No winner yet/.test(v1)) throw new Error('Expected unresolved');
const body1 = await page.locator('body').innerText();
if (!/₹2,800/.test(body1)) throw new Error('Expected ₹2,800 threshold');
await page.screenshot({ path: 'scripts/tmp/own-02-compare.png', fullPage: false });

// 5. Correct rent for PG A via drawer
await page.locator('button:has-text("₹8,000 per month")').first().click();
await page.waitForSelector('[role="dialog"]');
await page.getByRole('button', { name: /Correct this term/ }).click();
await page.waitForTimeout(400);
await page.locator('#amt').fill('8500');
await page.locator('#note').fill('Operator confirmed on call');
await page.getByRole('button', { name: /Save correction/ }).click();
await page.waitForTimeout(2500);
const v2 = await page.locator('#verdict-title').innerText();
const body2 = await page.locator('body').innerText();
log('verdict after correction:', v2);
if (!/No winner yet/.test(v2)) throw new Error('Expected unresolved after correction');
if (!/₹800/.test(body2)) throw new Error('Expected new threshold ₹800 after rent correction');
await page.screenshot({ path: 'scripts/tmp/own-03-corrected.png' });

// 6. Revert via drawer
await page.locator('button:has-text("₹8,500 per month")').first().click();
await page.waitForSelector('[role="dialog"]');
await page.getByRole('button', { name: /Revert to evidence/ }).click();
await page.waitForTimeout(2000);
await page.keyboard.press('Escape');
const body3 = await page.locator('body').innerText();
if (!/₹2,800/.test(body3)) throw new Error('Expected threshold back to ₹2,800 after revert');
log('revert OK');

// 7. Stay editor → 6 months → A wins
await page.getByRole('button', { name: /1 Feb 2027 → 1 Jun 2027/ }).click();
await page.waitForSelector?.('[role="dialog"]');
await page.locator('#stay-co').fill('2027-08-01');
await page.getByRole('button', { name: /Save stay/ }).click();
await page.waitForSelector('button:has-text("1 Feb 2027 → 1 Aug 2027")', { timeout: 30000 });
await page.waitForTimeout(1000);
const v3 = await page.locator('#verdict-title').innerText();
log('verdict at 6 months:', v3);
if (!/Test PG One costs less/.test(v3)) throw new Error('Expected Test PG One to win at 6 months');
// back to 4 months
await page.getByRole('button', { name: /1 Feb 2027 → 1 Aug 2027/ }).click();
await page.locator('#stay-co').fill('2027-06-01');
await page.getByRole('button', { name: /Save stay/ }).click();
await page.waitForSelector('button:has-text("1 Feb 2027 → 1 Jun 2027")', { timeout: 30000 });
await page.waitForTimeout(1000);

// 8. Manual reply
await page.evaluate(() => document.getElementById('question')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(500);
await page.getByRole('button', { name: /They replied another way/ }).click();
await page.locator('textarea[placeholder*="₹2,500"]').fill('₹3,000 will be deducted from the deposit.');
await page.getByRole('button', { name: /Read this reply/ }).click();
await page.waitForTimeout(3000);
const body4 = await page.locator('body').innerText();
if (!/Claim · ₹3,000/i.test(body4)) throw new Error('Expected specific claim reply card');
if (!/Test PG Two costs less by ₹200|by ₹200/.test(body4)) throw new Error('Expected B by ₹200 scenario from ₹3,000 message');
log('manual reply OK');
await page.evaluate(() => document.getElementById('question')?.scrollIntoView({ block: 'end' }));
await page.waitForTimeout(400);
await page.screenshot({ path: 'scripts/tmp/own-04-manual-reply.png' });

// 9. Delete
await page.getByRole('button', { name: /Delete everything/ }).click();
await page.waitForURL(base + '/', { timeout: 20000 });
log('deleted, back at landing');
log('ERRORS:', JSON.stringify(errors.slice(0, 10)));
await browser.close();
log('DONE');
