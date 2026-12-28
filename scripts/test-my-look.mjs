// The look has one owner (src/myLook.js): every change someone makes is their
// newest pick, a shared iPad never gives one person's look to another, a new
// device gets it back (the part that needs 4.0 once 4.0 is on), and closing
// the app in the middle of Pick your look loses nothing.
// Run: node scripts/test-my-look.mjs
import * as L from '../src/myLook.js';
import { deviceSeen, mergeSeen, seenPatch } from '../src/seen.js';
import { pickerDue } from '../functions/shared/winter.js';
import { makeRenamer } from '../src/config.js';

let pass = 0;
let fail = 0;
const eq = (got, want, what) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else {
    fail++;
    console.log(`FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
class MemoryStorage {
  constructor(o = {}) {
    this.m = new Map(Object.entries(o));
  }
  get length() {
    return this.m.size;
  }
  key(i) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k) {
    return this.m.has(k) ? this.m.get(k) : null;
  }
}
const look = (palette = '', theme = 'system', season = null, custom = null) => ({ palette, season, theme, custom });
const CHRISTMAS = { look: 'christmas', level: 'full', season: '2026' };
const OFF = { look: 'off', level: 'medium', season: '2026' };
const T = (p, t, s) => L.lookText(look(p, t, s));

// ---- as text ----
eq(T(), '{"palette":"","season":null,"theme":"system"}', 'the colors everyone starts with are a look like any other');
eq(L.lookText({ ...look('custom'), custom: { bg: 'x'.repeat(3000) } }), '{"palette":"custom","season":null,"theme":"system"}', 'a custom theme too long to save goes without its colors');
eq(L.lookText({ ...look('ocean'), custom: { accent: '#fff' } }), T('ocean'), 'a custom theme that isn’t on isn’t saved');

// ---- whose device ----
const ID = ['jane-doe'];
eq(L.othersHere(new MemoryStorage({ 'seen-version:jane-doe': '"3.12.0"', 'chat-read:jane-doe': '{"general":5}', palette: '"ocean"' }), ID), false, 'only their own keys');
eq(L.othersHere(new MemoryStorage({ 'seen-version:sam-lee': '"3.12.0"' }), ID), true, 'someone else has seen a version here');
eq(L.othersHere(new MemoryStorage({ 'chat-read:sam-lee': '{"general":5}' }), ID), true, 'someone else has read a chat here');
eq(L.othersHere(new MemoryStorage({ 'seen-version:sam-lee': 'null', 'chat-read:sam-lee': '{}', 'my-look:sam-lee': 'null' }), ID), false, 'empty keys (Asher’s preview makes them) aren’t a person');
eq(L.othersHere(new MemoryStorage({ 'chat-read:sam-lee': '{"general":5}' }), ID, { previews: true }), false, '…nor chats read in a preview, on Asher’s own devices');
eq(L.othersHere({ get length() { throw new Error('blocked'); } }, ID), true, 'can’t tell: nothing is claimed');
const rename = makeRenamer({ 'Jane Dow': 'Jane Doe', 'Sam Li': 'Sam Lee' });
eq(L.idsOf('Jane Doe', { 'Jane Dow': 'Jane Doe', 'Sam Li': 'Sam Lee' }, rename), ['jane-doe', 'jane-dow'], 'the name they had before a rename is them too');

// ---- the older look with no name on it ----
const start = (o) => L.startRecord({ alone: true, used: true, blank: false, look: look(), ...o });
eq(start({ look: look('ocean', 'dark') }), { here: T('ocean', 'dark'), pick: T('ocean', 'dark') }, 'their own device: the look they had comes along');
eq(start({ alone: false, look: look('ocean', 'dark') }), null, 'a device others use too: nothing is saved');
eq(start({ used: false, look: look('ocean', 'dark') }), { here: T('ocean', 'dark') }, 'their first time here, and it has a look: not theirs');
eq(start({}), { here: T() }, 'the starting colors, never picked: no pick');
eq(start({ used: false, blank: true }), { here: T(), fresh: true }, 'a device nobody has used');
eq(start({ answered: { first: true, season: '2026' } }), { here: T(), first: true, season: '2026' }, 'the picker they already answered');

// ---- every change is a pick ----
{
  let r = start({ look: look('ocean', 'dark') });
  r = L.changed(r, { was: look('ocean', 'dark'), now: look('forest', 'dark'), alone: true, time: 100 });
  eq([r.at, r.pick], [100, T('forest', 'dark')], 'changed before 4.0: saved, with the time');
  r = L.changed(r, { was: look('forest', 'dark'), now: look('forest', 'light'), alone: true, time: 200 });
  eq([r.at, r.pick], [200, T('forest', 'light')], 'light or dark alone is a change too');
  r = L.changed(r, { was: look('forest', 'light'), now: look(), alone: true, time: 300 });
  eq([r.at, r.pick], [300, T()], 'back to the starting colors is a pick');
  const account = { look: { pick: T('ocean', 'dark') } };
  eq(seenPatch(mergeSeen(deviceSeen({ look: r }), account), account), { look: { at: 300, pick: T() } }, '…and it replaces the older one on the account');
  eq(L.changed(r, { was: look(), now: look(), alone: true }), r, 'nothing changed: nothing noted');
  eq(L.changed(r, { was: look(), now: look('ocean'), alone: true, best: { at: 900 }, time: 400 }).at, 901, 'a clock that’s behind: still the newest');
  eq(L.missed({ here: T('ocean') }, { look: look('forest'), alone: true }), true, 'changed by an older tab, on their own device: theirs');
  eq(L.missed({ here: T('ocean') }, { look: look('forest'), alone: false }), false, '…on a shared one: someone else’s');
}

// ---- a shared iPad ----
{
  // One person left it on crimson, dark. Another, with forest on their account, signs in.
  const shown = look('crimson', 'dark');
  const best = { at: 5, pick: T('forest', 'light') };
  eq(L.changed(null, { was: shown, now: look('crimson', 'light'), alone: false, best, time: 50 }).pick, T('forest', 'light'), 'only light or dark changed: the colors on the iPad aren’t theirs');
  eq(L.changed(null, { was: shown, now: look('ocean', 'dark', OFF), alone: false, best, time: 50 }).pick, L.lookText(look('ocean', 'light', OFF)), 'only the colors changed: light or dark stays as they had it');
  eq(L.changed(null, { was: shown, now: look('crimson', 'light'), alone: false, time: 50 }).pick, T('', 'light'), 'never picked before: the starting colors, not the iPad’s');
  eq(pickerDue({ four: true, day: '2027-01-04', record: mergeSeen(deviceSeen({ version: '3.12.0', look: null }), {}).look }), true, 'someone else answered Pick your look here: they still get it');
}

// ---- a new device, before and after 4.0 ----
const FRESH = { here: T(), fresh: true };
{
  const best = { pick: T('ocean', 'dark') };
  const got = L.restored(FRESH, { alone: true, best, look: look() });
  eq([got.look.palette, got.look.theme, got.rec.fresh], ['ocean', 'dark', undefined], 'colors and light or dark come back, 4.0 or not');
  eq(L.restored(got.rec, { alone: true, best: { pick: T('forest') }, look: got.look }), null, 'only once');
  eq(L.restored(FRESH, { alone: true, best: {}, look: look() }), null, 'nothing on the account yet: it waits');
  eq(L.restored(FRESH, { alone: false, best, look: look() }), null, 'someone else uses it now: left alone');
  eq(L.restored({ here: T() }, { alone: true, best, look: look() }), null, 'a device already in use keeps its look');
  eq(L.restored(FRESH, { alone: true, best: { pick: '{"palette":"custom","season":null,"theme":"dark"}' }, look: look() }).look.palette, '', 'a custom theme that was too long: Team navy');
}
{
  const best = { at: 7, pick: L.lookText(look('ocean', 'dark', CHRISTMAS)) };
  const got = L.restored(FRESH, { alone: true, best, look: look() });
  eq([got.look.season, got.rec.later], [null, CHRISTMAS], 'a season’s look waits for 4.0');
  eq(L.laterNow(got.rec, { four: false, themesOn: true, look: got.look }), null, '…and doesn’t show before it');
  const on = L.laterNow(got.rec, { four: true, themesOn: true, look: got.look });
  eq([on.look, on.rec.later, on.rec.pick, on.rec.at], [look('ocean', 'dark', CHRISTMAS), undefined, best.pick, 7], '4.0 is on: it shows, and it isn’t a new pick');
  // In between.
  const other = L.changed(got.rec, { was: got.look, now: look('forest', 'dark'), alone: true, best, time: 50 });
  eq([other.later, other.pick], [undefined, T('forest', 'dark')], 'other colors picked in between: the season’s look is off the list');
  const mode = L.changed(got.rec, { was: got.look, now: look('ocean', 'light'), alone: true, best, time: 50 });
  eq([mode.later, mode.pick], [CHRISTMAS, L.lookText(look('ocean', 'light', CHRISTMAS))], 'only light or dark picked in between: both stay');
  eq(L.laterNow(got.rec, { four: true, themesOn: true, look: look('crimson') }).look, null, 'someone else changed the colors in between: not touched');
}

// ---- closed in the middle of Pick your look ----
{
  const mine = look('ocean', 'dark');
  let r = L.opened({ here: L.lookText(mine), pick: L.lookText(mine) }, mine);
  const shown = look('ocean', 'dark', { look: 'winter', level: 'medium', season: '2026' });
  r = L.trying(r, shown);
  const back = L.interrupted(JSON.parse(JSON.stringify(r)), shown);
  eq([back.look, back.rec.before, back.rec.pick], [mine, undefined, L.lookText(mine)], 'the look they came in with is back, and nothing was picked');
  eq(L.interrupted(r, look('crimson')).look, null, 'not if someone else changed it since');
  eq(L.interrupted({ here: 'x' }, mine), null, 'nothing was open');
  const done = L.answeredWith(r, { look: shown, done: { first: true, season: '2026' }, time: 60 });
  eq([done.first, done.season, done.at, done.pick, done.before], [true, '2026', 60, L.lookText(shown), undefined], 'answered: that’s the pick');
}

// ---- two devices, two looks: the latest wins ----
{
  const phone = { look: { at: 100, pick: T('ocean') } };
  const laptop = { look: { at: 200, pick: T('forest') } };
  eq(mergeSeen(phone, laptop).look.pick, T('forest'), 'the account has the later one');
  eq(mergeSeen(laptop, phone).look.pick, T('forest'), 'this device has the later one');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
