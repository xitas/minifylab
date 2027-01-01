'use strict';

// Runs a program in a context of its own and returns what it prints, also later
// from async code, as one text.
const vm = require('node:vm');

function show(value) {
  if (typeof value === 'function') return 'function';
  if (typeof value === 'symbol' || typeof value === 'bigint') return String(value);
  if (Object.is(value, -0)) return '-0';
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null || typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return `[${Array.from(value, show).join()}]`;
  return `{${Object.entries(value).map(([key, entry]) => `${key}:${show(entry)}`).join()}}`;
}

const LIMIT = 3000;

async function run(code, { timeout = 1000, after = '' } = {}) {
  const lines = [];
  const log = (...values) => {
    if (lines.length < LIMIT) lines.push(values.map(show).join(' '));
  };
  const context = vm.createContext({ log, console: Object.fromEntries(['log', 'error', 'warn', 'info', 'table'].map((name) => [name, (...values) => log(name, ...values)])) }, { microtaskMode: 'afterEvaluate' });
  for (const part of [code, after]) {
    try {
      vm.runInContext(part, context, { timeout });
    } catch (error) {
      if (error.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return null;
      log('thrown', error?.name ?? error);
    }
  }
  return lines.join('\n');
}

module.exports = { run };
