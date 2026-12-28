// The look has one owner (src/myLook.js): every change someone makes is their
// newest pick, a look on a device others may have used is only a guess, a new
// device gets it back (the part that needs 4.0 once 4.0 is on), and closing
// the app in the middle of Pick your look loses nothing.
// Run: node scripts/test-my-look.mjs
import * as L from '../src/myLook.js';
import { lookValues } from '../functions/shared/seen.js';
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
// A look's three parts, all as sure as `at` (0 a guess, 1 what everyone starts with, 2 carried over, a time: picked).
const picks = (l, at) => Object.fromEntries(Object.entries(lookValues(l)).map(([p, v]) => [p, { v, at: Array.isArray(at) ? at[['palette', 'season', 'theme'].indexOf(p)] : at }]));
const said = (rec) => Object.fromEntries(Object.entries(rec.picks || {}).map(([p, x]) => [p, [JSON.parse(x.v), x.at]]));

// ---- as text ----
eq(lookValues({}), { palette: '""', season: 'null', theme: '"system"' }, 'the colors everyone starts with are a look like any other');
eq(lookValues({ ...look('custom'), custom: { bg: 'x'.repeat(3000) } }).palette, '"custom"', 'a custom theme too long to save goes without its colors');
eq(L.lookText({ ...look('ocean'), custom: { accent: '#fff' } }), T('ocean'), 'a custom theme that isn’t on isn’t saved');

// ---- whose device ----
const ID = ['jane-doe'];
eq(L.othersHere(new MemoryStorage({ 'seen-version:jane-doe': '"3.12.0"', 'chat-read:jane-doe': '{"general":5}', palette: '"ocean"' }), ID), false, 'only their own keys');
eq(L.othersHere(new MemoryStorage({ 'seen-version:sam-lee': '"3.12.0"' }), ID), true, 'someone else has seen a version here');
eq(L.othersHere(new MemoryStorage({ 'chat-read:sam-lee': '{"general":5}' }), ID), true, 'someone else has read a chat here');
eq(L.othersHere(new MemoryStorage({ 'seen-version:sam-lee': 'null', 'chat-read:sam-lee': '{}', 'my-look:sam-lee': 'null' }), ID), false, 'empty keys (Asher’s preview makes them) aren’t a person');
eq(L.othersHere(new MemoryStorage({ 'chat-read:sam-lee': '{"general":5}' }), ID, { previews: true }), false, '…nor chats read in a preview, on Asher’s own devices');
eq(L.othersHere({ get length() { throw new Error('blocked'); } }, ID), true, 'can’t tell: a guess at most');
const rename = makeRenamer({ 'Jane Dow': 'Jane Doe', 'Sam Li': 'Sam Lee' });
eq(L.idsOf('Jane Doe', { 'Jane Dow': 'Jane Doe', 'Sam Li': 'Sam Lee' }, rename), ['jane-doe', 'jane-dow'], 'the name they had before a rename is them too');

// ---- the older look with no name on it ----
const start = (o) => L.startRecord({ alone: true, used: true, blank: false, look: look(), ...o });
eq(start({ look: look('ocean', 'dark') }), { here: T('ocean', 'dark'), picks: picks(look('ocean', 'dark'), [2, 1, 2]) }, 'their own device: the look they had comes along');
eq(said(start({ alone: false, look: look('ocean') })), { palette: ['ocean', 0] }, 'a device others may use too: a guess');
eq(start({ alone: false }), { here: T() }, '…and what everyone starts with isn’t even that');
eq(start({ alone: false, look: look('ocean'), answered: { first: true, season: '2026' } }).first, undefined, '…and whoever answered the picker there may be someone else');
eq(start({ used: false, look: look('ocean', 'dark') }), { here: T('ocean', 'dark') }, 'their first time here, and it has a look: not theirs, not a guess');
eq(start({ used: false, alone: false }), null, '…with someone else’s things on it: nothing yet');
eq(start({ used: false, blank: true }), { here: T(), fresh: true }, 'a device nobody has used');
eq(start({ answered: { first: true, season: '2026' } }).season, '2026', 'the picker they already answered');

