'use strict';

// Placeholders of template languages, such as {{ name }} or <% code %>. They are
// no JavaScript, CSS or HTML, so no minifier understands them.
const Templates = (() => {
  // {{{ }}}, {{ }}, {% %}, {# #}, {!! !!}, <% %> and <? ?>.
  const PARTS = /\{\{\{[\s\S]*?\}\}\}|\{\{(?!\{)[\s\S]*?\}\}|\{%[\s\S]*?%\}|\{#[\s\S]*?#\}|\{!![\s\S]*?!!\}|<%[\s\S]*?%>|<\?[\s\S]*?\?>/g;

  const find = (text) => [...text.matchAll(PARTS)].map((match) => ({ part: match[0], index: match.index }));
  const has = (text) => text.search(PARTS) !== -1;

  // Puts a word in the place of each part. `restore` brings the parts back, and
  // `isIn` tells whether a text has any of these words.
  function hide(text) {
    const parts = [];
    let word = 'mlt';
    while (text.includes(word)) word += 'x';
    const hidden = text.replace(PARTS, (part) => `${word}${parts.push(part) - 1}z`);
    const words = new RegExp(`${word}(\\d+)z`, 'g');
    return {
      text: hidden,
      count: parts.length,
      isIn: (code) => code.includes(word),
      restore: (code) => code.replace(words, (_, index) => parts[index]),
    };
  }

  return { find, has, hide };
})();
