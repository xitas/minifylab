'use strict';

// Offline use and installing: the service worker, the bar that offers a new
// version, the manifest and "Install app".
const Pwa = (() => {
  const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
  const READY = 'A new version is ready.';
  const LOST = 'The code on this page will be lost when you reload.';
  const OTHERS = 'MinifyLab is open in another tab too. Close that one first.';
  const $ = (id) => document.getElementById(id);

  let waiting = null; // The worker of the new version.
  let hasCode = false;
  let isBlocked = false; // Whether other tabs are in the way.
  let isReloading = false;

  function show() {
    $('update-text').textContent = [READY, isBlocked && OTHERS, hasCode && LOST].filter(Boolean).join(' ');
  }

  // Tells whether there is code on the page that a reload would take away.
  function setCode(value) {
    if (value === hasCode) return;
    hasCode = value;
    show();
  }

  // `onUpdate(text)` is called when a new version is ready or can't start yet, and
  // `hide(node)` to take the bar away.
  function start({ onUpdate, hide }) {
    const { protocol, hostname } = window.location;
    // Browsers have it only where nobody can change the files on the way.
    const { serviceWorker } = window.navigator;
    if (!serviceWorker || (protocol !== 'https:' && !LOCAL.includes(hostname))) return;

    function offer(worker) {
      waiting = worker;
      isBlocked = false;
      show();
      $('update').hidden = false;
      onUpdate($('update-text').textContent);
    }

    function watch(registration) {
      const waitFor = (worker) => {
        // The first worker has no older version to replace. Safari may tell that it
        // is installed when it already controls the page, so this looks before.
        if (!registration.active) return;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && serviceWorker.controller) offer(worker);
        });
      };
      if (registration.waiting && serviceWorker.controller) offer(registration.waiting);
      waitFor(registration.installing);
      registration.addEventListener('updatefound', () => waitFor(registration.installing));
    }

    $('update-reload').addEventListener('click', () => {
      // It may have started already, when the last other tab was closed.
      if (waiting.state !== 'installed') {
        window.location.reload();
        return;
      }
      const { port1, port2 } = new MessageChannel();
      port1.addEventListener('message', () => {
        isReloading = false;
        isBlocked = true;
        show();
        onUpdate($('update-text').textContent);
      });
      port1.start();
      isReloading = true;
      waiting.postMessage({ type: 'take-over' }, [port2]);
    });
    $('update-close').addEventListener('click', () => hide($('update')));

    serviceWorker.addEventListener('controllerchange', () => {
      // Only after Reload was pressed here.
      if (isReloading) window.location.reload();
    });
    // Without a service worker only the offline use is missing.
    const register = () => serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).then(watch).catch(() => {});
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);

    // ===== Installing =====

    let installEvent = null;
    function offerInstall(event) {
      installEvent = event;
      $('install').hidden = !event;
    }
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault(); // The menu has it, so no bar of the browser.
      offerInstall(event);
    });
    window.addEventListener('appinstalled', () => offerInstall(null));
    $('install').addEventListener('click', () => {
      const event = installEvent;
      // The browser allows one answer for each event, and may send another.
      offerInstall(null);
      event.prompt();
    });

    // Not in the page itself, because browsers refuse it from a file on disk.
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = 'manifest.webmanifest';
    document.head.append(manifest);
  }

  return { start, setCode };
})();
