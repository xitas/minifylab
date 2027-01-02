'use strict';

// Random style sheets, before and after. SEED=123 npm run test:slow repeats a run.
// Without a browser they are skipped; the browser suites compare some too.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, firefox } = require('@playwright/test');
const { loadEngine } = require('../unit/engine.js');
const { startSeed } = require('../cases/random.js');
const { compareStyles } = require('../cases/compare-css.js');
const { PAGE } = require('../cases/css.js');
const { make } = require('../cases/random-css.js');

const { Minify } = loadEngine();
const start = startSeed();

for (const browserType of [chromium, firefox]) {
  const isInstalled = fs.existsSync(browserType.executablePath());
  test(`style sheets give the same styles in ${browserType.name()}`, { skip: !isInstalled && 'this browser is not installed' }, async (t) => {
    t.diagnostic(`SEED=${start}`);
    const browser = await browserType.launch();
    t.after(() => browser.close());
    const pairs = [];
    for (let seed = start; seed < start + 500; seed++) {
      const css = make(seed);
      for (const level of ['safe', 'smallest']) {
        const { ok, code, error } = await Minify.run({ text: css, language: 'css', options: { level } });
        assert.ok(ok, `SEED=${seed}, ${level}: ${error?.message}`);
        pairs.push([`SEED=${seed}, ${level}`, css, code]);
      }
    }
    const found = await Promise.all([0, 1, 2].map(async (part) => {
      const page = await browser.newPage();
      await page.setContent(PAGE);
      return compareStyles(page, pairs.filter((_, i) => i % 3 === part));
    }));
    assert.deepEqual(found.flat(), []);
  });
}
