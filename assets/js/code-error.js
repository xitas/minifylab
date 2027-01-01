'use strict';

// Code that can't be made smaller, with the place of the mistake and a sentence
// in plain words. Lines and columns count from 1; without a place, they are null.
class CodeError extends Error {
  constructor(message, { line = null, column = null } = {}) {
    super(message);
    this.name = 'CodeError';
    this.line = line;
    this.column = column;
  }

  // The place of a position in a text.
  static at(message, text, position) {
    const before = text.slice(0, position).split(/\r\n?|\n/);
    return new CodeError(message, { line: before.length, column: before.at(-1).length + 1 });
  }

  // What the page shows, with the line itself. Long lines are cut around the place.
  static describe(error, text) {
    const MAX = 120;
    const { message, line, column } = error;
    if (line === null) return { message, line, column, excerpt: null };
    const full = text.split(/\r\n?|\n/)[line - 1] ?? '';
    const start = full.length > MAX ? Math.max(0, Math.min((column ?? 1) - 1 - MAX / 2, full.length - MAX)) : 0;
    const part = full.slice(start, start + MAX);
    return { message, line, column, excerpt: `${start > 0 ? '…' : ''}${part}${start + MAX < full.length ? '…' : ''}` };
  }
}
