'use strict';

// Makes assets/vendor from the exact versions in package-lock.json: one file for
// each language, the licenses of everything inside, and a list with versions and
// checksums. tests/unit/vendor.test.js fails if they don't match.
// Usage: npm run vendor
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const zlib = require('node:zlib');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'vendor');
const SHIMS = path.join(__dirname, 'vendor');
const SEPARATOR = `\n\n${'='.repeat(78)}\n`;

const BUNDLES = {
  js: { file: 'terser.js', global: 'VendorJs', main: 'terser' },
  css: { file: 'cssnano.js', global: 'VendorCss', main: 'cssnano' },
  html: { file: 'html-minifier.js', global: 'VendorHtml', main: 'html-minifier-terser' },
};

// Modules that are replaced, by the language that they belong to.
const shim = (name) => path.join(SHIMS, `shim-${name}.js`);
const REPLACED = {
  js: {},
  css: {
    path: shim('path'),
    url: shim('path'),
    fs: shim('unused'),
  },
  html: { terser: shim('unused'), 'clean-css': shim('unused'), relateurl: shim('unused') },
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const readPackage = (name) => readJson(path.join(ROOT, 'node_modules', name, 'package.json'));
const sha256 = (content) => crypto.createHash('sha256').update(content).digest('hex');

// cssnano asks browserslist which browsers to support. All its data would be most
// of the file, and the question is always the same: cssnano's own default, with a
// fixed date. So the file has only the answer, and the names of these browsers
// where cssnano checks that it knows them.
async function browserAnswers() {
  const browserslist = require('browserslist');
  const { defaultTargetsQuery } = await import(pathToFileURL(path.join(ROOT, 'node_modules', 'cssnano', 'src', 'utils', 'browserTargets.js')));
  const browsers = browserslist(defaultTargetsQuery);
  const agents = {};
  for (const browser of browsers) {
    const [name, version] = browser.split(' ');
    (agents[name] ??= { versions: [] }).versions.push(version);
  }
  return {
    browserslist: `const browsers = ${JSON.stringify(browsers)};
      const browserslist = (query) => {
        if (query !== ${JSON.stringify(defaultTargetsQuery)}) throw new Error('Only the default browsers are known');
        return browsers;
      };
      browserslist.loadConfig = () => undefined;
      export default browserslist;`,
    'caniuse-lite/dist/unpacker/agents.js': `export const agents = ${JSON.stringify(agents)};`,
  };
}

async function replacePlugin(language) {
  const answers = language === 'css' ? await browserAnswers() : {};
  return {
    name: 'replace',
    setup(build) {
      build.onResolve({ filter: /^[a-z]/ }, ({ path: name, kind }) => {
        if (kind === 'entry-point') return null;
        if (name in answers) return { path: name, namespace: 'answers' };
        if (name in REPLACED[language]) return { path: REPLACED[language][name] };
        // Only the files that terser's package does not list for others.
        if (name.startsWith('terser/lib/')) return { path: path.join(ROOT, 'node_modules', name) };
        return null;
      });
      // Names that must stay when properties are shortened, which the app never does.
      build.onResolve({ filter: /\/domprops\.js$/ }, () => ({ path: shim('unused') }));
      // PostCSS says that browsers have no source maps, but they can.
      build.onResolve({ filter: /^source-map-js$/ }, () => ({ path: require.resolve('source-map-js') }));
      build.onLoad({ filter: /.*/, namespace: 'answers' }, ({ path: name }) => ({ contents: answers[name] }));
    },
  };
}

// The packages that files of this build come from.
function packagesOf(metafile) {
  const names = new Set();
  for (const output of Object.values(metafile.outputs)) {
    for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
      if (input.startsWith('(disabled):')) continue; // Left out by the package itself.
      const name = input.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1];
      if (name && bytesInOutput > 0) names.add(name);
      if (input.includes('node_modules/') && input.lastIndexOf('node_modules/') > 0) throw new Error(`A second version of a package: ${input}`);
    }
  }
  return [...names].sort();
}

const licenseFile = (name) => {
  const folder = path.join(ROOT, 'node_modules', name);
  const file = fs.readdirSync(folder).find((entry) => /^licen[cs]e/i.test(entry));
  if (!file) throw new Error(`${name} has no license file`);
  return fs.readFileSync(path.join(folder, file), 'utf8').replace(/\r\n?/g, '\n').trim();
};