// ---- every change is a pick, of what changed ----
const settle = (rec, o) => L.settle(rec, { was: o.look, alone: true, best: null, known: true, four: false, themesOn: true, start: () => null, ...o });
{
  let r = start({ look: look('ocean', 'dark') });
  r = L.changed(r, { was: look('ocean', 'dark'), now: look('forest', 'dark'), time: 100 });
  eq(said(r), { palette: ['forest', 100], season: [null, 1], theme: ['dark', 2] }, 'changed before 4.0: saved, with the time');
  r = L.changed(r, { was: look('forest', 'dark'), now: look('forest', 'light'), time: 200 });
  eq(said(r), { palette: ['forest', 100], season: [null, 1], theme: ['light', 200] }, 'light or dark alone is a change too');
  r = L.changed(r, { was: look('forest', 'light'), now: look(), time: 300 });
  eq(said(r), { palette: ['', 300], season: [null, 1], theme: ['system', 300] }, 'back to the starting colors is a pick');
  const account = { look: { picks: picks(look('ocean', 'dark'), 2) } };
  eq(seenPatch(mergeSeen(deviceSeen({ look: r }), account), account), { look: { picks: { palette: { v: '""', at: 300 }, theme: { v: '"system"', at: 300 } } } }, '…and it replaces the older one on the account, and only what changed is saved');
  eq(L.changed(r, { was: look(), now: look() }), r, 'nothing changed: nothing noted');
  eq(L.changed(r, { was: look(), now: look('ocean'), best: { picks: picks(look(), 900) }, time: 400 }).picks.palette.at, 901, 'a clock that’s behind: still the newest');
  const old = start({ look: look('ocean', 'dark') });
  eq(said(settle(old, { look: look('forest', 'dark') }).rec).palette[0], 'forest', 'changed by an older tab, on their own device: theirs');
  eq(said(settle(old, { look: look('forest', 'dark') }).rec).palette[1] < 10, true, '…but nobody knows when, so it’s no newer than a pick with a time');
  const later = { picks: { palette: { v: '"chroma"', at: 1798000000000 } } };
  const kept = settle(old, { look: look('forest', 'dark'), best: later }).rec;
  eq([said(kept).palette, seenPatch(mergeSeen(deviceSeen({ look: kept }), { look: later }), { look: later }).look.picks.palette], [['ocean', 2], undefined], '…two tabs open, and a later pick on the phone: that one stays');
  eq(settle(kept, { look: look('forest', 'dark'), best: later }), null, '…and it settles');
  eq(settle(old, { look: look('forest', 'dark'), alone: false }), null, '…on a shared one: someone else’s');
}
{
  // Colors are picked over a season's look, one that isn't showing here too.
  const best = { picks: picks(look('ocean', 'dark', CHRISTMAS), 50) };
  eq(said(L.changed({}, { was: look(), now: look('forest'), best, time: 60 })), { palette: ['forest', 60], season: [null, 60] }, 'colors picked where the season’s look doesn’t show: it goes');
  eq(said(L.changed({}, { was: look(), now: look('', 'dark'), best, time: 60 })), { theme: ['dark', 60] }, '…light or dark leaves it');
}

