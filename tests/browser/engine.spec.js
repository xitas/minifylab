'use strict';

// The engine in real browsers, under the policy of the page.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');
const { loadEngine } = require('../unit/engine.js');
const { watch } = require('./helpers.js');
const { SAME } = require('../cases/js.js');
const css = require('../cases/css.js').CASES;
const html = require('../cases/html.js').CASES;

const JOBS = [
  ...Object.values(SAME).map((text) => ({ text, language: 'js' })),
  ...Object.values(css).map((text) => ({ text, language: 'css' })),
  ...Object.values(html).map((text) => ({ text, language: 'html' })),
].flatMap((job) => ['safe', 'smallest'].map((level) => ({ ...job, options: { level, sourceMap: true } })));

const runAll = (page, jobs) => page.evaluate(async (list) => {
  const results = [];
  for (const job of list) results.push(await Engine.run(job));
  return results;
}, jobs);

let expected;
test.beforeAll(async () => {
  const { Minify } = loadEngine();
  expected = [];
  for (const job of JOBS) expected.push(JSON.parse(JSON.stringify(await Minify.run(job))));
});

// Browsers compress a little differently.
const plain = (results) => results.map((result) => ({ ...result, gzip: result.gzip && result.gzip.after > 0 }));

for (const place of ['blob', 'page']) {
  test(`all cases give the same as in Node, with the ${place}`, async ({ page, baseURL }) => {
    const { problems, requests } = watch(page);
    if (place === 'page') await page.addInitScript(() => delete window.Worker);
    await page.goto('./');
    expect(plain(await runAll(page, JOBS))).toEqual(plain(expected));
    expect(await page.evaluate(() => Engine.way())).toBe(place);
    expect(problems).toEqual([]);
    expect(requests.map((request) => request.url()).filter((address) => !address.replace('blob:', '').startsWith(new URL(baseURL).origin))).toEqual([]);
  });
}

test('a minifier is loaded when its language is first used', async ({ page }) => {
  const { requests } = watch(page);
  const loaded = () => requests.map((request) => request.url().match(/vendor\/(.+)/)?.[1]).filter(Boolean);
  await page.goto('./');
  expect(loaded()).toEqual([]);
  for (const [text, files] of [
    ['.a { top: 1px }', ['cssnano.js']],
    ['<p>a   b</p>', ['cssnano.js', 'html-minifier.js']],
    ['.b { top: 1px }', ['cssnano.js', 'html-minifier.js']],
    ['go( 1 );', ['cssnano.js', 'html-minifier.js', 'terser.js']],
  ]) {
    const [{ isSmaller }] = await runAll(page, [{ text }]);
    expect(isSmaller).toBe(true);
    await expect.poll(loaded).toEqual(files);
  }
});

// Takes far longer than any of these tests.
const makeLong = () => `(function () { ${Array.from({ length: 60_000 }, (_, i) => `function f${i}(first, second) { var sum = first + second * ${i}; return sum > 1 ? f${(i * 7) % 60_000}(sum, first) : g(sum); }`).join('\n')} })();`;

test('new code stops the running one, also one that takes too long', async ({ page }) => {
  await page.goto('./');
  const text = makeLong();
  const results = await page.evaluate(async (long) => {
    const first = Engine.run({ text: long, language: 'js' });
    const second = Engine.run({ text: long, language: 'js' }, { seconds: 0.3 });
    const list = [await first, await second];
    // The page itself is free while the worker works.
    const third = Engine.run({ text: long, language: 'js' });
    await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
    Engine.stop();
    return [...list, await third, await Engine.run({ text: 'go( 1 );' })];
  }, text);
  expect(results[0]).toBe(null);
  expect(results[1].error.message).toBe('This takes longer than 0.3 seconds, so it was stopped. Try a smaller part, or the level Spaces.');
  expect(results[2]).toBe(null);
  expect(results[3].code).toBe('go(1);');
});

test('without a blob, the worker file does the work', async ({ page }) => {
  await page.addInitScript(() => {
    const { Worker } = window;
    window.Worker = function (address) {
      if (address.startsWith('blob:')) throw new Error('refused');
      return new Worker(address);
    };
  });
  await page.goto('./');
  expect((await runAll(page, [{ text: 'go( 1 );' }]))[0].code).toBe('go(1);');
  expect(await page.evaluate(() => Engine.way())).toBe('file');
});

test('without a worker, long texts are refused and a new one still counts', async ({ page }) => {
  await page.route('**/worker.js', (route) => route.abort());
  await page.goto('./');
  const results = await page.evaluate(async () => {
    const long = await Engine.run({ text: 'go( 1 );'.repeat(50_000) });
    const first = Engine.run({ text: 'one( 1 );' });
    const second = Engine.run({ text: 'two( 2 );' });
    return [long, await first, await second, Engine.way()];
  });
  expect(results[0].error.message).toContain('Up to 250 KB are possible');
  expect(results[1]).toBe(null);
  expect(results[2].code).toBe('two(2);');
  expect(results[3]).toBe('page');
});

test('the page works from a file', async ({ page }) => {
  const { problems } = watch(page);
  await page.goto(pathToFileURL(path.join(__dirname, '..', '..', 'index.html')).href);
  for (const [text, code] of [['go( 1 );', 'go(1);'], ['.a { color: #ff0000 }', '.a{color:red}'], ['<p>a   b</p>', '<p>a b</p>']]) {
    await page.getByRole('textbox', { name: 'Your code' }).fill(text);
    await expect(page.getByRole('textbox', { name: 'Minified code' })).toHaveValue(code);
  }
  // Chromium says so when it refuses the worker.
  expect(problems.filter((text) => !/worker/i.test(text))).toEqual([]);
});
