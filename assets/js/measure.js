'use strict';

// Sizes of a text in bytes: as it is, and as servers send it.
const Measure = (() => {
  const encoder = new TextEncoder();
  const bytes = (text) => encoder.encode(text).length;

  // null where the browser can't compress.
  async function gzip(text) {
    if (typeof CompressionStream !== 'function') return null;
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    let size = 0;
    const reader = stream.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) size += part.value.length;
    return size;
  }

  return { bytes, gzip };
})();
