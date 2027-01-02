// The on-screen keyboard on iPhone and iPad doesn't make the page shorter:
// it slides over the bottom of it, so the message box, Send, and the newest
// messages end up underneath. This works out how much of the screen is still
// visible and tells the CSS: --vvh (how tall), --vvt (where it starts, because
// iOS can pan the view down so the field you tapped shows), --vvb (how far the
// visible bottom is above the page's bottom), and html.kb-open (html.kb-short on
// top of it when there is very little room). styles.css and shell.css then
// fits the app and every pop-up into that space and tucks away what's pinned to
// the bottom (tab bar, ＋, banners).
//
// The size comes from the screen itself (how much shorter the visible area is
// than the page): tapping a button next to the message box, Send, or a picker
// can leave the keyboard up for a moment with nothing focused, and it has to
// keep fitting then. But a keyboard is only believed while a text box has focus
// (or just did): a window that changes size (iPad windows, Split View, coming
// back to the app) also makes the visible area shorter than the page, and that
// must never squeeze the app or leave a pop-up's dimmed backdrop short. Nothing
// is waited for: the numbers are read on every event and again every fraction
// of a second while a box is focused or the keyboard is up, because iOS doesn't
// always send the event.
//
// iOS 26 also makes a Home Screen app's page itself shorter: innerHeight,
// visualViewport and everything fixed end at the keyboard, so nothing reads as
// covered, and the tab bar rode on top of the keyboard. So what the keyboard
// covers is measured from how tall the page is without it (measure below).
//
// Android resizes the page itself (interactive-widget in index.html), so there
// the keyboard never counts as "covering" anything.
//
// It also looks after the page's own height: iOS can leave a Home Screen app as
// short as it was above the keyboard, with a blank band where the keyboard was
// (fitPage below). When the keyboard counts as up, and what to do about a short
// page, are rules of their own, in screenFit.js.

import { BAR_MAX, BAR_MIN, GRACE, HEAL_TRIES, fullHeight, keyboardState, shortPage, STRETCH_AFTER } from './screenFit.js';

const TYPING = /^(INPUT|TEXTAREA|SELECT)$/;
export const SHORT_NOTES = 'page-short-notes';
const NOT_TEXT = /^(button|checkbox|radio|range|color|file|submit|reset|image)$/;

// Under this much room the CSS folds away more (html.kb-short).
const SHORT = 360;
// The keyboard never changes the page's own height (innerHeight); a window does. While it
// is changing, without a box focused, the visible area isn't trusted.
const SETTLE = 1500;

// Where the visible area starts, measured from where the app's fixed layer
// (#root, pop-ups) is drawn. iOS says how far it panned the view
// (visualViewport.offsetTop), but whether fixed things stay put while it pans
// (what the spec says) or are already drawn where the view starts (what the
// iPhone reports looked like: the app pushed down by the pan, a gray gap on
// top, the boxes and Send under the keyboard) differs. A fixed probe at the
// very top says where fixed things really are; only the rest is moved.
export const visibleTop = (offsetTop, fixedTop) => Math.max(0, Math.round((offsetTop || 0) - (fixedTop || 0)));

const typingIn = (el) => !!el && ((TYPING.test(el.tagName) && !NOT_TEXT.test(el.type || '')) || el.isContentEditable);

// The element with focus, looking inside any shadow root.
const focused = () => {
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  return el;
};