// Notices inside files, which the package's license does not repeat.
function noticesOf(metafile) {
  const notices = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    if (!input.startsWith('node_modules/')) continue;
    const source = fs.readFileSync(path.join(ROOT, input), 'utf8').replace(/\r\n?/g, '\n');
    for (const [comment] of source.matchAll(/\/\*[\s\S]*?\*\//g)) {
      if (/^\/\*!|@license|mozilla public license/i.test(comment)) notices.add(`${input.replace('node_modules/', '')}:\n${comment}`);
    }
  }
  return [...notices].sort();
}

async function bundle(language) {
  const { file, global, main } = BUNDLES[language];
  const { version } = readPackage(main);
  const result = await esbuild.build({
    absWorkingDir: ROOT,
    entryPoints: [`tools/vendor/${language}.js`],
    bundle: true,
    write: false,
    metafile: true,
    minify: true,
    format: 'iife',
    globalName: global,
    platform: 'browser',
    target: 'es2024',
    charset: 'ascii',
    legalComments: 'none',
    define: { 'import.meta.url': '"file:///"', 'process.env.NODE_ENV': '"production"', 'process.env.LANG': '""' },
    banner: { js: `/* ${main} ${version}, made by "npm run vendor". Licenses: LICENSES.txt */` },
    outfile: `assets/vendor/${file}`,
    logLevel: 'error',
    plugins: [await replacePlugin(language)],
  });
  return { file, main, code: Buffer.from(result.outputFiles[0].contents), packages: packagesOf(result.metafile), notices: noticesOf(result.metafile) };
}

// Everything in assets/vendor: { name: content }.
async function makeFiles() {
  const bundles = await Promise.all(Object.keys(BUNDLES).map(bundle));
  const describe = (name) => {
    const { version, license } = readPackage(name);
    return { name, version, license };
  };
  const list = {
    note: 'Made by "npm run vendor". Do not edit.',
    esbuild: readPackage('esbuild').version,
    files: Object.fromEntries(
      bundles.map(({ file, code, packages }) => [
        file,
        { bytes: code.length, gzip: zlib.gzipSync(code, { level: 9 }).length, sha256: sha256(code), packages: packages.map(describe) },
      ]),
    ),
    // Only an answer of these is inside, not the packages.
    data: ['browserslist', 'baseline-browser-mapping'].map(describe),
  };
  const names = [...new Set(bundles.flatMap(({ packages }) => packages))].sort();
  const entry = (name) => {
    const { version, license } = readPackage(name);
    const files = bundles.filter(({ packages }) => packages.includes(name)).map(({ file }) => file);
    return `${name} ${version} (${license})\nIn: ${files.join(', ')}\n\n${licenseFile(name)}`;
  };
  const from = list.data.map(({ name, version, license }) => `- ${name} ${version} (${license})`).join('\n');
  const licenses = [
    'The files in this folder contain the packages below. Each has its own license.',
    ...names.map(entry),
    `Data about browsers\nIn: cssnano.js\n\nWhich browsers know a CSS feature is from caniuse-lite, listed above, with data of\nhttps://caniuse.com (CC BY 4.0). The list of browsers to support is the answer of\nthese packages, which are not inside themselves:\n${from}`,
    `Notices inside the files\n\n${[...new Set(bundles.flatMap(({ notices }) => notices))].join('\n\n')}`,
  ].join(SEPARATOR);
  return {
    ...Object.fromEntries(bundles.map(({ file, code }) => [file, code])),
    'LICENSES.txt': Buffer.from(`${licenses}\n`),
    'vendor.json': Buffer.from(`${JSON.stringify(list, null, 2)}\n`),
  };
}

module.exports = { BUNDLES, OUT, makeFiles, sha256 };

if (require.main === module) {
  makeFiles().then((files) => {
    fs.mkdirSync(OUT, { recursive: true });
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), content);
    for (const [name, { bytes, gzip, packages }] of Object.entries(JSON.parse(files['vendor.json']).files)) {
      console.log(`${name}: ${Math.round(bytes / 1024)} KB, ${Math.round(gzip / 1024)} KB gzip, ${packages.length} packages`);
    }
  });
}
