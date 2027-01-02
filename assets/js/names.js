'use strict';

// Names of files: what they hold, what the results are called, and which names may
// go into a ZIP.
const Names = (() => {
  const ENDINGS = { js: 'js', css: 'css', html: 'html' };
  const ACCEPTED = /\.(?:js|mjs|cjs|css|html|htm)$/i;

  const baseOf = (path) => path.split(/[\\/]/).at(-1);
  const folderOf = (path) => path.split(/[\\/]/).slice(0, -1).join('/');
  const isAccepted = (name) => ACCEPTED.test(name);
  const isMinified = (name) => /\.min\.(?:js|css)$/i.test(name);

  // For sorting: by folder, then by name, with file2 before file10.
  const collator = new Intl.Collator('en', { numeric: true });
  function compare(a, b) {
    const [foldersA, foldersB] = [a, b].map((path) => path.split(/[\\/]/).slice(0, -1));
    for (let i = 0; i < Math.min(foldersA.length, foldersB.length); i++) {
      const order = collator.compare(foldersA[i], foldersB[i]);
      if (order !== 0) return order;
    }
    return foldersA.length - foldersB.length || collator.compare(baseOf(a), baseOf(b));
  }

  // What pasted code is called.
  const pasted = (language) => `code.${ENDINGS[language]}`;

  // app.js → app.min.js
  const addMin = (name) => (/\.min\.\w+$/i.test(name) ? name : name.replace(/(\.\w+)?$/, (ending) => `.min${ending}`));

  // A name that stays inside the folder it is unpacked in.
  function clean(path) {
    const parts = path
      .split(/[\\/]/)
      .map((part) => part.replace(/[\0-\x1f\x7f<>:"|?*]/g, '_').trim())
      .filter((part, i) => part !== '' && !/^\.+$/.test(part) && !(i === 0 && /^[a-z]_$/i.test(part) && /^[a-z]:/i.test(path)));
    return parts.join('/') || 'file';
  }

  // Gives each path a name of its own, also where capital letters don't count.
  // `companion` is an ending that must be free too, for source maps.
  function makeUnique() {
    const used = new Set();
    const isFree = (name) => {
      const lower = name.toLowerCase();
      const folders = lower.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));
      return !used.has(lower) && !used.has(`${lower}/`) && folders.every((folder) => !used.has(folder));
    };
    return (path, companion = '') => {
      const [, start, ending] = path.match(/^(.*?)((?:\.min)?\.\w+)?$/s);
      let name = path;
      for (let i = 2; !isFree(name) || (companion && !isFree(name + companion)); i++) name = `${start} (${i})${ending ?? ''}`;
      const lower = name.toLowerCase();
      used.add(lower);
      if (companion) used.add(lower + companion);
      lower.split('/').slice(0, -1).forEach((_, i, all) => used.add(`${all.slice(0, i + 1).join('/')}/`));
      return name;
    };
  }

  return { baseOf, folderOf, compare, isAccepted, isMinified, pasted, addMin, clean, makeUnique };
})();
