'use strict';

// Makes CSS smaller with cssnano's default preset.
const MinifyCss = (() => {
  const LICENSE = /^!|@preserve|@copyright|@lic/i;
  const SHOWN = 5;

  // All steps of the default preset. Those of the last group take rules and
  // properties together or away; the others only write them shorter.
  const WRITING = ['discardComments', 'normalizeWhitespace'];
  const VALUES = ['minifyGradients', 'reduceInitial', 'normalizeDisplayValues', 'reduceTransforms', 'colormin', 'normalizeTimingFunctions', 'calc', 'convertValues', 'orderedValues', 'minifySelectors', 'minifyParams', 'normalizeCharset', 'normalizeString', 'normalizeUnicode', 'minifyFontValues', 'normalizeUrl', 'normalizeRepeatStyle', 'normalizePositions'];
  const REMOVING = ['discardOverridden', 'discardEmpty', 'uniqueSelectors'];
  // Puts rules and properties together, and drops what a later value replaces. In
  // width:100vh;width:100dvh the first one is for browsers that don't know the
  // second, so this is only for Smallest.
  const JOINING = 'merge';
  const STEPS = [...WRITING, ...VALUES, ...REMOVING, JOINING];

  const PLAIN = [
    [/^Unclosed block/, 'This block is not closed: } is missing.'],
    [/^Unexpected }/, 'There is a } too many.'],
    [/^Unclosed string/, 'A text in quotes is not closed.'],
    [/^Unclosed comment/, 'A comment is not closed: */ is missing.'],
    [/^Unclosed bracket/, 'A bracket is not closed: ) is missing.'],
    [/^Unknown word (.+)/, (_, word) => `“${word}” can’t be here. A colon or a semicolon may be missing.`],
    [/^Double colon/, 'There are two colons. A semicolon may be missing before this.'],
    [/^At-rule without name/, 'There is an @ without a name.'],
    [/^Missed semicolon/, 'A semicolon is missing.'],
  ];

  function explain(reason) {
    for (const [pattern, text] of PLAIN) {
      const match = reason.match(pattern);
      if (match) return typeof text === 'string' ? text : text(...match);
    }
    return `This can’t be read as CSS: ${reason}.`;
  }

  // Sass and Less look like CSS, but browsers and minifiers don't know them. New
  // CSS has @mixin and @function too, with names that begin with --.
  const SASS_RULE = /^(?:mixin|include|extend|use|forward|function|return|if|else|each|for|while|debug)$/;
  const isSass = (node) =>
    (node.type === 'decl' && node.prop.startsWith('$')) ||
    (node.type === 'rule' && node.selector.includes('#{')) ||
    (node.type === 'atrule' && ((SASS_RULE.test(node.name) && !node.params.trim().startsWith('--')) || node.name.endsWith(':')));

  const SASS = 'This looks like Sass or Less. Turn it into CSS first.';

  function parse({ postcss }, text) {
    // Without comments and texts in quotes, and everything in its place.
    const bare = text.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (part) => part.replace(/[^\n]/g, ' '));
    const [placeholder] = Templates.find(bare);
    if (placeholder) throw CodeError.at('This looks like a template with placeholders, such as {{ }} or <% %>. Fill them in first.', text, placeholder.index);
    let root;
    try {
      root = postcss.parse(text);
    } catch (error) {
      if (error.name !== 'CssSyntaxError') throw error;
      if (bare.includes('#{')) throw CodeError.at(SASS, text, bare.indexOf('#{'));
      throw new CodeError(explain(error.reason), { line: error.line, column: error.column });
    }
    root.walk((node) => {
      if (!isSass(node)) return;
      const { line, column } = node.source.start;
      throw new CodeError(SASS, { line, column });
    });
    return root;
  }

  function list(names) {
    const rest = names.length - SHOWN;
    return names.slice(0, SHOWN).join(', ') + (rest > 0 ? ` and ${rest} more` : '');
  }

  // Of a property that is there twice with the same value in one rule, the last
  // one counts. In between may be a property that shares a part with it, so only
  // neighbors with the same name are looked at: width:1px;width:1dvh;width:1px.
  function dropRepeated(root) {
    root.walkDecls((node) => {
      for (let next = node.next(); next?.type === 'decl' && next.prop === node.prop; next = next.next()) {
        if (next.value === node.value && Boolean(next.important) === Boolean(node.important) && !next.raws.value && !node.raws.value) {
          node.remove();
          return;
        }
      }
    });
  }

  function run(vendor, text, { level, keepLicenses, sourceMap, filename = 'input.css' }) {
    const { postcss, preset } = vendor;
    parse(vendor, text);
    const discardComments = keepLicenses ? { remove: (comment) => !LICENSE.test(comment) } : { removeAll: true };
    const only = (steps) =>
      preset({
        disable: STEPS.filter((step) => !steps.includes(step)),
        options: steps.includes('discardComments') ? { discardComments } : {},
      });

    const isSpaces = level === 'spaces';
    const look = (job) => ({ postcssPlugin: 'minifylab-check', OnceExit: job });
    const found = {};
    let custom;
    const customOf = (root) => {
      const list = [];
      root.walkDecls(/^--/, (node) => void list.push(node));
      return list;
    };
    const plugins = [
      look((root) => {
        found.start = CssCheck.outline(root);
      }),
      ...only(WRITING),
      ...(isSpaces
        ? [
            look((root) => {
              root.walkRules((rule) => {
                if (!rule.raws.selector && !rule.selector.includes('\\')) rule.selector = CssCheck.split(rule.selector).map((part) => part.trim()).join(',');
              });
            }),
          ]
        : [
            // Scripts can read custom properties as they are written, and what
            // they mean depends on where they are used. So their values stay.
            look((root) => {
              custom = customOf(root).map((node) => ({ node, value: node.value, raws: { ...node.raws } }));
            }),
            ...only([...VALUES, 'normalizeWhitespace']),
            look(() => {
              for (const { node, value, raws } of custom) Object.assign(node, { value, raws });
            }),
          ]),
      look((root) => {
        found.missing = CssCheck.missingIn(found.start, CssCheck.outline(root));
        if (!isSpaces) found.middle = CssCheck.content(root);
      }),
      ...(isSpaces ? [] : only(level === 'smallest' ? [...REMOVING, JOINING] : REMOVING)),
      ...(level === 'safe' ? [look(dropRepeated)] : []),
    ];
    const result = postcss(plugins).process(text, {
      from: filename,
      to: filename.replace(/(\.\w+)$/, '.min$1'),
      map: sourceMap ? { inline: false, annotation: false, prev: false, sourcesContent: true } : false,
    });
    const code = result.css;

    let after;
    try {
      after = postcss.parse(code);
    } catch {
      throw new CodeError('The result could not be read again, so there is none. This is a mistake in the minifier, not in your code.');
    }
    const lost = [...found.missing, ...(isSpaces ? [] : CssCheck.lostIn(found.middle, CssCheck.content(after)))];
    const warnings = lost.length > 0 ? [`Check the result. This is no longer in it: ${list(lost)}.`] : [];
    return { code, map: sourceMap ? result.map.toString() : null, warnings };
  }

  return { run, STEPS };
})();
