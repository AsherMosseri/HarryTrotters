// Casino reports: someone says a result looks wrong, the team owner (Asher)
// looks at it and refunds by hand or says no. No Firebase in here: the server
// (functions/disputes.js) and demo mode use the same checks.
//
// A report never moves coins by itself. The owner's "Refund" pays back
// at most what the card (written by the server, so it can't be faked) shows
// the person lost, once, as a 'refund' entry in the coins ledger.

import { nameKey } from './team.js';
import { BOT, CHALLENGES, LABEL as ARCADE_LABEL } from './arcade.js';
import { EARLIER_LABEL, historyKey, teamDay } from './coins.js';
import { coinsText } from './coinText.js';

// Results that can be reported: the casino games (not the lottery, which is
// a pot for everyone) and the head-to-head challenge.
export const DISPUTABLE = ['slots', 'dice', 'coinflip', 'roulette', 'blackjack', 'crash', 'mines', 'highlow', 'challenge'];
export const GAME_LABEL = {
  slots: 'Slots',
  dice: 'Dice',
  coinflip: 'Coin flip',
  roulette: 'Roulette',
  blackjack: 'Blackjack',
  crash: 'Crash',
  mines: 'Mines',
  highlow: 'High-low',
  challenge: 'Challenge',
};
export const REASONS = {
  unfair: 'The result looks unfair',
  errored: 'I lost coins and the game errored',
  other: 'Something else',
};
// No daily cap on reports (Asher, 3.1): one per result per person is the limit.
export const LIMITS = { note: 300, resolution: 200, window: 2 * 3600000 };

// Everyone the card is about (the person who played, or both people in a challenge).
export function cardPlayers(cmd, by, rename = (n) => n) {
  if (cmd?.name === 'challenge') return [cmd.game?.a, cmd.game?.b].filter(Boolean).map(rename);
  return by ? [rename(by)] : [];
}

// What this card shows `who` lost, in coins (0 if they didn't lose, or the
// game isn't over). `final`: the card is finished, so the number is settled.
export function cardLoss(cmd, who, rename = (n) => n) {
  if (!cmd || !DISPUTABLE.includes(cmd.name)) return { final: false, loss: 0 };
  if (cmd.name === 'challenge') {
    const g = cmd.game || {};
    const final = cmd.status === 'done' && g.how === 'rolled';
    const lost = final && g.winner && rename(g.winner) !== who && [g.a, g.b].map(rename).includes(who);
    return { final, loss: lost ? Math.max(0, Math.floor(g.bet || 0)) : 0 };
  }
  // A casino card has `net` once the server has paid it out.
  const final = typeof cmd.net === 'number';
  return { final, loss: final && cmd.net < 0 ? -Math.floor(cmd.net) : 0 };
}

// Can `me` report this message? Returns '' or why not.
export function reportProblem(m, me, rename = (n) => n) {
  const cmd = m?.cmd;
  if (!m || m.deleted || !cmd || !DISPUTABLE.includes(cmd.name)) return 'That isn’t a casino result.';
  if (!cardPlayers(cmd, m.by, rename).includes(me)) return 'You can only report results you were part of.';
  return '';
}

// "1 bombs" → "1 bomb". Also for the words older reports kept.
export const oneOf = (text) => String(text || '').replace(/(^|\D)1 (bomb|guess)(?:es|s)\b/g, '$11 $2');
// A few plain words about the card, for the owner.
export function describeCard(cmd) {
  const g = cmd?.game || {};
  const n = cmd?.name;
  if (n === 'slots') return `${(g.reels || []).join(' ')} · ${g.line || ''}`.trim();
  if (n === 'dice')
    return `You rolled ${(g.you || []).reduce((t, x) => t + x, 0)}, the house ${(g.house || []).reduce((t, x) => t + x, 0)}`;
  if (n === 'coinflip') return `Called ${g.call}, landed ${g.side}`;
  if (n === 'roulette') return `Bet on ${g.spot}, the ball landed on ${g.n} (${g.color})`;
  if (n === 'blackjack') return `Your cards ${(g.you || []).join(' ')} · dealer ${(g.dealer || []).join(' ')} · ${cmd.status}`;
  if (n === 'crash') return `Crash: ${cmd.status}${g.at ? ` at ${g.at}x` : ''}`;
  if (n === 'mines') return oneOf(`Mines: ${g.bombs} bombs, ${(g.open || []).length} opened, ${cmd.status}`);
  if (n === 'highlow') return oneOf(`High-low: ${(g.history || []).length} guesses, ${cmd.status}`);
  if (n === 'challenge') {
    const r =
      g.kind === 'dice'
        ? `rolled ${(g.rolls?.a || []).join('+')} vs ${(g.rolls?.b || []).join('+')}`
        : `called ${g.call}, flipped ${g.flip || '?'}`;
    return `${g.a} vs ${g.b}, ${g.kind}: ${g.how === 'rolled' ? `${r}, ${g.winner ? `${g.winner} won` : 'a tie'}` : g.how || g.status}`;
  }
  return '';
}

