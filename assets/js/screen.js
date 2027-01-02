'use strict';

// The screen: one piece of code, or several files. What is open is in `state`; the
// functions called "show…" write it to the page, and can be called at any time.
(() => {
  if (App.isFramed) return;
  const WAIT = 300; // Milliseconds after the last key.
  const SLOW = 1000;
  const QUIET = 1000; // Before a result is read out.
  const TOAST = 15_000;
  const MAX_SHOWN = 200_000;
  const MAX_EDIT = 300_000; // With more, Chromium needs seconds to show a field.
  const LINKS = { 'JSON Prettify': 'https://xitas.github.io/json-prettify/', SVGStudio: 'https://xitas.github.io/svgstudio/' };
  const CHECKED = { js: 'Checked: the result is valid JavaScript.', css: 'Checked: the result can be read as CSS.', html: 'Checked: browsers read the result like the original.' };
  const MAP_NOTE = 'Sizes without the source map line.';
  const EXAMPLES = {
    js: `// Counts the items in the cart and shows the total
const cartItems = new Map();

function addToCart(product, quantity = 1) {
  const current = cartItems.get(product.id) ?? { product, quantity: 0 };
  current.quantity += quantity;
  cartItems.set(product.id, current);
  console.log('added', product.name);
  renderCart();
}

function renderCart() {
  let total = 0;
  for (const { product, quantity } of cartItems.values()) {
    total += product.price * quantity;
  }
  const label = document.querySelector('#cart-total');
  label.textContent = \`Total: \${total.toFixed(2)}\`;
}
`,
    css: `/* The cart */
.cart {
  display: flex;
  gap: 1rem;
  color: #ff0000;
  min-height: 100vh;
  min-height: 100dvh;

  /* Nested rules stay */
  & .total {
    font-weight: bold;
    margin: 0px 0px 0px 0px;
  }
}

@container (min-width: 30rem) {
  .cart {
    padding: 1.50rem;
  }
}
`,
    html: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Cart</title>
    <style>
      .total { color: #ff0000; }
    </style>
  </head>
  <body>
    <!-- The list is filled by the script -->
    <ul id="items">
      <li>Tea <b>2</b></li>
      <li>Milk <b>1</b></li>
    </ul>
    <script>
      const items = document.querySelectorAll('#items li');
      console.log('items', items.length);
    </script>
  </body>
</html>
`,
  };

  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const input = $('input');
  const output = $('result');
  const narrow = window.matchMedia('(max-width: 40rem)');
  const encoder = new TextEncoder();
  const buttons = (action) => document.querySelectorAll(`[data-action="${action}"]`);
  const languageFields = [...document.querySelectorAll('input[name="language"]')];
  const sideFields = [...document.querySelectorAll('input[name="side"]')];

  // One piece of code. `path` is null for pasted code.
  const makeDoc = (values = {}) => ({
    text: '', path: null, modified: 0, bytes: null, isEdited: false,
    language: null, isManual: false,
    status: 'empty', // empty, ask, working, stopped, done, failed
    result: null, isOld: false, isSlow: false,
    ...values,
  });

  let state = { mode: 'one', doc: makeDoc(), files: [], selected: null };
  let side = 'minified'; // Which side of a file is shown.
  let runs = 0; // Counts the runs of one piece of code.
  let typing = 0;
  let slow = 0;
  let zipping = false;

  // ===== Messages =====

  let quiet = 0;
  let lastSaid = '';

  // For screen readers. Results wait for a pause, and are not repeated.
  function say(text) {
    clearTimeout(quiet);
    lastSaid = '';
    $('announce').textContent = '';
    setTimeout(() => { $('announce').textContent = text; }, 50);
  }
  function sayResult(text) {
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      if (text === lastSaid) return;
      say(text);
      lastSaid = text;
    }, QUIET);
  }

  let toastTimer = 0;
  let undo = null;
  function hideToast() {
    clearTimeout(toastTimer);
    undo = null;
    keepFocus(() => { $('toast').hidden = true; });
  }
  function showToast(text, onUndo = null) {
    $('toast-text').textContent = text;
    $('toast-undo').hidden = !onUndo;
    $('toast').hidden = false;
    undo = onUndo;
    say(onUndo ? `${text} You can undo this.` : text);
    const wait = () => {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => ($('toast').matches(':hover, :focus-within') ? wait() : hideToast()), TOAST);
    };
    wait();
  }

  // What was left out, or null to take the message away.
  function showNotice(left) {
    const sentences = left ? Intake.describe(left) : [];
    $('notice-list').replaceChildren(...sentences.map(({ text, tool }) => {
      const item = document.createElement('li');
      item.append(text);
      if (tool) {
        const link = document.createElement('a');
        link.href = LINKS[tool];
        link.textContent = tool;
        // In place of this page, it would take the code away.
        link.target = '_blank';
        link.rel = 'noopener';
        item.append(' ', link, '.');
      }
      return item;
    }));
    $('notice').hidden = sentences.length === 0;
    if (sentences.length === 0) return;
    $('notice-summary').textContent = Intake.summarize(left);
    $('notice-details').setAttribute('aria-expanded', 'false');
    fitNotice();
    say(sentences.map(({ text, tool }) => (tool ? `${text} ${tool}.` : text)).join(' '));
  }

  // With more than two lines, on phones more than one, there is a short line, and
  // the rest only on demand.
  function fitNotice() {
    if ($('notice').hidden) return;
    const [line, list] = [$('notice-line'), $('notice-list')];
    line.hidden = true;
    list.hidden = false;
    const lines = Math.round(list.clientHeight / parseFloat(getComputedStyle(list).lineHeight));
    const isShort = lines <= (narrow.matches ? 1 : 2);
    line.hidden = isShort;
    list.hidden = !isShort && $('notice-details').getAttribute('aria-expanded') !== 'true';
  }

  // Focus must not get lost when what has it disappears.
  const isVisible = (node) => node.checkVisibility?.({ visibilityProperty: true }) ?? node.getClientRects().length > 0;
  function keepFocus(change, target = null) {
    const before = document.activeElement;
    change();
    if (before && before !== document.body && before.isConnected && isVisible(before)) return;
    if (!before || before === document.body) return;
    const next = [target, document.querySelector('[data-view-choice][aria-pressed="true"]')].find((node) => node && isVisible(node)) ?? $('main');
    next.focus({ preventScroll: true });
  }

  // ===== One piece of code =====

  const fileName = (doc) => (doc.path ? Names.baseOf(doc.path) : Names.pasted(doc.language ?? 'js'));
  const kept = (text, language) => {
    const size = encoder.encode(text).length;
    return { ok: true, language, code: text, isSmaller: false, isChecked: false, sizes: { before: size, after: size }, gzip: null, warnings: ['This file is already minified, so it stays as it is.'], map: null };
  };

  function setDoc(doc, { select = false } = {}) {
    state = { mode: 'one', doc, files: [], selected: null };
    const isLong = doc.text.length > MAX_EDIT;
    input.value = isLong ? doc.text.slice(0, MAX_SHOWN) : doc.text;
    input.readOnly = isLong;
    input.scrollTop = 0;
    showSourceNote(isLong ? `Only the first ${MAX_SHOWN.toLocaleString('en-US')} characters are shown, and this text is too long to change here. All of it is used.` : '');
    if (select) setView('result');
  }

  function showSourceNote(text) {
    $('source-note').textContent = text;
    $('source-note').hidden = text === '';
  }

  // Marks what is there as old and starts after a pause, or at once.
  function startDoc(wait = 0) {
    const { doc } = state;
    Engine.stop();
    runs++;
    clearTimeout(typing);
    clearTimeout(slow);
    clearTimeout(quiet);
    doc.isSlow = false;
    if (doc.text === '') {
      Object.assign(doc, { status: 'empty', result: null, isOld: false, isManual: false, language: null });
      show();
      return;
    }
    // A mistake says nothing about the new code.
    if (!doc.result?.ok) doc.result = null;
    doc.isOld = doc.result !== null;
    doc.status = 'working';
    show();
    if (wait > 0) typing = setTimeout(runDoc, wait);
    else runDoc();
  }

  async function runDoc() {
    const { doc } = state;
    const run = ++runs;
    if (!doc.isManual) doc.language = (doc.path ? Language.ofFile(doc.path) : Language.ofText(doc.text)) ?? doc.language;
    if (!doc.language) {
      Object.assign(doc, { status: 'ask', result: null, isOld: false });
      show();
      sayResult('Which language is it? Choose JavaScript, CSS or HTML.');
      return;
    }
    show();
    slow = setTimeout(() => {
      doc.isSlow = true;
      show();
      say('Working…');
    }, SLOW);
    const isKept = doc.path && Names.isMinified(doc.path) && !doc.isEdited;
    const result = isKept ? kept(doc.text, doc.language) : await Engine.run({ text: doc.text, language: doc.language, fileName: fileName(doc), options: Options.forEngine() });
    if (run !== runs || doc !== state.doc || result === null) return;
    clearTimeout(slow);
    Object.assign(doc, { status: result.ok ? 'done' : 'failed', result, isOld: false, isSlow: false });
    show();
    sayResult(result.ok ? `${Sizes.smaller(result.sizes)}. ${Sizes.change(result.sizes)}.` : mistakeText(result.error));
  }

  function stopOrRetry() {
    const { doc } = state;
    if (doc.status === 'stopped') {
      startDoc();
      return;
    }
    Engine.stop();
    runs++;
    clearTimeout(slow);
    clearTimeout(typing);
    doc.status = 'stopped';
    doc.isSlow = false;
    show();
    say('Stopped.');
  }

  // ===== Several files =====

  const queue = new Queue({
    work: (item) => Engine.run({ text: Intake.decode(item.bytes), language: item.language, fileName: Names.baseOf(item.path), options: Options.forEngine() }),
    onChange(item) {
      if (state.mode !== 'files') return;
      FileList.update(item);
      if (item === state.selected) showOutput();
      showTotal();
    },
  });

  const makeItem = ({ path, bytes, modified, isText }) => ({
    path, bytes, modified, isText,
    language: Language.ofFile(path),
    status: isText && !Names.isMinified(path) ? 'waiting' : 'kept',
    result: null, isOld: false,
  });

  // The open piece of code as a file, with what was changed in it.
  function docItem(doc) {
    const bytes = doc.isEdited ? encoder.encode(doc.text) : doc.bytes;
    return { ...makeItem({ path: doc.path, bytes, modified: doc.isEdited ? Date.now() : doc.modified, isText: true }), language: doc.language ?? Language.ofFile(doc.path), ...(doc.isEdited && { status: 'waiting' }) };
  }
  const itemDoc = (item) => makeDoc({ text: Intake.decode(item.bytes), path: item.path, bytes: item.bytes, modified: item.modified, language: item.language, isManual: item.language !== Language.ofFile(item.path) });

  // Shows these files: the list for two or more, and the first layout for one.
  function setFiles(files, selected = null) {
    const wasSeveral = state.mode === 'files';
    runs++;
    clearTimeout(slow);
    clearTimeout(typing);
    clearTimeout(quiet);
    // Work on a file that stays goes on.
    if (queue.setItems(files.length < 2 ? [] : files) || !wasSeveral) Engine.stop();
    if (files.length < 2) {
      const [item] = files;
      // A file in another encoding can only be listed.
      setDoc(item?.isText ? itemDoc(item) : makeDoc());
      setView(narrow.matches && item ? 'result' : 'code');
      startDoc();
      return;
    }
    const first = files.find(({ isText }) => isText) ?? files[0];
    state = { mode: 'files', doc: makeDoc(), files, selected: files.includes(selected) ? selected : first };
    for (const item of files) if (item.status === 'working' && item !== queue.running) item.status = 'waiting';
    queue.select(state.selected);
    FileList.show(files);
    FileList.select(state.selected);
    for (const item of files) FileList.update(item);
    if (!wasSeveral) {
      side = 'minified';
      setView('list');
    }
    show();
    queue.next();
  }

  // Back to what was there before.
  function restore(before) {
    hideToast();
    if (before.mode === 'files') {
      setFiles(before.files, before.selected);
      if (before.options !== optionsKey()) restartFiles();
    } else {
      if (queue.setItems([])) Engine.stop();
      setDoc(before.doc);
      startDoc();
    }
  }
  function restartFiles() {
    Engine.stop();
    queue.restart();
  }
  const optionsKey = () => JSON.stringify(Options.forEngine());
  function snapshot() {
    const before = { ...state, options: optionsKey() };
    return () => {
      // Code that came after it can come back too.
      const again = state.mode === 'one' && state.doc.text !== '' ? snapshot() : null;
      keepFocus(() => restore(before), before.mode === 'one' ? input : null);
      if (again) showToast('Your newer code was replaced.', again);
    };
  }

  function selectFile(item) {
    state.selected = item;
    queue.select(item);
    FileList.select(item);
    setView('file');
    show();
    if (narrow.matches) $('back').focus();
  }

  function removeFile(item) {
    const back = snapshot();
    const { files, selected } = state;
    const at = files.indexOf(item);
    const rest = files.filter((other) => other !== item);
    const next = rest[Math.min(at, rest.length - 1)];
    keepFocus(() => setFiles(rest, item === selected ? next : selected), $('input'));
    if (state.mode === 'files') FileList.focus(next);
    showToast(`${Names.baseOf(item.path)} was removed.`, back);
  }

  async function addFiles(source) {
    const { mode, doc, files } = state;
    // Files join those that are open. Pasted code is replaced.
    const present = mode === 'files' ? files : doc.path ? [docItem(doc)] : [];
    const { files: taken, left } = await Intake.take(source, present);
    if (state.doc !== doc || state.files !== files) return; // Something else was opened.
    const added = taken.map(makeItem);
    const all = [...present, ...added].sort((a, b) => Names.compare(a.path, b.path));
    if (all.length === 1 && added.length === 1 && !added[0].isText) {
      showNotice({ ...left, notText: Names.baseOf(added[0].path) });
      return;
    }
    showNotice(left);
    if (added.length === 0) {
      if ($('notice').hidden) showToast('There are no files in it.');
      return;
    }
    hideToast();
    const back = mode === 'one' && !doc.path && doc.text !== '' ? snapshot() : null;
    keepFocus(() => setFiles(all, state.selected));
    if (back) showToast('Your code was replaced.', back);
    else say(all.length === 1 ? `${Names.baseOf(all[0].path)} is open.` : `${all.length} files are open.`);
  }

  // ===== What is shown =====

  const mistakeText = ({ line, column, message }) => (line === null ? message : `Line ${line}, column ${column}: ${message}`);

  // What the right side is about: { text, result, status, isOld, name }.
  function current() {
    const { mode, doc, selected } = state;
    if (mode === 'one') return { ...doc, name: fileName(doc), isOriginal: false };
    return { ...selected, name: Names.baseOf(selected.path), isOriginal: side === 'original' };
  }

  // The files that Copy and Download give, or null when there is nothing to take.
  function takeable() {
    const { name, status, result, isOriginal } = current();
    if (state.mode === 'files' && (isOriginal || status === 'kept')) {
      const { bytes, isText } = state.selected;
      return { files: [{ name, content: bytes }], text: isText ? () => Intake.decode(bytes) : null };
    }
    if (status !== 'done') return null;
    return { files: Output.files(result, Names.addMin(name)), text: () => result.code };
  }

  const setOff = (button, isOff) => button.setAttribute('aria-disabled', String(isOff));
  const isOff = (button) => button.getAttribute('aria-disabled') === 'true';

  function show() {
    const { mode, doc } = state;
    app.dataset.mode = mode;
    app.toggleAttribute('data-empty', mode === 'one' && doc.status === 'empty' && !doc.path);
    $('files').hidden = mode !== 'files';
    $('summary').hidden = mode === 'files';
    $('source').hidden = mode === 'files';
    $('side').hidden = mode !== 'files';
    $('language').hidden = mode === 'files';
    $('paste-code').hidden = mode !== 'files';
    $('paste-code-item').hidden = mode !== 'files';
    const languages = mode === 'files' ? state.files.map(({ language }) => language) : doc.language ? [doc.language] : [];
    Options.show(new Set(languages), mode === 'files');
    for (const field of languageFields) field.checked = field.value === doc.language;
    $('language-ask').hidden = doc.status !== 'ask';
    $('source-title').textContent = doc.path ? Names.baseOf(doc.path) : 'Your code';
    setOff($('clear'), doc.text === '');
    if (mode === 'files') showTotal();
    else showSummary();
    showOutput();
    showTabs();
    Pwa.setCode(mode === 'files' || doc.text !== '');
  }

  function showSummary() {
    const { status, result, isOld, isSlow, text, path } = state.doc;
    const sizes = result?.ok ? result.sizes : null;
    const titles = { ask: 'Which language is it?', failed: 'Can’t be minified', ...(path && { empty: 'Empty' }) };
    $('summary-title').textContent = titles[status] ?? (sizes ? Sizes.smaller(sizes) : 'Make code smaller');
    $('summary-sizes').textContent = sizes ? (result.isSmaller ? Sizes.change(sizes) : Sizes.format(sizes.before)) : status === 'failed' || (path && status === 'empty') ? Sizes.format(encoder.encode(text).length) : '';
    const gzip = result?.ok && result.isSmaller ? result.gzip : null;
    $('gzip-long').textContent = gzip ? `With gzip: ${Sizes.change(gzip)}${gzip.after < gzip.before ? `, ${Sizes.smaller(gzip).toLowerCase()}` : ''}` : '';
    $('gzip-short').textContent = gzip ? `with gzip ${Sizes.format(gzip.after)}` : '';
    $('summary-bar').style.width = sizes ? `${(sizes.after / sizes.before) * 100}%` : '0';
    $('summary').classList.toggle('is-old', isOld);
    keepFocus(() => { $('working').hidden = !isSlow && status !== 'stopped'; }, input);
    $('working-text').textContent = status === 'stopped' ? 'Stopped' : 'Working…';
    $('stop').textContent = status === 'stopped' ? 'Try again' : 'Stop';
  }

  let shownText = null;
  function setOutput(text) {
    if (text === shownText) return;
    shownText = text;
    output.value = text.length > MAX_SHOWN ? text.slice(0, MAX_SHOWN) : text;
    output.scrollTop = 0;
  }

  function showOutput() {
    const isFiles = state.mode === 'files';
    const { status, result, isOld, name, isOriginal } = current();
    const notes = [];
    let text = null;
    if (isFiles && state.selected.bytes.length === 0) {
      text = '';
      notes.push({ text: 'This file is empty.' });
    } else if (isFiles && !state.selected.isText) notes.push({ text: 'This file is not in UTF-8, so it can’t be shown or changed. It goes into the ZIP as it is.' });
    else if (isFiles && (isOriginal || status === 'kept')) {
      text = Intake.decode(state.selected.bytes);
      if (!isOriginal) notes.push({ text: 'This file is already minified, so it stays as it is.' });
    } else if (result?.ok) {
      text = result.code;
      if (!isOld) {
        for (const warning of result.warnings) notes.push({ text: warning, isWarning: result.isSmaller });
        if (result.isChecked) notes.push({ text: CHECKED[result.language] });
        if (result.map && !isFiles) notes.push({ text: MAP_NOTE });
      }
    }
    if (isFiles && text === null && ['waiting', 'working'].includes(status)) notes.push({ text: status === 'working' ? 'Working…' : 'Waiting for the other files.' });
    if (text !== null && text.length > MAX_SHOWN) notes.push({ text: `Only the first ${MAX_SHOWN.toLocaleString('en-US')} characters are shown. Copy and Download use everything.` });

    const isMistake = status === 'failed' && !isOriginal;
    $('output-title').textContent = isFiles ? name : 'Minified';
    $('output-title').title = isFiles ? state.selected.path : '';
    $('output-gzip').textContent = isFiles && result?.ok && result.gzip && result.isSmaller && !isOriginal ? `With gzip: ${Sizes.change(result.gzip)}` : '';
    $('output-old').hidden = !isOld || isOriginal;
    $('output').classList.toggle('is-old', isOld && !isOriginal);
    $('empty').hidden = isFiles || status !== 'empty';
    $('mistake').hidden = !isMistake;
    output.hidden = text === null && (isMistake || (!isFiles && status === 'empty'));
    output.setAttribute('aria-label', isOriginal ? 'Original code' : 'Minified code');
    setOutput(text ?? '');
    if (isMistake) {
      const { error } = result;
      $('mistake-text').textContent = mistakeText(error);
      $('mistake-line').textContent = error.excerpt ?? '';
      $('mistake-line').hidden = error.excerpt === null;
      // Of a very long text, only the beginning can be shown.
      const shown = isFiles ? Intake.decode(state.selected.bytes).slice(0, MAX_SHOWN) : input.value;
      $('go-to-line').hidden = error.line === null || error.line > shown.split('\n').length;
      $('go-to-line').textContent = `Go to line ${error.line}`;
    }
    $('notes').replaceChildren(...notes.map((note) => {
      const item = document.createElement('li');
      item.textContent = (note.isWarning ? '▲ ' : '') + note.text;
      return item;
    }));
    for (const field of sideFields) field.checked = field.value === side;
    const taken = takeable();
    for (const button of buttons('copy')) setOff(button, !taken?.text);
    for (const button of buttons('download')) setOff(button, !taken);
  }

  function showTotal() {
    const { files } = state;
    const { sizes, counts } = Queue.total(files);
    const isDone = counts.open === 0;
    $('files-count').textContent = `${files.length} files`;
    const unchanged = isDone ? counts.unchanged : 0;
    $('files-unchanged').textContent = unchanged > 0 ? `${unchanged} ${unchanged === 1 ? 'stays' : 'stay'} unchanged` : '';
    $('names-warning').hidden = !(Options.values.level === 'smallest' && files.filter(({ language }) => language === 'js').length > 0);
    $('total-title').textContent = !isDone ? `Working… ${files.length - counts.open} of ${files.length}` : sizes.before > 0 ? Sizes.smaller(sizes) : 'Nothing to make smaller';
    $('total-sizes').textContent = sizes.before > 0 ? `${Sizes.change(sizes)} in all` : '';
    const sentences = [];
    if (unchanged > 0) sentences.push(`${unchanged} ${unchanged === 1 ? 'file goes' : 'files go'} into the ZIP unchanged.`);
    if (isDone) {
      const { renamed } = zipNames();
      if (renamed > 0) sentences.push(`${renamed} ${renamed === 1 ? 'file gets' : 'files get'} a new name in the ZIP, because another one has the same.`);
    }
    if (isDone && files.some(({ result }) => result?.map)) sentences.push(MAP_NOTE);
    $('total-note').textContent = sentences.join(' ');
    for (const button of buttons('download-all')) {
      setOff(button, !isDone || zipping);
      button.textContent = zipping ? 'Making the ZIP…' : 'Download all (.zip)';
    }
    if (isDone) sayResult(`All files are done. ${$('total-title').textContent}. ${unchanged > 0 ? `${$('files-unchanged').textContent}.` : ''}`);
  }

  // Only the names count here, so the contents stay out.
  const zipNames = () => Output.all(state.files.map(({ path, status }) => ({ path, result: status === 'done' ? { code: '', map: null } : null })), Options.values);

  // ===== Phones: one part at a time =====

  // code, result and options for one piece of code; list, file and options for
  // several files. Wider screens show all parts.
  function setView(view) {
    const isFile = view === 'file' && narrow.matches;
    const wasFile = window.history.state?.isFile === true;
    app.dataset.view = view;
    // The Back button of the phone closes the file.
    if (isFile && !wasFile) window.history.pushState({ isFile: true }, '');
    showTabs();
  }

  function showTabs() {
    const isFiles = state.mode === 'files';
    const { view } = app.dataset;
    if (isFiles && !['list', 'file', 'options'].includes(view)) app.dataset.view = 'list';
    if (!isFiles && !['code', 'result', 'options'].includes(view)) app.dataset.view = 'code';
    for (const button of document.querySelectorAll('[data-view-choice]')) {
      const { viewChoice } = button.dataset;
      button.hidden = viewChoice === 'options' ? false : isFiles !== (viewChoice === 'list');
      button.setAttribute('aria-pressed', String(viewChoice === app.dataset.view));
    }
  }

  function closeFile() {
    if (state.mode !== 'files' || app.dataset.view !== 'file') return;
    setView('list');
    if (narrow.matches) FileList.focus(state.selected);
  }

  for (const button of document.querySelectorAll('[data-view-choice]')) {
    button.addEventListener('click', () => {
      setView(button.dataset.viewChoice);
      button.focus();
    });
  }
  $('back').addEventListener('click', () => {
    if (window.history.state?.isFile) window.history.back();
    else closeFile();
  });
  window.addEventListener('popstate', (event) => {
    if (!event.state?.isFile) closeFile();
    else if (state.mode === 'files' && narrow.matches) selectFile(state.selected);
  });
  if (window.history.state?.isFile) window.history.replaceState(null, '');

  // The switch of the language is below the other buttons on a phone, so it comes
  // after them in the order of the Tab key too.
  function placeLanguage() {
    const language = $('language');
    const focused = language.contains(document.activeElement) ? document.activeElement : null;
    if (narrow.matches) $('header').append(language);
    else $('header').querySelector('.brand').after(language);
    focused?.focus();
    showTabs();
    // What had the focus may be gone in the new layout.
    const { activeElement } = document;
    if (lastFocus && !isVisible(lastFocus) && (activeElement === document.body || activeElement === lastFocus)) $('main').focus({ preventScroll: true });
  }
  let lastFocus = null;
  document.addEventListener('focusin', (event) => { lastFocus = event.target; });
  narrow.addEventListener('change', placeLanguage);
  placeLanguage();

  // iPhones lay the keyboard over the page without telling the layout.
  window.visualViewport?.addEventListener('resize', () => {
    const { height, scale } = window.visualViewport;
    const isCovered = narrow.matches && scale === 1 && window.innerHeight - height > 120;
    app.style.setProperty('--screen', isCovered ? `${height}px` : '');
  });

  // ===== Typing, Paste and Clear =====

  input.addEventListener('input', () => {
    const { doc } = state;
    showSourceNote('');
    doc.text = input.value;
    doc.isEdited = true;
    startDoc(WAIT);
  });
  input.addEventListener('paste', () => {
    if (!narrow.matches || input.value !== '') return;
    setTimeout(() => {
      if (input.value !== '') keepFocus(() => setView('result'));
    });
  });

  // With `closed`, files made room for this code, and the message about them stays.
  function openText(text, { isExample = false, closed = false } = {}) {
    const { doc } = state;
    const back = doc.text !== '' ? snapshot() : null;
    if (!closed) hideToast();
    // A language that was chosen by hand stays until the code is cleared.
    setDoc(makeDoc({ text, ...(doc.isManual && !isExample && { language: doc.language, isManual: true }) }), { select: true });
    startDoc();
    if (back && !isExample) showToast('Your code was replaced.', back);
  }

  async function paste(closed = false) {
    let text;
    const { doc } = state;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      setView('code');
      input.focus();
      const isMac = /Mac/.test(navigator.platform);
      showSourceNote(window.matchMedia('(pointer: coarse)').matches ? 'Hold a finger on the field, then choose Paste.' : `Press ${isMac ? '⌘' : 'Ctrl+'}V`);
      say($('source-note').textContent);
      return;
    }
    if (doc !== state.doc) return;
    if (text === '') showToast('There is no text to paste.');
    else keepFocus(() => openText(text, { closed }));
  }

  $('paste').addEventListener('click', () => paste());
  $('clear').addEventListener('click', () => {
    if (isOff($('clear'))) return;
    const back = snapshot();
    setDoc(makeDoc());
    startDoc();
    showNotice(null);
    input.focus();
    showToast('The code was cleared.', back);
  });
  for (const button of [$('paste-code'), $('paste-code-item')]) {
    button.addEventListener('click', async () => {
      const back = snapshot();
      const { length } = state.files;
      keepFocus(() => {
        setFiles([]);
        showNotice(null);
      }, input);
      // Some browsers ask first, so this can take a while.
      showToast(`${length} files were closed.`, back);
      paste(true);
    });
  }
  for (const button of document.querySelectorAll('[data-example]')) {
    button.addEventListener('click', () => keepFocus(() => openText(EXAMPLES[button.dataset.example], { isExample: true }), input));
  }

  for (const field of languageFields) {
    field.addEventListener('change', () => {
      const { doc } = state;
      if (doc.text === '') {
        // There is no code yet: this is for the code that comes.
        doc.language = field.value;
        doc.isManual = true;
        show();
        return;
      }
      Object.assign(doc, { language: field.value, isManual: true, result: null });
      startDoc();
    });
  }

  $('stop').addEventListener('click', stopOrRetry);

  // The height of the text before a place tells where to scroll: lines wrap.
  function goTo(field, line, column) {
    const lines = field.value.split('\n');
    const mark = line === 1 && field.value.startsWith('\uFEFF') ? 1 : 0;
    const position = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0) + column - 1 + mark;
    const probe = field.cloneNode();
    probe.removeAttribute('id');
    probe.classList.add('probe');
    probe.value = field.value.slice(0, position);
    field.after(probe);
    const top = probe.scrollHeight - field.clientHeight / 2;
    probe.remove();
    field.focus({ preventScroll: true });
    field.setSelectionRange(position, position);
    field.scrollTop = Math.max(0, top);
  }
  $('go-to-line').addEventListener('click', () => {
    const { result } = current();
    if (state.mode === 'files') {
      side = 'original';
      showOutput();
      goTo(output, result.error.line, result.error.column);
    } else {
      setView('code');
      goTo(input, result.error.line, result.error.column);
    }
  });

  // ===== Copy and Download =====

  async function writeClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Older browsers, and pages opened from a file.
      const field = document.createElement('textarea');
      field.className = 'sr-only';
      field.value = text;
      const before = document.activeElement;
      document.body.append(field);
      field.select();
      const isDone = document.execCommand('copy');
      field.remove();
      before?.focus();
      return isDone;
    }
  }

  const labels = new Map();
  for (const button of buttons('copy')) {
    button.addEventListener('click', async () => {
      if (isOff(button)) return;
      const isDone = await writeClipboard(takeable().text());
      button.textContent = isDone ? 'Copied' : 'Not copied';
      say(isDone ? 'Copied' : 'The browser did not allow copying.');
      clearTimeout(labels.get(button));
      labels.set(button, setTimeout(() => { button.textContent = 'Copy'; }, 2000));
    });
  }

  function save(name, content) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: 'application/octet-stream' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }

  for (const button of buttons('download')) {
    const holder = button.closest('[data-menu]');
    button.addEventListener('click', () => {
      if (isOff(button)) return;
      const { files } = takeable();
      if (files.length === 1) {
        save(files[0].name, files[0].content);
        return;
      }
      holder.querySelector('[data-action="download-code"]').textContent = `Code: ${files[0].name}`;
      holder.querySelector('[data-action="download-map"]').textContent = `Source map: ${files[1].name}`;
      App.toggleMenu(holder);
      button.focus();
    });
    for (const [i, action] of ['download-code', 'download-map'].entries()) {
      holder.querySelector(`[data-action="${action}"]`).addEventListener('click', () => {
        const file = takeable()?.files[i];
        if (file) save(file.name, file.content);
      });
    }
  }

  for (const button of buttons('download-all')) {
    button.addEventListener('click', async () => {
      if (isOff(button)) return;
      const { files } = state;
      zipping = true;
      showTotal();
      try {
        const { entries } = Output.all(files.map(({ path, bytes, modified, status, result }) => ({ path, bytes, modified, result: status === 'done' ? result : null })), Options.values);
        save(Output.zipName(files.map(({ path }) => path)), await Zip.make(entries));
        say('The ZIP is ready.');
      } catch {
        showToast('The ZIP could not be made. Try fewer files.');
      }
      zipping = false;
      if (state.mode === 'files') showTotal();
    });
  }

  // ===== Files =====

  FileList.listen({ select: selectFile, remove: removeFile });
  for (const field of sideFields) {
    field.addEventListener('change', () => {
      side = field.value;
      showOutput();
    });
  }

  const canChooseFolder = 'webkitdirectory' in $('folder-field');
  $('open-folder').hidden = !canChooseFolder;
  $('choose-folder').hidden = !canChooseFolder;
  for (const [button, field] of [['open', 'file-field'], ['open-folder', 'folder-field'], ['choose-folder', 'folder-field']]) $(button).addEventListener('click', () => $(field).click());
  for (const field of [$('file-field'), $('folder-field')]) {
    field.addEventListener('change', () => {
      const source = Intake.fromField(field.files);
      field.value = ''; // So that the same file can be chosen again.
      addFiles(source);
    });
  }

  // A file that is dropped anywhere must not open in place of the page.
  const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
  let leaving = 0;
  const showDrag = (isDragging) => {
    clearTimeout(leaving);
    app.classList.toggle('is-dragging', isDragging);
  };
  window.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    showDrag(true);
    leaving = setTimeout(() => showDrag(false), 300); // This event comes again and again.
  }, true);
  window.addEventListener('drop', async (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    showDrag(false);
    addFiles(await Intake.fromDrop(event.dataTransfer));
  }, true);

  // ===== Everything else =====

  Options.listen((name) => {
    if (name === 'addMin') show();
    else if (state.mode === 'files') {
      restartFiles();
      show();
    } else if (state.doc.text === '') show();
    else startDoc();
  });
  $('notice-details').addEventListener('click', () => {
    const button = $('notice-details');
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
    fitNotice();
  });
  window.addEventListener('resize', () => keepFocus(fitNotice));
  // On tablets the files and the code are as high as the rest of the screen.
  const bars = [$('update'), $('notice')];
  const measure = new ResizeObserver(() => app.style.setProperty('--notice', `${bars.reduce((sum, bar) => sum + bar.offsetHeight, 0)}px`));
  for (const bar of bars) measure.observe(bar);
  $('notice-close').addEventListener('click', () => keepFocus(() => { $('notice').hidden = true; }));
  $('toast-close').addEventListener('click', hideToast);
  $('toast-undo').addEventListener('click', () => undo?.());

  Pwa.start({ onUpdate: say, hide: (node) => keepFocus(() => { node.hidden = true; }) });

  // Some browsers bring back what was typed before.
  if (input.value !== '') state.doc.text = input.value;
  startDoc();
})();
