// The 4.0 gate: 3.13–3.15 and the new coin rules are on only for the owner
// until he launches 4.0 (settings/controls.v4Live). Both coin rule sets
// (shared/coins.js coinRules), who has 4.0 (shared/v4.js, functions/v4.js),
// the version log filter (src/versionGate.js: a made-up log here, then the
// real src/changelog.js, whose 4.0.0 entry is gated until launch), and the
// 3.13 refusals that live in the shared rules (overfeeding, the pig, candy).
// At the 4.0 launch (the gate comes off 4.0.0 in src/changelog.js) the last
// checks, "the real log: 4.0.0 is gated" and the public release after it,
// fail on purpose: update them then, along with test-tour's 4.0 checks.
// The public release check names the newest public version, so it moves with
// each release until then.
// Run: node scripts/test-v4-gate.mjs
import * as C from '../functions/shared/coins.js';
import { capRob } from '../functions/shared/casino.js';
import { capMoney } from '../functions/shared/arcade.js';
import { buyCheck, capPays, readEntry } from '../functions/shared/market.js';
import * as L from '../functions/shared/loans.js';
import { askMove, startAsk, startGroupAsk } from '../functions/shared/coinRequests.js';
import { careAfter, petEdit, speciesFor, PET_ITEMS, SPECIES } from '../functions/shared/pets.js';
import { BOARD_GAMES } from '../functions/shared/boards.js';
import { SOON, V4_COMMANDS, V4_GAMES, V4_LAUNCH, autoLaunchAhead, autoLaunchDue, has4, v4Message, weekCounts } from '../functions/shared/v4.js';
import { launchFunctions } from '../functions/launch.js';
import { v4Functions } from '../functions/v4.js';
import { CHANGELOG } from '../src/changelog.js';
import { cmpVersion, isNewer, mergeLog, newSince, publicLog, topVersion, visibleLog } from '../src/versionGate.js';
import { COMMANDS, runCommand } from '../src/commands.js';
import { commandCfgFor, makeControls } from '../src/controls.js';

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const OLD = C.RULES_OLD;
const NEW = C.RULES_V4;
const OWNER = 'Asher Mosseri';
const roster = [OWNER, 'Leonard Brandt', 'Mia Chen'];

// ---------- the two rule sets ----------
eq(C.coinRules(true), NEW, 'coinRules(true) is 4.0');
eq(C.coinRules(false), OLD, 'coinRules(false) is from before');
eq([NEW.max, NEW.betLimit, NEW.scale], [1e6, true, false], '4.0: a million, bet limit, flat pay');
eq([OLD.max, OLD.betLimit, OLD.scale], [1e100, false, true], 'before: a googol, no bet limit, pay grows');

// Bets: no limit before 4.0, only the balance.
const cfg = C.coinSettings({});
eq(C.maxBet(10000, cfg, NEW), 1000, '4.0: biggest bet 1,000');
eq(C.maxBet(10000, cfg, OLD), Infinity, 'before: no biggest bet');
eq(C.betTooBig(5000, 10000, cfg, OLD), null, 'before: a 5,000 bet is fine');
eq(Array.isArray(C.betTooBig(5000, 10000, cfg, NEW)), true, '4.0: a 5,000 bet is too big');
eq(C.betTooBig(5000, 10000, cfg), C.betTooBig(5000, 10000, cfg, NEW), 'default rules are 4.0');

// The ceiling.
eq(C.ceilingRoom(5, OLD), 1e100, 'before: room up to a googol');
eq(C.ceilingRoom(999990, NEW), 10, '4.0: room up to a million');
eq(C.overCeiling(999990, 20, NEW), true, '4.0: 20 more is over');
eq(C.overCeiling(999990, 20, OLD), false, 'before: 20 more is fine');
eq(C.overCeiling(5e99, 4e99, OLD), false, 'before: under a googol is fine');
eq(C.overCeiling(5e99, 6e99, OLD), true, 'before: over a googol is over');
eq(C.overMax(OLD), 'That’s more than a googol.', 'before: over a googol text');
eq(C.overMax(NEW), 'That’s more than 1,000,000.', '4.0: over a million text');
eq(C.OVER_MAX, C.overMax(NEW), 'OVER_MAX is 4.0');
eq(C.ceilingNote('Mia Chen', undefined, OLD).error, 'That would put Mia over a googol coins.', 'before: ceiling note');
eq(C.ceilingNote('Mia Chen').error, 'That would put Mia over 1,000,000 coins.', '4.0: ceiling note');
eq(C.cappedText(OLD), ' (capped at a googol)', 'before: capped text');
eq(C.cappedText(NEW), ' (capped at 1,000,000)', '4.0: capped text');
eq(C.capWin(500, 999800, NEW), 200, '4.0: a win cut at a million');
eq(C.capWin(500, 999800, OLD), 500, 'before: the same win is paid');
eq(C.capWin(-50, 999800, NEW), -50, 'a loss is never cut');

