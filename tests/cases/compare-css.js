'use strict';

// Compares in a browser what two style sheets do to a page. Returns the first
// differences as texts.
// `pairs` is a list of [name, before, after].
function compareStyles(page, pairs) {
  return page.evaluate((list) => {
    const PSEUDO = [null, '::before', '::after', '::marker', '::placeholder'];
    const nodes = [document.documentElement, ...document.body.querySelectorAll('*')];
    const sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [sheet];
    const customNames = (text) => [...new Set(text.match(/--[\w-]+/g) ?? [])];

    // Browsers show some values as they are written. These mean the same.
    const SIDES = { 'to top': '0deg', 'to right': '90deg', 'to bottom': '180deg', 'to left': '270deg' };
    const plain = (value) =>
      value
        .replaceAll('cubic-bezier(0.25, 0.1, 0.25, 1)', 'ease')
        .replaceAll('cubic-bezier(0, 0, 1, 1)', 'linear')
        .replace(/linear-gradient\((to (?:top|right|bottom|left))(?=,)/g, (_, side) => `linear-gradient(${SIDES[side]}`)
        .replaceAll('linear-gradient(180deg, ', 'linear-gradient(')
        .replace(/(gradient\((?:[^,()]*, )?(?:rgba?\([^)]*\)|[a-z]+)) 0(?:%|px)/g, '$1')
        // A stop before the last one moves to the same place.
        .replace(/ ([\d.]+(?:%|px)), ((?:rgba?\([^)]*\)|[a-z]+)) \1/g, ' $1, $2 0px')
        .replace(/ 100%\)/g, ')');
    const same = (property, one, two) =>
      one === two || plain(one) === plain(two) || (/position/.test(property) && one.replace(/\b0%/g, '0px') === two.replace(/\b0%/g, '0px'));

    // Chromium keeps some old border colors when a :has() rule arrives, also if
    // the same style sheet is compared with itself. The second time is right.
    function apply(css) {
      for (let i = 0; i < 2; i++) {
        sheet.replaceSync(css);
        for (const node of nodes) void getComputedStyle(node).color;
      }
    }

    function look(css, names) {
      apply(css);
      for (const animation of document.getAnimations()) if (animation instanceof CSSTransition) animation.finish();
      return nodes.map((node) => PSEUDO.map((pseudo) => {
        const style = getComputedStyle(node, pseudo);
        // Only boxes that are there, for the pseudo elements.
        if ((pseudo === '::before' || pseudo === '::after') && style.content === 'none') return null;
        if (pseudo === '::placeholder' && node.localName !== 'input') return null;
        if (pseudo === '::marker' && node.localName !== 'li') return null;
        return [...[...style].filter((name) => !name.startsWith('--')), ...names].map((name) => [name, style.getPropertyValue(name)]);
      }));
    }

    // What the cascade can't show: @property, @font-face and keyframes.
    function rules(css) {
      sheet.replaceSync(css);
      const found = {};
      const frames = new Map();
      const visit = (owner) => {
        for (const rule of owner.cssRules ?? []) {
          const kind = rule.constructor.name;
          if (kind === 'CSSKeyframesRule') frames.set(rule.name, [...rule.cssRules].map(({ keyText, style }) => [keyText, style.cssText]));
          else if (kind === 'CSSPropertyRule') found[`property ${rule.name}`] = `${rule.syntax} ${rule.inherits} ${rule.initialValue}`;
          else if (kind === 'CSSStartingStyleRule') {
            // Rules with the same selector may have become one.
            for (const { selectorText = '', style = [] } of rule.cssRules) {
              for (const selector of selectorText.split(', ')) for (const property of style) found[`start ${selector} ${property}`] = true;
            }
          }
          else visit(rule);
        }
      };
      visit(sheet);
      return { found: JSON.stringify(found, Object.keys(found).sort()), frames };
    }

    // The same frames, if an element with their properties looks the same.
    const probe = document.body.appendChild(document.createElement('div'));
    function sameFrames(one, two) {
      const lookOf = (text, names) => {
        probe.style.cssText = text;
        const style = getComputedStyle(probe);
        return names.map((name) => [name, style.getPropertyValue(name)]);
      };
      if (one.length !== two.length) return false;
      return one.every(([key, text], i) => {
        if (key !== two[i][0]) return false;
        probe.style.cssText = text;
        const names = [...probe.style];
        const others = lookOf(two[i][1], names);
        return lookOf(text, names).every(([name, value], k) => same(name, value, others[k][1]));
      });
    }

    const differences = [];
    function differ(name, first, second) {
      let found = null;
      first.forEach((parts, i) => parts.forEach((values, j) => {
        if (found) return;
        const others = second[i][j];
        const where = `${name}: ${nodes[i].localName}${nodes[i].className ? `.${nodes[i].className}` : ''}${PSEUDO[j] ?? ''}`;
        if (!values !== !others) found = `${where} is only there once`;
        else values?.forEach(([property, value], k) => {
          if (!found && !same(property, value, others[k][1])) found = `${where} ${property}: ${value} → ${others[k][1]}`;
        });
      }));
      return found;
    }

    for (const [name, before, after] of list) {
      const names = customNames(before);
      const first = look(before, names);
      const second = look(after, names);
      let found = differ(name, first, second);
      // Sizes in containers may depend on what was there before, also if a style
      // sheet is compared with itself. So a difference must show in both orders.
      if (found) {
        const secondAgain = look(after, names);
        const firstAgain = look(before, names);
        if (!differ(name, firstAgain, second) || !differ(name, first, secondAgain)) found = null;
      }
      const [one, two] = [rules(before), rules(after)];
      if (!found && one.found !== two.found) found = `${name}: ${one.found} → ${two.found}`;
      sheet.replaceSync('');
      const frameNames = new Set([...one.frames.keys(), ...two.frames.keys()]);
      for (const frame of frameNames) if (!found && !sameFrames(one.frames.get(frame) ?? [], two.frames.get(frame) ?? [])) found = `${name}: @keyframes ${frame}`;
      if (found) differences.push(found);
    }
    probe.remove();
    document.adoptedStyleSheets = [];
    return differences;
  }, pairs);
}

module.exports = { compareStyles };
