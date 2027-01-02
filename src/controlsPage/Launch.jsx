import { useEffect, useLayoutEffect, useRef } from 'react';
import { relTime } from '../util.js';
import { freshSeason } from '../../functions/shared/coinSeason.js';
import { Icon } from '../components/shell/icons.jsx';
import { confirmDialog } from '../components/Dialogs.jsx';

// Launch 4.0 and its film, in the owner's Controls. Never in Help, the tour or
// the update log. What's going on with each is kept in ControlsPage (state,
// setState): leaving this page mid-launch mustn't lose "Launching…" or what
// went wrong.

// How long after the launch Controls still opens with the film's card.
const NEW_FOR = 30 * 864e5;
// The card on top: launching, then the film until it's been played. After
// that it's a normal row ('').
export const launchCard = ({ live, liveAt = 0, filmAt = 0, now = Date.now() }) => (!live ? 'launch' : !filmAt && now - liveAt < NEW_FOR ? 'film' : '');

// state: the launch's, film: the film's (both kept in ControlsPage).
export function LaunchCard({ show, state, film: play = {}, onOpen }) {
  const film = show === 'film';
  const words = film
    ? play.busy === 'play'
      ? 'Starting…'
      : play.msg
        ? 'The film didn’t start'
        : '4.0 is on for everyone'
    : state.busy
      ? 'Launching…'
      : state.failed
        ? 'The launch may not have gone through'
        : 'Only you have 4.0 right now';
  return (
    <section className="ctl-hero" aria-label={film ? 'Launch film' : 'Launch 4.0'}>
      <span className="ctl-hero-ic" aria-hidden="true">
        <Icon name={film ? 'play' : 'flag'} size={22} />
      </span>
      <span className="ctl-hero-text">
        <b>{film ? 'Play the launch film' : 'Launch 4.0'}</b>
        <span>{words}</span>
      </span>
      <button type="button" className="btn primary" data-page="launch" onClick={onOpen}>
        {film ? 'Open film page' : 'Open launch page'}
      </button>
    </section>
  );
}

// The question that opens under a button: focused as it opens, and the button
// again when it's canceled.
function useAsk(asking) {
  const box = useRef(null);
  const button = useRef(null);
  const was = useRef(asking);
  useLayoutEffect(() => {
    if (was.current === asking) return;
    was.current = asking;
    (asking ? box : button).current?.focus({ preventScroll: true });
    if (asking) box.current?.scrollIntoView({ block: 'nearest' });
  }, [asking]);
  return { box, button };
}

