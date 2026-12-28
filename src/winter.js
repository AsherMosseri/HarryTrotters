// Winter in the app (4.0): which look is on for this device, how much
// decoration, and whether things may move. The rules are in
// functions/shared/winter.js; this file keeps the device's date and the
// motion settings current and hands one answer to every screen through
// WinterContext.
//
// Stored on this device:
//   season-look   { look, level, season }  the pick in the theme menu or the
//                                           picker (lookChoice), this season only
//   look-picker   { first, season }        Pick your look was answered, before that
//                                           was kept with the person (myLook.js)
// Shown to CSS on <html>: data-season="winter|christmas|…" and
// data-deco="subtle|medium|full" while a look is on (winter.css).
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { activeLook, dayOf, decoFor, inSeason, lookById } from '../functions/shared/winter.js';
import { animOn } from './motion.js';

export const WinterContext = createContext(null);
const OFF = { on: false, look: null, level: null, deco: decoFor('medium', { moving: false }), lookDef: null, day: dayOf(), season: false, four: false, moving: false, dark: false };
// { on, look, level, deco, lookDef, day, season (in season), four, moving, dark (dark mode now) }
export const useWinter = () => useContext(WinterContext) || OFF;

// Today's date on this device, kept current (it checks every 30 seconds and
// when the app comes back to the front).
export function useDay() {
  const [day, setDay] = useState(() => dayOf());
  useEffect(() => {
    const check = () => setDay(dayOf());
    const t = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return day;
}

// Moving things may play: Animations on (Appearance, or the device's Reduce
// Motion) and Calm chat off. Watches <html data-anim> and the calm-chat class.
export function useMoving() {
  const read = () => animOn('move') && !document.documentElement.classList.contains('calm-chat');
  const [moving, setMoving] = useState(read);
  useEffect(() => {
    const mo = new MutationObserver(() => setMoving(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-anim', 'class'] });
    setMoving(read());
    return () => mo.disconnect();
  }, []);
  return moving;
}

// The answer for this device. palette: the color theme; choice: season-look.
export function useWinterState({ four, themesOn, palette, choice }) {
  const day = useDay();
  const moving = useMoving();
  const active = activeLook({ four, themesOn, day, palette, choice });
  const look = active?.look || null;
  const level = active?.level || null;
  const value = useMemo(
    () => ({ on: !!look, look, level, deco: decoFor(level, { moving }), lookDef: look ? lookById(look) : null, day, season: inSeason(day), four, moving }),
    [look, level, moving, day, four],
  );
  // Shown to CSS (winter.css).
  useEffect(() => {
    const root = document.documentElement;
    if (look) {
      root.dataset.season = look;
      root.dataset.deco = level;
    } else {
      delete root.dataset.season;
      delete root.dataset.deco;
    }
  }, [look, level]);
  return value;
}

const read = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
};
export const readPickerRecord = () => read('look-picker');
