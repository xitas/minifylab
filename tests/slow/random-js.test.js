'use strict';

// Random programs, before and after. SEED=123 npm run test:slow repeats a run.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('../unit/engine.js');
const { startSeed } = require('../cases/random.js');
const { make } = require('../cases/random-js.js');
const { run } = require('../cases/run-js.js');

const { Minify } = loadEngine();
const start = startSeed();

test('programs print the same', async (t) => {
  t.diagnostic(`SEED=${start}`);
  let compared = 0;
  for (let seed = start; seed < start + 800; seed++) {
    // Smallest may shorten names, so programs that print names stay out.
    const names = seed % 2 === 1;
    const program = make(seed, { names });
    const before = await run(program);
    if (before === null) continue; // Takes too long.
    for (const level of names ? ['spaces', 'safe'] : Minify.LEVELS) {
      const { ok, code, error } = await Minify.run({ text: program, language: 'js', options: { level } });
      assert.ok(ok, `SEED=${seed}, ${level}: ${error?.message}`);
      assert.equal(await run(code), before, `SEED=${seed}, ${level}`);
      compared++;
    }
  }
  assert.ok(compared > 1500);
});
