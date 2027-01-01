'use strict';

// Sizes as the page writes them, the same everywhere: bytes up to 9999, then KB
// and MB of a thousand each.
const Sizes = (() => {
  const UNITS = [[1, 'bytes'], [1000, 'KB'], [1_000_000, 'MB']];

  const unitOf = (bytes) => (bytes < 10_000 ? UNITS[0] : bytes < 999_950 ? UNITS[1] : UNITS[2]);
  const count = (bytes, [factor]) => (factor === 1 ? String(bytes) : (bytes / factor).toFixed(1).replace('.0', ''));

  function format(bytes) {
    const unit = unitOf(bytes);
    return `${count(bytes, unit)} ${bytes === 1 ? 'byte' : unit[1]}`;
  }

  // "579 → 350 bytes", in one unit if the smaller number still says something.
  function change({ before, after }) {
    const unit = unitOf(Math.max(before, after));
    if (unit[0] > 1 && Math.min(before, after) < unit[0] / 10) return `${format(before)} → ${format(after)}`;
    return `${count(before, unit)} → ${count(after, unit)} ${unit[1]}`;
  }

  // Whole percent that were saved. Never 0 for something, and never 100 for not
  // quite everything.
  function saved({ before, after }) {
    if (after >= before) return 0;
    if (after === 0) return 100;
    return Math.min(99, Math.max(1, Math.round((1 - after / before) * 100)));
  }

  const isLittle = ({ before, after }) => after < before && 1 - after / before < 0.005;

  // "40% smaller"
  function smaller(sizes) {
    if (isLittle(sizes)) return 'Less than 1% smaller';
    const percent = saved(sizes);
    return percent > 0 ? `${percent}% smaller` : 'Not smaller';
  }

  // "−40%", for the list.
  const short = (sizes) => (isLittle(sizes) ? '<1%' : saved(sizes) > 0 ? `−${saved(sizes)}%` : 'Not smaller');

  return { format, change, saved, smaller, short };
})();
