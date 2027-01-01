# MinifyLab

Makes JavaScript, CSS and HTML smaller in your browser. Nothing is uploaded.

It will be at https://xitas.github.io/minifylab/. License: [PolyForm Noncommercial 1.0.0](LICENSE).

## Development

- `npm ci`, then `npm run serve` opens the page at http://127.0.0.1:8817/minifylab/. There is no build step.
- `npm test` runs the unit tests, `npm run test:slow` the long ones, `npm run test:browser` the ones in Chromium and Firefox.
- `npm run vendor` makes the minifiers in `assets/vendor` again after a new version in `package.json`. Their licenses are in [LICENSES.txt](assets/vendor/LICENSES.txt).
- `npm run perf` measures 1 MB of each language.
