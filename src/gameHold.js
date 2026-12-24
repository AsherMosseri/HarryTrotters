// Game hold buttons (Rally's Gas and Brake, Tetris's arrows and turns):
// holding one on an iPhone brought up the magnifier. Their own handlers use
// pointer events, and a pointer event can't stop iOS's long-press (the
// magnifier, the menu, picking text nearby); only the touch itself can. So a
// touch that starts on a hold button does nothing else. The buttons still
// get their pointer events. The listener is on each hold button alone (a
// listener on the whole page that can stop touches made every scroll wait
// on it). The game screens also don't select text at all (styles.css).

export function holdTouch(e) {
  if (e.target?.closest?.('[data-hold]')) e.preventDefault();
}

// The hold button's ref: <button ref={holdButton} data-hold="">. Not passive:
// a passive listener can't stop the long-press.
export function holdButton(el) {
  if (!el) return;
  el.addEventListener('touchstart', holdTouch, { passive: false });
  return () => el.removeEventListener('touchstart', holdTouch);
}
