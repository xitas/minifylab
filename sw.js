'use strict';

// The service worker: makes the app work offline. The page registers it only
// over https or on localhost. assets/js/sw-core.js decides what it saves and
// what it answers.
//
// - On install it saves the app's own files, and then waits: the page shows
//   "A new version is ready", and only the reader reloads.
// - On activate it deletes this app's old caches.
// - Nothing is saved while answering requests.
importScripts('assets/js/sw-core.js');

// All files or none. Each must be the one that the list was made for, so files
// of two versions are never saved together. If the server changes in the
// meantime, the browser tries again at a later visit.
async function install() {
  const cache = await caches.open(SwCore.CACHE);
  await cache.addAll(Object.entries(SwCore.FILES).map(([path, integrity]) => new Request(path, { cache: 'reload', integrity })));
}

async function activate() {
  const old = SwCore.stale(await caches.keys());
  await Promise.all(old.map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function answer(request, key) {
  const cache = await caches.open(SwCore.CACHE);
  return (await cache.match(key)) ?? fetch(request);
}

// A page loads the minifiers only when it needs them. So another page that is
// still open would get them from the new version, next to its own old scripts.
async function takeOver(port) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const isAlone = windows.filter(({ url }) => url.startsWith(self.registration.scope)).length < 2;
  if (isAlone) await self.skipWaiting();
  else port.postMessage('other-pages');
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const key = SwCore.keyFor(request.method, request.url, self.registration.scope);
  if (key) event.respondWith(answer(request, key));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'take-over') event.waitUntil(takeOver(event.ports[0]));
});
