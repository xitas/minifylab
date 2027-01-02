'use strict';

// The list of files. Each row is a button; the arrow keys move between them, and
// only one of them is in the order of the Tab key.
const FileList = (() => {
  const list = document.getElementById('files-list');
  const rows = new Map(); // item → its elements
  let handlers = {};
  let selected = null;
  let active = null;

  function add(parent, tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function make(item) {
    const holder = document.createElement('li');
    const button = add(holder, 'button', 'row');
    button.type = 'button';
    button.tabIndex = -1;
    const name = add(button, 'span', 'row-name', Names.baseOf(item.path));
    name.title = item.path;
    const state = add(button, 'span', 'row-state');
    const folder = Names.folderOf(item.path);
    if (folder) add(button, 'span', 'row-folder', folder).title = folder;
    const detail = add(button, 'span', 'row-detail');
    const bar = add(button, 'span', 'bar');
    const fill = add(bar, 'span', 'bar-fill');
    const remove = add(holder, 'button', 'icon-button row-remove', '×');
    remove.type = 'button';
    remove.tabIndex = -1;
    remove.setAttribute('aria-label', `Remove ${Names.baseOf(item.path)}`);
    button.addEventListener('click', () => handlers.select(item));
    remove.addEventListener('click', () => handlers.remove(item));
    button.addEventListener('focus', () => setActive(item));
    return { holder, button, state, detail, bar, fill, remove };
  }

  // What a row says: [state, detail].
  function wordsOf(item) {
    const { status, result, isOld, bytes, isText } = item;
    if (bytes.length === 0) return ['Empty', Sizes.format(0)];
    if (!isText) return ['Not UTF-8', 'Stays as it is'];
    if (status === 'kept') return ['Already minified', Sizes.format(bytes.length)];
    if (status === 'failed') {
      const { line, column, message } = result.error;
      return ['▲ Error', line === null ? message : `Line ${line}, column ${column}: ${message}`];
    }
    const sizes = result?.ok ? (result.isSmaller ? Sizes.change(result.sizes) : Sizes.format(result.sizes.before)) : Sizes.format(bytes.length);
    if (status === 'done') return [Sizes.short(result.sizes), sizes];
    return [status === 'working' ? 'Working…' : 'Waiting', isOld ? `Old result: ${sizes}` : sizes];
  }

  function update(item) {
    const row = rows.get(item);
    if (!row) return;
    const [state, detail] = wordsOf(item);
    row.state.textContent = state;
    row.detail.textContent = detail;
    const { result } = item;
    row.bar.hidden = !result?.ok || result.sizes.before === 0;
    if (!row.bar.hidden) row.fill.style.width = `${(result.sizes.after / result.sizes.before) * 100}%`;
    row.button.classList.toggle('is-old', item.isOld);
    row.button.classList.toggle('is-quiet', item.status !== 'done');
  }

  function setActive(item) {
    const row = rows.get(item);
    if (!row) return;
    for (const other of [rows.get(active), row]) {
      if (!other) continue;
      other.button.tabIndex = other === row ? 0 : -1;
      other.remove.tabIndex = other === row ? 0 : -1;
    }
    active = item;
  }

  function select(item) {
    rows.get(selected)?.button.removeAttribute('aria-current');
    selected = item;
    rows.get(item)?.button.setAttribute('aria-current', 'true');
    setActive(item);
  }

  // Shows these items; rows that are there already stay.
  function show(items) {
    const wanted = new Set(items);
    for (const [item, { holder }] of rows) {
      if (wanted.has(item)) continue;
      holder.remove();
      rows.delete(item);
    }
    let before = null;
    for (const item of items) {
      if (!rows.has(item)) {
        rows.set(item, make(item));
        update(item);
      }
      const { holder } = rows.get(item);
      if (before ? before.nextSibling !== holder : list.firstChild !== holder) list.insertBefore(holder, before ? before.nextSibling : list.firstChild);
      before = holder;
    }
  }

  list.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const items = [...rows.entries()];
    const order = [...list.children];
    const at = order.findIndex((holder) => holder.contains(event.target));
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: order.length - 1 }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      order[Math.max(0, Math.min(to, order.length - 1))].querySelector('button').focus();
    } else if (event.key === 'Delete' && at >= 0) {
      event.preventDefault();
      handlers.remove(items.find(([, { holder }]) => holder === order[at])[0]);
    }
  });

  const focus = (item) => rows.get(item)?.button.focus();
  const listen = (functions) => {
    handlers = functions;
  };

  return { show, update, select, focus, listen };
})();
