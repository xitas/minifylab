'use strict';

// Compares style sheets before and after, by what is in them: which properties
// each selector has, inside which @ rules. It knows nothing of how the minifier
// works, so it also finds what that one doesn't know.
const CssCheck = (() => {
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const PARTS = ['width', 'style', 'color'];
  // Shorthands whose name is not the beginning of the long name.
  const SHORT = {
    'flex-direction': ['flex-flow'],
    'flex-wrap': ['flex-flow'],
    'row-gap': ['gap', 'grid-gap'],
    'column-gap': ['gap', 'grid-gap'],
    'grid-row-gap': ['gap', 'grid-gap'],
    'grid-column-gap': ['gap', 'grid-gap'],
    'grid-gap': ['gap'],
    'column-width': ['columns'],
    'column-count': ['columns'],
    'column-height': ['columns'],
    'word-wrap': ['overflow-wrap'],
  };

  // The properties that can set this one too.
  function shorthands(property) {
    const list = [...(SHORT[property] ?? [])];
    for (let end = property.lastIndexOf('-'); end > 0; end = property.lastIndexOf('-', end - 1)) list.push(property.slice(0, end));
    if (SIDES.includes(property) || property.startsWith('inset-')) list.push('inset');
    const place = property.match(/^(?:align|justify)-(content|items|self)$/);
    if (place) list.push(`place-${place[1]}`);
    if (/^grid-(?:row|column)(?:-|$)/.test(property)) list.push('grid-area');
    if (/^border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius$/.test(property)) list.push('border-radius');
    const part = property.match(/^border-.+-(width|style|color)$/)?.[1];
    if (part) list.push(`border-${part}`);
    return list;
  }

  // Whether the properties of a rule still set this one: itself, in a shorthand,
  // or taken apart into longer names.
  function covers(present, property) {
    if (present.has(property) || shorthands(property).some((name) => present.has(name))) return true;
    if ([...present].some((other) => shorthands(other).includes(property))) return true;
    return /^border(?:-(?:top|right|bottom|left))?$/.test(property) && PARTS.every((part) => present.has(`border-${part}`) || present.has('border'));
  }

  // A selector list as its selectors. Commas inside brackets and quotes stay.
  function split(text) {
    const list = [];
    let depth = 0;
    let quote = '';
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const letter = text[i];
      if (letter === '\\') i++;
      else if (quote) quote = letter === quote ? '' : quote;
      else if (letter === '"' || letter === "'") quote = letter;
      else if (letter === '(' || letter === '[') depth++;
      else if (letter === ')' || letter === ']') depth--;
      else if (letter === ',' && depth === 0) {
        list.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    list.push(text.slice(start).trim());
    return list;
  }

  const isCustom = (property) => property.startsWith('--');
  const unescape = (text) => text.replace(/\\(?:([\da-f]{1,6})\s?|(.))/gi, (_, code, letter) => letter ?? String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff)));
  const propertyOf = ({ prop }) => (isCustom(prop) ? prop : unescape(prop).toLowerCase());
  const inLine = (text) => text.replace(/\s+/g, ' ').trim();
  const atRuleOf = ({ name, params }) => `@${name.toLowerCase()}${params ? ` ${inLine(params)}` : ''}`;

  // Every property, rule and @ rule in order. Steps that only rewrite values must
  // leave this list as it is.
  function outline(root) {
    const list = [];
    root.walk((node) => {
      if (node.type === 'decl') list.push({ kind: node.value.trim() === '' && !isCustom(node.prop) ? 'empty' : propertyOf(node), name: () => name(node) });
      else if (node.type === 'rule') list.push({ kind: '{', name: () => name(node) });
      else if (node.type === 'atrule' && node.name.toLowerCase() !== 'charset') list.push({ kind: `@${node.name.toLowerCase()}`, name: () => name(node) });
    });
    return list;
  }

  // How a message calls a part of the code: ".a { color }".
  function name(node) {
    if (node.type === 'atrule') return shorten(atRuleOf(node));
    if (node.type === 'rule') return shorten(node.selector);
    const { parent } = node;
    return parent && parent.type !== 'root' ? `${name(parent)} { ${node.prop} }` : node.prop;
  }
  // The same from a place, for what is no longer in the tree.
  const nameOf = (place, property) => {
    const outer = place.split('\n').slice(1).join(' ');
    return outer ? `${shorten(outer)} { ${property} }` : property;
  };
  const shorten = (text) => {
    const line = inLine(text);
    return line.length > 60 ? `${line.slice(0, 59)}…` : line;
  };

  // What the first outline has and the second one lacks.
  function missingIn(before, after) {
    const isSame = before.length === after.length && before.every(({ kind }, i) => kind === after[i].kind);
    if (isSame) return [];
    const left = new Map();
    for (const { kind } of after) left.set(kind, (left.get(kind) ?? 0) + 1);
    const missing = [];
    for (const { kind, name: getName } of before) {
      const count = left.get(kind) ?? 0;
      if (count > 0) left.set(kind, count - 1);
      else missing.push(getName());
    }
    return missing.length > 0 ? missing : ['the order of the rules'];
  }

  // The properties of each selector, by its place: the @ rules and selectors
  // around it, each on a line. Later steps may change the tree, so nothing here
  // points to it. `atRules` tells of each @ rule whether it counts without content.
  function content(root) {
    const places = new Map();
    const atRules = new Map();
    const add = (place, property) => {
      if (!places.has(place)) places.set(place, new Set());
      places.get(place).add(property);
    };
    // `inside` is the list of places that the parent stands for.
    function visit(container, inside) {
      for (const node of container.nodes ?? []) {
        if (node.type === 'decl') {
          for (const place of inside) add(place, propertyOf(node));
        } else if (node.type === 'rule') {
          visit(node, inside.flatMap((place) => split(inLine(node.selector)).map((selector) => `${place}\n${selector}`)));
        } else if (node.type === 'atrule') {
          const key = atRuleOf(node);
          // Names and order of these count, even when they hold nothing.
          if (!node.nodes || (node.nodes.length === 0 && /^@(?:layer|keyframes|property)\b/.test(key))) {
            if (key !== '@layer' && !/^@charset\b/.test(key)) for (const place of inside) atRules.set(`${place}\n${key}`, true);
          } else {
            for (const place of inside) atRules.set(`${place}\n${key}`, atRules.get(`${place}\n${key}`) ?? false);
          }
          visit(node, inside.map((place) => `${place}\n${key}`));
        }
      }
    }
    visit(root, ['']);
    return { places, atRules };
  }

  // A second @keyframes or @counter-style with a name takes the place of the first.
  const OVERRIDDEN = /\n@(?:-\w+-)?(?:keyframes|counter-style)\b[^\n]*/;

  // What is gone although nothing else says the same: a list of names.
  function lostIn(before, after) {
    const lost = new Set();
    for (const [place, properties] of before.places) {
      const present = after.places.get(place) ?? new Set();
      for (const property of properties) {
        if (covers(present, property)) continue;
        const end = place.match(OVERRIDDEN);
        if (end && after.atRules.has(place.slice(0, end.index + end[0].length))) continue;
        lost.add(nameOf(place, property));
      }
    }
    for (const [key, counts] of before.atRules) {
      if (!counts || after.atRules.has(key)) continue;
      // An empty @layer is not needed when its name comes up before.
      const layer = key.match(/^([^]*\n)@layer (.+)$/);
      if (layer && split(layer[2]).every((one) => [...after.atRules.keys()].some((other) => other.startsWith(`${layer[1]}@layer `) && split(other.slice(layer[1].length + 7)).includes(one)))) continue;
      lost.add(shorten(key.replaceAll('\n', ' ').trim()));
    }
    return [...lost];
  }

  return { outline, missingIn, content, lostIn, split };
})();
