// Puts snow on the top edges of things (4.0 winter, Medium and Full): cards,
// the sidebar's open row and ledges, the message box. Nothing is added to the
// page: each thing that gets snow is marked (data-sn) and handed a picture of
// it (--sn, from snowCap.js), and its ::before draws that over its top edge
// (winter.css). So the snow moves, slides and goes away with the thing itself,
// takes no room and no taps, and scrolling costs nothing.
//
// On Full it starts as deep as it lies on Medium and piles up past that over a
// minute and a half, a hair at a time (nothing animates meanwhile); a tap on a
// card can knock a clump loose (winterMotion.js), and what's left of it there
// grows back.
import { drawCap, CAP_PAD } from './snowCap.js';

export const PILE_MS = 90000;
const STEP_MS = 5000;
// How big the pictures are drawn: Medium, and Full once it's all come down.
export const DEEP = { medium: 0.82, full: 1.1 };
// How much of Full's lies there after ms: from Medium's (a touch more, for the
// rounding to whole pixels) to all of it, faster at first.
export const pileAt = (ms) => {
  const from = DEEP.medium / DEEP.full + 0.035;
  return from + (1 - from) * (1 - (1 - Math.min(1, ms / PILE_MS)) ** 1.6);
};

// What gets snow, the first match wins. up: the most it stands over the edge,
// hang: the most it hangs below, r: the corners' radius, min: not on anything
// narrower. ends: 'flat' runs into the sides instead of rounding off.
// on: where the picture goes, if not on the thing itself (a text box can't
// have a ::before, so its row draws it).
const RULES = [
  { is: '.t4-band.ws-band', up: 15, hang: 6, r: 16 },
  { is: '.sb-top', up: 8, hang: 2, r: 0, ends: 'flat', side: 'bottom' },
  { is: '.sb-row.active', up: 7, hang: 3, r: 7, min: 36 },
  { is: '.sb-foot', up: 7, hang: 4, r: 0, ends: 'flat' },
  { is: '.composer-row > textarea', up: 11, hang: 3, r: 21, on: 'parentElement' },
  { is: '.column-body > .card, .phone-cards > .card', up: 9, hang: 4, r: 10 },
  { is: '.llp-day', up: 12, hang: 5, r: 14 },
  { is: '.nn-card, .robot-card, .shout-out, .t4-tile', up: 14, hang: 6, r: 14 },
  { is: '.qa-line', up: 12, hang: 4, r: 14 },
  { is: '.tk-list > .tk-row:not(.nn-card *, .t4-box *) > .tk-face', up: 11, hang: 5, r: 14 },
  { is: '.s4-card, .ms-count, .ms-suggest, .cl4-row, .pt4-row, .s2-needed, .ev-meter, .fat-extra, .pi-now, .rs4-card, .pet-card.big, .rt4-card', up: 12, hang: 5, r: 14 },
  { is: '.mk-card, .pg-tile, .wish-card, .lq-band, .lq-daily-tile, .lq-card, .bat-card, .sc-team, .pf-tile, .pd-memorial, .pd-ask-card', up: 11, hang: 5, r: 12 },
];
const ALL = RULES.map((r) => r.is).join(', ');

const cache = new Map(); // key → url (or a promise of one)
const LIMIT = 90;
function picture(key, w, o) {
  const had = cache.get(key);
  if (had) return had;
  const p = new Promise((done) => {
    queue.push(() => {
      const cv = drawCap(w, o);
      cv.toBlob((b) => {
        const url = b ? `url("${URL.createObjectURL(b)}")` : '';
        cache.set(key, url);
        done(url);
      });
    });
    pump();
  });
  cache.set(key, p);
  if (cache.size > LIMIT) {
    const [old, url] = cache.entries().next().value;
    if (typeof url === 'string') {
      cache.delete(old);
      // (Anything still showing it has it decoded; it's drawn again when needed.)
      setTimeout(() => URL.revokeObjectURL(url.slice(5, -2)), 20000);
    }
  }
  return p;
}
// Drawn one at a time, between frames, so a page full of cards never waits on them.
const queue = [];
let pumping = false;
const idle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 300 }) : (fn) => setTimeout(() => fn({ timeRemaining: () => 6 }), 16);
function pump() {
  if (pumping || !queue.length) return;
  pumping = true;
  idle((d) => {
    pumping = false;
    do queue.shift()?.();
    while (queue.length && d.timeRemaining() > 5);
    pump();
  });
}

const opened = performance.now();
export const pileAge = () => performance.now() - opened;