// ---- a shared iPad ----
{
  // One person left it on crimson, dark. Another, with forest on their account, signs in.
  const shown = look('crimson', 'dark');
  const best = { picks: picks(look('forest', 'light'), 5) };
  eq(said(L.changed(null, { was: shown, now: look('crimson', 'light'), best, time: 50 })), { theme: ['light', 50] }, 'only light or dark changed: the colors on the iPad aren’t theirs');
  eq(said(L.changed(null, { was: shown, now: look('ocean', 'dark', OFF), best, time: 50 })), { palette: ['ocean', 50], season: [OFF, 50] }, 'only the colors changed: light or dark isn’t theirs');
  eq(pickerDue({ four: true, day: '2027-01-04', record: mergeSeen(deviceSeen({ version: '3.12.0', look: null }), {}).look }), true, 'someone else answered Pick your look here: they still get it');
  // Tapping the one that's already on is picking it; leaving it isn't.
  const at = L.opened(null, shown);
  const done = (picked, l) => said(L.answeredWith(at, { look: l, done: { first: true, season: '2026' }, alone: false, picked, best, time: 60 }));
  eq(done(['palette', 'season'], look('crimson', 'dark', OFF)), { palette: ['crimson', 60], season: [OFF, 60] }, 'the same colors tapped in Pick your look: theirs now');
  eq(done(null, shown), {}, 'Keep my current look: nothing of the iPad’s look is theirs');
  // Undo.
  const mine = { here: L.lookText(shown), picks: picks(look('forest', 'light'), 5) };
  const tried = L.changed(mine, { was: shown, now: look('candy', 'dark'), time: 70 });
  eq(said(L.undone(tried, mine, { look: shown, time: 80 })), { palette: ['forest', 80], season: [null, 5], theme: ['light', 5] }, 'Undo gives them their own colors again, not the iPad’s');
  eq(said(L.undone(L.changed({}, { was: shown, now: look('candy', 'dark'), best, time: 70 }), best, { look: shown, time: 80 })), { palette: ['forest', 80] }, '…ones only their account knows too');
  eq(said(L.undone(L.changed({}, { was: shown, now: look('candy', 'dark'), time: 70 }), {}, { look: shown, time: 80 })), { palette: ['', 80] }, '…or the starting ones, with none of their own');
}

// ---- who has it: their own after all ----
{
  const guess = start({ alone: false, look: look('ocean', 'dark') });
  eq(said(settle(guess, { look: look('ocean', 'dark') }).rec), { palette: ['ocean', 2], theme: ['dark', 2] }, 'the other name on it was theirs before a rename: not a guess any more');
  eq(settle(guess, { look: look('ocean', 'dark'), alone: false }), null, '…otherwise it stays one');
}

