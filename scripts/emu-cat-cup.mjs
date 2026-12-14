// Emulator check for the Cat Cup (4.0): a pet battle tournament for cats
// only, through the real play callable (functions/index.js tourneyAction,
// tourneyTick and the battle moves), against the Firestore emulator:
// - team management makes one (free; an entry fee is refused; members can't)
// - only cats sign up (a dog owner is refused); a double tap signs up once
// - each match is a normal pet battle card with no bet, hidden without 4.0
// - the prize: XP on the winner's cat and the runner-up's (xpEarned on the
//   pets doc), once: again and again, and two devices at once, change nothing
// - no coins move at any point (no coins lines, no bank changes)
// - a cat that left its owner: the other cat goes through (a walkover)
// - with pet battles switched off, nobody but the owner signs up
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-catcup "node scripts/emu-cat-cup.mjs"
import { createRequire } from 'node:module';
import { docOf, petsIn } from '../functions/shared/pets.js';
import { CUP_XP } from '../functions/shared/tournament.js';

process.env.GCLOUD_PROJECT ||= 'demo-catcup';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { getFirestore } = require('firebase-admin/firestore');
const fns = await import('../functions/index.js');
const db = getFirestore();

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const yes = (v, msg) => eq(!!v, true, msg);

const OWNER = 'Asher Mosseri';
const P = { ava: 'Ava Lin', ben: 'Ben Ito', cy: 'Cy Park', dee: 'Dee Rao', rex: 'Rex Owner' };
const UID = { [OWNER]: 'u-owner', [P.ava]: 'u-ava', [P.ben]: 'u-ben', [P.cy]: 'u-cy', [P.dee]: 'u-dee', [P.rex]: 'u-rex' };
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const play = (name, data) => fns.play.run({ auth: { uid: UID[name] }, data });
const tourney = (name, data) => play(name, { action: 'tourney', conv: 'arcade', ...data });
const day = 86400000;
const cat = (name, born) => ({ species: 'cat', name, adoptedAt: born, food: { v: 80, at: Date.now() }, fun: { v: 80, at: Date.now() }, cared: 1, gear: {} });
const BORN = { [P.ava]: Date.now() - 20 * day, [P.ben]: Date.now() - 18 * day, [P.cy]: Date.now() - 16 * day, [P.dee]: Date.now() - 14 * day };
const petsOf = async (name) => petsIn((await db.doc(`pets/${personId(name)}`).get()).data() || null);
const xpOf = async (name) => (await petsOf(name)).find((p) => p.species === 'cat')?.xpEarned || 0;
const coinsLines = async () => (await db.collection('coins').get()).size;
const banks = async () => JSON.stringify((await db.collection('bank').get()).docs.map((d) => [d.id, d.data()]));
const cardOf = async (id) => (await db.doc(`channels/arcade/messages/${id}`).get()).data();

// The team.
await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: Date.now() - day, off: [] });
await db.doc('settings/team').set({});
await db.doc(`members/${UID[OWNER]}`).set({ name: OWNER, via: 'password', admin: true });
for (const n of Object.values(P)) await db.doc(`members/${UID[n]}`).set({ name: n, via: 'password' });
for (const n of [P.ava, P.ben, P.cy, P.dee]) await db.doc(`pets/${personId(n)}`).set(docOf(n, [cat(`${n.split(' ')[0]}cat`, BORN[n])]));
await db.doc(`pets/${personId(P.rex)}`).set(docOf(P.rex, [{ species: 'dog', name: 'Rex', adoptedAt: Date.now() - 9 * day, food: { v: 80, at: Date.now() }, fun: { v: 80, at: Date.now() }, gear: {} }]));
// Ava has a second cat too: she picks which one goes in.
const AVA2 = Date.now() - 5 * day;
await db.doc(`pets/${personId(P.ava)}`).set(docOf(P.ava, [cat('Avacat', BORN[P.ava]), cat('Avakitten', AVA2)]));

const bank0 = await banks();

// ---- making one ----
const soon = () => Date.now() + 11 * 60000;
eq((await tourney(P.ava, { op: 'create', t: { game: 'battle', signupEnds: soon() } })).note?.title, 'Only team management can start a tournament.', 'a member can’t start one');
eq((await tourney(OWNER, { op: 'create', t: { game: 'battle', signupEnds: soon(), fee: 25 } })).note?.title, 'The Cat Cup is free to enter.', 'an entry fee is refused');
const made = await tourney(OWNER, { op: 'create', t: { game: 'battle', signupEnds: soon() } });
yes(made.ok && made.id, 'team management starts a Cat Cup');
const id = made.id;
const c0 = await cardOf(id);
eq([c0.pinned, c0.cmd.game.cats, c0.cmd.game.fee, c0.cmd.game.name], [true, true, 0, 'Cat Cup'], 'pinned in #arcade, cats only, free');

// ---- signing up ----
eq((await tourney(P.rex, { op: 'join', id })).note?.title, 'Only cats can enter the Cat Cup.', 'a dog can’t enter');
eq((await tourney(P.ava, { op: 'join', id, born: BORN[P.rex] || 1 })).note?.title, 'Only cats can enter the Cat Cup.', 'a pet that isn’t yours can’t enter');
const dbl = await Promise.all([tourney(P.ava, { op: 'join', id, born: AVA2 }), tourney(P.ava, { op: 'join', id, born: AVA2 })]);
eq(dbl.filter((r) => r.ok).length, 1, 'a double tap signs up once');
eq((await cardOf(id)).cmd.game.pets[P.ava]?.name, 'Avakitten', 'the cat she picked is the one in');
for (const n of [P.ben, P.cy, P.dee]) yes((await tourney(n, { op: 'join', id })).ok, `${n.split(' ')[0]} signs up with their cat`);
eq((await cardOf(id)).cmd.game.entrants.length, 4, 'four cats in');

