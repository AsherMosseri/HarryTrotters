// The iPad date trap (src/autoDate.js): an iPad and an iPhone fill an empty
// date or time box in with today (now) the moment its picker opens, before
// anyone chose anything. That must not count as an answer. And no page may
// use a bare date box that can be empty: they go through DayInput.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AUTO_MS, autoWords, filledIn } from '../src/autoDate.js';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const on = { ios: true, had: '', value: '2026-12-30', since: 120 };
eq(filledIn(on), true, 'an iPad filling in an empty box as it opens is not a choice');
eq(filledIn({ ...on, since: AUTO_MS + 1 }), false, 'a day picked after the picker is open is');
eq(filledIn({ ...on, value: '2027-01-02', since: 700, auto: '2026-12-30' }), false, 'another day right after it filled one in: a quick pick, and it counts');
eq(filledIn({ ...on, since: 700, auto: '2026-12-30' }), true, 'the same one again is still the device');
const box = { ...on, today: '2026-12-30', min: '2026-09-01', max: '2026-12-28' };
eq(['2026-12-30', '2026-12-28', '2026-09-01', '2026-12-05'].map((value) => filledIn({ ...box, value })), [true, true, true, false], 'it only ever fills in today or the box’s first or last day');
eq(filledIn({ ...box, value: '19:04' }), true, 'a time box: whatever it says at once');
eq(filledIn({ ...on, had: '2026-12-01' }), false, 'a box that had a day in it is never filled in by itself');
eq(filledIn({ ...on, value: '' }), false, 'clearing it is a choice');
eq(filledIn({ ...on, ios: false }), false, 'computers and Android don’t do this');
eq(autoWords('2026-12-30', '2026-12-30'), 'Use today', 'the button for the day it filled in');
eq(autoWords('2026-12-03', '2026-12-30'), 'Use Dec 3', 'a box with a last day fills in that day');
eq(autoWords('19:04', '2026-12-30'), 'Use 7:04 PM', 'a time box fills in now');
eq(autoWords('00:30', '2026-12-30'), 'Use 12:30 AM', 'just after midnight');

// Date boxes that always hold a day (their value is filled in when they open)
// may stay plain; a new one goes on this list or uses DayInput.
const PLAIN = {
  'Ads.jsx': 4, // the schedule's hours, and a spot's days: start filled in
  'Shifts.jsx': 5, // a running shift's start, a planned shift's day and times
  'LabLogPage.jsx': 1, // the week shown
  'RunsView.jsx': 1,
  'Loans.jsx': 1,
  'PetPark.jsx': 2,
  'Outreach.jsx': 1, // the event's date
  'Checkin.jsx': 5,
  'WrappedAdmin.jsx': 1, // only shown with a day in it
  'DayInput.jsx': 0,
};
const root = new URL('../src/components/', import.meta.url).pathname;
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.jsx') ? [join(d, e.name)] : []));
for (const f of walk(root)) {
  const n = readFileSync(f, 'utf8').split('<input').slice(1).filter((x) => /type="(date|time|datetime-local|month|week)"/.test(x.slice(0, x.indexOf('/>')))).length;
  const name = f.split('/').pop();
  if (n || PLAIN[name]) ok(n <= (PLAIN[name] ?? 0), `${name}: ${n} plain date boxes (${PLAIN[name] ?? 0} allowed); one that can be empty uses DayInput`);
}
done();