// ---- a new device, before and after 4.0 ----
const FRESH = { here: T(), fresh: true };
{
  const best = { picks: picks(look('ocean', 'dark'), 2) };
  const got = settle(FRESH, { best, look: look() });
  eq([got.look.palette, got.look.theme], ['ocean', 'dark'], 'colors and light or dark come back, 4.0 or not');
  eq(settle(got.rec, { best: { picks: picks(look('forest'), 90) }, look: got.look }), null, 'only once');
  eq(settle(FRESH, { best, look: look(), known: false }), null, 'the account isn’t in yet: it waits');
  eq(settle(FRESH, { best: {}, look: look() }), null, 'nothing on the account yet: it waits');
  eq(settle(FRESH, { alone: false, best, look: look() }), null, 'someone else uses it now: left alone');
  eq(settle({ here: T() }, { best, look: look() }), null, 'a device already in use keeps its look');
  eq(settle(FRESH, { best: { picks: { palette: { v: '"custom"', at: 5 } } }, look: look() }).look.palette, '', 'a custom theme that was too long: Team navy');
  // A guess first, then the real one.
  const guess = settle(FRESH, { best: { picks: { palette: { v: '"crimson"', at: 0 } } }, look: look() });
  eq(guess.look.palette, 'crimson', 'only a guess on the account: it shows');
  eq(settle(guess.rec, { best, look: guess.look }).look, { ...look('ocean', 'dark') }, '…until their own look gets there');
  eq(settle(guess.rec, { best: { picks: { palette: { v: '"candy"', at: 0 } } }, look: guess.look }), null, '…and one guess doesn’t replace another');
  const dark = L.changed(guess.rec, { was: guess.look, now: look('crimson', 'dark'), time: 9 });
  eq(settle(dark, { best: { picks: picks(look('ocean', 'light'), 2) }, look: look('crimson', 'dark') }).look, look('ocean', 'dark'), 'light or dark picked in between: it stays, and their colors still come');
}
{
  const best = { picks: picks(look('ocean', 'dark', CHRISTMAS), 7) };
  const got = settle(FRESH, { best, look: look() });
  eq([got.look.season, got.rec.later], [null, CHRISTMAS], 'a season’s look waits for 4.0');
  eq(settle(got.rec, { best, look: got.look }), null, '…and doesn’t show before it');
  const on = settle(got.rec, { best, four: true, look: got.look });
  eq([on.look, on.rec.later, said(on.rec).season], [look('ocean', 'dark', CHRISTMAS), undefined, [CHRISTMAS, 7]], '4.0 is on: it shows, and it isn’t a new pick');
  // In between.
  const other = L.changed(got.rec, { was: got.look, now: look('forest', 'dark'), best, time: 50 });
  eq([other.later, said(other)], [undefined, { palette: ['forest', 50], season: [null, 50], theme: ['dark', 7] }], 'other colors picked in between: the season’s look is off the list');
  const mode = L.changed(got.rec, { was: got.look, now: look('ocean', 'light'), best, time: 50 });
  eq([mode.later, said(mode)], [CHRISTMAS, { palette: ['ocean', 7], season: [CHRISTMAS, 7], theme: ['light', 50] }], 'only light or dark picked in between: both stay');
  eq(settle(got.rec, { best, four: true, look: look('crimson'), alone: false }).look, undefined, 'someone else changed the colors in between: not touched');
}

// ---- closed in the middle of Pick your look ----
{
  const mine = look('ocean', 'dark');
  let r = L.opened(start({ look: mine }), mine);
  const shown = look('ocean', 'dark', { look: 'winter', level: 'medium', season: '2026' });
  r = settle(r, { was: mine, look: shown }).rec;
  const back = L.interrupted(JSON.parse(JSON.stringify(r)), shown);
  eq([back.look, back.rec.before, said(back.rec).palette], [mine, undefined, ['ocean', 2]], 'the look they came in with is back, and nothing was picked');
  eq(L.interrupted(r, look('crimson')).look, null, 'not if someone else changed it since');
  eq(L.interrupted({ here: 'x' }, mine), null, 'nothing was open');
  const done = L.answeredWith(r, { look: shown, done: { first: true, season: '2026' }, alone: true, picked: [], time: 60 });
  eq([done.first, done.season, done.before, done.picks], [true, '2026', undefined, picks(shown, 60)], 'answered on their own device: the whole look is the pick');
}

// ---- a look kept whole, with one time (an earlier try at this, never sent out) ----
{
  const whole = { look: { at: 40, pick: JSON.stringify({ palette: 'ocean', season: null, theme: 'dark' }) } };
  eq(mergeSeen({}, whole).look, { picks: picks(look('ocean', 'dark'), 40) }, 'read as three parts');
  eq(mergeSeen({}, { look: { pick: JSON.stringify({ palette: 'ocean' }) } }).look.picks.palette.at, 2, '…with no time: carried over');
  eq(seenPatch(mergeSeen({}, whole), whole), null, '…and not written again');
  const rec = { here: JSON.stringify({ palette: '', season: null, theme: 'system' }), fresh: true };
  const next = settle(rec, { look: look() });
  eq([next.rec.here, settle(next.rec, { look: look() })], [T(), null], '…a record from then settles');
}