// Pay that grows with your balance (before 4.0 only).
eq(C.scaledPay('task', 15, 1e12, OLD) > 15, true, 'before: a big balance pays more');
eq(C.scaledPay('task', 15, 1e12, NEW), 15, '4.0: the same for everyone');
eq(C.scaledPay('task', 15, 100, OLD), 15, 'before: a small balance pays the normal amount');
eq(C.scaledPay('task', 15, 9.99e99, OLD) <= C.ceilingRoom(9.99e99, OLD), true, 'before: scaled pay stays under a googol');
eq(typeof C.earnBalance, 'function', 'earnBalance is back for the rules from before');
eq(C.earnBalance([], Date.now()), 0, 'no history: 0');

// Gifts: the person they go to has the rules that count.
const gift = (amount, toBalance, toRules) => C.giftEntry('Leonard Brandt', { to: 'Mia Chen', amount }, { roster, balance: 1e40, toBalance, toRules });
eq(gift(2e6, 0, OLD).error, undefined, 'before: a 2,000,000 gift is fine');
eq(gift(2e6, 0, NEW).error, 'That’s more than 1,000,000.', '4.0: a 2,000,000 gift is too much');
eq(gift(1e30, 0, OLD).error, undefined, 'before: a googol-scale gift is fine');
eq(gift(100, 999950, NEW).error, 'That would put Mia over 1,000,000 coins.', '4.0: a gift past the ceiling');
eq(gift(100, 999950, OLD).error, undefined, 'before: the same gift is fine');
const group = C.groupGiftEntries('Leonard Brandt', { people: ['Mia Chen', OWNER], amount: 2e6, batch: 'b', group: 'Programming' }, { roster, balance: 1e9, balances: {}, rulesOf: (n) => (n === OWNER ? NEW : OLD) });
eq(group.error, 'That’s more than 1,000,000.', 'group gift: the owner (4.0) can’t take 2,000,000');
const group2 = C.groupGiftEntries('Leonard Brandt', { people: ['Mia Chen'], amount: 2e6, batch: 'b', group: 'x' }, { roster, balance: 1e9, balances: {}, rulesOf: () => OLD });
eq(group2.entries?.length, 1, 'group gift before 4.0: 2,000,000 is fine');

// Rob, multiplayer wins, tournament pays, entries.
const robbed = { amount: 100, theirs: -100, card: { amount: 100 } };
eq(capRob(robbed, 999950, 500, NEW, NEW).amount, 50, '4.0: a rob cut at the ceiling');
eq(capRob(robbed, 999950, 500, OLD, OLD).amount, 100, 'before: the same rob is paid');
const money = [{ name: 'Mia Chen', delta: 600, entry: { shown: 500, label: 'Connect four: won 500' } }];
eq(capMoney(money, { 'Mia Chen': 999900 }, () => NEW).capped['Mia Chen'], 0, '4.0: arcade win cut');
eq(capMoney(money, { 'Mia Chen': 999900 }, () => OLD).capped, {}, 'before: arcade win paid');
eq(capMoney(money, { 'Mia Chen': 999900 }).capped['Mia Chen'], 0, 'default capMoney is 4.0');
eq(capPays([{ name: 'Mia Chen', amount: 500 }], { 'Mia Chen': 999900 }, () => OLD)[0].amount, 500, 'before: a prize is paid');
eq(capPays([{ name: 'Mia Chen', amount: 500 }], { 'Mia Chen': 999900 }, () => NEW)[0].amount, 100, '4.0: a prize is cut');
eq(readEntry('2m', OLD).error, undefined, 'before: a 2m entry reads');
eq(typeof readEntry('2m', NEW).error, 'string', '4.0: a 2m entry is too much');

// Loans: the borrower's rules.
const lcfg = L.loanSettings({});
eq(L.cleanTerms({ amount: 2e6, term: 1, style: 'flat', rate: 10 }, { bank: true, cfg: lcfg, rules: NEW }).error, 'That’s more than 1,000,000.', '4.0: a 2,000,000 loan is too much');
eq(L.cleanTerms({ amount: 2e6, term: 1, style: 'flat', rate: 10 }, { bank: true, cfg: lcfg, rules: OLD }).error, undefined, 'before: a 2,000,000 loan is fine');
eq(L.lendProblem({ lender: 'Mia Chen', amount: 2e6, balance: 3e6, theirs: [], rules: OLD }), '', 'before: lending 2,000,000 is fine');
eq(L.lendProblem({ lender: 'Mia Chen', amount: 2e6, balance: 3e6, theirs: [], rules: NEW }), 'That’s more than 1,000,000.', '4.0: lending 2,000,000 is too much');

