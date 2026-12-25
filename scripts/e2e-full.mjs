/**
 * Full journey test against the running dev server: sample → inspect evidence → departure →
 * operator link → vague reply → follow-up → revised written offer → verdict change → export/share.
 * Usage: node scripts/e2e-full.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const base = process.env.BASE_URL || 'http://localhost:3000';
const browser = await chromium.launch();
const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await studentCtx.newPage();
const errors = [];
const watch = (p, label) => {
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${label}] ${m.text().slice(0, 220)}`);
  });
  p.on('pageerror', (e) => errors.push(`[${label}] PAGEERROR ${String(e).slice(0, 220)}`));
};
watch(page, 'student');

const log = (...a) => console.log(...a);

async function waitQuestion(p) {
  await p.waitForFunction(() => {
    const el = document.querySelector('#question p.font-telugu');
    return !!el && el.textContent.length > 30;
  }, null, { timeout: 45000 });
}


await page.goto(base, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
await page.waitForURL(/\/c\/ses_/, { timeout: 120000 });
await page.waitForSelector('#verdict-title', { timeout: 60000 });
const sessionUrl = page.url();
log('session:', sessionUrl);
try {
  await page.waitForFunction(() => {
    const el = document.querySelector('#question p.font-telugu');
    return !!el && el.textContent.length > 30;
  }, null, { timeout: 45000 });
} catch (e) {
  console.log('QUESTION NOT READY. #question text:', (await page.locator('#question').innerText().catch(() => 'none')).slice(0, 800));
  await page.screenshot({ path: 'scripts/tmp/debug-question-timeout.png' });
  throw e;
}
await page.waitForTimeout(800);

const verdict1 = await page.locator('#verdict-title').innerText();
log('verdict1:', verdict1);
if (!/No winner yet/.test(verdict1)) throw new Error('Expected unresolved verdict');
await page.screenshot({ path: 'scripts/tmp/full-01-verdict.png' });

// --- Evidence drawer: voice ---
await page.locator('button:has-text("Full deposit returned whenever you leave")').first().click();
await page.waitForSelector('[role="dialog"]');
await page.waitForTimeout(900);
await page.screenshot({ path: 'scripts/tmp/full-02-voice.png' });
const playClaim = page.getByRole('button', { name: /Play claim/ });
if (!(await playClaim.isVisible())) throw new Error('Play claim button missing');
await playClaim.click();
await page.waitForTimeout(1500);
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

// --- Evidence drawer: document ---
await page.locator('button:has-text("Entire deposit forfeited if you leave before 6 months")').first().click();
await page.waitForSelector('[role="dialog"]');
await page.waitForTimeout(1500);
await page.screenshot({ path: 'scripts/tmp/full-03-doc.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

// --- Departure: 6 months ---
await page.locator('#departure button[aria-pressed]').filter({ hasText: /^6$/ }).click();
await page.waitForTimeout(700);
const verdict6 = await page.locator('#verdict-title').innerText();
log('verdict at 6 months (preview):', verdict6);
if (!/Sai Krupa PG costs less/.test(verdict6)) throw new Error('Expected A to win at 6 months');
await page.evaluate(() => document.getElementById('departure')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(400);
await page.screenshot({ path: 'scripts/tmp/full-04-departure-6.png' });
// back to 4 months
await page.locator('#departure button[aria-pressed]').filter({ hasText: /^4$/ }).click();
await page.waitForTimeout(500);
if (!/No winner yet/.test(await page.locator('#verdict-title').innerText())) throw new Error('Expected unresolved back at 4 months');

// --- Threshold lab ---
const lab = page.locator('section[aria-labelledby="lab-title"]');
await lab.getByRole('button', { name: '₹2,800', exact: true }).click();
await page.waitForTimeout(300);
const labText = await lab.innerText();
if (!/Exact tie/.test(labText)) throw new Error('Expected tie at ₹2,800 in lab: ' + labText.slice(0, 200));
await lab.getByRole('button', { name: '₹2,500', exact: true }).click();
await page.waitForTimeout(300);
const labText2 = await lab.innerText();
if (!/by ₹300/.test(labText2)) throw new Error('Expected A by 300 at ₹2,500 in lab');
log('threshold lab OK');

// --- Question + operator link ---
await page.evaluate(() => document.getElementById('question')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(400);
await page.getByRole('button', { name: /Create operator link/ }).click();
await page.waitForSelector('text=Link ready for', { timeout: 30000 });
await page.waitForTimeout(1200);
const linkUrl = await page.locator('div[title]').filter({ hasText: '/o/' }).first().getAttribute('title');
log('operator link:', linkUrl);
await page.screenshot({ path: 'scripts/tmp/full-05-question-link.png' });

// --- Operator session 1: vague reply ---
const opCtx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
const op = await opCtx.newPage();
watch(op, 'operator');
await op.goto(linkUrl, { waitUntil: 'networkidle' });
await op.waitForSelector('text=The question');
await op.waitForTimeout(600);
await op.screenshot({ path: 'scripts/tmp/full-06-operator.png' });
await op.locator('textarea').fill("Don't worry, we'll adjust.");
await op.getByRole('button', { name: 'Send reply' }).click();
await op.waitForSelector('text=Reply sent to the student', { timeout: 30000 });
await op.screenshot({ path: 'scripts/tmp/full-07-operator-sent.png' });
log('operator vague reply sent');

// Student refresh
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#verdict-title');
await waitQuestion(page);
await page.waitForTimeout(800);
const repliesText = await page.locator('body').innerText();
if (!/vague reply/i.test(repliesText)) throw new Error('Expected vague reply card');
if (!/No winner yet/.test(await page.locator('#verdict-title').innerText())) throw new Error('Vague reply should not change verdict');
log('student sees vague reply, verdict unchanged');
await page.evaluate(() => document.getElementById('question')?.scrollIntoView({ block: 'end' }));
await page.waitForTimeout(500);
await page.screenshot({ path: 'scripts/tmp/full-08-vague-reply.png' });

// --- Follow-up → operator link 2 → sample revised offer ---
await page.getByRole('button', { name: /Ask again for the exact amount/ }).click();
await page.waitForTimeout(2500);
await page.getByRole('button', { name: /Create operator link/ }).click();
await page.waitForSelector('text=Link ready for', { timeout: 30000 });
await page.waitForTimeout(800);
const link2 = await page.locator('div[title]').filter({ hasText: '/o/' }).first().getAttribute('title');
log('follow-up link:', link2);
if (link2 === linkUrl) throw new Error('Expected a new operator link');
await op.goto(link2, { waitUntil: 'networkidle' });
await op.waitForSelector('text=Use sample revised offer');
await op.screenshot({ path: 'scripts/tmp/full-09-operator-followup.png' });
await op.getByRole('button', { name: /Use sample revised offer/ }).click();
await op.waitForSelector('text=Reply sent to the student', { timeout: 60000 });
log('operator sent sample revised offer');

// Student refresh → select revision
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#verdict-title');
await waitQuestion(page).catch(() => undefined);
await page.waitForTimeout(1000);
const useBtn = page.getByRole('button', { name: /Use this revised offer as the basis/ }).first();
await useBtn.waitFor({ timeout: 15000 });
await page.evaluate(() => document.getElementById('question')?.scrollIntoView({ block: 'end' }));
await page.waitForTimeout(400);
await page.screenshot({ path: 'scripts/tmp/full-10-revised-received.png' });
await useBtn.click();
await page.waitForTimeout(2500);
const verdictFinal = await page.locator('#verdict-title').innerText();
log('verdict after revision:', verdictFinal);
if (!/Sai Krupa PG costs less/.test(verdictFinal) || !/₹300/.test(verdictFinal)) throw new Error('Expected A by 300 after revision, got: ' + verdictFinal);
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);
await page.screenshot({ path: 'scripts/tmp/full-11-decided.png' });
await page.screenshot({ path: 'scripts/tmp/full-11-decided-full.png', fullPage: true });

// --- Export & share ---
await page.getByRole('link', { name: /Share & export/ }).first().click();
await page.waitForURL(/\/export/);
await page.waitForSelector('text=Which PG costs less to leave?');
await page.waitForTimeout(800);
await page.screenshot({ path: 'scripts/tmp/full-12-export.png', fullPage: true });
await page.getByRole('button', { name: /Create share link/ }).click();
await page.waitForSelector('text=Read-only share link');
await page.waitForTimeout(400);
const shareUrl = (await page.locator('code').first().innerText()).trim();
log('share url:', shareUrl);
const shareCtx = await browser.newContext({ viewport: { width: 1200, height: 1000 } });
const sharePage = await shareCtx.newPage();
watch(sharePage, 'share');
await sharePage.goto(shareUrl, { waitUntil: 'networkidle' });
await sharePage.waitForSelector('text=Which PG costs less to leave?');
await sharePage.waitForTimeout(600);
await sharePage.screenshot({ path: 'scripts/tmp/full-13-share.png', fullPage: true });
const shareText = await sharePage.locator('body').innerText();
if (/api\/sessions|\.wav|operator/i.test(shareText.replace(/operator message/gi, ''))) log('WARN: share text mentions private terms');

// --- Mobile screenshots ---
const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await studentCtx.storageState() });
const mob = await mobCtx.newPage();
watch(mob, 'mobile');
await mob.goto(sessionUrl, { waitUntil: 'networkidle' });
await mob.waitForSelector('#verdict-title');
await mob.waitForTimeout(3500);
const mh = await mob.evaluate(() => document.body.scrollHeight);
let mi = 0;
for (let y = 0; y < mh && mi < 10; y += 844) {
  await mob.evaluate((yy) => window.scrollTo(0, yy), y);
  await mob.waitForTimeout(300);
  await mob.screenshot({ path: `scripts/tmp/full-mobile-${mi}.png` });
  mi++;
}
log('mobile sections', mi, 'height', mh);

fs.writeFileSync('scripts/tmp/full-session-url.txt', sessionUrl);
fs.writeFileSync('scripts/tmp/full-share-url.txt', shareUrl);
await studentCtx.storageState({ path: 'scripts/tmp/full-student-state.json' });
log('ERRORS:', JSON.stringify(errors.slice(0, 12)));
await browser.close();
log('DONE');
