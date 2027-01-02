// The Scout page's front: the next match with its four robots. Nobody is
// assigned one: tap the robot you want and you're counting it. Everything
// else in Scout is one tap below (or beside, on a wide screen).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { useSure } from '../../data/heard.js';
import { matchLabelOf } from '../../../functions/shared/scout.js';
import { TEAM_NUMBER } from '../../../functions/shared/matches.js';
import { TeamSearch } from './TeamSearch.jsx';
import { list, useNow } from './pieces.jsx';

// The match a scout most likely wants: the first one not played yet.
// (over: with a score, or before the one team management says is on the field.)
export const isOver = (m) => !!m.score || !!m.done;
export function nextScheduled(schedule, now = Date.now()) {
  return schedule.find((m) => !isOver(m) && (!m.time || m.time > now - 4 * 60000)) || schedule.find((m) => !isOver(m)) || null;
}
// The one after it, for after a save.
export function labelAfter(schedule, label) {
  const i = schedule.findIndex((m) => m.label === label);
  if (i >= 0) return schedule[i + 1]?.label || '';
  const q = /^Q(\d+)$/.exec(label || '');
  return q ? `Q${Number(q[1]) + 1}` : '';
}
export function whenText(m, now, next) {
  if (!m) return '';
  if (m.score) return m.score.red != null ? `Played, ${m.score.red} to ${m.score.blue}` : 'Played';
  if (m.done) return 'Played';
  const min = m.time ? Math.round((m.time - now) / 60000) : null;
  const first = next ? 'Next match' : '';
  if (min == null) return first;
  const at = new Date(m.time);
  const clock = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const t = Math.abs(min) < 1 ? 'now' : min > 0 ? (min < 90 ? `in ${min} min` : at.toDateString() === new Date(now).toDateString() ? `at ${clock}` : at.toLocaleDateString([], { weekday: 'long' }) + ` at ${clock}`) : min > -90 ? `${-min} min ago` : '';
  return first && t ? `${first}, ${t}` : first || (t ? t[0].toUpperCase() + t.slice(1) : 'Not played yet');
}

