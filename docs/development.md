# Development

There is no build step. Open `index.html`, or run a server:

```bash
npm ci
npm run serve
```

The page is then at http://127.0.0.1:8817/minifylab/. Offline use and installing only work with a server.

**After changing any file that the page loads, run `node tools/sw-version.js`.** It renews the list of files for offline use, with their checksums. `npm test` fails until then. The local server's page is saved for offline use too, so press **Reload** on it to see a change.

## Commands

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests in Node |
| `npm run test:slow` | Long tests: random code, lodash, Vue and other real files |
| `npm run test:browser` | Browser tests in Chromium and Firefox |
| `npm run test:browser:chromium` | The same in Chromium only |
| `npm run test:browser:firefox` | The same in Firefox only |
| `npm run test:browser:webkit` | The main paths, the policy and offline use in WebKit, the engine of Safari |
| `npm run test:a11y` | Accessibility rules with axe, in both themes, on a computer and a phone |
| `npm run serve` | The local server |
| `npm run vendor` | Makes the minifiers in `assets/vendor` again, after a new version in `package.json` |
| `npm run media` | Makes the pictures in `media/` |
| `npm run perf` | Measures 1 MB of each language |
| `node tools/make-icons.js` | Draws all icons from `assets/icons/icon.svg` |
| `node tools/sw-version.js` | Renews the version on the page and the files for offline use |
| `node tools/csp-hash.js` | Updates the policy after changing an inline script |

The browser tests need `npx playwright install chromium firefox webkit` once.

## How it works

- Plain scripts, each with one global. `assets/js/screen.js` is the page; `engine.js` starts the worker; `minify.js` runs in it and calls `minify-js.js`, `minify-css.js` or `minify-html.js`.
- The worker starts from a blob, so that it gets the Content-Security-Policy of the page.
- `assets/vendor` is made by `npm run vendor`. Never change it by hand.
- `sw.js` saves all files of one version or none. A new version waits for **Reload**, and not while another tab still has the old one open. It deletes only caches that begin with `minifylab-`, because other tools share the address.

## A new version

1. Change `version` with `npm version <version> --no-git-tag-version`.
2. Run `node tools/sw-version.js`, which writes it into the page and the service worker.
3. Describe it in `CHANGELOG.md`.
4. Run all tests.
