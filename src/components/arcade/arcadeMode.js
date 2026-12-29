import { createContext, useContext } from 'react';

// The Arcade's own look for a game (4.0, phase 2). Off everywhere by default,
// so #arcade's cards look and work exactly as before; only the Arcade's game
// screen (ArcadeGame.jsx) and its home cards turn it on. A game card that has
// an Arcade look asks useArcade() and adds its Arcade-only pieces (classes
// start with arcm-, the styles are in play.css under .arc-play). The game's
// moves, data and coins are the same either way.
export const ArcadeMode = createContext(false);
export const useArcade = () => useContext(ArcadeMode);
// Is the Arcade page on screen right now? For what opens over it from outside
// its tree (Tetris and Minesweeper, the app's yes/no pop-ups): in the light
// theme they flashed from the dark game room to a white page. They ask as they
// open, and wear `arc` and their own class (arcade.css) for as long as they're up.
export const inArcade = () => typeof document !== 'undefined' && !!document.querySelector('.app.arcade-mode');