// 4.0 (3.13–3.15 and the new coin rules): only on for the owner until he
// launches it here. Launching can start a new coin season first (everyone
// starts at 100); if that reset doesn't go through, 4.0 doesn't launch.
// Turning it back off changes no coins.
export function FourSection({ live, launch, onSave, season, state, setState }) {
  const { asking, busy, failed } = state;
  // The new-season box: ticked, unless a season just started (state.reset is
  // null until the owner touches it).
  const fresh = freshSeason(season);
  const reset = state.reset ?? !fresh;
  // The launch can go through even when its answer gets lost. Once 4.0 is on,
  // "try again" would be wrong.
  const msg = live && failed ? `4.0 is on for everyone.${fresh ? ` Coin season ${season.n} is on.` : ''}` : state.msg;
  const put = (patch) => setState((s) => ({ ...s, ...patch }));
  const { box, button } = useAsk(asking && !live);
  const go = async () => {
    put({ busy: true, msg: '', failed: false });
    let r;
    try {
      r = await launch(reset);
    } catch (e) {
      r = { error: `4.0 didn’t launch: ${e?.message || 'that didn’t go through.'}` };
    }
    if (r?.ok) put({ busy: false, asking: false, msg: reset ? '4.0 is on for everyone, and a new coin season started.' : '4.0 is on for everyone.' });
    else put({ busy: false, failed: true, msg: r?.error || '4.0 didn’t launch. Try again.' });
  };
  const off = async () => {
    const ok = await confirmDialog({
      title: 'Turn 4.0 back off?',
      body: 'Everyone but you goes back to the app from before 4.0. Nobody’s coins change. If a new coin season started with the launch, it stays.',
      okLabel: 'Turn it off',
      danger: true,
    });
    if (!ok) return;
    put({ msg: '', failed: false, asking: false, reset: null });
    await onSave({ v4Live: false });
  };
  return (
    <section className="ctl-card ctl-pad ctl-four" aria-label="4.0">
      <h3>{live ? '4.0 is on for everyone' : '4.0 is only on for you'}</h3>
      {live ? (
        <p>Everyone has the new coin rules, board games, candy shop, goals and the rest.</p>
      ) : (
        <p role="note">It doesn’t launch by itself. Everyone else keeps the app they have now until you press the button here.</p>
      )}
      {live ? (
        <button className="btn" disabled={busy} onClick={off}>
          Turn 4.0 back off…
        </button>
      ) : !asking ? (
        <button ref={button} className="btn primary ctl-big" onClick={() => put({ asking: true })}>
          Launch 4.0 for everyone…
        </button>
      ) : (
        <div ref={box} tabIndex={-1} className="cs-reset-box" role="group" aria-label="Launch 4.0">
          <b>Launch 4.0 for everyone?</b>
          <p>They get it right away, with What’s new.</p>
          <label className="cs-check">
            <input type="checkbox" checked={reset} disabled={busy} onChange={(e) => put({ reset: e.target.checked })} />
            <span>
              <b>Start a new coin season too</b>
              <span className="ctl-hint">Everyone starts at 100, and open loans are canceled. Chat extras, perks and shout‑outs they bought stay.</span>
            </span>
          </label>
          {fresh && <p>Coin season {season.n} just started. Ticking this starts another one.</p>}
          <div className="row gap wrap">
            <button className="btn primary" disabled={busy} onClick={go}>
              {busy ? 'Launching…' : 'Launch 4.0'}
            </button>
            <button className="btn" disabled={busy} onClick={() => put({ asking: false })}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p className="ctl-said" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

// The launch film (src/film): watch it here first, then play it for everyone.
// It's asked about in the box, like the launch. The switch is only on once the
// server has it (setFilm), so what this says is what everyone has.
export function FilmSection({ film, live, box, state, setState }) {
  const { asking, busy } = state;
  const put = (patch) => setState((s) => ({ ...s, ...patch }));
  const at = film?.at || 0;
  // Ready before it's pressed.
  const { warm } = box;
  useEffect(() => warm(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const { box: ask, button } = useAsk(asking && live);
  const run = async (what, fn, bad) => {
    put({ busy: what, msg: '', at });
    const r = await fn();
    put({ busy: '', msg: r.ok ? '' : r.error || bad, ...(r.ok && { asking: false }) });
  };
  const play = () => run('play', () => box.play(true), 'It didn’t play for anyone: that didn’t go through. Try again in a minute.');
  // It can go through even when its answer gets lost.
  const msg = state.at === at ? state.msg : '';
  return (
    <section className="ctl-card ctl-pad ctl-film" aria-label="Launch film">
      <h3>Launch film</h3>
      <p>
        {!live
          ? 'A short film about 4.0. You can watch it now. Launch 4.0 for everyone first, then play it for them.'
          : at
            ? `Played for everyone ${relTime(at)}. Anyone who missed it sees it once, for 14 days.`
            : 'A short film about 4.0. It isn’t playing for anyone yet.'}
      </p>
      <div className="row gap wrap">
        {/* Not off while it loads: a button that goes off lets go of the focus it gets back after. */}
        <button className="btn" disabled={!!busy && busy !== 'watch'} onClick={() => busy || run('watch', box.watch, '')}>
          Watch it first
        </button>
        {!(asking && live) && (
          <button ref={button} className={`btn${at || !live ? '' : ' primary'}`} disabled={!live || !!busy} onClick={() => put({ asking: true, msg: '' })}>
            {at ? 'Play it again for everyone…' : 'Play it for everyone…'}
          </button>
        )}
        {at > 0 && (
          <button className="btn" disabled={!!busy} onClick={() => run('stop', () => box.play(false), 'It’s still on: that didn’t go through. Try again in a minute.')}>
            Stop showing it
          </button>
        )}
      </div>
      {asking && live && (
        <div ref={ask} tabIndex={-1} className="cs-reset-box" role="group" aria-label="Play it for everyone">
          <b>{at ? 'Play it again for everyone?' : 'Play it for everyone?'}</b>
          <p>Everyone with the app open sees it right away. Anyone else sees it once, next time they open it.</p>
          <div className="row gap wrap">
            <button className="btn primary" disabled={!!busy} onClick={play}>
              {busy === 'play' ? 'Starting…' : at ? 'Play it again' : 'Play it'}
            </button>
            <button className="btn" disabled={!!busy} onClick={() => put({ asking: false })}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p className="ctl-said" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
