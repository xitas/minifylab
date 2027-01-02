'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScripts } = require('./helpers.js');

const { Intake, Queue } = loadScripts(['Sizes', 'Names', 'Intake', 'Queue']);

// ===== Taking files in =====

const file = (path, content = 'x', size) => {
  const made = new File([content], path.split('/').at(-1), { lastModified: 5 });
  if (size !== undefined) Object.defineProperty(made, 'size', { value: size });
  return { path, file: made };
};
const sentences = (left) => Intake.describe(left).map(({ text, tool }) => (tool ? `${text} ${tool}.` : text));

test('only code is taken, and the rest is named', async () => {
  const { files, left } = await Intake.take({
    found: ['a.js', 'x/b.CSS', 'x/c.htm', 'x/readme.md', 'x/logo.svg', 'x/package.json', 'x/tsconfig.json', 'x/node_modules/y/z.js', 'x/.git/hooks/a.js'].map((path) => file(path)),
    folders: ['x/node_modules'],
    unreadable: 1,
  });
  assert.deepEqual(files.map(({ path }) => path), ['a.js', 'x/b.CSS', 'x/c.htm']);
  assert.deepEqual(sentences(left), [
    '2 JSON files were left out. The right tool is JSON Prettify.',
    '1 SVG file was left out. The right tool is SVGStudio.',
    '1 file was left out: not JavaScript, CSS or HTML.',
    '2 folders were left out: node_modules and .git.',
    '1 file could not be read.',
  ]);
  assert.equal(Intake.summarize(left), '5 files and 2 folders were left out');
  const { left: none } = await Intake.take({ found: [file('a.js')] });
  assert.deepEqual([sentences(none), Intake.summarize(none)], [[], '']);
  assert.equal(Intake.summarize({ ...none, notText: 'a.js' }), '1 file was left out');
  assert.equal(Intake.summarize({ ...none, again: 2 }), '2 files were open already');
});

test('the limits count what is open already', async () => {
  const many = await Intake.take({ found: Array.from({ length: 510 }, (_, i) => file(`${i}.js`)) });
  assert.equal(many.files.length, 500);
  assert.deepEqual(sentences(many.left), ['10 files were left out, because there can be up to 500.']);
  const more = await Intake.take({ found: [file('new.js'), file('3.js')] }, many.files);
  assert.equal(more.files.length, 0);
  assert.deepEqual(sentences(more.left), ['1 file was left out, because there can be up to 500.', '1 file was open already.']);

  const large = await Intake.take({ found: [file('big.js', 'x', 10_000_001), file('fits.js', 'x', 10_000_000), file('a.js')] });
  assert.deepEqual(large.files.map(({ path }) => path), ['fits.js', 'a.js']);
  assert.deepEqual(sentences(large.left), ['1 file was left out, because a file can have up to 10 MB: big.js.']);

  const present = [{ path: 'x.js', bytes: { length: 45_000_000 } }];
  const heavy = await Intake.take({ found: [file('a.js', 'x', 6_000_000), file('b.js')] }, present);
  assert.deepEqual(heavy.files.map(({ path }) => path), ['b.js']);
  assert.deepEqual(sentences(heavy.left), ['1 file was left out, because all files together can have up to 50 MB.']);
});

test('files that are not UTF-8 are marked', async () => {
  const { files } = await Intake.take({ found: [file('utf8.js', '\uFEFF"ä漢"'), file('latin.js', Buffer.from('"ä"', 'latin1')), file('utf16.js', Buffer.from('"x"', 'utf16le')), file('empty.js', '')] });
  assert.deepEqual(files.map(({ isText }) => isText), [true, false, false, true]);
  assert.equal(Intake.decode(files[0].bytes), '\uFEFF"ä漢"');
});

