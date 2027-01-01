'use strict';

// Measures how long 1 MB of each language takes, in the worker of the page.
// Usage: npm run perf
const fs = require('node:fs');
const path = require('node:path');
const { chromium, firefox } = require('@playwright/test');
const { createServer, listen } = require('./serve.js');

const MB = 1_000_000;
const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'node_modules', name), 'utf8');

// Real files, one after the other, up to 1 MB. Each copy is a little different.
function fill(text, change) {
  let all = '';
  for (let i = 0; all.length + text.length <= MB; i++) all += change(text, i);
  return all;
}

const page = read('reveal.js/demo.html').match(/<body>([\s\S]*)<\/body>/)[1];
const TEXTS = {
  js: [read('vue/dist/vue.global.js'), read('bootstrap/dist/js/bootstrap.js'), read('bootstrap/dist/js/bootstrap.bundle.js')].join('\n').slice(0, 2 * MB),
  css: fill(read('bootstrap/dist/css/bootstrap.css'), (text, i) => text.replaceAll('.', i ? `.x${i}-` : '.').replace(/(\d)\.x\d+-(\d)/g, '$1.$2')),
  html: `<!DOCTYPE html><html><head><title>x</title></head><body>${fill(page, (text, i) => text.replaceAll('id="', `id="x${i}`))}</body></html>`,
};

async function main() {
  const server = createServer();
  const url = await listen(server);
  for (const browserType of [chromium, firefox]) {
    const browser = await browserType.launch();
    const tab = await browser.newPage();
    for (const [language, text] of Object.entries(TEXTS)) {
      for (const level of ['spaces', 'safe', 'smallest']) {
        await tab.goto(url);
        const { time, result } = await tab.evaluate(async (job) => {
          await Engine.run({ text: job.language === 'html' ? '<p>a   b</p>' : ' ', language: job.language }); // Loads the files.
          const start = performance.now();
          const result = await Engine.run(job);
          return { time: performance.now() - start, result };
        }, { text, language, options: { level } });
        const { sizes, error, gzip, warnings } = result;
        console.log(browserType.name(), language, level, `${(time / 1000).toFixed(1)} s`, error?.message ?? `${sizes.before} → ${sizes.after}, gzip ${gzip.before} → ${gzip.after}, ${warnings.length} warnings`);
      }
    }
    await browser.close();
  }
  server.close();
}

main();
