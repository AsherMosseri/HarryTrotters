// Season Wrapped for team management (4.0, in the account menu, and on the
// Roster from April, when the season ends): pick the day the
// season started, check anyone's numbers (and play their story) before
// anyone else sees anything, then open it for everyone (asked first), and
// close it later. Everything goes through the wrapped function
// (functions/wrapped.js), which checks you're team management.
import { useState } from 'react';
import { confirmDialog } from '../Dialogs.jsx';
import { CloseIcon, Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useEscape } from '../../util.js';
import { coinsText } from '../../../functions/shared/coinText.js';
import { dayText, hoursNum, openProblem, rangeText } from '../../../functions/shared/wrapped.js';
import './wrappedBits.css';

const TEAM = '\u0000team';
const noteText = (r) => (r?.note ? [r.note.title, r.note.body].filter(Boolean).join(' ') : '');

// The numbers to check, for one person or the team.
function numbersOf(p) {
  if (!p) return [];
  if (p.empty) return [['Their Wrapped', 'Nothing yet (they’ll see the team’s story)']];
  return [
    ['Title', `${p.title?.emoji || ''} ${p.title?.name || ''}`],
    ['Lab hours', `${hoursNum(p.lab.ms)} (${p.lab.days} days)`],
    ['Weeks in a row', p.lab.streakWeeks],
    ['Busiest day', p.lab.busiest ? `${dayText(p.lab.busiest.day)}, ${hoursNum(p.lab.busiest.ms)} h` : '—'],
    ['Top area', p.lab.topArea ? `${p.lab.topArea.label} (${p.lab.topArea.share}%)` : '—'],
    ['Tasks finished', p.work.tasks],
    ['Lab logs', p.work.logs],
    ['Photos', p.work.photos],
    ['Worked with most', p.work.withMost?.[0] ? `${p.work.withMost[0].name} (${hoursNum(p.work.withMost[0].ms)} h)` : '—'],
    ['Matches scouted', p.comp.scouted],
    ['Match log runs', p.comp.matchLogs],
    ['Best match', p.comp.best ? `${p.comp.best.total} points` : '—'],
    ['Events', p.comp.events.length],
    ['Arcade wins', p.fun.arcadeWins],
    ['Coins earned', coinsText(p.fun.coins)],
    ['Messages', p.fun.messages],
    ['Top emoji', p.fun.topEmoji ? `${p.fun.topEmoji.e} × ${p.fun.topEmoji.n}` : '—'],
    ...(p.late ? [['Joined', `Late (${dayText(p.firstDay)})`]] : []),
  ];
}
const teamRows = (t) =>
  t
    ? [
        ['People', t.people],
        ['Lab hours', `${hoursNum(t.ms)} (${t.labDays} days)`],
        ['Tasks finished', t.tasks],
        ['Lab logs', t.logs],
        ['Messages', t.messages],
        ['Matches', t.matches],
        ['Best score', t.best ? t.best.total : '—'],
        ['Teams scouted', t.teamsScouted],
        ['Events', t.events?.length ?? 0],
      ]
    : [];

// The same section as a pop-up, from the account menu.
export function WrappedAdminPage({ onClose, children }) {
  useEscape(onClose);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog wr-admin-page" role="dialog" aria-label="Season Wrapped" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn wr-admin-x" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
          {children}
        </div>
      </div>
    </Overlay>
  );
}

