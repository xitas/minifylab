'use strict';

const parse5 = require('parse5');

const SPACES = /[ \t\n\f\r]+/g;

// The elements with their attributes, and the texts with runs of spaces as one.
// Spaces at the edges of the page and in its head are left out, as they are never
// seen. Comments inside noscript are a text for browsers with scripts.
// `isDocument` tells whether the text is a whole page, which may not show when
// tags are left out. This is done without the check of the engine.
const isPage = (html) => /<(?:html|head|body|!doctype)/i.test(html);

function outline(html, { isDocument = isPage(html), scriptingEnabled = true, withAttributes = true } = {}) {
  const list = [];
  const visit = (node, exact) => {
    const children = ((node.content ?? node).childNodes ?? []).filter(({ nodeName }) => nodeName !== '#comment');
    const isEdge = ['body', '#document-fragment'].includes(node.nodeName);
    const isHead = ['html', 'head', '#document'].includes(node.nodeName);
    let text = '';
    const addText = (isFirst, isLast) => {
      let shown = exact ? text : text.replace(/<!--.*?-->/g, '').replace(SPACES, ' ');
      if (!exact && (isHead || (isEdge && isFirst))) shown = shown.replace(/^ /, '');
      if (!exact && (isHead || (isEdge && isLast))) shown = shown.replace(/ $/, '');
      if (shown !== '') list.push(shown);
      text = '';
    };
    let isFirst = true;
    for (const child of children) {
      if (child.nodeName === '#text') {
        text += child.value;
        continue;
      }
      addText(isFirst, false);
      isFirst = false;
      if (!child.tagName) continue;
      const attributes = child.attrs.map(({ name, value }) => `${name}=${value.trim().split(/\s+/).join(' ')}`).sort();
      list.push(withAttributes ? { tag: child.tagName, attributes } : { tag: child.tagName });
      if (!['script', 'style'].includes(child.tagName)) visit(child, exact || ['pre', 'textarea'].includes(child.tagName) || /white-space:\s*pre/.test(attributes.join()));
      list.push({ end: child.tagName });
    }
    addText(isFirst, true);
  };
  visit(isDocument ? parse5.parse(html, { scriptingEnabled }) : parse5.parseFragment(html, { scriptingEnabled }), false);
  return list;
}

module.exports = { isPage, outline };
