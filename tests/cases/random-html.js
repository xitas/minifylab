'use strict';

// Random pages, also with markup that is wrong: missing and crossed end tags.
const { random } = require('./random.js');

const INLINE = ['a', 'b', 'em', 'span', 'button', 'code', 'i', 'my-word'];
const BLOCK = ['div', 'p', 'ul', 'li', 'section', 'table', 'tr', 'td', 'h2', 'form', 'pre', 'dl', 'dt', 'dd', 'select', 'option', 'article'];
const EMPTY = ['br', 'img', 'input', 'hr', 'wbr'];
const SPACES = ['', ' ', '  ', '\n', '\n    ', '\t ', '\u00A0', ' \u00A0 ', '&nbsp; '];
const WORDS = ['one', 'two', 'three.', '&amp;', '&lt;b&gt;', '&copy', '漢字', '"x"', "it's", '&#32;', '5 > 4', 'a & b', '&amp;lt;', '/'];
const ATTRIBUTES = ['class="  a  b "', 'class=""', "title='say \"hi\"'", 'id=x', 'hidden', 'disabled="disabled"', 'data-x="a  b"', 'style="color: red;  top: 0px"', 'href="a/"', 'href=a/', 'onclick=" go( ) "', 'title="a &amp; b"', 'title="it\'s &quot;"', 'value=" x "', 'type="text"', 'title=""', 'alt', ':class="{ a: b }"', 'style="white-space: pre"'];
const PARTS = [
  '<!-- x -->', '<!-- a > b -- c -->', '<!--! License -->', '<textarea>\n  a   b </textarea>', '<script>var  a = "<b>";  go( a )</script>', '<style>.a  { color : red }</style>', '<svg><path d="M0  0"/><g>  </g></svg>',
  '<noscript> <p>no   script</p> </noscript>', '<template> <td> x </td> </template>', '<script type="module">import "./a.js";  const own = 1; go( own )</script>', '<pre>\n\n a   b\n</pre>', '<title> a   b </title>', '<math> <mi>x</mi> </math>', '<script type="text/plain">  a   b  </script>',
];

function make(seed) {
  const { pick, chance, some } = random(seed);
  const space = () => pick(SPACES);
  const tag = (name) => `<${name}${some(2, () => pick([' ', '  ', '\n']) + pick(ATTRIBUTES)).join('')}${chance(0.1) ? ' ' : ''}>`;
  const text = () => `${space()}${pick(WORDS)}${pick(SPACES)}${pick(WORDS)}${space()}`;
  const node = (depth) => {
    if (depth > 4 || chance(0.35)) return text();
    if (chance(0.2)) return space() + pick(PARTS) + space();
    if (chance(0.15)) return space() + tag(pick(EMPTY)) + space();
    const name = pick(chance(0.5) ? INLINE : BLOCK);
    const end = chance(0.1) ? '' : chance(0.06) ? `</${pick(INLINE)}>` : `</${name}>`;
    return `${space()}${tag(chance(0.1) ? name.toUpperCase() : name)}${some(4, () => node(depth + 1)).join('')}${end}${space()}`;
  };
  const body = Array.from({ length: 5 }, () => node(0)).join('');
  if (chance(0.5)) return body;
  return `${pick(['<!DOCTYPE html>', '<!doctype HTML>\n', ''])}<html${pick(['', ' lang="en"'])}>${space()}<head>${space()}<title>x</title>${space()}<meta charset="utf-8">${space()}</head>${space()}<body>${body}</body>${space()}</html>${pick(['', '\n'])}`;
}

module.exports = { make };
