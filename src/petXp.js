// "+3 XP for Biscuit" after a pet game or feeding, and "Biscuit grew to
// level 6!" (3.12). Anything can call showXp; one XpPop (components/Pet.jsx,
// mounted once in Workspace) shows it at the top of the screen, above any
// game or dialog. The XP itself is decided by the server (shared/petxp.js).
import { xpLine } from '../functions/shared/petxp.js';

const listeners = new Set();
export function onXp(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
// text: what to show; up: it's good news (XP paid or a level-up).
export function showXp(text, up = true) {
  if (!text) return;
  const pop = { text, up, n: Date.now() + Math.random() };
  for (const fn of listeners) fn(pop);
}
// After a server answer with { xp, xpPet, xpCapped }: the line, if there is one.
export function showXpFrom(r, petName) {
  const line = xpLine(r, r?.xpPet || petName || 'Your pet');
  if (line) showXp(line, r.xp > 0);
  return line;
}
// A random id for one finished game (the server pays each id once).
export function newRunId() {
  const a = new Uint8Array(12);
  try {
    crypto.getRandomValues(a);
  } catch {
    for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}
