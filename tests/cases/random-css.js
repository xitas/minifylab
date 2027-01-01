'use strict';

// Random style sheets for the page in css.js. They use few selectors, so that the
// rules meet each other often.
const { random } = require('./random.js');

const SIMPLE = ['.a', '.b', '.c', '.d', '.box', '.card', '.title', '.list', 'li', 'p', 'h2', 'input', 'td', '#one', '#two', '[data-x="1"]', 'li:first-child', 'li:nth-child(2n+1)', ':is(.a,.b)', ':where(.c)', '.a:not(.b)', ':has(> .c)', '.a::before', '.b::after', 'input::placeholder', ':unknown(x)', '.a::-webkit-nope'];
const COLORS = ['red', '#ff0000', 'blue', 'rgba(0, 0, 255, 0.5)', 'transparent', 'currentColor', 'hsl(0deg 100% 50%)', 'var(--color)', 'var(--none, green)', 'oklch(60% 0.15 50)', 'inherit', 'initial'];
const LENGTHS = ['0', '0px', '1px', '2px', '3px', '10.0px', '0.50em', 'auto', 'calc(1px + 2px)', 'calc(100% - (1px + 2px))', 'var(--size)', 'var(--none, 4px)', 'inherit', 'unset', '5%', '-1px', 'max(1px, 2px)'];
const SIDES = ['top', 'right', 'bottom', 'left'];
const LOGICAL = ['inline-start', 'inline-end', 'block-start', 'block-end', 'inline', 'block'];

// The same property twice: the first one is for browsers that don't know the
// second. Some of these are unknown everywhere.
const FALLBACKS = [
  ['width', '100vh', '100dvh'], ['height', '10px', 'max(1px, 2dvh)'], ['color', 'red', 'oklch(60% 0.15 50)'], ['color', 'blue', 'color-mix(in srgb, red 50%, blue)'], ['display', '-webkit-box', 'flex'], ['background', 'red', 'linear-gradient(red, blue)'],
  ['position', '-webkit-sticky', 'sticky'], ['margin-top', '1px', 'not-known(1px)'], ['padding', '1px 2px', '1dvh 2px'], ['overflow', 'hidden', 'clip'], ['width', 'calc(1px + 2px)', 'calc-size(auto, size)'], ['inset', '0px', 'env(nothing)'], ['text-align', 'inherit', '-webkit-match-parent'], ['min-width', '0px', 'var(--size)'],
];

