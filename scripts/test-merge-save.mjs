// Saves that merge (src/data/merge.js): a key a map no longer has is taken out
// by name, only what changed is sent, and the demo store keeps exactly what
// Firestore would. (Through the real store: scripts/emu-schedule-save.mjs.)
import { readFileSync } from 'node:fs';
import { checks } from './assert.mjs';
import { onFieldOf } from '../functions/shared/matches.js';
import { GONE, mapChange, mergeInto, withRemoved } from '../src/data/merge.js';

const { eq, ok, done } = checks();
const both = (before, after) => mergeInto(before, mapChange(before, after) || {});

const sched = { on: true, time: '00:00', newDay: true, skip: ['2027-01-05'], off: { '2027-01-06': { lunch: 'Meeting', after: '' }, '2027-01-07': { after: '' } } };
eq(mergeInto(sched, { time: '09:00' }).newDay, true, 'a key left out of a merge stays');
eq(mapChange(sched, { ...sched }), null, 'no difference: nothing to save');
eq(mapChange(undefined, sched), sched, 'nothing there yet: all of it');
eq(mapChange(sched, { ...sched, newDay: false, time: '09:00' }), { newDay: false, time: '09:00' }, 'only what changed is sent');
eq(mapChange(sched, { ...sched, off: { '2027-01-06': { after: '' }, '2027-01-07': { after: '' } } }), { off: { '2027-01-06': { lunch: GONE } } }, 'one time back on: that time is taken out by name');
eq(mapChange(sched, { ...sched, off: { '2027-01-07': { after: '' } } }), { off: { '2027-01-06': GONE } }, 'a whole day back on');
eq(mapChange(sched, { ...sched, off: {} }), { off: { '2027-01-06': GONE, '2027-01-07': GONE } }, 'all back on: each by name, so one just added elsewhere stays');
eq(mapChange({ off: {} }, { off: {} }), null, 'empty stays empty');
for (const [name, after] of [
  ['emptied', { ...sched, off: {} }],
  ['a time', { ...sched, off: { ...sched.off, '2027-01-06': { lunch: 'Meeting' } } }],
  ['a list', { ...sched, skip: [] }],
  ['added', { ...sched, off: { ...sched.off, '2027-01-08': { lunch: '' } } }],
])
  eq(both(sched, after), after, `merging the change gives what the screen showed: ${name}`);

// Like Firestore: maps go together, an empty one clears, lists are replaced.
eq(mergeInto({ a: { x: 1, y: 2 }, l: [1, 2] }, { a: { y: 3 }, l: [3] }), { a: { x: 1, y: 3 }, l: [3] }, 'maps are merged, lists replaced');
eq(mergeInto({ a: { x: 1 } }, { a: {} }), { a: {} }, 'an empty map clears what’s there');
eq(mergeInto({ a: { x: 1 } }, { a: null }), { a: null }, 'null replaces');
eq(mergeInto(undefined, { a: { x: 1 } }), { a: { x: 1 } }, 'nothing there yet');
eq(withRemoved({ on: false, off: { d: GONE, e: { lunch: GONE, after: '' } } }, () => 'DEL'), { on: false, off: { d: 'DEL', e: { lunch: 'DEL', after: '' } } }, 'the store’s own “remove this” goes in, deep too');

// The pit screen's delay, typed by hand the day after one for match 14.
const pit = readFileSync(new URL('../src/components/shell/PitScreen.jsx', import.meta.url), 'utf8');
const saves = pit.match(/compDelay: .*mins: .*\}/g) || [];
eq(saves.length, 2, 'two ways to save a delay');
ok(saves.every((l) => /onField: /.test(l) && !/\.\.\.\(/.test(l)), 'both always say which match is on the field');
const later = mergeInto({ compDelay: { mins: 40, day: '2027-01-16', onField: 14 } }, { compDelay: { mins: 30, day: '2027-01-17', onField: 0 } });
eq(onFieldOf(later, '2027-01-17'), 0, 'yesterday’s match doesn’t come back');

// The demo store has to merge wherever the real one does, or it hides this.
const demo = readFileSync(new URL('../src/data/demoStore.js', import.meta.url), 'utf8');
const real = readFileSync(new URL('../src/data/firebaseStore.js', import.meta.url), 'utf8');
const body = (src, name) => src.match(new RegExp(`\\n  (?:async )?${name}\\([\\s\\S]*?\\n  \\},`))?.[0] || '';
for (const name of ['saveSettings', 'saveProfile', 'saveControls', 'saveChannel', 'savePerk', 'updateMilestone', 'saveMatch', 'saveScoutTeam', 'saveScoutPicks', 'saveLabLog', 'saveSeen']) {
  ok(body(real, name).includes('merge: true'), `${name} merges in the real store`);
  ok(body(demo, name).includes('mergeInto('), `${name} merges in the demo too`);
}
done();
