// The practice match clock (src/matchTimer.js): the periods and their
// names, the seconds shown, the sounds between periods (never twice across a
// pause), start/pause/reset, and "Log this run"'s drive team.
// Run: node scripts/test-match-timer.mjs
import * as T from '../src/matchTimer.js';

let passes = 0;
let failures = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const at = (s) => T.phaseAt(s * 1000);

// ---------- periods ----------
eq(T.MATCH_S, 158, 'a match is 2:38 of clock');
eq(at(0).key, 'ready', 'before starting: ready');
eq(at(0).left, 30, 'ready shows 0:30');
eq(at(0.01).key, 'auto', 'the first moment is Auto');
eq(at(0.01).left, 30, 'Auto starts at 0:30');
eq(at(0.5).label, 'Auto', 'Auto is called Auto, like the Match log');
eq(at(29.2).left, 1, 'Auto rounds up: 0:01 until it ends');
eq(at(30).key, 'transition', 'at 30 s: the transition');
eq(at(30).left, 8, 'the transition starts at 8');
eq(at(37.9).left, 1, 'and counts down to 1');
eq(at(38).key, 'teleop', 'at 38 s: TeleOp');
eq(at(38).label, 'TeleOp', 'TeleOp is called TeleOp, like the Match log');
eq(at(38).left, 120, 'TeleOp starts at 2:00');
eq(at(127.9).key, 'teleop', '0:31 left is still TeleOp');
eq(at(128).key, 'endgame', '0:30 left: Endgame');
eq(at(128).label, 'Endgame', 'Endgame is called Endgame, like the Match log');
eq(at(128).left, 30, 'the clock keeps counting TeleOp down through Endgame');
eq(at(157.5).left, 1, 'last second');
eq(at(158).key, 'done', 'at 2:38: time’s up');
eq(at(999).key, 'done', 'and stays up');
eq(at(-5).key, 'ready', 'a negative time is ready');
eq(T.phaseAt(NaN).key, 'ready', 'junk is ready');
// Every second of a match is in exactly one period, and the clock never goes up within one.
let last = null;
let ok = true;
for (let ms = 10; ms < 158000; ms += 250) {
  const p = T.phaseAt(ms);
  if (last && last.key === p.key && p.left > last.left) ok = false;
  if (p.left < 0 || p.left > 120) ok = false;
  last = p;
}
eq(ok, true, 'the clock only counts down inside a period');

eq(T.clockText(120), '2:00', '2:00');
eq(T.clockText(30), '0:30', '0:30');
eq(T.clockText(8), '0:08', '0:08');
eq(T.clockText(0), '0:00', '0:00');

// ---------- sounds ----------
eq(T.cuesBetween(0, 16), ['start'], 'the first tick: the start sound');
eq(T.cuesBetween(16, 1000), [], 'nothing in the middle of Auto');
eq(T.cuesBetween(29990, 30010), ['autoEnd'], 'end of Auto');
eq(T.cuesBetween(37990, 38010), ['teleop'], 'TeleOp starts');
eq(T.cuesBetween(127990, 128010), ['endgame'], 'Endgame');
eq(T.cuesBetween(157990, 158000), ['end'], 'the end');
eq(T.cuesBetween(0, 158000), ['start', 'autoEnd', 'teleop', 'endgame', 'end'], 'a whole match in one jump: each sound once, in order');
eq(T.cuesBetween(30000, 30000), [], 'standing still: nothing');
eq(T.cuesBetween(40000, 20000), [], 'going backward (reset): nothing');
eq(T.cuesBetween(30000, 30500), [], 'resuming right at 30 s doesn’t replay the end of Auto');
eq(T.CUES.map((c) => c.cue), ['start', 'autoEnd', 'teleop', 'endgame', 'end'], 'five different sounds');
// Ticking through a whole match at 60 fps plays each sound exactly once.
const heard = [];
for (let ms = 0; ms < 160000; ms += 16.7) heard.push(...T.cuesBetween(ms, Math.min(158000, ms + 16.7)));
eq(heard, ['start', 'autoEnd', 'teleop', 'endgame', 'end'], 'ticking: every sound once');

// ---------- start, pause, reset ----------
let c = T.STOPPED;
eq(T.elapsed(c, 1000), 0, 'stopped: 0');
c = T.start(c, 1000);
eq(T.elapsed(c, 6000), 5000, 'running 5 s');
eq(T.start(c, 3000), c, 'start while running changes nothing (a double tap)');
c = T.pause(c, 6000);
eq(T.elapsed(c, 60000), 5000, 'paused: the clock stays');
eq(T.pause(c, 7000), c, 'pause while paused changes nothing');
c = T.start(c, 60000);
eq(T.elapsed(c, 61000), 6000, 'resumes where it was');
eq(T.elapsed(c, 10 ** 9), 158000, 'never past the end');
eq(T.start(T.pause(c, 10 ** 9), 10 ** 9 + 5).since, null, 'a finished match doesn’t start again without a reset');
eq(T.elapsed(T.STOPPED, 5), 0, 'reset is back to 0');
eq(T.elapsed({ base: 0, since: 5000 }, 4000), 0, 'a clock that jumps back never counts below where it was');

// ---------- Log this run ----------
const team = { drivers: ['Seb Ramos', 'Jackson Lucks'], coach: 'Asher Mosseri', human: '' };
const runs = [
  { id: 'a', date: '2026-12-01', createdAt: 5, roles: { driver: 'Old Driver', operator: '', coach: '', human: '' } },
  { id: 'b', date: '2026-12-10', createdAt: 1, roles: { driver: 'Maya Cohen', operator: 'Sam Lee', coach: '', human: '' } },
  { id: 'c', date: '2026-12-10', createdAt: 2, roles: { driver: 'Sam Lee', operator: 'Maya Cohen', coach: 'Asher Mosseri', human: '' } },
  { id: 'd', date: '2026-12-11', createdAt: 9, drivers: ['Only Drivers'] },
];
const r = T.runFromTimer(runs, team, '2026-12-12');
eq(r.type, 'practice', 'a practice run');
eq(r.date, '2026-12-12', 'today');
eq(r.roles, { driver: 'Sam Lee', operator: 'Maya Cohen', coach: 'Asher Mosseri', human: '' }, 'the drive team from the newest run with roles (same day: logged last)');
eq(T.runFromTimer([], team, '2026-12-12').roles, { driver: 'Seb Ramos', operator: 'Jackson Lucks', coach: 'Asher Mosseri', human: '' }, 'no runs: the pit screen’s drive team');
eq(T.runFromTimer(undefined, null, '2026-12-12').roles, { driver: '', operator: '', coach: '', human: '' }, 'nothing at all: empty roles');
eq('id' in r, false, 'a new run (no id), so the form says Log a run');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
