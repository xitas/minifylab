'use strict';

// Random numbers that are the same for the same seed (mulberry32).
function random(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (count) => Math.floor(next() * count);
  const pick = (list) => list[below(list.length)];
  return { next, below, pick, chance: (share) => next() < share, some: (most, make) => Array.from({ length: below(most + 1) }, make) };
}

// SEED=123 repeats a run; otherwise each run is different.
const startSeed = () => Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

module.exports = { random, startSeed };
