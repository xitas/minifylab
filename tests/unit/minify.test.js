'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { loadEngine } = require('./engine.js');

const { Minify } = loadEngine();

test('the line that names the source map does not count', async () => {
  for (const [language, text] of [['js', 'go( 1 );'], ['css', '.a { top: 1px }']]) {
    const plain = await Minify.run({ text, language });
    const mapped = await Minify.run({ text, language, options: { sourceMap: true } });
    assert.ok(mapped.map && mapped.isSmaller);
    assert.ok(mapped.code.startsWith(`${plain.code}\n`) && mapped.code.length > text.length);
    assert.deepEqual([mapped.sizes, mapped.gzip], [plain.sizes, plain.gzip]);
  }
});

test('sizes are bytes, and gzip is measured', async () => {
  const text = `log( "ä漢😀" );\n${'go( 1 );\n'.repeat(50)}`;
  const { code, sizes, gzip } = await Minify.run({ text });
  assert.deepEqual({ ...sizes }, { before: Buffer.byteLength(text), after: Buffer.byteLength(code) });
  assert.ok(Math.abs(gzip.after - zlib.gzipSync(code).length) < 5);
  assert.ok(gzip.after < gzip.before);
  const old = await loadEngine({ CompressionStream: undefined }).Minify.run({ text });
  assert.equal(old.ok, true);
  assert.equal(old.gzip, null);
});

test('a result that is not smaller is not used', async () => {
  for (const [language, text] of [['js', 'go(1)'], ['js', 'go(1);'], ['css', 'a{color:red}'], ['html', '<p>x</p>'], ['js', ''], ['css', ' \n']]) {
    const { ok, code, isSmaller, warnings, sizes, map } = await Minify.run({ text, language, options: { level: 'spaces', sourceMap: true } });
    if (isSmaller) continue;
    assert.ok(ok);
    assert.equal(code, text);
    assert.equal(sizes.after, sizes.before);
    assert.equal(map, null);
    // An empty text needs no explanation.
    assert.deepEqual([...warnings], text === '' ? [] : ['This can’t be made smaller, so the result is the original.']);
  }
  assert.equal((await Minify.run({ text: 'a{color:red}' })).isSmaller, false);
});

test('a result says whether it was checked', async () => {
  for (const [language, text, isChecked] of [['js', 'go( 1 );', true], ['js', 'go(1);', true], ['css', 'a { top: 1px }', true], ['html', '<p>a   b</p>', true], ['js', ' ', false]]) {
    assert.equal((await Minify.run({ text, language })).isChecked, isChecked, text);
  }
});

test('the mark at the beginning of a file stays', async () => {
  for (const text of ['\uFEFFgo( 1 );', '\uFEFF.a { color: red }', '\uFEFF<p>a   b</p>']) {
    const { code, isSmaller } = await Minify.run({ text });
    assert.ok(isSmaller && code.startsWith('\uFEFF') && !code.startsWith('\uFEFF', 1), text);
  }
});

test('mistakes show the line itself', async () => {
  const { ok, language, error } = await Minify.run({ text: 'let a = 1;\r\nlet b = ;\r\n', fileName: 'a.js' });
  assert.equal(ok, false);
  assert.equal(language, 'js');
  assert.deepEqual([error.line, error.column, error.excerpt], [2, 9, 'let b = ;']);
  assert.ok(error.message.length < 120);
  const long = (await Minify.run({ text: `${'go(1);'.repeat(100)}let = = 2;${'go(1);'.repeat(100)}`, language: 'js' })).error;
  assert.ok(long.excerpt.length <= 122 && long.excerpt.includes('let = = 2') && long.excerpt.startsWith('…') && long.excerpt.endsWith('…'), long.excerpt);
  assert.equal((await Minify.run({ text: 'just words' })).error.message, 'This could be JavaScript, CSS or HTML. Choose the language.');
});

test('code that is nested too deeply gives a clear message', async () => {
  const { ok, error } = await Minify.run({ text: `x = ${'['.repeat(50_000)}${']'.repeat(50_000)};`, language: 'js' });
  assert.equal(ok, false);
  assert.equal(error.message, 'This code is nested too deeply.');
});

test('a minifier that can’t be loaded gives a message, and the next try starts again', async () => {
  const engine = loadEngine();
  const { importScripts } = engine.context;
  engine.context.importScripts = () => {
    throw new Error('offline');
  };
  const { error } = await engine.Minify.run({ text: 'go( 1 )', language: 'js' });
  assert.equal(error.message, 'The minifier for JavaScript could not be loaded. Check the connection and try again.');
  engine.context.importScripts = importScripts;
  assert.equal((await engine.Minify.run({ text: 'go( 1 )', language: 'js' })).code, 'go(1);');
});
