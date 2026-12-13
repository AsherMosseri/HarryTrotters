import { useMemo, useState } from 'react';
import { TIMES } from '../../../functions/shared/arcade.js';
import * as E from '../../../functions/shared/empire.js';
import { Icon } from '../shell/icons.jsx';
import { confirmDialog } from '../Dialogs.jsx';
import { openGameView } from './liveGames.js';
import { CoinNum } from '../CoinNum.jsx';
import { coinStyled } from '../../coinFormat.js';

// Parts Empire (3.15, functions/shared/empire.js): the card in #arcade (the
// lobby, then who's winning and whose turn it is) and the big board in the
// game view. Every move goes to the server (m:roll, m:buy…), which checks it
// with the same rules file; the buttons here only offer what's allowed.

const first = (n) => (E.isBot(n) ? n : String(n || '').split(' ')[0]);
const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
};
const LEVEL_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
// Each group's color on the board.
export const GROUP_COLOR = {
  bin: '#9c7a5b',
  wire: '#3aa0d8',
  shop: '#c2569b',
  fab: '#e8892d',
  code: '#d64545',
  field: '#e3c231',
  outreach: '#2f9e5b',
  comp: '#2f4fb5',
};
// The seat colors (owner marks and pieces' rings).
export const SEAT_COLOR = ['#e5484d', '#3e7bfa', '#2fa36b', '#b26ad8'];
const bucks = (n) => `${Number(n || 0).toLocaleString('en-US')}`;
const seatsOf = (g) => (g.st ? g.st.players.map((p) => p.name) : (g.seats || []).map((x) => x.name));
export const inEmpire = (g, me) => seatsOf(g).includes(me);

// Where space i sits on a 10×10 grid: Kickoff bottom right, then left along
// the bottom, up the left side, right along the top, down the right side.
export function cellOf(i) {
  if (i <= 9) return { r: 10, c: 10 - i };
  if (i <= 18) return { r: 10 - (i - 9), c: 1 };
  if (i <= 27) return { r: 1, c: 1 + (i - 18) };
  return { r: 1 + (i - 27), c: 10 };
}