// What a report keeps about the card (written by the server from the message,
// never taken from the app).
export function snapshotOf(m, who, rename = (n) => n) {
  const cmd = m.cmd;
  const { final, loss } = cardLoss(cmd, who, rename);
  const g = cmd.game || {};
  return {
    game: cmd.name,
    bet: Math.floor(cmd.name === 'challenge' ? g.bet || 0 : cmd.bet || 0),
    net: typeof cmd.net === 'number' ? Math.floor(cmd.net) : null,
    status: String(cmd.name === 'challenge' ? g.how || cmd.status || '' : cmd.status || '').slice(0, 20),
    final,
    loss,
    text: describeCard(cmd).slice(0, 200),
    cardAt: m.at || 0,
  };
}

// The one-per-message-per-person id of a report.
export const reportId = (msgId, who) => `${msgId}_${nameKey(who)}`;
// The refund key (refundKeys/{id}): one per game card per person, shared by a
// report's refund and the owner's Refund / Take back on the card itself, so a
// result is put right at most once, whichever way.
export const refundKeyId = (msgId, who) => `dispute-${msgId}-${nameKey(who)}`;

// Is the loss in the person's own history (bank.recent: the latest 15
// entries)? 'found', 'missing' (the history reaches back past the card and
// the loss isn't there) or 'unknown' (the history doesn't go back that far:
// the card, which only the server writes, is what we have).
export function historyCheck(recent = [], game, loss, cardAt) {
  const label = `${GAME_LABEL[game]}:`;
  const near = recent.filter((x) => x.at >= cardAt - 60000 && x.at <= cardAt + LIMITS.window);
  if (near.some((x) => x.amount === -loss && String(x.label || '').startsWith(label))) return 'found';
  // The card's own entry is at or after the card, so if the list starts before
  // the card, it would be there.
  const oldest = recent.length ? Math.min(...recent.map((x) => x.at)) : Infinity;
  return oldest <= cardAt ? 'missing' : 'unknown';
}

// The coins ledger entry for a refund (the market's refund entries look the
// same). game: shows it under Casino in history; reverses: the history line
// it puts right (cardLine), so that line reads "Reversed".
export const refundEntry = (person, amount, game, disputeId, now, reverses = '') => ({
  type: 'refund',
  person,
  amount,
  item: `dispute:${disputeId}`,
  label: `Refund: ${GAME_LABEL[game] || 'Casino'} result reviewed`.slice(0, 80),
  game,
  ...(reverses && { reverses }),
  at: now,
});

// ---------- the owner's Refund / Take back on a game card (3.1.1) ----------
// Asher (the owner) can put any finished game right from its card in chat:
// refund a loss, or take back a win, for each person in it. The amount is
// always what the card (written by the server) shows that person's result
// was, never a number from the app, and it happens once per card and person
// (refundKeyId, shared with reports).

// Cards with coins on them: the casino games, /challenge, the arcade's
// head-to-head games (their bets), heists and pet battles (their bets).
// Prizes from the free games are awards and aren't refunded here.
export const FIXABLE = [...DISPUTABLE, ...CHALLENGES, 'heist', 'battle'];
export const gameLabel = (game) => GAME_LABEL[game] || ARCADE_LABEL[game] || 'Game';

