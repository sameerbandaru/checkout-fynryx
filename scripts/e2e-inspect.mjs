import { chromium } from 'playwright';
const base = process.env.BASE_URL || 'http://localhost:3000';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 250)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 250)));
await page.goto(base, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
await page.waitForURL(/\/c\/ses_/, { timeout: 120000 });
await page.waitForSelector('#verdict-title', { timeout: 60000 });
await page.waitForTimeout(5000);

// 1. Open the promise claim in offers panel
await page.locator('button:has-text("Full deposit returned whenever you leave")').first().click();
await page.waitForTimeout(1200);
await page.screenshot({ path: 'scripts/tmp/drawer-voice.png' });
console.log('drawer-voice title:', await page.locator('[role="dialog"] h2').first().innerText().catch(() => 'n/a'));
// play claim button
const playClaim = page.getByRole('button', { name: /Play claim/ });
console.log('play claim visible:', await playClaim.isVisible().catch(() => false));
if (await playClaim.isVisible().catch(() => false)) { await playClaim.click(); await page.waitForTimeout(1800); }
await page.screenshot({ path: 'scripts/tmp/drawer-voice-playing.png' });
await page.getByRole('button', { name: /^Close$/ }).click();
await page.waitForTimeout(500);

// 2. Open the written clause
await page.locator('button:has-text("Entire deposit forfeited if you leave before 6 months")').first().click();
await page.waitForTimeout(1800);
await page.screenshot({ path: 'scripts/tmp/drawer-doc.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// 3. Departure month 6
await page.locator('#departure button:has-text("6")').first().click();
await page.waitForTimeout(800);
await page.evaluate(() => document.getElementById('departure')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(500);
await page.screenshot({ path: 'scripts/tmp/departure-6mo.png' });
console.log('ERRORS:', JSON.stringify(errors.slice(0, 8)));
await browser.close();
