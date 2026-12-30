// How Jackson coin amounts are written, everywhere in the app. One of three
// styles, picked per device in Appearance → Coin numbers:
//   commas (the default)  1,234,567
//   plain                 1234567
//   short                 1.2m   (999 · 1k · 1.1k · 82.2k · 2.3m · 1.5b · 2t
//                                · 11Qa · 3Qi)
// Coins go up to a googol (3.1.5), and before 4.0 people do have that many.
// Commas and plain write every digit below a trillion, then words people know
// (2.8 trillion, 11 quadrillion, 3 quintillion); from 1e21 every style says
// how many zeros ("2.8 with 77 zeros"; never 2.8e77 or 280Qavg), and a googol
// or more is "1 googol" (functions/shared/coinText.js, the server's too). A
// small tile that can't fit that says "77 zeros" (tinyCoins). Past 2^53 (about
// 9 quadrillion) numbers are approximate, so the note under a confirm says
// "About …" instead of "Exactly …".
// Short is for showing only: confirm dialogs (refunds, Send, loans, paying,
// coin requests) show the number in the person's style with the exact number
// (commas) on a line under it when the style hides it (withExact), and hovers show
// the exact number (coinTitle, exactCoins).
// Negative amounts use the app's minus sign (−, U+2212), never a hyphen.
// No React here, so scripts/test-coin-format.mjs can run it in Node; the hook
// and the <CoinNum> component are in components/CoinNum.jsx.

import { GOOGOL, WORDS_FROM, ZEROS_FROM, bigText, zerosOf } from '../functions/shared/coinText.js';

export const COIN_STYLES = [
  ['commas', '1,234', 'With commas'],
  ['plain', '1234', 'No commas'],
  ['short', '1.2k', 'Short'],
];
const IDS = COIN_STYLES.map(([id]) => id);
export const MINUS = '−';
// Whole numbers are exact up to here (2^53); past it, approximate.
const EXACT_LIMIT = 2 ** 53;

// Whole coins (amounts are whole; animations pass in-between numbers).
const whole = (n) => Math.round(Math.abs(Number(n) || 0));
const commas = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const digits = (v, withCommas) => (v >= WORDS_FROM ? bigText(v) : withCommas ? commas(v) : String(v));

const UNITS = [
  [1e3, 'k'],
  [1e6, 'm'],
  [1e9, 'b'],
  [1e12, 't'],
  [1e15, 'Qa'],
  [1e18, 'Qi'],
];
// One decimal, rounded to nearest, without a trailing ".0". Rounding that
// reaches 1000 of a unit moves up a unit: 999,950 is "1m", never "1000k".
function short(v) {
  if (v < 1000) return String(v);
  if (v >= ZEROS_FROM) return bigText(v);
  let i = UNITS.length - 1;
  while (i > 0 && v < UNITS[i][0]) i--;
  // Tenths of the unit, from whole numbers so 1,050 rounds up to 1.1k.
  let tenths = Math.round(v / (UNITS[i][0] / 10));
  if (tenths >= 10000) {
    if (i === UNITS.length - 1) return bigText(ZEROS_FROM);
    i++;
    tenths = Math.round(v / (UNITS[i][0] / 10));
  }
  return `${tenths % 10 ? (tenths / 10).toFixed(1) : tenths / 10}${UNITS[i][1]}`;
}

// The number alone, in a style. Negative numbers keep their sign (−1.2k).
export function formatCoins(n, style = 'commas') {
  const v = whole(n);
  const body = style === 'short' ? short(v) : digits(v, style !== 'plain');
  return Number(n) < 0 && v !== 0 ? `${MINUS}${body}` : body;
}

// For a small tile or a narrow column: Short, and from 1e21 only the zeros
// ("77 zeros"). Its title has the rest (coinTitle's third value).
export function tinyCoins(n) {
  const v = whole(n);
  if (v >= GOOGOL) return formatCoins(n);
  if (v < 999.95e18) return formatCoins(n, 'short');
  const { zeros } = zerosOf(v);
  return zeros >= 100 ? formatCoins(n) : `${Number(n) < 0 ? MINUS : ''}${zeros} zeros`;
}

