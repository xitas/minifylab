// The few functions of Node's "path" and "url" that PostCSS needs for source maps,
// for names without folders.
const clean = (name) => String(name).replace(/^(?:file:\/+|\.?\/)+/, '');

export const sep = '/';
export const isAbsolute = (name) => name.startsWith('/');
export const resolve = (...names) => `/${clean(names.at(-1) ?? '')}`;
export const join = resolve;
export const dirname = () => '/';
export const relative = (from, to) => clean(to);
export const fileURLToPath = (url) => `/${clean(url)}`;
export const pathToFileURL = (name) => new URL(`file:///${clean(name)}`);
export default { sep, isAbsolute, resolve, join, dirname, relative, fileURLToPath, pathToFileURL };
