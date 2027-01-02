'use strict';

// Offline use, a new version, and the other tools that share the address.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const JSZip = require('jszip');
const { test, expect } = require('@playwright/test');
const { createServer, listen } = require('../../tools/serve.js');
const { write } = require('../../tools/sw-version.js');
const { DESKTOP, PHONES, checkPhone, watch } = require('./helpers.js');

const ROOT = path.join(__dirname, '..', '..');

test.use({ serviceWorkers: 'allow', viewport: DESKTOP });

const button = (page, name) => page.getByRole('button', { name, exact: true });
const input = (page) => page.getByRole('textbox', { name: 'Your code' });
const result = (page) => page.getByRole('textbox', { name: 'Minified code' });
const isReady = (page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');

// What the other tools may have saved at the same address.
const OTHERS = { caches: ['svgstudio-shell-1', 'my-minifylab-1', 'regexlab-2'], items: { 'svgstudio.theme': '"dark"', theme: 'light', 'regexlab.flags': 'g' } };
const addOthers = (page) => page.evaluate(async ({ caches: names, items }) => {
  for (const name of names) await (await caches.open(name)).put('/other/file', new Response('keep'));
  for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value);
}, OTHERS);

async function checkStorage(page, cache) {
  const saved = await page.evaluate(async () => {
    const files = {};
    for (const name of await caches.keys()) files[name] = (await (await caches.open(name)).keys()).length;
    return { files, items: { ...localStorage } };
  });
  const { [cache]: own, ...others } = saved.files;
  expect(own).toBeGreaterThan(30);
  expect(others).toEqual(Object.fromEntries(OTHERS.caches.map((name) => [name, 1])));
  const mine = Object.keys(saved.items).filter((key) => key.startsWith('minifylab.'));
  for (const key of mine) expect(['minifylab.options', 'minifylab.theme']).toContain(key);
  expect(Object.fromEntries(Object.entries(saved.items).filter(([key]) => !mine.includes(key)))).toEqual(OTHERS.items);
}

