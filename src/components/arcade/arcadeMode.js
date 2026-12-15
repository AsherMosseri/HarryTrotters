import { createContext, useContext } from 'react';

// The Arcade's own look for a game (4.0, phase 2). Off everywhere by default,
// so #arcade's cards look and work exactly as before; only the Arcade's game
// screen (ArcadeGame.jsx) and its home cards turn it on. A game card that has
// an Arcade look asks useArcade() and adds its Arcade-only pieces (classes
// start with arcm-, the styles are in play.css under .arc-play). The game's
// moves, data and coins are the same either way.
export const ArcadeMode = createContext(false);
export const useArcade = () => useContext(ArcadeMode);
