'use strict';

// The engine in Node: the page's own scripts with the files of assets/vendor, as
// in a worker. Returns their globals.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT } = require('./helpers.js');

const SCRIPTS = ['code-error', 'language', 'templates', 'vendor', 'measure', 'minify-js', 'css-check', 'minify-css', 'html-check', 'minify-html', 'minify'];
const GLOBALS = ['CodeError', 'Language', 'Templates', 'Vendor', 'Measure', 'MinifyJs', 'CssCheck', 'MinifyCss', 'HtmlCheck', 'MinifyHtml', 'Minify'];

function loadEngine(changes = {}) {
  const loaded = [];
  const context = vm.createContext({ console, TextEncoder, Blob, CompressionStream, URL, atob, btoa, performance, ...changes });
  context.importScripts = (address) => {
    loaded.push(path.basename(address));
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'js', address), 'utf8'), context);
  };
  for (const name of SCRIPTS) vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'js', `${name}.js`), 'utf8'), context, { filename: `${name}.js` });
  return { ...vm.runInContext(`({ ${GLOBALS.join(', ')} })`, context), loaded, context };
}

module.exports = { SCRIPTS, loadEngine };
