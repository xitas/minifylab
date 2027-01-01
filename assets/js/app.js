'use strict';

// The header of the page: the theme and the ⋯ menu.
const App = (() => {
  const PUBLIC_URL = 'https://xitas.github.io/minifylab/';
  const $ = (id) => document.getElementById(id);

  function refuseFrame() {
    const message = document.createElement('p');
    message.textContent = 'MinifyLab can’t run inside another page.';
    const link = document.createElement('a');
    link.textContent = 'Open MinifyLab in its own tab';
    const { protocol, href } = window.location;
    link.href = protocol === 'file:' ? PUBLIC_URL : href.replace(/#[^]*$/, '');
    link.target = '_blank';
    link.rel = 'noopener';
    const box = document.createElement('main');
    box.className = 'framed';
    box.append(message, link);
    document.body.replaceChildren(box);
  }

  // Another site could lay its own page over this one to catch clicks. GitHub
  // Pages can't send the header that forbids that, and a policy in the page
  // can't say it either, so inside a frame the app does not start.
  const isFramed = window.top !== window.self;
  if (isFramed) {
    refuseFrame();
    return { isFramed };
  }

  const themeButtons = [...document.querySelectorAll('[data-theme-choice]')];

  function showTheme() {
    for (const button of themeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === Theme.current()));
    }
  }

  for (const button of themeButtons) {
    button.addEventListener('click', () => {
      Theme.choose(button.dataset.themeChoice);
      showTheme();
    });
  }
  showTheme();

  function openMenu(isOpen) {
    $('more-menu').hidden = !isOpen;
    $('more').setAttribute('aria-expanded', String(isOpen));
  }
  $('more').addEventListener('click', () => {
    openMenu($('more-menu').hidden);
    $('more').focus(); // Safari doesn't focus a clicked button.
  });
  document.addEventListener('pointerdown', (event) => {
    if (!$('more-holder').contains(event.target)) openMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || $('more-menu').hidden) return;
    const wasInMenu = event.target === document.body || $('more-holder').contains(event.target);
    openMenu(false);
    if (wasInMenu) $('more').focus();
  });

  return { isFramed };
})();
