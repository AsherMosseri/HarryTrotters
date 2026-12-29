// Guess the score on the Match log (functions/shared/predict.js guessNow):
// which round and match the card shows, and when it moves to the top of the
// page (only while a round is open).
import { guessNow } from '../functions/shared/predict.js';
import { checks } from './assert.mjs';

const { eq, done } = checks();
const now = Date.parse('2026-12-27T18:00:00Z');
const H = 3600000;
const run = (id, status, openedAt = now - H) => ({ id, kind: 'run', status, openedAt });
const match = (id, inHours, more = {}) => ({ id, label: id.toUpperCase(), time: now + inHours * H, ...more });
const shows = (p, m) => {
  const g = guessNow(p, m, now);
  return [g.run?.id || null, g.match?.id || null, g.round?.id || null, g.open];
};
eq(shows([], []), [null, null, null, false], 'nothing going on: the card stays under the matches');
eq(shows([run('a', 'open')], []), ['a', null, null, true], 'a practice round open: on top');
eq(shows([run('a', 'locked')], []), ['a', null, null, true], 'locked, waiting for the score: still on top');
eq(shows([run('a', 'done'), run('b', 'void')], []), [null, null, null, false], 'scored or canceled: back under the matches');
eq(shows([run('b', 'open', now), run('a', 'open', now - H)], []), ['a', null, null, true], 'two left over: the older one, as the server settles them');
eq(shows([], [match('q9', 2), match('q8', 1)]), [null, 'q8', null, false], 'the next match can be guessed, but nobody has: not on top');
eq(shows([{ id: 'match-q8', kind: 'match', status: 'open' }], [match('q9', 2), match('q8', 1)]), [null, 'q8', 'match-q8', true], 'someone guessed on the next match: on top');
eq(shows([{ id: 'match-q8', kind: 'match', status: 'done' }], [match('q8', 1)]), [null, 'q8', 'match-q8', false], 'that round is over');
eq(shows([], [match('q7', -1), match('q8', 1, { ours: { total: 9 } }), match('q30', 80)]), [null, null, null, false], 'played, scored or more than three days away: not offered');
done();
