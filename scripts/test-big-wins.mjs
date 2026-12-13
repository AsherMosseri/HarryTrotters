// Big casino wins said out loud (functions/shared/coins.js bigWinLine): at
// least 5× the bet and 100 coins, once an hour per person. The server
// (functions/index.js bigWin) and demo mode share it.
// Run: node scripts/test-big-wins.mjs
import { BIG_WIN, bigWinLine } from '../functions/shared/coins.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const NOW = Date.UTC(2026, 11, 10, 17);
const H = 60 * 60 * 1000;

eq(bigWinLine('Leonard Hayes', 'Crash', 25, 175, 0, NOW), '🎉 Leonard hit 8× on Crash', '8× and 175 coins: posted, first name only');
eq(bigWinLine('Leonard Hayes', 'Slots', 20, 80, 0, NOW), '', '5× but only 80 coins: quiet');
eq(bigWinLine('Leonard Hayes', 'Slots', 100, 300, 0, NOW), '', '4× and 300 coins: quiet');
eq(bigWinLine('Leonard Hayes', 'Mines', 40, 160, 0, NOW), '🎉 Leonard hit 5× on Mines', 'exactly 5× and 160: posted');
eq(bigWinLine('Leonard Hayes', 'Mines', 40, 196, 0, NOW), '🎉 Leonard hit 5.9× on Mines', 'under 10×: one decimal, rounded down');
eq(bigWinLine('Leonard Hayes', 'Crash', 10, 1190, 0, NOW), '🎉 Leonard hit 120× on Crash', '10× and up: whole number');
eq(bigWinLine('Leonard Hayes', 'Crash', 25, 175, NOW - 30 * 60 * 1000, NOW), '', 'another big win within the hour: quiet');
eq(bigWinLine('Leonard Hayes', 'Crash', 25, 175, NOW - H, NOW), '🎉 Leonard hit 8× on Crash', 'an hour later: posted again');
eq(bigWinLine('Leonard Hayes', 'Crash', 0, 500, 0, NOW), '', 'no bet: quiet');
eq(bigWinLine('Leonard Hayes', 'Crash', 50, -50, 0, NOW), '', 'a loss: quiet');
eq(BIG_WIN.times === 5 && BIG_WIN.min === 100 && BIG_WIN.gapMs === H, true, 'limits: 5×, 100 coins, an hour');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
