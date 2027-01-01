'use strict';

// Compares two HTML documents the way a browser reads them: the same elements,
// attributes and texts in the same order. Only runs of spaces may be shorter.
const HtmlCheck = (() => {
  const PRE = new Set(['pre', 'textarea', 'listing', 'xmp', 'plaintext']);
  const LOOSE = new Set(['#document', '#document-fragment', 'html', 'head', 'body']);
  const SPACES = /[ \t\n\f\r]+/g;
  const isBlank = (text) => !/[^ \t\n\f\r]/.test(text);

  const isDocument = (text) => /<(?:!doctype|html|head|body)[\s>]/i.test(text);

  // A smaller page may lack the tags that show that it is one, so the caller says.
  function read({ parse, parseFragment }, text, isWhole, options = {}) {
    return isWhole ? parse(text, options) : parseFragment(text, options);
  }

  // The children that count: without comments that may go, and with texts that are
  // next to each other as one.
  function childrenOf(node, keepsComment) {
    const list = [];
    for (const child of (node.content ?? node).childNodes ?? []) {
      if (child.nodeName === '#comment') {
        if (keepsComment(child.data)) list.push(child);
      } else if (child.nodeName === '#text' && list.at(-1)?.nodeName === '#text') {
        list.push({ nodeName: '#text', value: list.pop().value + child.value });
      } else {
        list.push(child);
      }
    }
    if (!LOOSE.has(node.nodeName)) return list;
    // Spaces at the edges of the page, and around what is in its head, are never seen.
    if (node.nodeName === 'html' || node.nodeName === 'head') return list.filter((child) => child.nodeName !== '#text' || !isBlank(child.value));
    return list.map((child, i) => {
      if (child.nodeName !== '#text') return child;
      let { value } = child;
      if (i === 0) value = value.replace(/^[ \t\n\f\r]+/, '');
      if (i === list.length - 1) value = value.replace(/[ \t\n\f\r]+$/, '');
      return { nodeName: '#text', value };
    }).filter((child) => child.nodeName !== '#text' || child.value !== '');
  }

  // Returns null, or the name of the first element that is different.
  // - keepsComment(text): whether a comment must still be there
  // - keepsSpaces(tag, attributes): whether the spaces inside must stay
  // - sameCode(before, after): for the text of script and style
  // - sameAttribute(tag, name, before, after): for values that are not equal;
  //   without a value, the attribute is not there
  // - isOpaque(tag): whether the content is not looked at
  function compare(before, after, rules) {
    const { keepsComment, keepsSpaces, sameCode, sameAttribute, isOpaque } = rules;
    const stack = [[before, after, false, 'html']];
    while (stack.length > 0) {
      const [one, two, exact, place] = stack.pop();
      const first = childrenOf(one, keepsComment);
      const second = childrenOf(two, keepsComment);
      if (one.mode !== two.mode) return 'doctype';
      for (let i = 0; i < Math.max(first.length, second.length); i++) {
        const a = first[i];
        const b = second[i];
        if (!a || !b || a.nodeName !== b.nodeName || a.namespaceURI !== b.namespaceURI) return a?.tagName ?? b?.tagName ?? place;
        if (a.nodeName === '#comment') {
          if (a.data !== b.data) return place;
        } else if (a.nodeName === '#text') {
          const isCode = place === 'script' || place === 'style';
          const isSame = a.value === b.value || (isCode ? sameCode(a.value, b.value) : !exact && a.value.replace(SPACES, ' ') === b.value.replace(SPACES, ' '));
          if (!isSame) return place;
        } else if (a.tagName) {
          const names = new Set([...a.attrs, ...b.attrs].map(({ name }) => name));
          for (const name of names) {
            const left = a.attrs.find((attribute) => attribute.name === name)?.value;
            const right = b.attrs.find((attribute) => attribute.name === name)?.value;
            if (left !== right && !sameAttribute(a.tagName, name, left, right)) return a.tagName;
          }
          if (!isOpaque(a.tagName)) stack.push([a, b, exact || PRE.has(a.tagName) || keepsSpaces(a.tagName, a.attrs), a.tagName]);
        }
      }
    }
    return null;
  }

  return { PRE, isDocument, read, compare };
})();
