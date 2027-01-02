// The one search box for a team, everywhere in Scout: type a number or a
// name, and the best fits come up as you type, misspelled or not (the
// matching: functions/shared/teamSearch.js).
import { useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { isTouch } from '../../util.js';
import { searchTeams, typedNumber } from '../../../functions/shared/teamSearch.js';

// teams: { number, name }. onPick(number). more(team): what's under the name
// ({ sub, tag, tone }). anyway: the words for a number that isn't on the list
// ('Scout {n} anyway'), or nothing to leave it out. children: what's there
// while the box is empty.
export function TeamSearch({ teams, onPick, label, placeholder = 'Number or name', more = null, anyway = '', limit = 6, big = false, autoFocus = false, q: given, setQ: setGiven, boxRef, children = null, tour }) {
  const [mine, setMine] = useState('');
  const q = given ?? mine;
  const setQ = setGiven || setMine;
  const own = useRef(null);
  const input = boxRef || own;
  const found = useMemo(() => searchTeams(q, teams, { limit }), [q, teams, limit]);
  const n = typedNumber(q);
  const exact = n > 0 && teams.some((t) => t.number === n);
  const offer = anyway && n > 0 && !exact;
  const pick = (num) => {
    input.current?.blur();
    setQ('');
    onPick(num);
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && q) {
      e.stopPropagation();
      setQ('');
    }
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    // A keyboard's Enter takes the best fit, which is marked. A phone's
    // Search key only puts the keyboard away, unless it's the exact number.
    if (exact) pick(n);
    else if (!isTouch && found[0]) pick(found[0].team.number);
    else e.currentTarget.blur();
  };
  const typed = q.trim() !== '';
  return (
    <div className={`sq-find${big ? ' big' : ''}`} data-tour={tour}>
      <label className="sq-find-box">
        <Icon name="search" size={big ? 22 : 18} />
        <input ref={input} type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={label} enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={60} autoFocus={autoFocus && !isTouch} onKeyDown={onKeyDown} />
        {typed && (
          <button type="button" className="sq-find-x" onClick={() => (setQ(''), input.current?.focus())} aria-label="Clear">
            <Icon name="cross" size={18} />
          </button>
        )}
      </label>
      {typed ? (
        <div className="sq-found" role="group" aria-label="Teams that fit">
          {found.map(({ team }, i) => (
            <TeamRow key={team.number} team={team} best={i === 0} onPick={pick} more={more} />
          ))}
          {offer && (
            <button type="button" className="sq-row sq-anyway" onClick={() => pick(n)}>
              <Icon name="plus" size={20} />
              <span className="sq-row-t">
                <b>{anyway.replace('{n}', n)}</b>
                <span>They’re not on the list yet</span>
              </span>
            </button>
          )}
          {!found.length && !offer && <p className="sq-none">No team here fits “{q.trim()}”. The number on their robot works best.</p>}
          <span className="visually-hidden" role="status">
            {found.length ? `${found.length} ${found.length === 1 ? 'team fits' : 'teams fit'}. Best: ${found[0].team.number} ${found[0].team.name || ''}` : 'No team fits'}
          </span>
        </div>
      ) : (
        children
      )}
    </div>
  );
}

// A team as a row to tap.
export function TeamRow({ team, onPick, more = null, best = false }) {
  const x = more?.(team) || {};
  return (
    <button type="button" className={`sq-row sq-team${best ? ' best' : ''}`} onClick={() => onPick(team.number)} data-team={team.number}>
      <span className="sq-row-t">
        <span className="sq-row-h">
          <b>{team.number}</b> {team.name || 'No name yet'}
        </span>
        {x.sub && <span>{x.sub}</span>}
      </span>
      {x.tag && <span className={`sq-tag ${x.tone || ''}`}>{x.tag}</span>}
      <Icon name="chevron" size={18} />
    </button>
  );
}