export function Home({ event, eventName, teams, schedule, match, setMatch, watchingIn, countedIn, mineIn, onPick, onTry, rows, draft, onResume, onThrowAway, aside = [], onAside, onDropAside, saved }) {
  const now = useNow();
  const next = useMemo(() => nextScheduled(schedule, now), [schedule, now]);
  const label = match || next?.label || '';
  // Where "Go to the next match" goes: past the one you've counted already.
  const ahead = next && mineIn(next.label) ? schedule[schedule.indexOf(next) + 1] || null : next;
  const line = schedule.find((m) => m.label === label) || null;
  const nameOf = (n) => teams.find((t) => t.number === n)?.name || '';
  // Until the schedule is in (or there isn't one), four quiet cards hold its place.
  const sure = useSure('?EventMatches');
  const waiting = !sure && !schedule.length;
  const seen = watchingIn(label, now);
  const done = countedIn(label);
  const robots = line ? [...(line.red || []).map((n) => [n, 'red']), ...(line.blue || []).map((n) => [n, 'blue'])] : [];
  const sideOf = (n) => robots.find(([x]) => x === n)?.[1] || '';
  return (
    <div className="sq-home">
      <div className="sq-home-main">
        {draft && (
          <div className="sq-keep" role="group" aria-label="A match you started">
            <p>
              <b>{`Keep going with ${draft.team}${draft.match ? ` in ${draft.match}` : ''}?`}</b>
              <span>It isn’t saved yet. It’s only on this device.</span>
            </p>
            <div>
              <button type="button" className="btn primary" onClick={onResume}>
                Keep going
              </button>
              <button type="button" className="btn" onClick={onThrowAway}>
                Throw it away
              </button>
            </div>
          </div>
        )}
        {aside.map((x) => (
          <div key={x.aside} className="sq-keep" role="group" aria-label={`${x.team}${x.match ? ` in ${x.match}` : ''}, not saved`}>
            <p>
              <b>{x.why === 'undo' ? `Keep going with ${x.team}${x.match ? ` in ${x.match}` : ''}?` : `${x.why === 'edit' ? 'Your change to ' : ''}${x.team}${x.match ? ` in ${x.match}` : ''} didn’t save`}</b>
              <span>{x.why === 'undo' ? 'It isn’t saved yet. It’s only on this device.' : 'Everything is still here, only on this device.'}</span>
            </p>
            <div>
              <button type="button" className="btn primary" onClick={() => onAside(x)}>
                {x.why === 'undo' ? 'Keep going' : x.why === 'edit' ? 'Try again' : 'Open it again'}
              </button>
              <button type="button" className="btn" onClick={() => onDropAside(x)}>
                Throw it away
              </button>
            </div>
          </div>
        ))}
        {saved && !draft && (
          <p className="sq-saved" role="status">
            <Icon name="check" size={18} /> <span>{saved}</span>
          </p>
        )}
        <section className="sq-match" aria-label="Pick a robot to watch">
          <MatchStep label={label} schedule={schedule} onSet={setMatch} sub={line ? whenText(line, now, next?.label === label) : waiting ? 'Looking for the schedule' : label ? 'Not on the schedule here' : 'No match picked'} />
          {robots.length > 0 ? (
            <>
              <h2 className="sq-pick-h">Tap the robot you’ll watch</h2>
              <div className="sq-bots" data-tour="scout-robots">
                {['red', 'blue'].map((side) => (
                  <div key={side} className="sq-bots-col" role="group" aria-label={side === 'red' ? 'Red alliance' : 'Blue alliance'}>
                    {(line[side] || []).map((n) => {
                      const who = seen.get(n) || [];
                      const by = done.get(n) || [];
                      const note = who.length ? `${list(who)} ${who.length === 1 ? 'is' : 'are'} watching` : by.length ? `${list(by)} counted them` : '';
                      return (
                        <button key={n} type="button" className={`sq-bot ${side}`} data-robot={n} onClick={() => onPick(n, label, side)}>
                          <b>{n}</b>
                          <span className="sq-bot-name">{n === TEAM_NUMBER ? 'That’s us' : nameOf(n)}</span>
                          {note && (
                            <span className="sq-bot-note">
                              <Icon name={who.length ? 'eye' : 'check'} size={16} /> {note}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
              {ahead && ahead.label !== label && (
                <button type="button" className="sq-tonext" onClick={() => setMatch(ahead === next ? '' : ahead.label)}>
                  Go to the next match, {ahead.label}
                </button>
              )}
            </>
          ) : waiting ? (
            <>
              <h2 className="sq-pick-h">Tap the robot you’ll watch</h2>
              <div className="sq-bots wait" aria-hidden="true">
                <i className="sq-bot" />
                <i className="sq-bot" />
                <i className="sq-bot" />
                <i className="sq-bot" />
              </div>
            </>
          ) : (
            <p className="sq-nosched">
              {schedule.length ? `${label || 'That match'} isn’t on the schedule. Find the robot by its number or name.` : 'There’s no match schedule here yet. Find the robot by its number or name, and count any match, practice too.'}
            </p>
          )}
          <TeamSearch
            teams={teams}
            label="Any team, by number or name"
            placeholder={robots.length || waiting ? 'Another robot: number or name' : 'Number or name'}
            big={!robots.length && !waiting}
            limit={5}
            anyway="Count {n} anyway"
            more={(t) => (sideOf(t.number) ? { sub: `In ${label}, ${sideOf(t.number)} alliance` } : robots.length ? { sub: `Not in ${label}` } : t.virtual ? {} : { sub: t.sum?.n ? `${t.sum.n} ${t.sum.n === 1 ? 'match' : 'matches'} scouted` : 'Nobody has watched them yet' })}
            onPick={(n) => onPick(n, robots.length && !sideOf(n) ? '' : label, sideOf(n))}
          />
          <button type="button" className="sq-try" onClick={onTry}>
            New to this? Try counting, nothing is saved
          </button>
        </section>
      </div>
      <nav className="sq-rows" aria-label="More in Scout">
        {rows.map(({ id, title, sub, icon, onClick, tour }) => (
          <button key={id} type="button" className="sq-row" onClick={onClick} data-tour={tour}>
            <span className="sq-row-i">
              <Icon name={icon} size={22} />
            </span>
            <span className="sq-row-t">
              <b>{title}</b>
              <span>{sub}</span>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        ))}
        {event && <p className="sq-event">{eventName || event}</p>}
      </nav>
    </div>
  );
}

// ‹ Q12 ›, and you can type the match right in the middle.
function MatchStep({ label, schedule, onSet, sub }) {
  const [text, setText] = useState(null); // while typing
  const input = useRef(null);
  useEffect(() => setText(null), [label]);
  const i = schedule.findIndex((m) => m.label === label);
  const q = /^Q(\d+)$/.exec(label);
  const at = (by) => (i >= 0 ? schedule[i + by]?.label || '' : q ? (Number(q[1]) + by > 0 ? `Q${Number(q[1]) + by}` : '') : by > 0 ? 'Q1' : '');
  const done = () => {
    if (text == null) return;
    const next = matchLabelOf(text) || text.trim().toUpperCase();
    setText(null);
    if (next !== label) onSet(next);
  };
  return (
    <div className="sq-mstep">
      <button type="button" className="sq-arrow" onClick={() => onSet(at(-1))} disabled={!at(-1)} aria-label="The match before">
        <Icon name="left" size={22} />
      </button>
      <label className="sq-mstep-t">
        <input
          ref={input}
          value={text ?? label}
          size={4}
          placeholder="Match"
          aria-label="Match. Type one to go to it."
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={8}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span>{sub}</span>
      </label>
      <button type="button" className="sq-arrow" onClick={() => onSet(at(1))} disabled={!at(1)} aria-label="The match after">
        <Icon name="right" size={22} />
      </button>
    </div>
  );
}