// Coin requests: the asker's rules.
eq(startAsk({ me: 'Mia Chen', to: 'Leonard Brandt', amount: 2e6, roster, active: true, rules: OLD }).error, undefined, 'before: asking for 2,000,000 is fine');
eq(startAsk({ me: 'Mia Chen', to: 'Leonard Brandt', amount: 2e6, roster, active: true, rules: NEW }).error, 'That’s more than 1,000,000.', '4.0: asking for 2,000,000 is too much');
eq(startGroupAsk({ me: 'Mia Chen', people: ['Leonard Brandt'], label: 'x', amount: 2e6, rules: OLD }).error, undefined, 'before: a group ask for 2,000,000 is fine');
const ask = startAsk({ me: 'Mia Chen', to: 'Leonard Brandt', amount: 500, roster, active: true, rules: NEW }).pub;
eq(!!askMove({ pub: ask, me: 'Leonard Brandt', move: 'pay', balance: 1000, toBalance: 999900, roster, toRules: NEW }).error, true, '4.0: paying an ask past the ceiling');
eq(askMove({ pub: ask, me: 'Leonard Brandt', move: 'pay', balance: 1000, toBalance: 999900, roster, toRules: OLD }).error, undefined, 'before: the same pay goes through');

// ---------- who has 4.0 ----------
eq(has4({}, true), true, 'the owner always has it');
eq(has4({}, false), false, 'nobody else before launch');
eq(has4(null, false), false, 'no controls doc: off');
eq(has4({ v4Live: true }, false), true, 'everyone after launch');
eq(has4({ v4Live: 'yes' }, false), false, 'only a real true launches it');
eq([...V4_GAMES].sort(), [...BOARD_GAMES, 'empire'].sort(), 'V4_GAMES: the board games and Parts Empire');
eq(V4_GAMES.includes('chess'), false, 'chess is older than 4.0');
for (const name of V4_COMMANDS) eq(COMMANDS.some((c) => c.name === name), true, `/${name} is a command`);
eq(SOON, 'Coming soon.', 'the refusal');

// The app's controls: who has it, their rules, and commands hidden without it.
const member = makeControls({}, false, [], false);
const owner = makeControls({}, true, [], true);
const ownerApplied = makeControls({ applyToMe: true }, false, [], true);
const live = makeControls({ v4Live: true }, false, [], false);
eq([member.v4, owner.v4, ownerApplied.v4, live.v4], [false, true, true, true], 'controls.v4: member, owner, owner with Apply to me, member after launch');
eq(member.rules, OLD, 'a member’s rules before launch');
eq(owner.rules, NEW, 'the owner’s rules');
eq(member.rulesFor(OWNER), NEW, 'the owner has 4.0 rules, seen by a member');
eq(owner.rulesFor('Mia Chen'), OLD, 'a member has the old rules, seen by the owner');
eq(live.rulesFor('Mia Chen'), NEW, 'after launch everyone has 4.0 rules');
const offFor = (c) => commandCfgFor({}, c).off || [];
eq(V4_COMMANDS.every((n) => offFor(member).includes(n)), true, 'board game commands hidden for a member');
eq(V4_COMMANDS.some((n) => offFor(owner).includes(n)), false, 'shown for the owner');
eq(V4_COMMANDS.some((n) => offFor(live).includes(n)), false, 'shown for everyone after launch');
eq(offFor(member).includes('chess'), false, 'chess stays');

// The weekly casino post: only once live, and only a whole week after the launch.
const mon = Date.UTC(2026, 11, 14, 5);
eq(weekCounts({ live: false, at: 0 }, mon), false, 'not live: no post');
eq(weekCounts({ live: true, at: mon - 3 * 86400000 }, mon), true, 'launched last week: this week counts');
eq(weekCounts({ live: true, at: mon + 3 * 86400000 }, mon), false, 'launched mid-week: that week doesn’t');
eq(weekCounts({ live: true, at: 0 }, mon), true, 'live with no launch time: counts');

