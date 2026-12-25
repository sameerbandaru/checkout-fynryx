import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const fx = (f: string) => path.resolve('fixtures/sample', f);
const adv = (f: string) => path.resolve('fixtures/adversarial', f);

async function waitQuestion(page: Page) {
  await expect
    .poll(async () => page.locator('#question p.font-telugu').first().innerText({ timeout: 1000 }).catch(() => ''), { timeout: 60_000 })
    .toMatch(/.{30,}/);
}

test.describe('bring your own evidence', () => {
  test('create a comparison, add listing + voice + agreements, correct, explore, add a reply, delete', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    // 1. Create
    await page.goto('/');
    await page.getByRole('button', { name: /Start with my own stay/ }).click();
    await page.locator('#ci').fill('2027-02-01');
    await page.locator('#co').fill('2027-06-01');
    await page.locator('#na').fill('Test PG One');
    await page.locator('#nb').fill('Test PG Two');
    await page.getByRole('button', { name: /Start comparison/ }).click();
    await page.waitForURL(/\/c\/ses_/);
    await expect(page.getByText('Bring the evidence together')).toBeVisible();

    // 2. Listing text for PG A
    await page.getByRole('button', { name: /Paste a listing/ }).click();
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await page.locator('#listing-text').fill(fs.readFileSync(fx('listing-A.txt'), 'utf8'));
    await page.getByRole('button', { name: /Read this listing/ }).click();
    await expect(page.locator('[role="dialog"]')).toBeHidden({ timeout: 60_000 });

    // 3. Agreement photo for PG B (second offer card → Add evidence → document tab)
    await page.locator('#offers').getByRole('button', { name: /Add evidence/ }).nth(1).click();
    await page.getByRole('tab', { name: /Agreement photo/ }).click();
    await page.locator('#doc-file').setInputFiles(fx('agreement-B.png'));
    await page.getByRole('button', { name: /Read this document/ }).click();
    await expect(page.locator('[role="dialog"]')).toBeHidden({ timeout: 90_000 });

    // 4. Voice note for PG A
    await page.getByRole('button', { name: /Add for PG A/ }).first().click();
    await page.getByRole('tab', { name: /Voice note/ }).click();
    await page.locator('#voice-file').setInputFiles(fx('voice-note-A.wav'));
    await page.getByRole('button', { name: /Transcribe & extract terms/ }).click();
    await expect(page.locator('[role="dialog"]')).toBeHidden({ timeout: 90_000 });

    // 5. Agreement photo for PG A
    await page.getByRole('button', { name: /Add for PG A/ }).first().click();
    await page.getByRole('tab', { name: /Agreement photo/ }).click();
    await page.locator('#doc-file').setInputFiles(fx('agreement-A.png'));
    await page.getByRole('button', { name: /Read this document/ }).click();
    await expect(page.locator('[role="dialog"]')).toBeHidden({ timeout: 90_000 });

    await expect(page.locator('#verdict-title')).toContainText('No winner yet', { timeout: 30_000 });
    await waitQuestion(page);
    await expect(page.locator('section[aria-labelledby="verdict-title"]')).toContainText('₹2,800');

    // 6. Correct the rent → the break-even threshold moves to ₹800.
    await page.locator('button:has-text("₹8,000 per month")').first().click();
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await page.getByRole('button', { name: /Correct this term/ }).click();
    await page.locator('#amt').fill('8500');
    await page.locator('#note').fill('Operator confirmed on call');
    await page.getByRole('button', { name: /Save correction/ }).click();
    await expect(page.locator('section[aria-labelledby="verdict-title"]')).toContainText('₹800', { timeout: 30_000 });
    await expect(page.locator('#verdict-title')).toContainText('No winner yet');

    // 7. Revert → threshold back to ₹2,800.
    await page.locator('button:has-text("₹8,500 per month")').first().click();
    await page.getByRole('button', { name: /Revert to evidence/ }).click();
    await expect(page.locator('section[aria-labelledby="verdict-title"]')).toContainText('₹2,800', { timeout: 30_000 });
    await page.keyboard.press('Escape');

    // 8. Stay editor: 6 months flips to Test PG One.
    await page.getByRole('button', { name: /1 Feb 2027 → 1 Jun 2027/ }).click();
    await page.locator('#stay-co').fill('2027-08-01');
    await page.getByRole('button', { name: /Save stay/ }).click();
    await expect(page.getByRole('button', { name: /1 Feb 2027 → 1 Aug 2027/ })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#verdict-title')).toContainText('Test PG One costs less', { timeout: 20_000 });
    await page.getByRole('button', { name: /1 Feb 2027 → 1 Aug 2027/ }).click();
    await page.locator('#stay-co').fill('2027-06-01');
    await page.getByRole('button', { name: /Save stay/ }).click();
    await expect(page.getByRole('button', { name: /1 Feb 2027 → 1 Jun 2027/ })).toBeVisible({ timeout: 30_000 });

    // 9. Manual reply: ₹3,000 becomes an extra scenario where PG Two wins by ₹200.
    await page.getByRole('button', { name: /They replied another way/ }).click();
    await page.locator('textarea[placeholder*="₹2,500"]').fill('₹3,000 will be deducted from the deposit.');
    await page.getByRole('button', { name: /Read this reply/ }).click();
    await expect(page.getByText(/Claim · ₹3,000/)).toBeVisible({ timeout: 90_000 });
    await expect(page.locator('#verdict-title')).toContainText('No winner yet');
    await expect(page.locator('section[aria-labelledby="verdict-title"]')).toContainText('by ₹200');

    // 10. Delete everything.
    await page.getByRole('button', { name: /Delete everything/ }).click();
    await page.waitForURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Know what it costs to leave');
    expect(errors).toEqual([]);
  });

  test('a blurry agreement photo is flagged before upload and on the evidence card', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    await page.goto('/');
    await page.getByRole('button', { name: /Start with my own stay/ }).click();
    await page.locator('#ci').fill('2027-01-01');
    await page.locator('#co').fill('2027-05-01');
    await page.locator('#na').fill('Blur Test A');
    await page.locator('#nb').fill('Blur Test B');
    await page.getByRole('button', { name: /Start comparison/ }).click();
    await page.waitForURL(/\/c\/ses_/);
    await page.getByRole('button', { name: /Add an agreement/ }).click();
    await page.locator('#doc-file').setInputFiles(adv('blurry-terms.png'));
    await expect(page.getByText('This photo looks blurry').first()).toBeVisible({ timeout: 10_000 });
    await page.locator('#doc-title').fill('Blurry agreement');
    await page.getByRole('button', { name: /Read this document/ }).click();
    await expect(page.locator('[role="dialog"]')).toBeHidden({ timeout: 90_000 });
    await expect(page.getByText('Blurry photo — verify').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Delete everything/ }).click();
    await page.waitForURL(/\/$/);
  });
});
