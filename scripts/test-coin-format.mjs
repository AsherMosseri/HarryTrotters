// The Jackson coin number formatter (src/coinFormat.js): commas, no commas,
// and short (1k, 1.1k, 82.2k, 2.3m, 1.5b), signs, rounding, and the exact
// hover text. Up to a googol: words, then how many zeros (never 1e98).
// Run: node scripts/test-coin-format.mjs
import { DEFAULT_STYLE, coinLabel, coinStyled, coinTitle, exactCoins, exactNote, formatCoins, getCoinStyle, setCoinStyle, signedCoins, tinyCoins } from '../src/coinFormat.js';
import { coinsText } from '../functions/shared/coinText.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  if (got === want) passes++;
  else {
    failures++;
    console.log('FAIL', `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

eq([formatCoins(Infinity), tinyCoins(Infinity), formatCoins(Infinity, 'short')].join('|'), '1 googol|1 googol|1 googol', 'a broken amount never says NaN');

// [n, commas, plain, short]
const CASES = [
  [0, '0', '0', '0'],
  [7, '7', '7', '7'],
  [999, '999', '999', '999'],
  [1000, '1,000', '1000', '1k'],
  [1049, '1,049', '1049', '1k'],
  [1050, '1,050', '1050', '1.1k'],
  [1100, '1,100', '1100', '1.1k'],
  [9999, '9,999', '9999', '10k'],
  [12345, '12,345', '12345', '12.3k'],
  [82200, '82,200', '82200', '82.2k'],
  [99950, '99,950', '99950', '100k'],
  [99949, '99,949', '99949', '99.9k'],
  [429149, '429,149', '429149', '429.1k'],
  [999949, '999,949', '999949', '999.9k'],
  [999950, '999,950', '999950', '1m'],
  [999999, '999,999', '999999', '1m'],
  [1e6, '1,000,000', '1000000', '1m'],
  [1234567, '1,234,567', '1234567', '1.2m'],
  [2300000, '2,300,000', '2300000', '2.3m'],
  [999950000, '999,950,000', '999950000', '1b'],
  [1e9, '1,000,000,000', '1000000000', '1b'],
  [1.5e9, '1,500,000,000', '1500000000', '1.5b'],
  // Negatives keep their sign, with the app's minus (U+2212).
  [-1, '−1', '−1', '−1'],
  [-999, '−999', '−999', '−999'],
  [-1234, '−1,234', '−1234', '−1.2k'],
  [-1050, '−1,050', '−1050', '−1.1k'],
  [-999950, '−999,950', '−999950', '−1m'],
  [-1234567, '−1,234,567', '−1234567', '−1.2m'],
  // Non-integers round to whole coins (count-up frames pass these).
  [0.4, '0', '0', '0'],
  [-0.4, '0', '0', '0'],
  [999.4, '999', '999', '999'],
  [999.6, '1,000', '1000', '1k'],
  [1234.5, '1,235', '1235', '1.2k'],
  [1049.6, '1,050', '1050', '1.1k'],
  [-1049.6, '−1,050', '−1050', '−1.1k'],
  // Not a number: shows 0.
  [undefined, '0', '0', '0'],
  [null, '0', '0', '0'],
  [NaN, '0', '0', '0'],
  ['1234', '1,234', '1234', '1.2k'],
];
for (const [n, c, p, s] of CASES) {
  eq(formatCoins(n), c, `default style is commas (${n})`);
  eq(formatCoins(n, 'commas'), c, `commas ${n}`);
  eq(formatCoins(n, 'plain'), p, `plain ${n}`);
  eq(formatCoins(n, 'short'), s, `short ${n}`);
  eq(exactCoins(n), c, `exact ${n}`);
  // Never "1000k" or "1000m".
  if (/^−?1000[kmb]$/.test(formatCoins(n, 'short'))) eq(formatCoins(n, 'short'), 'not 1000x', `short ${n} rolls over`);
}
// No hyphen-minus anywhere.
for (let n = -2e6; n <= 2e6; n += 7919)
  for (const st of ['commas', 'plain', 'short']) if (formatCoins(n, st).includes('-')) eq(formatCoins(n, st), 'no hyphen', `${st} ${n}`);
// Short never shows 1000 of a unit, and always one decimal at most.
for (let n = 990000; n <= 1010000; n += 1) {
  const s = formatCoins(n, 'short');
  if (!/^\d{1,3}(\.\d)?[km]$/.test(s) || s.startsWith('1000')) {
    eq(s, 'well formed', `short ${n}`);
    break;
  }
}

// Signed (history lines).
eq(signedCoins(0), '0', 'signed 0');
eq(signedCoins(5), '+5', 'signed +5');
eq(signedCoins(429149), '+429,149', 'signed +429,149');
eq(signedCoins(-429149), '−429,149', 'signed −429,149');
eq(signedCoins(-429149, 'plain'), '−429149', 'signed plain');
eq(signedCoins(429149, 'short'), '+429.1k', 'signed short +');
eq(signedCoins(-1234567, 'short'), '−1.2m', 'signed short −');
eq(signedCoins(0.2, 'short'), '0', 'signed rounds to 0');

// The hover text: only in short, and only when short hides something.
eq(coinTitle(1234567, 'commas'), undefined, 'no title with commas');
eq(coinTitle(1234567, 'plain'), undefined, 'no title with no commas');
eq(coinTitle(1234567, 'short'), '1,234,567', 'title with short');
eq(coinTitle(-1234, 'short'), '−1,234', 'negative title');
eq(coinTitle(999, 'short'), undefined, 'no title when short is exact');
eq(coinTitle(1000, 'short'), '1,000', 'title for 1k');

// History labels: the coin amounts saved in them, shown in a style.
const LABELS = [
  ['Slots: lost 12345', 'Slots: lost 12,345', 'Slots: lost 12.3k'],
  ['Slots: won 999', 'Slots: won 999', 'Slots: won 999'],
  ['Crash: won 1050', 'Crash: won 1,050', 'Crash: won 1.1k'],
  ['Challenge: beat Leonard (won 2500)', 'Challenge: beat Leonard (won 2,500)', 'Challenge: beat Leonard (won 2.5k)'],
  ['Heist: got away with 4000', 'Heist: got away with 4,000', 'Heist: got away with 4k'],
  ['Heist: caught (lost 1500)', 'Heist: caught (lost 1,500)', 'Heist: caught (lost 1.5k)'],
  ['Won the lottery (1234567 coins)', 'Won the lottery (1,234,567 coins)', 'Won the lottery (1.2m coins)'],
  ['Prize wheel: +1000', 'Prize wheel: +1,000', 'Prize wheel: +1k'],
  ['Gave 1500 each to Programming (4 people)', 'Gave 1,500 each to Programming (4 people)', 'Gave 1.5k each to Programming (4 people)'],
  ['Bet held: Slots 12345 (playing)', 'Bet held: Slots 12,345 (playing)', 'Bet held: Slots 12.3k (playing)'],
  ['Slots: card deleted, lost 20000', 'Slots: card deleted, lost 20,000', 'Slots: card deleted, lost 20k'],
  ['Balance set to 50000', 'Balance set to 50,000', 'Balance set to 50k'],
  // Not coins: left alone.
  ['8 h at the lab', '8 h at the lab', '8 h at the lab'],
  ['Streak: 1000 school days in a row', 'Streak: 1000 school days in a row', 'Streak: 1000 school days in a row'],
  ['From Leonard: “FTC 32313 rules, won 12345 times”', 'From Leonard: “FTC 32313 rules, won 12345 times”', 'From Leonard: “FTC 32313 rules, won 12345 times”'],
  ['Market: Pizza for 2025', 'Market: Pizza for 2025', 'Market: Pizza for 2025'],
  ['Type race: 1st of 3', 'Type race: 1st of 3', 'Type race: 1st of 3'],
];
for (const [raw, c, s] of LABELS) {
  eq(coinLabel(raw), c, `label commas “${raw}”`);
  eq(coinLabel(raw, 'plain'), raw, `label plain “${raw}”`);
  eq(coinLabel(raw, 'short'), s, `label short “${raw}”`);
}
eq(coinLabel(undefined), '', 'label of nothing');

// Up to a googol (3.1.5). From a trillion, words people know (trillion,
// quadrillion, quintillion); from 1e21, how many zeros it has: never "1e98"
// (nobody can read that in a leaderboard). Short: 2.8t, 2.8Qa, 2.8Qi, then the zeros.
const BIG = [
  // [n, commas and plain, short, tiny (a small tile)]
  [2.8e12, '2.8 trillion', '2.8t', '2.8t'],
  [1e12, '1 trillion', '1t', '1t'],
  [999950e9, '1 quadrillion', '1Qa', '1Qa'],
  [1.1e16, '11 quadrillion', '11Qa', '11Qa'],
  [999949e12, '999.9 quadrillion', '999.9Qa', '999.9Qa'],
  [999950e12, '1 quintillion', '1Qi', '1Qi'],
  [3e18, '3 quintillion', '3Qi', '3Qi'],
  [999.96e18, '1 with 21 zeros', '1 with 21 zeros', '21 zeros'],
  [1e21, '1 with 21 zeros', '1 with 21 zeros', '21 zeros'],
  [2.5e24, '2.5 with 24 zeros', '2.5 with 24 zeros', '24 zeros'],
  [9.96e40, '1 with 41 zeros', '1 with 41 zeros', '41 zeros'],
  [2.8e77, '2.8 with 77 zeros', '2.8 with 77 zeros', '77 zeros'],
  [1e98, '1 with 98 zeros', '1 with 98 zeros', '98 zeros'],
  [9.99e99, '1 googol', '1 googol', '1 googol'],
  [1e100, '1 googol', '1 googol', '1 googol'],
  [2e100, '1 googol', '1 googol', '1 googol'],
  [-1.1e16, '−11 quadrillion', '−11Qa', '−11Qa'],
  [-3e45, '−3 with 45 zeros', '−3 with 45 zeros', '−45 zeros'],
];
for (const [n, c, sh, tiny] of BIG) {
  eq(formatCoins(n, 'commas'), c, `commas ${n}`);
  eq(formatCoins(n, 'plain'), c, `plain ${n}`);
  eq(formatCoins(n, 'short'), sh, `short ${n}`);
  eq(tinyCoins(n), tiny, `tiny ${n}`);
  eq(coinsText(n), c.replace('−', '-'), `the server writes it the same: ${n}`);
}
// Every digit is still there right under a trillion.
eq(formatCoins(999999999999), '999,999,999,999', 'just under a trillion: every digit');
eq(coinsText(999999999999), '999,999,999,999', 'the server too');
// Never "1000" of anything, never scientific, and always short enough for a
// narrow row; a tile's version fits 10 characters.
const rank = (t) => {
  const [, lead, word, zeros] = t.match(/^([\d.,]+)(?: (googol|trillion|quadrillion|quintillion|with (\d+) zeros))?$/) || [];
  const e = word === 'googol' ? 100 : zeros ? Number(zeros) : { trillion: 12, quadrillion: 15, quintillion: 18 }[word] || 0;
  return Number(lead?.replace(/,/g, '')) * 10 ** e;
};
let before = 0;
for (let e = 9; e <= 100; e++)
  for (const m of [1, 1.04, 1.26, 2.8, 9.94, 9.96, 9.99]) {
    const t = formatCoins(m * 10 ** e);
    if (/e\+?\d|^1000/.test(t) || (e >= 12 && t.length > 17)) eq(t, 'readable', `${m}e${e}`);
    if (tinyCoins(m * 10 ** e).length > 13 || (e >= 12 && tinyCoins(m * 10 ** e).length > 9)) eq(tinyCoins(m * 10 ** e), 'tiny', `${m}e${e}`);
    // What it says never goes down as the number goes up: the order still reads right.
    if (!(rank(t) >= before)) eq(t, `at least ${before}`, `order at ${m}e${e}`);
    before = rank(t);
  }
// The exact amount (a tap or a hover, and the line under a confirm).
eq(exactCoins(2812345678901), '2,812,345,678,901', 'exact: every digit');
eq(exactCoins(2.84512e77), '2.84512 with 77 zeros', 'exact past 1e21: more of the number');
eq(coinTitle(2812345678901, 'commas'), '2,812,345,678,901', 'words hide digits: the title has them');
eq(coinTitle(2.84512e77, 'commas'), 'About 2.84512 with 77 zeros', 'and past 1e21');
eq(coinTitle(1e98, 'commas'), undefined, 'nothing hidden: no title');
eq(coinTitle(1e98, 'commas', tinyCoins(1e98)), 'About 1 with 98 zeros', 'a tile shows only the zeros: its title has the rest');
eq(coinTitle(1.1e16, 'short'), 'About 11,000,000,000,000,000', 'title past 2^53 says About');
eq(coinTitle(1e15, 'short'), '1,000,000,000,000,000', 'title below 2^53 is exact');
eq(coinTitle(1e100, 'short'), undefined, 'no title when short is all there is');
eq(signedCoins(2.5e40, 'short'), '+2.5 with 40 zeros', 'signed 2.5e40');
eq(signedCoins(-1.1e16, 'commas'), '−11 quadrillion', 'signed −1.1e16');
eq(coinLabel('Slots: won 11000000000000000', 'short'), 'Slots: won 11Qa', 'label 1.1e16');
eq(coinLabel('Coin flip: won 2.5e+40 (capped at a googol)'), 'Coin flip: won 2.5 with 40 zeros (capped at a googol)', 'label 2.5e+40, capped');
eq(coinLabel('Gave 1e+21 each to @Programming (4 people)', 'commas'), 'Gave 1 with 21 zeros each to @Programming (4 people)', 'label 1e+21 each');
eq(coinLabel('Bet held: Mines 3e+45 (playing)', 'short'), 'Bet held: Mines 3 with 45 zeros (playing)', 'label held 3e+45');
eq(coinLabel('Balance set to 2.5e40'), 'Balance set to 2.5 with 40 zeros', 'a label from before');
eq(coinsText(1234), '1,234', 'server text 1,234');
// The default since the coin reset: with commas (Node has no localStorage).
eq(DEFAULT_STYLE, 'commas', 'the default style is commas');
eq(getCoinStyle(), 'commas', 'no setting saved: commas');
eq(exactNote(1.1e11), '', 'no exact note with commas (every digit is shown)');
eq(exactNote(2812345678901), 'Exactly 2,812,345,678,901 coins.', 'but words get one');
// The line under a confirm with Short picked.
setCoinStyle('short');
eq(exactNote(1.1e16), 'About 11,000,000,000,000,000 coins.', 'exact note past 2^53 says About');
eq(exactNote(1e15), 'Exactly 1,000,000,000,000,000 coins.', 'exact note below 2^53');
eq(exactNote(3e21), '', 'nothing more to say under 3 with 21 zeros');
eq(exactNote(2.512e40), 'About 2.512 with 40 zeros coins.', 'more of the number under 2.5 with 40 zeros');

// coinStyled follows the person's Coin numbers setting (cards, tournaments,
// the coin season card, pet food prices all use it).
setCoinStyle('commas');
eq(coinStyled(1234567), '1,234,567', 'coinStyled with commas');
setCoinStyle('plain');
eq(coinStyled(1234567), '1234567', 'coinStyled with no commas');
setCoinStyle('short');
eq(coinStyled(1234567), '1.2m', 'coinStyled short');
eq(coinStyled(3e45), '3 with 45 zeros', 'coinStyled short: a huge pot');
setCoinStyle('commas');
eq(coinStyled(3e45), '3 with 45 zeros', 'coinStyled commas: never 46 digits, never 3e45');

// No coin amount on screen skips the formatter: these places once printed raw
// numbers or toLocaleString (screens audit #11).
{
  const { readFileSync } = await import('node:fs');
  const src = (f) => readFileSync(new URL(`../src/components/${f}`, import.meta.url), 'utf8');
  const RAW = [
    ['chat/Tourney.jsx', [/Entry \{t\.fee\}/, /Pot <b>\{t\.pot\}/, /\$\{t\.fee\} back/, /Sign up \(\$\{t\.fee\}/, /\$\{t\.pot\} coin pot/]],
    ['chat/Empire.jsx', [/Join \(\$\{g\.bet\}/]],
    ['PetItems.jsx', [/costs \$\{it\.price\}/]],
    ['CoinSeason.jsx', [/\{season\.start\}/, /\$\{season\.start\}/, /toLocaleString/]],
    ['games/FunGame.jsx', [/`\$\{n\} coin/]],
    ['chat/CardActions.jsx', [/toLocaleString/]],
    ['chat/Casino.jsx', [/won \$\{\(last\.won \?\? last\.pot\)\.toLocaleString/]],
  ];
  for (const [file, pats] of RAW) for (const re of pats) eq(re.test(src(file)), false, `${file}: no raw coins (${re.source})`);
}

console.log(failures ? `${failures} FAILED, ${passes} passed` : `ALL PASSED (${passes})`);
process.exit(failures ? 1 : 0);