export function installKeyboardFit() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const standalone = (() => {
    try {
      return !!navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
    } catch {
      return false;
    }
  })();

  // How tall the page is: the part the keyboard doesn't shrink. Some iOS
  // versions shrink window.innerHeight with the keyboard but not the page; a
  // Home Screen app has no browser bars, so the page's own height is the truth there.
  const pageHeight = () => Math.max(window.innerHeight, standalone ? root.clientHeight : 0);

  // An empty fixed box at the top (visibleTop above).
  const probe = document.createElement('div');
  probe.className = 'kb-fixed-probe';
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const fixedTop = () => (probe.isConnected ? probe.getBoundingClientRect().top : 0);

  let open = false; // a full keyboard is up
  let bar = false; // only the iPad suggestion bar
  let strip = false; // that bar, with the page ending at its top: what's behind it is past the page
  let typedAt = -Infinity; // when a box last had focus
  let wokeAt = Date.now(); // when the app was opened, or last came back
  let touchedAt = 0; // the last tap or key
  let leastCovered = Infinity; // since then: how little of the page was covered
  let lastInner = window.innerHeight;
  let resizedAt = 0; // when the page's own height last changed
  let fastUntil = 0;
  let timer = null;
  let settle = null;
  const shown = { h: '', t: '', b: '', bar: '' };

  const setVar = (name, key, value) => {
    if (shown[key] === value) return;
    shown[key] = value;
    if (value === '') root.style.removeProperty(name);
    else root.style.setProperty(name, value);
  };

  // The page itself never scrolls (styles.css), but iOS also scrolls boxes that
  // hide their overflow to show a field, and leaves them that way. Put them back.
  let nudging = false; // fitPage's own scroll of one point
  const home = () => {
    if (nudging) return;
    if (window.scrollY || root.scrollTop || document.body.scrollTop) window.scrollTo(0, 0);
    // #root, and the app's own frame: in chat (.app.chat-mode) its scroll box
    // hides its overflow, and iOS scrolling it to show the message box left
    // the conversation's header cut off at the top after the keyboard closed.
    for (const box of [document.getElementById('root'), ...document.querySelectorAll('.app, .app-scroll, .shell-main')]) {
      if (box && box.scrollTop && getComputedStyle(box).overflowY === 'hidden') box.scrollTop = 0;
    }
  };

  // A search box has a list under it that you came to look at. Pop-ups that
  // lay themselves out (pickers, the chat side panel, the message box) take
  // care of that in CSS; on a page or in a dialog, scroll so the box sits at
  // the top and the results get the room below it.
  const SEARCHY = /search|find|filter|look up|number or name/i;
  const listBox = (el) =>
    el.tagName === 'INPUT' &&
    (el.type === 'search' || el.inputMode === 'search' || SEARCHY.test(`${el.placeholder || ''} ${el.getAttribute('aria-label') || ''}`)) &&
    !el.closest('.composer, .floating-picker, .msg-actions, .chat-side');
  const scroller = (el) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (a.matches('.emoji-picker, .gif-picker')) continue; // a picker inside a pop-up scrolls with the pop-up
      const oy = getComputedStyle(a).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && a.scrollHeight > a.clientHeight + 1) return a;
    }
    return null;
  };
  const toTop = (el) => {
    const sc = scroller(el);
    if (!sc) return false;
    // What stays pinned at the top of that box (a pop-up's title) isn't room.
    const pinned = [...sc.children].find((c) => /sticky|fixed/.test(getComputedStyle(c).position) && c.getBoundingClientRect().top <= sc.getBoundingClientRect().top + 2);
    const edge = sc.getBoundingClientRect().top + (pinned ? pinned.getBoundingClientRect().height : 0) + 8;
    const d = el.getBoundingClientRect().top - Math.max(edge, vv.offsetTop + 8);
    if (Math.abs(d) > 2) sc.scrollTop += d;
    return true;
  };

  // Keep the box you're typing in on screen.
  const reveal = () => {
    const el = focused();
    if (!(open || bar) || !typingIn(el)) return;
    if (open && listBox(el) && toTop(el)) return home();
    // Always ask: the scrolling box knows what it pins at its edges (scroll-padding in shell.css), the page can't see that.
    el.scrollIntoView({ block: 'nearest' });
    home();
  };

  // Check on the next beats too: the keyboard takes ~250ms to move, and iOS
  // pans the view after the layout changes.
  const wake = (ms = 1500) => {
    fastUntil = Math.max(fastUntil, Date.now() + ms);
    schedule(60);
  };
  const later = () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      update();
      reveal();
      if (!open && !typingIn(focused())) home();
    }, 120);
  };

  /* ---------- a page left short ---------- */
  // iPhone, iPad, or neither. (iPadOS says it's a Mac; a Mac has no touch screen.)
  const ua = navigator.userAgent;
  const touch = navigator.maxTouchPoints > 1;
  const kind = /iPhone|iPod/.test(ua) ? 'phone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? 'pad' : '';
  // On <html>, not in <body>: it measures what iOS gives the page, whatever we do to body.
  let gauge = null;
  if (kind) {
    gauge = document.createElement('div');
    gauge.className = 'page-gauge';
    gauge.setAttribute('aria-hidden', 'true');
    gauge.innerHTML = '<i class="lvh"></i><i class="svh"></i><i class="dvh"></i>';
    root.append(gauge);
  }
  // The page shouldn't change size for the keyboard at all: then it can't be left short. (Android
  // wants the opposite, so index.html asks for that. An iOS that doesn't know the setting ignores it.)
  const meta = kind ? document.querySelector('meta[name=viewport]') : null;
  const asked = meta ? meta.content.replace(/interactive-widget=[a-z-]+/, 'interactive-widget=resizes-visual') : '';
  if (meta) meta.content = asked;
  const KNOWN = 'page-full-heights'; // { width: height }, this device's own
  let known = {};
  try {
    known = JSON.parse(localStorage.getItem(KNOWN)) || {};
  } catch {
    /* a fresh start */
  }
  // tapped: a tap already asked iOS (wakeKeyboard); cut: and that didn't help, so stretching may not show
  const short = { key: '', at: 0, tries: 0, failed: '', act: 'ok', tapped: 0, cut: false, how: '' };
  let floor = null;
  let stretched = 0;

  // Asks iOS to measure again. It only gives the room back when its own scroll view moves or the
  // page reaches past the short height, so: an invisible strip as tall as the page should be, and
  // a scroll of one point and back. Nothing on screen moves (body is fixed).
  const nudge = (full) => {
    if (!floor) {
      floor = document.createElement('div');
      floor.className = 'page-floor';
      floor.setAttribute('aria-hidden', 'true');
      root.append(floor);
    }
    floor.style.height = `${full}px`;
    nudging = true; // or home() takes it back before iOS has seen it
    window.scrollTo(0, 1);
    setTimeout(() => {
      nudging = false;
      window.scrollTo(0, 0);
    }, 60);
  };
  // Other ways to make it measure, one per try: its settings for the page change and change back
  // (where the page may reach on the screen), and the whole page is laid out again from nothing.
  let resetting = false; // the sizes read meanwhile are its own doing: nothing is concluded from them
  const reset = () => {
    if (!meta || resetting) return;
    resetting = true;
    meta.content = asked.replace('viewport-fit=cover', 'viewport-fit=auto');
    setTimeout(() => (meta.content = asked), 80);
    setTimeout(() => {
      resetting = false;
      update();
    }, 250);
  };
  const relay = () => {
    const at = [...document.querySelectorAll('body *')].filter((el) => el.scrollTop || el.scrollLeft).map((el) => [el, el.scrollTop, el.scrollLeft]);
    const was = document.body.style.display;
    document.body.style.display = 'none';
    void root.offsetHeight;
    document.body.style.display = was;
    for (const [el, t, l] of at) Object.assign(el, { scrollTop: t, scrollLeft: l });
  };
  // And from a tap, the one that puts a keyboard session through: a box that asks for no keyboard
  // gets the focus for a moment. iOS only allows it from a tap. Nothing shows.
  let quiet = null;
  const wakeKeyboard = (e) => {
    if (kind !== 'phone' || short.act === 'ok' || short.act === 'keyboard' || short.tries < HEAL_TRIES || short.full - short.height <= BAR_MAX) return;
    if (stretched && e.clientY > short.height + 12) short.low = true; // (for the note: a tap did arrive down there)
    if (short.tapped || typingIn(focused()) || (e.target.closest && typingIn(e.target.closest('input, textarea, select, [contenteditable]')))) return;
    short.tapped = Date.now();
    const box = document.createElement('input');
    quiet = box;
    box.className = 'page-quiet';
    box.setAttribute('inputmode', 'none');
    box.setAttribute('aria-hidden', 'true');
    box.tabIndex = -1;
    document.body.append(box);
    box.focus({ preventScroll: true });
    setTimeout(() => {
      box.remove();
      if (quiet === box) quiet = null;
      // The tap opened a box of its own: the keyboard is coming, so this says nothing.
      if (typingIn(focused())) return void (short.tapped = 0);
      typedAt = -Infinity;
      nudge(short.full);
      setTimeout(() => {
        update();
        if (short.act === 'keyboard') short.tapped = 0;
        if (short.act === 'ok' || short.act === 'keyboard') return;
        short.cut = true; // keep the tabs in reach
        update();
      }, 700);
    }, 250);
  };
  const stretch = (h) => {
    if (h === stretched) return;
    stretched = h;
    if (h) root.style.setProperty('--page-h', `${h}px`);
    else root.style.removeProperty('--page-h');
    root.classList.toggle('page-stuck', !!h);
  };

  // The page now (height), and with no keyboard (full). The app is drawn in the fixed layer;
  // chat and the Arcade are 100dvh tall: the shorter of the two counts.
  const measure = () => {
    if (!gauge) return null;
    const [lvh, svh, dvh] = [...gauge.children].map((el) => el.offsetHeight);
    const width = Math.round(window.innerWidth);
    const full = fullHeight({ kind, standalone, width, screenW: window.screen.width, screenH: window.screen.height, lvh, svh, known: Number(known[width]) || 0 });
    return { width, full, lvh, layer: gauge.offsetHeight, height: Math.min(gauge.offsetHeight, dvh) };
  };

  // What was short, and what had been tried when it came back: nobody can see this from a
  // computer, so the last few are kept on the device (Help shows the owner the latest).
  const note = (full, now) => {
    const h = short.how;
    if (!h) return;
    short.how = '';
    try {
      const list = JSON.parse(localStorage.getItem(SHORT_NOTES)) || [];
      localStorage.setItem(SHORT_NOTES, JSON.stringify([{ ...h, full, took: now - h.at }, ...list].slice(0, 5)));
    } catch {
      /* private browsing */
    }
  };

  function fitPage(now, typing, m) {
    if (!m) return;
    if (resetting) return;
    const { width, full, height } = m;
    // Short, and since when? A new height starts the count again.
    const key = `${width}x${height}/${full}`;
    if (key !== short.key) Object.assign(short, { key, at: now, tries: 0, tapped: 0, height, full });
    // With a box focused the keyboard may be up, and just after it is still sliding away.
    const keyboard = typing || now - typedAt < 400;
    if (typing) Object.assign(short, { at: now, tries: 0 });
    // This height wouldn't heal before: don't make them wait for it again.
    const again = short.failed === key && !keyboard;
    const act = shortPage({ kind, full, height, keyboard, shortFor: again ? STRETCH_AFTER : now - short.at, tries: short.tries, cut: short.cut });
    // Room to scroll is only safe with no keyboard: iOS would pan into it to show a box.
    if (floor) {
      floor.style.height = `${full}px`;
      floor.hidden = keyboard;
    }
    if (act === 'heal') {
      short.tries++;
      nudge(full);
      // (Not for a status bar's worth: some iPhones are always that much short, and nothing is cut off.
      // Nor again for a height they didn't help with: laying the page out from nothing can be seen.)
      if (!again && kind === 'phone' && full - height > BAR_MAX) [null, null, reset, relay][short.tries]?.();
    }
    stretch(act === 'stretch' || (again && act === 'heal' && !short.cut) ? full : 0);
    if (act === 'stretch' || act === 'fit') short.failed = key;
    if (kind === 'phone' && full - height > BAR_MAX && act !== 'keyboard' && short.tries) short.how = { from: height, tries: short.tries, tapped: !!short.tapped, stretched: !!stretched, cut: short.cut, low: !!short.low, lvh: m.lvh, inner: window.innerHeight, vv: Math.round(vv.height), at: short.at };
    if (act === 'ok') {
      note(full, now);
      short.low = false;
      if (kind === 'phone' && standalone && !keyboard && known[width] !== height) {
        known[width] = height;
        try {
          localStorage.setItem(KNOWN, JSON.stringify(known));
        } catch {
          /* private browsing: this visit only */
        }
      }
    }
    short.act = act;
  }

  // Back from the background. Whatever was read before counts for nothing: iOS puts the keyboard
  // away with the app, but can go on reporting it, and leaves the box focused without it. So a
  // box that still has focus lets go (its words stay): one tap brings the keyboard back, and
  // nobody is left with room kept for a keyboard that isn't there.
  const back = () => {
    if (document.visibilityState === 'hidden') return note(0, Date.now()); // never came back: that's worth knowing too
    update(); // what iOS changed while we were away, by the old rules: a keyboard it still reports counts
    wokeAt = Date.now();
    leastCovered = Infinity;
    const el = focused();
    if (kind && typingIn(el) && (open || short.act !== 'ok')) el.blur();
    typedAt = -Infinity;
    short.key = '';
    update();
    wake(2500);
  };

  function update() {
    const now = Date.now();
    const m = measure();
    const page = pageHeight();
    const full = Math.max(page, m ? m.full : 0);
    const scale = vv.scale || 1;
    // How much the keyboard (or the iPad shortcut bar) covers. Pinch-zoom also
    // shrinks the visual viewport (in page pixels), so measure what you see.
    const covered = Math.max(0, full - vv.height * scale);
    leastCovered = Math.min(leastCovered, covered);
    // A box that has focus with no tap or key since the app opened (it was focused for you)
    // brings no keyboard on iPhone or iPad. Unless one comes up now: iOS can bring back the
    // keyboard you left. A reading that's only stale is short from the start.
    const typing = focused() !== quiet && typingIn(focused()) && (!kind || touchedAt >= wokeAt || covered - leastCovered > BAR_MAX);
    if (typing) typedAt = now;
    const wasOpen = open;
    const wasBar = bar;
    const wasStrip = strip;
    if (window.innerHeight !== lastInner) {
      lastInner = window.innerHeight;
      resizedAt = now;
    }
    ({ open, bar } = keyboardState({ full, visible: vv.height * scale, typing, sinceTyped: now - typedAt, wasOpen, settling: now - resizedAt < SETTLE }));
    // The bar covers the page as it is now. Where iOS made the page itself shorter (for the
    // bar, or always by a status bar's worth), nothing is covered and no room is needed.
    const over = Math.max(0, (m ? m.height : page) - vv.height * scale);
    strip = bar && over <= BAR_MIN;
    if (over <= BAR_MIN) bar = false;
    // Stretched over a page that stayed short: that keyboard is gone.
    if (!typing && stretched) open = false;

    const top = visibleTop(vv.offsetTop, fixedTop());
    if (open) {
      setVar('--vvh', 'h', `${Math.round(vv.height)}px`);
      setVar('--vvt', 't', `${top}px`);
      setVar('--vvb', 'b', `${Math.max(0, Math.round((m ? m.layer : page) - top - vv.height))}px`);
    } else if (bar) {
      setVar('--vvh', 'h', '');
      setVar('--vvt', 't', '');
      setVar('--vvb', 'b', `${Math.max(0, Math.round(over - top))}px`);
    } else {
      setVar('--vvh', 'h', '');
      setVar('--vvt', 't', '');
      setVar('--vvb', 'b', '');
    }
    setVar('--kb-bar', 'bar', bar ? `${Math.round(over)}px` : '');
    // Very little room left (a phone on its side, or a tall keyboard with the form bar): the CSS folds away more.
    const tight = open && vv.height * scale < SHORT;
    if (tight !== root.classList.contains('kb-short')) root.classList.toggle('kb-short', tight);
    if (open !== wasOpen) root.classList.toggle('kb-open', open);
    if (bar !== wasBar) root.classList.toggle('kb-bar', bar);
    if (strip !== wasStrip) root.classList.toggle('kb-strip', strip);
    if (open !== wasOpen || bar !== wasBar) {
      // Once the layout has settled, keep the box you're typing in in view, and
      // when it goes away put back anything iOS scrolled to show the box.
      later();
      wake(1200);
    }
    fitPage(now, typing, m);
    if (!open && !typing) home();
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(tick, ms);
  }
  function tick() {
    update();
    const busy = open || bar || (short.act !== 'ok' && Date.now() - short.at < 2500) || typingIn(focused()) || Date.now() - typedAt < GRACE || Date.now() - resizedAt < SETTLE;
    schedule(Date.now() < fastUntil ? 100 : busy ? 300 : 1200);
  }

  const poke = (ms) => () => {
    update();
    wake(ms);
  };
  vv.addEventListener('resize', () => {
    update();
    wake(1200);
    later();
  });
  vv.addEventListener('scroll', update);
  window.addEventListener('resize', poke(1200));
  window.addEventListener('scroll', () => !typingIn(focused()) && home(), { passive: true });
  window.addEventListener('focusin', () => {
    update();
    wake(2000);
    later();
  });
  window.addEventListener('focusout', poke(2000));
  window.addEventListener('focus', poke(1500));
  window.addEventListener('pageshow', (e) => (e.persisted ? back() : poke(1500)()));
  window.addEventListener('orientationchange', () => {
    poke(2000)();
    setTimeout(update, 300);
    setTimeout(home, 600);
  });
  document.addEventListener('visibilitychange', back);
  // (Before the focus it brings: capture, and a click too, for VoiceOver.)
  for (const t of ['pointerdown', 'touchstart', 'click', 'keydown', 'input'])
    document.addEventListener(t, () => (touchedAt = Date.now()), { passive: true, capture: true });
  // A tap is when the keyboard goes up or down; look right after it.
  document.addEventListener('pointerup', poke(800), { passive: true, capture: true });
  document.addEventListener('click', wakeKeyboard, { passive: true, capture: true });
  tick();
}

