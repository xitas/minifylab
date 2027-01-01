'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { SourceMapConsumer } = require('source-map-js');
const { ROOT } = require('./helpers.js');
const { loadEngine } = require('./engine.js');
const { CASES } = require('../cases/css.js');
const { startSeed } = require('../cases/random.js');
const { FALLBACKS, make } = require('../cases/random-css.js');
const postcss = require('postcss');

const { Minify, CssCheck, Vendor } = loadEngine();
const bootstrap = fs.readFileSync(path.join(ROOT, 'node_modules', 'bootstrap', 'dist', 'css', 'bootstrap.css'), 'utf8');

async function minify(text, options = {}) {
  const result = await Minify.run({ text, language: 'css', options });
  assert.ok(result.ok, result.error?.message);
  return result;
}

// What browsers make of these is compared in tests/browser/css.spec.js.
test('every style sheet becomes smaller, and nothing is reported as lost', async (t) => {
  const start = startSeed();
  t.diagnostic(`SEED=${start}`);
  const random = Array.from({ length: 30 }, (_, i) => [`SEED=${start + i}`, make(start + i)]);
  for (const level of Minify.LEVELS) {
    for (const [name, css] of [...Object.entries(CASES), ...random, ['Bootstrap', bootstrap]]) {
      const { isSmaller, warnings } = await minify(css, { level });
      assert.ok(isSmaller, `${name}, ${level}`);
      assert.deepEqual([...warnings], [], `${name}, ${level}`);
    }
  }
});

test('the file without browser data gives the same as cssnano with all of it', async () => {
  const load = async (name) => (await import(pathToFileURL(path.join(ROOT, 'node_modules', 'cssnano', 'src', ...name.split('/'))))).default;
  const full = postcss((await load('presets/default.js'))());
  const vendor = await Vendor.load('css');
  const ours = vendor.postcss(vendor.preset());
  for (const [name, css] of [...Object.entries(CASES), ['Bootstrap', bootstrap]]) {
    const settings = { from: undefined, map: false };
    assert.equal(ours.process(css, settings).css, full.process(css, settings).css, name);
  }
});

test('Spaces changes only comments and spaces', async () => {
  const css = '/* gone */ .a, .b { color : #FF0000 ; margin : 0px 0px ; }\n.a { } .b { color : RED }';
  assert.equal((await minify(css, { level: 'spaces' })).code, '.a,.b{color:#FF0000;margin:0px 0px}.a{}.b{color:RED}');
});

// The properties of every rule in their order, with exact repetitions as one.
function properties(css) {
  const list = [];
  postcss.parse(css).walkDecls(({ prop, value, parent, important }) => {
    if (parent.parent.name === 'keyframes') return; // A second one with the same name takes its place.
    list.push([parent.selector ?? parent.params, prop, value.replace(/\s/g, ''), important]);
  });
  return list;
}

test('values for older browsers stay, except with Smallest', async () => {
  for (const [name, old, fresh] of FALLBACKS) {
    const css = `.a { left: 0; ${name}: ${old}; ${name}: ${fresh}; }\n.a { ${name}: ${old} }\n.a { ${name}: ${fresh} }`;
    for (const level of ['spaces', 'safe']) {
      const code = (await minify(css, { level })).code;
      const names = properties(code).map(([, property]) => property);
      assert.deepEqual(names, ['left', name, name, name, name], `${level}: ${code}`);
      const [, first, second, third, fourth] = properties(code).map(([, , value]) => value);
      assert.ok(first !== second && first === third && second === fourth, code);
    }
  }
  for (const [css, code] of [
    ['.a { width: 100vh; width: 100dvh }', '.a{width:100vh;width:100dvh}'],
    ['.a { margin: 1px; margin-top: 2dvh }', '.a{margin:1px;margin-top:2dvh}'],
    ['.a { width: 1px } .b { width: 1px; width: 1dvh }', '.a{width:1px}.b{width:1px;width:1dvh}'],
    ['.a { width: 1dvh; width: 1dvh }', '.a{width:1dvh}'],
    ['.a { width: 1px; width: 1dvh; width: 1px }', '.a{width:1dvh;width:1px}'],
    ['.a { width: 1px !important; width: 1px }', '.a{width:1px!important;width:1px}'],
  ]) assert.equal((await minify(css)).code, code);
  assert.equal((await minify('.a { width: 100vh; width: 100dvh }', { level: 'smallest' })).code, '.a{width:100dvh}');
});

test('Safe keeps every property of random style sheets in its order', async (t) => {
  const start = startSeed();
  t.diagnostic(`SEED=${start}`);
  for (let seed = start; seed < start + 60; seed++) {
    const css = make(seed);
    const names = (code) => properties(code).filter((entry, i, list) => entry[2] !== '' && list[i + 1]?.slice(0, 2).join() !== entry.slice(0, 2).join()).map(([, property]) => property);
    assert.deepEqual(names((await minify(css)).code), names((await minify(css, { level: 'spaces' })).code), `SEED=${seed}`);
  }
});

test('custom properties stay as they are written', async () => {
  const { code } = await minify(':root { --color: #FF0000; --sum: calc(1px  +  2px); --zero: 0px; --empty:; color: #FF0000 }');
  for (const part of ['--color:#FF0000', '--sum:calc(1px  +  2px)', '--zero:0px', '--empty:', 'color:red']) assert.ok(code.includes(part), `${part} in ${code}`);
});

