import { expect, test } from '@playwright/test';

test('renders exercise dashboard shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'PDFAssess Exercise Library' })).toBeVisible();
});
