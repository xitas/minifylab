'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const JSZip = require('jszip');
const { loadScripts } = require('./helpers.js');

const { Zip } = loadScripts(['Zip']);

const ENTRIES = [
  { name: 'site/js/app.js', content: 'go(1);'.repeat(1000), modified: new Date(2024, 1, 29, 13, 14, 16).getTime() },
  { name: 'site/漢字/ä😀 é.css', content: '.ä{content:"漢"}' },
  { name: 'empty.html', content: '' },
  { name: 'bytes.js', content: Uint8Array.from({ length: 256 }, (_, i) => i) },
  { name: 'old.js', content: 'x', modified: 0 },
];

async function open(blob) {
  const bytes = Buffer.from(await blob.arrayBuffer());
  return { bytes, zip: await JSZip.loadAsync(bytes, { checkCRC32: true }) };
}

async function check({ zip }) {
  assert.deepEqual(Object.values(zip.files).filter(({ dir }) => !dir).map(({ name }) => name), ENTRIES.map(({ name }) => name));
  for (const { name, content } of ENTRIES) assert.deepEqual(await zip.file(name).async('nodebuffer'), Buffer.from(content), name);
}

test('another program reads the files, folders and names', async () => {
  const opened = await open(await Zip.make(ENTRIES));
  await check(opened);
  assert.ok(opened.bytes.length < 1500, 'the long file is compressed');
  const { date } = opened.zip.file('site/js/app.js');
  // JSZip reads the time as UTC.
  assert.equal(date.toISOString(), '2024-02-29T13:14:16.000Z');
});

test('without deflate-raw, files are only put together', async () => {
  const original = globalThis.CompressionStream;
  for (const stream of [undefined, class { constructor() { throw new TypeError('unknown format'); } }]) {
    globalThis.CompressionStream = stream;
    try {
      const opened = await open(await Zip.make(ENTRIES));
      await check(opened);
      assert.ok(opened.bytes.length > 6000);
    } finally {
      globalThis.CompressionStream = original;
    }
  }
});

test('an empty ZIP, and the checksum', async () => {
  assert.equal(Object.keys((await open(await Zip.make([]))).zip.files).length, 0);
  for (const text of ['', 'a', 'The quick brown fox']) assert.equal(Zip.crc32(Buffer.from(text)), zlib.crc32(text));
});
