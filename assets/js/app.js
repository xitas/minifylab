'use strict';

// The header of the page: the theme, the ⋯ menu and "About".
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

  // ===== Menus =====

  // A holder has a button, and a list of more buttons that it shows.
  const holders = [...document.querySelectorAll('[data-menu]')];
  const partsOf = (holder) => ({ button: holder.querySelector('button'), menu: holder.querySelector('.menu') });
  for (const [i, holder] of holders.entries()) {
    const { button, menu } = partsOf(holder);
    menu.id ||= `menu-${i}`;
    button.setAttribute('aria-controls', menu.id);
    button.setAttribute('aria-expanded', 'false');
  }

  function openMenu(holder, isOpen) {
    const { button, menu } = partsOf(holder);
    if (menu.hidden !== isOpen) return;
    menu.hidden = !isOpen;
    button.setAttribute('aria-expanded', String(isOpen));
  }
  const toggleMenu = (holder) => openMenu(holder, partsOf(holder).menu.hidden);

  $('more').addEventListener('click', () => {
    toggleMenu($('more').closest('[data-menu]'));
    $('more').focus(); // Safari doesn't focus a clicked button.
  });
  document.addEventListener('pointerdown', (event) => {
    for (const holder of holders) if (!holder.contains(event.target)) openMenu(holder, false);
  });
  document.addEventListener('click', (event) => {
    const item = event.target.closest?.('button.menu-item');
    if (!item) return;
    const holder = item.closest('[data-menu]');
    const hadFocus = holder.contains(document.activeElement);
    openMenu(holder, false);
    if (hadFocus) partsOf(holder).button.focus();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    for (const holder of holders) {
      const { button, menu } = partsOf(holder);
      if (menu.hidden) continue;
      const wasInMenu = event.target === document.body || holder.contains(event.target);
      openMenu(holder, false);
      if (wasInMenu) button.focus();
    }
  });

  // ===== About =====

  const about = $('about');
  $('open-about').addEventListener('click', () => about.showModal());
  about.addEventListener('click', (event) => {
    // Next to the text is the dialog itself, and its padding is inside its box.
    const { left, right, top, bottom } = about.getBoundingClientRect();
    const isInside = event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom;
    if (event.target === about && !isInside) about.close();
  });

  return { isFramed, toggleMenu };
})();
