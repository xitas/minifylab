'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScripts } = require('./helpers.js');

const { Sizes, Names, Output } = loadScripts(['Sizes', 'Names', 'Output']);

test('sizes are written in one way', () => {
  for (const [bytes, text] of [[0, '0 bytes'], [1, '1 byte'], [579, '579 bytes'], [9999, '9999 bytes'], [10_000, '10 KB'], [12_345, '12.3 KB'], [999_900, '999.9 KB'], [999_999, '1 MB'], [50_000_000, '50 MB']]) assert.equal(Sizes.format(bytes), text);
  for (const [before, after, text] of [[579, 350, '579 → 350 bytes'], [1272, 890, '1272 → 890 bytes'], [20_000, 9000, '20 → 9 KB'], [20_000, 50, '20 KB → 50 bytes'], [3_000_000, 1_240_000, '3 → 1.2 MB'], [320, 344, '320 → 344 bytes']]) assert.equal(Sizes.change({ before, after }), text);
  for (const [before, after, text, short] of [[579, 350, '40% smaller', '−40%'], [1000, 999, 'Less than 1% smaller', '<1%'], [1000, 1, '99% smaller', '−99%'], [10, 0, '100% smaller', '−100%'], [10, 10, 'Not smaller', 'Not smaller'], [0, 0, 'Not smaller', 'Not smaller']]) {
    assert.equal(Sizes.smaller({ before, after }), text);
    assert.equal(Sizes.short({ before, after }), short);
  }
});

test('results get .min, once', () => {
  for (const [name, min] of [['app.js', 'app.min.js'], ['a.b.mjs', 'a.b.min.mjs'], ['x/site.css', 'x/site.min.css'], ['app.min.js', 'app.min.js'], ['INDEX.HTM', 'INDEX.min.HTM'], ['name', 'name.min']]) assert.equal(Names.addMin(name), min);
  assert.deepEqual(['js', 'css', 'html'].map((language) => Names.addMin(Names.pasted(language))), ['code.min.js', 'code.min.css', 'code.min.html']);
  assert.ok(Names.isMinified('a/APP.MIN.js') && Names.isMinified('x.min.css') && !Names.isMinified('admin.js') && !Names.isMinified('x.min.js.js'));
  for (const name of ['a.js', 'a.MJS', 'a.cjs', 'a.css', 'a.html', 'a.htm']) assert.ok(Names.isAccepted(name), name);
  for (const name of ['a.ts', 'js', 'a.json', 'a.js.map', 'a.xhtml']) assert.ok(!Names.isAccepted(name), name);
});

test('files are sorted by folder, then by name, and numbers count', () => {
  const sorted = ['file2.js', 'file10.js', 'Z.js', 'a/b.js', 'a/c.js', 'a/b/a.js', 'a-b/a.js', 'part2/x.js', 'part10/a.js'];
  assert.deepEqual(sorted.toReversed().sort(Names.compare), sorted);
  assert.ok(Names.compare('a\\x.js', 'a/y.js') < 0);
});

test('no name leads out of the folder', () => {
  for (const [path, name] of [
    ['../../etc/a.js', 'etc/a.js'], ['/a.js', 'a.js'], ['//server/a.js', 'server/a.js'], ['C:\\x\\a.js', 'x/a.js'], ['C:a.js', 'C_a.js'], ['a/./b/../c.js', 'a/b/c.js'], ['..\\..\\a.js', 'a.js'], ['a/ .. /b.js', 'a/b.js'], ['...', 'file'], ['', 'file'], ['a\0b\n.js', 'a_b_.js'],
    ['..a/b..js', '..a/b..js'], ['漢字/ä😀.js', '漢字/ä😀.js'], ['.well-known/a.js', '.well-known/a.js'],
  ]) assert.equal(Names.clean(path), name, JSON.stringify(path));
});

test('each file in a ZIP has its own name', () => {
  const unique = Names.makeUnique();
  for (const [name, own] of [['js/a.js', 'js/a.js'], ['js/a.js', 'js/a (2).js'], ['JS/A.js', 'JS/A (3).js'], ['js/a (2).js', 'js/a (2) (2).js'], ['a.min.js', 'a.min.js'], ['a.min.js', 'a (2).min.js'], ['a.js/b.js', 'a.js/b.js'], ['a.js', 'a (2).js']]) assert.equal(unique(name), own);
  assert.equal(unique('m.js', '.map'), 'm.js');
  assert.equal(unique('m.js.map'), 'm.js (2).map');
});

const MAP = JSON.stringify({ version: 3, file: 'app.min.js', sources: ['app.js'], sourcesContent: ['x'], names: [], mappings: 'A' });
const js = { ok: true, language: 'js', code: 'go();\n//# sourceMappingURL=app.min.js.map', map: MAP };

test('code and map name each other', () => {
  const [code, map] = Output.files(js, 'lib/app.js');
  assert.deepEqual(code, { name: 'lib/app.js', content: 'go();\n//# sourceMappingURL=app.js.map' });
  assert.equal(map.name, 'lib/app.js.map');
  const { file, sources } = JSON.parse(map.content);
  assert.deepEqual([file, sources], ['app.js', ['app.source.js']]);
  const css = { language: 'css', code: 'a{}\n/*# sourceMappingURL=a.min.css.map */', map: JSON.stringify({ file: 'a.min.css', sources: ['a.css'] }) };
  const [style, styleMap] = Output.files(css, 'ä $& b.min.css');
  assert.equal(style.content, `a{}\n/*# sourceMappingURL=${encodeURIComponent('ä $& b.min.css.map')} */`);
  assert.deepEqual(JSON.parse(styleMap.content).sources, ['a.css']);
  assert.deepEqual(Output.files({ language: 'js', code: 'go()', map: null }, 'a.js'), [{ name: 'a.js', content: 'go()' }]);
});

test('a ZIP keeps folders and names, and nothing overwrites anything', () => {
  const bytes = new Uint8Array([255]);
  const items = [
    { path: 'site/app.js', bytes, modified: 1, result: js },
    { path: 'site/app.js', bytes, modified: 2, result: js },
    { path: 'site/bad.js', bytes, modified: 3, result: null },
    { path: '../site/../lib.min.js', bytes, modified: 4, result: null },
  ];
  const plain = Output.all(items);
  assert.deepEqual(plain.entries.map(({ name }) => name), ['site/app.js', 'site/app.js.map', 'site/app (2).js', 'site/app (2).js.map', 'site/bad.js', 'site/lib.min.js']);
  assert.equal(plain.renamed, 1);
  assert.equal(plain.entries[4].content, bytes);
  assert.match(plain.entries[2].content, /sourceMappingURL=app%20\(2\)\.js\.map$/);
  assert.deepEqual(Output.all(items, { addMin: true }).entries.map(({ name }) => name), ['site/app.min.js', 'site/app.min.js.map', 'site/app (2).min.js', 'site/app (2).min.js.map', 'site/bad.js', 'site/lib.min.js']);
  assert.deepEqual([['a/x.js', 'a/b/y.js'], ['a/x.js', 'y.js'], ['x.js'], ['a/x.js', 'b/x.js']].map(Output.zipName), ['a-minified.zip', 'minified.zip', 'minified.zip', 'minified.zip']);
});
