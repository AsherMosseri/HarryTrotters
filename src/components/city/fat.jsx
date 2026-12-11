import { useEffect, useState } from 'react';
import { fatAdd, fatLevelOf, fatWiden, readFat, shownScale, writeFat } from '../../petFat.js';
import { useEscape } from '../../util.js';
import { Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import './city.css';

// Super-fat pets on this device only (src/petFat.js has the math). These are
// the bits the views share: a hook for a pet's level, feeding and slimming,
// a box that draws a pet bigger, and the big view that fills the screen.

const EVT = 'pet-fat-change';
const tell = () => {
  try {
    window.dispatchEvent(new Event(EVT));
  } catch {
    /* no window */
  }
};

// One more helping for one of your pets (by adoptedAt). Local only.
export function feedFat(born) {
  if (born == null) return 0;
  const map = readFat();
  map[String(born)] = fatAdd(map[String(born)]);
  writeFat(map);
  tell();
  return fatLevelOf(born, map);
}

// Back to normal.
export function slimFat(born) {
  const map = readFat();
  delete map[String(born)];
  writeFat(map);
  tell();
}

// The level of one pet right now: 0 unless it's yours (`mine`). Updates when
// any view feeds or slims a pet, when another tab does, and every few
// minutes as it eases back down.
export function useFatLevel(born, mine = true) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!mine) return;
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(EVT, bump);
    window.addEventListener('storage', bump);
    const t = setInterval(bump, 5 * 60000);
    return () => {
      window.removeEventListener(EVT, bump);
      window.removeEventListener('storage', bump);
      clearInterval(t);
    };
  }, [mine]);
  return mine && born != null ? fatLevelOf(born) : 0;
}

// Draws its child (a pet of `size` px) bigger, standing on the same spot,
// without changing the layout. `max` caps the scale where the room is small
// (a card, a game's pet box).
export function FatBox({ level, size, max = Infinity, className = '', children }) {
  if (!(level > 0)) return children;
  const s = Math.min(max, shownScale(level, size, window.innerWidth, window.innerHeight));
  const w = fatWiden(level);
  return (
    <span className={`fat-box${className ? ` ${className}` : ''}`} style={{ width: size, height: size, transform: `scale(${(s * w).toFixed(3)}, ${s.toFixed(3)})` }}>
      {children}
    </span>
  );
}

// "Huge" on a card: how big it really is, and the buttons.
export function FatNote({ name, level, onSee, onSlim }) {
  if (!(level > 0)) return null;
  return (
    <p className="fat-note small">
      <span className="muted">
        {name} is extra round on your screen (only you see it). It goes back down by itself over a few days.
      </span>
      <span className="fat-note-btns">
        {onSee && (
          <button className="link-btn small" onClick={onSee}>
            See how big
          </button>
        )}
        <button className="link-btn small" onClick={onSlim}>
          Slim down
        </button>
      </span>
    </p>
  );
}

// The big view: your pet as big as it really is, over the whole screen.
// Any tap closes it (it never stays in the way), and Slim down resets it.
export function FatView({ name, born, draw, onClose }) {
  useEscape(onClose);
  const level = useFatLevel(born, true);
  const base = 140;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const s = shownScale(level, base, vw, vh, { fit: 1.25 });
  const w = fatWiden(level);
  return (
    <Overlay>
      <div className="fat-view" role="dialog" aria-label={`${name}, as big as it is on your screen`} onClick={onClose}>
        <div className="fat-view-pet" aria-hidden="true" style={{ width: base, height: base, transform: `translate(-50%, -50%) scale(${(s * w).toFixed(3)}, ${s.toFixed(3)})` }}>
          {draw(base)}
        </div>
        <div className="fat-view-bar" onClick={(e) => e.stopPropagation()}>
          <span className="fat-view-text">
            <b>{level > 0 ? `${name} is huge!` : `${name} is back to normal.`}</b>
            <span className="muted small">Only on your screen. Tap anywhere to close.</span>
          </span>
          {level > 0 && (
            <button
              className="btn small"
              onClick={() => {
                slimFat(born);
                onClose();
              }}
            >
              <Icon name="rotateCcw" size={16} /> Slim down
            </button>
          )}
          <button className="btn small primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Overlay>
  );
}
