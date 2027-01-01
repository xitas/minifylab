'use strict';

const { test, expect } = require('@playwright/test');

test('the page does not start inside a frame', async ({ page, baseURL }) => {
  await page.route('**/outer.html', (route) => route.fulfill({ contentType: 'text/html', body: `<iframe src="${baseURL}"></iframe>` }));
  await page.goto('./outer.html');
  await expect(page.frameLocator('iframe').getByText('can’t run inside another page')).toBeVisible();
});