// The app never zooms as a whole page: an accidental pinch or double tap blew
// it up on iPad and left it stuck that way. (maximum-scale=1 in index.html
// also stops Safari zooming in on small text boxes.) The robot viewer and the
// electrical diagram do their own pinch-zoom with pointer events, so they
// still work.
export function installNoPageZoom() {
  const stop = (e) => e.preventDefault();
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
}

// Pages and pop-ups scroll up and down only (styles.css hides their sideways
// overflow), but iOS still slides a box sideways on its own to show a field
// that sticks out, and leaves it there with its left side cut off. Put it back.
const UP_AND_DOWN = '#root, .app-scroll, .panel-backdrop.center, .panel-backdrop.center > .dialog, .sheet, .panel-scroll, .arc-sheet, .dg-side, .ll-body, .rm-body, .gv-body, .pf-style-body, .coins-body, .ads-body, .submit-ad-body, .c4-home, .pj-sheet-body, .llp-dialog, .lablog-dialog';
export function installNoSideways() {
  if (typeof document === 'undefined') return;
  document.addEventListener(
    'scroll',
    (e) => {
      const el = e.target;
      if (!(el instanceof Element) || !el.scrollLeft || !el.matches(UP_AND_DOWN)) return;
      if (getComputedStyle(el).overflowX === 'hidden') el.scrollLeft = 0;
    },
    { capture: true, passive: true },
  );
}
