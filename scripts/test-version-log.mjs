// The version log's layout (src/versionGroups.js): which version is on top, its
// biggest changes, and the older ones by 3.x, 2.x and 1.x. Also that the real
// log fits it. Run: node scripts/test-version-log.mjs
import { bigChanges, logLayout } from '../src/versionGroups.js';
import { CHANGELOG } from '../src/changelog.js';
import { visibleLog } from '../src/versionGate.js';
import { readFileSync } from 'node:fs';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const v = (version, extra = {}) => ({ version, date: '2026-12-01', title: `T${version}`, items: ['one', 'two'], ...extra });
const shape = (l) => ({ top: l.top?.version, rest: l.rest.map((x) => x.version), groups: l.groups.map((g) => [g.id, g.versions.length]) });

// ---------- groups ----------
const tour = [{ id: 'a', icon: '🅰️', title: 'A', text: 'About a.' }];
eq(shape(logLayout([v('4.0.0', { tour }), v('3.12.0'), v('3.0'), v('2.75'), v('1.0')])), { top: '4.0.0', rest: [], groups: [['3.x', 2], ['2.x', 1], ['1.x', 1]] }, 'the newest on top, the rest by first number');
eq(shape(logLayout([v('4.0.2'), v('4.0.1'), v('4.0.0', { tour }), v('3.12.0')])), { top: '4.0.0', rest: ['4.0.2', '4.0.1'], groups: [['3.x', 1]] }, 'small fixes after 4.0 don’t push it off the top');
eq(shape(logLayout([v('4.1.0', { tour }), v('4.0.0', { tour }), v('3.12.0')])), { top: '4.1.0', rest: ['4.0.0'], groups: [['3.x', 1]] }, 'the next big one takes its place');
eq(shape(logLayout([v('4.0.1'), v('4.0.0'), v('3.1')])), { top: '4.0.1', rest: ['4.0.0'], groups: [['3.x', 1]] }, 'none with a tour: the newest');
eq(shape(logLayout([v('5.0.0'), v('4.0.0', { tour })])), { top: '5.0.0', rest: [], groups: [['4.x', 1]] }, 'an older first number is never on top');
eq(shape(logLayout([])), { rest: [], groups: [] }, 'an empty log');
eq(logLayout([v('12.1'), v('3.0'), v('10.0')]).groups.map((g) => g.id), ['3.x', '10.x'], 'whole numbers, in the log’s order');

// ---------- the biggest changes ----------
const stops = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, icon: '•', title: id.toUpperCase(), text: `About ${id}.` }));
eq(bigChanges(v('9.0', { tour: stops, big: ['c', 'nope', 'a'] })).map((x) => x.title), ['C', 'A'], 'named in the log: those, in that order, unknown ones skipped');
eq(bigChanges(v('9.0', { big: [{ icon: '🎉', title: 'Party', text: 'It’s on.' }] })), [{ icon: '🎉', title: 'Party', text: 'It’s on.' }], 'or written out');
eq(bigChanges(v('9.0', { tour: stops })).map((x) => x.title), ['A', 'B', 'C', 'D', 'E'], 'not named: the first five stops');
eq(bigChanges(v('9.0')), [], 'no tour and none named: none (the list shows instead)');

// ---------- the real log ----------
const real = logLayout(visibleLog(CHANGELOG, true));
eq(real.top.version.split('.')[0], '4', 'the real log: 4.0 on top');
eq(bigChanges(CHANGELOG.find((x) => x.version === '4.0.0')).length, 5, 'with five changes');
eq(bigChanges(CHANGELOG.find((x) => x.version === '4.0.0')).some((x) => /season/i.test(x.title + x.text)), false, 'and not the coin season');
eq(real.groups.map((g) => g.id), ['3.x', '2.x', '1.x'], 'then 3.x, 2.x and 1.x');
eq(1 + real.rest.length + real.groups.reduce((n, g) => n + g.versions.length, 0), CHANGELOG.length, 'nothing is lost');
eq(JSON.stringify(logLayout(visibleLog(CHANGELOG, false))).includes('"4.0.0"'), false, 'before launch: no 4.0 anywhere');
const src = readFileSync(new URL('../src/components/VersionLog.jsx', import.meta.url), 'utf8');
eq(/\{!grouped && \(\s*<button[^{]*onClick=\{[^\n]*\n\s*\{all \? 'Collapse all' : 'Expand all'\}/.test(src), true, 'Expand all only before 4.0, as it was');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