test('works offline after one visit, and a new version waits for Reload', async ({ page, context }) => {
  // A copy of the app, to publish a new version of.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'minifylab-site-'));
  for (const name of ['index.html', 'manifest.webmanifest', 'sw.js', 'package.json', 'assets']) fs.cpSync(path.join(ROOT, name), path.join(root, name), { recursive: true });
  const nameOf = ({ version, build }) => `minifylab-${version}-${build}`;
  const first = nameOf(write(root));
  const server = createServer(root);
  const url = await listen(server);
  // Without a server, no request can succeed, whatever the browser means by "offline".
  const disconnect = () => {
    server.close();
    server.closeAllConnections();
  };
  const connect = () => new Promise((resolve) => { server.listen(new URL(url).port, '127.0.0.1', resolve); });
  const { problems } = watch(page);
  const bar = page.locator('#update');

  try {
    await page.goto(url);
    await isReady(page);
    await addOthers(page);
    await expect(bar).toBeHidden();

    await test.step('offline, all three languages, the worker and the ZIP', async () => {
      disconnect();
      const opened = page.waitForEvent('worker', (worker) => worker.url().startsWith('blob:'));
      await page.reload();
      for (const [text, code] of [
        ['.a { color: #ff0000 }', '.a{color:red}'],
        ['<p>a   b</p>\n<script>go( 1 );</script>', '<p>a b</p> <script>go(1);</script>'],
        ['go( 1 );', 'go(1);'],
      ]) {
        await input(page).fill(text);
        await expect(result(page)).toHaveValue(code);
      }
      expect(await page.evaluate(() => Engine.way())).toBe('blob');
      // The saved page gives its policy to the worker, like the one from the server.
      expect(await (await opened).evaluate(async () => {
        const list = [];
        const note = ({ effectiveDirective }) => list.push(effectiveDirective);
        self.addEventListener('securitypolicyviolation', note);
        for (const address of [`${self.workerBase}worker.js`, 'https://example.com/']) await fetch(address).then(() => list.push('sent'), () => {});
        try {
          importScripts('https://example.com/a.js');
          list.push('sent');
        } catch {}
        try {
          list.push((0, eval)('"sent"'));
        } catch {}
        await new Promise((resolve) => { setTimeout(resolve); });
        return list.map((name) => name.replace(/-elem$/, ''));
      })).toEqual(expect.arrayContaining(['connect-src', 'connect-src', 'script-src']));
      problems.length = 0; // The browser reports what the policy stopped.

      await page.locator('#file-field').setInputFiles(['a.js', 'b.css', 'c.html'].map((name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name === 'b.css' ? '.a { top: 0px }' : name === 'a.js' ? 'go( 1 );' : '<p>a   b</p>') })));
      await expect(page.locator('#total-sizes')).toContainText('in all');
      const all = page.getByRole('button', { name: 'Download all (.zip)' });
      await expect(all).toHaveAttribute('aria-disabled', 'false');
      const [saved] = await Promise.all([page.waitForEvent('download'), all.click()]);
      const zip = await JSZip.loadAsync(fs.readFileSync(await saved.path()), { checkCRC32: true });
      expect(await Promise.all(['a.js', 'b.css', 'c.html'].map((name) => zip.file(name).async('string')))).toEqual(['go(1);', '.a{top:0}', '<p>a b</p>']);
      await checkStorage(page, first);
      await connect();
    });

    let second;
    await test.step('a file that fails leaves the old version as it is', async () => {
      await page.reload();
      const change = (name) => fs.writeFileSync(path.join(root, name), `window.isNew = true;\n${fs.readFileSync(path.join(root, name), 'utf8')}`);
      change('assets/js/app.js');
      const terser = path.join(root, 'assets/vendor/terser.js');
      fs.appendFileSync(terser, '\nVendorJs.isNew = true;\n');
      second = nameOf(write(root));
      expect(second).not.toBe(first);
      const app = fs.readFileSync(path.join(root, 'assets/js/app.js'));
      const update = () => page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        // Some browsers give an error when the new one can't be installed.
        const installed = new Promise((resolve) => {
          registration.addEventListener('updatefound', () => {
            const worker = registration.installing;
            worker.addEventListener('statechange', () => resolve(worker.state), { once: true });
          }, { once: true });
        });
        await registration.update().catch(() => {});
        return installed;
      });
      fs.rmSync(path.join(root, 'assets/js/app.js'));
      expect(await update()).toBe('redundant');
      // Or as if an old one were still on the server.
      fs.copyFileSync(path.join(ROOT, 'assets/js/app.js'), path.join(root, 'assets/js/app.js'));
      expect(await update()).toBe('redundant');
      await expect(bar).toBeHidden();
      problems.length = 0; // The browser reports the files that don't fit.
      fs.writeFileSync(path.join(root, 'assets/js/app.js'), app);
      expect(await update()).toBe('installed');
    });

    await test.step('a new version waits, and is never mixed with the old one', async () => {
      await expect(bar).toContainText('A new version is ready.');
      await expect(bar).not.toContainText('loses');
      await page.reload();
      await expect(bar).toBeVisible();
      expect(await page.evaluate(() => window.isNew)).toBeUndefined();
      await input(page).fill('work( 1 );');
      await expect(result(page)).toHaveValue('work(1);');
      await expect(bar).toContainText('Reloading loses your code.');

      // Another tab still loads its files from the old version.
      const other = await context.newPage();
      await other.goto(url);
      await input(other).fill('other( 1 );');
      await button(page, 'Reload').click();
      await expect(bar).toContainText('open in another tab');
      await expect(input(page)).toHaveValue('work( 1 );');
      await expect(result(other)).toHaveValue('other(1);');
      expect(await other.evaluate(async () => {
        const script = document.createElement('script');
        script.src = 'assets/vendor/terser.js';
        document.head.append(script);
        await new Promise((resolve, reject) => { Object.assign(script, { onload: resolve, onerror: reject }); });
        return [typeof VendorJs.minify, 'isNew' in VendorJs, 'isNew' in window];
      })).toEqual(['function', false, false]);
      await other.close();
    });

    await test.step('Reload brings it', async () => {
      await expect.poll(async () => {
        if (await bar.isVisible()) await button(page, 'Reload').click();
        return page.evaluate(() => window.isNew === true).catch(() => false);
      }).toBe(true);
      await isReady(page);
      await expect(bar).toBeHidden();
      await input(page).fill('go( 2 );');
      await expect(result(page)).toHaveValue('go(2);');
      await expect.poll(() => page.evaluate(() => caches.keys())).toHaveLength(OTHERS.caches.length + 1);
      await checkStorage(page, second);
    });
    expect(problems).toEqual([]);
  } finally {
    disconnect();
    fs.rmSync(root, { recursive: true });
  }
});

test('offers to install, and the bar fits a phone', async ({ page }) => {
  await page.setViewportSize(PHONES[0]);
  await page.goto('./');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');
  // A browser offers it only to a person, so the test makes the offer itself.
  const offer = () => page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = () => { window.prompted = (window.prompted ?? 0) + 1; };
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  await button(page, 'More actions').click();
  await expect(button(page, 'Install app')).toBeHidden();
  expect(await offer()).toBe(true);
  await button(page, 'Install app').click();
  expect(await page.evaluate(() => window.prompted)).toBe(1);
  await button(page, 'More actions').click();
  await expect(button(page, 'Install app')).toBeHidden();
  await page.keyboard.press('Escape');

  await input(page).fill('go( 1 );');
  await page.evaluate(() => {
    document.getElementById('update-text').textContent = 'A new version is ready. Reloading loses your code.';
    document.getElementById('update').hidden = false;
  });
  for (const size of PHONES) {
    await page.setViewportSize(size);
    await checkPhone(page);
    await expect(button(page, 'Reload')).toBeInViewport({ ratio: 1 });
    const [field, bottom] = await Promise.all([input(page).boundingBox(), page.locator('#bottom').boundingBox()]);
    expect(field.height).toBeGreaterThan(50);
    expect(field.y + field.height).toBeLessThanOrEqual(bottom.y);
  }
});

test('opened from the disk, it works without any of this', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'One browser with workers from files and one without are enough.');
  const { problems } = watch(page);
  await page.goto(require('node:url').pathToFileURL(path.join(ROOT, 'index.html')).href);
  await input(page).fill('go( 1 );');
  await expect(result(page)).toHaveValue('go(1);');
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
  expect(problems).toEqual([]);
});
