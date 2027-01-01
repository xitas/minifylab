'use strict';

const { expect } = require('@playwright/test');

const DESKTOP = { width: 1280, height: 800 };
const PHONES = [{ width: 390, height: 844 }, { width: 320, height: 568 }];

// Every control that can be seen has room for a finger, and nothing is wider
// than the screen.
async function checkPhone(page) {
  const problems = await page.evaluate(() => {
    const list = [];
    const { scrollWidth, clientWidth } = document.documentElement;
    if (scrollWidth > clientWidth) list.push(`${scrollWidth - clientWidth} px too wide`);
    for (const node of document.querySelectorAll('button, a, input, select, textarea, label:has(input)')) {
      if (!node.checkVisibility() || node.closest('.skip-link, .sr-only') || ['radio', 'checkbox'].includes(node.type)) continue;
      const { width, height } = node.getBoundingClientRect();
      if (Math.min(width, height) < 43.9) list.push(`${node.localName} “${node.textContent.slice(0, 20)}” is ${Math.round(width)} × ${Math.round(height)}`);
    }
    for (const node of document.querySelectorAll('input:not([type="radio"], [type="checkbox"]), select, textarea')) if (node.checkVisibility() && parseFloat(getComputedStyle(node).fontSize) < 16) list.push('small field');
    return list;
  });
  expect(problems).toEqual([]);
}

// Collects errors of the page, and everything the browser asks for.
function watch(page) {
  const problems = [];
  const requests = [];
  page.on('pageerror', (error) => problems.push(error.message));
  // Safari says so about each part of the viewport that only others know.
  page.on('console', (message) => message.type() === 'error' && !/^Viewport argument/.test(message.text()) && problems.push(message.text()));
  page.context().on('request', (request) => requests.push(request));
  return { problems, requests };
}

module.exports = { DESKTOP, PHONES, checkPhone, watch };
