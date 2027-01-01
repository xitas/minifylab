// Stands in for what the app never uses: reading files, and the minifiers and the
// address shortener that html-minifier-terser brings along. The app gives it
// functions of its own instead.
export const existsSync = () => false;

function unused() {
  throw new Error('Not part of this build');
}

export const readFileSync = unused;
export const minify = unused;
export const domprops = [];
export default unused;
