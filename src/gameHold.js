// Game hold buttons (Rally's Gas and Brake, Tetris's arrows and turns):
// holding one on an iPhone brought up the magnifier. Their own handlers use
// pointer events, and a pointer event can't stop iOS's long-press (the
// magnifier, the menu, picking text nearby); only the touch itself can. So a
// touch that starts on a hold button ([data-hold]) does nothing else. The
// buttons still get their pointer events. Taps elsewhere (with click) and
// scrolling are untouched. The game screens also don't select text at all
// (styles.css). Installed in main.jsx.

export function holdTouch(e) {
  if (e.target?.closest?.('[data-hold]')) e.preventDefault();
}

export function installGameHold() {
  if (typeof document === 'undefined') return;
  // Not passive: a passive listener can't stop the long-press.
  document.addEventListener('touchstart', holdTouch, { passive: false });
}
