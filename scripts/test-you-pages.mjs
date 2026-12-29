// The rules behind your own pages (4.0): places on the coin leaderboard,
// what a loan's interest is called.
import { checks } from './assert.mjs';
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

done();