export function snowEdges({ dark = false, full = false, grows = false } = {}) {
  const dressed = new Map(); // element → { rule, host, key }
  let count = 0;
  let gone = false;
  const dpr = Math.min(2, Math.ceil(window.devicePixelRatio || 1));
  const k = full ? DEEP.full : DEEP.medium;

  // (What a tap knocked off is growing back at its own pace.)
  const pile = (host) => {
    if (grows && !host.hasAttribute('data-sn-shed')) host.style.setProperty('--sn-k', pileAt(pileAge()).toFixed(3));
  };
  const paint = (el, d) => {
    if (gone || !el.isConnected) return undefined;
    const { rule, host } = d;
    const w = el.offsetWidth;
    const min = rule.min || 90;
    const off = w < min || el.offsetHeight < 20;
    const wide = Math.ceil(w / 6) * 6; // a few px of stretch never shows
    const key = off ? '' : [dark ? 'd' : 'l', wide, rule.up, rule.hang, rule.r, rule.ends || '', d.seed, k, dpr].join(' ');
    if (host !== el && !off) {
      host.style.setProperty('--sn-x', `${el.offsetLeft - host.offsetLeft * (el.offsetParent !== host)}px`);
      host.style.setProperty('--sn-y', `${el.offsetTop - host.offsetTop * (el.offsetParent !== host)}px`);
      host.style.setProperty('--sn-w', `${w}px`);
    }
    if (key === d.key) return undefined;
    d.key = key;
    if (off) {
      host.removeAttribute('data-sn');
      return undefined;
    }
    const up = Math.round(rule.up * k);
    const o = { up, hang: rule.hang * k, r: rule.r, ends: rule.ends, seed: d.seed, dark, dpr };
    const show = (url) => {
      if (gone || d.key !== key || !url || !host.isConnected) return;
      host.style.setProperty('--sn', url);
      host.style.setProperty('--sn-up', `${up}px`);
      host.style.setProperty('--sn-h', `${up + o.hang + rule.r + CAP_PAD}px`);
      // (The ::before is placed inside the border.)
      host.style.setProperty('--sn-bl', `${host.clientLeft}px`);
      host.style.setProperty('--sn-bt', `${host.clientTop}px`);
      pile(host);
      if (!host.hasAttribute('data-sn')) {
        // The ::before needs something to sit on. (Nothing in these is placed by an
        // outer box; scripts/check-deco.mjs checks that nothing moves.)
        if (getComputedStyle(host).position === 'static') host.setAttribute('data-sn-rel', '');
      }
      host.setAttribute('data-sn', rule.side || (host === el ? 'top' : 'box'));
    };
    const got = picture(key, wide, o);
    if (typeof got === 'string') show(got);
    else got.then(show);
    return undefined;
  };
  const ro = new ResizeObserver((list) => {
    for (const e of list) {
      const d = dressed.get(e.target);
      if (d) paint(e.target, d);
    }
  });
  const undress = (el, d) => {
    ro.unobserve(el);
    dressed.delete(el);
    for (const a of ['data-sn', 'data-sn-rel', 'data-sn-shed']) d.host.removeAttribute(a);
    for (const v of ['--sn', '--sn-up', '--sn-h', '--sn-k', '--sn-x', '--sn-y', '--sn-w', '--sn-bl', '--sn-bt']) d.host.style.removeProperty(v);
  };
  const look = () => {
    for (const [el, d] of dressed) if (!el.isConnected || !el.matches(d.rule.is)) undress(el, d);
    for (const el of document.querySelectorAll(ALL)) {
      if (dressed.has(el) || el.closest('.panel-backdrop, .arcade-mode, .pit-mode')) continue;
      const rule = RULES.find((r) => el.matches(r.is));
      const d = { rule, host: rule.on ? el[rule.on] : el, key: null, seed: 1 + (count++ % 6) };
      dressed.set(el, d);
      paint(el, d);
      ro.observe(el);
    }
  };
  // New things on the page get theirs before they're first shown, if it's been drawn before.
  const mo = new MutationObserver(look);
  const app = document.getElementById('root');
  mo.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  let timer = 0;
  if (grows) {
    timer = setInterval(() => {
      for (const { host } of dressed.values()) pile(host);
      // (A little longer than the pile takes, for what's still growing back.)
      if (pileAge() > PILE_MS + 20000) clearInterval(timer);
    }, STEP_MS);
  }
  look();
  return {
    stop() {
      gone = true;
      clearInterval(timer);
      mo.disconnect();
      ro.disconnect();
      for (const [el, d] of [...dressed]) undress(el, d);
    },
  };
}
