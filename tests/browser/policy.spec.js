'use strict';

// The worker has the policy of the page. It runs in all three browsers.
const { test, expect } = require('@playwright/test');

test('the worker can’t send anything', async ({ page, baseURL }) => {
  const asked = [];
  await page.context().route(/ask-/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ body: 'x', headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  const opened = page.waitForEvent('worker');
  await page.goto('./');
  expect(await page.evaluate(async () => (await Engine.run({ text: 'go( 1 );' })).code)).toBe('go(1);');
  const worker = await opened;
  expect(worker.url()).toMatch(/^blob:/);
  const results = await worker.evaluate(async (base) => {
    const list = [];
    for (const address of [`${base}ask-1`, 'https://example.com/ask-2']) {
      list.push(await fetch(address).then(() => 'sent', () => 'blocked'));
      list.push(await new Promise((resolve) => {
        const request = new XMLHttpRequest();
        request.onload = () => resolve('sent');
        request.onerror = () => resolve('blocked');
        try {
          request.open('GET', address);
          request.send();
        } catch {
          resolve('blocked');
        }
      }));
      try {
        importScripts(address.replace(base, 'https://example.com/'));
        list.push('sent');
      } catch {
        list.push('blocked');
      }
    }
    try {
      list.push((0, eval)('"sent"'));
    } catch {
      list.push('blocked');
    }
    return list;
  }, baseURL);
  expect(results).toEqual(Array(7).fill('blocked'));
  expect(asked).toEqual([]);
});
