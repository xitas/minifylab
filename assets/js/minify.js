'use strict';

// One function for all languages. It runs in a worker, and on the page if there
// is none.
const Minify = (() => {
  const LEVELS = ['spaces', 'safe', 'smallest'];
  const DEFAULTS = { level: 'safe', removeConsole: false, keepLicenses: true, sourceMap: false };
  const RUNNERS = {
    js: (vendor, text, options) => MinifyJs.run(vendor, text, options),
    css: (vendor, text, options) => MinifyCss.run(vendor, text, options),
    html: (vendor, text, options) => MinifyHtml.run(vendor, text, options, Vendor.load),
  };
  const ENDINGS = { js: 'js', css: 'css' };

  // Takes { text, language, fileName, options }; without a language, it is
  // recognized. Returns one of
  // { ok: true, language, code, isSmaller, isChecked, sizes, gzip, warnings, map }
  // { ok: false, language, error: { message, line, column, excerpt } }
  // `sizes` and `gzip` are { before, after }; without gzip in this browser, null.
  // They leave out the line that names the source map.
  // `isChecked` tells that the code was read by the parser of its language, or that
  // the page was compared with the original. `map` is the source map as a text, or
  // null.
  async function run({ text, language: chosen = null, fileName = '', options: given = {} }) {
    const options = { ...DEFAULTS, ...given };
    if (!LEVELS.includes(options.level)) throw new RangeError(`Unknown level: ${options.level}`);
    const language = chosen ?? Language.detect(text, fileName);
    // The mark at the beginning of some files tells the encoding, so it stays.
    const mark = text.startsWith('\uFEFF') ? '\uFEFF' : '';
    const source = text.slice(mark.length);
    try {
      if (!language) throw new CodeError('This could be JavaScript, CSS or HTML. Choose the language.');
      if (!(language in RUNNERS)) throw new RangeError(`Unknown language: ${language}`);
      const filename = fileName.split(/[\\/]/).at(-1) || `input.${ENDINGS[language] ?? 'html'}`;
      const isModule = /\.mjs$/i.test(fileName) ? true : undefined;
      const result = source.trim() === '' ? { code: source, map: null, warnings: [], isChecked: false } : await RUNNERS[language](await Vendor.load(language), source, { ...options, filename, isModule });

      const before = Measure.bytes(text);
      let code = mark + result.code;
      let { map, warnings } = result;
      const isSmaller = Measure.bytes(code) < before;
      let link = '';
      if (!isSmaller) {
        // What a warning says about the result is not true for the original.
        warnings = text === '' || (code === text && warnings.length > 0) ? warnings : ['This can’t be made smaller, so the result is the original.'];
        code = text;
        map = null;
      } else if (map) {
        const address = encodeURI(`${JSON.parse(map).file}.map`);
        link = language === 'css' ? `\n/*# sourceMappingURL=${address} */` : `\n//# sourceMappingURL=${address}`;
      }
      const [gzipBefore, gzipAfter] = await Promise.all([Measure.gzip(text), Measure.gzip(code)]);
      return {
        ok: true,
        language,
        code: code + link,
        isSmaller,
        isChecked: result.isChecked ?? true,
        sizes: { before, after: Measure.bytes(code) },
        gzip: gzipBefore === null ? null : { before: gzipBefore, after: gzipAfter },
        warnings,
        map,
      };
    } catch (error) {
      if (error instanceof CodeError) return { ok: false, language, error: CodeError.describe(error, text) };
      // Very deep code is too much for the minifiers, which call themselves for
      // every level. Anything else is a mistake in here or in a minifier.
      const isDeep = error instanceof RangeError && /call stack/i.test(error.message) || error.name === 'InternalError';
      const message = isDeep ? 'This code is nested too deeply.' : `The minifier failed: ${error.message}. This is a mistake in the minifier, not in your code.`;
      return { ok: false, language, error: { message, line: null, column: null, excerpt: null } };
    }
  }

  return { LEVELS, DEFAULTS, run };
})();
