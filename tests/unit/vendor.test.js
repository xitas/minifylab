'use strict';

// The files in assets/vendor are exactly what "npm run vendor" makes from the
// locked versions, with a license for everything inside.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BUNDLES, OUT, makeFiles, sha256 } = require('../../tools/vendor.js');
const { ROOT } = require('./helpers.js');

const read = (name) => fs.readFileSync(path.join(OUT, name));
const list = JSON.parse(read('vendor.json'));
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));

test('the committed files are what the locked versions give', async () => {
  const files = await makeFiles();
  assert.deepEqual(fs.readdirSync(OUT).sort(), Object.keys(files).sort());
  for (const [name, content] of Object.entries(files)) assert.ok(content.equals(read(name)), `${name} differs. Run: npm run vendor`);
});

test('the list has the checksum, the size and the locked versions', () => {
  assert.deepEqual(Object.keys(list.files), Object.values(BUNDLES).map(({ file }) => file));
  for (const [name, { bytes, sha256: checksum, packages }] of Object.entries(list.files)) {
    assert.equal(sha256(read(name)), checksum, name);
    assert.equal(read(name).length, bytes, name);
    for (const { name: inside, version } of packages) assert.equal(lock.packages[`node_modules/${inside}`].version, version, inside);
  }
  // Development dependencies are exact too.
  for (const [name, version] of Object.entries(lock.packages[''].devDependencies)) assert.match(version, /^\d+\.\d+\.\d+$/, name);
});

test('every package inside has a license that allows this use, with its text', () => {
  const ALLOWED = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'CC-BY-4.0'];
  const licenses = read('LICENSES.txt').toString();
  for (const { name, version, license } of Object.values(list.files).flatMap(({ packages }) => packages)) {
    assert.ok(ALLOWED.includes(license), `${name}: ${license}`);
    assert.ok(licenses.includes(`\n${name} ${version} (${license})\n`), name);
  }
  for (const { name, version, license } of list.data) assert.ok(licenses.includes(`- ${name} ${version} (${license})`), name);
  assert.ok(licenses.includes('Mozilla Public License'), 'the notice of the HTML parser');
  assert.doesNotMatch(licenses, /clean-css|csso/i);
});

test('no file needs unsafe-eval or asks for anything', () => {
  for (const { file } of Object.values(BUNDLES)) {
    const code = read(file).toString();
    assert.doesNotMatch(code, /\bnew Function\s*\(|(?<![\w$.])eval\s*\(|\bFunction\s*\(\s*["'`]|\bXMLHttpRequest\b|(?<![\w$.])fetch\s*\(|\bimportScripts\b|\bWebSocket\b/, file);
  }
});
