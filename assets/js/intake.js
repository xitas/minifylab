'use strict';

// Takes in files that were chosen or dropped, and says what was left out.
const Intake = (() => {
  const LIMITS = { files: 500, each: 10_000_000, all: 50_000_000 };
  const SKIPPED_FOLDERS = new Set(['node_modules', '.git']);
  const OTHER_TOOLS = { json: 'JSON Prettify', svg: 'SVGStudio' };
  const SHOWN = 3;

  // The path of the folder that is not wanted, if the file is in one.
  function skippedFolder(path) {
    const folders = path.split('/').slice(0, -1);
    const at = folders.findIndex((part) => SKIPPED_FOLDERS.has(part.toLowerCase()));
    return at < 0 ? null : folders.slice(0, at + 1).join('/');
  }

  // ===== Where files come from =====

  // From a file field, where a folder gives each file its path.
  const fromField = (list) => ({ found: [...list].map((file) => ({ path: file.webkitRelativePath || file.name, file })), folders: [], unreadable: 0 });

  // The browser gives the content of a folder in parts, and says with an empty one
  // that there is no more.
  async function readFolder(folder) {
    const reader = folder.createReader();
    const all = [];
    for (;;) {
      const part = await new Promise((resolve, reject) => { reader.readEntries(resolve, reject); });
      if (part.length === 0) return all;
      all.push(...part);
    }
  }

  // What is dropped can only be asked for in the event itself, so this takes its
  // entries before it waits for anything.
  function fromDrop(transfer) {
    const items = [...(transfer.items ?? [])].filter(({ kind }) => kind === 'file');
    const roots = items.map((item) => item.webkitGetAsEntry?.() ?? item.getAsFile()).filter(Boolean);
    return roots.length > 0 ? walk(roots) : Promise.resolve(fromField(transfer.files));
  }

  async function walk(roots) {
    const found = [];
    const folders = [];
    let unreadable = 0;
    async function visit(entry) {
      try {
        if (entry instanceof Blob) {
          found.push({ path: entry.name, file: entry });
        } else if (entry.isDirectory) {
          if (SKIPPED_FOLDERS.has(entry.name.toLowerCase())) folders.push(entry.fullPath.replace(/^\//, ''));
          else for (const child of await readFolder(entry)) await visit(child);
        } else {
          const path = entry.fullPath.replace(/^\//, '');
          // Others are only counted, so there is no need to open them.
          const file = Names.isAccepted(path) ? await new Promise((resolve, reject) => { entry.file(resolve, reject); }) : null;
          found.push({ path, file });
        }
      } catch {
        unreadable++;
      }
    }
    for (const root of roots) await visit(root);
    return { found, folders, unreadable };
  }

  // ===== What is taken =====

  // null for bytes that are no UTF-8. UTF-16 often has zeros, which no code has.
  function decode(bytes) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      return text.includes('\0') ? null : text;
    } catch {
      return null;
    }
  }

  // `present` are the files that are open already. Gives { files, left }, where a
  // file is { path, bytes, modified, isText } and `left` what was left out.
  async function take({ found, folders = [], unreadable = 0 }, present = []) {
    const files = [];
    const left = { folders: new Set(folders), others: 0, json: 0, svg: 0, large: [], tooMany: 0, tooMuch: 0, again: 0, unreadable, notText: null };
    let total = present.reduce((sum, { bytes }) => sum + bytes.length, 0);
    for (const { path, file } of found) {
      const folder = skippedFolder(path);
      if (folder) {
        left.folders.add(folder);
        continue;
      }
      if (!Names.isAccepted(path)) {
        const ending = path.match(/\.(json|svg)$/i)?.[1].toLowerCase();
        if (ending) left[ending]++;
        else left.others++;
        continue;
      }
      if (file.size > LIMITS.each) left.large.push(path);
      else if (present.some((one) => one.path === path && one.bytes.length === file.size && one.modified === file.lastModified)) left.again++;
      else if (present.length + files.length >= LIMITS.files) left.tooMany++;
      else if (total + file.size > LIMITS.all) left.tooMuch++;
      else {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          files.push({ path, bytes, modified: file.lastModified, isText: decode(bytes) !== null });
          total += bytes.length;
        } catch {
          left.unreadable++;
        }
      }
    }
    return { files, left };
  }

  const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
  const was = (number) => (number === 1 ? 'was' : 'were');

  // Sentences about what was left out: { text, tool }, where `tool` is the name of
  // the right one for these files.
  function describe(left) {
    const list = [];
    const add = (text, tool = null) => list.push({ text, tool });
    for (const ending of ['json', 'svg']) if (left[ending] > 0) add(`${count(left[ending], `${ending.toUpperCase()} file`)} ${was(left[ending])} left out. The right tool is`, OTHER_TOOLS[ending]);
    if (left.others > 0) add(`${count(left.others, 'file')} ${was(left.others)} left out: not JavaScript, CSS or HTML.`);
    if (left.folders.size > 0) add(`${count(left.folders.size, 'folder')} ${was(left.folders.size)} left out: ${[...new Set([...left.folders].map(Names.baseOf))].join(' and ')}.`);
    if (left.large.length > 0) {
      const names = left.large.slice(0, SHOWN).map(Names.baseOf).join(', ') + (left.large.length > SHOWN ? ` and ${left.large.length - SHOWN} more` : '');
      add(`${count(left.large.length, 'file')} ${was(left.large.length)} left out, because a file can have up to ${Sizes.format(LIMITS.each)}: ${names}.`);
    }
    if (left.tooMany > 0) add(`${count(left.tooMany, 'file')} ${was(left.tooMany)} left out, because there can be up to ${LIMITS.files}.`);
    if (left.tooMuch > 0) add(`${count(left.tooMuch, 'file')} ${was(left.tooMuch)} left out, because all files together can have up to ${Sizes.format(LIMITS.all)}.`);
    if (left.again > 0) add(`${count(left.again, 'file')} ${was(left.again)} open already.`);
    if (left.unreadable > 0) add(`${count(left.unreadable, 'file')} could not be read.`);
    if (left.notText) add(`${left.notText} is not in UTF-8, so it was not opened. Save it as UTF-8 first.`);
    return list;
  }

  // The same in one short line.
  function summarize(left) {
    const files = left.json + left.svg + left.others + left.large.length + left.tooMany + left.tooMuch + left.unreadable + (left.notText ? 1 : 0);
    const folders = left.folders.size;
    const parts = [files > 0 && count(files, 'file'), folders > 0 && count(folders, 'folder')].filter(Boolean);
    if (parts.length > 0) return `${parts.join(' and ')} ${was(files + folders)} left out`;
    return left.again > 0 ? `${count(left.again, 'file')} ${was(left.again)} open already` : '';
  }

  return { LIMITS, fromField, fromDrop, take, decode, describe, summarize };
})();
