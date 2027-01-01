'use strict';

// Loads the minifier of a language when it is first needed, in a worker and on
// the page.
const Vendor = (() => {
  const FILES = {
    js: { file: 'terser.js', name: 'VendorJs' },
    css: { file: 'cssnano.js', name: 'VendorCss' },
    html: { file: 'html-minifier.js', name: 'VendorHtml' },
  };
  const loads = new Map();

  function addScript(address) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = address;
      script.addEventListener('load', resolve);
      script.addEventListener('error', () => {
        script.remove();
        reject(new Error(`Could not load ${address}`));
      });
      document.head.append(script);
    });
  }

  async function start({ file, name }, language) {
    try {
      // Addresses in a worker begin at its own file, or at the folder it was given.
      if (typeof importScripts === 'function') importScripts(`${globalThis.workerBase ?? ''}../vendor/${file}`);
      else await addScript(`assets/vendor/${file}`);
    } catch (error) {
      if (error.name === 'SyntaxError') throw new CodeError(`This browser is too old for ${Language.NAMES[language]}.`);
      throw new CodeError(`The minifier for ${Language.NAMES[language]} could not be loaded. Check the connection and try again.`);
    }
    // A browser that can't read the file leaves nothing behind.
    if (!globalThis[name]) throw new CodeError(`This browser is too old for ${Language.NAMES[language]}.`);
    return globalThis[name];
  }

  function load(language) {
    if (!loads.has(language)) {
      const loading = start(FILES[language], language);
      loads.set(language, loading);
      loading.catch(() => loads.delete(language)); // The next try starts again.
    }
    return loads.get(language);
  }

  return { FILES, load };
})();
