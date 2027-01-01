'use strict';

// Large open-source files do the same before and after.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chromium, firefox } = require('@playwright/test');
const { ROOT } = require('../unit/helpers.js');
const { loadEngine } = require('../unit/engine.js');
const { compareStyles } = require('../cases/compare-css.js');

const { Minify } = loadEngine();
const read = (name) => fs.readFileSync(path.join(ROOT, 'node_modules', name), 'utf8');

async function minify(text, language, level) {
  const result = await Minify.run({ text, language, options: { level } });
  assert.ok(result.ok && result.isSmaller, result.error?.message);
  return result;
}

// What a program in the library's place gives, as a text.
const use = (library, program) => JSON.stringify(vm.runInNewContext(`${library}\n;(${program})()`, { console, setTimeout, clearTimeout }));

function useLodash() {
  const users = [{ name: 'b', age: 2, tags: ['x', 'y'] }, { name: 'a', age: 3, tags: [] }, { name: 'c', age: 2, tags: ['x'] }];
  return [
    Object.keys(_).length, _.VERSION, _.sortBy(users, ['age', 'name']), _.groupBy(users, 'age'), _.keyBy(users, 'name'), _.cloneDeep(users), _.isEqual(users, _.cloneDeep(users)),
    _.merge({ a: { b: 1 } }, { a: { c: [1, { d: 2 }] } }), _.template('<% _.each(list, (x) => { %><b><%- x %></b><% }) %>')({ list: ['<', 2] }), _(users).filter({ age: 2 }).map('name').reverse().value(),
    _.words('fooBar-baz qux'), _.camelCase('Foo bar'), _.kebabCase('fooBar'), _.startCase('foo_bar'), _.deburr('déjà vu'), _.padStart('5', 3, '0'), _.truncate('a long text that is cut', { length: 12 }),
    _.chunk([1, 2, 3, 4, 5], 2), _.zip([1, 2], [3, 4]), _.difference([1, 2, 3], [2]), _.uniqBy([1.2, 1.4, 2], Math.floor), _.range(0, 10, 3), _.get({ a: [{ b: 5 }] }, 'a[0].b'), _.set({}, 'x.y[1]', 1),
    _.curry((a, b, c) => a + b + c)(1)(2)(3), _.memoize((x) => x * 2)(4), _.flow([(x) => x + 1, (x) => x * 2])(3), _.round(1.2345, 2), _.sum([1, 2, 3]), _.toPath('a.b[0]["c"]'), _.escape('<a & b>'), _.isPlainObject(Object.create(null)),
    Object.keys(_).filter((key) => typeof _[key] === 'function' && _[key].length > 0).map((key) => `${key}${_[key].length}`),
  ];
}

function useVue() {
  const { ref, reactive, computed, watch, effect, h, compile, toRaw, isRef } = Vue;
  const log = [];
  const count = ref(1);
  const state = reactive({ list: [1, 2], map: new Map([['a', { b: 1 }]]) });
  const double = computed(() => count.value * 2 + state.list.length);
  effect(() => log.push(['effect', double.value, state.map.get('a').b]));
  watch(count, (now, before) => log.push(['watch', now, before]), { flush: 'sync' });
  count.value = 5;
  state.list.push(3);
  state.map.get('a').b = 2;
  const node = h('div', { class: ['a', { b: true }], style: { top: 1 } }, [h('span', 'x'), 'y']);
  return [log, Object.keys(Vue).sort(), node.props, node.children.length, isRef(count), toRaw(state).list,
    String(compile('<div :class="{ a: b }" @click="go(1)"><p v-for="x in list" :key="x">{{ x | y }}</p><slot name="z" v-if="ok"/></div>', { prefixIdentifiers: false }).length)];
}

test('lodash gives the same results on every level', async () => {
  // It hangs itself on "module" or the page, so both are not there.
  const lodash = read('lodash/lodash.js');
  const expected = use(lodash, useLodash);
  assert.ok(expected.length > 3000);
  for (const level of Minify.LEVELS) assert.equal(use((await minify(lodash, 'js', level)).code, useLodash), expected, level);
});

test('Vue gives the same results', async () => {
  const vue = read('vue/dist/vue.global.js');
  // Its compiler reads entities with the help of the page.
  const withPage = (code) => `var document = { createElement() { return { set innerHTML(text) { this.textContent = text; }, textContent: "" }; } }, window = globalThis;\n${code}`;
  const expected = use(withPage(vue), useVue);
  assert.ok(expected.includes('"watch",5,1'), expected);
  // With Smallest its only name, which others need, is gone; the warning says so.
  for (const level of ['spaces', 'safe']) assert.equal(use(withPage((await minify(vue, 'js', level)).code), useVue), expected, level);
  assert.ok((await minify(vue, 'js', 'smallest')).warnings.length > 0);
});

for (const browserType of [chromium, firefox]) {
  const isInstalled = fs.existsSync(browserType.executablePath());
  test(`Bootstrap and reveal.js give the same styles in ${browserType.name()}`, { skip: !isInstalled && 'this browser is not installed' }, async (t) => {
    const browser = await browserType.launch();
    t.after(() => browser.close());
    const bootstrap = read('bootstrap/dist/css/bootstrap.css');
    const classes = [...new Set([...bootstrap.matchAll(/\.([a-z][\w-]*)/g)].map(([, name]) => name))];
    // An element for each fourth class, and the usual ones inside each other.
    const list = classes.filter((_, i) => i % 4 === 0).map((name) => `<div class="${name}"></div>`).join('');
    const body = `<div class="container"><table class="table table-striped"><tr><td>x</td></tr></table><nav class="navbar navbar-expand-lg"><a class="navbar-brand">x</a></nav><button class="btn btn-primary active">x</button><input class="form-control is-invalid" placeholder="x"><div class="card"><div class="card-body">x</div></div></div><div class="reveal"><div class="slides"><section><h1>x</h1><pre><code>x</code></pre></section></div></div>${list}`;
    const page = await browser.newPage();
    await page.setContent(`<!DOCTYPE html><body>${body}`);
    const pairs = [];
    for (const [name, css] of [['Bootstrap', bootstrap], ['reveal.js', read('reveal.js/dist/reveal.css')]]) {
      for (const level of ['spaces', 'safe']) {
        const { code, warnings } = await minify(css, 'css', level);
        assert.deepEqual([...warnings], []);
        pairs.push([`${name}, ${level}`, css, code]);
      }
    }
    assert.deepEqual(await compareStyles(page, pairs), []);
  });
}
