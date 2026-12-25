import { test, expect, type Page } from '@playwright/test';

/**
 * The winning two-minute journey, exercised through the real UI against live Sarvam calls
 * (identical sample files reuse a real cached extraction; claim analysis runs live).
 */

async function waitForQuestion(page: Page) {
  await expect
    .poll(async () => page.locator('#question p.font-telugu').first().innerText({ timeout: 1000 }).catch(() => ''), { timeout: 60_000 })
    .toMatch(/.{30,}/);
}

test.describe('the ₹2,800 question — full journey', () => {
  test('from the sample to a decided comparison, an operator reply and a shared report', async ({ page, browser }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Know what it costs to leave');
    await page.getByRole('button', { name: /Open the ₹2,800 sample/ }).click();
    await page.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(page.locator('#verdict-title')).toContainText('No winner yet', { timeout: 60_000 });
    await waitForQuestion(page);

    // Both outcomes and the threshold are visible.
    const verdictText = await page.locator('section[aria-labelledby="verdict-title"]').innerText();
    expect(verdictText).toMatch(/Lakeview PG costs less\s+by ₹7,200/i);
    expect(verdictText).toMatch(/Sai Krupa PG costs less\s+by ₹2,800/i);
    expect(verdictText).toContain('₹2,800');

    // Evidence inspector: the promise plays from its phrase; the clause highlights on the page.
    await page.locator('button:has-text("Full deposit returned whenever you leave")').first().click();
    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/conflict/i);
    await expect(dialog).toContainText(/sarvam prism signal/i);
    await expect(dialog.getByRole('button', { name: /Play claim/ })).toBeVisible();
    await dialog.getByRole('button', { name: /Play claim/ }).click();
    await page.waitForTimeout(1200);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.locator('button:has-text("Entire deposit forfeited if you leave before 6 months")').first().click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Original document');
    await expect(dialog.getByRole('button', { name: /Zoom to clause/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Departure: 6 months flips to PG A and shows the ₹2,000 drop vs 5 months.
    const departure = page.locator('#departure');
    await departure.locator('button[aria-pressed]').filter({ hasText: /^6$/ }).click();
    await expect(page.locator('#verdict-title')).toContainText('Sai Krupa PG costs less by ₹4,200');
    await expect(departure).toContainText('costs ₹2,000 less than 5');
    await departure.locator('button[aria-pressed]').filter({ hasText: /^4$/ }).click();
    await expect(page.locator('#verdict-title')).toContainText('No winner yet');

    // Threshold lab: tie at ₹2,800, A by ₹300 at ₹2,500.
    const lab = page.locator('section[aria-labelledby="lab-title"]');
    await lab.getByRole('button', { name: '₹2,800', exact: true }).click();
    await expect(lab).toContainText('Exact tie');
    await lab.getByRole('button', { name: '₹2,500', exact: true }).click();
    await expect(lab).toContainText('by ₹300');

    // Question + operator link.
    await page.getByRole('button', { name: /Create operator link/ }).click();
    await expect(page.getByText('Link ready for Sai Krupa PG')).toBeVisible({ timeout: 30_000 });
    const linkUrl = await page.locator('div[title]').filter({ hasText: '/o/' }).first().getAttribute('title');
    expect(linkUrl).toMatch(/\/o\//);

    // Operator (second browser context, no cookies): vague reply changes nothing.
    const opCtx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
    const op = await opCtx.newPage();
    await op.goto(linkUrl!);
    await expect(op.getByText('The question')).toBeVisible();
    await expect(op.locator('p[lang="te"]')).toContainText('10,000');
    await op.locator('textarea').fill("Don't worry, we'll adjust.");
    await op.getByRole('button', { name: 'Send reply' }).click();
    await expect(op.getByText('Reply sent to the student')).toBeVisible({ timeout: 30_000 });
    await opCtx.close();

    await page.reload();
    await expect(page.locator('#verdict-title')).toContainText('No winner yet');
    await waitForQuestion(page);
    await expect(page.getByText('Vague reply', { exact: true })).toBeVisible();
    await expect(page.getByText(/Don't worry, we'll adjust\./).first()).toBeVisible();

    // Follow-up → operator sends the sample revised written offer.
    await page.getByRole('button', { name: /Ask again for the exact amount/ }).click();
    await page.getByRole('button', { name: /Create operator link/ }).click();
    await expect(page.getByText('Link ready for Sai Krupa PG')).toBeVisible({ timeout: 30_000 });
    const link2 = await page.locator('div[title]').filter({ hasText: '/o/' }).first().getAttribute('title');
    expect(link2).not.toBe(linkUrl);

    const opCtx2 = await browser.newContext({ viewport: { width: 900, height: 1000 } });
    const op2 = await opCtx2.newPage();
    await op2.goto(link2!);
    await op2.getByRole('button', { name: /Use sample revised offer/ }).click();
    await expect(op2.getByText('Reply sent to the student')).toBeVisible({ timeout: 90_000 });
    await opCtx2.close();

    // Student chooses the revised offer as the basis → decided: A by ₹300.
    await page.reload();
    await waitForQuestion(page).catch(() => undefined);
    const useBtn = page.getByRole('button', { name: /Use this revised offer as the basis/ }).first();
    await expect(useBtn).toBeVisible({ timeout: 30_000 });
    await useBtn.click();
    await expect(page.locator('#verdict-title')).toContainText('Sai Krupa PG costs less by ₹300');
    await expect(page.getByText('Using the revised written offer').first()).toBeVisible();

    // Moving the stay outside the revision's scope reverts to the original terms, with a warning.
    await page.locator('#departure button[aria-pressed]').filter({ hasText: /^5$/ }).click();
    await expect(page.locator('#verdict-title')).toContainText('No winner yet');
    await expect(page.getByText(/does not apply to these dates/).first()).toBeVisible();
    await page.locator('#departure button[aria-pressed]').filter({ hasText: /^4$/ }).click();

    // Export + redacted share snapshot.
    await page.getByRole('link', { name: /Share & export/ }).first().click();
    await page.waitForURL(/\/export$/);
    await expect(page.getByRole('heading', { name: 'Which PG costs less to leave?' })).toBeVisible();
    await expect(page.getByText('Evidence references')).toBeVisible();
    await page.getByRole('button', { name: /Create share link/ }).click();
    await expect(page.getByText('Read-only share link')).toBeVisible();
    const shareUrl = (await page.locator('code').first().innerText()).trim();
    expect(shareUrl).toMatch(/\/s\//);

    const shareCtx = await browser.newContext();
    const share = await shareCtx.newPage();
    await share.goto(shareUrl);
    await expect(share.getByRole('heading', { name: 'Which PG costs less to leave?' })).toBeVisible();
    await expect(share.getByText('Sai Krupa PG costs less by ₹300')).toBeVisible();
    const html = await share.content();
    expect(html).not.toMatch(/\/api\/sessions|media\/ev_|operator-requests|\/o\//);
    await shareCtx.close();

    expect(errors).toEqual([]);
  });
});
