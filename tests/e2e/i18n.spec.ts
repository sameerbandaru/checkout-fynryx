import { test, expect } from '@playwright/test';

const TELUGU = /[ఀ-౿]/;
const HINDI = /[ऀ-ॿ]/;

test.describe('Telugu and Hindi', () => {
  test('the landing, verdict, question and evidence switch to Telugu, and dynamic content is localized with amounts intact', async ({ page }) => {
    await page.goto('/');
    await page.locator('header select').first().selectOption('te');
    await expect(page.locator('h1')).toHaveText(TELUGU);

    // Open the sample with the (now Telugu) primary button.
    await page.locator('button.bg-exit').first().click();
    await page.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(page.locator('#verdict-title')).toContainText(TELUGU, { timeout: 60_000 });
    await expect(page.locator('#verdict-title')).toContainText('ఇంకా విజేత లేదు');
    await expect(page.locator('section[aria-labelledby="verdict-title"]')).toContainText('₹2,800');

    // The question is drafted in Telugu with the deposit amount intact.
    await expect
      .poll(async () => page.locator('#question p.font-telugu').first().innerText({ timeout: 1000 }).catch(() => ''), { timeout: 60_000 })
      .toMatch(/10,000/);

    // Dynamic strings from the server (claim labels, findings) arrive in Telugu.
    const sessionId = page.url().split('/c/')[1];
    const view = await (await page.request.get(`/api/sessions/${sessionId}?lang=te-IN`)).json();
    expect(view.comparison.summary).toMatch(TELUGU);
    expect(view.comparison.summary).toContain('₹2,800');
    const finding = view.session.findings.find((f: { offerId: string; term: string }) => f.offerId === 'A' && f.term === 'early_exit_deduction');
    expect(finding.explanation).toMatch(TELUGU);
    // Quotes and transcripts are never translated in place.
    expect(finding.explanation).not.toContain('నాలుగు నెలలు ఉన్నా');
  });

  test('Hindi works for the verdict and the localized view', async ({ page }) => {
    await page.goto('/');
    await page.locator('header select').first().selectOption('hi');
    await expect(page.locator('h1')).toHaveText(HINDI);
    await page.locator('button.bg-exit').first().click();
    await page.waitForURL(/\/c\/ses_/, { timeout: 120_000 });
    await expect(page.locator('#verdict-title')).toContainText(HINDI, { timeout: 60_000 });
    await expect(page.locator('#verdict-title')).toContainText('अभी कोई विजेता नहीं');

    const sessionId = page.url().split('/c/')[1];
    const view = await (await page.request.get(`/api/sessions/${sessionId}?lang=hi-IN`)).json();
    expect(view.comparison.summary).toMatch(HINDI);
    expect(view.comparison.summary).toContain('₹7,200');
  });
});