// ---- playing ----
yes((await tourney(OWNER, { op: 'start', id })).ok, 'team management starts it now');
let t = (await cardOf(id)).cmd.game;
eq(t.status, 'playing', 'it’s playing');
const firstCards = t.matches.filter((m) => m.card).map((m) => m.card);
eq(firstCards.length, 2, 'two match cards');
for (const mid of firstCards) {
  const m = await cardOf(mid);
  eq([m.cmd.name, m.cmd.status, m.cmd.bet, m.cmd.game.bet, m.four, m.cmd.game.pa.species, m.cmd.game.pb.species], ['battle', 'playing', 0, 0, true, 'cat', 'cat'], 'a normal pet battle with no bet, 4.0 only');
}
// Each match: the second player gives up, so the first goes on.
const finish = async (mid) => {
  const g = (await cardOf(mid)).cmd.game;
  return play(g.b, { action: 'move', conv: 'arcade', msgId: mid, move: 'resign' });
};
for (const mid of firstCards) yes((await finish(mid)).ok, 'a semifinal ends');
t = (await cardOf(id)).cmd.game;
const final = t.matches.find((m) => m.card && !m.winner);
yes(final, 'the final card is made');
eq(await xpOf(P.ava) + (await xpOf(P.ben)) + (await xpOf(P.cy)) + (await xpOf(P.dee)), 0, 'no XP before the end');
// The final's loser gives up from two devices at once, and the winner taps too.
const fg = (await cardOf(final.card)).cmd.game;
const ends = await Promise.all([
  play(fg.b, { action: 'move', conv: 'arcade', msgId: final.card, move: 'resign' }),
  play(fg.b, { action: 'move', conv: 'arcade', msgId: final.card, move: 'resign' }),
  play(fg.a, { action: 'move', conv: 'arcade', msgId: final.card, move: 'resign' }),
]);
yes(ends.every((r) => r && !r.error), 'the final ends (taps at once are fine)');
t = (await cardOf(id)).cmd.game;
eq([t.status, t.paid], ['done', true], 'done and paid');
const winnerXp = async () => (await petsOf(t.winner)).find((p) => Number(p.adoptedAt) === t.pets[t.winner].born)?.xpEarned || 0;
const secondXp = async () => (await petsOf(t.second)).find((p) => Number(p.adoptedAt) === t.pets[t.second].born)?.xpEarned || 0;
eq(await winnerXp(), CUP_XP.first, 'the winner’s cat gets its XP');
eq(await secondXp(), CUP_XP.second, 'the runner-up’s cat gets its XP');
eq((t.xpPaid || []).map((x) => x.xp), [CUP_XP.first, CUP_XP.second], 'the card says what was given');
if (t.winner === P.ava || t.second === P.ava) eq((await petsOf(P.ava)).find((p) => p.adoptedAt === BORN[P.ava])?.xpEarned || 0, 0, 'Ava’s other cat gets nothing');
// Again, and two at once: nothing more.
await tourney(OWNER, { op: 'peek', id });
await Promise.all([tourney(P.ben, { op: 'peek', id }), tourney(P.cy, { op: 'peek', id }), tourney(P.dee, { op: 'peek', id })]);
for (const mid of [...firstCards, final.card]) await play(P.ben, { action: 'move', conv: 'arcade', msgId: mid, move: 'resign' }).catch(() => null);
eq([await winnerXp(), await secondXp()], [CUP_XP.first, CUP_XP.second], 'looking again (and at once) gives no more XP');
const results = (await db.collection('channels/arcade/messages').get()).docs.map((d) => d.data()).filter((m) => /won Cat Cup/.test(m.text || ''));
eq(results.length, 1, 'one result line in #arcade');
eq([results[0].four, /coin/i.test(results[0].text), /XP/.test(results[0].text)], [true, false, true], 'it says XP, not coins, and is 4.0 only');
eq(await coinsLines(), 0, 'no coins lines at all');
eq(await banks(), bank0, 'no bank changed');

// ---- a cat that left: a walkover ----
const w = await tourney(OWNER, { op: 'create', t: { game: 'battle', name: 'Kitten Cup', signupEnds: soon() } });
for (const n of [P.ben, P.cy]) await tourney(n, { op: 'join', id: w.id });
// Cy's cat goes to someone else (or is gone) before it starts.
await db.doc(`pets/${personId(P.cy)}`).delete();
const benBefore = await xpOf(P.ben);
await Promise.all([tourney(OWNER, { op: 'start', id: w.id }), tourney(OWNER, { op: 'start', id: w.id })]);
const tw = (await cardOf(w.id)).cmd.game;
eq([tw.status, tw.winner, tw.matches[0].how], ['done', P.ben, 'walkover'], 'the cat still here goes through');
eq((await xpOf(P.ben)) - benBefore, CUP_XP.first, 'and gets the winner’s XP once');
eq(tw.xpPaid.find((x) => x.name === P.cy)?.xp, 0, 'no XP for a cat that’s gone');
eq(await coinsLines(), 0, 'still no coins lines');

// ---- pet battles off ----
await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: Date.now() - day, off: ['petBattles'] });
await new Promise((r) => setTimeout(r, 100));
const off = await tourney(OWNER, { op: 'create', t: { game: 'battle', name: 'Late Cup', signupEnds: soon() } });
yes(off.ok, 'the owner can still start one with battles off');
eq((await tourney(P.dee, { op: 'join', id: off.id })).note?.title !== undefined, true, 'with battles off a member can’t sign up');
await db.doc('settings/controls').set({ v4Live: false, off: [] });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