// ---- two devices, two looks: the latest wins, part by part ----
{
  const phone = { look: { picks: picks(look('ocean', 'dark'), [100, 100, 300]) } };
  const laptop = { look: { picks: picks(look('forest', 'light'), 200) } };
  for (const m of [mergeSeen(phone, laptop), mergeSeen(laptop, phone)]) eq([m.look.picks.palette.v, m.look.picks.theme.v], ['"forest"', '"dark"'], 'the later colors, and the later light or dark, whichever way round');
  const guess = { look: { picks: picks(look('crimson', 'dark'), 0) } };
  eq(mergeSeen(guess, { look: { picks: picks(look(), 1) } }).look.picks, picks(look(), 1), 'their own phone still has what everyone starts with: that beats a guess');
  eq(mergeSeen({ look: { picks: picks(look('ocean'), 0) } }, guess).look.picks.palette.v, '"crimson"', 'a guess never replaces one that’s there');
}

// ---- the whole table: who has used the device, their own phone, what they do ----
// The device: Forest, dark, as main left it. Their own phone: Ocean, light.
// Each look below reads "colors season light-or-dark": ? is a guess, ! is
// something they picked, neither is a look carried over; - is nothing saved.
{
  const DEVICE = look('forest', 'dark');
  const PHONE = look('ocean', 'light');
  const WINTER = { look: 'winter', level: 'medium', season: '2026' };
  const ME = 'jane-doe';
  const box = (l, keys) => ({ storage: new MemoryStorage(Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, JSON.stringify(v)]))), look: l, used: !!keys[`seen-version:${ME}`], blank: !Object.keys(keys).length });
  const mine = { [`seen-version:${ME}`]: '3.12.0', [`chat-read:${ME}`]: { general: 5 } };
  const WHO = {
    'one person': [{}, {}],
    'two people': [{ 'seen-version:sam-lee': '3.12.0', 'chat-read:sam-lee': { general: 9 } }, {}],
    'demo opened once': [{ 'seen-version:leonard-brandt': '3.12.0', 'chat-read:leonard-brandt': { general: 9 } }, {}],
    'a guest, once': [{ 'seen-version:sam-lee': '3.12.0' }, {}],
    'the owner, after a preview': [{ 'seen-version:ivy-marsh': '3.12.0', 'chat-read:ivy-marsh': { general: 9 } }, { previews: true }],
  };
  // The app on one device, as useMyLook.js runs it: every step until it settles, then what's missing is saved.
  const sync = (d, account, { was = d.look, opts = {} } = {}) => {
    const alone = !L.othersHere(d.storage, [ME], opts);
    for (let i = 0; ; i++) {
      if (i > 9) throw new Error('never settles');
      const best = mergeSeen(deviceSeen({ look: d.rec }), account).look || {};
      const next = L.settle(d.rec || null, { was, look: d.look, alone, best, known: true, four: true, themesOn: true, start: (from) => L.startRecord({ alone, used: d.used, blank: d.blank, look: from }) });
      was = d.look;
      if (!next) break;
      d.rec = JSON.parse(JSON.stringify(next.rec));
      if (next.look) was = d.look = next.look;
    }
    const patch = seenPatch(mergeSeen(deviceSeen({ look: d.rec }), account), account);
    if (!patch) return account;
    const out = JSON.parse(JSON.stringify(account));
    const into = (a, b) => Object.entries(b).forEach(([k, v]) => (v && typeof v === 'object' ? into((a[k] ||= {}), v) : (a[k] = v)));
    into(out, patch); // a merge write, like the store's
    return out;
  };
  let clock = 1000;
  const change = (now) => (d, account, opts) => {
    const was = d.look;
    d.look = { ...was, ...now };
    return sync(d, account, { was, opts });
  };
  const answer = (now, picked) => (d, account, opts) => {
    const alone = !L.othersHere(d.storage, [ME], opts);
    d.rec = L.opened(d.rec, d.look);
    d.look = { ...d.look, ...now };
    d.rec = L.trying(d.rec, d.look);
    d.rec = L.answeredWith(d.rec, { look: d.look, done: { first: true, season: '2026' }, alone, picked, best: mergeSeen(deviceSeen({ look: d.rec }), account).look, time: ++clock });
    return sync(d, account, { opts });
  };
  const DO = {
    untouched: (d, a) => a,
    'light or dark only': change({ theme: 'system' }),
    'colors only': change({ palette: 'candy' }),
    'Keep my current look': answer({}, null),
    'Done with a season look': answer({ season: WINTER }, []),
    'Done with a color': answer({ palette: 'candy', season: OFF }, ['palette', 'season']),
  };
  const words = (l) => `${l.palette || 'navy'} ${l.season?.look || 'none'} ${l.theme}`;
  const held = (account) => {
    const p = mergeSeen({}, account).look?.picks || {};
    const mark = (x) => (x.at === 0 ? '?' : x.at > 10 ? '!' : '');
    const v = (k, f) => (p[k] ? f(JSON.parse(p[k].v)) + mark(p[k]) : '-');
    return [v('palette', (x) => x || 'navy'), v('season', (x) => x?.look || 'none'), v('theme', (x) => x)].join(' ');
  };
  // What a shared device should leave on the account, and what a new device then shows.
  const SHARED = {
    // no phone of their own                                      | their own phone, before or after (the same)
    untouched: ['forest? - dark?', 'forest none dark', 'ocean none light', 'ocean none light'],
    'light or dark only': ['forest? - system!', 'forest none system', 'ocean none system!', 'ocean none system'],
    'colors only': ['candy! - dark?', 'candy none dark', 'candy! none light', 'candy none light'],
    'Keep my current look': ['forest? - dark?', 'forest none dark', 'ocean none light', 'ocean none light'],
    'Done with a season look': ['forest? winter! dark?', 'forest winter dark', 'ocean winter! light', 'ocean winter light'],
    'Done with a color': ['candy! off! dark?', 'candy off dark', 'candy! off! light', 'candy off light'],
  };
  // A device only they use: its look is theirs. [no phone, phone first, phone later].
  const OWN = {
    untouched: ['forest none dark', 'ocean none light', 'forest none dark'],
    'light or dark only': ['forest none system!', 'ocean none system!', 'forest none system!'],
    'colors only': ['candy! none dark', 'candy! none light', 'candy! none dark'],
    'Keep my current look': ['forest! none! dark!', 'forest! none! dark!', 'forest! none! dark!'],
    'Done with a season look': ['forest! winter! dark!', 'forest! winter! dark!', 'forest! winter! dark!'],
    'Done with a color': ['candy! off! dark!', 'candy! off! dark!', 'candy! off! dark!'],
  };
  for (const [who, [others, opts]] of Object.entries(WHO))
    ['no phone', 'own phone first', 'own phone later'].forEach((when, n) => {
      for (const [what, act] of Object.entries(DO)) {
        let account = {};
        const phone = box(PHONE, mine);
        const d = box(DEVICE, { ...mine, ...others });
        if (n === 1) account = sync(phone, account);
        account = sync(d, account, { opts });
        account = act(d, account, opts);
        if (n === 2) account = sync(phone, account);
        const again = sync(d, account, { opts });
        const fresh = box(look(), {});
        const after = sync(fresh, account);
        const own = who === 'one person';
        const want = own ? OWN[what][n] : SHARED[what][n ? 2 : 0];
        const shows = own ? want.replace(/[?!]/g, '') : SHARED[what][n ? 3 : 1];
        const name = `${who}, ${when}, ${what}`;
        eq(held(account), want, `${name}: the account`);
        eq(words(fresh.look), shows, `${name}: a new device`);
        eq([JSON.stringify(again), JSON.stringify(after)], [JSON.stringify(account), JSON.stringify(account)], `${name}: opening either again writes nothing`);
        eq(!!mergeSeen({}, account).look?.first, /Keep|Done/.test(what), `${name}: the picker is answered`);
      }
    });
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
