import { useEffect, useRef, useState } from 'react';
import { FIND_ASK_MS, FIND_SHOW_MS } from '../../functions/shared/hiddenCoins.js';
import { coinStyled } from '../coinFormat.js';
import { scrollingNow, onScrollEnd } from '../decoMotion.js';

// Hidden coins (3.2): now and then a little coin shows up somewhere in the
// app. Tap it to pick it up. The server decides when one shows (a token, at
// most 5 a day) and pays it once (functions/earn.js hiddenCoin); this only
// finds a free spot and shows it. Never on chat messages, never over a
// button or a field, never under the phone keyboard, and only while the app
// is in front. Controls, Hidden coins turns them off.

// Things a coin never sits on (or next to).
const KEEP_CLEAR =
  'button, a, input, textarea, select, label, summary, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="menuitem"], [role="slider"], [contenteditable="true"], [tabindex]:not([tabindex="-1"]), .composer, .messages, .msg, .message, .chat-messages, .suggest, .msg-list, .bottom-nav, .panel-backdrop, .toast, .composer-more, [data-no-coin]';
const SIZE = 34;
const PAD = 10;

// Where the keyboard isn't: the visible part of the screen (phones shrink
// visualViewport while it's up). null while a keyboard looks open.
function visibleArea() {
  const vv = window.visualViewport;
  const h = vv ? vv.height : window.innerHeight;
  const w = vv ? vv.width : window.innerWidth;
  if (h < window.innerHeight - 120) return null;
  const typing = document.activeElement?.matches?.('input, textarea, [contenteditable="true"]');
  if (typing && window.matchMedia?.('(pointer: coarse)').matches) return null;
  return { w, h };
}
// Pictures and blocks of words: a coin over them hides what they say.
const NO_COVER = 'img, svg, canvas, video, picture, .avatar, p, li, td, th, h1, h2, h3, h4, label, b, strong, small';
// Does a line of text (a text node of el) cover the point?
function onText(el, x, y) {
  if (el.closest(NO_COVER)) return true;
  const range = document.createRange();
  for (const n of el.childNodes) {
    if (n.nodeType !== 3 || !n.textContent.trim()) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return true;
  }
  return false;
}
// Is the box at (x, y) clear of everything it shouldn't cover? Only empty
// space counts: not a button, a field, a picture or words.
function clearAt(x, y, self) {
  for (const [dx, dy] of [
    [-PAD, -PAD], [SIZE / 2, -PAD], [SIZE + PAD, -PAD],
    [-PAD, SIZE / 2], [SIZE / 2, SIZE / 2], [SIZE + PAD, SIZE / 2],
    [-PAD, SIZE + PAD], [SIZE / 2, SIZE + PAD], [SIZE + PAD, SIZE + PAD],
  ]) {
    // Only the coin itself needs the slow full list (what's under it).
    let top = document.elementFromPoint(x + dx, y + dy);
    if (self && top && self.contains(top)) top = document.elementsFromPoint(x + dx, y + dy).find((el) => !self.contains(el));
    if (!top || top.closest(KEEP_CLEAR) || onText(top, x + dx, y + dy)) return false;
    // Inside a dialog or sheet that's open: those are busy, leave them be.
    if (top.closest('[role="dialog"], .overlay, .sheet')) return false;
  }
  return true;
}
function findSpot(self) {
  const area = visibleArea();
  if (!area) return null;
  const top = 64;
  const bottom = area.h - 96;
  if (bottom - top < SIZE * 3) return null;
  for (let i = 0; i < 60; i++) {
    const x = PAD + Math.random() * (area.w - SIZE - PAD * 2);
    const y = top + Math.random() * (bottom - top - SIZE);
    if (clearAt(x, y, self)) return { x: Math.round(x), y: Math.round(y) };
  }
  return null;
}

// A pop-up is up (a gate from the queue, a dialog or a sheet): no coin until it's gone.
const MODAL = '.panel-backdrop, .sheet-backdrop, .checkin-gate, .dg-screen, .ad-full, .ad-video, [aria-modal="true"]';
const modalUp = () => typeof document !== 'undefined' && !!document.querySelector(MODAL);

