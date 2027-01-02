'use strict';

// What the service worker (sw.js) saves and what it answers. No caches and no
// page here, so it is tested in Node.
const SwCore = (() => {
  // Written by tools/sw-version.js: do not edit by hand.
  const VERSION = '0.1.0';
  const BUILD = 'e69633825139';
  const FILES = {
    'assets/css/style.css': 'sha256-5fyDa6Etqn3dljj08sH/D45cZvbgZRiZPFrbUYnCU40=',
    'assets/css/tokens.css': 'sha256-IGgw618o+GJhNOyY781hl/U2OSawO5ZwVcA86PkJ5Rk=',
    'assets/icons/apple-touch-icon.png': 'sha256-YlZdh/nYGo2PoD2jB6NTA+a4duKDNjNA+VIzW9KRZQg=',
    'assets/icons/favicon-32.png': 'sha256-vRdZPViNeTjTzhM66QWkqDMuoQYzCKQgPWXjr/aUq5c=',
    'assets/icons/favicon.svg': 'sha256-4/Kg4yAZU9B1VRkg5wJOYAi3vKEBd59C+JUQD3ijzpw=',
    'assets/icons/icon-192.png': 'sha256-BeaJRSQDoaMnts4NmBXsHJp+IHoX6RwsM/cLgJPhBIk=',
    'assets/icons/icon-512.png': 'sha256-xuofMip0YYZxF52XGuSIRtbT0svfxzuCFLlzNbFAuFs=',
    'assets/icons/icon-maskable-512.png': 'sha256-VvN5vgm8dlDFlIWdj6c7m2kT5Gon5clUyh9tDWhWW18=',
    'assets/js/app.js': 'sha256-pYJa2OBDToODL2TSDeT4Yv5+XeYenmgjg947PtRUgiY=',
    'assets/js/code-error.js': 'sha256-L9s+36nEgjIa7doq1lEVd7SfyP5qafUtwlegs+ZahbM=',
    'assets/js/css-check.js': 'sha256-/lCXLsPL3BJCxc0KcDzF8Bwt3zNaqaqiMl0eBhja1Q8=',
    'assets/js/engine.js': 'sha256-fJwa1Szz7n1NXMEtcchihTKkmbSmoAHTLObOuHDZMFk=',
    'assets/js/file-list.js': 'sha256-fxNtNOYzj49ARTWu3VMgYS+7oPCGE3aurFsCDX1Xhug=',
    'assets/js/html-check.js': 'sha256-I/vEpwz4pPZe/LuWtx2GRb3rG6R2WIAOSfcnxOQnWPA=',
    'assets/js/intake.js': 'sha256-KVpZWNnd4wo5altARHsWn+SsyZKxP1rnwNx4/cFDXAU=',
    'assets/js/language.js': 'sha256-hXuNa4hEVHXAfHPVA2wgndPXRT8lGMLcCl/4oRbecA4=',
    'assets/js/measure.js': 'sha256-/UPqfkN1qzdo6TxK+jrIDywIeoTineAXABC0myVhxBA=',
    'assets/js/minify-css.js': 'sha256-xkJjsUZMoyQ+HF4j6KR31tGiMjKmbgic362EnO/AL5Y=',
    'assets/js/minify-html.js': 'sha256-YRjZDgW0algQ0/XL9upSEPVOxarJNTr2LY1i/BM2TQ0=',
    'assets/js/minify-js.js': 'sha256-Lzzm4s8VB40vnZFeg5kW3wvqjjawhIu9wfLL1Fyjri4=',
    'assets/js/minify.js': 'sha256-7VNcnOMQ59SENVb8oWM8dkA+2Bl245EAGDGOyQwv480=',
    'assets/js/names.js': 'sha256-pMhtCYLBb2+BI/itOAQCNIakak4t5K29XPcq1deEh0o=',
    'assets/js/options.js': 'sha256-JEiAa1inmi0bUd1Bbe6oHXNjfmEqTzc7MVk9Nd0xCMs=',
    'assets/js/output.js': 'sha256-gMqN0v02UBXTeFs64fnkYG6oijBTW2DpsRr/n+uAFZI=',
    'assets/js/pwa.js': 'sha256-pjL6OOyXAjyk8KBp0OC50fIvdmbn32EzHLOcFaU8g2s=',
    'assets/js/queue.js': 'sha256-Kw/im37y3WonjHTP/fT20RuFsHpkh8G2dKjJJBcO5kI=',
    'assets/js/screen.js': 'sha256-sjSVuEd6GR8nbqu130pzSWZGGsyn2CdH4TwhFLldrT4=',
    'assets/js/settings.js': 'sha256-2B8Q+bC5Prb8jmzqS/10VWnMZu8vFrEeKejPvEuScso=',
    'assets/js/sizes.js': 'sha256-ilY8t6pjdLBeV406zQu67rO/lxYga1ON3qoSr+6/ah8=',
    'assets/js/templates.js': 'sha256-nTRTXB6Bi1XU7gSiTUHhu75sGVuJ2vTeZ318NEOKsg8=',
    'assets/js/theme.js': 'sha256-QaALidqZTWvoFISwJpEq9vk8wzP2nHx6GwPcgMSoZ8Y=',
    'assets/js/vendor.js': 'sha256-v1H3MmQdb70x2I2YQ7jp/FrwBHdMRnF9MrCWpLY0XhM=',
    'assets/js/worker.js': 'sha256-ob9tZTe6fV7RMe8fZvmsbAFkmPi3+jUEzHWFwSxLrJI=',
    'assets/js/zip.js': 'sha256-I+m1h2zTNUlUrqu3tZXWF73eDuy0wvgAen32AdqWMG8=',
    'assets/vendor/LICENSES.txt': 'sha256-5jVngKs7VhVXnoew1LLRFW5IqFO58yO+hFNnTRFWd1E=',
    'assets/vendor/cssnano.js': 'sha256-Rof+A45YfalPlhyCyPigTM16hWVexLyd8IXK7Jehjtg=',
    'assets/vendor/html-minifier.js': 'sha256-i5bJN3BCeQNlX8mVAvcsW547DP3iuEEtG9p+m4/ZMOE=',
    'assets/vendor/terser.js': 'sha256-37rNgyJfv40+PP86ZWf3b8RfxEtmN9FOF21Bcgch+JA=',
    'index.html': 'sha256-Mi6QpBadnJY6ZqI7e7lHAB00yGplhs8qwaj9am+Lh6Y=',
    'manifest.webmanifest': 'sha256-02FZPHmyPqVipiy5hNExxo3dhmmIjwv74aDufHfIe3U=',
  };
  // End of what tools/sw-version.js writes.

  // Caches are shared with every other app on the same origin.
  const PREFIX = 'minifylab-';
  // The build changes with any file, also where the version stays.
  const CACHE = `${PREFIX}${VERSION}-${BUILD}`;
  const PAGE = 'index.html';

  // The saved file that answers a request, by its path in the app's folder, or
  // null to leave the request to the browser.
  function keyFor(method, url, scope) {
    if (method !== 'GET' || !URL.canParse(url)) return null;
    const { origin, pathname, search } = new URL(url);
    const home = new URL(scope);
    if (origin !== home.origin || !pathname.startsWith(home.pathname)) return null;
    const path = pathname.slice(home.pathname.length);
    // The page is the same with any query, such as one that another site adds.
    if (path === '' || path === PAGE) return PAGE;
    return !search && Object.hasOwn(FILES, path) ? path : null;
  }

  // The caches to delete: old ones of this app only.
  const stale = (names) => names.filter((name) => name.startsWith(PREFIX) && name !== CACHE);

  return { VERSION, BUILD, FILES, CACHE, keyFor, stale };
})();
