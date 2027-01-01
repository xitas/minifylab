'use strict';

// Tells JavaScript, CSS and HTML apart, by the name of the file or the text.
const Language = (() => {
  const NAMES = { js: 'JavaScript', css: 'CSS', html: 'HTML' };
  const ENDINGS = { js: 'js', mjs: 'js', cjs: 'js', css: 'css', html: 'html', htm: 'html', xhtml: 'html' };

  const ofFile = (name) => ENDINGS[name.match(/\.([a-z]+)$/i)?.[1].toLowerCase()] ?? null;

  const COMMENTS = /^(?:\s+|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)+/;
  const LINE_COMMENTS = /^(?:\s+|\/\*[\s\S]*?\*\/|\/\/.*)+/;
  const SCRIPT_START = /^(?:#!|["']use strict["']|(?:import|export|const|let|var|function|async|class|if|for|while|switch|try|throw|return|new|await|typeof|void|delete|do)\b|[!(+;~`]|\(\)|[\w$.]+\s*(?:=|\(|\.|\+\+|--|=>)|\{\s*["'\w])/;
  // An @ rule, or a selector with up to three brackets inside each other.
  const STYLE_RULE = /^(?:@(?:charset|import|namespace|media|supports|layer|container|font-face|keyframes|property|scope|starting-style|page|counter-style|view-transition|-\w+-\w+)\b|[^{};()=[\]]*(?:(?:\((?:[^{}()]|\((?:[^{}()]|\([^{}()]*\))*\))*\)|\[[^{}[\]]*\])[^{};()=[\]]*)*\{\s*(?:\}|\/\*|(?:--|-?[a-z])[\w-]*\s*:\s*[^;{}]*(?:[;}]|$)|[&.#:@>+~*[]|[a-z][\w-]*\s*\{))/i;

  // A guess from the beginning of a text. Without any sign, null.
  function ofText(text) {
    const start = text.slice(0, 20_000).replace(/^\uFEFF/, '');
    const code = start.replace(COMMENTS, '');
    if (/^<(?:!doctype|!--|[a-z][\w-]*[\s/>]|\?|%)/i.test(code) || (/^\s*<!--/.test(start) && !/^\s*<!--.*\n\s*[^<\s]/.test(start))) return 'html';
    const script = start.replace(LINE_COMMENTS, '');
    if (script === '') return /^\s*\/\//m.test(start) ? 'js' : null;
    if (/^(?:[\w$.]+\s*=>|\(?[\w$,\s]*\)\s*=>|[(!;`]|(?:async\s+)?function\b|class\s+[\w$]+\s*(?:extends\b[^{]*)?\{|(?:if|for|while|switch|with)\s*\(|[\w$]+\s*:\s*(?:for|while|do|switch|\{))/.test(script)) return 'js';
    if (STYLE_RULE.test(code)) return 'css';
    if (SCRIPT_START.test(script)) return 'js';
    if (/<\/?[a-z][\w-]*(?:\s[^<>]*)?>/i.test(start) && !/[;{}]\s*$/m.test(start)) return 'html';
    return null;
  }

  const detect = (text, fileName = '') => ofFile(fileName) ?? ofText(text);

  return { NAMES, ofFile, ofText, detect };
})();
