'use strict';

// Makes code smaller without stopping the page: in a worker, and on the page
// itself where there is none.
const Engine = (() => {
  // What the work needs, in this order. The worker reads this list too.
  const SCRIPTS = ['code-error', 'language', 'templates', 'vendor', 'measure', 'minify-js', 'css-check', 'minify-css', 'html-check', 'minify-html', 'minify'].map((name) => `${name}.js`);
  const SECONDS = 60;
  // On the page nothing can stop the work, so it must be short.
  const MAX_ON_PAGE = 250_000;

  let worker = null;
  let isReady = false; // Whether the worker has loaded its scripts.
  // A worker from a file has no Content-Security-Policy on GitHub Pages, but one
  // from a blob gets that of the page. What doesn't work is not tried again.
  const ways = typeof Worker === 'function' ? ['blob', 'file'] : [];
  let current = null; // { job, resolve, timer }
  let loading = null;

  const failure = (message) => ({ ok: false, language: null, error: { message, line: null, column: null, excerpt: null } });

  function closeWorker() {
    worker?.terminate();
    worker = null;
    isReady = false;
  }

  function finish(result) {
    const { resolve, timer } = current;
    clearTimeout(timer);
    current = null;
    resolve(result);
  }

  // Ends the running work, whose promise gives null.
  function stop() {
    if (!current) return;
    if (current.isInWorker) closeWorker();
    finish(null);
  }

  // ===== In a worker =====

  function createWorker() {
    if (ways[0] === 'file') return new Worker('assets/js/worker.js');
    const base = JSON.stringify(new URL('assets/js/', document.baseURI).href);
    const address = URL.createObjectURL(new Blob([`self.workerBase = ${base};\nimportScripts(self.workerBase + 'worker.js');`], { type: 'text/javascript' }));
    try {
      return new Worker(address);
    } finally {
      // The browser may still be reading it, so it goes a little later.
      setTimeout(() => URL.revokeObjectURL(address), 60_000);
    }
  }

  function openWorker() {
    worker = createWorker();
    const mine = worker;
    worker.addEventListener('message', ({ data }) => {
      if (mine !== worker) return;
      if (data === 'ready') isReady = true;
      else if (current) finish(data);
    });
    worker.addEventListener('error', (event) => {
      if (mine !== worker) return;
      event.preventDefault();
      const wasReady = isReady;
      closeWorker();
      if (!wasReady) {
        // It never started: some browsers say so only now.
        ways.shift();
        if (current) start(current);
      } else if (current) {
        finish(failure('The minifier stopped before it was done. The code may be too large for this browser.'));
      }
    });
  }

  function startInWorker(task) {
    if (!worker) openWorker();
    task.isInWorker = true;
    clearTimeout(task.timer);
    task.timer = setTimeout(() => {
      closeWorker();
      finish(failure(`This takes longer than ${task.seconds} seconds, so it was stopped. Try a smaller part, or the level Spaces.`));
    }, task.seconds * 1000);
    worker.postMessage(task.job);
  }

  // ===== On the page =====

  function addScript(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `assets/js/${name}`;
      script.async = false; // In the order of the list.
      script.addEventListener('load', resolve);
      script.addEventListener('error', reject);
      document.head.append(script);
    });
  }

  async function startOnPage(task) {
    clearTimeout(task.timer);
    task.isInWorker = false;
    const { job } = task;
    let result;
    if (job.text.length > MAX_ON_PAGE) {
      result = failure(`Here the work can’t be done in the background, and a text this long would stop the page. Up to ${MAX_ON_PAGE / 1000} KB are possible.`);
    } else {
      try {
        loading ??= Promise.all(SCRIPTS.filter((name) => !document.querySelector(`script[src$="/${name}"]`)).map(addScript));
        await loading;
        await new Promise((resolve) => { setTimeout(resolve); }); // Lets the page show what it has.
        if (task !== current) return;
        result = await Minify.run(job);
      } catch {
        result = failure('The minifiers could not be loaded. Load the page again.');
      }
    }
    if (task === current) finish(result);
  }

  // In the first way that works.
  function start(task) {
    while (ways.length > 0) {
      try {
        startInWorker(task);
        return;
      } catch {
        closeWorker();
        ways.shift();
      }
    }
    startOnPage(task);
  }

  // Takes what Minify.run takes, and gives a promise of what it returns. A new
  // call stops the one that is running, whose promise then gives null.
  function run(job, { seconds = SECONDS } = {}) {
    stop();
    return new Promise((resolve) => {
      current = { job, resolve, seconds, timer: 0, isInWorker: false };
      start(current);
    });
  }

  return { SCRIPTS, MAX_ON_PAGE, run, stop, way: () => ways[0] ?? 'page' };
})();
