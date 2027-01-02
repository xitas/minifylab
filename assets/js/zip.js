'use strict';

// Writes ZIP files. Format: https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
const Zip = (() => {
  const VERSION = 20; // Folders and deflate.
  const UNIX = 3 << 8;
  const UTF8 = 0x0800;
  const FILE_MODE = 0o100644 * 0x10000;
  const MAX_FILES = 0xffff;
  const MAX_BYTES = 0xffffffff;

  const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
    let value = i;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // null where the browser can't do it, or where it would not get smaller.
  async function deflate(bytes) {
    if (bytes.length === 0 || typeof CompressionStream !== 'function') return null;
    let stream;
    try {
      stream = new CompressionStream('deflate-raw');
    } catch {
      return null; // Older browsers only know gzip.
    }
    const packed = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
    return packed.length < bytes.length ? packed : null;
  }

  // Dates in a ZIP begin in 1980 and have no time zone.
  function stamp(time) {
    const date = new Date(time);
    if (!(date.getFullYear() >= 1980 && date.getFullYear() <= 2107)) return { day: 0x21, clock: 0 };
    return {
      day: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
      clock: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    };
  }

  // Numbers as [value, bytes], one after the other.
  function record(...fields) {
    const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
    let at = 0;
    for (const [value, size] of fields) {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    }
    return new Uint8Array(view.buffer);
  }

  // Takes [{ name, content, modified }] with texts or bytes, and gives a Blob.
  async function make(entries) {
    if (entries.length > MAX_FILES) throw new RangeError('Too many files for a ZIP');
    const encoder = new TextEncoder();
    const parts = [];
    const directory = [];
    let offset = 0;
    for (const { name, content, modified = Date.now() } of entries) {
      const title = encoder.encode(name);
      const bytes = typeof content === 'string' ? encoder.encode(content) : content;
      const packed = await deflate(bytes);
      const data = packed ?? bytes;
      const { day, clock } = stamp(modified);
      // The same in both places: flags, method, date, CRC, sizes, name, extras.
      const shared = [[UTF8, 2], [packed ? 8 : 0, 2], [clock, 2], [day, 2], [crc32(bytes), 4], [data.length, 4], [bytes.length, 4], [title.length, 2], [0, 2]];
      const head = record([0x04034b50, 4], [VERSION, 2], ...shared);
      parts.push(head, title, data);
      directory.push(record([0x02014b50, 4], [UNIX | VERSION, 2], [VERSION, 2], ...shared, [0, 2], [0, 2], [0, 2], [FILE_MODE, 4], [offset, 4]), title);
      offset += head.length + title.length + data.length;
      if (offset > MAX_BYTES) throw new RangeError('Too large for a ZIP');
    }
    const size = directory.reduce((sum, part) => sum + part.length, 0);
    const end = record([0x06054b50, 4], [0, 2], [0, 2], [entries.length, 2], [entries.length, 2], [size, 4], [offset, 4], [0, 2]);
    return new Blob([...parts, ...directory, end], { type: 'application/zip' });
  }

  return { crc32, make };
})();
