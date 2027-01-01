'use strict';

// Random pages, before and after. SEED=123 npm run test:slow repeats a run.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../unit/engine.js');
const { startSeed } = require('../cases/random.js');
const { isPage, outline } = require('../cases/compare-html.js');
const { make } = require('../cases/random-html.js');

const { Minify } = loadEngine();
const start = startSeed();

test('pages keep their elements and texts', async (t) => {
  t.diagnostic(`SEED=${start}`);
  for (let seed = start; seed < start + 1500; seed++) {
    const page = make(seed);
    for (const level of Minify.LEVELS) {
      const { ok, code, error } = await Minify.run({ text: page, language: 'html', options: { level } });
      assert.ok(ok, `SEED=${seed}, ${level}: ${error?.message}`);
      for (const scriptingEnabled of [true, false]) {
        const settings = { isDocument: isPage(page), scriptingEnabled, withAttributes: level !== 'smallest' };
        assert.deepEqual(outline(code, settings), outline(page, settings), `SEED=${seed}, ${level}\n${page}\n${code}`);
      }
    }
  }
});
