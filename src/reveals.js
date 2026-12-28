// When a casino result may show. The server decides and pays the moment the
// bet arrives, so the answer has the result in it while the coin is still in
// the air; everything that would give it away (the words, the glow, the end
// panel, the coins on screen) waits for the animation's time to be up.
//
// It goes by the clock, never by the browser saying an animation ended (it
// may not: a hidden tab, an animation cut short), so a result always shows.
// Nothing here touches coins; it only holds back what's drawn.

// How long each animation takes (shell.css: the third reel, the fourth die,
// the coin, the ball, the fourth card dealt, one card), with a frame or two to spare.
export const SHOW_MS = { slots: 1060, dice: 900, coinflip: 1060, roulette: 1160, deal: 700, card: 420 };
const ONE_SPIN = ['slots', 'dice', 'coinflip', 'roulette'];
// A card plays its animation only when it just happened (as in Casino.jsx).
const FRESH = 8000;
// The coins on screen never wait longer than this: for an answer, and then for the card.
export const SEND_WAIT = 20000;
export const COINS_WAIT = 2500;

// What a card has to show, as { step, ms, first }. step grows with everything
// that's animated (a card dealt, the end); first: how long it waits when the
// card is new, or 0 if only a change on screen is animated. null for a game
// with nothing to hold back.
export function revealOf(c) {
  const g = c?.game;
  if (!g) return null;
  if (ONE_SPIN.includes(c.name)) return c.net == null ? null : { step: 1, ms: SHOW_MS[c.name], first: SHOW_MS[c.name] };
  if (c.name === 'blackjack') {
    const you = g.you?.length || 0;
    const dealer = g.dealer?.length || 0;
    return { step: you + dealer + (c.status === 'playing' ? 0 : 1000), ms: SHOW_MS.card, first: you === 2 && dealer <= 2 ? SHOW_MS.deal : 0 };
  }
  if (c.name === 'challenge') {
    const rolled = c.status === 'done' && g.how === 'rolled';
    return { step: rolled ? 1 : 0, ms: rolled ? SHOW_MS[g.kind === 'dice' ? 'dice' : 'coinflip'] : 0, first: 0 };
  }
  return null;
}

export function createReveals({ now, serverNow, moving, later }) {
  const cards = new Map(); // card id → { step, ms, until, begun, left }
  const watching = new Map(); // card id → how many parts of the screen show it
  const bets = new Set(); // { id, step, until }: coins on screen waiting for a card
  const subs = new Set();
  const tell = () => subs.forEach((fn) => fn());
  const subscribe = (fn) => (subs.add(fn), () => subs.delete(fn));

  // Is this card's result still held back? Everyone who asks about the same
  // card gets the same answer; the first to ask starts its time.
  function look(m) {
    const r = m?.id ? revealOf(m.cmd) : null;
    if (!r) return false;
    const had = cards.get(m.id);
    // The same step, or an older copy of the game than the one on screen.
    if (had && r.step <= had.step) return now() < had.until;
    const plays = moving() && (had ? (watching.get(m.id) || 0) > 0 : serverNow() - m.at < FRESH);
    const ms = plays ? (had ? r.ms : r.first) : 0;
    cards.set(m.id, { step: r.step, ms, until: now() + ms, begun: false, left: false });
    if (ms) later(tell, ms);
    return ms > 0;
  }
  // It's really on the screen now: the time counts from here (a slow phone
  // can take a while to draw it). mine: your coins are on it, so they wait too
  // (someone else's tap can roll a dare of yours).
  function began(id, mine = false) {
    const card = cards.get(id);
    if (!card || card.begun || now() >= card.until) return;
    card.begun = true;
    card.until = now() + card.ms;
    if (mine) bets.add({ id, step: card.step - 1, until: card.until });
    later(tell, card.ms);
    tell();
  }
  // A part of the screen that shows this card. Returns the way to stop. When
  // the last one goes (you left), its time is up.
  function watch(id, fn) {
    const off = subscribe(fn);
    watching.set(id, (watching.get(id) || 0) + 1);
    return () => {
      off();
      watching.set(id, watching.get(id) - 1);
      later(() => {
        if (watching.get(id) > 0) return;
        watching.delete(id);
        const card = cards.get(id);
        if (card) Object.assign(card, { until: 0, left: true });
        for (const b of bets) if (b.id === id) bets.delete(b);
        tell();
      }, 0);
    };
  }
  // You left this card before: it doesn't play its animation again.
  const left = (id) => !!cards.get(id)?.left;

  // A bet (game), or a move on a card that's on screen (id), was sent; answer
  // is the server's, a promise. The coins on screen stay as they are until
  // the card shows how it went.
  function holdCoins(game, answer, id = '') {
    if (!moving() || !(id ? cards.has(id) : ONE_SPIN.includes(game) || game === 'blackjack')) return answer;
    const bet = { id, step: id ? cards.get(id).step : -1, until: now() + SEND_WAIT };
    const letGo = () => {
      bets.delete(bet);
      tell();
    };
    bets.add(bet);
    tell();
    later(tell, SEND_WAIT);
    Promise.resolve(answer).then((r) => {
      if (!bets.has(bet)) return;
      bet.id = bet.id || r?.id || '';
      if (!r?.ok || !bet.id) return letGo();
      bet.until = now() + COINS_WAIT;
      later(tell, COINS_WAIT);
      tell();
    }, letGo);
    return answer;
  }
  function coinsHeld() {
    for (const b of bets) {
      const card = b.id && cards.get(b.id);
      if (now() >= b.until || (card && card.step > b.step && now() >= card.until)) bets.delete(b);
    }
    return bets.size > 0;
  }
  // For a list that shows results but not the card itself (Recent): held
  // while the card is, or while your bet is out and its card isn't drawn yet.
  function waits(m) {
    if (!m?.id || !revealOf(m.cmd)) return false;
    const card = cards.get(m.id);
    if (card) return now() < card.until;
    if (serverNow() - m.at >= FRESH || !coinsHeld()) return false;
    return [...bets].some((b) => !b.id || b.id === m.id);
  }
  return { look, began, watch, left, holdCoins, coinsHeld, waits, subscribe };
}
