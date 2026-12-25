/**
 * Runs the whole operator loop in the Telugu UI (student + operator) to verify the localized journey.
 * Usage: node scripts/test-journey-te.mjs
 */
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:3000';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('student: ' + String(e).slice(0, 200)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('student console: ' + m.text().slice(0, 200));
});
const TE = /[ఀ-౿]/;
const log = (...a) => console.log(...a);

async function waitQuestion(p) {
  await p.waitForFunction(() => {
    const el = document.querySelector('#question p.font-telugu');
    return !!el && el.textContent.length > 30;
  }, null, { timeout: 60000 });
}

await page.goto(base, { waitUntil: 'networkidle' });
await page.locator('header select').first().selectOption('te');
await page.locator('button.bg-exit').first().click();
await page.waitForURL(/\/c\/ses_/, { timeout: 120000 });
await page.waitForSelector('#verdict-title', { timeout: 60000 });
await waitQuestion(page);
await page.waitForTimeout(1500);
log('verdict te:', await page.locator('#verdict-title').innerText());

// Create operator link (Telugu UI)
await page.getByTestId('create-operator-link').click();
await page.waitForSelector('[data-testid="operator-link-url"]', { timeout: 60000 });
await page.waitForTimeout(800);
const link1 = await page.getByTestId('operator-link-url').getAttribute('title');
log('operator link 1:', link1);

// Operator 1: page should be in Telugu
const opCtx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
const op = await opCtx.newPage();
op.on('pageerror', (e) => errors.push('operator: ' + String(e).slice(0, 200)));
await op.goto(link1, { waitUntil: 'networkidle' });
await op.waitForSelector('[data-testid="operator-question"]');
const opText = await op.locator('body').innerText();
log('operator page in Telugu:', TE.test(opText), '| sample:', opText.slice(0, 90).replace(/\n/g, ' | '));
await op.screenshot({ path: 'docs/screenshots/17-operator-telugu.png' });
await op.getByTestId('operator-reply').fill('టెన్షన్ పడకండి, సర్దుబాటు చేసుకుందాం.');
await op.getByTestId('operator-send-reply').click();
await op.waitForSelector('[data-testid="operator-sent"]', { timeout: 60000 });
log('operator sent vague reply (Telugu)');
await opCtx.close();

// Student reloads: Telugu vague reply card, verdict unchanged
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#verdict-title');
await waitQuestion(page);
await page.waitForTimeout(1200);
const afterVague = await page.locator('body').innerText();
log('student sees Telugu vague reply:', afterVague.includes('అస్పష్ట సమాధానం') || afterVague.includes('అస్పష్ట'), '| still unresolved:', /ఇంకా విజేత లేదు/.test(await page.locator('#verdict-title').innerText()));

// Follow-up (Telugu) → new operator link → sample revised offer
await page.getByTestId('reply-ask-again').click();
await page.waitForTimeout(2500);
await page.getByTestId('create-operator-link').click();
await page.waitForSelector('[data-testid="operator-link-url"]', { timeout: 60000 });
await page.waitForTimeout(600);
const link2 = await page.getByTestId('operator-link-url').getAttribute('title');
log('operator link 2 differs:', link2 !== link1);

const opCtx2 = await browser.newContext({ viewport: { width: 900, height: 1000 } });
const op2 = await opCtx2.newPage();
await op2.goto(link2, { waitUntil: 'networkidle' });
await op2.getByTestId('operator-sample-revision').click();
await op2.waitForSelector('[data-testid="operator-sent"]', { timeout: 90000 });
await opCtx2.close();
log('operator sent sample revised offer');

// Student: refresh → use revised offer (Telugu button)
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#verdict-title');
await waitQuestion(page).catch(() => undefined);
await page.waitForSelector('[data-testid="reply-use-revision"]', { timeout: 30000 });
await page.getByTestId('reply-use-revision').click();
await page.waitForTimeout(2500);
const vFinal = await page.locator('#verdict-title').innerText();
log('verdict after revision (te):', vFinal);
log('decided in Telugu:', TE.test(vFinal) && vFinal.includes('₹300'));
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);
await page.screenshot({ path: 'docs/screenshots/18-decided-telugu.png' });
log('ERRORS:', JSON.stringify(errors.slice(0, 8)));
await browser.close();