function make(seed) {
  const { pick, chance, below, some } = random(seed);
  const length = () => pick(LENGTHS);
  const color = () => pick(COLORS);
  const box = () => Array.from({ length: 1 + below(4) }, length).join(' ');
  const line = () => [pick(['1px', '2px', 'thin', '0']), pick(['solid', 'dashed', 'none']), color()].slice(0, 1 + below(3)).join(' ');
  const PROPERTIES = [
    () => `color: ${color()}`,
    () => `background-color: ${color()}`,
    () => `background: ${pick([color(), 'none', `${color()} url(a.png) no-repeat left top`, `linear-gradient(${color()}, blue)`])}`,
    () => `background-position: ${pick(['center center', 'left top', '10px 50%', 'bottom 1px right 2px'])}`,
    () => `${pick(['margin', 'padding', 'scroll-margin'])}: ${box()}`,
    () => `${pick(['margin', 'padding', 'scroll-margin'])}-${pick(SIDES)}: ${length()}`,
    () => `${pick(['margin', 'padding'])}-${pick(LOGICAL)}: ${length()}`,
    () => `${pick([...SIDES, 'inset', 'inset-inline', 'inset-block-start'])}: ${length()}`,
    () => `border: ${line()}`,
    () => `border-${pick([...SIDES, ...LOGICAL])}: ${line()}`,
    () => `border-${pick(['width', 'top-width', 'left-width'])}: ${pick(['0', '1px', 'thin', 'medium'])}`,
    () => `border-${pick(['style', 'top-style', 'right-style'])}: ${pick(['solid', 'none', 'dotted'])}`,
    () => `border-${pick(['color', 'bottom-color', 'left-color', 'inline-color'])}: ${color()}`,
    () => `${pick(['border-radius', 'border-top-left-radius', 'border-bottom-right-radius', 'border-start-start-radius'])}: ${pick(['1px', '0px', '50%', '2px'])}`,
    () => `border-image: ${pick(['none', 'url(a.png) 1'])}`,
    () => `${pick(['width', 'height', 'min-width', 'max-height', 'flex-basis'])}: ${length()}`,
    () => `display: ${pick(['block', 'flex', 'grid', 'inline', 'inline flex', 'block flow-root', 'nonsense', 'none'])}`,
    () => `${pick(['font', 'font-weight', 'font-family', 'font-size', 'line-height'])}: ${pick(['bold 12px/1.5 "A B", serif', 'bold', '"A B", Arial, sans-serif', '12px', '1.50', 'inherit'])}`,
    () => `${pick(['overflow', 'overflow-x', 'overflow-y'])}: ${pick(['hidden', 'visible', 'auto', 'clip'])}`,
    () => `${pick(['gap', 'row-gap', 'column-gap'])}: ${pick(['1px', '0px', '2px 3px', 'normal'])}`,
    () => `${pick(['flex', 'flex-grow', 'flex-shrink'])}: ${pick(['1', '0', '1 1 0px', 'none', 'auto', '2 0 1px'])}`,
    () => `${pick(['place-items', 'align-items', 'justify-items', 'align-content', 'place-content'])}: ${pick(['center', 'start', 'center center', 'stretch'])}`,
    () => `${pick(['columns', 'column-count', 'column-width'])}: ${pick(['auto', '2', '10px', '2 10px'])}`,
    () => `${pick(['list-style', 'list-style-type', 'list-style-position'])}: ${pick(['none', 'inside', 'square', 'circle inside'])}`,
    () => `${pick(['transition', 'transition-duration', 'animation'])}: ${pick(['none', '100ms', 'color 1s ease 0s', 'move 2s linear infinite'])}`,
    () => `transform: ${pick(['none', 'translate(1px, 0)', 'rotate(360deg) scale(1, 2)', 'translate3d(0, 0, 0)'])}`,
    () => `${pick(['grid-area', 'grid-row', 'grid-column-start'])}: ${pick(['1', '1 / 2', 'span 2', 'auto'])}`,
    () => `${pick(['outline', 'outline-width', 'text-decoration', 'text-decoration-line'])}: ${pick(['none', '0', 'underline', '1px solid red', 'underline dotted red'])}`,
    () => `opacity: ${pick(['0', '1', '.5', '0.50', '50%'])}`,
    () => `z-index: ${pick(['auto', '1', '-1', '010'])}`,
    () => `content: ${pick(['"x"', "'a\"b'", 'none', '"\\201C"', 'counter(x)'])}`,
    () => `all: ${pick(['unset', 'initial', 'revert'])}`,
    () => `--${pick(['color', 'size', 'odd'])}: ${pick(['red', '5px', '#FF0000', '{ a: b }', '', '0px', 'calc(1px  + 1px)'])}`,
    () => `-webkit-${pick(['box-shadow: 0 0 1px red', 'user-select: none', 'line-clamp: 2', 'transform: none'])}`,
    () => {
      const [name, old, fresh] = pick(FALLBACKS);
      return `${name}: ${old}; ${name}: ${fresh}`;
    },
    () => `unknown-${pick(['one', 'two'])}: ${pick(['1  2', 'x(y)'])}`,
  ];
  const property = () => pick(PROPERTIES)() + (chance(0.08) ? ' !important' : '');
  const selector = (isNested) => {
    const one = () => {
      const simple = pick(SIMPLE);
      const joined = chance(0.3) ? `${pick(SIMPLE.slice(0, 12))}${pick([' ', ' > ', ' + ', ' ~ '])}${simple}` : simple;
      return isNested ? pick([`& ${joined}`, `&${pick(['.a', '.b', ':first-child'])}`, joined, `${pick(['.a', '.box'])} &`, `> ${simple}`]) : joined;
    };
    return Array.from({ length: chance(0.3) ? 2 + below(2) : 1 }, one).join(', ');
  };
  const block = (depth) => {
    const parts = Array.from({ length: 1 + below(4) }, property);
    if (depth < 2 && chance(0.25)) parts.splice(below(parts.length + 1), 0, `\n${chance(0.7) ? rule(depth + 1) : `${atRule()} { ${block(depth + 1)} }`}\n`);
    return parts.map((part) => (/\}\s*$/.test(part) && part.startsWith('\n') ? part : `${part};`)).join(' ');
  };
  const rule = (depth = 0) => `${selector(depth > 0)} { ${block(depth)} }`;
  const atRule = () => pick(['@media (min-width: 1px)', '@media print', '@media screen and (max-width: 99999px)', '@supports (display: grid)', '@layer one', '@layer two', '@container (min-width: 0px)', '@container box (min-width: 100px)']);
  const top = () => {
    if (chance(0.75)) return rule();
    return pick([
      () => `${atRule()} { ${some(3, () => rule()).join(' ')} }`,
      () => `${atRule()} { ${atRule()} { ${rule()} } }`,
      () => `@layer ${pick(['two, one', 'one', 'three, two'])};`,
      () => `@scope (${pick(['.a', '.box', '#one'])})${pick(['', ' to (.card)', ' to (.c)'])} { ${rule()} :scope { ${property()} } }`,
      () => `@keyframes ${pick(['move', 'other'])} { from { ${property()} } to { ${property()} } }`,
      () => `@property --size { syntax: "<length>"; inherits: ${pick(['true', 'false'])}; initial-value: ${pick(['0px', '7px'])} }`,
      () => `@starting-style { ${rule()} }`,
    ])();
  };
  return Array.from({ length: 2 + below(9) }, top).join('\n');
}

module.exports = { FALLBACKS, make };
