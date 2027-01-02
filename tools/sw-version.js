'use strict';

// Writes the version of package.json into the page, and into assets/js/sw-core.js
// together with the service worker's list of files, a checksum of each, and a
// mark that changes with any of them. Run it after changing any file that the
// page loads; a unit test fails until then.
// Usage: node tools/sw-version.js
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CORE = 'assets/js/sw-core.js';
const BLOCK = /( *\/\/ Written by tools\/sw-version\.js.*\n)[\s\S]*?( *\/\/ End of what tools\/sw-version\.js writes\.)/;
// Only the service worker loads the first; the others are for tools and tests.
const NOT_SAVED = [CORE, 'assets/icons/icon.svg', 'assets/vendor/vendor.json'];
const SHOWN = /(<span id="version">)[^<]*/;

function listFiles(root) {
  const assets = fs
    .readdirSync(path.join(root, 'assets'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .filter((name) => !NOT_SAVED.includes(name));
  return ['index.html', 'manifest.webmanifest', ...assets].sort();
}

const hash = (bytes, encoding) => crypto.createHash('sha256').update(bytes).digest(encoding);

// Returns { build, files }. read(name) gives the bytes of a file.
function compute(root = ROOT, read = (name) => fs.readFileSync(path.join(root, name))) {
  const files = Object.fromEntries(listFiles(root).map((name) => [name, `sha256-${hash(read(name), 'base64')}`]));
  return { build: hash(JSON.stringify(files), 'hex').slice(0, 12), files };
}

function write(root = ROOT) {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const page = path.join(root, 'index.html');
  const html = fs.readFileSync(page, 'utf8');
  if (!SHOWN.test(html)) throw new Error('index.html has no place for the version');
  fs.writeFileSync(page, html.replace(SHOWN, (_, start) => start + version));
  const { build, files } = compute(root);
  const lines = [`  const VERSION = '${version}';`, `  const BUILD = '${build}';`, '  const FILES = {', ...Object.entries(files).map(([name, sum]) => `    '${name}': '${sum}',`), '  };', ''];
  const core = path.join(root, CORE);
  const before = fs.readFileSync(core, 'utf8');
  if (!BLOCK.test(before)) throw new Error(`${CORE} has no place for the version`);
  fs.writeFileSync(core, before.replace(BLOCK, (_, start, end) => start + lines.join('\n') + end));
  return { version, build, files };
}

module.exports = { compute, write };

if (require.main === module) {
  const { version, build, files } = write();
  console.log(`Version ${version}, build ${build}: ${Object.keys(files).length} files`);
}
