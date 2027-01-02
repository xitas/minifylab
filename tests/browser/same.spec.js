'use strict';

// What browsers make of style sheets and pages, before and after.
const { test, expect } = require('@playwright/test');
const { loadEngine } = require('../unit/engine.js');
const { compareStyles } = require('../cases/compare-css.js');
const { PAGE, CASES } = require('../cases/css.js');
const html = require('../cases/html.js').CASES;
const { make } = require('../cases/random-css.js');
const { startSeed } = require('../cases/random.js');

const { Minify } = loadEngine();
const LEVELS = ['spaces', 'safe', 'smallest'];

async function minify(text, language, level) {
  const result = await Minify.run({ text, language, options: { level } });
  expect(result.ok, result.error?.message).toBe(true);
  return result.code;
}

test('style sheets give the same styles', async ({ page }) => {
  await page.setContent(PAGE);
  const pairs = [];
  for (const [name, css] of Object.entries(CASES)) for (const level of LEVELS) pairs.push([`${name}, ${level}`, css, await minify(css, 'css', level)]);
  expect(await compareStyles(page, pairs)).toEqual([]);
  // The comparison itself finds a difference.
  expect(await compareStyles(page, [['x', '.a { top: 1px }', '.a { top: 2px }']])).toHaveLength(1);
});

test('random style sheets give the same styles', async ({ page }) => {
  await page.setContent(PAGE);
  const start = startSeed();
  const pairs = [];
  for (let seed = start; seed < start + 100; seed++) {
    const css = make(seed);
    for (const level of ['safe', 'smallest']) pairs.push([`SEED=${seed}, ${level}`, css, await minify(css, 'css', level)]);
  }
  expect(await compareStyles(page, pairs)).toEqual([]);
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(`scripts ${javaScriptEnabled ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled });
    test('pages show the same text', async ({ page }) => {
      const look = async (code) => {
        await page.setContent(code);
        return page.evaluate(() => ({
          text: document.body.innerText,
          elements: [...document.querySelectorAll('*')].map(({ localName }) => localName),
          fields: [...document.querySelectorAll('textarea, input, select')].map(({ value }) => value),
        }));
      };
      for (const [name, code] of Object.entries(html)) {
        const before = await look(code);
        for (const level of LEVELS) expect(await look(await minify(code, 'html', level)), `${name}, ${level}`).toEqual(before);
      }
    });
  });
}
