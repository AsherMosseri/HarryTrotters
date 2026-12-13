// The lab log a teammate owes (labLog.js missingLogDay, logsSince): only days
// whose logs the app has loaded can be owed, so an old day never asks again.
import { missingLogDay, logsSince, dayOf } from '../src/labLog.js';
import { checks } from './assert.mjs';

const { eq, done } = checks();
const at = (day, h) => new Date(`${day}T${String(h).padStart(2, '0')}:00`).getTime();
const shift = (person, day, h = 16, hours = 2) => ({ person, start: at(day, h), end: at(day, h + hours) });
const log = (person, day) => ({ person, day });

const now = at('2026-11-30', 6);
const since = logsSince(now);
eq(since, '2026-10-31', 'since is 30 days back');
eq(logsSince(at('2026-11-15', 12)), '2026-10-16', 'since in mid month is the 1st');
eq(logsSince(at('2026-12-31', 12)), '2026-12-01', 'since on the 31st is the 1st');

// The bug: a log on Oct 29 exists but isn't loaded (before since).
const shifts = [shift('Matthew', '2026-10-29'), shift('Matthew', '2026-11-20')];
const loaded = [log('Matthew', '2026-11-20')];
eq(missingLogDay('Matthew', shifts, loaded), '2026-10-29', 'old day without since looks owed (the old bug)');
eq(missingLogDay('Matthew', shifts, loaded, since), null, 'old day with since is not owed');
eq(missingLogDay('Matthew', [...shifts, shift('Matthew', '2026-11-27')], loaded, since), '2026-11-27', 'a recent day with no log is still owed');
eq(missingLogDay('Matthew', [shift('Matthew', '2026-10-31')], [], since), '2026-10-31', 'since day itself counts');
eq(missingLogDay('Matthew', [shift('Matthew', '2026-11-27')], [log('Matthew', '2026-11-27')], since), null, 'just saved counts as written');
eq(missingLogDay('Matthew', [shift('Matthew', '2026-11-27')], [log('Michael', '2026-11-27')], since), '2026-11-27', 'someone else\'s log does not count');
eq(missingLogDay('Matthew', [{ person: 'Matthew', start: at('2026-11-27', 16), end: at('2026-11-27', 16) + 10 * 60000 }], [], since), null, 'short shift is not owed');
eq(missingLogDay('Matthew', [{ person: 'Matthew', start: at('2026-11-27', 16) }], [], since), null, 'running shift is not owed');
eq(missingLogDay('Michael', [shift('Michael', '2026-11-25'), shift('Michael', '2026-11-03')], [], since), '2026-11-03', 'earliest owed day first');
eq(dayOf(at('2026-11-03', 23)), '2026-11-03', 'dayOf');

done();
