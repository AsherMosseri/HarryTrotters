import { useEffect, useRef } from 'react';
import { Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { CommandCard } from '../chat/Commands.jsx';
import { GAME_BY_ID, canReplay, cardLive, resultOf, sheetFor } from '../../../functions/shared/arcadeHome.js';
import { CASINO } from '../../../functions/shared/casino.js';
import { ICON as GAME_ICON, LABEL as GAME_LABEL, MULTI } from '../../../functions/shared/arcade.js';
import { coinsText } from '../../../functions/shared/coinText.js';
import { isCup } from '../../../functions/shared/tournament.js';
import { VIEW_GAMES } from '../chat/liveGames.js';
import { useHeld } from '../chat/useReveals.js';
import { GameArt } from './art.jsx';
import { ArcadeMode } from './arcadeMode.js';
import './play.css';

const first = (n) => String(n || '').split(' ')[0];
const nameOf = (c) => (c?.name === 'tourney' ? (isCup(c.game) ? 'Cat Cup' : c.game?.name || 'Tournament') : GAME_BY_ID[c?.name]?.name || GAME_LABEL[c?.name] || 'Game');

// What a finished card's Rematch opens: the same game's start sheet, filled
// in from the card (the same bet and options; the other player).
export function rematchOf(m, me, roster) {
  const c = m?.cmd;
  if (!c || !GAME_BY_ID[c.name] || c.game?.tourney || c.name === 'lottery' || c.name === 'jackpot') return null;
  const typed = String(m.text || '').replace(/^\/\S+\s*/, '');
  const sheet = sheetFor(c.name, typed, roster);
  if (!sheet) return null;
  const g = c.game || {};
  if (sheet.who === 'person' && sheet.person === me) sheet.person = g.a && g.a !== me ? g.a : g.b && g.b !== me ? g.b : '';
  return sheet;
}

// What can be shared from a card on screen: { kind, id, title, line } or null.
export function shareOf(m, me) {
  const c = m?.cmd;
  if (!c) return null;
  if (c.name === 'tourney') return c.game?.status === 'cancelled' ? null : { kind: 'tourney', id: m.id, title: nameOf(c), line: 'The tournament: sign up, or follow the bracket.' };
  if (MULTI.includes(c.name) && c.status === 'open') {
    const g = c.game || {};
    const mine = g.a === me || (c.name === 'heist' && (g.crew || [])[0] === me) || (c.name === 'typerace' && m.by === me) || (c.name === 'empire' && (g.seats || [])[0]?.name === me);
    return mine ? { kind: 'invite', id: m.id, title: 'your invite', line: 'Anyone can tap Join on it.' } : null;
  }
  if (cardLive(m)) return null;
  const r = resultOf(m, me);
  if (!r || r.who !== me) return null;
  return { kind: 'result', id: m.id, title: 'your result', line: `${first(me)} ${r.line}` };
}

// A game, full screen (4.0 Arcade): the back button, its name, the bet or
// pot, and Share, over the game's own card (the same one #arcade shows, so
// every game plays exactly as before, its limit and cap lines included).
// When it's over: what happened, with Rematch, Share and Back.
export default function ArcadeGame({ m, me, roster, api, manager, onPerson, onBack, onShare, onRematch }) {
  const ref = useRef(null);
  // A win is celebrated only when the game ends while it's on screen (not
  // every time a finished game is opened).
  const sawLive = useRef(false);
  // Focus comes here once, when the game opens. The Arcade hands over a new
  // onBack every time it redraws, and running this again each time pulled
  // focus out of Type race's (and Hangman's Solve it) box mid-word, closing
  // the keyboard; the newest onBack is read when Escape is pressed instead.
  const backRef = useRef(onBack);
  backRef.current = onBack;
  useEffect(() => {
    const back = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('.ask-backdrop, .arc-sheet') && backRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  const c = m?.cmd;
  const conv = 'arcade';
  const g = c?.game || {};
  const bet = c ? (CASINO.includes(c.name) ? Number(c.bet) || 0 : Number(g.bet) || 0) : 0;
  const players = c && MULTI.includes(c.name) ? [g.a, g.b, ...(g.crew || []), ...(g.seats || []).map((x) => x?.name)].filter(Boolean) : [];
  const pot = bet && players.length > 1 ? bet * new Set(players).size : 0;
  // The coin's still in the air, or the reels are turning: how it went waits for them.
  const held = useHeld(m);
  const ended = c && c.name !== 'tourney' && !cardLive(m) && (c.status === 'done' || c.net != null || ['declined', 'cancelled', 'expired'].includes(g.how));
  const over = ended && !held;
  const r = over ? resultOf(m, me) : null;
  const share = c && !held ? shareOf(m, me) : null;
  const rematch = over && canReplay(m, me) ? rematchOf(m, me, roster) : null;
  const icon = c ? (c.name === 'tourney' ? (isCup(c.game) ? 'cup' : 'pets') : c.name) : 'pets';
  if (c && !ended) sawLive.current = true;
  const won = !!(r?.win && r.who === me);
  return (
    <Overlay>
      <div className="arc arc-game" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={c ? nameOf(c) : 'Game'} data-msg={m?.id}>
        <header className="arc-game-head">
          <button type="button" className="btn arc-back" onClick={onBack} aria-label="Back to the Arcade">
            <Icon name="left" size={22} /> <span className="arc-back-label">Arcade</span>
          </button>
          <span className="arc-game-title">
            <span className="arc-game-art">{GAME_BY_ID[c?.name] ? <GameArt id={icon} size={28} /> : <span aria-hidden="true">{GAME_ICON[c?.name] || '🏆'}</span>}</span>
            <b>{c ? nameOf(c) : 'Loading…'}</b>
            {bet > 0 && <span className="arc-game-bet">{pot ? `Pot ${coinsText(pot)}` : `Bet ${coinsText(bet)}`}</span>}
          </span>
          {/* One place to share: up here while the game is going, in the panel below once it's over. */}
          {share && !over && (
            <button type="button" className="btn arc-share-top" onClick={() => onShare(share)}>
              <Icon name="share" size={18} /> Share
            </button>
          )}
        </header>
        <div className="arc-game-body">
          {!c ? (
            <p className="arc-quiet">Loading the game…</p>
          ) : (
            // A board game fills the screen: its view sizes itself to this box
            // (gv-body, the same size container as #arcade's game view).
            <div className={`arc-game-card arc-stage-${c.name}${VIEW_GAMES.includes(c.name) ? ' arc-view gv-body' : ''}`}>
              <ArcadeMode.Provider value={true}>
              <CommandCard
                m={m}
                conv={conv}
                me={me}
                onPerson={onPerson}
                manager={manager}
                onMove={(move) => api.play({ action: 'move', conv, msgId: m.id, move })}
                onBuy={(n, game = 'lottery') => api.play({ action: 'run', game, args: [String(n)], conv })}
                onChallenge={(args) => api.play({ action: 'run', game: 'challenge', args, conv })}
                onRun={(game, args) => api.play({ action: 'run', game, args, conv })}
                onTourney={(op, extra) => api.play({ action: 'tourney', op, id: m.id, conv, ...extra })}
              />
              </ArcadeMode.Provider>
            </div>
          )}
          {over && (
            <section className={`arc-end${won ? ' won' : ''}${won && sawLive.current ? ' fresh' : ''}`} aria-label="How it went">
              {/* The win burst plays only with Celebrations on (and not in Calm chat); see play.css. */}
              {won && sawLive.current && (
                <span className="arc-win-burst" aria-hidden="true">
                  {Array.from({ length: 12 }, (_, i) => (
                    <i key={i} style={{ '--i': i }} />
                  ))}
                </span>
              )}
              {r ? (
                <p className="arc-end-line">
                  <b>{r.who === me ? 'You' : first(r.who)}</b> {r.line}
                </p>
              ) : (
                <p className="arc-end-line">This game is over.</p>
              )}
              <div className="arc-end-btns">
                {rematch && (
                  <button type="button" className="btn primary arc-btn-go" onClick={() => onRematch(rematch)}>
                    {MULTI.includes(c.name) && rematch.person ? 'Rematch' : 'Play again'}
                  </button>
                )}
                {share && (
                  <button type="button" className="btn arc-btn" onClick={() => onShare(share)}>
                    <Icon name="share" size={18} /> Share
                  </button>
                )}
                <button type="button" className="btn arc-btn-quiet" onClick={onBack}>
                  Back
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </Overlay>
  );
}
