'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SourceMapConsumer } = require('source-map-js');
const { loadEngine } = require('./engine.js');
const { run } = require('../cases/run-js.js');
const { SAME, OUTSIDE, DIFFERENT } = require('../cases/js.js');
const { random, startSeed } = require('../cases/random.js');
const { make } = require('../cases/random-js.js');

const { Minify } = loadEngine();

async function minify(text, options = {}) {
  const result = await Minify.run({ text, language: 'js', options });
  assert.ok(result.ok, `${result.error?.message}\n${text}`);
  return result;
}

// The original lines that the source map gives for each place of `part`.
function mapped(code, map, part) {
  const consumer = new SourceMapConsumer(JSON.parse(map));
  const places = code.split('\n').flatMap((text, i) => [...text.matchAll(part)].map(({ index }) => ({ line: i + 1, column: index })));
  return places.map((place) => {
    const { source, line } = consumer.originalPositionFor(place);
    return consumer.sourceContentFor(source).split('\n')[line - 1];
  });
}

const READS_NAMES = new Set(['names of functions and classes']);

for (const level of Minify.LEVELS) {
  test(`programs print the same: ${level}`, async () => {
    for (const [name, program] of Object.entries(SAME)) {
      const before = await run(program);
      assert.ok(before && !before.includes('SyntaxError'), name);
      const { code, isSmaller, warnings } = await minify(program, { level });
      if (level === 'smallest' && READS_NAMES.has(name)) {
        assert.match(warnings.join(), /Names of functions and classes were shortened/);
        continue;
      }
      assert.ok(isSmaller, name);
      assert.equal(await run(code), before, `${name}:\n${code}`);
    }
  });
}

test('other files can use the names at the top, except with Smallest', async () => {
  for (const [name, file, other] of OUTSIDE) {
    const before = await run(file, { after: other });
    for (const level of ['spaces', 'safe']) assert.equal(await run((await minify(file, { level })).code, { after: other }), before, `${name}, ${level}`);
  }
  const { code, warnings } = await minify('function calculate(value) { return value * 2 }\nlog(calculate(4));', { level: 'smallest' });
  assert.ok(!code.includes('calculate'));
  assert.deepEqual([...warnings], ['Names at the top of the file were shortened or removed. If other files use them, choose “Safe”.']);
});

// When this fails after an update of Terser, the case can move to SAME.
test('the known differences are still these', async () => {
  for (const [name, program, before, after] of DIFFERENT) {
    assert.equal(await run(program), before, name);
    assert.equal(await run((await minify(program)).code), after, name);
  }
});

test('random programs print the same', async (t) => {
  const start = startSeed();
  t.diagnostic(`SEED=${start}`);
  for (let seed = start; seed < start + 25; seed++) {
    const names = random(seed).chance(0.5);
    const program = make(seed, { names });
    const before = await run(program);
    for (const level of names ? ['safe'] : ['safe', 'smallest']) assert.equal(await run((await minify(program, { level })).code), before, `SEED=${seed}, ${level}\n${program}`);
  }
});

test('Spaces changes only comments and spaces', async () => {
  const program = `// gone
  function add ( first , second ) { /* gone */
    if ( first ) { return first + second ; }
    const unused = 'single' , text = "double" , big = 1000000 ;
    return { 'quoted' : 1 , plain : 0x10 } ;
  }`;
  const { code } = await minify(program, { level: 'spaces' });
  assert.equal(code, `function add(first,second){if(first){return first+second}const unused='single',text="double",big=1000000;return{'quoted':1,plain:0x10}}`);
});

