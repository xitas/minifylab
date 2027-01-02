'use strict';

// The options on the right: their values, which are remembered, and what they say
// for each language.
const Options = (() => {
  const KEY = 'options';
  const LEVELS = ['spaces', 'safe', 'smallest'];
  const DEFAULTS = { level: 'safe', removeConsole: false, keepLicenses: true, sourceMap: false, addMin: false };
  const NOTES = {
    js: {
      spaces: 'Removes only comments and spaces. Names and the code itself stay.',
      safe: 'Also shortens names inside functions and simplifies the code. Other files can still use your functions.',
      smallest: 'Also shortens or removes names at the top of the file. Other files may not find them any more.',
    },
    css: {
      spaces: 'Removes only comments and spaces.',
      safe: 'Also writes values in a shorter way. Values for older browsers stay.',
      smallest: 'Also puts rules together. Values for older browsers may go.',
    },
    html: {
      spaces: 'Removes comments and shortens runs of spaces, also in scripts and styles.',
      safe: 'Also shortens the code of scripts and styles. Their shared names stay.',
      smallest: 'Also shortens attributes and leaves out tags that browsers add themselves.',
    },
    several: {
      spaces: 'Removes only comments and spaces.',
      safe: 'Also shortens what no other file can see.',
      smallest: 'Also changes names that other files may use, and values for older browsers may go.',
    },
  };
  const APPLIES = { removeConsole: ['js', 'html'], sourceMap: ['js', 'css'] };

  const $ = (id) => document.getElementById(id);
  const levels = [...document.querySelectorAll('input[name="level"]')];
  const boxes = [...document.querySelectorAll('[data-option]')].map((label) => ({ name: label.dataset.option, label, input: label.querySelector('input') }));

  function load() {
    const saved = Settings.get(KEY);
    const values = { ...DEFAULTS };
    for (const name of Object.keys(DEFAULTS)) if (typeof saved?.[name] === typeof DEFAULTS[name]) values[name] = saved[name];
    if (!LEVELS.includes(values.level)) values.level = DEFAULTS.level;
    return values;
  }

  const values = load();
  for (const input of levels) input.checked = input.value === values.level;
  for (const { name, input } of boxes) input.checked = values[name];

  // What the engine needs to know.
  const forEngine = () => {
    const { addMin, ...rest } = values;
    return rest;
  };

  // `languages` are those of the open code; without any, all options are shown.
  function show(languages, isSeveral) {
    const list = [...languages];
    const some = (wanted) => list.length === 0 || list.some((language) => wanted.includes(language));
    for (const { name, label } of boxes) label.hidden = name === 'addMin' ? !isSeveral : !some(APPLIES[name] ?? ['js', 'css', 'html']);
    $('level-note').textContent = NOTES[list.length === 1 ? list[0] : 'several'][values.level];
  }

  // `onChange(name)` is called after a change by hand.
  function listen(onChange) {
    const change = (name, value) => {
      values[name] = value;
      Settings.set(KEY, values);
      onChange(name);
    };
    for (const input of levels) input.addEventListener('change', () => change('level', input.value));
    for (const { name, input } of boxes) input.addEventListener('change', () => change(name, input.checked));
  }

  return { values, forEngine, show, listen };
})();