test('dropped folders are read to the end', async () => {
  const entry = (path) => ({ name: path.split('/').at(-1), fullPath: path, isDirectory: false, file: (resolve, reject) => (path.includes('locked') ? reject(new Error('no')) : resolve(file(path).file)) });
  const folder = (path, children) => ({
    name: path.split('/').at(-1), fullPath: path, isDirectory: true,
    createReader() {
      const rest = [...children];
      return { readEntries: (resolve) => resolve(rest.splice(0, 100)) };
    },
  });
  const root = folder('/site', [
    ...Array.from({ length: 250 }, (_, i) => entry(`/site/${i}.js`)), entry('/site/a.png'), entry('/site/locked.js'),
    folder('/site/css', [entry('/site/css/a.css')]), folder('/site/node_modules', [entry('/site/node_modules/x.js')]),
  ]);
  const dropped = await Intake.fromDrop({ items: [{ kind: 'string' }, { kind: 'file', webkitGetAsEntry: () => root }, { kind: 'file', webkitGetAsEntry: () => entry('/b.js') }] });
  const { files, left } = await Intake.take(dropped);
  assert.equal(files.length, 252);
  assert.deepEqual(files.slice(-2).map(({ path }) => path), ['site/css/a.css', 'b.js']);
  assert.deepEqual(sentences(left), ['1 file was left out: not JavaScript, CSS or HTML.', '1 folder was left out: node_modules.', '1 file could not be read.']);
});

// ===== The queue =====

const good = { ok: true, isSmaller: true, sizes: { before: 10, after: 4 } };
const bad = { ok: false, error: { message: 'x' } };

// A queue whose work ends when the test says so.
function setUp(names) {
  const items = names.map((name) => ({ name, status: name.startsWith('kept') ? 'kept' : 'waiting', result: null, isOld: false }));
  const started = [];
  const queue = new Queue({ work: (item) => new Promise((resolve, reject) => { started.push({ name: item.name, resolve, reject }); }) });
  queue.setItems(items);
  const end = async (result) => {
    started.at(-1).resolve(result);
    await new Promise(setImmediate);
  };
  return { items, started, queue, end, states: () => items.map(({ status }) => status).join(' ') };
}

test('one file after the other, the selected one first, and a bad one stops nothing', async () => {
  const { items, started, queue, end, states } = setUp(['a', 'kept', 'b', 'c']);
  queue.select(items[2]);
  queue.next();
  queue.next();
  assert.equal(states(), 'waiting kept working waiting');
  await end(bad);
  assert.equal(states(), 'working kept failed waiting');
  queue.select(items[3]);
  started.at(-1).reject(new Error('broken'));
  await new Promise(setImmediate);
  assert.match(items[0].result.error.message, /broken/);
  await end(good);
  assert.equal(states(), 'failed kept failed done');
  assert.deepEqual(started.map(({ name }) => name), ['b', 'a', 'c']);
  assert.deepEqual(Queue.total(items), { sizes: { before: 10, after: 4 }, counts: { done: 1, failed: 2, kept: 1, open: 0, unchanged: 3 } });
  const same = { status: 'done', result: { ok: true, isSmaller: false, sizes: { before: 5, after: 5 } } };
  assert.equal(Queue.total([...items, same]).counts.unchanged, 4);
});

test('new options start again, and an older result never counts', async () => {
  const { items, started, queue, end } = setUp(['a', 'b']);
  queue.next();
  await end(good);
  assert.equal(items[1].status, 'working');
  const late = started.at(-1);
  queue.restart();
  assert.deepEqual([items[0].status, items[0].isOld, items[0].result], ['working', true, good]);
  assert.deepEqual([items[1].status, items[1].isOld], ['waiting', false]);
  late.resolve(bad);
  await new Promise(setImmediate);
  assert.deepEqual([items[1].status, items[1].result], ['waiting', null]);
  await end(good);
  await end(good);
  assert.ok(items.every(({ status, isOld }) => status === 'done' && !isOld));
  assert.equal(started.length, 4);
});

test('a file that is taken away makes room for the next', async () => {
  const { items, started, queue, end } = setUp(['a', 'b', 'c']);
  queue.next();
  assert.equal(queue.setItems(items.slice(1)), true);
  queue.next();
  started[0].resolve(good);
  await new Promise(setImmediate);
  assert.deepEqual([items[0].result, items[1].status], [null, 'working']);
  assert.equal(queue.setItems(items.slice(1, 2)), false);
  await end(good);
  assert.equal(started.length, 2);
});
