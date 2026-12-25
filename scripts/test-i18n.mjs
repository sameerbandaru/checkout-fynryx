/**
 * Verifies the Telugu and Hindi UI end-to-end in a real browser.
 * Usage: node scripts/test-i18n.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base = process.env.BASE_URL || 'http://localhost:3000';
const out = path.resolve('docs/screenshots');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200));
});
page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 200)));

const hasTelugu = (s) => /[ఀ-౿]/.test(s);
const hasHindi = (s) => /[ऀ-ॿ]/.test(s);

await page.goto(base, { waitUntil: 'networkidle' });
// switch landing to Telugu
await page.locator('header select').first().selectOption('te');
await page.waitForTimeout(400);
const h1te = await page.locator('h1').innerText();
console.log('landing te h1:', h1te.replace(/\n/g, ' ').slice(0, 80), '| telugu:', hasTelugu(h1te));
await page.screenshot({ path: path.join(out, '09-landing-telugu.png') });

// open sample (primary CTA)
await page.locator('button.bg-exit').first().click();
await page.waitForURL(/\/c\/ses_/, { timeout: 120000 });
await page.waitForSelector('#verdict-title', { timeout: 60000 });
await page.waitForFunction(() => {
  const el = document.querySelector('#question p.font-telugu');
  return !!el && el.textContent.length > 30;
}, null, { timeout: 60000 });
await page.waitForTimeout(1500);
const verdictTe = await page.locator('section[aria-labelledby="verdict-title"]').innerText();
console.log('verdict te title:', await page.locator('#verdict-title').innerText());
console.log('verdict te has telugu:', hasTelugu(verdictTe), '| has ₹2,800:', verdictTe.includes('₹2,800'));
const offersTe = await page.locator('#offers').innerText();
console.log('offers te sample:', offersTe.slice(0, 260).replace(/\n/g, ' | '));
console.log('offers te has telugu:', hasTelugu(offersTe));
const depTe = await page.locator('#departure').innerText();
console.log('departure te has telugu:', hasTelugu(depTe), '| sample:', depTe.slice(0, 200).replace(/\n/g, ' | '));
await page.screenshot({ path: path.join(out, '10-verdict-telugu.png') });

// preview at 6 months in Telugu
await page.locator('#departure button[aria-pressed]').filter({ hasText: /^6$/ }).click();
await page.waitForTimeout(700);
const v6 = await page.locator('#verdict-title').innerText();
console.log('preview 6mo te title:', v6, '| telugu:', hasTelugu(v6), '| ₹4,200:', v6.includes('₹4,200'));
const dep6 = await page.locator('#departure').innerText();
console.log('departure 6mo te step contains telugu+₹2,000:', hasTelugu(dep6) && dep6.includes('₹2,000'));
await page.evaluate(() => document.getElementById('departure')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(out, '11-departure-telugu.png') });
await page.locator('#departure button[aria-pressed]').filter({ hasText: /^4$/ }).click();
await page.waitForTimeout(500);

// open the voice evidence drawer in Telugu
await page.locator('#offers button').filter({ hasText: /వాయిస్|మాట|పూర్తి డిపాజిట్|Full deposit/ }).first().click().catch(() => undefined);
await page.waitForTimeout(1200);
const dialogText = await page.locator('[role="dialog"]').innerText().catch(() => '');
console.log('drawer te has telugu:', hasTelugu(dialogText), '| sample:', dialogText.slice(0, 220).replace(/\n/g, ' | '));
await page.screenshot({ path: path.join(out, '12-evidence-telugu.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// question section in Telugu
await page.evaluate(() => document.getElementById('question')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(500);
const qTe = await page.locator('#question').innerText();
console.log('question te has telugu:', hasTelugu(qTe), '| sample:', qTe.slice(0, 240).replace(/\n/g, ' | '));
await page.screenshot({ path: path.join(out, '13-question-telugu.png') });

// switch to Hindi via header select
await page.locator('header select').first().selectOption('hi');
await page.waitForTimeout(3500);
const verdictHi = await page.locator('#verdict-title').innerText();
console.log('verdict hi title:', verdictHi, '| hindi:', hasHindi(verdictHi));
const offersHi = await page.locator('#offers').innerText();
console.log('offers hi has hindi:', hasHindi(offersHi), '| sample:', offersHi.slice(0, 220).replace(/\n/g, ' | '));
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(out, '14-verdict-hindi.png') });

// API check: localized view for te
const sid = page.url().split('/c/')[1];
const apiTe = await page.evaluate(async (id) => {
  const r = await fetch(`/api/sessions/${id}?lang=te-IN`);
  const j = await r.json();
  return {
    summary: j.comparison.summary,
    claimLabels: j.session.claims.slice(0, 3).map((c) => c.label),
    finding: j.session.findings[0]?.explanation,
    history0: j.session.history[0]?.summary,
  };
}, sid);
console.log('API te summary:', apiTe.summary);
console.log('API te claim labels:', JSON.stringify(apiTe.claimLabels));
console.log('API te finding:', apiTe.finding);
console.log('API te history:', apiTe.history0);

console.log('ERRORS:', JSON.stringify(errors.slice(0, 8)));
await browser.close();
