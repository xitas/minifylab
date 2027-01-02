'use strict';

// Works through several files, one after the other, the selected one first. An item
// needs { status }, which this changes:
//   waiting → working → done or failed; "kept" files are left alone.
// `isOld` marks a result that was made with other options.
class Queue {
  #work;
  #onChange;
  #items = [];
  #selected = null;
  #running = null; // The item in work.
  #runs = 0;

  // `work(item)` gives a promise of a result, or of null when it was stopped.
  // `onChange(item)` is called after each change of an item.
  constructor({ work, onChange = () => {} }) {
    this.#work = work;
    this.#onChange = onChange;
  }

  get running() {
    return this.#running;
  }

  // The list of items may have grown or shrunk. Work on one that is gone is of no
  // use, so this tells whether it has to be stopped.
  setItems(items) {
    this.#items = items;
    const isGone = this.#running !== null && !items.includes(this.#running);
    if (isGone) this.#running = null;
    return isGone;
  }

  select(item) {
    this.#selected = item;
  }

  // Everything again, as after a change of the options.
  restart() {
    this.#running = null;
    for (const item of this.#items) {
      if (item.status === 'kept') continue;
      item.isOld = item.status === 'done' || (item.isOld && Boolean(item.result));
      item.status = 'waiting';
      if (!item.isOld) item.result = null;
      this.#onChange(item);
    }
    this.next();
  }

  // Starts the next item, if none is in work.
  async next() {
    if (this.#running) return;
    const item = this.#selected?.status === 'waiting' && this.#items.includes(this.#selected) ? this.#selected : this.#items.find(({ status }) => status === 'waiting');
    if (!item) return;
    this.#running = item;
    const run = ++this.#runs;
    item.status = 'working';
    this.#onChange(item);
    let result;
    try {
      result = await this.#work(item);
    } catch (error) {
      result = { ok: false, error: { message: `The minifier failed: ${error.message}.`, line: null, column: null, excerpt: null } };
    }
    // Stopped, or started again in the meantime: this result counts no more.
    if (this.#running !== item || this.#runs !== run || result === null) return;
    this.#running = null;
    item.status = result.ok ? 'done' : 'failed';
    item.result = result;
    item.isOld = false;
    this.#onChange(item);
    this.next();
  }

  // The sizes are only of files that worked. `unchanged` counts all that stay as
  // they are, whatever the reason.
  static total(items) {
    const sizes = { before: 0, after: 0 };
    const counts = { done: 0, failed: 0, kept: 0, open: 0, unchanged: 0 };
    for (const { status, result } of items) {
      counts[['done', 'failed', 'kept'].includes(status) ? status : 'open']++;
      if (['failed', 'kept'].includes(status) || (status === 'done' && !result.isSmaller)) counts.unchanged++;
      if (status !== 'done') continue;
      sizes.before += result.sizes.before;
      sizes.after += result.sizes.after;
    }
    return { sizes, counts };
  }
}
