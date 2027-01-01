'use strict';

// Small programs that print what they compute. Each runs before and after, on
// every level, and must print the same.
const SAME = {
  closures: 'const list = []; for (let i = 0; i < 3; i++) list.push(() => i); log(list.map((f) => f())); (function () { var all = []; for (var k = 0; k < 3; k++) all.push(function () { return k; }); log(all.map((f) => f())); })();',
  classes: '(function () { class A { constructor(x) { this.x = x; } get double() { return this.x * 2; } set double(v) { this.x = v / 2; } static of(x) { return new this(x); } toString() { return `A${this.x}`; } } class B extends A { constructor() { super(4); this.y = super.toString(); } get double() { return super.double + 1; } } const b = new B(); b.x = 5; log(b.double, b.y, String(A.of(3)), B.of() instanceof B); })();',
  'private fields': '(function () { class A { #p = 1; static #count = 0; static next() { return ++A.#count; } has(o) { return #p in o; } get p() { return this.#p; } set p(v) { this.#p = v; } #m() { return this.#p; } m() { return this.#m(); } } const a = new A(); a.p = 5; log(a.m(), A.next(), A.next(), a.has(a), a.has({})); })();',
  'static blocks': '(function () { class A { static x = 1; static { this.y = this.x + 1; log("block"); } static z = log("z"); } log(A.y); })();',
  'class with computed names and static values': '(function () { class Unused { static x = log("static"); [log("key")]() {} } })();',
  generators: '(function () { function* g() { const x = yield 1; try { yield x * 2; } finally { log("end"); } } const it = g(); it.next(); log(it.next(4).value); it.return(); function* all() { yield* [1, 2]; return 3; } log([...all()]); })();',
  async: '(async () => { const r = []; for await (const x of (async function* () { yield 1; yield 2; })()) r.push(x); log(r); try { await Promise.reject(new Error("q")); } catch ({ message }) { log(message); } finally { log("f"); } const [a, b] = await Promise.all([1, Promise.resolve(2)]); log(a + b); })();',
  'async order': '(async function () { let v = 1; const old = v; await null; v = 2; log(old, v); })(); log("first");',
  'regular expressions': 'log("aXbx".replace(/x/gi, (m) => m.charCodeAt(0)), /[/\\]]/.test("]"), /a{2}(?<n>b)\\k<n>/u.exec("aabb").groups.n, /^[\\w--\\d]$/v.test("5"), /\\//.source, "a/b".split(/\\//));',
  'regular expressions with a position': '(function () { const r = /a/g; let c = 0; while (r.exec("aa")) c++; const re = /a/g; function t(s) { return re.test(s); } log(c, t("a"), t("a")); for (let i = 0; i < 2; i++) { const q = /a/g; log(q.test("a"), q.lastIndex); } })();',
  'template texts': '(function () { const a = 1; log(`x${a}${"`"}y\\n\\u{1F600} ${`n${2}`}  \n  two`, String.raw`\\n${a}\\u00`, `${"${"}`); const same = (s) => s; function f() { return same`a`; } log(f() === f(), same`a` === same`a`); })();',
  getters: '(function () { let n = 0; const o = { get a() { n++; return 1; }, set b(v) { n += v; } }; o.a; o.b = 5; const { a } = o; log(n); const p = Object.create(o); p.a; log(n); })();',
  'defined properties': '(function () { const o = {}; Object.defineProperty(o, "x", { get() { log("got"); return 1; } }); const { x } = o; o.x; })();',
  eval: '(function (long) { var second = 3; function helper() { return 9; } log(eval("long + second + helper()")); })(4);',
  'eval in a deep function': '(function () { var outer = 1; (function () { var inner = 2; log((() => eval("outer + inner"))()); })(); })();',
  with: '(function () { var o = { a: 1 }; var a = 2, b = 3; with (o) { log(a, b); } })();',
  'use strict': '"use strict"; function f() { return this; } log(f() === undefined); try { (function () { undefinedName = 1; })(); } catch (e) { log(e instanceof ReferenceError); }',
  'use strict in one function': 'function strict() { "use strict"; return this === undefined; } function sloppy() { return strict(); } log(strict(), sloppy()); (function () { function s() { "use strict"; return typeof this; } function call() { return s() + typeof this; } log(call()); })();',
  arguments: '(function (a, b) { arguments[0] = 9; log(a, arguments.length); })(1, 2); (function (a) { "use strict"; arguments[0] = 9; log(a); })(1); (function () { function f(a, b, c) { return a; } const g = function (a, b = 1) {}; log(f.length, g.length); })();',
  'names of functions and classes': '(function () { class Missing extends Error { constructor(m) { super(m); this.name = this.constructor.name; } } const handler = () => 1; const Shape = class {}; let later; later = function () {}; const o = { handler, f: function inner() {}, m() {} }; const use = (f) => log(f.name); [handler, Shape, later, o.handler, o.f, o.m].forEach(use); use(function single() {}); const { name } = handler; log(name); try { throw new Missing("x"); } catch (e) { log(String(e)); } })();',
  'minus zero and NaN': '(function () { var z = -0; log(1 / z, Object.is(0 * -1, -0), [-0].includes(0), 0 / 0, 1 / 0, NaN !== NaN, -z); })();',
  'names of values that are not reserved': '(function (undefined) { log(undefined); })(3); (function (NaN, Infinity) { log(NaN, Infinity, 1 / 0); })(1, 2);',
  'texts and numbers': 'log(1 + "2" + 3, "1" + 2 + 3, 1 + 2 + "3", 0.1 + 0.2, 1e21 + 1, 0xff, 0b11, 1_000, 2n ** 64n, -(5n), 10n / 3n);',
  'typeof what is not there': 'log(typeof nope, typeof nope == "undefined"); try { nope; log("no"); } catch (e) { log("threw"); }',
  'order of work': '(function () { var s = ""; function a() { s += "a"; return 1; } function b() { s += "b"; return 2; } var x = a(), y = b(); log(y - x, s); var c = 1; function inc() { c++; } var d = c; inc(); log(d, c); })();',
  labels: '(function () { outer: for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) { if (j == 1) continue outer; if (i == 2) break outer; log(i, j); } } })();',
  switch: '(function () { function f(x) { switch (x) { case 1: case 2: return "a"; default: return "d"; case 3: log("3"); } return "e"; } log(f(1), f(3), f(9)); })();',
  'functions in blocks': '(function () { if (true) { function q() { return 1; } } log(typeof q); function f() { return v; var v = 1; } log(f()); if (false) { var hoisted = 1; } log(hoisted); })();',
  'destructuring and defaults': '(function () { function f(a, b = a, { c = 3 } = {}, ...d) { return [a, b, c, d.length, f.length]; } log(f(1), f(1, 2, { c: 4 }, 5)); const o = { get a() { log("a"); return 1; }, b: 2, z: 3 }; const { a, ...rest } = o; log(rest); let [x, , y = 5] = [1, 2]; [x, y] = [y, x]; log(x, y); })();',
  'iterators that are closed': '(function () { const it = { [Symbol.iterator]: function* () { try { yield 1; yield 2; } finally { log("closed"); } } }; const [a] = it; const [] = it; log(a); })();',
  'new operators': '(function () { const o = { a: null }; log(o?.a?.b, o.b?.(), o.a ?? "d", delete o?.a); let a = null; a ??= 5; a &&= 6; a ||= 7; log(a); })();',
  'this of a call': '(function () { const o = { f: function () { return this === o; } }; log((0, o.f)(), (o.f)(), (o.f || 0)()); function F() { return new.target === undefined; } log(F()); })();',
  'object texts': '(function () { const o = { ...null, ...{ a: 1 }, ["b" + 1]: 2, __proto__: { z: 1 }, "c-d": 3, 5: 6, if: 7 }; log(o, o.z); log(JSON.stringify({ b: 1, a: { "__proto__": 2 } })); })();',
  'functions that are changed': '(function () { function f() { return 1; } f = function () { return 2; }; log(f()); var g = function h() { h = 1; return typeof h; }; log(g()); var e = 1; try { throw 2; } catch (e) { var e = 3; } log(e); })();',
  'special letters': 'log("\\u2028\\0\\x7f\\ud800".length, "é😀", "\\ud83d\\ude00".codePointAt(0), "</scr" + "ipt>", "<!--", "]]>", "\\101", 010); var café = 1; log(café);',
  'line ends': 'let a = 1\nlet b = a\n;[1].forEach((x) => log(x + b))\nvar f = () => {\nreturn\n1 }\nlog(f())\na\n++b\nlog(a, b)',
  'own console': '(function () { const console = { log: (x) => log("own", x) }; console.log(1); })();',
};

