'use strict';

// The main paths, in WebKit too.
const { test, expect } = require('@playwright/test');
const { watch } = require('./helpers.js');

test('the page opens, and the theme is remembered', async ({ page }) => {
  const { problems } = watch(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(page.locator('#summary-title')).toBeVisible();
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

test('code of each language becomes smaller', async ({ page }) => {
  const { problems } = watch(page);
  await page.goto('./');
  for (const [text, code] of [
    ['go( 1 );', 'go(1);'],
    ['.a { color: #ff0000; & .b { top: 0px } }', '.a{color:red;& .b{top:0}}'],
    ['<p>a   b</p>\n<style>.a { color: #ff0000 }</style>\n<script>go( 1 );</script>', '<p>a b</p> <style>.a{color:red}</style> <script>go(1);</script>'],
  ]) {
    await page.getByRole('textbox', { name: 'Your code' }).fill(text);
    await expect(page.getByRole('textbox', { name: 'Minified code' })).toHaveValue(code);
  }
  expect(await page.evaluate(() => Engine.way())).toBe('blob');
  expect(problems).toEqual([]);
});
