'use strict';

// Random programs that print what they compute. Names are declared before they
// are used and loops end, so that each program runs the same everywhere.
const { random } = require('./random.js');

// Without `names`, no program reads the names of its classes and functions.
function make(seed, { names = true } = {}) {
  const { pick, chance, below } = random(seed);
  let count = 0;
  const name = (kind) => `${kind}${count++}`;
  const many = (least, most, item) => Array.from({ length: least + below(most - least + 1) }, item);

  // `scope` has the names that can be read here, by kind.
  const inner = (scope, more = {}) => ({ ...scope, values: [...scope.values], writable: [...scope.writable], functions: [...scope.functions], objects: [...scope.objects], classes: [...scope.classes], ...more });
  const literal = () => pick(['0', '1', '2', '-1', '7', '0.5', '1e3', '""', '"a"', "'b c'", '`t`', 'true', 'false', 'null', 'undefined', 'NaN', '[]', '[1, 2]', '-0', '"\\u00e9"', '/a+/g.source']);

  function value(scope, depth = 0) {
    if (depth > 3 || chance(0.25)) return scope.values.length && chance(0.7) ? pick(scope.values) : literal();
    const next = () => value(scope, depth + 1);
    const options = [
      () => `(${next()} ${pick(['+', '-', '*', '%', '&', '|', '^', '<<', '>>>', '<', '<=', '==', '===', '!=', '!=='])} ${next()})`,
      () => `(${next()} ${pick(['&&', '||'])} ${next()})`,
      () => `(${next()} ?? ${next()})`,
      () => `(${next()} ? ${next()} : ${next()})`,
      () => `${pick(['!', '-', '+', '~', 'typeof ', 'void '])}${next().replace(/^(?=[-+])/, ' ')}`,
      () => `\`x\${${next()}}y\``,
      () => `[${next()}, ${next()}].length`,
      () => `String(${next()})`,
      () => `[${next()}, ...[${next()}]].join("-")`,
      () => `(log(${next()}), ${next()})`,
    ];
    if (scope.functions.length) options.push(() => `${pick(scope.functions)}(${next()}, ${next()})`, () => `${pick(scope.functions)}(${next()})`);
    if (scope.objects.length) options.push(() => `${pick(scope.objects)}.${pick(['x', 'y', 'get', 'name'])}`, () => `${pick(scope.objects)}?.["x"]`, () => `${pick(scope.objects)}.method(${next()})`);
    if (scope.classes.length) options.push(() => `new ${pick(scope.classes)}(${next()}).read()`, () => `${pick(scope.classes)}.make(${next()})`, () => `${pick(scope.classes)}.${names ? 'name' : 'count'}`);
    if (scope.writable.length) options.push(() => `(${pick(scope.writable)} ${pick(['=', '+=', '??=', '||=', '&&='])} ${next()})`, () => `${pick(scope.writable)}++`);
    return pick(options)();
  }

  function functionBody(scope, parameters, depth) {
    const own = inner(scope, { inFunction: true, inLoop: false });
    own.values.push(...parameters);
    own.writable.push(...parameters);
    return `${chance(0.1) ? '"use strict"; ' : ''}${block(own, depth + 1)} return ${value(own)};`;
  }

  function statement(scope, depth) {
    const body = () => block(inner(scope), depth + 1);
    const options = [
      () => `log(${value(scope)});`,
      () => `log(${value(scope)}, ${value(scope)});`,
      () => {
        const text = value(scope);
        const id = name('v');
        const kind = pick(['var', 'let', 'const']);
        scope.values.push(id);
        if (kind !== 'const') scope.writable.push(id);
        return `${kind} ${id} = ${text};`;
      },
      () => `${value(scope)};`,
    ];
    if (depth < 3) {
      options.push(
        () => `if (${value(scope)}) { ${body()} }${chance(0.5) ? ` else { ${body()} }` : ''}`,
        () => {
          const id = name('i');
          const own = inner(scope, { inLoop: true });
          own.values.push(id);
          return `for (let ${id} = 0; ${id} < ${1 + below(3)}; ${id}++) { ${block(own, depth + 1)}${chance(0.3) ? ` if (${value(own)}) ${pick(['break', 'continue'])};` : ''} }`;
        },
        () => {
          const id = name('e');
          const own = inner(scope);
          own.values.push(id);
          return `for (const ${id} of [${value(scope)}, ${value(scope)}]) { ${block(own, depth + 1)} }`;
        },
        () => `try { ${body()} ${chance(0.5) ? `throw ${value(scope)};` : ''} } catch (error) { log("caught", typeof error); } ${chance(0.4) ? `finally { ${body()} }` : ''}`,
        () => `switch (${value(scope)}) { case ${literal()}: ${body()} ${chance(0.5) ? 'break;' : ''} case ${literal()}: { ${body()} } default: { ${body()} } }`,
        () => {
          const id = name('f');
          const parameters = many(0, 3, () => name('p'));
          const written = parameters.map((parameter, i) => (i > 0 && chance(0.3) ? `${parameter} = ${literal()}` : parameter)).join(', ');
          const text = functionBody(scope, parameters, depth);
          scope.functions.push(id);
          const calls = `log(${id}(${value(inner(scope, { functions: [] }))}));`;
          return `${pick([() => `const ${id} = (${written}) => { ${text.replace('"use strict"; ', '')} };`, () => `const ${id} = function (${written}) { ${written.includes('=') ? text.replace('"use strict"; ', '') : text} };`])()} ${calls}`;
        },
        () => {
          const id = name('o');
          const text = `const ${id} = { x: ${value(scope)}, ["y"]: ${value(scope)}, get get() { log("get"); return ${value(scope)}; }, method(a) { ${block(inner(scope, { inFunction: true, inLoop: false }), depth + 1)} return a; }, name: ${literal()}, ...${pick(['null', '{ z: 1 }'])} };`;
          scope.objects.push(id);
          return text;
        },
        () => {
          const id = name('C');
          const own = inner(scope, { inFunction: true, inLoop: false });
          const text = `class ${id} { #hidden = ${value(scope)}; static count = 0; constructor(a) { this.#hidden ??= a; this.open = a; ${id}.count++; } get value() { return this.#hidden; } #secret() { return this.open; } read() { ${block(own, depth + 1)} return String(this.#secret()) + String(this.value) + ${id}.count; } static make(a) { return new ${id}(a).read() + (#hidden in new ${id}(1)); } }`;
          scope.classes.push(id);
          return text;
        },
        () => {
          const id = name('g');
          const own = inner(scope);
          return `{ function* ${id}(a) { const b = yield a; ${block(own, depth + 1)} try { yield b; } finally { log("end"); } } const it = ${id}(${value(scope)}); log(it.next().value, it.next(${value(scope)}).value, it.return(3).value); }`;
        },
        () => {
          const [a, b, c] = [name('v'), name('v'), name('v')];
          const text = `let { x: ${a} = ${value(scope)}, ...${b} } = { x: ${value(scope)}, q: 1 }, [${c}] = [${value(scope)}];`;
          scope.values.push(a, c);
          scope.writable.push(a, c);
          return `${text} log(Object.keys(${b}).join());`;
        },
        () => `(async () => { try { ${block(inner(scope, { inFunction: true, inLoop: false }), depth + 1)} await null; log("later", ${value(scope)}); } catch { log("rejected"); } })();`,
      );
    }
    if (scope.inFunction) options.push(() => `if (${value(scope)}) return ${value(scope)};`);
    return pick(options)();
  }

  function block(scope, depth) {
    return many(1, 3, () => statement(scope, depth)).join(' ');
  }

  const scope = { values: [], writable: [], functions: [], objects: [], classes: [], inFunction: false, inLoop: false };
  const text = many(3, 7, () => statement(scope, 0)).join('\n');
  // At the top of a file, and inside a function, where names become short.
  return chance(0.5) ? text : `(function () {\n${text}\n})();`;
}

module.exports = { make };
