// 4.0 leaks the audit found (G1, G3, G4), through the shared pieces the app uses:
// - chat cards and posts that came with 4.0 are hidden without it (shared/v4.js v4Message),
//   but a jackpot card about the viewer still shows
// - typing a 4.0 command without 4.0 says "Coming soon." like the server (commandRules blocked, cfg.soon)
// - What's new: a seen version past everything visible counts as the newest visible (versionGate seenFor)
// Run: node scripts/test-gate-leaks.mjs
import { SOON, V4_COMMANDS, v4Message } from '../functions/shared/v4.js';
import { blocked } from '../functions/shared/commandRules.js';
import { commandCfgFor, makeControls } from '../src/controls.js';
import { CHANGELOG } from '../src/changelog.js';
import { newSince, seenFor, topVersion } from '../src/versionGate.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ME = 'Mia Chen';
const OWNER = 'Asher Mosseri';

// Chat.
eq(v4Message({ id: 'a', cmd: { name: 'checkers', status: 'open' }, by: OWNER }, ME), true, 'a board game card the owner started: hidden');
eq(v4Message({ id: 'a', cmd: { name: 'empire', status: 'open' }, by: OWNER }, ME), true, 'a Parts Empire card: hidden');
eq(v4Message({ id: 'a', cmd: { name: 'tourney', status: 'signup' }, by: OWNER }, ME), true, 'a tournament card: hidden');
eq(v4Message({ id: 'x', text: '🏆 Asher won Snake!', four: true, by: 'Trotbot' }, ME), true, 'a tournament result post: hidden');
eq(v4Message({ id: 'bigwin-m1', text: '💰 Asher just won big', by: 'Trotbot' }, ME), true, 'a big-win post: hidden');
eq(v4Message({ id: 'j1', cmd: { name: 'jackpot' }, by: OWNER, mentions: [] }, ME), true, 'someone else’s jackpot card: hidden');
eq(v4Message({ id: 'j2', cmd: { name: 'jackpot' }, by: ME, mentions: [] }, ME), false, 'my own jackpot tickets’ card: shows');
eq(v4Message({ id: 'j3', cmd: { name: 'jackpot', draw: {} }, by: 'Trotbot', mentions: [ME] }, ME), false, 'a jackpot draw I won: shows');
eq(v4Message({ id: 'c', cmd: { name: 'chess', status: 'open' }, by: OWNER }, ME), false, 'chess (from before 4.0): shows');
eq(v4Message({ id: 'r', cmd: { name: 'rps' }, by: ME }, ME), false, 'other games: show');
eq(v4Message({ id: 't', text: 'hi', by: ME }, ME), false, 'a plain message: shows');

// Commands.
const member = makeControls({}, false, [], false);
const owner = makeControls({}, false, [], true);
const cfgM = commandCfgFor({}, member);
for (const n of ['checkers', 'empire', 'tournament', 'jackpot']) eq(blocked(n, 'arcade', 'arcade', cfgM)?.title, SOON, `/${n} without 4.0: “Coming soon.”`);
eq(V4_COMMANDS.every((n) => (cfgM.off || []).includes(n)), true, 'still hidden from the / menu');
eq(blocked('slots', 'casino', 'arcade', cfgM), null, '/slots works as before');
const cfgO = commandCfgFor({ off: ['checkers'] }, owner);
eq(blocked('checkers', 'arcade', 'arcade', cfgO)?.title, '/checkers is turned off', 'with 4.0, a command turned off still says so');
eq(blocked('reversi', 'arcade', 'arcade', cfgO), null, 'with 4.0, the others work');

// What's new.
const top = topVersion(CHANGELOG, false);
eq(seenFor('3.15.0', '3.12.0'), '3.12.0', 'seen 3.15 while public, newest visible 3.12: counts as 3.12');
eq(seenFor('3.10.0', '3.12.0'), '3.10.0', 'seen something older: as it was');
eq(seenFor(null, '3.12.0'), null, 'nothing seen: as it was');
eq(seenFor('4.0.0', '4.0.0'), '4.0.0', 'with 4.0: as it was');
eq(newSince([{ version: '3.16.0' }, { version: '3.12.0' }], seenFor('3.15.0', '3.16.0')).map((v) => v.version), ['3.16.0'], 'a later public release shows for someone who saw 3.15');
eq(newSince(CHANGELOG, seenFor('3.15.0', top), false), [], 'nothing new when the newest visible was seen');

// Help never names owner-only tools (Controls, the "(Asher only)" tips), for anyone.
{
  const { readFileSync } = await import('node:fs');
  const help = readFileSync(new URL('../src/components/Help.jsx', import.meta.url), 'utf8');
  // Only the text people read: string and template literals.
  const text = [...help.matchAll(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g)].map((m) => m[0]).join('\n');
  eq(/\bControls\b/.test(text), false, 'Help: no mention of Controls');
  eq(/\bonly\)/.test(text), false, 'Help: no "(Asher only)" tips');
  eq(/Shutdown|Usage page|Barely used|Launch 4\.0/.test(text), false, 'Help: no other owner pages');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