// The server's v4For: cached about 20 seconds, the owner always.
{
  let doc = {};
  let reads = 0;
  let t = 0;
  const db = { doc: () => ({ get: async () => (reads++, { data: () => doc }) }) };
  const v4 = v4Functions({ db, owner: OWNER, clock: { now: () => t } });
  eq(await v4.v4For(OWNER), true, 'v4For: owner');
  eq(await v4.v4For('Mia Chen'), false, 'v4For: member before launch');
  eq((await v4.rulesFor('Mia Chen')).max, 1e100, 'rulesFor: member has a googol');
  doc = { v4Live: true, v4LiveAt: 5 };
  t = 10000;
  eq(await v4.v4For('Mia Chen'), false, 'within 20 s the cached answer stands');
  t = 21000;
  eq(await v4.v4For('Mia Chen'), true, 'after 20 s: launched');
  eq((await v4.rulesFor('Mia Chen')).max, 1e6, 'rulesFor after launch: a million');
  eq((await v4.state()).liveAt, 5, 'state has the launch time');
  eq(reads <= 3, true, 'reads are cached');
}

// 4.0 launches by itself: Monday, January 4, 2027 at 7:45 AM New York time.
{
  const at = V4_LAUNCH.at;
  const ny = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(at);
  eq(ny, 'Monday, January 4, 2027 at 7:45 AM', 'the launch time is 7:45 AM in New York on Jan 4');
  eq(autoLaunchDue({}, at - 60000), false, 'not a minute early');
  eq(autoLaunchDue({}, at), true, 'at 7:45 it launches');
  eq(autoLaunchDue({ v4Live: true, v4LiveAt: at - 9e6 }, at), false, 'already launched by hand: nothing');
  eq(autoLaunchDue({ v4Live: false, v4LiveAt: at + 1000 }, at + 2000), false, 'launched, then turned back off: stays off');
  eq(autoLaunchDue({}, at + 8 * 86400000), false, 'never after the week it was for');
  eq(autoLaunchAhead({}, at - 86400000), true, 'Controls says it’s coming');
  eq(autoLaunchAhead({ v4Live: true, v4LiveAt: 1 }, at - 86400000), false, 'not once it’s on');
  // The scheduled run: the coin reset first, then one transaction, launched once.
  const fake = (season) => {
    const st = { doc: { off: ['x'] }, season, writes: 0, cleared: 0, resets: 0 };
    const db = {
      doc: (path) => ({ get: async () => ({ data: () => (path === 'settings/coinSeason' ? st.season : st.doc) }) }),
      runTransaction: async (fn) => fn({ get: async () => ({ data: () => st.doc }), set: (_r, d) => ((st.writes += 1), (st.doc = { ...st.doc, ...d })) }),
    };
    return { st, db };
  };
  {
    const { st, db } = fake({ n: 1, from: 1 });
    const resetSeason = async () => ((st.resets += 1), (st.season = { n: 2, from: at + 3000 }), { ok: true, n: 2 });
    const { runLaunch } = launchFunctions({ db, timeZone: 'America/New_York', clear: () => (st.cleared += 1), resetSeason });
    eq((await runLaunch(at - 1000)).skipped, true, 'a run before 7:45 does nothing');
    eq(st.resets, 0, 'and resets nothing');
    const r = await runLaunch(at + 5000);
    eq([r.launched, r.season?.n], [true, 2], 'the first run after 7:45 starts the new coin season, then launches');
    eq([st.doc.v4Live, st.doc.v4LiveAt, st.doc.off], [true, at + 5000, ['x']], 'it writes what Launch 4.0 writes and keeps the rest');
    eq((await runLaunch(at + 300000)).skipped, true, 'the next run finds it on');
    eq([st.writes, st.cleared, st.resets], [1, 1, 1], 'one reset and one write in all');
  }
  {
    // The reset didn't go through (too much going on): 4.0 waits, the next run tries again.
    const { st, db } = fake({ n: 1, from: 1 });
    let fail = true;
    const resetSeason = async () => (fail ? { note: { title: 'Too much is going on to reset right now.' } } : ((st.resets += 1), (st.season = { n: 2, from: at + 300000 }), { ok: true, n: 2 }));
    const { runLaunch } = launchFunctions({ db, timeZone: 'America/New_York', resetSeason });
    const r = await runLaunch(at + 1000);
    eq([r.waiting, st.doc.v4Live, st.writes], [true, undefined, 0], 'a failed reset: no launch yet');
    fail = false;
    eq((await runLaunch(at + 300000)).launched, true, '5 minutes later it resets and launches');
    eq(st.resets, 1, 'reset once');
  }
  {
    // Reset done but the launch write was lost: the retry doesn't reset again.
    const { st, db } = fake({ n: 2, from: at + 2000 });
    const resetSeason = async () => ((st.resets += 1), { ok: true, n: 3 });
    const { runLaunch } = launchFunctions({ db, timeZone: 'America/New_York', resetSeason });
    eq((await runLaunch(at + 300000)).launched, true, 'a season from after 7:45 is this launch’s: launch without another reset');
    eq(st.resets, 0, 'no second reset');
  }
  {
    // Launched by hand before 7:45 (with or without a reset): nothing at all.
    const { st, db } = fake({ n: 1, from: 1 });
    st.doc = { v4Live: true, v4LiveAt: at - 9e6 };
    const resetSeason = async () => ((st.resets += 1), { ok: true });
    const { runLaunch } = launchFunctions({ db, timeZone: 'America/New_York', resetSeason });
    eq([(await runLaunch(at + 1000)).skipped, st.resets], [true, 0], 'already on: no reset, no write');
  }
}

