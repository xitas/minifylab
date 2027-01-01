// The part of Terser that the app uses: everything but the command line and the
// exchange format of other parsers.
import 'terser/lib/transform.js';

export { minify_sync as minify } from 'terser/lib/minify.js';
export { parse } from 'terser/lib/parse.js';
export * as ast from 'terser/lib/ast.js';