function Players({ g, me, Name, compact = false }) {
  const st = g.st;
  return (
    <ul className={`em-players${compact ? ' compact' : ''}`}>
      {st.players.map((p, i) => (
        <li key={p.name} className={`${st.turn === i && g.status === 'playing' ? 'turn' : ''}${p.out ? ' out' : ''}${p.name === me ? ' me' : ''}`}>
          <span className="em-piece" style={{ '--seat': SEAT_COLOR[i] }} aria-hidden="true">
            {p.piece}
          </span>
          <span className="em-pname">{E.isBot(p.name) ? <b>🤖 {p.name}</b> : <Name name={p.name} />}</span>
          {p.out ? (
            <span className="muted tiny">out</span>
          ) : (
            <span className="em-cash small" title="Bucks in hand, and net worth">
              <b>{bucks(p.cash)}</b>
              <span className="muted tiny"> · worth {bucks(E.worth(st, i))}</span>
            </span>
          )}
          {p.jail > 0 && !p.out && (
            <span className="tiny" title="In Robot Inspection">
              🔧
            </span>
          )}
          {p.passes > 0 && (
            <span className="tiny" title="Inspection Pass">
              🎫
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Status({ g, me, now }) {
  const st = g.st;
  const cur = st.players[st.turn];
  const mine = cur.name === me;
  const left = Math.min(TIMES.boardTurn, g.lastAt + TIMES.boardTurn - now);
  return (
    <div className={`chess-status${mine ? ' mine' : ''}`} role="status">
      <b>{mine ? (st.phase === 'buy' ? 'Buy it?' : 'Your turn') : `${first(cur.name)}’s turn`}</b>
      <span className="muted small">
        Round {Math.min(st.round, st.rounds)} of {st.rounds}
      </span>
      {!E.isBot(cur.name) && <span className="muted small mono">{left > 0 ? clock(left) : 'time’s up'}</span>}
    </div>
  );
}

function Result({ g, Name }) {
  if (g.status !== 'done') return null;
  const plain = { cancelled: 'Called off.', expired: 'Nobody started it in time.' }[g.how];
  if (plain) return <div className="muted small arc-result">{plain}{g.bet ? ' Bets went back.' : ''}</div>;
  const how = { rounds: 'after the last round', last: 'the last one standing', timeout: 'the game was left too long', bots: 'only Trotbot was left' }[g.how] || '';
  if (!g.winner)
    return (
      <div className="arc-result push">
        🤝 A tie for the most net worth{g.bet ? ': bets back' : ''} <span className="muted small">({how})</span>
      </div>
    );
  const people = seatsOf(g).filter((n) => !E.isBot(n)).length;
  return (
    <div className="arc-result win">
      🏆 {E.isBot(g.winner) ? <b className="arc-bot">🤖 {g.winner}</b> : <Name name={g.winner} />} wins
      {g.bet ? (
        <>
          {' '}
          · <CoinNum n={g.bet * people} />
        </>
      ) : null}
      <span className="muted small"> ({how})</span>
    </div>
  );
}

// The lobby: who's in, who's invited, join or start.
function Lobby({ g, me, act, Name, now, mv }) {
  const [level, setLevel] = useState('medium');
  const host = me === g.a;
  const seated = inEmpire(g, me);
  const invited = (g.invited || []).filter((n) => !seatsOf(g).includes(n));
  const busy = !!mv.pending;
  const left = g.expiresAt - now;
  return (
    <div className="em-lobby">
      <div className="small">
        <b>Players ({g.seats.length} of 4):</b>{' '}
        {g.seats.map((x, i) => (
          <span key={x.name}>
            {i ? ', ' : ''}
            {E.isBot(x.name) ? `🤖 ${x.name} (${LEVEL_NAME[x.level] || 'Medium'})` : <Name name={x.name} />}
          </span>
        ))}
      </div>
      {invited.length > 0 && (
        <div className="small muted">
          Waiting for:{' '}
          {invited.map((n, i) => (
            <span key={n}>
              {i ? ', ' : ''}
              <Name name={n} />
            </span>
          ))}
        </div>
      )}
      <div className="small muted">
        {g.bet ? (
          <>
            Bet: <CoinNum n={g.bet} /> each, the winner takes the pot.{' '}
          </>
        ) : (
          'Just for fun. '
        )}
        {left > 0 ? `Starts within ${clock(left)} or it’s off.` : 'Time’s up.'}
      </div>
      {mv.error && <div className="casino-error small">{mv.error}</div>}
      <div className="tn-actions">
        {!seated && g.seats.length < 4 && (
          <button type="button" className="btn small primary" disabled={busy} onClick={() => act('join')}>
            {mv.pending === 'join' ? 'Joining…' : g.bet ? `Join (${coinStyled(g.bet)} coins)` : 'Join'}
          </button>
        )}
        {!seated && (g.invited || []).includes(me) && (
          <button type="button" className="btn small" disabled={busy} onClick={() => act('decline')}>
            Not this time
          </button>
        )}
        {seated && !host && (
          <button type="button" className="btn small" disabled={busy} onClick={() => act('leave')}>
            Leave
          </button>
        )}
        {host && (
          <>
            <button type="button" className="btn small primary" disabled={busy || g.seats.length < 2} onClick={() => act('start')}>
              {mv.pending === 'start' ? 'Starting…' : 'Start the game'}
            </button>
            {!g.bet && g.seats.length < 4 && (
              <span className="em-addbot">
                <select className="input" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Trotbot’s level">
                  {E.LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {LEVEL_NAME[l]}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn small" disabled={busy} onClick={() => act(`bot:${level}`)}>
                  + Trotbot
                </button>
              </span>
            )}
            <button type="button" className="btn small" disabled={busy} onClick={() => act('cancel')}>
              Call off
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- the card in the chat ----------
export function EmpireCard({ g, me, act, Name, now, mv, conv, m }) {
  const player = inEmpire(g, me);
  const open = () => openGameView({ conv, m });
  const live = g.status === 'playing';
  const st = g.st;
  const mine = live && st.players[st.turn].name === me;
  const late = live && now - g.lastAt > TIMES.boardTurn && !E.isBot(st.players[st.turn].name);
  return (
    <div className="em-card">
      <div className="em-title">
        <span aria-hidden="true">🏭</span> <b>Parts Empire</b>
        <span className="muted small">{g.status === 'open' ? ' · getting ready' : ` · ${seatsOf(g).length} players`}</span>
      </div>
      {g.status === 'open' && <Lobby g={g} me={me} act={act} Name={Name} now={now} mv={mv} />}
      {st && (
        <>
          {live && <Status g={g} me={me} now={now} />}
          <Players g={g} me={me} Name={Name} compact />
          {live && st.log.length > 0 && <div className="muted small em-last">{st.log[st.log.length - 1]}</div>}
          <div className="tn-actions">
            <button type="button" className={`btn game-open${mine ? ' primary' : ''}`} onClick={open}>
              <Icon name={player || !live ? 'expand' : 'eye'} /> {live ? (player ? (mine ? 'Play' : 'Open') : 'Watch') : 'See the board'}
            </button>
            {late && player && !mine && (
              <button type="button" className="btn small" onClick={() => act('claim')}>
                Play {first(st.players[st.turn].name)}’s turn
              </button>
            )}
          </div>
        </>
      )}
      {live && mv.error && <div className="casino-error small">{mv.error}</div>}
      <Result g={g} Name={Name} />
    </div>
  );
}

// ---------- the game view ----------
function Space({ st, i, sel, onPick, pieces }) {
  const s = E.SPACES[i];
  const { r, c } = cellOf(i);
  const o = st.own[i];
  const corner = i % 9 === 0;
  return (
    <button
      type="button"
      className={`em-cell${corner ? ' corner' : ''}${sel ? ' sel' : ''}${o >= 0 ? ' owned' : ''}`}
      style={{ gridRow: r, gridColumn: c, '--grp': GROUP_COLOR[s.g] || 'transparent', '--own': o >= 0 ? SEAT_COLOR[o] : 'transparent' }}
      onClick={() => onPick(i)}
      aria-label={`${E.nameOf(st, i)}${o >= 0 ? `, owned by ${st.players[o].name}` : ''}`}
    >
      {s.g && <span className="em-bar" aria-hidden="true" />}
      <span className="em-icon" aria-hidden="true">
        {E.ICON_OF(s)}
      </span>
      <span className={`em-name${/\S{11}/.test(E.nameOf(st, i)) ? ' long' : ''}`}>{E.nameOf(st, i)}</span>
      {st.lvl[i] > 0 && <span className="em-lvl">{'▮'.repeat(st.lvl[i])}</span>}
      {pieces.length > 0 && (
        <span className="em-here">
          {pieces.map((k) => (
            <span key={k} style={{ '--seat': SEAT_COLOR[k] }}>
              {st.players[k].piece}
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

function SpaceInfo({ st, i, me, seat, mine, mv }) {
  const s = E.SPACES[i];
  const o = st.own[i];
  const g = s.g;
  const lines = [];
  if (s.price) lines.push(`Price ${bucks(s.price)}`);
  if (s.k === 'prop') {
    lines.push(`Rent ${s.rent} (whole group ${s.rent * 2}; upgrades ${E.MULT.slice(1).map((x) => s.rent * x).join(' / ')})`);
    lines.push(`Upgrade ${E.upCost(i)}`);
  }
  if (s.k === 'supplier') lines.push(`Rent ${E.SUPPLIER_RENT} for one supplier, ${E.SUPPLIER_RENT * 2} for both`);
  if (s.k === 'service') lines.push('Rent 4× the dice for one service, 10× for both');
  if (s.k === 'fee') lines.push(`Pay ${s.fee}`);
  if (s.k === 'go') lines.push(`Pass it for a ${E.SPONSOR} sponsor check`);
  if (s.k === 'jail') lines.push(`Stuck until doubles, or pay ${E.JAIL_FEE} to be re-inspected (or use a pass). Third try: pay and go.`);
  if (s.k === 'tojail') lines.push('Go straight to Robot Inspection.');
  if (s.k === 'free') lines.push('A free rest.');
  if (s.k === 'tip') lines.push('Draw a Mentor Tip card (mostly good).');
  if (s.k === 'fault') lines.push('Draw a Field Fault card (mostly bad).');
  const canUp = mine && st.phase !== 'buy' && E.canBuild(st, seat, i);
  const canSell = mine && st.phase !== 'buy' && E.canSell(st, seat, i);
  return (
    <div className="em-info" style={{ '--grp': GROUP_COLOR[g] || 'var(--border)' }}>
      <div className="em-info-head">
        <span aria-hidden="true">{E.ICON_OF(s)}</span> <b>{E.nameOf(st, i)}</b>
        {g && <span className="muted small"> · {E.groupName(st, g)}</span>}
      </div>
      <div className="muted small">{lines.join(' · ')}</div>
      {s.price > 0 && (
        <div className="small">
          {o >= 0 ? (
            <>
              Owned by <b>{st.players[o].name === me ? 'you' : first(st.players[o].name)}</b>
              {st.lvl[i] > 0 ? ` · ${st.lvl[i]} upgrade${st.lvl[i] > 1 ? 's' : ''}` : ''} · rent now {E.rentOf(st, i)}
              {s.k === 'service' ? ' (with a 7)' : ''}
            </>
          ) : (
            'Nobody owns it yet.'
          )}
        </div>
      )}
      {(canUp || canSell) && (
        <div className="tn-actions">
          {canUp && (
            <button type="button" className="btn small primary" disabled={!!mv.pending} onClick={() => mv.send(`m:up:${i}`)}>
              Upgrade ({E.upCost(i)})
            </button>
          )}
          {canSell && (
            <button type="button" className="btn small" disabled={!!mv.pending} onClick={() => mv.send(`m:sell:${i}`)}>
              {st.lvl[i] > 0 ? `Sell an upgrade (+${Math.floor(E.upCost(i) / 2)})` : `Sell back (+${Math.floor(s.price / 2)})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Offering a trade: pick someone, what you give, what you want, and bucks.
function TradeForm({ st, seat, mv, onClose }) {
  const others = st.players.map((p, i) => (i !== seat && !p.out ? i : -1)).filter((i) => i >= 0);
  const [to, setTo] = useState(others[0]);
  const [give, setGive] = useState([]);
  const [get, setGet] = useState([]);
  const [cash, setCash] = useState('');
  const [dir, setDir] = useState('pay');
  const tradeable = (who) => E.BUYABLE.filter((i) => st.own[i] === who && !(E.SPACES[i].g && E.groupSpaces(E.SPACES[i].g).some((j) => st.lvl[j] > 0)));
  const flip = (list, set, i) => set(list.includes(i) ? list.filter((x) => x !== i) : [...list, i]);
  const n = Math.min(Number(cash) || 0, 99999);
  const send = () => {
    mv.send(`m:offer:${to}:${give.join(',')}:${get.join(',')}:${dir === 'pay' ? n : -n}`);
    onClose();
  };
  const Pick = ({ who, list, set }) => (
    <div className="em-picks">
      {tradeable(who).length ? (
        tradeable(who).map((i) => (
          <label key={i} className={`em-pick${list.includes(i) ? ' on' : ''}`} style={{ '--grp': GROUP_COLOR[E.SPACES[i].g] || 'var(--border)' }}>
            <input type="checkbox" checked={list.includes(i)} onChange={() => flip(list, set, i)} /> {E.ICON_OF(E.SPACES[i])} {E.nameOf(st, i)}
          </label>
        ))
      ) : (
        <span className="muted tiny">Nothing to trade.</span>
      )}
    </div>
  );
  return (
    <div className="em-trade">
      <div className="em-trade-row">
        <b>Trade with</b>
        <select className="input" value={to} onChange={(e) => (setTo(Number(e.target.value)), setGet([]))}>
          {others.map((i) => (
            <option key={i} value={i}>
              {st.players[i].piece} {first(st.players[i].name)}
            </option>
          ))}
        </select>
      </div>
      <div className="small">You give:</div>
      <Pick who={seat} list={give} set={setGive} />
      <div className="small">You get:</div>
      <Pick who={to} list={get} set={setGet} />
      <div className="em-trade-row">
        <select className="input" value={dir} onChange={(e) => setDir(e.target.value)} aria-label="Who pays bucks">
          <option value="pay">You add</option>
          <option value="ask">They add</option>
        </select>
        <input className="input em-bucks" inputMode="numeric" placeholder="0" value={cash} onChange={(e) => setCash(e.target.value.replace(/\D/g, '').slice(0, 5))} aria-label="Bucks" />
        <span className="small muted">bucks</span>
      </div>
      <div className="tn-actions">
        <button type="button" className="btn small" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn small primary" disabled={!give.length && !get.length} onClick={send}>
          Offer it
        </button>
      </div>
    </div>
  );
}

export function EmpireView({ g, me, act, Name, now, mv }) {
  const st = g.st;
  const seat = st ? st.players.findIndex((p) => p.name === me) : -1;
  const [sel, setSel] = useState(null);
  const [trading, setTrading] = useState(false);
  const piecesAt = useMemo(() => {
    const at = {};
    if (st) st.players.forEach((p, k) => !p.out && (at[p.pos] = [...(at[p.pos] || []), k]));
    return at;
  }, [st]);
  if (g.status === 'open' || !st)
    return (
      <div className="em-view">
        <Lobby g={g} me={me} act={act} Name={Name} now={now} mv={mv} />
      </div>
    );
  const live = g.status === 'playing';
  const cur = st.players[st.turn];
  const mine = live && seat === st.turn;
  const me0 = seat >= 0 ? st.players[seat] : null;
  const late = live && now - g.lastAt > TIMES.boardTurn && !E.isBot(cur.name) && seat >= 0 && !mine;
  const busy = !!mv.pending;
  const t = st.trade;
  const here = E.SPACES[cur.pos];
  const resign = async () => {
    const ok = await confirmDialog({
      title: 'Resign from Parts Empire?',
      body: `Your spaces go back to the bank${g.bet ? ' and you lose your bet' : ''}.`,
      okLabel: 'Resign',
      danger: true,
    });
    if (ok) act('resign');
  };
  return (
    <div className="em-view">
      <div className="chess-line">{live ? <Status g={g} me={me} now={now} /> : <Result g={g} Name={Name} />}</div>
      {t && live && (
        <div className="em-offer" role="status">
          <b>
            {first(st.players[t.from].name)} offers {first(st.players[t.to].name)}:
          </b>{' '}
          {t.give.map((i) => E.nameOf(st, i)).join(', ') || 'nothing'}
          {t.cash > 0 ? ` + ${t.cash} bucks` : ''} for {t.get.map((i) => E.nameOf(st, i)).join(', ') || 'nothing'}
          {t.cash < 0 ? ` + ${-t.cash} bucks` : ''}
          {t.to === seat && (
            <span className="tn-actions">
              <button type="button" className="btn small primary" disabled={busy} onClick={() => mv.send('m:accept')}>
                Accept
              </button>
              <button type="button" className="btn small" disabled={busy} onClick={() => mv.send('m:decline')}>
                No thanks
              </button>
            </span>
          )}
          {t.from === seat && (
            <button type="button" className="btn small" disabled={busy} onClick={() => mv.send('m:cancel')}>
              Take it back
            </button>
          )}
        </div>
      )}
      <div className="em-board" role="group" aria-label="The board">
        {E.SPACES.map((_, i) => (
          <Space key={i} st={st} i={i} sel={sel === i} onPick={(k) => setSel(sel === k ? null : k)} pieces={piecesAt[i] || []} />
        ))}
        <div className="em-center">
          <div className="em-dice" aria-label={`Dice: ${st.dice.join(' and ')}`}>
            {st.dice[0] > 0 && (
              <>
                <span className="em-die">{st.dice[0]}</span>
                <span className="em-die">{st.dice[1]}</span>
              </>
            )}
          </div>
          <ol className="em-log">
            {st.log.slice(-5).map((l, k) => (
              <li key={`${st.log.length}-${k}`}>{l}</li>
            ))}
          </ol>
        </div>
      </div>
      {mine && (
        <div className="em-actions">
          {st.phase === 'roll' && cur.jail > 0 && (
            <>
              <button type="button" className="btn small" disabled={busy || cur.cash < E.JAIL_FEE} onClick={() => mv.send('m:pay')}>
                Pay {E.JAIL_FEE} to leave
              </button>
              {cur.passes > 0 && (
                <button type="button" className="btn small" disabled={busy} onClick={() => mv.send('m:pass')}>
                  Use a pass
                </button>
              )}
            </>
          )}
          {st.phase === 'roll' && (
            <button type="button" className="btn primary" disabled={busy} onClick={() => mv.send('m:roll')}>
              🎲 {cur.jail > 0 ? 'Roll for doubles' : st.again ? 'Doubles! Roll again' : 'Roll'}
            </button>
          )}
          {st.phase === 'buy' && (
            <>
              <button type="button" className="btn primary" disabled={busy} onClick={() => mv.send('m:buy')}>
                Buy {E.nameOf(st, cur.pos)} for {bucks(here.price)}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => mv.send('m:skip')}>
                No thanks
              </button>
            </>
          )}
          {st.phase === 'end' && (
            <button type="button" className="btn primary" disabled={busy} onClick={() => mv.send('m:end')}>
              End turn
            </button>
          )}
          {st.phase !== 'buy' && !t && !trading && (
            <button type="button" className="btn small" disabled={busy} onClick={() => setTrading(true)}>
              Trade
            </button>
          )}
        </div>
      )}
      {mine && trading && <TradeForm st={st} seat={seat} mv={mv} onClose={() => setTrading(false)} />}
      {mv.error && <div className="casino-error small">{mv.error}</div>}
      {sel != null && <SpaceInfo st={st} i={sel} me={me} seat={seat} mine={mine} mv={mv} />}
      {sel == null && live && <div className="muted tiny">Tap a space to see it{mine ? ', upgrade or sell' : ''}.</div>}
      <Players g={g} me={me} Name={Name} />
      <div className="chess-actions">
        <span className="muted tiny bg-rules">{E.RULES}</span>
        {live && me0 && !me0.out && (
          <span className="chess-btns">
            {late && (
              <button type="button" className="btn small primary" onClick={() => act('claim')}>
                Play {first(cur.name)}’s turn
              </button>
            )}
            <button type="button" className="btn small" onClick={resign}>
              Resign
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
