// The owner's admin pages: finding a command, the casino's numbers with real
// names, a shutdown form that starts clean, and a report that counts one bomb.
import { checks } from './assert.mjs';
import { SHUT_MESSAGE, SHUT_QUESTION, findCommands, houseNumbers, shutdownForm } from '../src/adminPages.js';
import { describeCard, oneOf } from '../functions/shared/disputes.js';
import { COMMANDS, GROUPS } from '../src/commands.js';

const { eq, ok, done } = checks();

// ---------- finding a command ----------
const all = findCommands(GROUPS, COMMANDS);
eq(all.reduce((n, g) => n + g.list.length, 0), COMMANDS.filter((c) => GROUPS.some(([g]) => g === c.group)).length, 'nothing typed: every command');
eq(findCommands(GROUPS, COMMANDS, '/shrug').flatMap((g) => g.list.map((c) => c.name)), ['shrug'], 'a slash in front is fine');
ok(findCommands(GROUPS, COMMANDS, 'chess').some((g) => g.list.some((c) => c.name === 'chess')), 'by name');
const word = findCommands([['a', 'Basics']], [{ name: 'x', group: 'a', desc: 'Days until competition' }, { name: 'y', group: 'a', desc: 'Other' }], 'COMPET');
eq(word[0].list.map((c) => c.name), ['x'], 'by a word in what it does');
eq(findCommands([['a', 'Basics']], [{ name: 'x', group: 'a' }], 'basics')[0].list.length, 1, 'by the group’s name');
eq(findCommands(GROUPS, COMMANDS, 'zzzz'), [], 'no match');

// ---------- the casino's numbers ----------
const bank = {
  'ada-park': { name: 'Ada Park', net: 10, stats: { played: 3, won: 20, lost: 5, games: { slots: { played: 3, won: 20, lost: 5 } } } },
  'a-park': { name: 'A Park', net: -4, stats: { played: 1, won: 0, lost: 4, games: { slots: { played: 1, won: 0, lost: 4 } } } },
  'kai-moon': { name: 'Kai Moon', net: -30, stats: { played: 2, won: 0, lost: 30 } },
};
const nameOf = (id, b) => ({ 'A Park': 'Ada Park' })[b.name] || b.name;
const h = houseNumbers(bank, nameOf);
eq(h.winners[0], { name: 'Ada Park', result: 11, played: 4 }, 'a person’s name, with their old name’s games added in');
eq(h.losers[0].name, 'Kai Moon', 'the most lost first');
eq([h.played, h.won, h.lost, h.house, h.economy], [6, 20, 39, 19, -5], 'the totals are the same as they were');
eq(h.games, [{ g: 'slots', played: 4, won: 20, lost: 9, house: -11 }], 'and by game');
eq(houseNumbers({ 'ada-park': { stats: { played: 1, won: 1 } } }).winners[0].name, 'ada-park', 'no name known: the id, as before');
eq(houseNumbers(undefined).played, 0, 'nothing yet');

// ---------- shutdown ----------
const clean = { message: SHUT_MESSAGE, question: SHUT_QUESTION, people: [], pick: false };
const old = { on: false, message: 'Old words', question: 'Old question', people: ['Ada Park', 'Kai Moon'], at: 1, endedAt: 2 };
eq(shutdownForm(null), clean, 'never used: the standard words, for everyone');
eq(shutdownForm(old), clean, 'after a shutdown ended: the same, not the old words and people');
eq(shutdownForm({ ...old, on: true }), { message: 'Old words', question: 'Old question', people: old.people, pick: true }, 'while it’s shut down: what people see now');
eq(shutdownForm({ on: true, message: 'M', question: '' }).question, '', 'and no question stays no question');

// ---------- a report's words ----------
const mines = (bombs, open) => describeCard({ name: 'mines', status: 'lost', game: { bombs, open } });
eq(mines(1, [2]), 'Mines: 1 bomb, 1 opened, lost', 'one bomb');
eq(mines(3, []), 'Mines: 3 bombs, 0 opened, lost', 'three bombs');
eq(describeCard({ name: 'highlow', status: 'lost', game: { history: [1] } }), 'High-low: 1 guess, lost', 'one guess');
eq(oneOf('Mines: 1 bombs, 4 opened, lost'), 'Mines: 1 bomb, 4 opened, lost', 'a report kept from before reads right too');
eq(oneOf('Mines: 11 bombs, 1 opened, won'), 'Mines: 11 bombs, 1 opened, won', 'eleven bombs stay');
done();