export default function WrappedAdmin({ state = {}, call, onPlay, onToast }) {
  const open = state.open === true;
  // The day the season started. Never an empty date box: an iPad fills one in
  // with today by itself, and that opened as a season with nothing in it. So
  // it's worked out first (the first lab shift), and only then can it change.
  const [start, setStart] = useState('');
  const [firstDay, setFirstDay] = useState(''); // the day worked out, for a cleared box
  const [check, setCheck] = useState(null); // the preview: { win, start, people, team }
  const [who, setWho] = useState(TEAM);
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState('');

  const preview = async () => {
    setBusy('preview');
    setSaid('');
    try {
      const r = await call({ action: 'preview', ...(start && { start }) });
      if (!r?.ok) setSaid(noteText(r));
      else {
        setCheck(r);
        if (!start) {
          setStart(r.start);
          setFirstDay(r.start);
        }
        if (who !== TEAM && !r.people[who]) setWho(TEAM);
      }
    } catch {
      setSaid('Couldn’t work out the numbers. Try again in a moment.');
    }
    setBusy('');
  };
  // Why it can't open yet, in words: only the numbers you're looking at can.
  const changed = !!check && start !== check.start;
  const wrong = !check || open ? '' : changed ? 'You changed the day. Check the numbers again before you open it.' : openProblem(check.win, check.team);
  const openIt = async () => {
    const from = check?.start;
    if (!from || wrong) return;
    if (
      !(await confirmDialog({
        title: 'Open Season Wrapped for everyone?',
        body: `Everyone gets their story (${rangeText(from, check.win.to)}), Trotbot posts in #general and everyone gets a notification. The numbers are saved as they are now.`,
        okLabel: 'Open for everyone',
      }))
    )
      return;
    setBusy('open');
    try {
      const r = await call({ action: 'open', start: from });
      const t = noteText(r);
      if (t) setSaid(t);
      else if (r?.already) onToast?.('It’s already open.');
      else onToast?.('Season Wrapped is open! 🎁');
    } catch {
      setSaid('That didn’t go through. Try again in a moment.');
    }
    setBusy('');
  };
  const closeIt = async () => {
    if (
      !(await confirmDialog({
        title: 'Close Season Wrapped?',
        body: 'People can’t watch their story until it’s opened again. The numbers stay saved.',
        okLabel: 'Close it',
        danger: true,
      }))
    )
      return;
    setBusy('close');
    try {
      const r = await call({ action: 'close' });
      const t = noteText(r);
      if (t) setSaid(t);
      else onToast?.('Season Wrapped is closed.');
    } catch {
      setSaid('That didn’t go through. Try again in a moment.');
    }
    setBusy('');
  };

  const names = check ? Object.keys(check.people).sort((a, b) => a.localeCompare(b)) : [];
  const rows = !check ? [] : who === TEAM ? teamRows(check.team) : numbersOf(check.people[who]);
  return (
    <section className="wr-admin" aria-labelledby="wr-admin-head">
      <div className="wr-admin-head">
        <span aria-hidden="true">🎁</span>
        <h2 id="wr-admin-head">Season Wrapped</h2>
        <span className={`wr-admin-state${open ? ' open' : ''}`}>{open ? 'Open' : state.closedAt ? 'Closed' : 'Not open yet'}</span>
      </div>
      <p className="muted small">
        {open
          ? `Everyone can watch their season (${rangeText(state.from, state.to)}).`
          : 'Everyone’s season, slide by slide. Nobody sees anything until you open it. Check the numbers first.'}
      </p>
      <div className="wr-admin-row">
        {!open && start && (
          <label>
            Season started
            <input className="input" type="date" value={start} max={check?.win?.to} onChange={(e) => setStart(e.target.value || firstDay)} />
          </label>
        )}
        <button type="button" className={`btn${!open && (!check || changed) ? ' primary' : ''}`} onClick={preview} disabled={!!busy}>
          <Icon name="eye" size={16} /> {busy === 'preview' ? 'Working it out…' : check ? 'Check again' : 'Preview'}
        </button>
        {!open ? (
          <button type="button" className={`btn${check && !changed ? ' primary' : ''}`} onClick={openIt} disabled={!!busy || !check || !!wrong}>
            {busy === 'open' ? 'Opening…' : 'Open for everyone'}
          </button>
        ) : (
          <button type="button" className="btn" onClick={closeIt} disabled={!!busy}>
            {busy === 'close' ? 'Closing…' : 'Close'}
          </button>
        )}
      </div>
      {!open && !start && <p className="muted small">It starts at the season’s first lab shift. Tap Preview to work out the day and the numbers; you can change the day after.</p>}
      {wrong && (
        <p className="wr-admin-said" role="status">
          {wrong}
        </p>
      )}
      {said && (
        <p className="wr-admin-said" role="status">
          {said}
        </p>
      )}
      {check && !changed && (
        <div className="wr-check">
          <div className="wr-check-head">
            <select className="input" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Whose numbers">
              <option value={TEAM}>The team</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span className="muted small">{rangeText(check.win.from, check.win.to)}</span>
            <button
              type="button"
              className="btn"
              onClick={() => onPlay({ me: who === TEAM ? null : check.people[who], team: check.team, win: check.win, name: who === TEAM ? 'Team' : who })}
            >
              <Icon name="play" size={16} /> Play {who === TEAM ? 'the team’s story' : 'their story'}
            </button>
          </div>
          <dl>
            {rows.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
