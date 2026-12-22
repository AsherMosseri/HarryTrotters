// Rows of tabs or chips that scroll sideways (.chip-scroll, shell.css): marks
// a row with data-more while some of it is off the right edge, and
// data-more-start while some is off the left edge (scrolled along), so the
// CSS fades that edge (and doesn't fade a row that fits). Installed once in main.jsx.
export function installChipScroll() {
  if (typeof document === 'undefined' || typeof ResizeObserver === 'undefined') return;
  const mark = (el) => {
    el.toggleAttribute('data-more', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    el.toggleAttribute('data-more-start', el.scrollLeft > 2);
  };
  const seen = new WeakSet();
  const ro = new ResizeObserver((entries) => entries.forEach((e) => mark(e.target)));
  let queued = false;
  const scan = () => {
    queued = false;
    for (const el of document.querySelectorAll('.chip-scroll')) {
      if (!seen.has(el)) {
        seen.add(el);
        ro.observe(el);
        el.addEventListener('scroll', () => mark(el), { passive: true });
      }
      mark(el);
    }
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(scan);
  }).observe(document.body, { childList: true, subtree: true });
  scan();
}
