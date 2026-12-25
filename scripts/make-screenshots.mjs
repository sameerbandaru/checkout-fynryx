/**
 * Captures clean screenshots of the current UI for docs and updates.
 * Usage: node scripts/make-screenshots.mjs   (dev server or BASE_URL must be running)
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base = process.env.BASE_URL || 'http://localhost:3000';
const out = path.resolve('docs/screenshots');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

await page.goto(base, { waitUntil: 'networkidle' });
await page.screenshot({ path: path.join(out, '00-landing.png'), fullPage: false });

await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
await page.waitForURL(/\/c\/ses_/, { timeout: 120000 });
await page.waitForSelector('#verdict-title', { timeout: 60000 });
await page.waitForFunction(() => {
  const el = document.querySelector('#question p.font-telugu');
  return !!el && el.textContent.length > 30;
}, null, { timeout: 60000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(out, '01-verdict.png') });

// Voice evidence drawer (play the claim so the phrase highlights).
await page.locator('button:has-text("Full deposit returned whenever you leave")').first().click();
await page.waitForSelector('[role="dialog"]');
await page.waitForTimeout(700);
await page.getByRole('button', { name: /Play claim/ }).click();
await page.waitForTimeout(1400);
await page.screenshot({ path: path.join(out, '02-voice-evidence.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// Document evidence drawer.
await page.locator('button:has-text("Entire deposit forfeited if you leave before 6 months")').first().click();
await page.waitForSelector('[role="dialog"]');
await page.waitForTimeout(1600);
await page.screenshot({ path: path.join(out, '03-clause-evidence.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// Departure at 6 months (the ₹2,000 drop).
await page.locator('#departure button[aria-pressed]').filter({ hasText: /^6$/ }).click();
await page.waitForTimeout(800);
await page.evaluate(() => document.getElementById('departure')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(out, '04-departure-six-months.png') });
await page.locator('#departure button[aria-pressed]').filter({ hasText: /^4$/ }).click();
await page.waitForTimeout(500);

// Question + threshold lab.
await page.evaluate(() => document.getElementById('question')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(out, '05-question-and-threshold.png') });

// Operator view in a second context.
await page.getByRole('button', { name: /Create operator link/ }).click();
await page.waitForSelector('text=Link ready for', { timeout: 30000 });
await page.waitForTimeout(1000);
await page.screenshot({ path: path.join(out, '06-operator-link.png') });
const link = await page.locator('div[title]').filter({ hasText: '/o/' }).first().getAttribute('title');
const opCtx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
const op = await opCtx.newPage();
await op.goto(link, { waitUntil: 'networkidle' });
await op.waitForSelector('text=The question');
await op.waitForTimeout(500);
await op.screenshot({ path: path.join(out, '07-operator-view.png') });
await opCtx.close();

// Mobile verdict.
const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
const mob = await mobCtx.newPage();
await mob.goto(page.url(), { waitUntil: 'networkidle' });
await mob.waitForSelector('#verdict-title');
await mob.waitForTimeout(3500);
await mob.screenshot({ path: path.join(out, '08-mobile-verdict.png') });
await mobCtx.close();

await browser.close();
console.log('screenshots written to', out);
