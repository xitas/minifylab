'use strict';

const { test, expect } = require('@playwright/test');

test('the page does not start inside a frame', async ({ page, baseURL }) => {
  await page.route('**/outer.html', (route) => route.fulfill({ contentType: 'text/html', body: `<iframe src="${baseURL}"></iframe>` }));
  await page.goto('./outer.html');
  await expect(page.frameLocator('iframe').getByText('can’t run inside another page')).toBeVisible();
});

test('code, settings, messages and mistakes', async ({ page }) => {
  await page.goto('./');
  const input = page.getByLabel('Your code');
  const result = page.getByLabel('Result');
  const messages = page.getByRole('list', { name: 'Messages' });
  await input.fill('/*! License */\nfunction add(first, second) { console.log(first); return first + second; }');
  await expect(result).toHaveValue(/^\/\*! License \*\/\s*function add\((\w),(\w)\)\{return console\.log\(\1\),\1\+\2\}$/);
  await expect(page.getByRole('status')).toHaveText(/^JavaScript: 89 → \d+ bytes \([\d.]+% smaller\)\. With gzip: \d+ → \d+ bytes/);

  await page.getByText('Spaces', { exact: true }).click();
  await expect(result).toHaveValue(/first\+second/);
  await page.getByLabel('Remove console messages').check();
  await expect(result).not.toHaveValue(/console/);
  await page.getByLabel('Keep license comments').uncheck();
  await expect(result).not.toHaveValue(/License/);
  await page.getByLabel('Source map (').check();
  await expect(page.getByLabel('Source map', { exact: true })).toHaveValue(/"mappings"/);
  await page.getByText('Smallest', { exact: true }).click();
  await expect(messages.getByRole('listitem').first()).toBeVisible();

  // Text from the input is shown as text.
  await input.fill('let a = 1;\nlet b = <img src=x onerror=alert(1)>;');
  await expect(messages).toContainText('Line 2, column 9:');
  await expect(messages.locator('code')).toHaveText('let b = <img src=x onerror=alert(1)>;');
  await expect(result).toHaveValue('');

  await page.getByLabel('Language').selectOption('html');
  await expect(page.getByRole('status')).toHaveText(/^HTML: /);
  await input.fill('');
  await expect(page.getByRole('status')).toHaveText('');
});
