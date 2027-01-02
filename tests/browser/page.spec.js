'use strict';

// The screen: one piece of code, mistakes, several files, the ZIP and phones.
const fs = require('node:fs');
const JSZip = require('jszip');
const { test, expect } = require('@playwright/test');
const { PHONES, watch } = require('./helpers.js');

const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.isBuffer(text) ? text : Buffer.from(text) });
const open = (page, files) => page.locator('#file-field').setInputFiles(files);
const ui = (page) => ({
  input: page.getByRole('textbox', { name: 'Your code' }),
  result: page.getByRole('textbox', { name: 'Minified code' }),
  title: page.locator('#summary-title'),
  status: page.getByRole('status'),
  button: (name) => page.getByRole('button', { name, exact: true }),
  choose: (name) => page.getByRole('radio', { name, exact: true }).click(),
  row: (name) => page.locator('.row').filter({ has: page.locator('.row-name', { hasText: new RegExp(`^${name}$`) }) }),
});

async function download(page, button) {
  const [saved] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return { name: saved.suggestedFilename(), bytes: fs.readFileSync(await saved.path()) };
}

// Drops files and folders as browsers give them, a folder in parts of 100.
const drop = (page, target, tree) => page.evaluate(([selector, roots]) => {
  const entryOf = ([name, content], parent = '') => {
    const fullPath = `${parent}/${name}`;
    if (typeof content === 'string') return { name, fullPath, isDirectory: false, file: (resolve) => resolve(new File([content], name)) };
    return {
      name, fullPath, isDirectory: true,
      createReader() {
        const rest = Object.entries(content).map((entry) => entryOf(entry, fullPath));
        return { readEntries: (resolve) => resolve(rest.splice(0, 100)) };
      },
    };
  };
  const event = new Event('drop', { bubbles: true, cancelable: true });
  event.dataTransfer = { types: ['Files'], files: [], items: Object.entries(roots).map((root) => ({ kind: 'file', webkitGetAsEntry: () => entryOf(root) })) };
  return !document.querySelector(selector).dispatchEvent(event);
}, [target, tree]);

test('the page does not start inside a frame', async ({ page, baseURL }) => {
  await page.route('**/outer.html', (route) => route.fulfill({ contentType: 'text/html', body: `<iframe src="${baseURL}"></iframe>` }));
  await page.goto('./outer.html');
  await expect(page.frameLocator('iframe').getByText('can’t run inside another page')).toBeVisible();
});