// What each person in the game ended up with, as the card shows it:
// { final, nets: [{ name, net }] }. final: the game is over and paid out
// (a live game's bets are held until it ends). Matches the history line each
// person got (the `shown` of their bank entry).
export function cardNets(cmd, by, rename = (n) => n) {
  if (!cmd || !FIXABLE.includes(cmd.name)) return { final: false, nets: [] };
  const g = cmd.game || {};
  const people = (list) => [...new Set(list.filter((n) => n && n !== BOT).map(rename))].filter((n) => n && n !== BOT);
  const bet = Math.max(0, Math.floor(g.bet || 0));
  // A win the ceiling cut (g.capped: { name: net paid }, 3.1.4) is what was paid.
  const cut = Object.fromEntries(Object.entries(g.capped || {}).map(([n, v]) => [rename(n), Math.max(0, Math.floor(v || 0))]));
  const won = (name, net) => (net > 0 && name in cut ? Math.min(net, cut[name]) : net);
  if (cmd.name === 'challenge' || cmd.name === 'battle' || CHALLENGES.includes(cmd.name)) {
    // The winner takes the other's bet (Trotbot's house pays too); no winner
    // (a tie, or it was declined, cancelled or ran out) gives the bets back.
    const final = cmd.status === 'done';
    // A pet battle was played when it ended by a knockout, after 12 rounds or
    // when someone gave up (not declined, cancelled, expired or a pet gone).
    const played = cmd.name === 'challenge' ? g.how === 'rolled' : cmd.name === 'battle' ? ['ko', 'rounds', 'resigned'].includes(g.how) : true;
    const winner = final && played && g.winner ? rename(g.winner) : '';
    return { final, nets: people([g.a, g.b]).map((name) => ({ name, net: !winner || !bet ? 0 : name === winner ? won(name, bet) : -bet })) };
  }
  if (cmd.name === 'heist') {
    const final = cmd.status === 'done';
    const each = Math.max(0, Math.floor(g.each || 0));
    return { final, nets: people(g.crew || []).map((name) => ({ name, net: !final ? 0 : g.ok ? won(name, each - bet) : -bet })) };
  }
  // A casino card has `net` once the server has paid it out.
  const final = typeof cmd.net === 'number';
  return { final, nets: people([by]).map((name) => ({ name, net: final ? Math.floor(cmd.net) : 0 })) };
}

// The card's tag for a person (cmd.adjust[nameKey]): written by the server
// only; the rules stop the app changing a game card's cmd.
export const adjustOf = (cmd, who) => cmd?.adjust?.[nameKey(who)] || null;

// Can the owner refund (mode 'refund') or take back ('takeback') `who`'s
// result on this message? { problem, body } or { amount, net, game }.
export function fixCheck(m, who, mode, rename = (n) => n) {
  if (mode !== 'refund' && mode !== 'takeback') return { problem: 'Refund or take back?' };
  const cmd = m?.cmd;
  if (!m || !cmd || !FIXABLE.includes(cmd.name)) return { problem: 'That isn’t a game with coins on it.' };
  const { final, nets } = cardNets(cmd, m.by, rename);
  const mine = nets.find((x) => x.name === who);
  if (!mine) return { problem: `${who} wasn’t in that game.` };
  if (!final) return { problem: 'That game isn’t over yet.', body: 'Finish or cancel it first: bets in a game that’s still going are held until it ends.' };
  const done = adjustOf(cmd, who);
  if (done) return { problem: done.mode === 'takeback' ? 'That win was already taken back.' : 'That result was already refunded.' };
  if (mode === 'refund' && !(mine.net < 0)) return { problem: 'There’s no loss to refund.', body: 'The card doesn’t show them losing coins.' };
  if (mode === 'takeback' && !(mine.net > 0)) return { problem: 'There’s no win to take back.', body: 'The card doesn’t show them winning coins.' };
  return { amount: Math.abs(mine.net), net: mine.net, game: cmd.name };
}

// A bank history line as the history shows it (coins.js bankItems), for its key.
export const lineKey = (x) => historyKey({ kind: 'casino', at: x.at, amount: x.amount, label: x.label || 'Casino' });
// How a game's history lines start ("Mines: lost 50", "Heist: caught (lost 20)").
const linePrefix = (game) => `${game === 'heist' ? 'Heist' : gameLabel(game)}:`;
// How long after the card was posted its result can land (a long game).
const LINE_WINDOW = 2 * 86400000;

