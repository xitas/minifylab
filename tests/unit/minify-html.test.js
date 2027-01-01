'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./helpers.js');
const { loadEngine } = require('./engine.js');
const { CASES } = require('../cases/html.js');
const { isPage, outline } = require('../cases/compare-html.js');

const { Minify, loaded } = loadEngine();

async function minify(text, options = {}) {
  const result = await Minify.run({ text, language: 'html', options });
  assert.ok(result.ok, result.error?.message);
  return result;
}

test('the document and its text stay the same', async () => {
  for (const [name, html] of Object.entries(CASES)) {
    for (const level of Minify.LEVELS) {
      const { code } = await minify(html, { level });
      for (const scriptingEnabled of [true, false]) {
        const settings = { isDocument: isPage(html), scriptingEnabled, withAttributes: level !== 'smallest' };
        assert.deepEqual(outline(code, settings), outline(html, settings), `${name}, ${level}:\n${code}`);
      }
    }
  }
  // The comparison itself sees a lost space.
  assert.notDeepEqual(outline('<b>a</b> <i>b</i>'), outline('<b>a</b><i>b</i>'));
});

test('spaces that can be seen stay, others become one', async () => {
  for (const level of Minify.LEVELS) {
    const line = (await minify(CASES['spaces between elements in a line'], { level })).code.replace(/["']/g, '');
    assert.match(line, /one<\/a> <a href=#>two<\/a> <button>three<\/button> <span> ?four ?<\/span> <img/, level);
    const { code } = await minify(CASES['pre and textarea'], { level });
    assert.ok(code.includes('  two\n\n    lines   <b>  bold  </b>\n</pre>'), code);
    assert.match(code, /<textarea>\n? {2}as {3}it is\n\n<\/textarea>/);
    assert.match(code, /<pre>\n\nblank first<\/pre>/);
    assert.match(code, /<p>x y/);
    const styled = (await minify(CASES['spaces that styles show'], { level })).code;
    assert.equal(styled.match(/a {3}b/g).length, 3, styled);
  }
});

test('attributes and optional tags change only with Smallest', async () => {
  const html = '<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dtd"><html><head><title>x</title></head><body>\n<p class="  a  b ">x</p>\n<input type="text" disabled="disabled">\n<script type="text/javascript">go( );</script></body></html>';
  for (const level of ['spaces', 'safe']) {
    const { code } = await minify(html, { level });
    for (const part of ['PUBLIC "-//W3C', '<html>', '</p>', 'class="  a  b "', 'disabled="disabled"', 'type="text/javascript"', '</body></html>']) assert.ok(code.includes(part), `${level}: ${part} in ${code}`);
  }
  const { code } = await minify(html, { level: 'smallest' });
  for (const part of ['<!doctype html>', 'class="a b"', '<input type=text disabled', '<script>']) assert.ok(code.toLowerCase().includes(part), `${part} in ${code}`);
  assert.doesNotMatch(code, /<\/?(?:html|head)|<\/body/);
});

test('code inside is made smaller with its own minifier', async () => {
  const html = CASES['a whole page'];
  const spaces = (await minify(html, { level: 'spaces' })).code;
  assert.match(spaces, /\.a\{color:#FF0000\}/);
  assert.match(spaces, /function add\(first,second\)\{return first\+second/);
  const { code } = await minify(html);
  assert.match(code, /\.a\{color:red\}/);
  assert.match(code, /var shared=1;function add\((\w),(\w)\)\{return \1\+\2\}/);
  const scripts = CASES['scripts of all kinds'];
  const smallest = (await minify(scripts, { level: 'smallest' })).code;
  assert.match(smallest, /const shared=1;function used\(/, 'other scripts of the page can use these');
  assert.doesNotMatch(smallest, /own/, 'a module keeps its names for itself');
  assert.match(smallest, /onclick=["']?go\(1\)/);
  assert.match((await minify(scripts)).code, /onclick=" go\( 1 \) ; "/);
  assert.match((await minify('<script>console.log( 1 );  go( );</script>', { removeConsole: true })).code, /<script>go\(\)/);
  for (const level of Minify.LEVELS) {
    const data = (await minify(CASES['scripts that are data'], { level })).code;
    assert.ok(data.includes('{ "a" : 1 }') && data.includes('<p>  x   </p>') && data.includes('{ "imports" : { } }'), data);
  }
});

test('code that can’t be read stays as it is, with its line', async () => {
  const { code, warnings } = await minify('<p>a   b</p>\n<script>\n  let a = ;\n</script>\n<style>\n.a { color }\n</style>');
  assert.ok(code.includes('\n  let a = ;\n') && code.includes('\n.a { color }\n') && code.includes('a b'), code);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /^The script in line 2 stays as it is\. .*\(line 3\)$/);
  assert.match(warnings[1], /^The style in line 5 stays as it is\. .*\(line 6\)$/);
});

test('placeholders of templates stay untouched', async () => {
  const html = `<div   class="{{ a  <  b }}" <% if (x) { %> id="a"  <% } %>>\n  {{  name  }}   {% if  a > b %} <b>x</b>   {% endif %}\n</div>\n<?php  echo "<p>  x";  ?>\n<script>\n  var a = {{  data  }};\n</script>\n<script>  var  plain = 1;  </script>`;
  for (const level of Minify.LEVELS) {
    const { code, warnings } = await minify(html, { level });
    for (const part of ['{{ a  <  b }}', '<% if (x) { %>', '<% } %>', '{{  name  }}', '{% if  a > b %}', '{% endif %}', '<?php  echo "<p>  x";  ?>', '\n  var a = {{  data  }};\n', 'var plain=1']) assert.ok(code.includes(part), `${level}: ${part} in ${code}`);
    assert.deepEqual([...warnings], ['The script in line 5 has placeholders of a template, so it stays as it is.'], code);
  }
});

test('comments go, except those that mean something', async () => {
  const { code } = await minify(CASES['comments for others']);
  for (const part of ['<!--[if IE]><p>old   browser</p><![endif]-->', '<!--# include file="x" -->', '<!--! License -->']) assert.ok(code.includes(part), code);
  assert.ok(!code.includes('gone'));
  assert.ok(!(await minify(CASES['comments for others'], { keepLicenses: false })).code.includes('License'));
  assert.ok((await minify(CASES['comments in a textarea'])).code.includes('<textarea> <!-- a  text --> </textarea>'));
});

test('a page that ends too early gives the place', async () => {
  for (const [text, line, column, message] of [
    ['<p>x</p>\n<a href="x', 2, 1, 'The file ends inside a tag: > is missing.'],
    ['<p>x</p> <!-- x', 1, 10, 'The file ends inside a comment: --> is missing.'],
    ['<p>{{ a }}</p>\n\n  <script>go()', 3, 3, 'The file ends inside an element, such as a script: its end tag is missing.'],
  ]) {
    const { ok, error } = await Minify.run({ text, language: 'html' });
    assert.ok(!ok, text);
    assert.deepEqual([error.message, error.line, error.column], [message, line, column]);
  }
});

test('a real page stays the same, and only the needed files are loaded', async () => {
  const engine = loadEngine();
  await engine.Minify.run({ text: '<p>a   b</p>', language: 'html' });
  assert.deepEqual(engine.loaded, ['html-minifier.js']);
  const page = fs.readFileSync(path.join(ROOT, 'node_modules', 'reveal.js', 'demo.html'), 'utf8');
  for (const level of Minify.LEVELS) {
    const { code, isSmaller } = await minify(page, { level });
    assert.ok(isSmaller);
    if (level !== 'smallest') assert.deepEqual(outline(code), outline(page));
  }
  assert.deepEqual([...loaded].sort(), ['cssnano.js', 'html-minifier.js', 'terser.js']);
});
