'use strict';

// The main paths, in WebKit too.
const { test, expect } = require('@playwright/test');
const { watch } = require('./helpers.js');

test('the page opens, and the theme is remembered', async ({ page }) => {
  const { problems } = watch(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(28, 28, 28)');
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Light theme' }).click();
  await page.reload();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(242, 242, 242)');
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByRole('button', { name: 'Light theme' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'More actions' })).toBeFocused();
  expect(problems).toEqual([]);
});