// The person's history line for this card's result, from their bank docs'
// recent lines (under any name they've had): the one tagged with the card
// (3.1.1 on), or, for older lines, the closest one with the game's name, the
// same amount and a time from the card on. { line, candidates }: candidates
// are every untagged line it could be (to check none was reversed already).
export function cardLine(recent = [], { conv, msgId, game, net, cardAt }) {
  const card = `${conv}/${msgId}`;
  const tagged = recent.find((x) => x.card === card);
  if (tagged) return { line: tagged, candidates: [tagged] };
  const prefix = linePrefix(game);
  const candidates = recent
    .filter((x) => !x.hold && !x.card && x.amount === net && String(x.label || '').startsWith(prefix))
    .filter((x) => x.at >= cardAt - 60000 && x.at <= cardAt + LINE_WINDOW)
    .sort((a, b) => Math.abs(a.at - cardAt) - Math.abs(b.at - cardAt));
  return { line: candidates[0] || null, candidates };
}

// Which history line a card's refund puts right: { reverses } (its key, or ''
// when no line is left), or { problem, body }.
// gone: the keys of the casino lines of theirs the owner reversed from coin
// history (the grants' `reverses`); used: every reversal's key, cards' too.
// A reversed line drops out of the bank's latest lines after a while, and an
// old one doesn't name its card, so a reversed line that fits this card at
// least as well as what's left means it may be paid already: never guessed.
export function linkCard(recent, gone, { conv, msgId, game, net, cardAt }, used = gone) {
  const { line } = cardLine(recent, { conv, msgId, game, net, cardAt });
  if (line?.card && line.amount !== net) return { problem: 'The card and their coin history don’t match.', body: 'Nothing was changed. Check it by hand.' };
  const key = line ? lineKey(line) : '';
  if (line && (used.includes(key) || gone.includes(key)))
    return {
      problem: 'Already reversed in their coin history.',
      // An old line doesn't name its card, so this could be a look-alike.
      body: line.card ? 'That line was put right from Coins. Nothing more to do.' : 'A line with the same amount was put right from Coins. If this is a different game, use Add in Coins.',
    };
  if (line?.card) return { reverses: key };
  const far = (at) => Math.abs(at - cardAt);
  const fits = gone.filter((k) => {
    const [kind, at, amount, ...label] = String(k).split('|');
    return kind === 'casino' && Number(amount) === net && label.join('|').startsWith(linePrefix(game)) && Number(at) >= cardAt - 60000 && Number(at) <= cardAt + LINE_WINDOW;
  });
  if (fits.some((k) => !line || far(Number(k.split('|')[1])) <= far(line.at)))
    return {
      problem: 'A result like this one was already reversed.',
      body: `A ${gameLabel(game)} line with the same amount, from around the same time, was put right in their coin history. If this is a different game, use Add in Coins.`,
    };
  return { reverses: key };
}
// Where those keys are in the ledger's order (its `reverses` field).
export const goneRange = (cardAt) => [`casino|${cardAt - 60000}`, `casino|${cardAt + LINE_WINDOW}~`];

// The ledger entry: a 'refund' (the type the coins math has always counted,
// on every version of the app), positive for a refund and negative for a win
// taken back.
export function fixEntry({ person, mode, amount, game, msgId, by, now, reverses = '' }) {
  const who = (by || 'Asher').split(' ')[0];
  return {
    type: 'refund',
    person,
    amount: mode === 'takeback' ? -amount : amount,
    item: `card:${msgId}`,
    label: (mode === 'takeback' ? `Taken back: ${gameLabel(game)} win (${who})` : `Refund: ${gameLabel(game)} (${who} refunded)`).slice(0, 80),
    game,
    by,
    ...(reverses && { reverses }),
    at: now,
  };
}

// The tag on the card, and the person's notification.
export const adjustTag = ({ person, mode, amount, by, now, via = 'card' }) => ({ name: person, mode, amount, by, at: now, via });
export function fixNote({ mode, amount, game, by }) {
  const who = (by || 'Asher').split(' ')[0];
  const n = coinsText(amount);
  return mode === 'takeback'
    ? { icon: '↩️', title: `${who} took back your ${gameLabel(game)} win: −${n}`, body: 'It’s in your coin history.' }
    : { icon: '↩️', title: `${who} refunded your ${gameLabel(game)} bet: +${n}`, body: 'It’s in your coin history.' };
}