test('one piece of code: typing, options, download and undo', async ({ page, baseURL }) => {
  const { problems, requests } = watch(page);
  await page.goto('./');
  const { input, result, title, button, choose, status } = ui(page);
  await expect(button('Copy')).toHaveAttribute('aria-disabled', 'true');
  await input.fill('/*! License */\nfunction add(first, second) { console.log(first); return first + second; }');
  await expect(result).toHaveValue(/function add\((\w),(\w)\)\{return console\.log\(\1\),\1\+\2\}$/);
  await expect(page.getByRole('radio', { name: 'JavaScript' })).toBeChecked();
  await expect(title).toHaveText(/^\d+% smaller$/);
  await expect(page.locator('#summary-sizes')).toHaveText(/^89 → \d+ bytes$/);
  await expect(page.getByText('Checked: the result is valid JavaScript.')).toBeVisible();
  await expect(status).toHaveText(/^\d+% smaller\. 89 → \d+ bytes\.$/);

  await choose('Spaces');
  await expect(result).toHaveValue(/first\+second/);
  await page.getByLabel('Remove console messages').check();
  await expect(result).not.toHaveValue(/console/);
  await page.getByLabel('Keep license comments').uncheck();
  await expect(result).not.toHaveValue(/License/);
  const plain = await download(page, button('Download'));
  expect([plain.name, String(plain.bytes)]).toEqual(['code.min.js', await result.inputValue()]);

  await page.getByLabel('Make a source map').check();
  await expect(result).toHaveValue(/sourceMappingURL=code\.min\.js\.map$/);
  await expect(page.getByText('Sizes without the source map line.')).toHaveCount(1);
  await button('Download').click();
  const code = await download(page, button('Code: code.min.js'));
  await button('Download').click();
  const map = await download(page, button('Source map: code.min.js.map'));
  expect(String(code.bytes)).toContain(`sourceMappingURL=${map.name}`);
  expect(JSON.parse(map.bytes)).toMatchObject({ file: 'code.min.js', sources: ['code.js'] });

  // A language chosen by hand wins until the code is cleared.
  await choose('HTML');
  await expect(page.getByLabel('Make a source map')).toBeHidden();
  await input.fill('let a = 1;');
  await expect(page.getByRole('radio', { name: 'HTML' })).toBeChecked();
  await expect(title).toHaveText('Not smaller');
  await button('Clear').click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  await button('Undo').click();
  await expect(input).toHaveValue('let a = 1;');
  await expect(page.getByRole('radio', { name: 'HTML' })).toBeChecked();
  await button('Clear').click();
  await input.fill('just some words');
  await expect(page.locator('#language-ask')).toBeVisible();
  await input.fill('.a { width: 100vh; width: 100dvh }');
  await expect(result).toHaveValue(/^\.a\{width:100vh;width:100dvh\}/);

  // Options are remembered, the code is not.
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  expect(saved).toContain('removeConsole');
  expect(saved).not.toMatch(/100dvh|code\.|\.js/);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Spaces' })).toBeChecked();
  expect(requests.map((request) => request.url()).filter((address) => !address.replace('blob:', '').startsWith(new URL(baseURL).origin))).toEqual([]);
  expect(problems).toEqual([]);
});

test('a mistake, and the way to its line', async ({ page }) => {
  await page.goto('./');
  const { input, result, title, button } = ui(page);
  await input.fill('go( 1 );');
  await expect(result).toHaveValue('go(1);');
  // Long lines wrap, so the line is far down. Text from the input is shown as text.
  const before = `${'// '.padEnd(400, 'word ')}\n`.repeat(99);
  await input.fill(`${before}let b = <img src=x onerror=alert(1)>;\n${before}`);
  await expect(title).toHaveText('Can’t be minified');
  await expect(page.locator('#mistake-text')).toContainText('Line 100, column 9:');
  await expect(page.locator('#mistake-line')).toHaveText('let b = <img src=x onerror=alert(1)>;');
  await expect(result).toBeHidden();
  for (const name of ['Copy', 'Download']) await expect(button(name)).toHaveAttribute('aria-disabled', 'true');
  await button('Go to line 100').click();
  await expect(input).toBeFocused();
  const place = await input.evaluate((field) => ({ text: field.value.slice(field.selectionStart, field.selectionStart + 4), share: field.scrollTop / field.scrollHeight }));
  expect(place.text).toBe('<img');
  expect(place.share).toBeGreaterThan(0.4);
  expect(place.share).toBeLessThan(0.55);
});

test('an old result is marked, and never comes late', async ({ page }) => {
  // Each answer of the engine waits until the test lets it go.
  await page.goto('./');
  await page.evaluate(() => {
    const { run } = Engine;
    window.held = [];
    Engine.run = async (job) => {
      const result = await run(job);
      await new Promise((resolve) => { window.held.push(resolve); });
      return result;
    };
  });
  const release = async (count) => {
    await expect.poll(() => page.evaluate(() => window.held.length)).toBe(count);
    await page.evaluate((i) => window.held[i - 1](), count);
  };
  const { input, result, button } = ui(page);
  await input.fill('one( 1 );');
  await release(1);
  await expect(result).toHaveValue('one(1);');
  await input.fill('two( 2 );');
  await expect(page.getByText('Old result')).toBeVisible();
  await expect(result).toHaveValue('one(1);');
  await expect(button('Copy')).toHaveAttribute('aria-disabled', 'true');
  await expect(button('Stop')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.held.length)).toBe(2);
  await input.fill('three( 3 );');
  await release(3);
  await expect(result).toHaveValue('three(3);');
  await page.evaluate(() => window.held[1]());
  await expect(page.getByText('Old result')).toBeHidden();
  await expect(result).toHaveValue('three(3);');
  await input.fill('four( 4 );');
  await button('Stop').click();
  await expect(button('Try again')).toBeFocused();
  await button('Try again').click();
  await release(5);
  await expect(result).toHaveValue('four(4);');
  await expect(input).toBeFocused();
});

