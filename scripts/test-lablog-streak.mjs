// The Lab log page's "lab days logged in a row" (functions/shared/labPage.js
// logStreakState). It showed 2 on the Days tab and 11 a minute later on the
// Team tab: the count used only the logs loaded so far (the last 30 days,
// more as you scroll or open an older week), so the first lab day older than
// that looked unlogged and ended the streak. Now the count says when it
// reaches days whose logs aren't loaded yet (known: false), and the page
// loads further back before it shows a number. The rules themselves
// (logStreak) don't change.
import * as L from '../functions/shared/labPage.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const at = (day, h) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime();
const ME = 'Sam Rivera';
const log = (day) => ({ id: `${day}_sam-rivera`, person: ME, day, at: at(day, 18) });
const shift = (day) => ({ id: `s-${day}`, person: ME, start: at(day, 15), end: at(day, 17) });
// Eleven school days in a row, at the lab and logged, Nov 30 to Dec 14.
const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14'];
// Before them, Nov 25: at the lab, no log (ends the streak).
const shifts = [shift('2026-11-25'), ...days.map(shift)];
const logs = days.map(log);
const now = at('2026-12-15', 9);

eq(L.logStreak(ME, { shifts, logs, now }), 11, 'all logs loaded: 11 in a row (the right number)');
// The page on open: logs only from Dec 7 on.
const loaded = logs.filter((l) => l.day >= '2026-12-07');
eq(L.logStreak(ME, { shifts, logs: loaded, now }), 6, 'the old count with only the recent logs: 6 (it showed too few)');
eq(L.logStreakState(ME, { shifts, logs: loaded, now, loadedFrom: '2026-12-07' }), { n: 6, known: false }, 'only recent logs: not known yet (it reaches Dec 4, not loaded)');
eq(L.logStreakState(ME, { shifts, logs: logs.filter((l) => l.day >= '2026-11-16'), now, loadedFrom: '2026-11-16' }), { n: 11, known: true }, 'loaded far enough back: 11, known');
eq(L.logStreakState(ME, { shifts, logs, now, loadedFrom: L.LAB_LOG_START_DAY }), { n: 11, known: true }, 'everything since the lab log started: known');
eq(L.logStreakState(ME, { shifts, logs, now }), { n: 11, known: true }, 'no loadedFrom: all logs are there');
// A streak that already ended inside the loaded days is known at once.
const gap = logs.filter((l) => l.day !== '2026-12-10');
eq(L.logStreakState(ME, { shifts, logs: gap.filter((l) => l.day >= '2026-12-07'), now, loadedFrom: '2026-12-07' }), { n: 2, known: true }, 'a missed school day inside the loaded days: known right away (2)');
// Nobody at the lab lately: 0, known.
eq(L.logStreakState('Nobody', { shifts, logs, now, loadedFrom: '2026-12-07' }), { n: 0, known: true }, 'no lab days: 0, known');
// A lab day before the loaded days that isn't a school day can't end it,
// but whether it was logged is still unknown, and so is everything before it.
eq(L.logStreakState(ME, { shifts: [shift('2026-12-05'), shift('2026-12-07')], logs: [log('2026-12-07')], now, loadedFrom: '2026-12-07' }).known, false, 'an unloaded Saturday: still not known');
ok(L.logStreakState(ME, { shifts, logs: loaded, now, loadedFrom: '2026-12-07' }).n <= L.logStreak(ME, { shifts, logs, now }), 'a count that isn’t known yet is never more than the real one');
// ---------- what the badge shows when loading goes wrong ----------
const part = L.logStreakState(ME, { shifts, logs: loaded, now, loadedFrom: '2026-12-07' });
eq(L.streakShown(part, { ready: true }), null, 'still loading older logs: "…"');
eq(L.streakShown(part, { ready: true, failed: true }), { n: 6, exact: false }, 'older logs failed to load: at least 6 ("6+"), not "…" forever');
eq(L.streakShown(part, { ready: false, shiftsReady: true, stalled: true }), { n: 6, exact: false }, 'the recent logs never came: the count so far, as at least');
eq(L.streakShown(part, { ready: false, shiftsReady: false, stalled: true }), { n: null, exact: false }, 'the shifts never came: no number (it could be too high)');
eq(L.streakShown({ n: 0, known: false }, { ready: true, failed: true }), { n: null, exact: false }, 'nothing counted yet and loading failed: no number, not "0+"');
const whole = L.logStreakState(ME, { shifts, logs, now });
eq(L.streakShown(whole, { ready: true, failed: true }), { n: 11, exact: true }, 'once a later load works, the real count wins over the failure');
eq(L.streakShown(whole, { ready: true }), { n: 11, exact: true }, 'everything in: the real count');
done();
