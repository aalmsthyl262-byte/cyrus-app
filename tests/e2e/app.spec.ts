import { expect, test } from '@playwright/test';

test('demo login, offline chat and navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('CYRUS').first()).toBeVisible();

  await page.getByRole('button', { name: /الحساب التجريبي/ }).click();
  await expect(page.getByRole('heading', { name: /صباح الخير|نهارك سعيد|مسا الخير/ })).toBeVisible({ timeout: 20_000 });

  await page.getByPlaceholder(/اكتب رسالتك/).fill('شو الساعة هسا؟');
  await page.keyboard.press('Enter');
  // A real assistant reply (not the suggestion chip with the same words).
  await expect(page.locator('article').last()).toContainText(/الساعة|الوقت/, { timeout: 20_000 });

  await page.getByPlaceholder(/اكتب رسالتك/).fill('ذكرني بكرا الساعة ٩ الصبح أشرب الدوا');
  await page.keyboard.press('Enter');
  await expect(page.locator('article').last()).toContainText(/الدوا/, { timeout: 20_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('link', { name: 'الذاكرة' }).click();
  await expect(page.getByRole('heading', { name: 'الذاكرة' })).toBeVisible();

  await page.getByRole('link', { name: 'التذكيرات' }).click();
  await expect(page.getByRole('heading', { name: 'التذكيرات' })).toBeVisible();

  await page.getByRole('link', { name: 'الإعدادات' }).click();
  await expect(page.getByRole('heading', { name: 'الإعدادات' })).toBeVisible();
  await expect(page.getByText('الذكاء الاصطناعي')).toBeVisible();
});
