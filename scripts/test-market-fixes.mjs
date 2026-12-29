// The Market's small fixes before the 4.0 launch: a teammate doesn't get tabs
// with nothing in them, and a pet that wants lab time says so.
import { checks } from './assert.mjs';
import { shelvesFor } from '../src/marketShelves.js';
import { moodLine, petState } from '../functions/shared/pets.js';

const { eq, ok, done } = checks();
const ME = 'Ada Park';
const GUM = { id: 'c1', name: 'Gum', price: 15, candy: true, active: true };
const PICK = { id: 'p1', name: 'First pick', price: 40, active: true };
const HIDDEN = [{ ...GUM, active: false }, { ...PICK, active: false }];
const base = { four: true, manager: false, sure: true, me: ME, perks: [], purchases: [], open: 'pets', last: null };
const S = (o = {}) => shelvesFor({ ...base, ...o });

eq(S(), ['pets', 'extras', 'games'], 'nothing for sale: no Candy or Perks tab');
eq(S({ perks: HIDDEN }), ['pets', 'extras', 'games'], 'only hidden items: the same');
eq(S({ perks: [GUM] }), ['pets', 'candy', 'extras', 'games'], 'gum for sale: Candy');
eq(S({ perks: [PICK] }), ['pets', 'perks', 'extras', 'games'], 'a perk for sale: Perks');
eq(S({ perks: HIDDEN, purchases: [{ kind: 'perk', candy: true, person: ME, status: 'waiting' }] }), ['pets', 'candy', 'extras', 'games'], 'their own candy order keeps Candy');
eq(S({ purchases: [{ kind: 'perk', person: ME, status: 'approved' }] }), ['pets', 'perks', 'extras', 'games'], 'their own perk keeps Perks');
eq(S({ purchases: [{ kind: 'perk', candy: true, person: 'Kai Moon', status: 'waiting' }, { kind: 'extra', person: ME, status: 'active' }] }), ['pets', 'extras', 'games'], 'someone else’s order, or a chat extra, doesn’t');
eq(S({ manager: true, perks: HIDDEN }), ['pets', 'candy', 'perks', 'extras', 'games'], 'team management always has them all (they fill the shelves)');
// Before it's known.
eq(S({ sure: false }), ['pets', 'candy', 'perks', 'extras', 'games'], 'not known yet and never known: every tab, as it always was');
eq(S({ sure: false, last: ['pets', 'extras', 'games'] }), ['pets', 'extras', 'games'], 'not known yet: the tabs from last time');
eq(S({ sure: false, last: ['pets', 'extras', 'games'], perks: [GUM] }), ['pets', 'candy', 'extras', 'games'], 'something came already: it shows');
// A shelf you have open doesn't close under you.
eq(S({ open: 'perks' }), ['pets', 'perks', 'extras', 'games'], 'the last perk goes while you look: the tab stays');
// 3.12 is as it was.
eq(S({ four: false }), ['pets', 'perks', 'extras', 'games'], '3.12: Perks stays, and there is no Candy tab');

// ---------- "misses you" ----------
const D = 86400000;
const now = new Date(2026, 9, 16, 18).getTime(); // a Friday evening
const pet = { name: 'Bolt', species: 'dog', adoptedAt: now - 20 * D, food: 100, foodAt: now, fun: 100, funAt: now };
const st = petState({ ...pet, person: ME, food: { v: 100, at: now }, fun: { v: 100, at: now } }, { shifts: [], now });
ok(st.away >= 3, 'no lab time for more than three school days');
eq(moodLine('Bolt', st), 'Bolt misses the lab', 'it says what it misses');
ok(!st.needs.join().includes('misses you'), 'in the list of needs too');
eq(moodLine('Bolt', { ...st, food: 10 }), 'Bolt is hungry, and misses the lab', 'with hunger');
done();
