'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, loadScripts } = require('./helpers.js');
const { compute } = require('../../tools/sw-version.js');

const { SwCore } = loadScripts(['SwCore']);
const SCOPE = 'https://xitas.github.io/minifylab/';
const NAMES = Object.keys(SwCore.FILES);
const read = (name) => fs.readFileSync(path.join(ROOT, name));

test('the list of files is up to date, and has all that the page needs', () => {
  const { build, files } = compute();
  assert.deepEqual({ build: SwCore.BUILD, files: SwCore.FILES }, { build, files }, 'run: node tools/sw-version.js');
  // What the page names, what the engine loads later, and the icons of the app.
  const engine = vm.runInNewContext(`${read('assets/js/engine.js')}; Engine.SCRIPTS`);
  const vendor = [...read('assets/js/vendor.js').toString().matchAll(/[\w-]+\.js\b/g)].map(([file]) => `assets/vendor/${file}`).filter((file) => fs.existsSync(path.join(ROOT, file)));
  assert.equal(new Set(vendor).size, 3);
  const loaded = [
    ...[...read('index.html').toString().matchAll(/\s(?:src|href)="(assets\/[^"]+)"/g)].map(([, file]) => file),
    ...[...engine, 'worker.js'].map((name) => `assets/js/${name}`),
    ...vendor,
    ...JSON.parse(read('manifest.webmanifest')).icons.map(({ src }) => src),
    'index.html', 'manifest.webmanifest',
  ];
  assert.deepEqual(loaded.filter((file) => !NAMES.includes(file)), []);
  // The pictures of the README are not for the app.
  assert.deepEqual(NAMES.filter((file) => !/^(?:assets\/|index\.html$|manifest\.webmanifest$)/.test(file)), []);
});

test('the build changes with any file', () => {
  for (const name of NAMES) {
    const { build } = compute(ROOT, (file) => (file === name ? Buffer.concat([read(file), Buffer.from(' ')]) : read(file)));
    assert.notEqual(build, SwCore.BUILD, name);
  }
});

test('answers only for the page and its files', () => {
  const key = (address, method = 'GET') => SwCore.keyFor(method, new URL(address, SCOPE).href, SCOPE);
  for (const address of ['', 'index.html', '?from=home', '#main', '?a=1#x']) assert.equal(key(address), 'index.html', address);
  for (const address of ['assets/js/app.js', 'assets/vendor/cssnano.js', 'assets/vendor/LICENSES.txt', 'assets/css/tokens.css']) assert.equal(key(address), address);
  for (const address of [
    'assets/js/app.js?v=2',
    'assets/js/other.js',
    'assets/',
    'constructor',
    'sw.js',
    'assets/js/sw-core.js',
    'media/hero-dark.png',
    'README.md',
    '/regexlab/index.html',
    '/minifylab2/index.html',
    'https://example.com/minifylab/index.html',
    'blob:https://xitas.github.io/minifylab/index.html',
  ]) {
    assert.equal(key(address), null, address);
  }
  assert.equal(key('', 'POST'), null);
  assert.equal(SwCore.keyFor('GET', 'not an address', SCOPE), null);
});

test('deletes only old caches of this app', () => {
  assert.equal(SwCore.CACHE, `minifylab-${SwCore.VERSION}-${SwCore.BUILD}`);
  assert.deepEqual(SwCore.stale([SwCore.CACHE, 'minifylab-old', 'regexlab-shell-1', 'minifylab2-1', 'my-minifylab-1']), ['minifylab-old']);
});

// Runs sw.js with a stand-in for the browser. `server` answers fetch().
function startWorker(server, windows = [{ url: SCOPE }]) {
  const stores = new Map();
  const listeners = {};
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      addAll: async (requests) => {
        const answers = await Promise.all(requests.map(server));
        requests.forEach(({ url }, index) => store.set(url, answers[index]));
      },
      match: async (key) => store.get(key)?.clone(),
    };
  };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (name) => stores.delete(name) };
  const self = {
    registration: { scope: SCOPE },
    clients: { claim: async () => {}, matchAll: async () => windows },
    skipWaiting: () => (self.skipped = true),
    addEventListener: (type, listener) => (listeners[type] = listener),
  };
  class Request {
    constructor(url, options) {
      Object.assign(this, { url, ...options });
    }
  }
  new Function('self', 'caches', 'fetch', 'importScripts', 'Request', 'SwCore', read('sw.js').toString())(
    self, caches, async (request) => server(request), () => {}, Request, SwCore,
  );
  const wait = async (type, event = {}) => {
    let done;
    listeners[type]({ ...event, waitUntil: (promise) => (done = promise) });
    await done;
  };
  const get = async (address) => {
    let answer = null;
    listeners.fetch({ request: { method: 'GET', url: new URL(address, SCOPE).href }, respondWith: (promise) => (answer = promise) });
    return answer && (await answer).text();
  };
  return { self, stores, listeners, windows, wait, get };
}

test('the worker saves its files once, answers from them, and waits', async () => {
  const requests = [];
  const worker = startWorker((request) => {
    requests.push(request);
    return new Response(`file ${request.url}`);
  });
  for (const name of ['minifylab-old', 'regexlab-shell-1']) worker.stores.set(name, new Map());
  await worker.wait('install');
  assert.deepEqual(requests.map(({ url, cache, integrity }) => [url, cache, integrity]), NAMES.map((name) => [name, 'reload', SwCore.FILES[name]]));
  assert.ok(worker.stores.has('minifylab-old'), 'the old version still runs');
  assert.equal(worker.self.skipped, undefined);
  worker.listeners.message({ data: { type: 'other' } });
  assert.equal(worker.self.skipped, undefined);
  const answers = [];
  const takeOver = () => worker.wait('message', { data: { type: 'take-over' }, ports: [{ postMessage: (answer) => answers.push(answer) }] });
  // Another page of this app still needs the old version. Other tools don't count.
  worker.windows.push({ url: `${SCOPE}?a=1` }, { url: 'https://xitas.github.io/regexlab/' });
  await takeOver();
  assert.deepEqual([worker.self.skipped, answers], [undefined, ['other-pages']]);
  worker.windows.splice(1, 1);
  await takeOver();
  assert.deepEqual([worker.self.skipped, answers.length], [true, 1]);
  await worker.wait('activate');
  assert.deepEqual([...worker.stores.keys()], ['regexlab-shell-1', SwCore.CACHE]);

  requests.length = 0;
  assert.equal(await worker.get('?a=1#x'), 'file index.html');
  assert.equal(await worker.get('assets/js/app.js'), 'file assets/js/app.js');
  assert.equal(await worker.get('README.md'), null);
  assert.deepEqual(requests, [], 'nothing from the network');
  assert.deepEqual([...worker.stores.get(SwCore.CACHE).keys()], NAMES, 'answering saves nothing');

  // The browser may delete saved files when it needs room.
  worker.stores.clear();
  assert.equal(await worker.get('assets/js/app.js'), `file ${SCOPE}assets/js/app.js`);
});

test('the worker saves nothing if one file is missing or of another version', async () => {
  // What fetch() does for a checksum that does not fit.
  const worker = startWorker(async ({ url }) => {
    if (url === 'assets/js/app.js') throw new TypeError('integrity');
    return new Response('');
  });
  await assert.rejects(worker.wait('install'), /integrity/);
  assert.equal(worker.stores.get(SwCore.CACHE).size, 0);
});
