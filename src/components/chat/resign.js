import { confirmDialog } from '../Dialogs.jsx';
import { coinStyled, withExact } from '../../coinFormat.js';
import { raceGiveUp } from '../../../functions/shared/funGames.js';

const first = (n) => String(n || '').split(' ')[0];

// "Resign this game?" before a game is given away with one tap, its bet with
// it: who wins, and what they get. Resolves to true to go ahead.
export const askResign = (g, me, { title = 'Resign this game?', okLabel = 'Resign' } = {}) => {
  const pot = g.bet ? g.bet * 2 : 0;
  return confirmDialog({
    title,
    body: withExact(`${first(me === g.a ? g.b : g.a)} wins${pot ? ` both bets (${coinStyled(pot)} coins)` : ''}.`, pot),
    okLabel,
    danger: true,
  });
};

// Give up inside a Tetris race: it goes in with the lines cleared so far, so
// whoever cleared more wins. The bets are said here too (the button used to
// take them without a word). race: what the race card opened it with.
export const askStopRace = (race) => {
  const pot = race?.bet ? race.bet * 2 : 0;
  const them = first(race?.them) || 'the other player';
  return confirmDialog({
    title: 'Give up this game?',
    body: withExact(`It counts as not finishing.${pot ? ` If ${them} clears more lines than you, they win both bets (${coinStyled(pot)} coins).` : ''}`, pot),
    okLabel: 'Give up',
    danger: true,
  });
};

// The same for a race (Tetris, Minesweeper): what happens to the bets depends
// on how the other player does, or did (shared/funGames.js raceGiveUp).
export const askGiveUpRace = (game, g, me) => {
  const them = me === g.a ? g.b : g.a;
  const pot = g.bet ? g.bet * 2 : 0;
  const both = `both bets (${coinStyled(pot)} coins)`;
  const how = raceGiveUp(game, g.results?.[them]);
  const bets = !pot ? '' : how === 'open' ? ` If ${first(them)} gets further than you, they win ${both}.` : how === 'lose' ? ` ${first(them)} wins ${both}.` : ' You both get your bets back.';
  return confirmDialog({
    title: 'Give up this race?',
    body: withExact(`It counts as not finishing.${bets}`, how === 'tie' ? 0 : pot),
    okLabel: 'Give up',
    danger: true,
  });
};
