'use strict';

// Accessibility rules, checked with axe in both themes, on a computer and a
// phone. It runs in Chromium only.
const { test, expect } = require('@playwright/test');
const { DESKTOP, PHONES, checkPhone } = require('./helpers.js');

const AXE = require.resolve('axe-core/axe.min.js');

// Playwright adds axe as an inline script, which the policy of the page forbids.
test.use({ bypassCSP: true });

async function audit(page, where) {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(async () => {
    // A color that is still changing has no contrast of its own.
    await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})));
    const { violations } = await window.axe.run(document, { resultTypes: ['violations'] });
    return violations.flatMap(({ id, nodes }) => nodes.map(({ target, failureSummary }) => `${id}: ${target} ${failureSummary}`));
  });
  expect(found, where).toEqual([]);
}

const SIZES = { computer: { viewport: DESKTOP }, phone: { viewport: PHONES[0], isMobile: true, hasTouch: true } };

for (const [size, options] of Object.entries(SIZES)) {
  for (const colorScheme of ['dark', 'light']) {
    test.describe(`${size}, ${colorScheme}`, () => {
      test.use({ ...options, colorScheme });

      test(`axe: ${size}, ${colorScheme}`, async ({ page }) => {
        await page.goto('./');
        await audit(page, 'the page');
        await page.getByLabel('Source map (').check();
        await page.getByLabel('Your code').fill('console.log( 1 );');
        await expect(page.getByLabel('Source map', { exact: true })).toBeVisible();
        await audit(page, 'a result');
        if (size === 'phone') await checkPhone(page);
        await page.getByLabel('Your code').fill('let = ;');
        await expect(page.getByRole('list', { name: 'Messages' })).toContainText('Line 1');
        await audit(page, 'a mistake');
        await page.getByRole('button', { name: 'More actions' }).click();
        await audit(page, 'the menu');
        if (size === 'phone') await checkPhone(page);
      });
    });
  }
}
