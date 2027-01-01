'use strict';

// Does the work of engine.js in the background: one job after the other. The
// page ends this worker to stop a job.
//
// Addresses in a worker made from a blob have nothing to begin at, so the page
// gives the address of this folder.
const scriptBase = self.workerBase ?? '';
importScripts(`${scriptBase}engine.js`);
importScripts(...Engine.SCRIPTS.map((name) => scriptBase + name));

self.addEventListener('message', async ({ data }) => {
  self.postMessage(await Minify.run(data));
});
self.postMessage('ready');
