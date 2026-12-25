import { chromium } from 'playwright';
import fs from 'node:fs';
const [,, prefix, w='1440', h='1000', mobile='0'] = process.argv;
const base = process.env.BASE_URL || 'http://localhost:3000';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1, isMobile: mobile === '1', hasTouch: mobile === '1' });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
await page.goto(base, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
await page.waitForURL(/\/c\/ses_/, { timeout: 120000 });
await page.waitForSelector('#verdict-title', { timeout: 60000 });
await page.waitForTimeout(4500);
const url = page.url();
fs.writeFileSync(`scripts/tmp/${prefix}-url.txt`, url);
await ctx.storageState({ path: `scripts/tmp/${prefix}-state.json` });
const total = await page.evaluate(() => document.body.scrollHeight);
let i = 0;
for (let y = 0; y < total && i < 14; y += Number(h)) {
  await page.evaluate((yy) => window.scrollTo(0, yy), y);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `scripts/tmp/${prefix}-${i}.png` });
  i++;
}
console.log('URL', url, 'sections', i, 'height', total, 'errors', JSON.stringify(errors.slice(0, 6)));
await browser.close();
