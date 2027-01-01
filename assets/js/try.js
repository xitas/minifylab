'use strict';

// The plain page for trying the engine: code in, smaller code out.
(() => {
  if (App.isFramed) return;
  const WAIT = 250; // Milliseconds after the last key.
  const NAMES = { js: 'JavaScript', css: 'CSS', html: 'HTML' };
  const $ = (id) => document.getElementById(id);
  const number = new Intl.NumberFormat('en-US');
  const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
  let timer = 0;

  const sizes = ({ before, after }) => `${number.format(before)} → ${number.format(after)} bytes (${after < before ? `${percent.format(1 - after / before)} smaller` : 'not smaller'})`;

  function addMessage(text, excerpt = null) {
    const item = document.createElement('li');
    item.textContent = text;
    if (excerpt !== null) {
      const line = document.createElement('code');
      line.textContent = excerpt;
      item.append(line);
    }
    $('messages').append(item);
  }

  function show(status, result = null) {
    $('status').textContent = status;
    $('messages').replaceChildren();
    $('result').value = result?.code ?? '';
    $('map').value = result?.map ?? '';
    $('map-holder').hidden = !result?.map;
  }

  async function update() {
    const text = $('input').value;
    if (text === '') {
      Engine.stop();
      show('');
      return;
    }
    $('status').textContent = 'Working…';
    const result = await Engine.run({
      text,
      language: $('language').value || null,
      options: {
        level: document.querySelector('input[name="level"]:checked').value,
        removeConsole: $('remove-console').checked,
        keepLicenses: $('keep-licenses').checked,
        sourceMap: $('source-map').checked,
      },
    });
    if (result === null) return; // A newer one is on its way.
    if (!result.ok) {
      const { message, line, column, excerpt } = result.error;
      show('No result');
      addMessage(line === null ? message : `Line ${line}, column ${column}: ${message}`, excerpt);
      return;
    }
    const gzip = result.gzip ? ` With gzip: ${sizes(result.gzip)}.` : '';
    show(`${NAMES[result.language]}: ${sizes(result.sizes)}.${gzip}`, result);
    for (const warning of result.warnings) addMessage(warning);
  }

  $('input').addEventListener('input', () => {
    Engine.stop();
    clearTimeout(timer);
    timer = setTimeout(update, WAIT);
  });
  $('settings').addEventListener('change', () => {
    clearTimeout(timer);
    update();
  });
  // Some browsers bring back what was typed before.
  if ($('input').value !== '') update();
})();
