// Display names (3.12, functions/shared/displayNames.js):
// - what a display name may be (1 to 30 characters, trimmed, one line, no
//   hidden characters, emoji fine, not a teammate's real name);
// - setting, clearing, the daily limit, and team management clearing anyone's;
// - how a name shows ("Display (Real Name)", or the real name alone), the
//   map of everyone's (through renames), and @ matching by either name.
// Run: node scripts/test-display-names.mjs
import * as N from '../functions/shared/displayNames.js';

let failures = 0;
let passes = 0;
const check = (ok, label) => {
  if (ok) passes++;
  else {
    failures++;
    console.log('FAIL', label);
  }
};
const eq = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), `${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const ch = (hex) => String.fromCharCode(parseInt(hex, 16));

const TEAM = ['Asher Mosseri', 'Leonard Brandt', 'Grace Molina', 'Arjun Mehta'];
const H = 3600000;
const NOW = Date.parse('2026-12-11T21:00:00Z');

// ---- 1. What a display name may be ----
eq(N.cleanDisplay('  Captain Gears  ', { me: 'Asher Mosseri', others: TEAM }), { display: 'Captain Gears' }, 'trimmed');
eq(N.cleanDisplay('Gear   Head', { me: 'Asher Mosseri' }), { display: 'Gear Head' }, 'runs of spaces become one');
eq(N.cleanDisplay('🚀🤖 Bolt', { me: 'Asher Mosseri' }), { display: '🚀🤖 Bolt' }, 'emoji are fine');
eq(N.cleanDisplay('x'.repeat(30)).display?.length, 30, '30 characters is fine');
check(!!N.cleanDisplay('x'.repeat(31)).note, '31 is too long');
check(!!N.cleanDisplay('🚀'.repeat(30)).display, '30 emoji are 30 characters (not 60)');
check(!!N.cleanDisplay('🚀'.repeat(31)).note, '31 emoji are too many');
for (const [bad, what] of [
  ['', 'empty'],
  ['    ', 'only spaces'],
  ['two\nlines', 'a newline'],
  ['tab\there', 'a tab'],
  [`bell${ch('7')}`, 'a control character'],
  [`a${ch('2028')}b`, 'a line separator'],
  [`gnir${ch('202e')}ts`, 'a right-to-left override'],
  [`hid${ch('200f')}den`, 'a direction mark'],
  [`zw${ch('feff')}nbsp`, 'a byte order mark'],
  [`del${ch('7f')}`, 'DEL'],
  [null, 'not a string'],
  [42, 'a number'],
  [{ display: 'x' }, 'an object'],
])
  check(!!N.cleanDisplay(bad, { me: 'Asher Mosseri', others: TEAM }).note, `refused: ${what}`);
// Not a teammate's real name (any capitals, spaces, dots), but your own is fine.
check(!!N.cleanDisplay('leonard brandt', { me: 'Asher Mosseri', others: TEAM }).note, 'a teammate’s name is refused');
check(!!N.cleanDisplay('Leonard.Brandt', { me: 'Asher Mosseri', others: TEAM }).note, 'a teammate’s name with a dot is refused');
check(!!N.cleanDisplay('asher mosseri', { me: 'Asher Mosseri', others: TEAM }).display, 'your own name in other capitals is allowed');
check(!!N.cleanDisplay('Leonard', { me: 'Asher Mosseri', others: TEAM }).display, 'a first name alone is allowed');

// ---- 2. Set, clear, the daily limit ----
{
  const me = 'Leonard Brandt';
  let doc = null;
  const set = (display, t, extra = {}) => N.displayChange('set', { display }, { me, doc, others: TEAM, now: t, ...extra });
  const r1 = set('Leo 🛠️', NOW);
  eq([r1.ok, r1.display, r1.doc.name, r1.doc.display, r1.doc.log], [true, 'Leo 🛠️', me, 'Leo 🛠️', [NOW]], 'first set');
  doc = r1.doc;
  const same = set('  Leo 🛠️ ', NOW + 1000);
  eq([same.ok, same.same, same.doc], [true, true, null], 'the same name again: nothing changes, no change used');
  const r2 = set('Bolt', NOW + H);
  doc = r2.doc;
  eq(doc.log.length, 2, 'second change logged');
  const r3 = N.displayChange('clear', {}, { me, doc, others: TEAM, now: NOW + 2 * H });
  eq([r3.ok, r3.doc.display, r3.doc.log.length], [true, '', 3], 'clearing your own counts as a change');
  doc = r3.doc;
  const r4 = set('Again', NOW + 3 * H);
  eq(r4.note?.title, `You can change it ${N.DAILY_CHANGES} times a day.`, 'the fourth change in a day is refused');
  eq(N.changesLeft(doc, NOW + 3 * H), 0, 'none left');
  // A day after the first change, one is free again.
  const r5 = set('Again', NOW + 24 * H + 1);
  eq([r5.ok, r5.doc.log.length], [true, 3], 'a day later: the oldest has dropped off');
  eq(N.changesLeft(doc, NOW + 26 * H), 3, 'after a day with none, all three');
  // Clearing when there's nothing to clear is fine and changes nothing.
  eq(N.displayChange('clear', {}, { me, doc: null, now: NOW }), { ok: true, same: true, doc: null }, 'clear with none');
  eq(!!N.displayChange('rename', {}, { me, doc, now: NOW }).note, true, 'unknown action');
  // A bad name never uses up a change.
  const bad = N.displayChange('set', { display: 'a\nb' }, { me, doc: null, now: NOW });
  eq([!!bad.note, bad.doc], [true, undefined], 'bad name: refused, nothing saved');
  // Odd log values don't count.
  eq(N.recentChanges({ log: ['x', NaN, NOW - 25 * H, NOW - H, NOW + 99 * H] }, NOW), [NOW - H], 'only real times in the last day count');
}

// ---- 3. Team management clears anyone's; nobody else can touch another's ----
{
  const doc = { name: 'Arjun Mehta', display: 'Arjun the Great', at: NOW - H, by: 'Arjun Mehta', log: [NOW - H, NOW - 2 * H, NOW - 3 * H] };
  const notMine = N.displayChange('set', { display: 'Lol' }, { me: 'Leonard Brandt', target: 'Arjun Mehta', doc, now: NOW });
  eq(!!notMine.note, true, 'a teammate can’t set someone else’s');
  eq(!!N.displayChange('clear', {}, { me: 'Leonard Brandt', target: 'Arjun Mehta', doc, now: NOW }).note, true, 'or clear it');
  eq(!!N.displayChange('set', { display: 'Lol' }, { me: 'Asher Mosseri', target: 'Arjun Mehta', admin: true, doc, now: NOW }).note, true, 'team management can’t set someone else’s either');
  const c = N.displayChange('clear', {}, { me: 'Asher Mosseri', target: 'Arjun Mehta', admin: true, doc, now: NOW });
  eq([c.ok, c.doc.display, c.doc.clearedBy, c.doc.name, c.doc.log.length], [true, '', 'Asher Mosseri', 'Arjun Mehta', 3], 'team management clears it, even past their limit, without using one of theirs');
}

// ---- 4. How names show ----
eq(N.shownName('Asher Mosseri', 'Captain Gears'), 'Captain Gears (Asher Mosseri)', 'Display (Real Name)');
eq(N.shownName('Asher Mosseri', ''), 'Asher Mosseri', 'no display name');
eq(N.shownName('Asher Mosseri', undefined), 'Asher Mosseri', 'undefined');
eq(N.shownName('Asher Mosseri', ' asher  mosseri '), 'Asher Mosseri', 'the same as the real name: just the real name');

// 4.0: Appearance → Names (each viewer's own style).
eq(N.shownName('Sam Rivera', 'robot sam', { first: 'real' }), 'Sam Rivera (robot sam)', 'real name first, display name in brackets');
eq(N.shownName('Sam Rivera', 'robot sam', { first: 'display', other: false }), 'robot sam', 'display name only');
eq(N.shownName('Sam Rivera', 'robot sam', { first: 'real', other: false }), 'Sam Rivera', 'real name only');
eq(N.shownName('Sam Rivera', '', { first: 'display', other: false }), 'Sam Rivera', 'no display name: the real name, whatever the style');
eq(N.shownName('Sam Rivera', 'robot sam', { first: 'nonsense', other: 'yes' }), 'robot sam (Sam Rivera)', 'a bad saved style falls back to the default');
eq(JSON.stringify(N.nameParts('Sam Rivera', 'robot sam', { first: 'real' })), JSON.stringify({ main: 'Sam Rivera', sub: 'robot sam', mainIsDisplay: false }), 'nameParts, real first');
eq(JSON.stringify(N.cleanNameStyle(null)), JSON.stringify(N.NAME_STYLE), 'no saved style: the default');
{
  const rename = (n) => ({ 'Mathew Hart': 'Lucas Hart' })[n] || n;
  const m = N.displayMap(
    [
      { name: 'Asher Mosseri', display: 'Captain Gears', at: 5 },
      { name: 'Mathew Hart', display: 'Old Display', at: 1 },
      { name: 'Lucas Hart', display: 'Matty', at: 9 },
      { name: 'Grace Molina', display: '', at: 3 },
      { name: 'Arjun Mehta', display: 'arjun mehta', at: 3 },
      { name: 'Leonard Brandt', display: 42, at: 3 },
      { display: 'nobody' },
    ],
    rename,
  );
  eq([...m.entries()], [['Asher Mosseri', 'Captain Gears'], ['Lucas Hart', 'Matty']], 'the map: current names, the newest of a rename, empty and same-as-real left out');
  const m2 = N.displayMap([{ name: 'Lucas Hart', display: 'Matty', at: 1 }, { name: 'Mathew Hart', display: 'Newer', at: 9 }], rename);
  eq(m2.get('Lucas Hart'), 'Newer', 'a newer doc under an old name wins');
  const m3 = N.displayMap([{ name: 'Lucas Hart', display: 'Matty', at: 1 }, { name: 'Mathew Hart', display: '', at: 9 }], rename);
  eq(m3.has('Lucas Hart'), false, 'a newer clear wins');
}

// ---- 5. @ matching: real name or display name; what goes in stays the real name ----
check(N.nameMatches('ash', 'Asher Mosseri', 'Captain Gears'), '@ash finds Asher');
check(N.nameMatches('mos', 'Asher Mosseri', ''), '@mos finds Asher by last name');
check(N.nameMatches('capt', 'Asher Mosseri', 'Captain Gears'), '@capt finds Asher by display name');
check(N.nameMatches('gea', 'Asher Mosseri', 'Captain Gears'), '@gea finds the second word of the display name');
check(!N.nameMatches('leo', 'Asher Mosseri', 'Captain Gears'), '@leo doesn’t');
check(N.nameMatches('', 'Asher Mosseri'), 'nothing typed matches everyone');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
