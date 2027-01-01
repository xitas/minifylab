'use strict';

// Does the work of engine.js in the background: one job after the other. The
// page ends this worker to stop a job.
importScripts('engine.js');
importScripts(...Engine.SCRIPTS);

self.addEventListener('message', async ({ data }) => {
  self.postMessage(await Minify.run(data));
});
self.postMessage('ready');
