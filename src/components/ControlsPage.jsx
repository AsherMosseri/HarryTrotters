import { useEffect, useState } from 'react';
import { relTime } from '../util.js';
import { CloseIcon, Overlay } from './common.jsx';
import { Switch } from './Ads.jsx';
import { FEATURE_GROUPS, LAB_LOG_MODES, offCount } from '../controls.js';
import { useEscape } from '../util.js';
import { confirmDialog } from './Dialogs.jsx';
import { undoable } from '../undo.js';
import { useGifSearch } from './chat/Pickers.jsx';
import { GIPHY_API_KEY } from '../config.js';
import { freshSeason } from '../../functions/shared/coinSeason.js';
import { FILM_NEEDS_4, filmOf } from '../film/rules.js';

const ANYONE = '\u0000any';
// Asher's Controls (controls.js): turn tabs, channels, and features off for
// everyone but him, preview what they see, and get to Shutdown and Commands.
export default function ControlsPage({
  doc = {},
  views,
  channels,
  people,
  shutdown,
  commandsOff,
  covered,
  onSave,
  onPreview,
  onShutdown,
  onCommands,
  onAds,
  account,
  me,
  // The bank's loan settings (Loans.jsx LoanSettings).
  loanSettings = null,
  // The coin season (CoinSeason.jsx CoinSeasonAdmin): the owner's reset.
  coinTools = null,
  // settings/coinSeason, for the launch's new-season box.
  season = null,
  // 4.0 (settings/controls v4Live): launch(withReset) → { ok } or { error }.
  // Owner only, and never in Help or the update log.
  launch4 = null,
  // The launch film (src/film/useFilm.jsx box). Owner only, and never in Help
  // or the update log either.
  film = null,
  // 3.2, once: move past coin and game cards into #arcade (functions/moveArcade.js).
  moveToArcade = null,
  watchMoveToArcade = null,
  onClose,
}) {
  // Shutdown or Commands open on top: Escape closes that one, not this.
  useEscape(onClose, !covered);
  const [tab, setTab] = useState('features');
  // Kept here, not in the section: looking at another tab mid-launch mustn't
  // lose "Launching…" or what went wrong.
  const [four, setFour] = useState({ asking: false, reset: null, busy: false, msg: '', failed: false });
  const [filmNow, setFilmNow] = useState({ asking: false, busy: '', msg: '', at: 0 });
  const list = (key) => doc[key] || [];
  // Turn ids on or off in one of the lists (off, tabsOff, channelsOff).
  // Each switch changes the whole team at once, so it offers Undo (puts the list back).
  const set = (key, ids, on, what) => {
    const cur = list(key);
    onSave({ [key]: on ? cur.filter((x) => !ids.includes(x)) : [...new Set([...cur, ...ids])] });
    if (what) undoable({ text: `${what} ${on ? 'on' : 'off'} for everyone`, undo: () => onSave({ [key]: cur }) });
  };
  const n = offCount(doc);
  const row = (key, id, title, hint) => (
    <div key={id} className={`cmd-admin-row${list(key).includes(id) ? ' off' : ''}`}>
      <span className="grow ctl-apply-text">
        <b className="ctl-title">{title}</b>
        {hint && <span className="muted small">{hint}</span>}
      </span>
      <Switch checked={!list(key).includes(id)} onChange={(v) => set(key, [id], v, title)} label={`${title} on`} />
    </div>
  );
  // A whole group off is for everyone, right away: it asks (turning on doesn't).
  const flip = async (key, label, ids, allOn) => {
    if (allOn && !(await confirmDialog({ title: `Turn off all of ${label}?`, body: `All ${ids.length} go away for everyone${doc.applyToMe ? '' : ' but you'} right away. Nothing is deleted, and you can turn them back on here.`, okLabel: 'Turn all off', danger: true }))) return;
    set(key, ids, !allOn, `${label}: all`);
  };
  const group = (key, label, items) => {
    const ids = items.map(([id]) => id);
    const allOn = ids.every((id) => !list(key).includes(id));
    return (
      <section key={label} className="cmd-admin-group">
        <div className="cmd-admin-head">
          <h4>{label}</h4>
          <span className="spacer" />
          <button className="link-btn small" onClick={() => flip(key, label, ids, allOn)}>
            {allOn ? 'Turn all off' : 'Turn all on'}
          </button>
        </div>
        {items.map(([id, title, hint]) => row(key, id, title, hint))}
      </section>
    );
  };

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog ads-settings controls-page" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Controls">
          <div className="panel-head">
            <h2>Controls</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {/* The tabs stay put and everything under them scrolls, so the list has the
              whole screen. Whole-page tools are on Features, the first tab. */}
          <div className="segmented ads-tabs" role="tablist">
            {[
              ['features', 'Features'],
              ['tabs', 'Tabs'],
              ['channels', 'Channels'],
              ['accounts', 'Accounts'],
              ...(loanSettings ? [['loans', 'Loans']] : []),
              ...(coinTools ? [['coins', 'Coins']] : []),
              ...(GIPHY_API_KEY ? [['gifs', 'GIFs']] : []),
            ].map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={`plain-seg${tab === id ? ' on' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {/* A new box for each tab, so it opens at its top. */}
          <div className="ads-body" key={tab}>
            {tab === 'accounts' && <Accounts people={people} account={account} me={me} />}
            {tab === 'loans' && loanSettings}
            {tab === 'coins' && coinTools}
            {tab === 'gifs' && <GifLookup />}
            {tab === 'features' && (
              <>
                <div className="ctl-quick">
                  <button className={`btn${shutdown?.on ? ' danger' : ''}`} onClick={onShutdown}>
                    Shutdown{shutdown?.on ? ': ON' : ''}
                  </button>
                  <button className="btn" onClick={onCommands}>
                    Commands{commandsOff ? ` (${commandsOff} off)` : ''}
                  </button>
                  <button className="btn" onClick={onAds}>
                    Ads
                  </button>
                </div>
                <div className="ctl-preview">
                  <select className="input" value="" onChange={(e) => onPreview({ as: e.target.value === ANYONE ? null : e.target.value })} aria-label="See the app as a teammate">
                    <option value="" disabled>
                      View as a teammate…
                    </option>
                    <option value={ANYONE}>Any teammate</option>
                    {people.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ads-pause">
                  <div className="grow">
                    <b>{n ? `${n} ${n === 1 ? 'thing' : 'things'} off for ${doc.applyToMe ? 'everyone, you too' : 'everyone but you'}` : 'Everything is on'}</b>
                    <span className="muted small">Changes apply right away. Off means hidden everywhere; nothing is deleted.</span>
                  </div>
                </div>
                {FEATURE_GROUPS.map(([g, label, items]) => group('off', label, items))}
                <section className="cmd-admin-group">
                  <div className="cmd-admin-head">
                    <h4>Lab log</h4>
                  </div>
                  <div className="cmd-admin-row">
                    <span className="muted small grow">
                      When people end a shift. Required: they have to write it. Optional: asked, can skip. Off: not asked.
                    </span>
                  </div>
                  <div className="segmented ctl-lablog" role="radiogroup" aria-label="Lab log">
                    {LAB_LOG_MODES.map(([v, text]) => (
                      <button
                        key={v}
                        role="radio"
                        aria-checked={(doc.labLog || 'required') === v}
                        className={`plain-seg${(doc.labLog || 'required') === v ? ' on' : ''}`}
                        onClick={() => onSave({ labLog: v })}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                </section>
                <section className="cmd-admin-group">
                  <div className="cmd-admin-head">
                    <h4>Lab check-in</h4>
                  </div>
                  <div className="cmd-admin-row">
                    <span className="grow ctl-apply-text">
                      <b className="ctl-title">Ask with a pop-up</b>
                      <span className="muted small">
                        Off: people with a usual answer get a card on Today (one tap). On: everyone answers a pop-up when they open the app. People with no usual yet always get the pop-up.
                      </span>
                    </span>
                    <Switch checked={!!doc.checkinPopup} onChange={(v) => onSave({ checkinPopup: v })} label="Ask with a pop-up" />
                  </div>
                </section>
                <div className={`cmd-admin-row ctl-apply${doc.applyToMe ? '' : ' off'}`}>
                  <span className="grow ctl-apply-text">
                    <b className="ctl-title">Apply to me too</b>
                    <span className="muted small">What’s off here (and hidden tabs) is off for you as well. Controls and this switch always stay in your menu.</span>
                  </span>
                  <Switch checked={!!doc.applyToMe} onChange={(v) => onSave({ applyToMe: v })} label="Apply to me too" />
                </div>
                {launch4 && <FourSection live={doc.v4Live === true} launch={launch4} onSave={onSave} season={season} state={four} setState={setFour} />}
                {film && <FilmSection film={filmOf(doc)} live={doc.v4Live === true} box={film} state={filmNow} setState={setFilmNow} />}
              </>
            )}
            {tab === 'tabs' && (
              <>
                <p className="muted small">Each person still puts the tabs that are on in their own order (Edit tabs).</p>
                {group(
                  'tabsOff',
                  'Tabs',
                  views.map(([id, label]) => [id, label]),
                )}
              </>
            )}
            {tab === 'channels' && (
              <>
                {group(
                  'channelsOff',
                  'Channels',
                  channels.map((c) => [c.id, `#${c.name}`]),
                )}
                {group('off', 'Direct messages', [['dms', 'All DMs', 'Sending and reading DMs']])}
                {moveToArcade && <MoveToArcade run={moveToArcade} watch={watchMoveToArcade} channels={channels} />}
              </>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// 3.2: coins and games live in #arcade, so the old cards from other channels
// move there once (DMs stay). Check shows what would move and what waits
// (games still going, open requests, pinned cards); Move asks first, then
// runs in batches until it's done. Running it again only moves what's left.
const KIND_LABEL = { request: '/request coins', give: '/give', balance: '/balance', leaderboard: '/leaderboard' };
// Every kind of card the move covers: its group, name and what it is.
const KIND_INFO = {
  slots: ['Casino', 'Slots', 'Spin three reels for a payout'],
  dice: ['Casino', 'Dice', 'Bet on a dice roll'],
  coinflip: ['Casino', 'Coin flip', 'Heads or tails bet'],
  roulette: ['Casino', 'Roulette', 'Bet on a number or color'],
  blackjack: ['Casino', 'Blackjack', 'Card game against the dealer'],
  crash: ['Casino', 'Crash', 'Cash out before the rocket crashes'],
  mines: ['Casino', 'Mines', 'Reveal tiles without hitting a mine'],
  highlow: ['Casino', 'High-low', 'Guess if the next card is higher or lower'],
  lottery: ['Casino', 'Lottery', 'Tickets for the team draw'],
  jackpot: ['Casino', 'Daily jackpot', 'Tickets for the 6 PM draw'],
  daily: ['Economy', '/daily', 'Daily coin bonus'],
  work: ['Economy', '/work', 'Coins for working a shift'],
  beg: ['Economy', '/beg', 'Ask for a few coins'],
  rob: ['Economy', '/rob', 'Try to steal from a teammate'],
  rps: ['Arcade', 'Rock paper scissors', 'Two-player match'],
  tictactoe: ['Arcade', 'Tic-tac-toe', 'Two-player match'],
  connect4: ['Arcade', 'Connect 4', 'Two-player match'],
  duel: ['Arcade', 'Duel', 'Quick-draw match between two people'],
  trivia: ['Arcade', 'Trivia', 'Answer questions for coins'],
  hangman: ['Arcade', 'Hangman', 'Guess the word'],
  typerace: ['Arcade', 'Type race', 'Fastest typer wins'],
  heist: ['Arcade', 'Heist', 'Team up to rob the bank'],
  battleship: ['Arcade', 'Battleship', 'Sink the other fleet'],
  chess: ['Arcade', 'Chess', 'Two-player chess, or Trotbot'],
  checkers: ['Arcade', 'Checkers', 'Two-player checkers, or Trotbot'],
  reversi: ['Arcade', 'Reversi', 'Two-player reversi, or Trotbot'],
  dots: ['Arcade', 'Dots and boxes', 'Two-player dots and boxes, or Trotbot'],
  mancala: ['Arcade', 'Mancala', 'Two-player mancala, or Trotbot'],
  fiveinrow: ['Arcade', 'Five in a row', 'Two-player five in a row, or Trotbot'],
  backgammon: ['Arcade', 'Backgammon', 'Two-player backgammon, or Trotbot'],
  morris: ['Arcade', 'Nine Men’s Morris', 'Two-player morris, or Trotbot'],
  empire: ['Arcade', 'Parts Empire', 'A property-trading dice game for 2–4'],
  tourney: ['Arcade', 'Tournament', 'A tournament’s bracket card'],
  tetris: ['Arcade', 'Tetris', 'Falling blocks, solo or vs Trotbot'],
  minesweep: ['Arcade', 'Minesweeper', 'Clear the board, solo or vs Trotbot'],
  challenge: ['Arcade', 'Challenge', 'Head-to-head coin flip or dice bet'],
  give: ['Coins', '/give', 'Coins sent to a teammate or group'],
  balance: ['Coins', '/balance', 'Someone’s coin balance'],
  leaderboard: ['Coins', '/leaderboard', 'The coin leaderboard'],
  request: ['Coins', '/request coins', 'Asking a teammate for coins'],
};
const GROUP_ORDER = ['Casino', 'Economy', 'Arcade', 'Coins'];
// Every kind of card: how many move now, how many wait, and what it is,
// grouped (Casino, Economy, Arcade, Coins) with a subtotal per group.
function KindTable({ plan }) {
  const kinds = [...new Set([...Object.keys(plan.byKind || {}), ...Object.keys(plan.waitByKind || {})])];
  const row = (k) => ({ k, info: KIND_INFO[k] || ['Other', KIND_LABEL[k] || `/${k}`, ''], move: plan.byKind?.[k] || 0, wait: plan.waitByKind?.[k] || 0 });
  const rows = kinds.map(row);
  const groups = [...GROUP_ORDER, 'Other'].map((g) => ({ g, rows: rows.filter((r) => r.info[0] === g).sort((a, b) => b.move + b.wait - (a.move + a.wait)) })).filter((x) => x.rows.length);
  const hasWait = rows.some((r) => r.wait);
  return (
    <div className="move-kinds">
      <table className="move-kinds-table small">
        <thead>
          <tr>
            <th>Card</th>
            <th className="num">Move</th>
            {hasWait && <th className="num">Wait</th>}
          </tr>
        </thead>
        {groups.map(({ g, rows: list }) => (
          <tbody key={g}>
            <tr className="move-kinds-group">
              <th>{g}</th>
              <td className="num">{list.reduce((t, r) => t + r.move, 0)}</td>
              {hasWait && <td className="num">{list.reduce((t, r) => t + r.wait, 0) || ''}</td>}
            </tr>
            {list.map((r) => (
              <tr key={r.k}>
                <td>
                  <b>{r.info[1]}</b>
                  {r.info[2] && <span className="muted"> · {r.info[2]}</span>}
                </td>
                <td className="num">{r.move || ''}</td>
                {hasWait && <td className="num">{r.wait || ''}</td>}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function MoveToArcade({ run, watch, channels }) {
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  // Live while moving: { moved, left } from the server, card by card.
  const [live, setLive] = useState(null);
  const nameOf = (id) => `#${channels.find((c) => c.id === id)?.name || id}`;
  const check = async () => {
    setBusy('check');
    setErr('');
    try {
      const r = await run({ dry: true });
      if (r?.note) setErr(r.note.title);
      else setPlan(r);
    } catch (e) {
      setErr(e?.message || String(e));
    }
    setBusy('');
  };
  const move = async () => {
    const ok = await confirmDialog({
      title: `Move ${plan.total} card${plan.total === 1 ? '' : 's'} to #arcade?`,
      body: 'They leave their channels and show in #arcade at their original times. Refunds, reports and Undo keep working. Anything still going stays for a later run.',
      okLabel: 'Move them',
    });
    if (!ok) return;
    setBusy('move');
    setErr('');
    let moved = 0;
    const runId = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    setLive({ moved: 0, left: plan.total });
    const stop = watch ? watch((p) => p?.run === runId && setLive({ moved: p.moved || 0, left: p.left || 0 })) : null;
    try {
      for (let i = 0; i < 40; i++) {
        const r = await run({ run: runId, base: moved });
        if (r?.note) throw new Error(r.note.title);
        moved += r.moved || 0;
        setDone({ moved, skippedCount: r.skippedCount, skipped: r.skipped || [] });
        if (!r.more) break;
      }
      setPlan(null);
    } catch (e) {
      setErr(e?.message || String(e));
    }
    stop?.();
    setLive(null);
    setBusy('');
  };
  const skipList = (list) =>
    list.length > 0 && (
      <ul className="move-arcade-skips small">
        {list.slice(0, 12).map((x) => (
          <li key={x.id}>
            {KIND_LABEL[x.kind] || `/${x.kind}`} in {nameOf(x.conv)}: <span className="muted">{x.why}</span>
          </li>
        ))}
        {list.length > 12 && <li className="muted">and {list.length - 12} more</li>}
      </ul>
    );
  return (
    <section className="cmd-admin-group move-arcade">
      <div className="cmd-admin-head">
        <h4>Old coin cards to #arcade</h4>
      </div>
      <p className="muted small">Casino, game and coin cards from other channels move to #arcade, at their original times. DMs stay as they are.</p>
      {!plan && !done && (
        <button className="btn" disabled={!!busy} onClick={check}>
          {busy === 'check' ? 'Checking…' : 'Check what would move'}
        </button>
      )}
      {plan && (
        <>
          {plan.total ? (
            <>
              <p className="small">
                <b>{plan.total + (plan.skippedCount || 0)}</b> coin and game card{plan.total + (plan.skippedCount || 0) === 1 ? '' : 's'} outside #arcade:{' '}
                <b>{plan.total}</b> to move{plan.skippedCount ? <>, <b>{plan.skippedCount}</b> waiting</> : ''}. By channel:
              </p>
              <div className="move-arcade-counts small">
                {Object.entries(plan.byChannel).map(([c, n]) => (
                  <span key={c} className="chip">
                    {nameOf(c)} {n}
                  </span>
                ))}
              </div>
              <KindTable plan={plan} />
            </>
          ) : (
            <>
              <p className="small">Nothing to move{plan.skippedCount ? ` (${plan.skippedCount} waiting)` : ''}.</p>
              {plan.skippedCount > 0 && <KindTable plan={plan} />}
            </>
          )}
          {busy === 'move' && live && (
            <div className="move-live" role="status" aria-live="polite">
              <p className="small">
                Moved <b className="mono">{live.moved}</b> of <b className="mono">{live.moved + live.left}</b> ·{' '}
                <b className="mono">{live.left}</b> left
              </p>
              <div className="move-live-bar">
                <span style={{ width: `${live.moved + live.left ? Math.round((100 * live.moved) / (live.moved + live.left)) : 100}%` }} />
              </div>
            </div>
          )}
          {plan.skippedCount > 0 && <p className="small">Waiting for a later run ({plan.skippedCount}):</p>}
          {skipList(plan.skipped || [])}
          <div className="row gap">
            <button className="btn" disabled={!!busy} onClick={() => setPlan(null)}>
              Back
            </button>
            {plan.total > 0 && (
              <button className="btn primary" disabled={!!busy} onClick={move}>
                {busy === 'move' ? 'Moving…' : `Move ${plan.total}`}
              </button>
            )}
          </div>
        </>
      )}
      {done && (
        <>
          <p className="small">
            Moved <b>{done.moved}</b> card{done.moved === 1 ? '' : 's'} to #arcade.{busy ? ' Still going…' : ''}
            {done.skippedCount ? ` ${done.skippedCount} waiting for a later run.` : ''}
          </p>
          {skipList(done.skipped)}
          {!busy && (
            <button className="btn" onClick={() => (setDone(null), check())}>
              Check again
            </button>
          )}
        </>
      )}
      {err && <div className="casino-error">{err}</div>}
    </section>
  );
}

// Who has a password and when they last signed in. Reset asks the person
// first: a popup they have to answer on every device they're signed in on.
// Someone signed in nowhere can't be asked, so they can be reset straight away
// (they make a new password the next time they sign in).
function Accounts({ people, account, me }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [asking, setAsking] = useState('');
  const [note, setNote] = useState('');
  const load = () =>
    account({ action: 'list' })
      .then((r) => setList(r.accounts || []))
      .catch((e) => setErr(e?.message || String(e)));
  useEffect(() => {
    load();
    const t = setInterval(load, 15000); // see answers come in
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="form-error">{err}</p>;
  if (!list) return <p className="muted">Loading…</p>;
  const by = new Map(list.map((a) => [a.name, a]));
  const names = [...new Set([...people, ...list.map((a) => a.name)])].sort();
  const set = names.filter((n) => by.get(n)?.hasPassword).length;
  // A failed reset or cancel says so (it used to show nothing).
  const failed = (e) => setNote(`That didn’t work: ${e?.message || String(e)}`);
  const reset = (n) =>
    account({ action: 'reset', name: n })
      .then((r) => {
        setAsking('');
        setNote(
          r?.error ||
            (r?.asked
              ? `Asked ${n.split(' ')[0]} to confirm on their screen.`
              : `${n.split(' ')[0]}’s password was cleared. They’ll make a new one next time they sign in.`),
        );
        load();
      })
      .catch(failed);
  const cancelReset = (n) =>
    account({ action: 'cancelReset', name: n })
      .then((r) => {
        if (r?.error) setNote(r.error);
        load();
      })
      .catch(failed);
  return (
    <section className="cmd-admin-group">
      <p className="muted small">
        {set} of {names.length} have a password. Everyone signs in with their own; nobody can sign in as someone else. Resetting asks the
        person to confirm on their screen first.
      </p>
      {note && <p className="small">{note}</p>}
      {names.map((n) => {
        const a = by.get(n);
        const answered = a?.answer && Date.now() - a.answer.at < 7 * 864e5 ? (a.answer.yes ? ' · made a new password' : ' · said no to the reset') : '';
        return (
          <div key={n} className="cmd-admin-row acct-row">
            <b className="ctl-title">{n}</b>
            <span className="muted small grow">
              {a?.hasPassword
                ? `Password set ${relTime(a.setAt)}${a.lastSignIn ? ` · last signed in ${relTime(a.lastSignIn)}` : ''}${a.locked ? ' · locked after wrong tries' : ''}${a.asked ? '' : answered}`
                : 'No password yet'}
              {a?.asked && <b className="acct-waiting"> · Waiting for them to confirm</b>}
            </span>
            {a?.hasPassword && a.asked && (
              <button className="btn small-btn" onClick={() => cancelReset(n)}>
                Cancel request
              </button>
            )}
            {/* Not your own: you change yours from your menu. */}
            {a?.hasPassword &&
              !a.asked &&
              n !== me &&
              (asking === n ? (
                <span className="acct-confirm">
                  <span className="muted tiny">
                    {a.devices ? 'They’ll get a popup to confirm.' : 'Not signed in anywhere, so they can’t be asked.'}
                  </span>
                  <button className="btn small-btn danger" onClick={() => reset(n)}>
                    {a.devices ? 'Ask them' : 'Reset anyway'}
                  </button>
                  <button className="btn small-btn" onClick={() => setAsking('')}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button className="btn small-btn" onClick={() => setAsking(n)}>
                  Reset password
                </button>
              ))}
          </div>
        );
      })}
    </section>
  );
}

// Look up GIFs just to see them: nothing is sent or saved. Tap one to see it
// big, with its title, size and a link to copy.
function GifLookup() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [copied, setCopied] = useState(false);
  const { results, status } = useGifSearch(q, 48);
  const big = open && (open.images.original || open.images.downsized);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(big.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="gif-lookup">
      <p className="muted small">Search GIPHY to look at GIFs. Nothing here is sent to anyone.</p>
      <input
        className="input"
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(null);
        }}
        placeholder="Search GIFs"
        aria-label="Search GIFs"
      />
      {open && (
        <div className="gif-lookup-big">
          <img src={big.url} alt={open.title || 'GIF'} width={Number(big.width) || undefined} height={Number(big.height) || undefined} />
          <div className="gif-lookup-meta">
            <b>{open.title || 'GIF'}</b>
            <span className="muted small">
              {big.width} × {big.height}
              {big.size ? ` · ${(Number(big.size) / 1e6).toFixed(1)} MB` : ''}
              {open.rating ? ` · rated ${open.rating.toUpperCase()}` : ''}
            </span>
            <div className="row gap">
              <button className="btn small-btn" onClick={copy}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button className="btn small-btn" onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="gif-grid gif-lookup-grid">
        {results.map((g) => (
          <button key={g.id} className={open?.id === g.id ? 'on' : ''} onClick={() => setOpen(g)} aria-label={g.title || 'GIF'}>
            <img src={g.images.fixed_width?.url || g.images.fixed_width_small?.url} alt="" loading="lazy" />
          </button>
        ))}
        {status === 'loading' && !results.length && <p className="muted small">Loading…</p>}
        {status === 'error' && <p className="muted small">Couldn't reach GIPHY. Check the connection.</p>}
        {status === 'ready' && !results.length && <p className="muted small">No GIFs found.</p>}
      </div>
      <p className="giphy-credit">Powered by GIPHY</p>
    </section>
  );
}

// 4.0 (3.13–3.15 and the new coin rules): only on for the owner until he
// launches it here. Launching can start a new coin season first (everyone
// starts at 100); if that reset doesn't go through, 4.0 doesn't launch.
// Turning it back off changes no coins.
function FourSection({ live, launch, onSave, season, state, setState }) {
  const { asking, busy, failed } = state;
  // The new-season box: ticked, unless a season just started (state.reset is
  // null until the owner touches it).
  const fresh = freshSeason(season);
  const reset = state.reset ?? !fresh;
  // The launch can go through even when its answer gets lost. Once 4.0 is on,
  // "try again" would be wrong.
  const msg = live && failed ? `4.0 is on for everyone.${fresh ? ` Coin season ${season.n} is on.` : ''}` : state.msg;
  const put = (patch) => setState((s) => ({ ...s, ...patch }));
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
    <section className="cmd-admin-group ctl-four" aria-label="4.0">
      <div className="cmd-admin-head">
        <h4>4.0</h4>
      </div>
      <p className="small">
        <b>{live ? '4.0 is on for everyone' : '4.0 is only on for you'}</b>
      </p>
      <p className="muted small">
        {live
          ? 'Everyone has the new coin rules, board games, the candy shop, goals, auto shifts and the rest.'
          : 'Until you launch it, everyone else has the app and coin rules from before 4.0. Nothing of theirs is lost either way.'}
      </p>
      {!live && (
        <p className="small" role="note">
          It doesn’t launch by itself. It waits until you press Launch 4.0 here.
        </p>
      )}
      {live ? (
        <div className="row gap wrap">
          <button className="btn" disabled={busy} onClick={off}>
            Turn 4.0 back off
          </button>
        </div>
      ) : !asking ? (
        <div className="row gap wrap">
          <button className="btn primary" onClick={() => put({ asking: true })}>
            Launch 4.0 for everyone…
          </button>
        </div>
      ) : (
        <div className="cs-reset-box" role="group" aria-label="Launch 4.0">
          <b>Launch 4.0 for everyone?</b>
          <p className="muted small">Everyone gets 4.0 right away, and its What’s new once.</p>
          <label className="cs-check">
            <input type="checkbox" checked={reset} disabled={busy} onChange={(e) => put({ reset: e.target.checked })} /> Start a new coin season at the same time (everyone starts at 100)
          </label>
          {fresh && <p className="muted small">Coin season {season.n} just started. Ticking this starts another one.</p>}
          {reset && <p className="muted small">Open loans are canceled with the reset. Bought chat extras, shout-outs and perks stay.</p>}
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
        <p className="muted small" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

// The launch film (src/film): watch it here first, then play it for everyone.
// It's asked about in the box, like the launch. The switch is only on once the
// server has it (setFilm), so what this says is what everyone has.
function FilmSection({ film, live, box, state, setState }) {
  const { asking, busy } = state;
  const put = (patch) => setState((s) => ({ ...s, ...patch }));
  const at = film?.at || 0;
  // Ready before it's pressed.
  const { warm } = box;
  useEffect(() => warm(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (what, fn, bad) => {
    put({ busy: what, msg: '', at });
    const r = await fn();
    put({ busy: '', msg: r.ok ? '' : r.error || bad, ...(r.ok && { asking: false }) });
  };
  const play = () => run('play', () => box.play(true), 'It didn’t play for anyone: that didn’t go through. Try again in a minute.');
  // It can go through even when its answer gets lost.
  const msg = state.at === at ? state.msg : '';
  return (
    <section className="cmd-admin-group ctl-four ctl-film" aria-label="Launch film">
      <div className="cmd-admin-head">
        <h4>Launch film</h4>
      </div>
      <p className="small">
        <b>{at ? `Played for everyone ${relTime(at)}` : 'It isn’t playing for anyone'}</b>
      </p>
      {at > 0 && <p className="muted small">Anyone who hasn’t seen it sees it once, next time they open the app, for 14 days.</p>}
      <div className="row gap wrap">
        {/* Not off while it loads: a button that goes off lets go of the focus it gets back after. */}
        <button className="btn" disabled={!!busy && busy !== 'watch'} onClick={() => busy || run('watch', box.watch, '')}>
          Watch it first
        </button>
        {!asking && (
          <button className={`btn${at ? '' : ' primary'}`} disabled={!live || !!busy} onClick={() => put({ asking: true, msg: '' })}>
            {at ? 'Play it again for everyone…' : 'Play it for everyone…'}
          </button>
        )}
        {at > 0 && (
          <button className="btn" disabled={!!busy} onClick={() => run('stop', () => box.play(false), 'It’s still on: that didn’t go through. Try again in a minute.')}>
            Stop showing it
          </button>
        )}
      </div>
      {!live && <p className="muted small">{FILM_NEEDS_4}</p>}
      {asking && live && (
        <div className="cs-reset-box" role="group" aria-label="Play it for everyone">
          <b>{at ? 'Play it again for everyone?' : 'Play it for everyone?'}</b>
          <p className="muted small">Everyone with the app open sees it right away. Anyone else sees it once, next time they open it.</p>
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
        <p className="muted small" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
