// A Jackson coin amount in text the server writes (notifications, notes,
// loan lines): with commas, like the app's default (1,234,567). The app's
// own Coin numbers setting (src/coinFormat.js) only changes what it draws.
// Anything that isn't a number is written as it was.
// Coins go up to a googol (3.1.5). Nobody can read 98 digits, or "1e98", in a
// leaderboard, so from a trillion up it's words people know ("2.8 trillion",
// "11 quadrillion"), and from 1e21 how many zeros it has ("2.8 with 77
// zeros"): more zeros is more coins. A googol or more is "1 googol".
export const GOOGOL = 1e100;
export const WORDS_FROM = 1e12;
export const ZEROS_FROM = 1e21;
const WORDS = [
  [1e12, 'trillion'],
  [1e15, 'quadrillion'],
  [1e18, 'quintillion'],
];

// { lead, zeros } of a number from 1e21 up: 2.8 and 77. places: how many
// decimals the 2.8 may have (one; more for an exact amount).
export function zerosOf(v, places = 1) {
  if (v >= GOOGOL) return { lead: '1', zeros: 100 };
  // toExponential rounds 9.96e40 up to "1.0e+41" itself.
  const [m, e] = v.toExponential(places).split('e');
  return { lead: String(Number(m)), zeros: Number(e) };
}
const zerosText = (v, places) => {
  const { lead, zeros } = zerosOf(v, places);
  return zeros >= 100 ? '1 googol' : `${lead} with ${zeros} zeros`;
};

// A big number (a trillion or more) in words.
export function bigText(v, places = 1) {
  if (v >= ZEROS_FROM) return zerosText(v, places);
  let i = WORDS.length - 1;
  while (i > 0 && v < WORDS[i][0]) i--;
  let tenths = Math.round(v / (WORDS[i][0] / 10));
  // Rounding that reaches 1000 of a word moves up to the next one.
  if (tenths >= 10000) {
    if (++i === WORDS.length) return zerosText(ZEROS_FROM, places);
    tenths = 10;
  }
  return `${tenths / 10} ${WORDS[i][1]}`;
}

// other: another amount in the same line ("That's 2 trillion coins. You have 2
// trillion."): when they'd read the same but aren't, as many digits as it
// takes to tell them apart.
export const coinsText = (n, other) => {
  if (typeof n !== 'number' || !Number.isFinite(n)) return String(n);
  const v = Math.abs(n);
  if (v < WORDS_FROM) return n.toLocaleString('en-US');
  let text = bigText(v);
  if (typeof other === 'number' && Number.isFinite(other) && other !== n && bigText(Math.abs(other)) === text) {
    if (v < ZEROS_FROM) return n.toLocaleString('en-US');
    for (let places = 2; places <= 15; places++) {
      text = zerosText(v, places);
      if (text !== zerosText(Math.abs(other), places)) break;
    }
  }
  return `${n < 0 ? '-' : ''}${text}`;
};
