/**
 * End-to-End Dual-Role QuickBasket Flow (Shopper + Picker)
 * Run after starting backend (:4000) & frontend (:5173) with Playwright installed:
 *   npm install -D @playwright/test && npx playwright install chromium
 *   npx playwright test
 */
import { expect, test } from '@playwright/test';

test('Shopper places order -> Picker flags milk OOS -> Shopper accepts cheaper substitute & verifies refund', async ({
  browser
}) => {
  const shopperCtx = await browser.newContext();
  const pickerCtx = await browser.newContext();
  const shopperPage = await shopperCtx.newPage();
  const pickerPage = await pickerCtx.newPage();

  // 1. Shopper signs in and builds a ₹211 basket (free delivery unlocked)
  await shopperPage.goto('/');
  await shopperPage.getByRole('button', { name: 'Shopper' }).click();
  await shopperPage.getByRole('button', { name: 'Sign In' }).click();
  await expect(shopperPage.getByText('Full Cream Milk')).toBeVisible();

  await shopperPage.getByRole('button', { name: 'Add' }).first().click();
  await shopperPage.getByPlaceholder(/Search groceries/i).fill('Sunflower');
  await shopperPage.getByRole('button', { name: 'Add' }).first().click();
  await expect(shopperPage.getByText(/Free delivery unlocked!/i)).toBeVisible();

  await shopperPage.getByRole('button', { name: /Place Order/i }).click();
  await expect(shopperPage.getByText(/placed atomically/i)).toBeVisible();

  // 2. Picker signs in, claims the order, picks oil, marks milk OOS with Toned Fresh Milk substitute
  await pickerPage.goto('/');
  await pickerPage.getByRole('button', { name: 'Picker' }).click();
  await pickerPage.getByRole('button', { name: 'Sign In' }).click();
  await pickerPage.getByRole('button', { name: /Claim & Start Picking/i }).first().click();

  await pickerPage
    .getByRole('button', { name: /Mark Picked/i })
    .nth(1)
    .click();
  await pickerPage
    .getByLabel(/Substitute for Full Cream Milk/i)
    .selectOption({ label: /Toned Fresh Milk/ });
  await pickerPage.getByRole('button', { name: /Out of Stock/i }).first().click();

  // 3. Shopper receives live substitution prompt via SSE and accepts cheaper substitute
  await expect(shopperPage.getByText(/Substitution Action Required/i)).toBeVisible({
    timeout: 8000
  });
  await shopperPage.getByRole('button', { name: /Accept Substitute/i }).click();
  await expect(shopperPage.getByText(/SUB_CHEAPER_DELTA/i)).toBeVisible();
  await expect(shopperPage.getByText('₹10.00')).toBeVisible();

  await shopperCtx.close();
  await pickerCtx.close();
});
