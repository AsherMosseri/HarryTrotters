// The lab log a teammate owes (labLog.js missingLogDay, logsSince): only days
// whose logs the app has loaded can be owed, so an old day never asks again.
import { missingLogDay, logsSince, dayOf } from '../src/labLog.js';

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else (fail++, console.log('FAIL', name, 'got', got, 'want', want));
};
const at = (day, h) => new Date(`${day}T${String(h).padStart(2, '0')}:00`).getTime();
const shift = (person, day, h = 16, hours = 2) => ({ person, start: at(day, h), end: at(day, h + hours) });
const log = (person, day) => ({ person, day });

const now = at('2026-11-30', 6);
const since = logsSince(now);
eq('since is 30 days back', since, '2026-10-31');
eq('since in mid month is the 1st', logsSince(at('2026-11-15', 12)), '2026-10-16');
eq('since on the 31st is the 1st', logsSince(at('2026-12-31', 12)), '2026-12-01');

// The bug: a log on Oct 29 exists but isn't loaded (before since).
const shifts = [shift('Matthew', '2026-10-29'), shift('Matthew', '2026-11-20')];
const loaded = [log('Matthew', '2026-11-20')];
eq('old day without since looks owed (the old bug)', missingLogDay('Matthew', shifts, loaded), '2026-10-29');
eq('old day with since is not owed', missingLogDay('Matthew', shifts, loaded, since), null);
eq('a recent day with no log is still owed', missingLogDay('Matthew', [...shifts, shift('Matthew', '2026-11-27')], loaded, since), '2026-11-27');
eq('since day itself counts', missingLogDay('Matthew', [shift('Matthew', '2026-10-31')], [], since), '2026-10-31');
eq('just saved counts as written', missingLogDay('Matthew', [shift('Matthew', '2026-11-27')], [log('Matthew', '2026-11-27')], since), null);
eq('someone else\'s log does not count', missingLogDay('Matthew', [shift('Matthew', '2026-11-27')], [log('Michael', '2026-11-27')], since), '2026-11-27');
eq('short shift is not owed', missingLogDay('Matthew', [{ person: 'Matthew', start: at('2026-11-27', 16), end: at('2026-11-27', 16) + 10 * 60000 }], [], since), null);
eq('running shift is not owed', missingLogDay('Matthew', [{ person: 'Matthew', start: at('2026-11-27', 16) }], [], since), null);
eq('earliest owed day first', missingLogDay('Michael', [shift('Michael', '2026-11-25'), shift('Michael', '2026-11-03')], [], since), '2026-11-03');
eq('dayOf', dayOf(at('2026-11-03', 23)), '2026-11-03');

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
