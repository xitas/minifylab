'use strict';

// Makes JavaScript smaller with Terser.
const MinifyJs = (() => {
  const CONSOLE = ['assert', 'clear', 'count', 'countReset', 'debug', 'dir', 'dirxml', 'error', 'group', 'groupCollapsed', 'groupEnd', 'info', 'log', 'profile', 'profileEnd', 'table', 'time', 'timeEnd', 'timeLog', 'timeStamp', 'trace', 'warn'];
  const LICENSE = /@preserve|@copyright|@lic|@cc_on|^\**!/i; // As Terser has it.
  const ALMOST_NOTHING = 0.1;

  // Terser's messages in plain words.
  const PLAIN = [
    [/^Unterminated string/, 'A text in quotes is not closed.'],
    [/^Unterminated template/, 'A text in backticks is not closed.'],
    [/^Unterminated (?:multiline )?comment/, 'A comment is not closed: */ is missing.'],
    [/^Unterminated regular|^Unexpected line terminator/, 'A regular expression is not closed.'],
    [/^Invalid regular expression/, 'This regular expression is not valid.'],
    [/^Unexpected token: eof/, 'The code ends too early. A bracket may not be closed.'],
    [/^Unexpected token \w+ «(.*?)», expected \w+ «(.*?)»/, (_, found, wanted) => (found === 'undefined' ? 'The code ends too early. A bracket may not be closed.' : `Here should be “${wanted}”, not “${found}”.`)],
    [/^Unexpected token: \w+ \((.+)\)$/, (_, found) => `“${found}” can’t be here.`],
    [/^Unexpected character '(.+)'/, (_, found) => `The character “${found}” can’t be here.`],
    [/^Invalid assignment|^Invalid use of|left-hand/i, 'A value can’t be assigned to this.'],
    [/^'return' outside of function/, 'return only works inside a function.'],
    [/^(Break|Continue) not inside/i, (_, word) => `${word.toLowerCase()} only works inside a loop${/break/i.test(word) ? ' or switch' : ''}.`],
    [/^Invalid (?:hex|unicode)-?/i, 'A text has a \\u or \\x that is not complete.'],
    [/^Private field must/, 'A name with # only works inside its class.'],
    [/^Strict mode may not include a with/, 'with is not allowed in strict code.'],
    [/^Missing initializer in const/, 'A const needs a value.'],
  ];

  function explain(message) {
    for (const [pattern, text] of PLAIN) {
      const match = message.match(pattern);
      if (match) return typeof text === 'string' ? text : text(...match);
    }
    return `This can’t be read as JavaScript: ${message.replace(/\.$/, '')}.`;
  }

  function parse(vendor, text, options) {
    try {
      return vendor.parse(text, options);
    } catch (error) {
      if (typeof error.line !== 'number') throw error;
      const place = { line: error.line, column: error.col + 1 };
      if (Templates.has(text)) throw new CodeError('This looks like a template with placeholders, such as {{ }} or <% %>. Fill them in first.', place);
      throw new CodeError(explain(error.message), place);
    }
  }

  const MODULE_PART = /\b(?:import|export|await)\b/;

  // Reads a file as a script, or as a module if it only makes sense as one.
  function read(vendor, text, { isModule, filename, isHandler = false }) {
    const { ast } = vendor;
    const options = { filename, module: isModule === true, bare_returns: isHandler };
    if (isModule !== undefined || !MODULE_PART.test(text)) return { top: parse(vendor, text, options), isModule: isModule === true };
    try {
      const top = parse(vendor, text, options);
      const hasModulePart = top.body.some((node) => node instanceof ast.AST_Import || node instanceof ast.AST_Export);
      // A module is strict, so it is read again by those rules.
      if (!hasModulePart) return { top, isModule: false };
    } catch (error) {
      try {
        return { top: parse(vendor, text, { ...options, module: true }), isModule: true };
      } catch {
        throw error;
      }
    }
    return { top: parse(vendor, text, { ...options, module: true }), isModule: true };
  }

  // What the code has that decides how much can change.
  function examine({ ast }, top) {
    const found = {
      licenses: new Set(),
      readsNames: false, // Names of functions or classes may matter.
      unnamed: new Set(), // Variables that give their name to a function or class.
      ownConsole: false,
      mixedClass: false,
      hasEval: false,
      template: null,
      hasNames: false, // Anything at the top that other files could use.
    };
    const isUnnamed = (node) => (node instanceof ast.AST_Lambda || node instanceof ast.AST_Class) && !node.name;
    const nameFrom = (target, value) => {
      if (target instanceof ast.AST_Symbol && isUnnamed(value)) found.unnamed.add(target.name);
    };
    const comments = (list) => {
      for (const { type, value } of list ?? []) if (LICENSE.test(value) && /^comment[12]$/.test(type)) found.licenses.add(type === 'comment1' ? `//${value}` : `/*${value}*/`);
    };
    ast.walk(top, (node) => {
      comments(node.start?.comments_before);
      comments(node.end?.comments_before);
      comments(node.end?.comments_after);
      if (node instanceof ast.AST_Dot || node instanceof ast.AST_Sub) {
        const property = typeof node.property === 'string' ? node.property : node.property.value;
        if (property === 'name') found.readsNames = true;
      } else if (node instanceof ast.AST_String) {
        if (node.value === 'name') found.readsNames = true;
      } else if (node instanceof ast.AST_Destructuring) {
        for (const entry of node.names) if (entry instanceof ast.AST_ObjectKeyVal && entry.key === 'name') found.readsNames = true;
      } else if (node instanceof ast.AST_VarDef) {
        if (node.value) nameFrom(node.name, node.value);
      } else if (node instanceof ast.AST_Assign || node instanceof ast.AST_DefaultAssign) {
        nameFrom(node.left, node.right);
      } else if (node instanceof ast.AST_SymbolDeclaration) {
        if (node.name === 'console') found.ownConsole = true;
      } else if (node instanceof ast.AST_Class) {
        const { properties } = node;
        const hasStatic = properties.some((entry) => entry.static && (entry instanceof ast.AST_ClassProperty || entry instanceof ast.AST_ClassStaticBlock)) || properties.some((entry) => entry instanceof ast.AST_ClassStaticBlock);
        if (hasStatic && properties.some((entry) => entry.key instanceof ast.AST_Node && !(entry.key instanceof ast.AST_Symbol))) found.mixedClass = true;
      } else if (node instanceof ast.AST_Call) {
        if (node.expression instanceof ast.AST_SymbolRef && node.expression.name === 'eval') found.hasEval = true;
      } else if (node instanceof ast.AST_BlockStatement) {
        // {{ name }} is two blocks in JavaScript, which would just disappear.
        const [inner] = node.body;
        if (node.body.length === 1 && inner instanceof ast.AST_BlockStatement && inner.start.pos === node.start.pos + 1) found.template ??= node.start;
      }
    });
    comments(top.end?.comments_before);
    comments(top.end?.comments_after);
    found.hasNames = top.body.some((node) => node instanceof ast.AST_Definitions || node instanceof ast.AST_Defun || node instanceof ast.AST_DefClass);
    return found;
  }

  function settings(level, found, { text, isModule, removeConsole, keepLicenses }) {
    const format = {
      comments: keepLicenses ? 'some' : false,
      // A file without other characters may be served in any encoding.
      ascii_only: /^[\0-\x7f]*$/.test(text),
      // Brackets and tags of a page around the code stay safe.
      inline_script: true,
    };
    const pure = removeConsole && !found.ownConsole ? ['console', 'window.console', 'globalThis.console', 'self.console'].flatMap((object) => CONSOLE.map((name) => `${object}.${name}`)) : null;
    if (level === 'spaces') {
      // Without "compress", Terser changes nothing but the writing. To remove
      // console messages, it needs the one step that drops unused values.
      const only = { defaults: false, side_effects: true, pure_funcs: pure };
      return { compress: pure && only, mangle: false, format: { ...format, quote_style: 3, keep_quoted_props: true, keep_numbers: true } };
    }
    const top = level === 'smallest';
    const keepNames = !top && found.readsNames;
    return {
      compress: {
        toplevel: top,
        passes: top ? 2 : 1,
        pure_getters: false, // Reading a property can run code.
        ...(pure && { pure_funcs: pure }),
        // A function that is put where its variable was loses its name.
        ...(keepNames && { reduce_vars: false, collapse_vars: false }),
        // Terser changes the order in which such a class is made when it takes it apart.
        ...(found.mixedClass && { unused: false, side_effects: false, reduce_vars: false }),
      },
      mangle: { toplevel: top, reserved: keepNames ? [...found.unnamed] : [] },
      keep_fnames: keepNames,
      keep_classnames: keepNames,
      format,
      ...(isModule && top && { module: true }),
    };
  }

  // Terser fails on a few valid programs, where it computes values in advance, or
  // writes what it can't read itself. Then it tries again with less. Each try
  // needs the code as it was.
  function shorten({ minify, parse: readResult }, top, config, readAgain, parseOptions, warnings) {
    const attempt = (code, options) => {
      const result = minify(code, options);
      readResult(result.code, parseOptions);
      return result;
    };
    try {
      return attempt(top, config);
    } catch {
      // Less, below.
    }
    try {
      return attempt(readAgain(), { ...config, compress: config.compress && { ...config.compress, evaluate: false } });
    } catch {
      // Less again, below.
    }
    try {
      const result = attempt(readAgain(), { ...config, compress: false });
      warnings.push('This code could not be simplified, so only spaces and names are shorter.');
      return result;
    } catch (error) {
      if (typeof error.line !== 'number') throw error;
      throw new CodeError('The result could not be read again, so there is none. This is a mistake in the minifier, not in your code.');
    }
  }

  // Lines put before the code move the source map down.
  function shiftMap(map, lines) {
    return { ...map, mappings: ';'.repeat(lines) + map.mappings };
  }

  // `options.isModule` says what the code is; without it, the code tells. The code
  // of an event attribute (`isHandler`) is the inside of a function.
  function run(vendor, text, options) {
    const { level, sourceMap, keepLicenses, filename = 'input.js' } = options;
    const warnings = [];
    const { top, isModule } = read(vendor, text, { isModule: options.isModule, filename, isHandler: options.isHandler });
    const found = examine(vendor, top);
    if (found.template) throw new CodeError('This looks like a placeholder of a template. Fill it in first.', { line: found.template.line, column: found.template.col + 1 });

    const config = settings(level, found, { ...options, text, isModule });
    if (sourceMap) config.sourceMap = { asObject: true, filename: filename.replace(/(\.\w+)$/, '.min$1') };
    const { isHandler } = options;
    const readAgain = () => read(vendor, text, { isModule, filename, isHandler }).top;
    const result = shorten(vendor, top, config, readAgain, { module: isModule, bare_returns: isHandler === true }, warnings);
    let { code } = result;
    let map = sourceMap ? { ...result.map, sources: [filename], sourcesContent: [text] } : null;

    if (keepLicenses) {
      // A comment next to code that was removed is gone with it.
      const lost = [...found.licenses].filter((comment) => !code.includes(comment.trim()));
      if (lost.length > 0) {
        const shebang = code.match(/^#!.*\n/)?.[0] ?? '';
        const head = `${lost.join('\n')}\n`;
        code = shebang + head + code.slice(shebang.length);
        if (map) map = shiftMap(map, head.split('\n').length - 1);
      }
    }

    if (options.removeConsole && found.ownConsole) warnings.push('This code has its own “console”, so no messages were removed.');
    if (level === 'smallest') {
      const isGone = code.length < text.length * 0.25 && code.length < vendor.minify(text, { compress: false, mangle: false, module: isModule, format: { comments: 'some' } }).code.length * ALMOST_NOTHING;
      if (isGone) warnings.push('Nearly everything disappeared, because nothing in this file uses it. If other files do, choose “Safe”.');
      else if (found.hasNames && !isModule) warnings.push('Names at the top of the file were shortened or removed. If other files use them, choose “Safe”.');
      if (found.readsNames) warnings.push('Names of functions and classes were shortened. This code may read them with “.name”.');
      if (found.hasEval) warnings.push('This code uses eval. What it runs may need names that were shortened.');
    }
    return { code, map: map && JSON.stringify(map), warnings, isModule };
  }

  return { run };
})();
