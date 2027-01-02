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
        const look = async (where) => {
          await audit(page, where);
          if (size === 'phone') for (const viewport of PHONES) {
            await page.setViewportSize(viewport);
            await checkPhone(page);
          }
        };
        const show = (name) => size === 'phone' && page.getByRole('button', { name, exact: true }).click();
        await look('the empty page');
        await page.getByRole('button', { name: 'More actions' }).click();
        await look('the menu');
        await page.getByRole('button', { name: 'About' }).click();
        await expect(page.getByRole('dialog', { name: 'About MinifyLab' })).toBeVisible();
        await look('about');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: 'More actions' })).toBeFocused();
        await show('Options');
        await look('the options');
        await page.getByLabel('Make a source map').check();
        await show('Your code');
        const input = page.getByRole('textbox', { name: 'Your code' });
        await input.fill('console.log( 1 );');
        await look('the code');
        await show('Minified');
        await expect(page.getByText('Checked:')).toBeVisible();
        await page.getByRole('button', { name: 'Download', exact: true }).click();
        await look('a result');
        await page.keyboard.press('Escape');
        await show('Your code');
        await input.fill('let = ;');
        await show('Minified');
        await expect(page.locator('#mistake-text')).toContainText('Line 1');
        await look('a mistake');
        await page.locator('#file-field').setInputFiles(['a.js', 'b.css', 'bad.js', 'c.min.js', 'd.json'].map((name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name === 'bad.js' ? 'let' : '/* x */ .5') })));
        await expect(page.locator('#notice')).toContainText('1 JSON file');
        await expect(page.locator('#total-title')).not.toContainText('Working');
        await look('the files');
        await page.locator('.row').first().click();
        await look('a file');
      });
    });
  }
}