// ---------- the version log ----------
// A copy of the log with 4.0.0 on top, gated (what the release manager will
// do in src/changelog.js; this test never touches that file).
const real = CHANGELOG;
const log = [{ version: '4.0.0', date: '2026-12-13', title: 'Version 4.0', gate: 'v4', items: ['Everything new.'] }, ...real.filter((v) => !v.gate && !/^3\.1[345]\./.test(v.version))];
const pub = log[1].version;
eq(cmpVersion('4.0.0', '3.15.0') > 0, true, '4.0.0 is newer than 3.15.0');
eq(cmpVersion('3.2.10', '3.2.9') > 0, true, 'numeric parts');
eq(cmpVersion('3.0', '3.0.0'), 0, '3.0 is 3.0.0');
eq(visibleLog(log, false).some((v) => v.version === '4.0.0'), false, 'no 4.0 without it');
eq(visibleLog(log, true)[0].version, '4.0.0', '4.0 first with it');
eq(topVersion(log, false), pub, 'the newest without a gate');
eq(topVersion(log, true), '4.0.0', 'the newest with it');
eq(newSince(log, pub, false), [], 'seen the newest public one: nothing new');
eq(newSince(log, '3.15.0', false), [], 'saw 3.15 before it became 4.0: nothing new before launch');
eq(newSince(log, '3.15.0', true).map((v) => v.version), ['4.0.0'], 'saw 3.15: 4.0 once it’s on');
eq(newSince(log, pub, true).map((v) => v.version), ['4.0.0'], 'saw the last public one: 4.0 once it’s on');
eq(newSince(log, '4.0.0', true), [], 'saw 4.0: nothing new');
eq(newSince(log, null, false).map((v) => v.version), [pub], 'a new device: just the newest');
eq(isNewer('4.0.0', '3.15.0'), true, 'seen moves up to 4.0');
eq(isNewer(pub, '3.15.0'), false, 'seen never moves back down');
eq(isNewer(pub, null), true, 'nothing seen yet');
const p = publicLog(log);
eq(p.release, pub, 'version.json release: the newest without a gate');
eq(p.changelog.some((v) => v.gate), false, 'version.json changelog: no gated entries');
eq(p.gated.map((v) => v.version), ['4.0.0'], 'version.json gated: 4.0.0 apart');
eq(mergeLog(p.changelog, p.gated).map((v) => v.version), log.map((v) => v.version), 'merged back in order');
eq(JSON.stringify(p).includes('4.0'), true, 'gated entries are in the file (the app filters them)');
eq(JSON.stringify({ release: p.release, changelog: p.changelog }).includes('"4.0.0"'), false, 'the public part never says 4.0.0');
eq(publicLog(real).gated.map((v) => [v.version, v.gate]), [['4.0.0', 'v4']], 'the real log: 4.0.0 is gated');
eq(publicLog(real).release, '3.12.0', 'so the public release stays 3.12.0 until launch');
eq(real.some((v) => /^3\.1[345]\./.test(v.version)), false, 'no 3.13–3.15 entries left (they are 4.0)');

