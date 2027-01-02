'use strict';

// Makes everything in media/ with Playwright's Chromium:
//
//   hero-dark.png        the example, made smaller
//   hero-light.png       several files, with made-up code
//   social-preview.png   1280 by 640, for links to the page and the repository
//
// The pictures are not for the app itself, which never loads them.
// Usage: npm run media
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { loadScripts } = require('../tests/unit/helpers.js');
const { loadEngine } = require('../tests/unit/engine.js');
const { createServer, listen } = require('./serve.js');

const OUTPUT = path.join(__dirname, '..', 'media');
const ICON = path.join(__dirname, '..', 'assets', 'icons', 'icon.svg');

// A made-up site of a tea shop.
const SITE = {
  'shop/index.html': `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Tea shop</title>
    <link rel="stylesheet" href="css/shop.css">
  </head>
  <body>
    <!-- Filled by js/cart.js -->
    <h1>Our teas</h1>
    <ul id="teas">
      <li>Green tea</li>
      <li>Black tea</li>
    </ul>
    <script src="js/cart.js"></script>
  </body>
</html>
`,
  'shop/css/shop.css': `/* Colors and sizes of the shop */
.shop {
  display: grid;
  gap: 1.0rem;
  color: #336699;
  background-color: #ffffff;
}

.shop .price {
  font-weight: bold;
  margin: 0px 0px 0px 0px;
  transition: color 200ms ease;
}

@media (min-width: 40rem) {
  .shop {
    grid-template-columns: 1fr 1fr;
  }
}
`,
  'shop/js/cart.js': `// The cart of the tea shop
const cart = new Map();

/** Adds a tea, or one more of it. */
function addTea(tea, amount = 1) {
  const before = cart.get(tea.id);
  const entry = before ?? { tea, amount: 0 };
  entry.amount += amount;
  cart.set(tea.id, entry);
  showTotal();
}

/** Writes the price of everything in the cart. */
function showTotal() {
  let total = 0;
  for (const { tea, amount } of cart.values()) {
    total += tea.price * amount;
  }
  const label = document.querySelector('#total');
  label.textContent = \`\${total.toFixed(2)} EUR\`;
}
`,
  'shop/js/search.js': `// Finds teas by their name
function findTeas(teas, words) {
  const wanted = words.trim().toLowerCase().split(/\\s+/);
  return teas.filter((tea) => {
    const title = tea.title.toLowerCase();
    return wanted.every((word) => title.includes(word));
  });
}
`,
};

const SNIPPET = `.cart {
  color: #ff0000;
  margin: 0px 0px 0px 0px;

  & .total {
    font-weight: bold;
  }
}`;

async function social() {
  const { Minify } = loadEngine();
  const { Sizes } = loadScripts(['Sizes']);
  const { code, sizes } = await Minify.run({ text: SNIPPET, language: 'css' });
  // The colors of the header in the dark theme.
  const icon = fs.readFileSync(ICON, 'utf8').replace('#222222', '#e8e8e8').replace('#f2f2f2', '#1c1c1c');
  const write = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return `<!DOCTYPE html><meta charset="utf-8"><style>
    body { margin: 0; width: 1280px; height: 640px; box-sizing: border-box; padding: 0 72px 0 96px; display: flex; align-items: center;
      justify-content: space-between; background: #1c1c1c; color: #e8e8e8; font-family: "Segoe UI", system-ui, sans-serif; }
    .brand { display: flex; align-items: center; gap: 24px; }
    .brand svg { width: 100px; height: 100px; }
    h1 { margin: 0; font-size: 76px; font-weight: 700; letter-spacing: -1px; }
    p { margin: 32px 0 0; font-size: 34px; line-height: 1.45; color: #ababab; }
    .card { width: 470px; box-sizing: border-box; padding: 28px; background: #272727; border-radius: 18px; }
    pre { margin: 0; font: 20px/1.4 "Cascadia Mono", Consolas, monospace; color: #ababab; white-space: pre-wrap; overflow-wrap: anywhere; }
    .bar { height: 10px; margin: 20px 0; background: #4a4a4a; border-radius: 5px; }
    .bar div { height: 100%; width: ${(sizes.after / sizes.before) * 100}%; background: #e8e8e8; border-radius: 5px; }
    .size { display: flex; justify-content: space-between; align-items: baseline; margin-top: 20px; font-size: 22px; color: #ababab; }
    .size b { font-size: 30px; color: #e8e8e8; }
    .after { color: #e8e8e8; }
  </style><body>
    <div><div class="brand">${icon}<h1>MinifyLab</h1></div>
    <p>Make JavaScript, CSS<br>and HTML smaller.<br>Nothing leaves your device.</p></div>
    <div class="card"><pre>${write(SNIPPET)}</pre>
      <div class="size"><b>${Sizes.smaller(sizes)}</b><span>${Sizes.change(sizes)}</span></div>
      <div class="bar"><div></div></div>
      <pre class="after">${write(code)}</pre></div>
  </body>`;
}

async function main() {
  fs.mkdirSync(OUTPUT, { recursive: true });
  const server = createServer();
  const url = await listen(server);
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  const save = async (page, name) => {
    const file = path.join(OUTPUT, name);
    await page.screenshot({ path: file });
    console.log(`media/${name}: ${Math.round(fs.statSync(file).size / 1024)} KB`);
  };
  const open = async (colorScheme) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, colorScheme, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US' });
    const page = await context.newPage();
    await page.goto(url);
    return page;
  };
  try {
    const dark = await open('dark');
    await dark.locator('[data-example="js"]').click();
    await dark.getByText('Checked:').waitFor();
    await dark.mouse.move(0, 0);
    await dark.locator('#main').evaluate((node) => node.focus());
    await save(dark, 'hero-dark.png');

    const light = await open('light');
    // As if the folder had been dropped.
    await light.evaluate((site) => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      const items = Object.entries(site).map(([name, text]) => ({
        kind: 'file',
        webkitGetAsEntry: () => ({ name, fullPath: `/${name}`, isDirectory: false, file: (resolve) => resolve(new File([text], name.split('/').at(-1))) }),
      }));
      event.dataTransfer = { types: ['Files'], files: [], items };
      document.body.dispatchEvent(event);
    }, SITE);
    await light.locator('.row').filter({ hasText: 'cart.js' }).click();
    await light.getByText(/bytes in all|KB in all/).waitFor();
    await light.getByText('Checked:').waitFor();
    await light.mouse.move(0, 0);
    await light.locator('#main').evaluate((node) => node.focus());
    await save(light, 'hero-light.png');

    const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
    await page.setContent(await social());
    await save(page, 'social-preview.png');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
