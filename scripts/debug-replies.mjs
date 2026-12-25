import { chromium } from 'playwright';
const base = 'http://localhost:3000';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 300)); });
await page.goto(base, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
await page.waitForURL(/\/c\/ses_/);
await page.waitForSelector('#verdict-title');
await page.waitForTimeout(4000);
const sid = page.url().split('/c/')[1];
// create operator link via API from the page context
const linkRes = await page.evaluate(async (id) => {
  const r = await fetch(`/api/sessions/${id}/operator-requests`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: 'A', language: 'te-IN' }) });
  return r.json();
}, sid);
console.log('link', linkRes.url);
const token = linkRes.url.split('/o/')[1];
// operator replies via direct API
const opRes = await page.evaluate(async (url) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: "Don't worry, we'll adjust.", idempotencyKey: 'dbg1' }) });
  return { status: r.status, body: await r.text() };
}, `/api/operator/${token}`);
console.log('op', JSON.stringify(opRes));
// fetch session view from page context
const view = await page.evaluate(async (id) => {
  const r = await fetch(`/api/sessions/${id}`, { cache: 'no-store' });
  const j = await r.json();
  return { replies: j.replies?.length, replyKinds: j.replies?.map(x => x.kind), version: j.session?.version, keys: Object.keys(j) };
}, sid);
console.log('view', JSON.stringify(view));
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#verdict-title');
await page.waitForTimeout(5000);
const text = await page.locator('body').innerText();
console.log('has Replies heading:', text.includes('Replies from operators'), 'has Vague reply:', text.includes('Vague reply'));
console.log(text.slice(text.indexOf('REPLIES') > 0 ? text.indexOf('REPLIES') - 50 : 0, 200).slice(0, 400));
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(500);
await page.screenshot({ path: 'scripts/tmp/debug-replies-bottom.png' });
await browser.close();