// What other files see of this one: [name, file, code of another file].
const OUTSIDE = [
  ['functions, variables and classes', 'var shared = { n: 1 }; function api(longName) { return longName + shared.n; } const LIMIT = 5; let state = 0; class Tool { run() { return LIMIT; } } function unused() { return "still here"; }', 'log(api(1), shared.n, LIMIT, state, new Tool().run(), unused(), typeof globalThis.api, Tool.name, api.name, api.length);'],
  ['a name that is used in eval and on the global object', 'var count = 5; function add() { count++; }', 'add(); log(globalThis.count, (0, eval)("count"));'],
  ['a file without any use of its own', '(function (root) { function make() { return { version: 2 }; } root.Library = make(); })(globalThis);', 'log(Library.version);'],
];

// Terser takes for granted that correct programs don't rely on these. They print
// something else afterwards: [name, program, before, after].
const DIFFERENT = [
  ['an error for a name that is used too early is gone', '(function () { try { early; let early = 1; log("no error"); } catch { log("error"); } })();', '"error"', '"no error"'],
  ['a conversion whose result is not used is gone', '(function () { let n = 0; const o = { valueOf() { n++; return 1; } }; +o; log(n); })();', '1', '0'],
];

module.exports = { SAME, OUTSIDE, DIFFERENT };
