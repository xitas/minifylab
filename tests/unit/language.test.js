'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./helpers.js');
const { loadEngine } = require('./engine.js');
const css = require('../cases/css.js').CASES;
const html = require('../cases/html.js').CASES;
const { SAME } = require('../cases/js.js');

const { Language } = loadEngine();

test('the name of a file tells the language', () => {
  for (const [name, language] of [['a.js', 'js'], ['a.min.MJS', 'js'], ['a.cjs', 'js'], ['x/a.css', 'css'], ['a.html', 'html'], ['a.HTM', 'html'], ['a.txt', null], ['js', null], ['', null]]) {
    assert.equal(Language.ofFile(name), language, name);
  }
  assert.equal(Language.detect('<p>x</p>', 'a.css'), 'css');
  assert.equal(Language.detect('<p>x</p>', 'a.txt'), 'html');
});

test('the text tells the language', () => {
  for (const [language, texts] of Object.entries({
    js: ['let a = 1;', '// x\n/* y */ go();', '(() => {})()', 'x => x', '{ "a": 1 }', 'import a from "a";', 'a.b.c = 1', '`x`', 'class A { }', 'class A extends B { }', '#!/usr/bin/env node\n1', 'if (a) { b: c }', 'async function a() {}', '"use strict"; a', 'document.body.innerHTML = "<p>x</p>";'],
    css: ['.a { color: red }', 'a:hover { top: 1px }', '/* x */ @media print { a { top: 1px } }', ':root { --a: 1 }', '* { margin: 0 }', 'a, b > c { top: 1px }', '#id{top:1px}', '[a="b"] { top: 1px }', '@import "x.css";', '@layer a, b;', 'a { }', 'a:not(.b) { top: 1px }', '.a { & .b { top: 1px } }', '@font-face { src: url(x) }'],
    html: ['<!DOCTYPE html><p>', '<p>x', '<!-- x --><div></div>', '  <svg></svg>', '<?php echo 1 ?><p>x</p>', 'Hello <b>you</b>', '<script>let a = 1;</script>'],
  })) for (const text of texts) assert.equal(Language.ofText(text), language, text);
  for (const text of ['', '  \n', 'just some words', '/* x */', '123']) assert.equal(Language.ofText(text), null, text);
});

test('the language of all test cases and real files is found', () => {
  for (const [language, cases] of [['css', css], ['html', html], ['js', SAME]]) {
    for (const [name, text] of Object.entries(cases)) {
      assert.ok([language, null].includes(Language.ofText(text)), `${language}, ${name}: ${Language.ofText(text)}`);
    }
  }
  for (const [file, language] of [['lodash/lodash.js', 'js'], ['lodash/lodash.min.js', 'js'], ['vue/dist/vue.global.js', 'js'], ['bootstrap/dist/css/bootstrap.css', 'css'], ['bootstrap/dist/css/bootstrap.min.css', 'css'], ['bootstrap/dist/js/bootstrap.js', 'js'], ['reveal.js/demo.html', 'html'], ['reveal.js/dist/reveal.css', 'css']]) {
    assert.equal(Language.ofText(fs.readFileSync(path.join(ROOT, 'node_modules', file), 'utf8')), language, file);
  }
});

test('long texts are no problem', () => {
  for (const part of ['a(b).', '()', '((', '[a]', '[', 'a:b ', '/*', '<!--', 'a,', '"x" ', '-a', 'a{', '@layer ']) {
    const start = performance.now();
    Language.ofText(part.repeat(20_000));
    assert.ok(performance.now() - start < 1000, part);
  }
});
