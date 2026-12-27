// Scout's pick order and phase checks (functions/shared/scout.js
// suggestOrder, functions/shared/scout2.js phaseAnswered):
//  - with nobody scouted, Suggest order used plain team number, so 450 (#23)
//    sat above 641 (#1); now unscouted teams go by the official ranking,
//  - once teams are scouted, the balanced score still leads,
//  - a phase tab gets its green check only when something in it was
//    answered, and an unanswered question is left out (unknown), never 0 or No.
import { checks } from './assert.mjs';
import { suggestOrder, pickBasis } from '../functions/shared/scout.js';
import { cleanMatch, phaseAnswered } from '../functions/shared/scout2.js';

const { eq, ok, done } = checks();
const rank = (n, r) => [n, { rank: r, wins: 0, losses: 0, ties: 0, rp: 0 }];

// ---------- pick order ----------
const teams = [450, 641, 1234, 32313, 9999];
const ranks = new Map([rank(450, 23), rank(641, 1), rank(1234, 7), rank(32313, 4)]);
eq(suggestOrder(teams, [], undefined, { ranks }), [641, 1234, 450, 9999], 'nobody scouted: by official ranking, unranked last, never us');
eq(suggestOrder(teams, []), [450, 641, 1234, 9999], 'no rankings either: team number, as before');
eq(pickBasis(teams, [], { ranks }), 'ranking', 'nobody scouted, ranked: the order is the official ranking');
eq(pickBasis(teams, [], {}), 'number', 'nobody scouted, no rankings: team number');
const entries = [
  { team: 1234, ratings: { teleop: 5, auto: 5, reliability: 5, endgame: 5, drive: 5 } },
  { team: 450, ratings: { teleop: 2, auto: 2, reliability: 2, endgame: 2, drive: 2 } },
];
eq(suggestOrder(teams, entries, undefined, { ranks }), [1234, 450, 641, 9999], 'scouted teams by balanced score first, then the rest by ranking');
eq(pickBasis(teams, entries, { ranks }), 'scores', 'once anyone is scouted: balanced score');
eq(pickBasis(teams, [{ team: 641, ratings: {}, tags: ['brokeDown'] }], { ranks }), 'ranking', 'an entry with no ratings gives no score: still the ranking');
eq(suggestOrder([5, 3, 4], [], undefined, { ranks: new Map([rank(5, 2), rank(3, 2)]) }), [3, 5, 4], 'a tie in rank goes by team number');

// ---------- phase checks ----------
const answered = (p, x = {}) => phaseAnswered(p, { d: {}, ratings: {}, path: null, note: '', ...x });
ok(!answered('auto'), 'nothing tapped: no check on Auto');
ok(!answered('teleop'), 'nothing tapped: no check on TeleOp');
ok(!answered('endgame'), 'nothing tapped: no check on Endgame');
ok(!answered('done'), 'nothing tapped: no check on Done');
ok(answered('auto', { d: { autoLeave: false } }), 'a No is an answer');
ok(answered('auto', { d: { autoPollenHive: 0 } }), 'a counter set to 0 is an answer');
ok(answered('auto', { ratings: { auto: 3 } }), 'an Auto rating answers Auto');
ok(answered('auto', { path: { points: [[0, 0]] } }), 'a mapped auto path answers Auto');
ok(!answered('teleop', { d: { autoLeave: true } }), 'an Auto answer doesn’t check TeleOp');
ok(answered('teleop', { d: { defense: 'Some' } }), 'a choice answers TeleOp');
ok(answered('teleop', { ratings: { drive: 4 } }), 'the Drive rating sits on TeleOp');
ok(answered('endgame', { d: { brokeDown: true } }), 'a problem tapped answers Endgame');
ok(answered('endgame', { ratings: { reliability: 2 } }), 'Reliability sits on Endgame');
ok(!answered('endgame', { d: { brokeDown: undefined } }), 'a problem tapped off again is no answer');
ok(answered('done', { note: 'fast intake' }), 'a note answers Done');
ok(!answered('done', { note: '   ' }), 'a blank note doesn’t');
// What's saved: only what was answered.
eq(cleanMatch({}), {}, 'nothing answered saves nothing (unknown), not 0 or No');
eq(cleanMatch({ autoLeave: undefined, autoPollenHive: undefined, teleopPollen: 4 }), { teleopPollen: 4 }, 'only the answered question is saved');
// "Did nothing in auto" turned on, then off: an explicit no, saved as false
// (and Auto counts as answered). Never touched: not saved at all.
eq(cleanMatch({ autoDidNothing: false }), { autoDidNothing: false }, 'turned off again: saved as false, not dropped');
ok(answered('auto', { d: { autoDidNothing: false } }), 'turned off again: Auto is answered');
ok(!answered('auto', { d: {} }), 'never touched: Auto unknown');
done();
