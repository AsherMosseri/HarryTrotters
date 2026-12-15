// The Arcade's own tile art: one small drawing per game, made for this app
// (simple shapes in the Arcade's colors, nothing copied from any other game).
// Colors come from the Arcade's tokens (arcade.css), so they follow its look.
const A = 'var(--arc-a)'; // the bright accent
const B = 'var(--arc-b)'; // the second accent
const C = 'var(--arc-c)'; // the third accent
const COIN = 'var(--arc-coin)';
const INK = 'var(--arc-ink)';
const LINE = { fill: 'none', stroke: INK, strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' };

const ART = {
  slots: (
    <>
      <rect x="6" y="11" width="36" height="26" rx="5" fill={A} />
      <rect x="10" y="16" width="8" height="16" rx="2" fill={INK} />
      <rect x="20" y="16" width="8" height="16" rx="2" fill={INK} />
      <rect x="30" y="16" width="8" height="16" rx="2" fill={INK} />
      <circle cx="14" cy="24" r="2.6" fill={COIN} />
      <circle cx="24" cy="24" r="2.6" fill={COIN} />
      <circle cx="34" cy="24" r="2.6" fill={COIN} />
    </>
  ),
  dice: (
    <>
      <rect x="7" y="14" width="18" height="18" rx="4" fill={A} transform="rotate(-10 16 23)" />
      <rect x="23" y="16" width="18" height="18" rx="4" fill={B} transform="rotate(8 32 25)" />
      <circle cx="16" cy="23" r="2" fill={INK} />
      <circle cx="28" cy="21" r="2" fill={INK} />
      <circle cx="36" cy="29" r="2" fill={INK} />
    </>
  ),
  coinflip: (
    <>
      <ellipse cx="24" cy="26" rx="15" ry="15" fill={COIN} />
      <ellipse cx="24" cy="26" rx="10" ry="10" {...LINE} />
      <path d="M18 9l3 4M30 9l-3 4M24 6v5" {...LINE} stroke={A} />
    </>
  ),
  roulette: (
    <>
      <circle cx="24" cy="24" r="17" fill={A} />
      <path d="M24 7v34M7 24h34M12 12l24 24M36 12L12 36" stroke={INK} strokeWidth="2" />
      <circle cx="24" cy="24" r="6" fill={COIN} />
      <circle cx="33" cy="14" r="2.4" fill="#fff" />
    </>
  ),
  blackjack: (
    <>
      <rect x="9" y="10" width="18" height="26" rx="3" fill="#fff" transform="rotate(-8 18 23)" />
      <rect x="21" y="12" width="18" height="26" rx="3" fill={A} transform="rotate(8 30 25)" />
      <path d="M28 22l3 5 3-5-3-4z" fill={INK} />
      <path d="M13 17h5" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  crash: (
    <>
      <path d="M7 38c10-2 18-8 24-20" {...LINE} stroke={A} strokeWidth="3" />
      <path d="M28 12l11-3-3 11z" fill={B} />
      <circle cx="40" cy="9" r="2" fill={COIN} />
      <path d="M7 41h34" {...LINE} />
    </>
  ),
  mines: (
    <>
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={8 + c * 11} y={8 + r * 11} width="9" height="9" rx="2" fill={r === 1 && c === 1 ? B : A} />))}
      <circle cx="24.5" cy="24.5" r="2.6" fill={INK} />
    </>
  ),
  highlow: (
    <>
      <rect x="14" y="8" width="20" height="32" rx="3" fill="#fff" />
      <path d="M24 13l-6 7h12zM24 35l-6-7h12z" fill={A} />
    </>
  ),
  lottery: (
    <>
      <path d="M6 16h36v5a3 3 0 0 0 0 6v5H6v-5a3 3 0 0 0 0-6z" fill={COIN} />
      <path d="M17 16v16" stroke={INK} strokeWidth="2" strokeDasharray="2 3" />
      <path d="M23 24h12" {...LINE} />
    </>
  ),
  jackpot: (
    <>
      <path d="M24 7l14 12-14 22L10 19z" fill={A} />
      <path d="M10 19h28M24 7l-6 12 6 22 6-22z" stroke={INK} strokeWidth="1.6" fill="none" />
    </>
  ),
  chess: (
    <>
      <path d="M16 40h16l-2-6H18zM19 34l2-12h6l2 12" fill={A} />
      <circle cx="24" cy="15" r="6" fill={A} />
      <path d="M24 5v6M21 8h6" {...LINE} />
    </>
  ),
  checkers: (
    <>
      <ellipse cx="24" cy="31" rx="13" ry="5" fill={B} />
      <rect x="11" y="25" width="26" height="6" fill={B} />
      <ellipse cx="24" cy="25" rx="13" ry="5" fill={A} />
      <ellipse cx="24" cy="18" rx="13" ry="5" fill={A} opacity=".75" />
    </>
  ),
  reversi: (
    <>
      <circle cx="24" cy="24" r="15" fill="#fff" />
      <path d="M24 9a15 15 0 0 1 0 30z" fill={INK} />
      <circle cx="24" cy="24" r="15" {...LINE} stroke={A} />
    </>
  ),
  dots: (
    <>
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={10 + c * 14} cy={10 + r * 14} r="2.6" fill={INK} />))}
      <rect x="10" y="10" width="14" height="14" fill={A} />
      <path d="M24 24h14v14" {...LINE} stroke={B} />
    </>
  ),
  mancala: (
    <>
      <rect x="5" y="14" width="38" height="20" rx="10" fill={A} />
      {[13, 21, 29, 37].map((x) => <circle key={x} cx={x - 2} cy="24" r="3.4" fill={INK} />)}
      <circle cx="19" cy="24" r="1.4" fill={COIN} />
    </>
  ),
  fiveinrow: (
    <>
      <path d="M6 6h36v36H6z" fill={A} opacity=".35" />
      {[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={10 + i * 7} cy={38 - i * 7} r="3.3" fill={i % 2 ? B : INK} />)}
    </>
  ),
  backgammon: (
    <>
      {[0, 1, 2, 3].map((i) => <path key={i} d={`M${7 + i * 9} 8l4.5 18 4.5-18z`} fill={i % 2 ? B : A} />)}
      <circle cx="18" cy="35" r="4" fill="#fff" />
      <circle cx="29" cy="35" r="4" fill={INK} />
    </>
  ),
  morris: (
    <>
      <rect x="7" y="7" width="34" height="34" {...LINE} stroke={A} />
      <rect x="15" y="15" width="18" height="18" {...LINE} stroke={A} />
      <path d="M24 7v8M24 33v8M7 24h8M33 24h8" {...LINE} stroke={A} />
      <circle cx="7" cy="7" r="3.2" fill={B} />
      <circle cx="24" cy="15" r="3.2" fill="#fff" />
    </>
  ),
  connect4: (
    <>
      <rect x="6" y="9" width="36" height="30" rx="4" fill={A} />
      {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => <circle key={`${r}${c}`} cx={12 + c * 8} cy={16 + r * 8} r="3" fill={r === 2 && c < 3 ? COIN : r === 1 && c === 1 ? B : INK} />))}
    </>
  ),
  tictactoe: (
    <>
      <path d="M19 8v32M29 8v32M8 19h32M8 29h32" {...LINE} stroke={A} />
      <path d="M10 10l6 6M16 10l-6 6" {...LINE} stroke={B} />
      <circle cx="34" cy="34" r="3.4" {...LINE} stroke={COIN} />
    </>
  ),
  battleship: (
    <>
      <path d="M8 27h32l-5 8H13z" fill={A} />
      <rect x="18" y="20" width="10" height="7" fill={B} />
      <path d="M6 40c4-3 6 0 9 0s5-3 9 0 5 0 9 0 5-3 9 0" {...LINE} stroke={A} />
    </>
  ),
  empire: (
    <>
      <rect x="7" y="20" width="11" height="18" fill={A} />
      <rect x="20" y="12" width="11" height="26" fill={B} />
      <rect x="33" y="24" width="8" height="14" fill={C} />
      <path d="M5 38h38" {...LINE} />
      <circle cx="25.5" cy="8" r="3" fill={COIN} />
    </>
  ),
  rps: (
    <>
      <circle cx="14" cy="17" r="7" fill={A} />
      <rect x="27" y="10" width="14" height="16" rx="2" fill="#fff" />
      <path d="M17 31l12 10M29 31L17 41" {...LINE} stroke={B} strokeWidth="3" />
    </>
  ),
  duel: (
    <>
      <path d="M8 40L32 16M40 40L16 16" {...LINE} stroke={A} strokeWidth="3" />
      <path d="M24 6l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill={COIN} />
    </>
  ),
  trivia: (
    <>
      <path d="M8 10h32v22H22l-8 7v-7H8z" fill={A} />
      <path d="M20 18a4 4 0 1 1 5 4v2" {...LINE} />
      <circle cx="25" cy="28" r="1.4" fill={INK} />
    </>
  ),
  hangman: (
    <>
      {[0, 1, 2, 3].map((i) => <rect key={i} x={6 + i * 9.5} y="16" width="8" height="12" rx="2" fill={i === 1 ? A : '#fff'} />)}
      {[0, 1, 2, 3].map((i) => <path key={i} d={`M${6 + i * 9.5} 34h8`} {...LINE} />)}
    </>
  ),
  typerace: (
    <>
      <rect x="5" y="16" width="38" height="20" rx="4" fill={A} />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={9 + i * 6.4} y="20" width="4.4" height="4" rx="1" fill={INK} />)}
      <rect x="13" y="28" width="22" height="4" rx="1" fill={INK} />
      <path d="M30 8l8 4-8 4" {...LINE} stroke={COIN} />
    </>
  ),
  heist: (
    <>
      <rect x="8" y="8" width="32" height="32" rx="5" fill={A} />
      <circle cx="24" cy="24" r="9" fill={INK} />
      <path d="M24 17v14M17 24h14" stroke={COIN} strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  challenge: (
    <>
      <path d="M6 18h22l-5-6M42 30H20l5 6" {...LINE} stroke={A} strokeWidth="3" />
      <circle cx="36" cy="16" r="5" fill={COIN} />
      <circle cx="12" cy="32" r="5" fill={B} />
    </>
  ),
  tetris: (
    <>
      <rect x="8" y="28" width="10" height="10" fill={A} />
      <rect x="18" y="28" width="10" height="10" fill={A} />
      <rect x="28" y="28" width="10" height="10" fill={B} />
      <rect x="28" y="18" width="10" height="10" fill={B} />
      <rect x="14" y="8" width="10" height="10" fill={C} />
      <rect x="14" y="18" width="10" height="10" fill={C} />
    </>
  ),
  minesweep: (
    <>
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={8 + c * 11} y={8 + r * 11} width="10" height="10" fill={(r + c) % 2 ? A : B} opacity={r === 0 && c === 2 ? 0.4 : 1} />))}
      <path d="M38 10v8M38 10l-5 2 5 2" {...LINE} stroke={INK} />
    </>
  ),
  battle: (
    <>
      <circle cx="16" cy="27" r="7" fill={A} />
      <circle cx="32" cy="27" r="7" fill={B} />
      <path d="M20 12l4 6 4-6" {...LINE} stroke={COIN} strokeWidth="3" />
    </>
  ),
  pets: (
    <>
      <ellipse cx="24" cy="30" rx="9" ry="7" fill={A} />
      <circle cx="13" cy="20" r="4" fill={A} />
      <circle cx="20" cy="13" r="4" fill={A} />
      <circle cx="28" cy="13" r="4" fill={A} />
      <circle cx="35" cy="20" r="4" fill={A} />
    </>
  ),
  cup: (
    <>
      <path d="M14 8h20v8a10 10 0 0 1-20 0z" fill={COIN} />
      <path d="M14 11H8a6 6 0 0 0 6 7M34 11h6a6 6 0 0 1-6 7" {...LINE} stroke={COIN} />
      <rect x="20" y="26" width="8" height="8" fill={COIN} />
      <rect x="15" y="34" width="18" height="5" rx="1" fill={A} />
    </>
  ),
};

// A game's tile art (an id from shared/arcadeHome.js GAMES, or 'pets' / 'cup').
export function GameArt({ id, size = 48 }) {
  return (
    <svg className="arc-art" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {ART[id] || ART.pets}
    </svg>
  );
}

// The Arcade's mark, beside its name.
export function ArcadeMark({ size = 28 }) {
  return (
    <svg className="arc-mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect x="4" y="28" width="40" height="14" rx="5" fill={A} />
      <path d="M24 28V16" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <circle cx="24" cy="12" r="7" fill={B} />
      <circle cx="13" cy="35" r="2.6" fill={COIN} />
      <circle cx="35" cy="35" r="2.6" fill={C} />
    </svg>
  );
}
