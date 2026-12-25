import { chromium } from 'playwright';
const [,, url, prefix, w='1440', h='1000'] = process.argv;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForSelector('#verdict-title', { timeout: 30000 });
await page.waitForTimeout(3500);
const total = await page.evaluate(() => document.body.scrollHeight);
let i = 0;
for (let y = 0; y < total && i < 12; y += Number(h)) {
  await page.evaluate((yy) => window.scrollTo(0, yy), y);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${prefix}-${i}.png` });
  i++;
}
console.log('sections', i, 'height', total, 'errors', JSON.stringify(errors.slice(0, 5)));
await browser.close();