// ---------- 3.13 in the shared rules ----------
const now = Date.UTC(2026, 11, 12, 18);
const full = { name: 'Biscuit', food: { v: 100, at: now }, fun: { v: 100, at: now } };
const meal = PET_ITEMS.find((x) => x.id === 'meal');
const toy = PET_ITEMS.find((x) => x.id === 'toy');
eq(careAfter(full, meal, now, { v4: false }).error, 'Biscuit is full.', 'before: a full pet is full');
eq(careAfter(full, toy, now, { v4: false }).error, 'Biscuit is full.', 'before: a full pet is full (fun)');
eq(careAfter(full, meal, now, { v4: false, extra: true }).food.v, 160, 'before: Feed anyway makes it chubby');
eq(careAfter({ ...full, food: { v: 158, at: now } }, meal, now, { v4: false, extra: true }).error, 'Biscuit can’t eat another bite.', 'before: stuffed');
eq(careAfter(full, meal, now, { v4: true }).food.v > 100, true, '4.0: food for a full pet makes it rounder');
eq(careAfter(full, meal, now).error, undefined, 'default is 4.0');
const hungry = { name: 'Biscuit', food: { v: 20, at: now }, fun: { v: 20, at: now } };
eq(careAfter(hungry, meal, now, { v4: false }).food.v, 80, 'before: a hungry pet eats as usual');
eq(speciesFor(false).some((s) => s.id === 'pig'), false, 'no pig to pick before 4.0');
eq(speciesFor(true).length, SPECIES.length, 'every species with 4.0');
eq(petEdit('adopt', { species: 'pig', name: 'Pinky' }, { me: 'Mia Chen', doc: null, now, v4: false }).note?.title, 'Pick a pet.', 'before: no pig adoption');
eq(petEdit('adopt', { species: 'pig', name: 'Pinky' }, { me: 'Mia Chen', doc: null, now, v4: true }).ok, true, '4.0: a pig');
eq(petEdit('adopt', { species: SPECIES.find((s) => s.id !== 'pig').id, name: 'Rex' }, { me: 'Mia Chen', doc: null, now, v4: false }).ok, true, 'before: other pets are fine');
const candy = { id: 'c1', name: 'Gum', price: 5, candy: true, stock: 3 };
eq(buyCheck('perk:c1', { me: 'Mia Chen', balance: 100, perk: candy, purchases: [], now, v4: false }).error, 'That isn’t for sale right now.', 'before: no candy');
eq(buyCheck('perk:c1', { me: 'Mia Chen', balance: 100, perk: candy, purchases: [], now, v4: true }).price, 5, '4.0: candy');
eq(buyCheck('perk:p1', { me: 'Mia Chen', balance: 100, perk: { id: 'p1', name: 'Music', price: 5 }, purchases: [], now, v4: false }).price, 5, 'before: perks still sell');
eq(buyCheck('pet:meal', { me: 'Mia Chen', balance: 100, pet: full, now, v4: false }).error, 'Biscuit is full.', 'buy: full before 4.0');
eq(buyCheck('pet:meal', { me: 'Mia Chen', balance: 100, pet: full, now, v4: false, extra: true }).price, 9, 'buy: Feed anyway before 4.0');
// Cat gear (4.0): nobody without it buys any.
eq(buyCheck('gear:cat-ears', { me: 'Mia Chen', balance: 100, now, v4: false }).error, SOON, 'before: no cat gear');
eq(buyCheck('gear:cat-ears', { me: 'Mia Chen', balance: 100, now }).error, SOON, 'not told: no cat gear');
eq(buyCheck('gear:cat-ears', { me: 'Mia Chen', balance: 100, now, v4: true }).price, 60, '4.0: cat gear');
// The Cat Cup (4.0): it's a tournament, so the 4.0 gate on tournaments covers it,
// and its card is one of the 4.0 messages.
{
  const T = await import('../functions/shared/tournament.js');
  const cup = T.create({ game: 'battle', signupEnds: now + 3600000 }, { by: 'Asher Mosseri', now, id: 'cup' });
  eq(v4Message({ id: 'cup', cmd: { name: 'tourney', status: 'signup', game: cup } }, 'Mia Chen'), true, 'before: the Cat Cup card is hidden');
  eq(T.isCup(cup) && cup.fee === 0, true, 'the Cat Cup never costs coins');
}
// The first-open flow (4.0): before 4.0 nobody gets it.
{
  const F = await import('../src/firstOpen.js');
  eq(F.inFlow({ four: false, rec: null, newHere: true, upgrading: true }), false, 'before: no first-open flow');
  eq(F.inFlow({ four: true, rec: null, newHere: false, upgrading: true }), true, '4.0: the first-open flow for someone upgrading');
}

// ---------- the app's /give and /request follow the rules ----------
{
  const ctx = (rulesFor) => ({
    actor: { name: 'Leonard Brandt' },
    roster,
    rulesFor,
    wallet: () => ({ balance: 1e40 }),
    gift: async (to, amount) => ({ ok: true, amount }),
    key: 'k',
    conv: 'arcade',
    isOn: () => true,
    commandCfg: {},
  });
  const give = COMMANDS.find((c) => c.name === 'give');
  const old = await runCommand({ cmd: give, args: '@Mia Chen 2m' }, ctx(() => OLD));
  eq(old.note?.title, undefined, '/give 2m before 4.0 goes through');
  const nw = await runCommand({ cmd: give, args: '@Mia Chen 2m' }, ctx(() => NEW));
  eq(nw.note?.title, 'That’s more than 1,000,000.', '/give 2m with 4.0 is too much');
}