test('console messages go, but what they compute stays', async () => {
  const program = 'let n = 0; console.log(n++); window.console?.log; console.error("x", n++); const keep = console.log; log(n); console.table([1]);';
  for (const level of Minify.LEVELS) {
    const { code } = await minify(program, { level, removeConsole: true });
    assert.doesNotMatch(code, /console\.(?:error|table)|console\.log\(/, level);
    assert.equal(await run(`var window = {}; ${code}`), '2', level);
    assert.match((await minify(program, { level })).code, /console\.error\("x",/);
  }
  const own = await minify(SAME['own console'], { removeConsole: true });
  assert.match(own.warnings.join(), /its own “console”/);
  assert.equal(await run(own.code), '"own" 1');
});

test('license comments stay, also next to code that goes', async () => {
  const program = '/*! Big License 1.0 */\nlog(1);\n// plain\n(function () {\n  /* @license MIT of a part */\n  function unused() {}\n  //! third\n  log(2); })();';
  for (const level of Minify.LEVELS) {
    const { code, map } = await minify(program, { level, sourceMap: true });
    for (const text of ['Big License 1.0', '@license MIT of a part', 'third']) assert.equal(code.split(text).length, 2, `${level}: ${text}`);
    assert.ok(!code.includes('plain'));
    assert.equal(await run(code), '1\n2');
    assert.deepEqual(mapped(code, map, /\d\)/g), ['log(1);', '  log(2); })();'], level);
    assert.doesNotMatch((await minify(program, { level, keepLicenses: false })).code, /License|third/);
  }
});

test('modules are recognized', async () => {
  const program = 'import { thing } from "./a.js";\nconst top = thing + 1;\nexport function api(value) { const local = value + top; return local; }\nexport default class Name {}\nconst unused = 5;';
  const safe = await minify(program);
  assert.match(safe.code, /\btop\b.*unused/);
  assert.match(safe.code, /export function api/);
  const smallest = await minify(program, { level: 'smallest' });
  assert.doesNotMatch(smallest.code, /\btop\b|unused|local/);
  assert.match(smallest.code, /\bapi\b/);
  assert.deepEqual([...smallest.warnings], []);
  assert.match((await minify('const data = await load( );\nlog( data );')).code, /await load\(\)/);
  assert.match((await minify('log( import.meta.url );\nexport { };')).code, /import\.meta\.url/);
  // Not a module, although the words are there.
  assert.match((await minify('with ( a ) { b( "import" ) }')).code, /with/);
});

test('if nearly everything disappears, it says why', async () => {
  const library = 'function first(a) { return a + 1; }\nfunction second(b) { return first(b) * 2; }\nvar third = function (c) { return second(c); };\n'.repeat(3);
  const { code, warnings } = await minify(library, { level: 'smallest' });
  assert.equal(code, '');
  assert.match(warnings[0], /^Nearly everything disappeared, because nothing in this file uses it\./);
});

test('a file with only simple characters keeps them', async () => {
  assert.match((await minify('log( "\\u00e9\\u2028" );')).code, /\\xe9\\u2028/);
  assert.match((await minify('log( "é" );')).code, /é/);
});

test('valid code that Terser fails on is still made smaller', async () => {
  const program = '(function () { try { log( +( 10n ) ); } catch ( error ) { log( error instanceof TypeError ); } })();';
  const { code } = await minify(program);
  assert.ok(code.length < program.length - 15);
  assert.equal(await run(code), 'true');
});

test('mistakes have a place and plain words', async () => {
  for (const [text, line, column, message] of [
    ['let a = 1;\nfoo(a b);', 2, 7, 'Here should be “,”, not “b”.'],
    ['let a = ;', 1, 9, '“;” can’t be here.'],
    ['function f() {\n  if (a) {\n}', 3, 2, 'The code ends too early. A bracket may not be closed.'],
    ['var a = "abc;\nb', 1, 9, 'A text in quotes is not closed.'],
    ['var a = `abc;\nb', 1, 9, 'A text in backticks is not closed.'],
    ['a = 1; /* b', 1, 8, 'A comment is not closed: */ is missing.'],
    ['const a;', 1, 8, 'A const needs a value.'],
    ['a = @b', 1, 5, 'The character “@” can’t be here.'],
    ['return 1', 1, 1, 'return only works inside a function.'],
    ['break;', 1, 6, 'break only works inside a loop or switch.'],
    ['var a = {{ value }};', 1, 10, 'This looks like a template with placeholders, such as {{ }} or <% %>. Fill them in first.'],
    ['{{ value }}', 1, 1, 'This looks like a placeholder of a template. Fill it in first.'],
    ['if (a) {}\n<% if (b) { %>', 2, 1, 'This looks like a template with placeholders, such as {{ }} or <% %>. Fill them in first.'],
  ]) {
    const { ok, error } = await Minify.run({ text, language: 'js' });
    assert.equal(ok, false, text);
    assert.deepEqual([error.line, error.column, error.message], [line, column, message], text);
    assert.equal(error.excerpt, text.split('\n')[line - 1]);
  }
});

test('no option that Terser calls unsafe is used', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../assets/js/minify-js.js'), 'utf8');
  assert.doesNotMatch(source, /unsafe|pure_getters: (?!false)|keep_fargs|booleans_as_integers|hoist_/);
});
