'use strict';

// Checks of the page and its scripts as text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, loadScripts } = require('./helpers.js');

const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const html = read('index.html');
const scripts = fs.readdirSync(path.join(ROOT, 'assets', 'js')).map((name) => `assets/js/${name}`);

// Ways to turn text into markup or code.
const UNSAFE = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|setHTML|setHTMLUnsafe|parseHTML|parseHTMLUnsafe|insertHTML|createContextualFragment|DOMParser|srcdoc)\b|\bdocument\.write|\bjavascript:|\b(?:eval|import)\s*\(|\bsetAttribute\(\s*['"`]on|\bFunction\s*\(|\b(?:setTimeout|setInterval)\s*\(\s*['"`]/;

test('no script turns text into markup or code', () => {
  for (const name of scripts) assert.doesNotMatch(read(name), UNSAFE, name);
  for (const bad of ['a.innerHTML = b', 'a.outerHTML = b', 'a.insertAdjacentHTML(b)', 'document.writeln(a)', 'eval (a)', 'new Function(a)', "setTimeout('a')", "a.setAttribute('onclick', b)", "a.href = 'javascript:b'", 'import(a)']) assert.match(bad, UNSAFE);
});

test('the page has no inline handlers or styles', () => {
  assert.doesNotMatch(html, /\s(?:on[a-z]+|style)=/i);
});

const OUTSIDE = ['https://xitas.github.io/', 'https://xitas.github.io/json-prettify/', 'https://xitas.github.io/svgstudio/', 'https://github.com/xitas/minifylab', 'https://github.com/xitas/minifylab/blob/master/LICENSE'];

test('links to other pages keep this one open', () => {
  for (const address of [...OUTSIDE, 'assets/vendor/LICENSES.txt']) assert.ok(html.includes(`<a href="${address}" target="_blank" rel="noopener">`), address);
});

test('"About" names what is included, with its version and license', () => {
  const list = html.match(/<dl id="about-minifiers"[^]*?<\/dl>/)[0];
  const named = [...list.matchAll(/<dd>(\S+) ([\d.]+), (\S+)<\/dd>/g)].map(([, name, version, license]) => [name.toLowerCase(), version, license]);
  const packages = JSON.parse(read('package-lock.json')).packages;
  assert.deepEqual(named.map(([name]) => name), ['terser', 'cssnano', 'html-minifier-terser', 'parse5']);
  for (const [name, version, license] of named) assert.deepEqual([packages[`node_modules/${name}`].version, packages[`node_modules/${name}`].license], [version, license], name);
});

test('the page only points to its own files', () => {
  const addresses = [...html.matchAll(/\s(?:src|href)="([^"]*)"/g)].map(([, address]) => address).filter((address) => ![...OUTSIDE, '#main', './', 'https://xitas.github.io/minifylab/'].includes(address));
  assert.ok(addresses.length > 4);
  for (const address of addresses) {
    assert.match(address, /^assets\//);
    assert.ok(fs.existsSync(path.join(ROOT, address)), address);
  }
  assert.doesNotMatch(read('assets/css/style.css') + read('assets/css/tokens.css'), /url\(|@import/);
});

test('the version is the same everywhere', () => {
  const { version } = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const shown = html.match(/<span id="version">([^<]+)</)[1];
  const { SwCore } = loadScripts(['SwCore']);
  assert.deepEqual([lock.version, lock.packages[''].version, shown, SwCore.VERSION], Array(4).fill(version), 'run: node tools/sw-version.js');
});

test('the page loads no script twice', () => {
  const loaded = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(([, address]) => address);
  assert.equal(new Set(loaded).size, loaded.length);
  for (const name of loaded) assert.ok(scripts.includes(name), name);
  // The others are for the workers, or for the page if there are none.
  const engine = vm.runInNewContext(`${read('assets/js/engine.js')}; Engine.SCRIPTS`);
  const others = [...engine, 'worker.js', 'sw-core.js'].map((name) => `assets/js/${name}`);
  assert.deepEqual([...new Set([...loaded, ...others])].toSorted(), scripts.toSorted());
});
