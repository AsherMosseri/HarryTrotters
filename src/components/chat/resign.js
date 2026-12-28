import { confirmDialog } from '../Dialogs.jsx';
import { coinStyled, withExact } from '../../coinFormat.js';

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
