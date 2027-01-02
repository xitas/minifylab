'use strict';

// The README, the notes for developers, the pictures and the preview of links.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, loadScripts } = require('./helpers.js');
const { DEFAULT_PORT } = require('../../tools/serve.js');

const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const readme = read('README.md');
const notes = read('docs/development.md');
const { scripts, version } = JSON.parse(read('package.json'));

test('links and pictures exist, with the same upper and lower case', () => {
  const paths = [...readme.matchAll(/\]\(([^)\s]+)\)|\b(?:href|src)="([^"]+)"/g)].map(([, markdown, address]) => markdown ?? address).filter((address) => !/^(?:https?:|#)/.test(address));
  assert.ok(paths.length > 5);
  for (const each of paths) {
    let folder = '.';
    for (const name of each.split('/')) {
      assert.ok(fs.readdirSync(path.join(ROOT, folder)).includes(name), each);
      folder = path.join(folder, name);
    }
  }
  for (const [tag] of readme.matchAll(/<img\b[^>]*media[^>]*>/g)) assert.ok(tag.match(/alt="([^"]*)"/)[1].length > 40, tag);
});

test('the pictures are used and small, and the preview has its size', () => {
  for (const name of fs.readdirSync(path.join(ROOT, 'media'))) {
    assert.ok((name === 'social-preview.png' ? read('index.html') : readme).includes(`media/${name}`), name);
    assert.ok(fs.statSync(path.join(ROOT, 'media', name)).size < 400_000, name);
  }
  const bytes = fs.readFileSync(path.join(ROOT, 'media', 'social-preview.png'));
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1280, 640]);
});

test('the preview of a link says the same as the page', () => {
  const html = read('index.html');
  const meta = (name) => html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))[1];
  assert.equal(meta('og:title'), html.match(/<title>([^<]*)</)[1]);
  assert.equal(meta('og:description'), meta('description'));
  assert.equal(meta('og:url'), html.match(/<link rel="canonical" href="([^"]*)"/)[1]);
  assert.equal(meta('og:image'), `${meta('og:url')}media/social-preview.png`);
});

test('the limits are those of the page', () => {
  const { Intake } = loadScripts(['Sizes', 'Names', 'Intake']);
  const { files, each, all } = Intake.LIMITS;
  assert.ok(readme.includes(`Up to ${files} files, ${each / 1e6} MB each, ${all / 1e6} MB in all.`));
});

test('the notes know every command, and the address', () => {
  for (const [, name] of notes.matchAll(/`npm run ([\w:-]+)`/g)) assert.ok(scripts[name], name);
  for (const name of Object.keys(scripts)) assert.ok(notes.includes(name === 'test' ? '`npm test`' : `\`npm run ${name}\``), name);
  for (const [, name] of notes.matchAll(/`node (tools\/[\w-]+\.js)`/g)) assert.ok(fs.existsSync(path.join(ROOT, name)), name);
  assert.ok(notes.includes(`http://127.0.0.1:${DEFAULT_PORT}/minifylab/`));
});

test('the newest entry of the changelog is this version', () => {
  assert.equal(read('CHANGELOG.md').match(/^## ([\d.]+) /m)[1], version);
});