// held: the app's pop-up queue has something up (gateQueue.js).
export default function HiddenCoin({ ask, demo = false, held = false }) {
  const [coin, setCoin] = useState(null); // { token, x, y, until }
  const [found, setFound] = useState(null); // { x, y, text }
  const el = useRef(null);
  const busy = useRef(false);
  const active = useRef(Date.now());
  const showing = useRef(false);
  showing.current = !!coin;
  const heldNow = useRef(held);
  heldNow.current = held;
  const waiting = () => heldNow.current || modalUp();

  // Someone using the app (not a phone left on the table).
  useEffect(() => {
    const mark = () => (active.current = Date.now());
    window.addEventListener('pointerdown', mark, { passive: true });
    window.addEventListener('keydown', mark);
    return () => {
      window.removeEventListener('pointerdown', mark);
      window.removeEventListener('keydown', mark);
    };
  }, []);

  // Now and then, ask the server whether a coin shows.
  useEffect(() => {
    let stop = false;
    let t;
    const next = (ms) => {
      t = setTimeout(tick, ms);
    };
    const tick = async () => {
      if (stop) return;
      const idle = Date.now() - active.current > 3 * 60000;
      if (showing.current || busy.current || document.visibilityState !== 'visible' || idle || !visibleArea() || waiting()) return next(30000);
      busy.current = true;
      const r = await ask({ action: 'spawn' }).catch(() => null);
      busy.current = false;
      if (stop) return;
      if (r?.off) return; // switched off: stop asking until the app opens again
      // A coin waits (unseen) until there's a free spot for it: on another
      // page, after the keyboard goes down. It shows for FIND_SHOW_MS from then.
      if (r?.token) setCoin({ token: r.token, exp: r.exp || Date.now() + 600000, hidden: true, placed: false });
      if (r?.left === 0) return;
      next(demo ? 20000 : FIND_ASK_MS * (0.7 + Math.random() * 0.6));
    };
    next(demo ? 12000 : 60000 + Math.random() * 90000);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [ask, demo]);

  // While it's showing: gone when its time is up; moves (or hides) if
  // something it would cover scrolls under it or the keyboard comes up.
  // It looks once the scrolling stops: looking on every scroll event tried
  // up to 60 spots each time, and on a page full of words (the Lab log) that
  // made scrolling stutter for as long as a coin waited for a free spot.
  useEffect(() => {
    if (!coin) return undefined;
    const check = () => {
      if (Date.now() > Math.min(coin.exp - 5000, coin.until || Infinity)) return setCoin(null);
      if (document.visibilityState !== 'visible' || scrollingNow()) return;
      if (!visibleArea() || waiting()) return setCoin((c) => (c && !c.hidden ? { ...c, hidden: true } : c));
      if (!coin.placed) {
        const spot = findSpot(el.current);
        if (spot) setCoin((c) => (c ? { ...c, ...spot, placed: true, hidden: false, until: Date.now() + FIND_SHOW_MS } : c));
        return;
      }
      if (!clearAt(coin.x, coin.y, el.current)) {
        const spot = findSpot(el.current);
        setCoin((c) => (c ? (spot ? { ...c, ...spot, hidden: false } : { ...c, hidden: true }) : c));
      } else if (coin.hidden) setCoin((c) => (c ? { ...c, hidden: false } : c));
    };
    const t = setInterval(check, coin.placed ? 900 : 2000);
    const off = onScrollEnd(check);
    window.visualViewport?.addEventListener('resize', check);
    return () => {
      clearInterval(t);
      off();
      window.visualViewport?.removeEventListener('resize', check);
    };
  }, [coin]);

  useEffect(() => {
    if (!found) return undefined;
    const t = setTimeout(() => setFound(null), found.note ? 5000 : 1800);
    return () => clearTimeout(t);
  }, [found]);

  const pick = async () => {
    const c = coin;
    if (!c) return;
    setCoin(null);
    const r = await ask({ action: 'claim', token: c.token }).catch(() => null);
    if (r?.ok && r.paid) return setFound({ x: c.x, y: c.y, text: `+${coinStyled(r.paid)}` });
    // The server pays 0 only when the day's coins from finds, or the most coins
    // anyone can have, are reached. (It said "That’s today’s last one", in thin
    // gold words over whatever the page had there.)
    setFound({ note: true, text: r?.ok ? 'You’re at the coin limit, so this one paid 0.' : r?.note?.title || 'It got away' });
  };

  return (
    <>
      {coin && !coin.hidden && (
        <button
          ref={el}
          className="hidden-coin"
          style={{ left: coin.x, top: coin.y }}
          onClick={pick}
          aria-label="A hidden Jackson coin. Tap to pick it up"
          title="A hidden coin!"
        >
          <span className="hidden-coin-face" aria-hidden="true">
            J
          </span>
          <span className="hidden-coin-spark s1" aria-hidden="true" />
          <span className="hidden-coin-spark s2" aria-hidden="true" />
          <span className="hidden-coin-spark s3" aria-hidden="true" />
        </button>
      )}
      {found && (
        <div className={found.note ? 'hidden-coin-note' : 'hidden-coin-found mono'} style={found.note ? undefined : { left: found.x, top: found.y }} role="status">
          {found.text}
        </div>
      )}
    </>
  );
}