test('paste and copy', async ({ page }) => {
  await page.addInitScript(() => {
    let text = null;
    const clipboard = {
      readText: () => (text === null ? Promise.reject(new Error('no')) : Promise.resolve(text)),
      writeText: (value) => { text = value; return Promise.resolve(); },
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard });
  });
  await page.goto('./');
  const { input, button, status } = ui(page);
  await button('Paste').click();
  await expect(input).toBeFocused();
  await expect(page.locator('#source-note')).toHaveText(/^Press (?:Ctrl\+|⌘)V$/);
  await page.getByRole('group', { name: 'Try an example' }).getByRole('button', { name: 'CSS' }).click();
  await button('Copy').click();
  await expect(button('Copied')).toBeVisible();
  await expect(status).toHaveText('Copied');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  await button('Paste').click();
  await expect(input).toHaveValue(copied);
  await button('Undo').click();
  await expect(input).toHaveValue(/^\/\* The cart \*\//);
});

const SITE = [
  file('app.js', 'function add(first, second) { return first + second; }'),
  file('site.css', '.a { color: #ff0000 }'),
  file('broken.js', 'let a = 1;\nlet x y;'),
  file('lib.min.js', 'go( 1 );'),
  file('latin.css', Buffer.from('.ä { color: #ff0000 }', 'latin1')),
  file('data.json', '{}'),
];

