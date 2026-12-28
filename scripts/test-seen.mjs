// "Seen" follows the account, not the device (src/seen.js): what this device
// knows and what the account knows are put together (the furthest of the two),
// what the account is missing is carried over once, only a brand new account
// gets the welcome, and nothing is decided until the account's copy is in.
// Run: node scripts/test-seen.mjs
import { readFileSync } from 'node:fs';
import * as S from '../src/seen.js';
import * as F from '../src/firstOpen.js';
import { isNewer, seenFor } from '../src/versionGate.js';
import { pickerDue } from '../functions/shared/winter.js';

let pass = 0;
let fail = 0;
const eq = (got, want, what) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else {
    fail++;
    console.log(`FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const DAY = 86400000;
const NOW = Date.parse('2027-01-04T20:00:00Z');

// ---- junk and empty ----
eq(S.cleanSeen(null), {}, 'nothing saved');
eq(S.cleanSeen('junk'), {}, 'a broken record is empty');
eq(S.cleanSeen({ version: 7, flow: 'x', tips: [], coin: 'a', welcome: true }), {}, 'fields of the wrong kind are dropped');

eq(S.cleanSeen({ look: { picks: { palette: { v: '"forest"', at: null }, season: { v: 'null', at: '999' }, theme: { v: '"dark"', at: { toString: 1 } } } } }), {}, 'a look with a time that isn’t a number is dropped');
eq(S.mergeSeen({ look: { picks: { theme: { v: '"dark"', at: { toString: 1 } } } } }, { look: { picks: { theme: { v: '"light"', at: 5 } } } }).look.picks.theme.at, 5, '…and never stops a rename');

// ---- what this device knows ----
eq(S.deviceSeen({ version: null, welcomed: true, now: NOW }), {}, 'a shared iPad where someone else saw the welcome says nothing about you');
eq(S.deviceSeen({ version: '3.12.0', welcomed: true, now: NOW }), { welcome: NOW, version: '3.12.0' }, 'you used 3.12 here: the welcome and the version');
eq(S.deviceSeen({ version: '3.12.0', welcomed: true, newHere: 'due', now: NOW }), { version: '3.12.0' }, 'new on a shared iPad: the welcome someone else saw isn’t yours');
eq(S.deviceSeen({ version: '4.0.0', welcomed: true, newHere: 'seen', now: NOW }).welcome, NOW, 'new here, and you saw it');
eq(S.deviceSeen({ version: '4.0.0', welcomed: true, flow: { hello: 1, look: 2, notify: 3, locate: 4, tour: 5, done: 5 }, now: NOW }).flow, { hello: 1, look: 2, tour: 5 }, 'the phone’s own questions (notifications, location) stay on the device');
eq(S.deviceSeen({ version: '4.0.0', look: { first: true, season: '2026' }, welcomed: true, now: NOW }).look, { first: true, season: '2026' }, 'an answered look picker');
eq(S.deviceSeen({ version: '4.0.0', welcomed: true, coin: 2, tips: { shifts: 9 }, now: NOW }), { welcome: NOW, version: '4.0.0', coin: 2, tips: { shifts: 9 } }, 'the coin season card and page tips');

// ---- together: the furthest of the two ----
eq(S.mergeSeen({ version: '3.12.0' }, { version: '4.0.0' }).version, '4.0.0', 'the newer version seen anywhere');
eq(S.mergeSeen({ version: '3.12.0' }, { version: '3.9.0' }).version, '3.12.0', '3.12 is newer than 3.9');
eq(S.mergeSeen({ flow: { hello: 5 } }, { flow: { hello: 3, tour: 4 } }).flow, { hello: 3, tour: 4 }, 'a step answered anywhere is answered');
eq(S.mergeSeen({ tips: { a: 1 } }, { tips: { b: 2 } }).tips, { a: 1, b: 2 }, 'tips seen on either');
eq(S.mergeSeen({ tips: { start: 9, a: 5 } }, { tips: { start: 1, a: 2 } }).tips, { start: 9, a: 5 }, 'tips: the latest time (showing them again moves the start)');
eq(S.mergeSeen({ coin: 1 }, { coin: 3 }).coin, 3, 'the newest coin season card');
eq(S.mergeSeen({ look: { first: true, season: '2027' } }, { look: { first: true, season: '2026' } }).look, { first: true, season: '2027' }, 'the newest winter answered');
const colors = (v, at) => ({ look: { picks: { palette: { v, at } } } });
eq(S.mergeSeen(colors('new', 9), colors('old', 5)).look, colors('new', 9).look, 'the last look picked wins');
eq(S.mergeSeen(colors('device', 2), colors('account', 2)).look, colors('account', 2).look, 'no times: the account’s stays');
eq(S.mergeSeen(colors('device', 2), colors('guess', 0)).look, colors('device', 2).look, '…unless that was only a guess');
eq(S.seenPatch(S.mergeSeen(colors('guess', 0), colors('theirs', 2)), colors('theirs', 2)), null, 'a guess never replaces a look that’s there');
eq(S.seenPatch(S.mergeSeen(colors('guess', 0), {}), {}), colors('guess', 0), '…and is saved when there’s none');
eq(S.cleanSeen({ look: { picks: { palette: { v: 5, at: 1 }, theme: { v: 'x' }, other: { v: 'x', at: 1 }, season: 'x' } } }), {}, 'a look of the wrong kind is left out');

// ---- carrying it over: only what the account is missing ----
const device = { welcome: NOW, version: '3.12.0' };
eq(S.seenPatch(S.mergeSeen(device, {}), {}), device, 'the first time: the device’s flags go to the account');
eq(S.seenPatch(S.mergeSeen(device, device), device), null, 'after that: nothing to write');
eq(S.seenPatch(S.mergeSeen({ welcome: NOW + 5, version: '3.12.0' }, device), device), null, 'a later time for the same thing isn’t a write');
eq(S.seenPatch(S.mergeSeen({ tips: { a: 1, b: 2 } }, { tips: { a: 1 } }), { tips: { a: 1 } }), { tips: { b: 2 } }, 'only the new tip');
eq(S.seenPatch(S.mergeSeen({ tips: { start: 9 } }, { tips: { start: 1 } }), { tips: { start: 1 } }), { tips: { start: 9 } }, 'tips started over: saved');
eq(S.seenPatch(S.mergeSeen({ version: '3.12.0' }, { version: '4.0.0' }), { version: '4.0.0' }), null, 'an old device never takes the account back');

// ---- when the account has answered ----
{
  const hear = (...list) => list.reduce(S.heard, S.HEARD_NOTHING);
  const snap = (o) => ({ seen: {}, had: false, loaded: true, pending: false, ...o });
  eq(hear(snap({ had: true, loaded: false, pending: true })).loaded, false, 'offline, with the app’s own first write in the copy: no answer yet');
  eq(hear(snap({ had: true, loaded: true, pending: true })).loaded, false, 'the server answered, but what’s there is still our own write: no answer yet');
  const fresh = hear(snap({ loaded: false }), snap(), snap({ had: true, pending: true }), snap({ had: true }));
  eq([fresh.loaded, fresh.had, fresh.exists], [true, false, true], 'the server said there was nothing: brand new, even once the app has written');
  eq(hear(snap({ had: true, loaded: false }), snap({ had: true })).had, true, 'an existing member: there was a record');
  eq(hear(snap(), snap({ loaded: false })).loaded, true, 'going offline later doesn’t undo the answer');
  eq([S.maySaveReads({ loaded: false, mine: false }), S.maySaveReads({ loaded: true, mine: false }), S.maySaveReads({ loaded: false, mine: true })], [false, true, true], 'their chat reads wait for that answer, only on a device they haven’t used');
}

// ---- who is brand new ----
const kind = (o) => S.accountKind({ loaded: true, had: false, seen: {}, mine: false, peopleIn: true, joined: NOW - 60000, newHere: null, now: NOW, ...o });
eq(kind({}), 'new', 'just joined, nothing on the account: brand new');
eq(kind({ joined: null }), 'new', 'no join date yet: brand new');
eq(kind({ loaded: false }), 'wait', 'offline, or the read failed: not decided, so no welcome');
eq(kind({ loaded: false, newHere: 'due' }), 'wait', 'even for someone new here: they may have seen it on another device');
eq(kind({ peopleIn: false }), 'wait', 'the team list isn’t in yet');
eq(kind({ had: true }), 'known', 'their chats were read before: not new');
eq(kind({ joined: NOW - 30 * DAY }), 'known', 'joined a month ago: not new, even with nothing saved');
eq(kind({ mine: true }), 'known', 'used the app on this device before');
eq(kind({ seen: { version: '3.12.0' }, had: true }), 'known', 'flags on the account');
eq(kind({ had: true, newHere: 'due' }), 'new', 'new, and closed the app before the welcome: still gets it');
eq(kind({ had: true, newHere: 'due', seen: { welcome: 5 } }), 'known', '…unless they saw it on another device since');
eq(kind({ had: true, newHere: 'seen' }), 'known', 'and not again once seen');

// ---- the first open, from start to end, for each kind of person ----
// What Workspace.jsx does with it: the cards someone gets, in order.
function firstOpen({ four, device: dev = {}, account = {}, had = true, loaded = true, joined = NOW - 90 * DAY, push = 'off', preview = false }) {
  const mineSeen = S.deviceSeen({ now: NOW, ...dev });
  const all = S.mergeSeen(mineSeen, account);
  const who = S.accountKind({ loaded: loaded && !preview, had, seen: account, mine: S.usedHere(dev), peopleIn: true, joined, newHere: dev.newHere, now: NOW });
  const top = four ? '4.0.0' : '3.12.0';
  const seen = seenFor(all.version || null, top);
  let rec = F.withAccount(dev.flow, all.flow);
  let look = all.look;
  let ver = seen;
  let hello = who === 'new' && !all.welcome;
  const cards = [];
  for (let i = 0; i < 12; i++) {
    const upgrading = who === 'known' && isNewer('4.0.0', ver);
    const flow = F.inFlow({ four, preview, held: who === 'wait', rec, newHere: hello, upgrading });
    const due = F.flowDue({ flow, rec, newHere: hello, upgrading, lookDue: who !== 'wait' && pickerDue({ four, themesOn: true, preview, day: '2027-01-04', record: look }), push, locOn: true, locPerm: 'prompt', offer: true });
    let id = F.FLOW.find((x) => due[x]);
    if (!four && hello) id = 'hello';
    if (!id) break;
    cards.push(id === 'hello' ? (hello ? 'welcome' : '4.0 is here') : id);
    if (id === 'hello' && hello) {
      hello = false;
      ver = top;
    }
    if (id === 'look') look = { first: true, season: '2026' };
    if (id === 'tour') ver = top;
    if (four) rec = F.markDone(rec, id, NOW);
  }
  return cards;
}
const used312 = { version: '3.12.0', welcomed: true };
const finished = { welcome: 1, version: '4.0.0', flow: { hello: 1, look: 1, tour: 1 }, look: { first: true, season: '2026' } };
eq(firstOpen({ four: true, had: false, joined: NOW - 60000 }), ['welcome', 'look', 'notify', 'locate', 'tour'], 'a brand new account with 4.0');
eq(firstOpen({ four: false, had: false, joined: NOW - 60000 }), ['welcome'], 'a brand new account before launch');
eq(firstOpen({ four: true, device: used312, account: {} }), ['4.0 is here', 'look', 'notify', 'locate', 'tour'], 'used 3.12 on this device: no welcome');
eq(firstOpen({ four: true, account: { welcome: 1, version: '3.12.0' } }), ['4.0 is here', 'look', 'notify', 'locate', 'tour'], 'used 3.12, now at the new address: 4.0 once, no welcome');
eq(firstOpen({ four: true, account: {} }), ['4.0 is here', 'look', 'notify', 'locate', 'tour'], 'on the team already, nothing saved: 4.0 once, never the welcome');
eq(firstOpen({ four: true, account: finished }), ['notify', 'locate'], 'finished 4.0 on another device: only this phone’s own questions');
eq(firstOpen({ four: true, account: finished, push: 'on' }), ['locate'], 'notifications already on here: not asked');
eq(firstOpen({ four: true, account: { ...finished, flow: { hello: 1, look: 1 }, version: '3.12.0' } }), ['notify', 'locate', 'tour'], 'stopped partway on another device: it goes on from there');
eq(firstOpen({ four: true, loaded: false }), [], 'offline on a new device: nothing');
eq(firstOpen({ four: true, loaded: false, device: used312 }), [], 'offline on an old device: nothing until the account says so');
eq(firstOpen({ four: false, account: { welcome: 1, version: '3.12.0' } }), [], 'a member before launch, on a new device: nothing');
eq(firstOpen({ four: true, preview: true }), [], 'the owner looking as someone else: nothing');
eq(firstOpen({ four: true, device: { version: '4.0.0', welcomed: true, look: { first: true, season: '2026' }, flow: { hello: 1, look: 1, notify: 1, locate: 1, tour: 1, done: 1 } } }), [], 'finished it on this device: nothing');
eq(F.withAccount({ hello: 4, notify: 5 }, { hello: 2, tour: 3 }), { hello: 2, notify: 5, tour: 3 }, 'the device’s record with the account’s steps');

// ---- the store: only your own record, never the reads ----
{
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const fb = read('src/data/firebaseStore.js');
  const save = /saveSeen\(owner, seen\) \{([\s\S]*?)\n {2}\}/.exec(fb)?.[1] || '';
  eq(/doc\(db, 'chatReads', personId\(owner\)\)/.test(save), true, 'saved on the person’s own chatReads record (its rule already lets only them)');
  eq(/reads/.test(save.replace(/chatReads/g, '')), false, 'saving never sends reads (an empty map would wipe them)');
  eq(/saveSeen/.test(read('src/data/needsServer.js')), true, 'a flag waiting to send isn’t counted as a change of yours');
  eq(/match \/chatReads\/\{id\} \{\s*allow read: if isMember\(\) && id == myId\(\);/.test(read('firestore.rules')), true, 'rules: only you read it');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
