'use strict';

// Turns results into files. The engine names the source map after app.min.js; where
// a file gets another name, the map and the code must say so.
const Output = (() => {
  const LINK = /\n(?:\/\/# sourceMappingURL=[^\n]*|\/\*# sourceMappingURL=[^\n]*\*\/)$/;

  // The files of a result called `name`: the code, and its map if there is one.
  function files(result, name) {
    if (!result.map) return [{ name, content: result.code }];
    const base = Names.baseOf(name);
    const map = JSON.parse(result.map);
    map.file = base;
    // Two files with one name would hide each other in the developer tools.
    map.sources = map.sources.map((source) => (source === base ? source.replace(/(\.\w+)$/, '.source$1') : source));
    const address = encodeURIComponent(`${base}.map`);
    const link = result.language === 'css' ? `\n/*# sourceMappingURL=${address} */` : `\n//# sourceMappingURL=${address}`;
    return [
      { name, content: result.code.replace(LINK, () => link) },
      { name: `${name}.map`, content: JSON.stringify(map) },
    ];
  }

  // Everything for the ZIP. Each item is { path, bytes, modified, result }, and
  // without a result, the bytes go in as they are. `renamed` counts the files that
  // share their path with another one.
  function all(items, { addMin = false } = {}) {
    const unique = Names.makeUnique();
    const entries = [];
    let renamed = 0;
    for (const { path, bytes, modified, result } of items) {
      const cleaned = Names.clean(path);
      const wanted = addMin && result ? Names.addMin(cleaned) : cleaned;
      const name = unique(wanted, result?.map ? '.map' : '');
      if (name !== wanted) renamed++;
      const made = result ? files(result, name) : [{ name, content: bytes }];
      for (const file of made) entries.push({ ...file, modified });
    }
    return { entries, renamed };
  }

  // The name of the ZIP: that of the folder, if all files come from one.
  function zipName(paths) {
    const tops = new Set(paths.map((path) => (Names.folderOf(path) ? Names.clean(path).split('/')[0] : '')));
    const [top] = tops;
    return tops.size === 1 && top ? `${top}-minified.zip` : 'minified.zip';
  }

  return { files, all, zipName };
})();
