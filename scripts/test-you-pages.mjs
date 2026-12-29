// The rules behind your own pages (4.0): places on the coin leaderboard,
// what a loan's interest is called.
import { checks } from './assert.mjs';
import { animLevel, pickAnim } from '../src/motion.js';
import { nameChange } from '../src/profileName.js';
import { levelWord, levelsFor } from '../src/notifyLevels.js';
import { boardPlaces, interestWords } from '../src/coinStats.js';

const { eq, done } = checks();
const rows = (...coins) => coins.map((c, i) => ({ name: `P${i}`, coins: c }));

// ---------- the leaderboard: no places until someone earns ----------
eq(boardPlaces(rows(0, 0, 0)), [null, null, null], 'everyone at 0: nobody has a place');
eq(boardPlaces(rows(100, 100, 100)), [null, null, null], 'everyone still at what a season starts with: nobody has a place');
eq(boardPlaces(rows(120, 100, 100)), [1, 2, 3], 'places once someone is ahead');
eq(boardPlaces(rows(50, 0, -30)), [1, 2, 3], 'below zero still has a place on Most coins');
eq(boardPlaces(rows(0, 0, -30)), [null, null, null], 'someone owing coins doesn’t put the rest in places');
eq(boardPlaces(rows(20, 5, 0, 0), { earned: true }), [1, 2, null, null], 'Earned by working: no place for 0');
eq(boardPlaces(rows(10, 10), { earned: true }), [1, 2], 'Earned: everyone who earned has a place');
eq(boardPlaces([]), [], 'an empty board');

// ---------- a loan's interest, as what it costs ----------
eq(interestWords(10, 'flat'), '10% one time', 'a flat rate is charged one time');
eq(interestWords(5, 'weekly'), '5% a week', 'a weekly rate');
eq(interestWords(0, 'weekly'), 'no interest', 'none');

// ---------- Notifications: what a chat's row offers ----------
const words = (conv) => levelsFor(conv, 'Kim Vale').map(([v, label]) => `${v}:${label}`);
const one = { kind: 'dm', people: ['Kim Vale', 'Ola Reed'] };
eq(words({ kind: 'channel', key: 'general' }), ['all:All', 'mentions:Mentions', 'none:Off'], 'a channel: all three');
eq(words({ kind: 'dm', people: ['Kim Vale', 'Ola Reed', 'Sam Ortiz'] }), ['all:All', 'mentions:Mentions', 'none:Off'], 'a group: all three');
eq(words(one), ['all:On', 'none:Off'], 'one person: On or Off, saved as the same all and none');
eq(levelWord(one, 'Kim Vale', 'all'), 'On', 'and its row says On');
eq(levelWord(one, 'Kim Vale', 'mentions'), 'Mentions', 'one set to Mentions before says so, not On or Off');
eq(levelWord({ kind: 'channel' }, 'Kim Vale', 'none'), 'Off', 'a muted channel');

// ---------- Appearance: animations as On, Less or Off ----------
const all = { celebrate: true, move: true, pages: true, taps: true };
eq(animLevel({ motion: 'auto', areas: all, reduce: false }), 'on', 'how everyone starts: On');
eq(animLevel({ motion: 'auto', areas: all, reduce: true }), 'off', 'the device asks for less motion: Off');
eq(animLevel({ motion: 'on', areas: all, reduce: true }), 'on', 'On, whatever the device asks');
eq(animLevel({ motion: 'auto', areas: { ...all, taps: false }, reduce: false }), 'less', 'any kind switched off: Less');
eq(animLevel({ motion: 'off', areas: all, reduce: false }), 'off', 'Off');
const pick = (level, was, reduce = false) => pickAnim(level, { motion: 'auto', areas: all, ...was }, reduce);
eq(pick('off', {}), { motion: 'off', areas: all }, 'Off keeps the four switches for later');
eq(pick('less', {}), { motion: 'auto', areas: { celebrate: false, move: false, pages: true, taps: true } }, 'Less: no bursts, nothing slides');
eq(pick('less', { areas: { ...all, taps: false } }), { motion: 'auto', areas: { ...all, taps: false } }, 'already Less: their own picks stay');
eq(pick('on', { motion: 'off' }), { motion: 'auto', areas: all }, 'On again, following the device');
eq(pick('on', {}, true), { motion: 'on', areas: all }, 'On when the device asks for less: they said On');
eq(pick('on', { motion: 'on', areas: { ...all, move: false } }), { motion: 'on', areas: all }, 'On turns every kind on');
for (const level of ['on', 'less', 'off'])
  for (const reduce of [true, false])
    for (const motion of ['auto', 'on', 'off']) eq(animLevel({ ...pickAnim(level, { motion, areas: all }, reduce), reduce }), level, `picking ${level} shows ${level} (${motion}, reduce ${reduce})`);

// ---------- Edit profile: what one Save does with the display name ----------
eq(nameChange(null, 'Cap'), null, 'not touched: no change, so none of the day’s few is used');
eq(nameChange('Cap', 'Cap'), null, 'typed back to what it was: no change');
eq(nameChange('  Cap ', 'Cap'), null, 'only spaces added: no change');
eq(nameChange('Gears', 'Cap'), { action: 'set', display: 'Gears' }, 'a new one');
eq(nameChange(' Gears ', ''), { action: 'set', display: 'Gears' }, 'a first one, trimmed');
eq(nameChange('', 'Cap'), { action: 'clear' }, 'emptied: back to the real name');
eq(nameChange('   ', ''), null, 'empty and there was none: nothing');
eq(nameChange('x'.repeat(31), 'Cap'), { tooLong: 1 }, 'over the limit: how many over');
eq(nameChange('🤖'.repeat(30), ''), { action: 'set', display: '🤖'.repeat(30) }, 'an emoji counts as one');

done();