// ---------- UI batch 2 (Feedback, Tasks header, Today tiles, Shifts) ----------
{
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const idx = read('functions/index.js');
  eq(/newRequestTitle\(first\(by\), after, await v4For\(to\)\)/.test(idx), true, 'server: the owner’s new-request note follows the owner’s 4.0');
  eq(/requestNews\(after\.status, await v4For\(by\)\)/.test(idx), true, 'server: status notes follow the sender’s 4.0');
  const rules = read('firestore.rules');
  eq(/get\('type', 'idea'\) in \['bug', 'idea', 'change'\]/.test(rules), true, 'rules: an old app’s request (no type) still saves');
  eq(/get\('tags', \[\]\) is list && request\.resource\.data\.get\('tags', \[\]\)\.size\(\) <= 3/.test(rules), true, 'rules: tags optional, 3 at most');
  eq(rules.length < 79000, true, `rules stay under the size they had room for (${rules.length} characters)`);
  const v4 = CHANGELOG.find((v) => v.version === '4.0.0');
  const ids = (v4?.tour || []).map((t) => t.id);
  eq(['tasks-mine', 'quick-add', 'auto-shifts'].every((id) => ids.includes(id)), true, 'the moved Tasks and Shifts pieces are toured only in 4.0.0');
  eq(CHANGELOG.filter((v) => v.version !== '4.0.0').some((v) => /\bFeedback\b/.test(JSON.stringify(v))), false, 'no public release mentions Feedback');
}

