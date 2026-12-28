import { useEffect, useRef, useState } from 'react';
import { Overlay } from '../components/common.jsx';
import { isTouch } from '../util.js';
import { targetsOf } from './steps.js';
import { tipPlace } from './chapters.js';
import './tour.css';

// One small tip the first time a page is opened (chapters.js tipsFor): a card
// beside the real thing, with an arrow to it. It never covers what it's about
// or a box you type in, never comes up over a form, a game or another pop-up
// (it goes away if one opens, and comes back another time), and one tap
// anywhere closes it for good. Nothing is dimmed and nothing is blocked.
const FIRST_LOOK = 1200; // let the page draw and settle first…
const GIVE_UP = 9000; // …and if nothing it could point at shows up, not this time
const AGAIN = 350;
const CARD_W = 340;

const shown = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};
const boxOf = (el) => {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height };
};
// Something else is up: a pop-up, a sheet, the tour, or a box being typed in.
// The small ones that open beside a button (＋ in chat, "…" menus, emoji,
// GIFs, the @ list, the offline note) aren't dialogs, so they're here by role
// or by name. floating() below catches one this list doesn't know.
const BUSY = [
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"]',
  '.panel-backdrop, .lp-gate, .tour, .sheet, [data-loading]',
  '.composer-more, .suggest, .emoji-picker, .gif-picker, .picker-scrim, .floating-picker, .offline-tag-note, .photo-viewer, .cat-party',
].join(', ');
function busy() {
  const a = document.activeElement;
  if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return true;
  return [...document.querySelectorAll(BUSY)].some((el) => !el.closest('.page-tip') && shown(el));
}
// Is something floating over the page where the card would go? Anything on a
// layer of its own counts, but not what always floats there (the ＋ button), or
// what the tip is about.
const ALWAYS = '.page-tip, .fab, .hidden-coin, .hidden-coin-found, .topbar, .bottom-nav, .sidebar';
function floating(box, target) {
  for (const fx of [0.03, 0.5, 0.97])
    for (const fy of [0.05, 0.5, 0.95]) {
      const under = document.elementsFromPoint(box.left + box.width * fx, box.top + box.height * fy).find((el) => !el.closest('.page-tip'));
      if (!under || under.closest(ALWAYS)) continue;
      for (let el = under; el && el !== document.body && !el.contains(target); el = el.parentElement) {
        const css = getComputedStyle(el);
        if (/^(fixed|absolute)$/.test(css.position) && Number(css.zIndex) >= 5) return true;
      }
    }
  return false;
}
// Is the thing itself on top at its middle (or near its top, for a tall one)?
function onTop(el) {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + Math.min(r.height / 2, 40);
  const hit = document.elementFromPoint(x, y);
  return !!hit && (el.contains(hit) || !!hit.closest('.page-tip'));
}
// What no bar covers: the screen without the phone's top and tab bars.
function room() {
  const vv = window.visualViewport;
  let top = vv ? vv.offsetTop : 0;
  let bottom = top + (vv ? vv.height : window.innerHeight);
  for (const el of document.querySelectorAll('.topbar, .bottom-nav')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height > 160) continue;
    if (r.top + r.height / 2 < window.innerHeight / 2) top = Math.max(top, r.bottom);
    else bottom = Math.min(bottom, r.top);
  }
  // Beside the sidebar on an iPad or computer, not over it.
  const side = document.querySelector('.sidebar');
  const left = side && shown(side) ? Math.max(0, side.getBoundingClientRect().right) : 0;
  return { top, left, w: window.innerWidth - left, h: bottom - top };
}

// steps: the tips this page can show, best first. onSeen(): closed by a tap.
export default function PageTip({ steps, onSeen }) {
  const [tip, setTip] = useState(null); // { step, place, arrow, sure: drawn once and measured }
  const card = useRef(null);
  const seen = useRef(onSeen);
  seen.current = onSeen;
  const list = steps.filter((s) => s.id !== 'chat-swipe' || isTouch);
  const listRef = useRef(list);
  listRef.current = list;

  useEffect(() => {
    let timer = 0;
    const start = performance.now();
    const tall = {}; // each tip's height as drawn
    let up = null; // the tip on screen: it stays with its own step
    const look = () => {
      const now = performance.now() - start;
      let next = null;
      if (!busy() && document.visibilityState === 'visible') {
        const screen = room();
        const w = Math.min(CARD_W, screen.w - 24);
        const typed = [...document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, select')].filter(shown).map(boxOf);
        for (const step of up ? [up] : listRef.current) {
          const el = targetsOf(step)
            .flatMap((t) => [...document.querySelectorAll(`[data-tour="${CSS.escape(t)}"]`)])
            .find((e) => shown(e) && onTop(e));
          if (!el) continue;
          const target = boxOf(el);
          // Its real height once it's been drawn, so it doesn't come and go.
          if (card.current?.dataset.tip === step.id) tall[step.id] = card.current.offsetHeight;
          const h = tall[step.id] || 110;
          const place = tipPlace(target, { w, h }, screen, typed);
          if (!place || floating({ ...place, height: h }, el)) continue;
          const mid = target.left + target.width / 2 - place.left;
          const midY = target.top + target.height / 2 - place.top;
          next = { step, place, sure: !!tall[step.id], arrow: place.side === 'left' || place.side === 'right' ? Math.min(Math.max(18, midY), h - 18) : Math.min(Math.max(20, mid), w - 20) };
          break;
        }
      }
      if (next?.sure) up = next.step;
      setTip((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      if (up && !next && busy()) return; // something opened over the page: another time
      if (!up && now > GIVE_UP) return;
      timer = setTimeout(look, next && !next.sure ? 30 : AGAIN);
    };
    timer = setTimeout(look, FIRST_LOOK);
    // Stay beside it while the page scrolls.
    let raf = 0;
    const move = () => {
      if (!up || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        clearTimeout(timer);
        look();
      });
    };
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', move);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', move, true);
      window.removeEventListener('resize', move);
    };
  }, []);

  // One tap anywhere closes it, and still does what it was for.
  const open = !!tip?.sure;
  useEffect(() => {
    if (!open) return undefined;
    const close = () => seen.current();
    const key = (e) => e.key === 'Escape' && close();
    window.addEventListener('click', close, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('click', close, true);
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  if (!tip) return null;
  const { step, place, arrow, sure } = tip;
  return (
    <Overlay>
      <div ref={card} className={`page-tip ${place.side}`} role="status" data-tip={step.id} style={{ top: place.top, left: place.left, width: place.width, visibility: sure ? undefined : 'hidden', '--tip-at': `${Math.round(arrow)}px` }}>
        <span className="page-tip-icon" aria-hidden="true">
          {step.icon || '✨'}
        </span>
        <span className="page-tip-words">
          <b>{step.title}</b>
          <span>{step.text}</span>
        </span>
        <button type="button" className="btn small page-tip-ok">
          Got it
        </button>
      </div>
    </Overlay>
  );
}
