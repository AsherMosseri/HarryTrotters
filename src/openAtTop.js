// Every tab opens at the top. A page's tabs (a row of tabs, segmented
// buttons, filter chips: role="tab", or buttons in a role="tablist") swap
// what's under them in the same scrolling box, so a new tab opened as far
// down as the last one was scrolled (Asher saw pages open partway down). Pages
// themselves reset in Workspace.jsx (one scroll box for every page); this is
// the rule for the tabs inside them, everywhere at once. Installed in main.jsx.

// Where the scrolling box should be after a new tab opens.
// scrollTop: where it is now; natural: where the tab row sits in the box's
// content (from its top); viewHeight: how tall the box is on screen; sticky:
// the row is pinned to the top as you scroll.
// A row near the top of the page (most of them, pinned or not): back to the
// very top, so the page's heading shows too. A pinned row (Scout's Auto / TeleOp /
// Endgame, partway down the match): it lands at the top with what's under it
// right below, not the page's top (that scrolled the counters away). A row
// further down a long page: if it was scrolled past, it comes up to the top;
// if it's on screen, nothing moves.
export function tabScrollTarget({ scrollTop, natural, viewHeight, sticky = false }) {
  if (scrollTop <= 0) return 0;
  if (natural < viewHeight / 2) return 0;
  if (sticky) return Math.max(0, Math.min(scrollTop, natural));
  return scrollTop > natural - 8 ? Math.max(0, natural - 8) : scrollTop;
}

const TAB = '[role="tab"], [role="tablist"] button';

// The tab that's already open: tapping it again changes nothing.
const isOpen = (el) =>
  el.getAttribute('aria-selected') === 'true' ||
  el.getAttribute('aria-pressed') === 'true' ||
  el.hasAttribute('aria-current') ||
  /(^|\s)(on|active|selected|current)(\s|$)/.test(el.className || '');

// The nearest box that scrolls up and down around it.
function scrollBox(el) {
  for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
    const oy = getComputedStyle(a).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && a.scrollHeight > a.clientHeight + 1) return a;
  }
  return null;
}

// The pinned (sticky) element holding the row, if any.
function pinned(el, box) {
  for (let a = el; a && a !== box; a = a.parentElement) if (getComputedStyle(a).position === 'sticky') return a;
  return null;
}

export function installOpenAtTop() {
  if (typeof document === 'undefined') return;
  // Capture: see the tab before the app marks it open.
  document.addEventListener(
    'click',
    (e) => {
      const tab = e.target instanceof Element ? e.target.closest(TAB) : null;
      if (!tab || tab.disabled || isOpen(tab)) return;
      const box = scrollBox(tab);
      if (!box || box.scrollTop <= 0) return;
      const row = tab.closest('[role="tablist"]') || tab;
      const stuck = pinned(row, box);
      // Where the row sits in the page when it isn't pinned (a pinned row
      // measures where it's stuck): unpinned for the moment of measuring.
      const was = stuck?.style.position;
      if (stuck) stuck.style.position = 'static';
      const natural = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (stuck) stuck.style.position = was;
      const sticky = !!stuck;
      const start = box.scrollTop;
      // Once the new tab is drawn (React draws a tap's change before the next frame).
      requestAnimationFrame(() => {
        if (!box.isConnected) return;
        box.scrollTop = tabScrollTarget({ scrollTop: start, natural, viewHeight: box.clientHeight, sticky });
      });
    },
    true,
  );
}