// ---------- the Arcade (4.0) ----------
{
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const A = await import('../functions/shared/arcadeHome.js');
  eq(v4Message({ id: 'share-result-c1-u1', cmd: { name: 'share', key: 'result-c1' }, four: true }, 'Mia Chen'), true, 'a share card is a 4.0 message');
  eq(A.arcadeRoute('chat:arcade', false), null, 'before: #arcade links stay #arcade');
  const v4 = CHANGELOG.find((v) => v.version === '4.0.0');
  const step = (v4?.tour || []).find((t) => t.id === 'arcade');
  eq([step?.view, step?.target], ['arcade', 'arcade-home'], 'the 4.0.0 tour has The Arcade');
  eq((v4?.tour || []).some((t) => ['chat:arcade', 'games'].includes(t.view)), false, 'no 4.0.0 step points at #arcade or the old games page');
  eq(CHANGELOG.filter((v) => v.version !== '4.0.0').some((v) => /The Arcade|Lounge/.test(JSON.stringify(v.tour || []))), false, 'only 4.0.0 tours the Arcade');
  const idx = read('functions/index.js');
  eq(/export const \{ arcadeShare \} = arcadeShareFunctions\(/.test(idx), true, 'server: the share function is there');
  eq(/arcadeShareFunctions\(\{[^}]*v4For/.test(idx), true, 'server: it gets the 4.0 check');
  const rules = read('firestore.rules');
  eq(/'share'/.test(rules), true, 'rules: share cards are the server’s');
  eq(/share-/.test(rules), true, 'rules: share- ids are the server’s');
  eq(rules.length < 79000, true, `rules stay under 79,000 characters (${rules.length})`);
}

// ---------- the Lab log page (4.0) ----------
{
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const L = await import('../functions/shared/labPage.js');
  const logId = '2026-12-15_mia-chen';
  eq(v4Message({ id: 'c1', by: 'Asher Mosseri', ...L.commentData({ logId, text: 'hi' }).data }, 'Mia Chen'), true, 'a comment on a log is a 4.0 message');
  eq(v4Message({ id: L.entryMsgId(logId), bot: true, labEntry: true, four: true, labLog: logId }, 'Mia Chen'), true, 'a log’s reactions message is a 4.0 message');
  eq(L.labRoute('chat:lab-log', false), null, 'before: #lab-log links stay #lab-log');
  eq(L.labRoute('chat:lab-log', true), { tab: 'days' }, 'with 4.0: #lab-log links open the Lab log page');
  const v4 = CHANGELOG.find((v) => v.version === '4.0.0');
  const step = (v4?.tour || []).find((t) => t.id === 'lablog-page');
  eq([step?.view, step?.target], ['lablog', 'lablog-page'], 'the 4.0.0 tour has the Lab log page');
  eq(CHANGELOG.filter((v) => v.version !== '4.0.0').some((v) => (v.tour || []).some((t) => t.view === 'lablog')), false, 'only 4.0.0 tours the Lab log page');
  const idx = read('functions/index.js');
  eq(/export const \{ labLogTools \} = labLogFunctions\(/.test(idx), true, 'server: the Lab log function is there');
  eq(/labLogFunctions\(\{[^}]*v4For/.test(idx), true, 'server: it gets the 4.0 check');
  const rules = read('firestore.rules');
  eq(/labNudges/.test(rules), false, 'rules: nudges are the server’s alone (no rule lets the app near them)');
  eq(rules.length < 79000, true, `rules stay under 79,000 characters (${rules.length})`);
}

// ---------- Season Wrapped (4.0) ----------
{
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const W = await import('../functions/shared/wrapped.js');
  const win = { sid: '2026', from: '2026-09-12', to: '2027-04-20' };
  const me = { name: 'Mia Chen', empty: false, title: W.TITLES.fixer, lab: { ms: 3.6e6 * 40, streakWeeks: 3 }, work: { tasks: 9 }, comp: { scouted: 0 }, fun: {} };
  const post = { id: W.WRAPPED_POST('2026'), by: 'Trotbot', bot: true, four: true, cmd: { name: 'share', key: W.shareKey('2026'), ...W.newsCard(win) } };
  eq(v4Message(post, 'Mia Chen'), true, 'Trotbot’s Wrapped post is a 4.0 message');
  eq(v4Message({ id: W.shareMsgId('2026', 'mia-chen'), by: 'Mia Chen', four: true, cmd: { name: 'share', key: W.shareKey('2026'), ...W.shareCard(me, win) } }, 'Mia Chen'), true, 'a shared Wrapped card is a 4.0 message');
  eq(W.openNote(win).open, 'wrapped', 'the notification opens the story');
  const idx = read('functions/index.js');
  eq(/export const \{ wrapped \} = wrappedFunctions\(/.test(idx), true, 'server: the Wrapped function is there');
  eq(/wrappedFunctions\(\{[^}]*v4For/.test(idx), true, 'server: it gets the 4.0 check');
  const fn = read('functions/wrapped.js');
  eq(/if \(!\(await v4For\(who\.me\)\)\) return note\(SOON\)/.test(fn), true, 'server: without 4.0 every Wrapped call says Coming soon');
  eq(/if \(to && \(await v4For\(to\)\)\) notes\.push/.test(fn), true, 'server: only 4.0 people get the notification');
  const ws = read('src/components/Workspace.jsx');
  eq(/useWrapped\(\{ store, actor, four,/.test(ws), true, 'app: Wrapped gets the 4.0 switch');
  eq(/wrapped=\{four && actor\.admin && store\.wrapped \?/.test(ws), true, 'app: the management section only with 4.0, for team management');
  const hub = read('src/components/wrapped/WrappedHub.jsx');
  eq(/const can = four && !!store\.subscribeWrapped/.test(hub), true, 'app: without 4.0, Wrapped isn’t even read');
  eq(/const on = can && state\.open === true/.test(hub), true, 'app: nothing shows until it’s open');
  const v4 = CHANGELOG.find((v) => v.version === '4.0.0');
  eq(JSON.stringify(v4?.tour || []).includes('wrapped'), false, 'no tour step for Wrapped');
  const rules = read('firestore.rules');
  eq(/'names', 'managers', 'wrapped'\]/.test(rules), true, 'rules: settings/wrapped is the server’s to write');
  eq(/match \/wrapped\//.test(rules), false, 'rules: no rule reaches the stored numbers (server only)');
  eq(rules.length < 79000, true, `rules stay under 79,000 characters (${rules.length})`);
}

// ---------- Kudos (4.0) ----------
{
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const K = await import('../functions/shared/kudos.js');
  const team = { roles: [{ name: 'Mia Chen' }, { name: 'Leonard Brandt' }] };
  eq(K.sendCheck({ me: 'Mia Chen', to: 'Leonard Brandt', text: 'Nice work', four: has4({}, false), team }).error, SOON, 'kudos before launch, not the owner: Coming soon');
  eq(K.sendCheck({ me: 'Mia Chen', to: 'Leonard Brandt', text: 'Nice work', four: has4({ v4Live: true }, false), team }).to, 'Leonard Brandt', 'kudos after launch: anyone');
  const idx = read('functions/index.js');
  eq(/export const \{ kudos \} = kudosFunctions\(/.test(idx), true, 'server: the kudos function is there');
  eq(/kudosFunctions\(\{[^}]*v4For/.test(idx), true, 'server: it gets the 4.0 check');
  const fn = read('functions/kudos.js');
  eq(/if \(!\(await v4For\(who\.me\)\)\) return note\(SOON\)/.test(fn), true, 'server: without 4.0 every kudos call says Coming soon');
  eq(/await v4For\(r\.kudos\.to\)/.test(fn), true, 'server: only 4.0 people get the notification');
  const rules = read('firestore.rules');
  eq(/match \/kudos\/\{id\} \{\s*allow read: if isMember\(\);\s*allow write: if false;/.test(rules), true, 'rules: kudos are the server’s to write');
  eq(rules.length < 79000, true, `rules stay under 79,000 characters (${rules.length})`);
}

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