// With its sign for history lines: +1,234 · −1,234 · 0.
export function signedCoins(n, style = 'commas') {
  const v = whole(n);
  if (!v) return '0';
  return `${Number(n) > 0 ? '+' : MINUS}${formatCoins(v, style)}`;
}

// The exact amount with commas, whatever the style (confirm dialogs, hover):
// every digit below 1e21, and more of the number from there up.
export const exactCoins = (n) => {
  const v = whole(n);
  return `${Number(n) < 0 && v ? MINUS : ''}${v >= ZEROS_FROM ? bigText(v, 5) : commas(v)}`;
};

// The exact number for a hover/long-press title, only when what's shown hides
// it. shown: the text on the screen, when it isn't the style's own.
// Past 2^53 it says "About …" (the number is approximate).
export function coinTitle(n, style, shown = formatCoins(n, style)) {
  const exact = exactCoins(n);
  if (shown.replace(/,/g, '') === exact.replace(/,/g, '') || whole(n) >= GOOGOL) return undefined;
  return whole(n) >= EXACT_LIMIT ? `About ${exact}` : exact;
}

// A coin history line's label with its amount in a style. Labels are saved
// with the plain number ("Slots: lost 12345", "Won the lottery (1500 coins)")
// and stay that way (they are part of each line's key for reversing), so the
// known coin amounts in them are rewritten only when shown. Other numbers in
// a label (hours, streaks, names, notes) are left alone. From 1e21 the saved
// number is JavaScript's own scientific text ("won 2.5e+40").
const LABEL_NUM = '(\\d+(?:\\.\\d+)?e\\+?\\d+|\\d{4,})';
const LABEL_COINS = new RegExp(
  `(: won |: lost |, lost |\\(won |\\(lost |Heist: got away with |Prize wheel: \\+|^Gave |^Balance set to |Won the lottery \\()${LABEL_NUM}(?=$|\\)| coins\\)| each to | \\(capped)|^(Bet held: .+ )${LABEL_NUM}(?= \\(playing\\)$)`,
  'g',
);
export function coinLabel(label, style = 'commas') {
  return String(label ?? '').replace(LABEL_COINS, (m, a, n, b, n2) => (a ? a + formatCoins(n, style) : b + formatCoins(n2, style)));
}

// ---------- the setting (this device, localStorage "coin-format") ----------

const KEY = 'coin-format';
// With commas by default since the coin reset (balances are 1,000,000 at
// most again, so every digit reads fine); Short is still there to pick.
export const DEFAULT_STYLE = 'commas';
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return IDS.includes(v) ? v : DEFAULT_STYLE;
  } catch {
    return DEFAULT_STYLE;
  }
};
let current = typeof localStorage === 'undefined' ? DEFAULT_STYLE : read();
const listeners = new Set();
const emit = () => listeners.forEach((f) => f());

export const getCoinStyle = () => current;
export function setCoinStyle(style) {
  if (!IDS.includes(style) || style === current) return;
  current = style;
  try {
    localStorage.setItem(KEY, JSON.stringify(style));
  } catch {
    /* storage unavailable: still changes for this visit */
  }
  emit();
}
export function subscribeCoinStyle(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}
// Another tab on this device changed it.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const next = read();
    if (next !== current) {
      current = next;
      emit();
    }
  });

// For text built outside React components (toasts, card lines): the number
// in this device's style right now.
export const coinStyled = (n) => formatCoins(n, current);
// Confirm dialogs show the number in this device's style; when that hides
// digits (Short, or a trillion and up), the exact amount goes on a line under it so nobody misreads 135.9b for 13.59b.
// Past 2^53 (about 9 quadrillion) it can't be exact: "About 11,000,000,000,000,000 coins."
export const exactNote = (n) => {
  const a = Math.abs(Number(n) || 0);
  const t = coinTitle(a, current);
  return !t ? '' : `${t.startsWith('About') ? t : `Exactly ${t}`} coins.`;
};
export const withExact = (text, n) => {
  const e = exactNote(n);
  return e ? `${text}\n${e}` : text;
};