test('license comments stay, if they should', async () => {
  const css = '/*! Big License */ .a { color: red } /* plain */ /* @license part */ .b { color: blue }';
  for (const level of Minify.LEVELS) {
    const { code } = await minify(css, { level });
    assert.ok(code.includes('Big License') && code.includes('@license part') && !code.includes('plain'), code);
    assert.doesNotMatch((await minify(css, { level, keepLicenses: false })).code, /\/\*/);
  }
});

test('the source map leads back to the original', async () => {
  const { code, map } = await Minify.run({ text: '.first { color: red }\n\n.second {\n  top: 1px\n}\n', fileName: 'site.css', options: { sourceMap: true } });
  assert.ok(code.endsWith('\n/*# sourceMappingURL=site.min.css.map */'));
  const consumer = new SourceMapConsumer(JSON.parse(map));
  const { source, line } = consumer.originalPositionFor({ line: 1, column: code.indexOf('.second') });
  assert.deepEqual([source, line], ['site.css', 3]);
  assert.ok(consumer.sourceContentFor(source).includes('.second'));
});

test('what disappears is named', async () => {
  const { postcss } = await Vendor.load('css');
  const lost = (before, after) => [...CssCheck.lostIn(CssCheck.content(postcss.parse(before)), CssCheck.content(postcss.parse(after)))];
  for (const [before, after, names] of [
    ['.a{color:red;.b{top:1px}}', '.a{color:red}', ['.a .b { top }']],
    ['@container (width>1px){.a{top:1px}}', '', ['@container (width>1px) .a { top }']],
    ['.a,.b{top:1px}', '.a{top:1px}', ['.b { top }']],
    ['.a{margin-top:1px;left:0}', '.a{margin:1px}', ['.a { left }']],
    ['@layer a,b;.c{top:0}', '.c{top:0}', ['@layer a,b']],
    ['.a{border-top:0;border-left:0}', '.a{border-top:0}', ['.a { border-left }']],
    ['@keyframes x{0%{top:0}}', '@keyframes y{0%{top:0}}', ['@keyframes x 0% { top }']],
    // The same said in another way.
    ['.a{color:red}.a{color:blue}', '.a{color:blue}', []],
    ['.a,.b{top:1px}', '.a{top:1px}.b{top:1px}', []],
    ['.a{border-top:0;border-right:0;border-bottom:0;border-left:0}', '.a{border:0}', []],
    ['.a{border:1px solid red}', '.a{border-width:1px;border-style:solid;border-color:red}', []],
    ['.a{top:0;right:0;row-gap:1px;align-items:center}', '.a{inset:0;gap:1px;place-items:center}', []],
    ['.a{}@media print{}', '', []],
    ['@layer a;@layer a{}', '@layer a;', []],
    ['@keyframes x{0%{top:0}}@keyframes x{0%{left:0}}', '@keyframes x{0%{left:0}}', []],
  ]) assert.deepEqual(lost(before, after), names, `${before} → ${after}`);

  const outline = (css) => CssCheck.outline(postcss.parse(css));
  assert.deepEqual([...CssCheck.missingIn(outline('.a{top:1px;left:2px}'), outline('.a{top:1px}'))], ['.a { left }']);
  assert.deepEqual([...CssCheck.missingIn(outline('.a{top:1px}'), outline('.b{top:2px}'))], []);

  // An @ rule that the minifier removes because it doesn't know it.
  assert.deepEqual([...(await minify('@strange-rule;\n.a { color: red }')).warnings], ['Check the result. This is no longer in it: @strange-rule.']);
});

test('mistakes have a place and plain words', async () => {
  const PLACEHOLDER = 'This looks like a template with placeholders, such as {{ }} or <% %>. Fill them in first.';
  const SASS = 'This looks like Sass or Less. Turn it into CSS first.';
  for (const [text, line, column, message] of [
    ['.a {\n  color red;\n}', 2, 3, '“color” can’t be here. A colon or a semicolon may be missing.'],
    ['.a { top: 1px }\n.b { top: 1px', 2, 1, 'This block is not closed: } is missing.'],
    ['.a { top: 1px } }', 1, 17, 'There is a } too many.'],
    ['.a { content: "x }', 1, 15, 'A text in quotes is not closed.'],
    ['.a { } /* x', 1, 8, 'A comment is not closed: */ is missing.'],
    ['.a { color: {{ color }} }', 1, 13, PLACEHOLDER],
    ['.a { top: 1px }\n.b { left: <%= x %>; }', 2, 12, PLACEHOLDER],
    ['$size: 1px;\n.a { top: $size }', 1, 1, SASS],
    ['.a { @include big; }', 1, 6, SASS],
    ['@size: 1px;', 1, 1, SASS],
    ['.a#{$b} { top: 1px }', 1, 3, SASS],
  ]) {
    const { ok, error } = await Minify.run({ text, language: 'css' });
    assert.equal(ok, false, text);
    assert.deepEqual([error.line, error.column, error.message], [line, column, message], text);
  }
  assert.ok((await minify('.a { content: "{{ x }}" } /* <% %> */')).code.includes('{{ x }}'));
});
