'use strict';

const { defineConfig } = require('@playwright/test');
const { DEFAULT_PORT } = require('./tools/serve.js');

const port = DEFAULT_PORT + 1; // Leaves "npm run serve" free to keep running.
const url = `http://127.0.0.1:${port}/minifylab/`;

// These run on their own: the main paths in WebKit, and axe in Chromium.
const SEPARATE = /(smoke|a11y)\.spec\.js$/;

module.exports = defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  reporter: 'list',
  // Saved files could hide a change.
  use: { baseURL: url, serviceWorkers: 'block', trace: 'retain-on-failure', actionTimeout: 10_000 },
  projects: [
    { name: 'chromium', testIgnore: SEPARATE, use: { browserName: 'chromium' } },
    { name: 'firefox', testIgnore: SEPARATE, use: { browserName: 'firefox' } },
    { name: 'webkit', testMatch: ['smoke.spec.js', 'policy.spec.js', 'offline.spec.js'], use: { browserName: 'webkit' } },
    { name: 'a11y', testMatch: 'a11y.spec.js', use: { browserName: 'chromium' } },
  ],
  webServer: { command: `node tools/serve.js ${port}`, url, reuseExistingServer: false },
});
