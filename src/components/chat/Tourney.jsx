import { useEffect, useRef, useState } from 'react';
import { CloseIcon, Overlay } from '../common.jsx';
import { confirmDialog } from '../Dialogs.jsx';
import { serverNow } from '../../serverTime.js';
import { coinStyled } from '../../coinFormat.js';
import { GAME_ICONS, GAME_NAMES, LIMITS, SPLITS, TOURNEY_GAMES, matchOf, roundName, rounds, seedOf } from '../../../functions/shared/tournament.js';

// Tournaments (3.15, functions/shared/tournament.js): the pinned card in
// #arcade (sign up, see where you are, the bracket), the bracket view, and
// team management's form to start one (in the Board games picker). The
// server makes every match as a normal game card in #arcade and tells both
// players; this only shows the tournament and sends sign-ups.

const when = (ms) =>
  new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const left = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} days`;
};
const firstName = (n) => String(n || '').split(' ')[0];

// The card. onTourney(op) → api.play({ action: 'tourney', op, id }).
export function TourneyCard({ m, me, Name, onTourney, manager }) {
  const t = m.cmd.game || {};
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [bracket, setBracket] = useState(false);
  const [now, setNow] = useState(() => serverNow());
  const asked = useRef(0);
  // Sign-up closing: ask the server to start it (it would within 10 minutes anyway).
  useEffect(() => {
    if (t.status !== 'signup') return undefined;
    const wait = t.signupEnds - serverNow();
    const id = setTimeout(() => {
      setNow(serverNow());
      if (asked.current < 2 && onTourney) {
        asked.current++;
        onTourney('peek');
      }
    }, Math.max(1000, Math.min(wait + 1500, 2147483000)));
    const tick = setInterval(() => setNow(serverNow()), 30000);
    return () => {
      clearTimeout(id);
      clearInterval(tick);
    };
  }, [t.status, t.signupEnds, t.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (op, confirm) => {
    if (confirm && !(await confirmDialog(confirm))) return;
    setBusy(op);
    setNote('');
    const r = await onTourney?.(op);
    setBusy('');
    if (r?.note && !r.ok) setNote(r.note.title + (r.note.body ? ` ${r.note.body}` : ''));
  };
  const inIt = (t.entrants || []).includes(me);
  const mine = t.status === 'playing' ? matchOf(t, me) : null;
  const out = t.status === 'playing' && inIt && !mine;
  const game = `${GAME_ICONS[t.game] || '🎲'} ${GAME_NAMES[t.game] || 'Board game'}`;
  return (
    <div className="tn-card">
      <div className="tn-head">
        <span className="tn-trophy" aria-hidden="true">
          🏆
        </span>
        <div className="tn-title">
          <b>{t.name}</b>
          <span className="muted small">
            {game} tournament{t.by ? ` · by ${firstName(t.by)}` : ''}
          </span>
        </div>
      </div>
      <div className="tn-facts small">
        {t.fee > 0 ? (
          <span>
            Entry {coinStyled(t.fee)} coins · Pot <b>{coinStyled(t.pot)}</b> ({t.split === 'split' ? '70/30' : 'winner takes it'})
          </span>
        ) : (
          <span>Free to enter</span>
        )}
        {t.prize && <span>Prize: {t.prize}</span>}
      </div>
      {t.status === 'signup' && (
        <>
          <div className="tn-status">
            {now < t.signupEnds ? (
              <>
                <b>Sign-up open</b> <span className="muted small">closes {when(t.signupEnds)} (in {left(t.signupEnds - now)})</span>
              </>
            ) : (
              <b>Sign-up closed. Making the bracket…</b>
            )}
          </div>
          <div className="tn-people small">
            {(t.entrants || []).length ? (
              <>
                <span className="muted">{t.entrants.length} signed up:</span>{' '}
                {t.entrants.map((n, k) => (
                  <span key={n}>
                    {k ? ', ' : ''}
                    <Name name={n} />
                  </span>
                ))}
              </>
            ) : (
              <span className="muted">Nobody yet. Be the first!</span>
            )}
          </div>
          <div className="tn-actions">
            {inIt ? (
              <button type="button" className="btn small" disabled={!!busy} onClick={() => go('leave')}>
                {busy === 'leave' ? 'Leaving…' : t.fee ? `Leave (get ${coinStyled(t.fee)} back)` : 'Leave'}
              </button>
            ) : (
              <button type="button" className="btn small primary" disabled={!!busy || now >= t.signupEnds} onClick={() => go('join')}>
                {busy === 'join' ? 'Signing up…' : t.fee ? `Sign up (${coinStyled(t.fee)} coins)` : 'Sign up'}
              </button>
            )}
            {manager && (
              <>
                <button
                  type="button"
                  className="btn small"
                  disabled={!!busy || (t.entrants || []).length < 2}
                  onClick={() => go('start', { title: 'Close sign-up and start now?', body: `${t.entrants.length} people are in. The bracket is made right away.`, okLabel: 'Start now' })}
                >
                  Start now
                </button>
                <button
                  type="button"
                  className="btn small danger-text"
                  disabled={!!busy}
                  onClick={() => go('cancel', { title: 'Call off this tournament?', body: t.fee ? 'Everyone gets their entry fee back.' : 'Nobody loses anything.', okLabel: 'Call it off', danger: true })}
                >
                  Call off
                </button>
              </>
            )}
          </div>
        </>
      )}
      {t.status === 'playing' && (
        <>
          <div className="tn-status">
            <b>{roundName(t, Math.min(...t.matches.filter((x) => !x.winner).map((x) => x.r)))}</b>
            <span className="muted small"> · {t.seeds.length} players</span>
          </div>
          {mine && (
            <div className="tn-mine small">
              {mine.a && mine.b ? (
                <>
                  Your match: <b>{firstName(mine.a === me ? mine.b : mine.a)}</b>
                  {mine.card ? ' · the game card is in #arcade. Tap Play on it.' : ' · starting…'}
                </>
              ) : (
                'You’re through. Waiting to see who you play next.'
              )}
            </div>
          )}
          {out && <div className="tn-mine small muted">You’re out this time. Thanks for playing!</div>}
          <div className="tn-actions">
            <button type="button" className="btn small primary" onClick={() => setBracket(true)}>
              See the bracket
            </button>
            {manager && (
              <button
                type="button"
                className="btn small danger-text"
                disabled={!!busy}
                onClick={() => go('cancel', { title: 'Call off this tournament?', body: t.fee ? 'Everyone gets their entry fee back. Games going on finish as normal games.' : 'Games going on finish as normal games.', okLabel: 'Call it off', danger: true })}
              >
                Call off
              </button>
            )}
          </div>
        </>
      )}
      {t.status === 'done' && (
        <>
          <div className="tn-status tn-won">
            🥇 <Name name={t.winner} /> won{t.second ? <> · 🥈 <Name name={t.second} /></> : null}
          </div>
          {t.fee > 0 && t.pot > 0 && (
            <div className="small muted">
              {t.split === 'split' && t.second ? `The ${coinStyled(t.pot)} coin pot went 70/30.` : `${firstName(t.winner)} took the ${coinStyled(t.pot)} coin pot.`}
            </div>
          )}
          <div className="tn-actions">
            <button type="button" className="btn small" onClick={() => setBracket(true)}>
              See the bracket
            </button>
          </div>
        </>
      )}
      {t.status === 'cancelled' && (
        <div className="tn-status muted">{t.how === 'few' ? 'Not enough people signed up, so it’s off.' : t.how === 'season' ? 'Called off by the coin reset.' : 'Called off.'}
          {t.fee && t.how !== 'season' ? ' Entry fees went back.' : ''}</div>
      )}
      {note && <div className="casino-error small">{note}</div>}
      {bracket && <BracketView t={t} me={me} Name={Name} onClose={() => setBracket(false)} />}
    </div>
  );
}

// The bracket: one column per round on a wide screen, one under another on a phone.
export function BracketView({ t, me, Name, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const n = rounds(t);
  const byRound = Array.from({ length: n }, (_, r) => t.matches.filter((m) => m.r === r).sort((a, b) => a.k - b.k));
  const Player = ({ m, who }) => {
    const name = m[who];
    const won = m.winner && m.winner === name;
    const lost = m.winner && name && m.winner !== name;
    return (
      <div className={`tn-slot${won ? ' won' : ''}${lost ? ' lost' : ''}${name === me ? ' me' : ''}`}>
        {name ? (
          <>
            <span className="tn-seed">{seedOf(t, name)}</span>
            <span className="tn-name">
              <Name name={name} />
            </span>
            {won && <span aria-label="won">✓</span>}
          </>
        ) : (
          <span className="muted">{m.how === 'bye' || (m.r === 0 && m.winner) ? 'Bye' : 'To be decided'}</span>
        )}
      </div>
    );
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog tn-bracket" role="dialog" aria-label={`${t.name} bracket`} onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>🏆 {t.name}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            {GAME_ICONS[t.game]} {GAME_NAMES[t.game]} · numbers are seeds (random). A draw is played again; after two draws the higher seed goes on.
          </p>
          <div className="tn-rounds" style={{ '--rounds': n }}>
            {byRound.map((list, r) => (
              <section key={r} className="tn-round">
                <h3 className="fun-cap">{roundName(t, r)}</h3>
                <div className="tn-matches">
                  {list.map((m) =>
                    m.how === 'bye' ? null : (
                      <div key={`${m.r}-${m.k}`} className={`tn-match${m.card && !m.winner ? ' live' : ''}`}>
                        <Player m={m} who="a" />
                        <Player m={m} who="b" />
                        <div className="tn-note tiny muted">
                          {m.winner
                            ? m.how === 'seed'
                              ? 'Two draws: higher seed'
                              : m.draws
                                ? `Won after ${m.draws === 1 ? 'a draw' : 'draws'}`
                                : ''
                            : m.card
                              ? `Playing now${m.draws ? ' (replay)' : ''}`
                              : m.a && m.b
                                ? 'Starting…'
                                : ''}
                        </div>
                      </div>
                    ),
                  )}
                  {list.every((m) => m.how === 'bye') && <div className="muted small">Everyone here had a bye.</div>}
                </div>
              </section>
            ))}
          </div>
          {t.status === 'done' && (
            <div className="tn-status tn-won">
              🥇 <Name name={t.winner} /> {t.second && <> · 🥈 <Name name={t.second} /></>}
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}

// Team management's form (in the Board games picker): name, game, when
// sign-up closes, prize words, entry fee and how the pot is split.
const CLOSES = [
  [10, '10 minutes'],
  [60, '1 hour'],
  [24 * 60, '1 day'],
  [3 * 24 * 60, '3 days'],
  [7 * 24 * 60, '1 week'],
];
export function TourneyForm({ create, coinsOn = true, maxFee = LIMITS.fee }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [game, setGame] = useState('chess');
  const [mins, setMins] = useState(24 * 60);
  const [prize, setPrize] = useState('');
  const [fee, setFee] = useState('');
  const [split, setSplit] = useState('winner');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [made, setMade] = useState(false);
  if (!open)
    return (
      <button type="button" className="btn small tn-start" onClick={() => setOpen(true)}>
        🏆 Start a tournament
      </button>
    );
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNote('');
    const r = await create({ name, game, signupEnds: serverNow() + mins * 60000, prize, fee: coinsOn ? Number(fee || 0) : 0, split });
    setBusy(false);
    if (r?.note && !r.ok) return setNote(r.note.title + (r.note.body ? ` ${r.note.body}` : ''));
    setMade(true);
  };
  if (made)
    return (
      <div className="tn-form">
        <b>🏆 It’s up!</b>
        <span className="muted small">The tournament card is pinned in #arcade. Everyone can sign up there.</span>
      </div>
    );
  return (
    <form className="tn-form" onSubmit={submit}>
      <b>Start a tournament</b>
      <label className="tn-field">
        <span className="small">Name</span>
        <input className="input" value={name} maxLength={LIMITS.name} placeholder="December Checkers Cup" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="tn-field">
        <span className="small">Game</span>
        <select className="input" value={game} onChange={(e) => setGame(e.target.value)}>
          {TOURNEY_GAMES.map((g) => (
            <option key={g} value={g}>
              {GAME_ICONS[g]} {GAME_NAMES[g]}
            </option>
          ))}
        </select>
      </label>
      <label className="tn-field">
        <span className="small">Sign-up closes in</span>
        <select className="input" value={mins} onChange={(e) => setMins(Number(e.target.value))}>
          {CLOSES.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="tn-field">
        <span className="small">Prize (optional, just words)</span>
        <input className="input" value={prize} maxLength={LIMITS.prize} placeholder="Pizza at the next meeting" onChange={(e) => setPrize(e.target.value)} />
      </label>
      {coinsOn && (
        <div className="tn-row">
          <label className="tn-field">
            <span className="small">Entry fee (coins, optional)</span>
            <input className="input" inputMode="numeric" value={fee} placeholder="0" onChange={(e) => setFee(e.target.value.replace(/\D/g, '').slice(0, String(maxFee).length))} />
          </label>
          {Number(fee) > 0 && (
            <label className="tn-field">
              <span className="small">The pot goes</span>
              <select className="input" value={split} onChange={(e) => setSplit(e.target.value)}>
                {Object.entries(SPLITS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <p className="muted tiny">Single elimination with random seeds. Byes when the count is odd. Trotbot doesn’t play.</p>
      {note && <div className="casino-error small">{note}</div>}
      <div className="tn-actions">
        <button type="button" className="btn small" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" className="btn small primary" disabled={busy || !name.trim()}>
          {busy ? 'Starting…' : 'Start it'}
        </button>
      </div>
    </form>
  );
}