test('several files, one of them broken', async ({ page }) => {
  await page.goto('./');
  const { input, result, button, choose, row, status } = ui(page);
  await open(page, SITE[0]);
  await expect(page.getByRole('heading', { name: 'app.js' })).toBeVisible();
  await expect(result).toHaveValue(/^function add/);
  await input.fill('function sum(first, second) { return first + second; }');
  await open(page, SITE.slice(1));
  await expect(page.getByRole('heading', { name: '5 files' })).toBeVisible();
  await expect(page.locator('#notice')).toContainText('1 JSON file was left out. The right tool is JSON Prettify.');
  await expect(row('app.js')).toContainText(/−\d+%/);
  await expect(row('broken.js')).toContainText('▲ Error');
  await expect(row('broken.js')).toContainText('Line 2, column 7:');
  await expect(row('lib.min.js')).toContainText('Already minified');
  await expect(row('latin.css')).toContainText('Not UTF-8');
  // One number for all that stay, and the reason in each row.
  await expect(page.locator('#files-unchanged')).toHaveText('3 stay unchanged');
  await expect(page.locator('#total-note')).toHaveText('3 files go into the ZIP unchanged.');
  await expect(page.locator('.row-name')).toHaveText(['app.js', 'broken.js', 'latin.css', 'lib.min.js', 'site.css']);
  await expect(page.locator('#total-sizes')).toHaveText('75 → 42 bytes in all');
  await expect(status).toHaveText(/^All files are done\./);
  // What was changed in the first layout is still there.
  await row('app.js').click();
  await expect(result).toHaveValue(/^function sum/);
  await choose('Original');
  await expect(page.getByRole('textbox', { name: 'Original code' })).toHaveValue(/^function sum\(first/);
  await choose('Minified');

  await row('app.js').focus();
  await page.keyboard.press('ArrowDown');
  await expect(row('broken.js')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#mistake-text')).toContainText('Line 2, column 7:');
  await button('Go to line 2').click();
  await expect(page.getByRole('textbox', { name: 'Original code' })).toBeFocused();

  await expect(page.locator('#names-warning')).toBeHidden();
  await choose('Smallest');
  await expect(page.locator('#names-warning')).toBeVisible();
  // Nothing uses the function, so nothing of it is left.
  await expect(row('app.js')).toContainText('−100%');
});

test('what was left out is one line, and the ZIP stays in sight', async ({ page }) => {
  await page.goto('./');
  const { button } = ui(page);
  const notice = page.locator('#notice');
  const many = Array.from({ length: 30 }, (_, i) => file(`part${i}.js`, 'go( 1 );'));
  await open(page, [...many, ...['a.json', 'b.svg', 'c.png', 'd.txt'].map((name) => file(name, 'x'))]);
  await button('Details').waitFor();
  for (const [width, height] of [[1024, 768], [768, 1024], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    for (const isOpen of [false, true]) {
      await expect(button('Details')).toHaveAttribute('aria-expanded', String(isOpen));
      await expect(page.getByRole('link', { name: 'SVGStudio' }).first()).toBeVisible();
      await expect(notice.getByRole('link')).toHaveCount(isOpen ? 2 : 0);
      await expect(page.locator('.total').getByRole('button')).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await button('Details').click();
    }
  }
  await page.setViewportSize(PHONES[1]);
  await expect(notice).toContainText('4 files were left out');
  expect((await notice.boundingBox()).height).toBeLessThan(70);
  await button('Details').click();
  await expect(notice.getByRole('link', { name: 'JSON Prettify' })).toBeVisible();
  await button('Close this message').first().click();
  await expect(notice).toBeHidden();
  // Two lines need no button on a computer, and one is enough on a phone.
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, [file('new.js', 'go( 1 );'), file('e.svg', 'x')]);
  await expect(notice.getByRole('link', { name: 'SVGStudio' })).toBeVisible();
  await expect(button('Details')).toBeHidden();
});

test('the first file that can be shown is selected, and an empty one says so', async ({ page }) => {
  await page.goto('./');
  const { row } = ui(page);
  await open(page, [file('b10.js', 'go( 1 );'), file('b2.js', ''), file('a.css', Buffer.from('ä', 'latin1'))]);
  await expect(page.locator('.row-name')).toHaveText(['a.css', 'b2.js', 'b10.js']);
  await expect(row('b2.js')).toHaveAttribute('aria-current', 'true');
  await expect(row('b2.js')).toContainText('Empty0 bytes');
  await expect(row('b2.js').locator('.bar')).toBeHidden();
  await expect(page.locator('#notes')).toHaveText('This file is empty.');
  await expect(page.locator('#files-unchanged')).toHaveText('2 stay unchanged');
  await page.reload();
  await open(page, file('b2.js', ''));
  await expect(page.locator('#summary-title')).toHaveText('Empty');
  await expect(page.locator('#summary-bar')).toHaveCSS('width', '0px');
});

test('of a long file the beginning is shown, and everything is used', async ({ page }) => {
  await page.goto('./');
  const { input, result, button } = ui(page);
  const text = 'go( 1 );\n'.repeat(40_000);
  await open(page, file('long.js', text));
  await expect(page.locator('#source-note')).toContainText('Only the first 200,000 characters are shown');
  await expect(input).toHaveJSProperty('readOnly', true);
  await page.getByRole('radio', { name: 'Spaces' }).click();
  await expect(page.locator('#notes')).toContainText('Only the first 200,000 characters are shown');
  expect(await result.evaluate(({ value }) => value.length)).toBe(200_000);
  const { name, bytes } = await download(page, button('Download'));
  expect([name, String(bytes) === 'go(1);'.repeat(40_000)]).toEqual(['long.min.js', true]);
  await button('Clear').click();
  await expect(input).toHaveJSProperty('readOnly', false);
});

test('files can be removed, and come back', async ({ page }) => {
  await page.goto('./');
  const { input, result, button, row } = ui(page);
  await open(page, SITE.slice(0, 2));
  await row('site.css').click();
  await expect(result).toHaveValue('.a{color:red}');
  await page.keyboard.press('Delete');
  await expect(page.getByRole('heading', { name: 'app.js' })).toBeVisible();
  await expect(input).toBeFocused();
  await button('Undo').click();
  await expect(row('site.css')).toHaveAttribute('aria-current', 'true');
  await button('Paste code').click();
  await expect(input).toHaveValue('');
  await button('Undo').click();
  await expect(row('app.js')).toContainText('%');
  await expect(page.getByRole('heading', { name: '2 files' })).toBeVisible();
});

test('a dropped folder becomes a ZIP', async ({ page }) => {
  await page.goto('./');
  const many = Object.fromEntries(Array.from({ length: 230 }, (_, i) => [`part${i}.js`, `go( ${i} );`]));
  expect(await drop(page, '#input', { site: { js: many, 漢字: { 'ä.css': '.a { top: 0px }' }, 'bad.js': 'let', 'logo.svg': '<svg/>', 'notes.txt': 'x', node_modules: { 'x.js': 'x' } } })).toBe(true);
  await expect(page.getByRole('heading', { name: '232 files' })).toBeVisible();
  await expect(page.locator('#notice')).toContainText('1 folder was left out: node_modules.');
  await expect(page.locator('#notice-summary')).toHaveText('2 files and 1 folder were left out');
  await page.getByLabel('Make a source map').check();
  const button = page.getByRole('button', { name: 'Download all (.zip)' });
  await expect(button).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
  await expect(page.locator('#total-note')).toHaveText(/^1 file goes into the ZIP unchanged\. Sizes without the source map line\.$/);
  const { name, bytes } = await download(page, button);
  expect(name).toBe('site-minified.zip');
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const names = Object.keys(zip.files).filter((path) => !path.endsWith('/'));
  expect(names.filter((path) => !path.endsWith('.map'))).toHaveLength(232);
  expect(await zip.file('site/js/part229.js').async('string')).toBe('go(229);\n//# sourceMappingURL=part229.js.map');
  expect(JSON.parse(await zip.file('site/js/part229.js.map').async('string')).file).toBe('part229.js');
  expect(await zip.file('site/漢字/ä.css').async('string')).toMatch(/^\.a\{top:0\}/);
  expect(await zip.file('site/bad.js').async('string')).toBe('let');
  await page.getByLabel('Add .min to the names').check();
  const second = await JSZip.loadAsync((await download(page, button)).bytes);
  expect(Object.keys(second.files)).toEqual(expect.arrayContaining(['site/js/part0.min.js', 'site/js/part0.min.js.map', 'site/bad.js']));
});

test.describe('on a phone', () => {
  test.use({ viewport: PHONES[0], hasTouch: true });

  test('one part at a time, and Back closes a file', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => 'go( 1 );' } }));
    await page.goto('./');
    const { input, result, button, row } = ui(page);
    await button('Paste').click();
    await expect(result).toHaveValue('go(1);');
    await expect(button('Minified')).toBeFocused();
    await expect(input).toBeHidden();
    await button('Options').click();
    await expect(page.getByRole('radio', { name: 'Safe' })).toBeVisible();
    await button('Your code').click();
    await input.click();
    // With the keyboard open, less is left. The buttons stay below the field.
    await page.setViewportSize({ width: 390, height: 500 });
    const [field, bottom] = await Promise.all([input.boundingBox(), page.locator('#bottom').boundingBox()]);
    expect(field.height).toBeGreaterThan(50);
    expect(field.y + field.height).toBeLessThanOrEqual(bottom.y);
    await page.setViewportSize(PHONES[0]);

    await open(page, SITE.slice(0, 3));
    await expect(row('app.js')).toBeVisible();
    await expect(result).toBeHidden();
    await row('site.css').click();
    await expect(result).toHaveValue('.a{color:red}');
    await expect(button('Back')).toBeFocused();
    await page.goBack();
    await expect(row('site.css')).toBeFocused();
    await row('app.js').click();
    await button('Back').click();
    await expect(result).toBeHidden();
    await expect(row('app.js')).toBeFocused();
    // The focus is not lost when the layout changes.
    await button('Options').focus();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('#main')).toBeFocused();
    await expect(result).toBeVisible();
  });
});
