'use strict';

// Makes HTML smaller with html-minifier-terser, and the code inside it with the
// minifiers of its language. Every result is compared with the original, because
// html-minifier-terser does not read HTML exactly as browsers do.
const MinifyHtml = (() => {
  const LICENSE = /^\s*!|@preserve|@copyright|@lic/i;
  // Comments that mean something: to servers, old browsers and frameworks.
  const USED_COMMENT = /^\s*#|^\[if\s|\[endif\]$|^\s*\/?ko\b|^\/?\$[!?~]?$|^[[\]]$|^ $|^\/?wp:/;
  const SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'application/x-javascript', 'text/ecmascript', 'application/ecmascript', 'module']);
  const ENDS = {
    'eof-in-tag': 'The file ends inside a tag: > is missing.',
    'eof-in-comment': 'The file ends inside a comment: --> is missing.',
    'eof-in-script-html-comment-like-text': 'The file ends inside a script: </script> is missing.',
    'eof-in-element-that-can-contain-only-text': 'The file ends inside an element, such as a script: its end tag is missing.',
    'eof-in-cdata': 'The file ends inside a CDATA part: ]]> is missing.',
  };

  const attribute = (attributes, name) => attributes.find((entry) => entry.name.toLowerCase() === name)?.value ?? '';
  const squash = (text = '') => text.replace(/[\s;]+/g, '');

  // ===== Elements whose spaces can be seen =====

  // Styles in the page can show spaces as they are. Returns whether an element
  // may be one of these. A style that can't be told counts for everything.
  function spacesRule(root) {
    const classes = new Set();
    const ids = new Set();
    const tags = new Set();
    let all = false;
    function addSelector(selector) {
      const last = selector.replace(/:[\w-]+(?:\([^()]*(?:\([^()]*\)[^()]*)*\))?/g, '').trim().split(/[\s>+~]+/).at(-1);
      const name = last.match(/\.(-?[\w-]+)/)?.[1];
      const id = last.match(/#(-?[\w-]+)/)?.[1];
      const tag = last.match(/^[a-z][\w-]*/i)?.[0];
      if (last.includes('\\')) all = true;
      else if (name) classes.add(name);
      else if (id) ids.add(id);
      else if (tag) tags.add(tag.toLowerCase());
      else all = true;
    }
    const SHOWS = /white-space(?:-collapse)?\s*:\s*(?:pre|break-spaces|var\()/i;
    const visit = (node) => {
      if (node.tagName === 'style') {
        const css = node.childNodes.map(({ value }) => value).join('').replace(/\/\*[\s\S]*?\*\//g, '');
        for (const [, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)/g)) if (SHOWS.test(body)) CssCheck.split(selector.split(';').at(-1)).forEach(addSelector);
        // Nested rules: what comes after an inner block belongs to the outer one.
        if (/\}[^{}]*white-space[^{}]*\}/i.test(css) && /\}[^{}]*;?\s*white-space(?:-collapse)?\s*:\s*(?:pre|break|var)/i.test(css)) all = true;
      }
      for (const child of (node.content ?? node).childNodes ?? []) visit(child);
    };
    visit(root);
    return (tag, attributes) =>
      all ||
      tags.has(tag.toLowerCase()) ||
      ids.has(attribute(attributes, 'id')) ||
      attribute(attributes, 'class').split(/\s+/).some((name) => classes.has(name) || /(?:^|:)whitespace-(?:pre|break-spaces)/.test(name)) ||
      SHOWS.test(attribute(attributes, 'style'));
  }

  // ===== Code inside the page =====

  function innerCode({ hidden, level, options, load, warn }) {
    const done = new Map();
    const produced = new Map();
    const place = { at: 0, type: '' };

    // The line of a part in the original file.
    const lineOf = (index) => hidden.restore(hidden.text.slice(0, index)).split('\n').length;

    async function change(text, kind, job) {
      if (text.trim() === '') return text;
      const at = hidden.text.indexOf(text, place.at);
      if (at >= 0) place.at = at;
      const key = `${kind}\n${text}`;
      if (!done.has(key)) {
        const what = kind.startsWith('css') ? 'style' : 'script';
        const line = at >= 0 ? lineOf(at) : null;
        const where = `The ${what}${line === null ? '' : ` in line ${line}`}`;
        let code = text;
        if (hidden.isIn(text)) {
          warn(`${where} has placeholders of a template, so it stays as it is.`);
        } else {
          try {
            const result = await job();
            for (const warning of result.warnings) warn(`${where}: ${warning}`);
            if (result.code.length < text.length) ({ code } = result);
          } catch (error) {
            if (!(error instanceof CodeError)) throw error;
            const inner = error.line === null || line === null ? '' : ` (line ${line + error.line - 1})`;
            warn(`${where} stays as it is. ${error.message}${inner}`);
          }
        }
        // The end tag inside of code would end it too early.
        if (/<\/(?:script|style)|<!--/i.test(code) && !/<\/(?:script|style)|<!--/i.test(text)) code = text;
        done.set(key, code);
      }
      const code = done.get(key);
      if (!produced.has(text)) produced.set(text, new Set());
      produced.get(text).add(code);
      return code;
    }

    async function script(text, isHandler) {
      if (isHandler) {
        // In an attribute, & begins the name of a character.
        if (level !== 'smallest' || text.includes('&')) return text;
        const code = await change(text, 'js-handler', async () => MinifyJs.run(await load('js'), text, { ...options, level: 'safe', sourceMap: false, isModule: false, isHandler: true }));
        return code.includes('&') ? text : code;
      }
      const isModule = place.type === 'module';
      // Scripts of a page share their names; those of a module are its own.
      const inner = level === 'smallest' && !isModule ? 'safe' : level;
      return change(text, `js-${isModule}`, async () => MinifyJs.run(await load('js'), text, { ...options, level: inner, sourceMap: false, isModule }));
    }

    async function style(text, type) {
      const css = { ...options, sourceMap: false };
      if (type === 'media') return text;
      if (type === 'inline') {
        if (level !== 'smallest' || text.includes('&')) return text;
        const code = await change(text, 'css-inline', async () => {
          const result = MinifyCss.run(await load('css'), `a{${text}}`, css);
          const body = result.code.match(/^a\{([^{}]*)\}$/)?.[1];
          return { ...result, code: body ?? text };
        });
        return code.includes('&') ? text : code;
      }
      return change(text, 'css', async () => MinifyCss.run(await load('css'), text, css));
    }

    return {
      script,
      style,
      // Called for each start tag, before the code inside.
      enter(tag, attributes) {
        if (tag.toLowerCase() === 'script') place.type = attribute(attributes, 'type').trim().toLowerCase();
      },
      restart() {
        place.at = 0;
      },
      isProduced: (before, after) => produced.get(before)?.has(after) ?? false,
    };
  }

  // ===== The whole page =====

  async function run(vendor, text, options, load) {
    const { level, keepLicenses } = options;
    const source = text.replace(/\r\n?/g, '\n'); // As browsers do.
    const warnings = new Set();
    const hidden = Templates.hide(source);

    let end = null;
    const onParseError = ({ code, startOffset }) => {
      if (code in ENDS) end ??= { code, startOffset };
    };
    const isWhole = HtmlCheck.isDocument(hidden.text);
    const root = HtmlCheck.read(vendor, hidden.text, isWhole, { onParseError });
    if (end) {
      // The mistake is where that part begins, not where the file ends.
      const opening = { 'eof-in-tag': '<', 'eof-in-comment': '<!--', 'eof-in-cdata': '<![CDATA[' }[end.code];
      const scripts = [...hidden.text.matchAll(/<(?:script|style|title|textarea|xmp|iframe|noembed|noframes)\b/gi)];
      const index = opening ? hidden.text.lastIndexOf(opening) : (scripts.at(-1)?.index ?? 0);
      throw CodeError.at(ENDS[end.code], source, hidden.restore(hidden.text.slice(0, index)).length);
    }

    const keepsSpaces = spacesRule(root);
    const isUsed = (comment) => USED_COMMENT.test(comment) || (keepLicenses && LICENSE.test(comment)) || hidden.isIn(comment);
    const code = innerCode({ hidden, level, options, load, warn: (message) => warnings.add(message) });

    const base = {
      caseSensitive: true, // Some frameworks need the letters as they are.
      collapseWhitespace: true,
      conservativeCollapse: true, // Shortens spaces to one, and never to none.
      continueOnParseError: true, // As browsers do; the check finds what differs.
      ignoreCustomComments: [{ test: isUsed }],
      ignoreCustomFragments: [],
      includeAutoGeneratedTags: false,
      keepClosingSlash: true,
      minifyCSS: code.style,
      minifyJS: code.script,
      normalizeAttributeValues: false,
      preventAttributesEscaping: true,
      removeComments: true,
      canCollapseWhitespace(tag, attributes) {
        code.enter(tag, attributes);
        return !HtmlCheck.PRE.has(tag.toLowerCase()) && !/^(?:script|style)$/i.test(tag) && !keepsSpaces(tag, attributes);
      },
      canTrimWhitespace: (tag, attributes) => !HtmlCheck.PRE.has(tag?.toLowerCase()) && !/^(?:script|style)$/i.test(tag ?? '') && !keepsSpaces(tag ?? '', attributes ?? []),
    };
    const untouched = { minifyCSS: async (css) => css, minifyJS: async (js) => js };
    const quotes = { removeAttributeQuotes: true, removeScriptTypeAttributes: true, removeStyleLinkTypeAttributes: true, preventAttributesEscaping: false };
    const values = { collapseBooleanAttributes: true, normalizeAttributeValues: true, removeEmptyAttributes: (name) => name === 'class' || name === 'style' || name === 'id' };
    const attempts = [
      base,
      { ...base, ...untouched },
      { ...base, removeComments: false },
      { ...base, ...untouched, removeComments: false, collapseWhitespace: false },
    ];
    // In tags with placeholders, nothing is known for sure.
    const hasPlaceholderTags = hidden.count > 0 && [...hidden.text.matchAll(/<[a-z/!][^>]*>/gi)].some(([tag]) => hidden.isIn(tag));
    if (level === 'smallest' && !hasPlaceholderTags) {
      const shortDoctype = { useShortDoctype: root.mode === 'no-quirks' };
      attempts.unshift({ ...base, ...shortDoctype, ...quotes, ...values, removeOptionalTags: true }, { ...base, ...shortDoctype, ...quotes, ...values }, { ...base, ...quotes });
    }

    const SPACED = /^(?:class|style|srcset|content|media|type|on\w+)$/;
    const sameAttribute = (tag, name, before, after) => {
      if (level !== 'smallest') return false;
      if (after === undefined) {
        if (name === 'type') return /^(?:script|style|link)$/.test(tag) && (tag === 'script' ? SCRIPT_TYPES.has(before.trim().toLowerCase()) && before !== 'module' : before.trim().toLowerCase() === 'text/css');
        return /^(?:class|style|id)$/.test(name) && before.trim() === '';
      }
      if (before === undefined) return false;
      if (after === '' && before.toLowerCase() === name.toLowerCase()) return true; // checked="checked"
      if (code.isProduced(before, after) || code.isProduced(before.trim(), after)) return true;
      if (name === 'class') return before.trim().split(/\s+/).join(' ') === after;
      return before.trim() === after || (SPACED.test(name) && squash(before) === squash(after));
    };

    // With scripts off, browsers read what is in noscript too.
    const modes = /<noscript/i.test(source) ? [true, false] : [true];
    const read = (html, scriptingEnabled) => HtmlCheck.read(vendor, html, isWhole, { scriptingEnabled });
    const before = modes.map((mode) => (mode ? root : read(hidden.text, mode)));
    let different = null;
    for (const attempt of attempts) {
      code.restart();
      let result;
      try {
        result = await vendor.minify(hidden.text, attempt);
      } catch (error) {
        if (!/^Parse Error/.test(error.message)) throw error;
        continue;
      }
      const found = modes.map((mode, i) =>
        HtmlCheck.compare(before[i], read(result, mode), {
          keepsComment: attempt.removeComments ? isUsed : () => true,
          keepsSpaces,
          sameCode: code.isProduced,
          sameAttribute,
          isOpaque: (tag) => mode && tag === 'noscript',
        }),
      );
      const problem = found.find((name) => name !== null);
      if (problem === undefined) {
        if (attempt !== attempts[0] && different) warnings.add(`Some parts stay as they are, because browsers would read them differently otherwise. The first one is near <${different}>.`);
        return { code: hidden.restore(result), map: null, warnings: [...warnings] };
      }
      different ??= problem;
    }
    return { code: text, map: null, isChecked: false, warnings: [`This page stays as it is, because browsers would read a smaller one differently. The first difference is near <${different ?? 'html'}>.`] };
  }

  return { run };
})();