// ---------- the owner's Reverse on a coin history line ----------
// (Lines without a game card: gifts, buys, prizes, old casino lines.) The
// reversal is a grant that names the line (historyKey). Which spot in the
// history a line or a key is: its kind and time, since a rename changes the
// words in a line, and lab time's amount follows the day's shifts.
const spotOf = (kind, at) => (kind === 'hours' ? `hours|${teamDay(at - 1)}` : `${kind}|${at}`);
const spotOfKey = (key) => {
  const [kind, at] = String(key).split('|');
  return spotOf(kind, Number(at));
};
// A task is known by itself (historyKey has its id); reversals from before
// that only have its words.
const TASK_KEY = /^task:([^|]+)\|/;
const wordsKey = (x) => historyKey({ ...x, id: '' });
// Every reversal in a history, by what it undoes.
function reversals(history) {
  const keys = new Set(history.filter((x) => x.reverses).map((x) => x.reverses));
  const tasks = new Set([...keys].map((k) => TASK_KEY.exec(k)?.[1]).filter(Boolean));
  const own = (x) => keys.has(historyKey(x)) || keys.has(wordsKey(x)) || (x.kind === 'task' && tasks.has(x.id));
  const undone = new Map(); // spot → the keys there, but for tasks' own
  const lines = new Map(); // spot → the lines there, but for those tasks
  const push = (map, spot, v) => map.set(spot, [...(map.get(spot) || []), v]);
  for (const x of history) {
    if (!x.reverses) {
      if (!(x.kind === 'task' && tasks.has(x.id))) push(lines, spotOf(x.kind, x.at), x);
    } else if (!TASK_KEY.test(x.reverses)) push(undone, spotOfKey(x.reverses), x.reverses);
  }
  return { own, at: (x) => ({ undone: undone.get(spotOf(x.kind, x.at)) || [], lines: lines.get(spotOf(x.kind, x.at)) || [] }) };
}
// history: wallet().history. Returns a check: was this line already reversed?
// By its own key, or when every line at its spot has a reversal.
export function reversedIn(history = []) {
  const all = reversals(history);
  return (x) => {
    if (x.reverses) return false;
    const { undone, lines } = all.at(x);
    return all.own(x) || (undone.length > 0 && undone.length >= lines.length);
  };
}
// One of the lines at this spot was reversed, but its words have changed
// since, so there's no telling which one.
function unsure(history, x) {
  const { undone, lines } = reversals(history).at(x);
  const words = new Set(lines.map(wordsKey));
  return undone.some((k) => !words.has(k));
}
// Can the line with this key be reversed? { line } or { problem, body }. The
// line comes from the history, so its amount is never the app's word.
export function reverseCheck(history = [], key, { now = Date.now() } = {}) {
  const line = key ? history.find((x) => historyKey(x) === key) : null;
  if (!line) return { problem: 'That line isn’t in their history any more.', body: 'It may have changed. Open their history again.' };
  if (line.reverses) return { problem: 'That line is a reversal itself.', body: 'Use Add or Take away instead.' };
  if (!line.amount) return { problem: 'That line has no coins on it.' };
  if (line.held) return { problem: 'That bet is still held.', body: 'Finish or cancel the game first.' };
  if (line.card) return { problem: 'That goes through the game’s card.', body: 'Refund it from the card, so it’s put right once.' };
  // Both of these grow after they're reversed, and would then be paid again.
  if (line.kind === 'casino' && line.label === EARLIER_LABEL) return { problem: 'That line is many results in one.', body: 'It keeps growing, so it can’t be reversed. Use Add or Take away instead.' };
  if (line.kind === 'hours' && line.day === teamDay(now)) return { problem: 'Today’s lab time is still adding up.', body: 'Reverse it tomorrow, or use Take away.' };
  if (reversedIn(history)(line)) return { problem: 'That line was already reversed.', body: 'Each line is put right once.' };
  if (unsure(history, line)) return { problem: 'I can’t tell if that line was already reversed.', body: 'One from the same moment was, and its name has changed since. Use Add or Take away if this one still needs it.' };
  return { line };
}
export const reverseEntry = (line, { person, by, now = Date.now() }) => ({
  type: 'grant',
  to: person,
  amount: -line.amount,
  note: `Reversed: ${line.label}`.slice(0, 140),
  by,
  at: now,
  reverses: historyKey(line),
});
