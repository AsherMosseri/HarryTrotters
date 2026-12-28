// Emulator check for the Arcade's fixes, through the real play callable
// (functions/index.js) against the Firestore emulator:
// - a duel with Trotbot goes by the phone's own clock: the tap you made after
//   DRAW counts as fast as you made it, a tap before it loses, an app from
//   before this still works, and no coins move
// - Hangman: a letter typed into Solve costs one miss like its key, and the
//   same wrong word twice costs one; spaces don't matter; a win still pays once
// - the lottery and jackpot answer with your tickets, and charge what they did
// - a casino bet is settled in the same call as before (what waits is only on
//   the screen)
// Run inside: npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-fixd1 "node scripts/emu-arcade-rules.mjs"
import { createRequire } from 'node:module';
import { SOURCE as BANKS } from './quiz-fixture.mjs';
import { COLLECTION, META_ID, packBanks } from '../functions/banks/pack.js';

process.env.GCLOUD_PROJECT ||= 'demo-fixd1';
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
const ME = 'Ava Lin';
const play = (data) => fns.play.run({ auth: { uid: 'u-ava' }, data: { conv: 'arcade', ...data } });
const run = (game, ...args) => play({ action: 'run', game, args });
const move = (msgId, mv) => play({ action: 'move', msgId, move: mv });
const card = async (id) => (await db.doc(`channels/arcade/messages/${id}`).get()).data().cmd;
const secret = async (id) => (await db.doc(`gameSecrets/${id}`).get()).data();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const bank = async () => (await db.collection('bank').get()).docs.map((d) => d.data()).find((x) => x.name === ME) || {};
const casino = async () => (await bank()).net || 0;
const lines = async () => (await db.collection('coins').get()).size;

await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: Date.now() - 86400000, off: [] });
await db.doc('settings/team').set({});
await db.doc('members/u-ava').set({ name: ME, via: 'password' });
await db.doc('people/ava-lin').set({ name: ME });
await db.doc('coins/start').set({ type: 'grant', to: ME, amount: 500, by: 'Asher Mosseri', at: Date.now() - 86400000 });
// Made-up words for Hangman (the real ones live only in Firestore).
// Every one two words, for the answer typed without its space.
const packed = packBanks({ ...BANKS, arcade: { ...BANKS.arcade, words: BANKS.arcade.words.map(([w, ...rest]) => [`PIT ${w.replace(/ /g, '')}`.slice(0, 20), ...rest]) } });
for (const x of packed.chunks) await db.doc(`${COLLECTION}/${x.id}`).set({ i: x.i, json: x.json });
await db.doc(`${COLLECTION}/${META_ID}`).set(packed.meta);

// ---- the duel ----
{
  const before = [JSON.stringify(await bank()), await lines()];
  const start = async () => {
    const r = await run('duel', 'trotbot');
    if (!r.id) console.log(r);
    return r.id;
  };
  let id = await start();
  let c = await card(id);
  eq([c.status, c.game.timed, c.game.drawAt > Date.now()], ['playing', true, true], 'the card says when DRAW is, so the phone can show it on time');
  eq('botMs' in c.game, false, 'and not how fast Trotbot is');
  await wait(Math.max(0, c.game.drawAt - Date.now()) + 1500);
  // The tap was 200 ms after DRAW; its answer took over a second to arrive.
  await move(id, 'shoot:200');
  c = await card(id);
  eq([c.status, c.game.winner], ['done', ME], 'a quick tap on a slow connection wins');
  id = await start();
  await move(id, 'shoot:early');
  c = await card(id);
  eq([c.status, c.game.winner === ME], ['done', false], 'a tap before DRAW loses');
  id = await start();
  c = await card(id);
  await wait(Math.max(0, c.game.drawAt - Date.now()) + 1500);
  await move(id, 'shoot');
  c = await card(id);
  eq(c.status, 'done', 'an app from before this: its plain tap still ends the duel');
  eq((await move(id, 'shoot:1')).note?.title, 'That game is gone.', 'a tap after the end is turned away');
  eq(await card(id), c, 'the card is as it was');
  eq([JSON.stringify(await bank()), await lines()], before, 'no coins moved in any duel');
}

// ---- Hangman ----
{
  const r = await run('hangman');
  const id = r.id;
  const word = (await secret(id)).word;
  const g = async () => (await card(id)).game;
  const no = [...'QZXJVWKYBFPG'].filter((l) => !word.toUpperCase().includes(l));
  const misses = async () => (await g()).misses ?? (await g()).wrong?.length;
  const m0 = await misses();
  await move(id, `solve:${no[0]}`);
  eq((await misses()) - m0, 1, 'one wrong letter in Solve: one miss');
  await move(id, `solve:${no[0]}`);
  eq((await misses()) - m0, 1, 'the same letter again: no more');
  await move(id, 'solve:notthisword');
  const m1 = await misses();
  const again = await move(id, 'solve:notthisword');
  eq((await misses()) - m1, 0, 'the same wrong word twice: one miss');
  eq(/already guessed/.test(again.note?.title || ''), true, 'and it says why');
  await move(id, 'solve:notthis word');
  eq((await misses()) - m1, 0, 'nor with a space in another place');
  const paidBefore = await lines();
  const [a, b] = await Promise.all([move(id, `solve:${word.replace(' ', '')}`), move(id, `solve:${word}`)]);
  eq([a, b].some((x) => x.ok), true, `solved, typed with and without the space (${word})`);
  eq((await card(id)).status, 'done', 'the game is over');
  const paid = (await lines()) - paidBefore;
  eq(paid <= 1, true, `solved from two devices at once: paid once (${paid})`);
}

// ---- tickets ----
{
  const c0 = await casino();
  let r = await run('lottery', '2');
  eq([r.ok, r.ticket?.n, r.ticket?.mine, r.ticket?.drawAt > Date.now(), !!r.note], [true, 2, 2, true, false], 'the first tickets: the answer says how many');
  eq((await casino()) - c0, -10, 'two tickets cost 10, as before');
  r = await run('lottery', '1');
  eq([r.ok, r.ticket?.n, r.ticket?.mine, !!r.note], [true, 1, 3, true], 'one more: three now (and the chat’s note as before)');
  eq((await casino()) - c0, -15, 'charged once each');
  eq((await db.doc('lottery/current').get()).exists || (await db.collection('lottery').get()).size > 0, true, 'the pot is there');
  const refused = await run('lottery', '99999');
  eq([!!refused.note, 'ticket' in refused], [true, false], 'too many: refused, no tickets in the answer');
  eq((await casino()) - c0, -15, 'and nothing charged');
  const c1 = await casino();
  r = await run('jackpot', '1');
  eq([r.ok, r.ticket?.mine, r.ticket?.left], [true, 1, 4], 'a jackpot ticket: one, four more today');
  r = await run('jackpot', '4');
  eq([r.ok, r.ticket?.mine, r.ticket?.left], [true, 5, 0], 'all five: none left');
  eq((await casino()) - c1, -25, 'five tickets cost 25, as before');
}

// ---- a casino bet ----
{
  const c0 = await casino();
  const r = await run('coinflip', '10', 'heads');
  const c = await card(r.id);
  eq([c.status, Math.abs(c.net)], ['done', 10], 'the result is on the card as soon as the call answers');
  eq((await casino()) - c0, c.net, 'and paid or charged in the same call');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
