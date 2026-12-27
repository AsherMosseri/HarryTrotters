// Scout 2.0 (4.0): scouting one robot in one match, phase by phase on one
// calm screen: who (the match from the schedule, then one tap on the team,
// which sets the alliance too), then Auto → TeleOp → Endgame → Done. Big
// counters with −, one-tap answers, the estimated points so far in the bar
// at the bottom, where Next and Save sit under your thumb. Saving doesn't
// wait for the server (it goes when there's Wi-Fi), keeps the match and the
// alliance, and clears the rest for the next team.
import { useMemo, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { NOTE_MAX, RATINGS, cleanEntry, matchLabelOf, nextMatchLabel, teamNumberOf } from '../../../functions/shared/scout.js';
import { CHOICES, COUNTERS, PHASES, PHASE_RATINGS, YES_NO, cleanMatch, estimate, matchLine, phaseAnswered, tagsFromMatch } from '../../../functions/shared/scout2.js';
import { Choice, Counter, Rate, YesNo } from './controls2.jsx';
import { AutoMapButton } from './AutoMap.jsx';

const ratingName = Object.fromEntries(RATINGS.map(([id, name]) => [id, name]));
const counter = Object.fromEntries(COUNTERS.map((c) => [c[0], c]));
const yesNo = Object.fromEntries(YES_NO.map((c) => [c[0], c]));
const choice = Object.fromEntries(CHOICES.map((c) => [c[0], c]));
const POINTS_HINT = { autoLeave: '+3', autoPark: '+5', autoHiveTips: '+20 each', teleopHiveTips: '+20 each', endgamePark: '+5' };

// The match a scout most likely wants: the first one not played yet.
export function nextScheduled(schedule, now = Date.now()) {
  return schedule.find((m) => !m.score && (!m.time || m.time > now - 4 * 60000)) || schedule.find((m) => !m.score) || null;
}

// initial: { team, match, alliance, d, ratings, note, path } (editing: an entry's).
export function MatchScout({ teams, schedule = [], initial = {}, editing = false, onSave, onCancel, saved: savedNote = null }) {
  const nextUp = useMemo(() => nextScheduled(schedule), [schedule]);
  const [match, setMatch] = useState(initial.match || nextUp?.label || '');
  const [team, setTeam] = useState(initial.team ? String(initial.team) : '');
  const [alliance, setAlliance] = useState(initial.alliance || '');
  const [d, setD] = useState(initial.d || {});
  const [ratings, setRatings] = useState(initial.ratings || {});
  const [note, setNote] = useState(initial.note || '');
  const [path, setPath] = useState(initial.path || null);
  const [phase, setPhase] = useState('auto');
  const [whoOpen, setWhoOpen] = useState(!editing && !initial.team);
  const [saved, setSaved] = useState(savedNote);
  const [typing, setTyping] = useState(false);

  const label = matchLabelOf(match);
  const line = schedule.find((m) => m.label === label);
  const n = teamNumberOf(team);
  const known = teams.find((t) => t.number === n);
  const clean = cleanMatch(d);
  const est = estimate(clean);
  const ready = n > 0;
  const set = (k, v) => setD((x) => {
    const next = { ...x };
    if (v === undefined) delete next[k];
    else next[k] = v;
    // Did nothing in auto: the other auto answers go to nothing.
    if (k === 'autoDidNothing' && v) Object.assign(next, { autoLeave: false, autoPark: false, autoPollenHive: 0, autoHiveTips: 0 });
    if (k !== 'autoDidNothing' && k.startsWith('auto') && v && next.autoDidNothing) next.autoDidNothing = false;
    return next;
  });
  const rate = (id, v) => setRatings((r) => {
    const next = { ...r };
    if (v === undefined) delete next[id];
    else next[id] = v;
    return next;
  });
  const pickTeam = (t, side) => {
    setTeam(String(t));
    if (side) setAlliance(side);
    setWhoOpen(false);
    setTyping(false);
  };
  const step = (by) => {
    const cur = /^Q(\d+)$/.exec(label || '');
    setMatch(`Q${Math.max(1, Math.min(999, (cur ? Number(cur[1]) : 0) + by))}`);
    setTeam('');
  };
  const phaseIdx = PHASES.findIndex(([id]) => id === phase);
  const go = (by) => {
    const next = PHASES[Math.max(0, Math.min(PHASES.length - 1, phaseIdx + by))][0];
    setPhase(next);
    document.querySelector('.s2-match')?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  };

  const save = () => {
    if (!ready) return setWhoOpen(true);
    const entry = cleanEntry({ team: n, match, ratings, tags: tagsFromMatch(clean), note });
    const detail = { ...clean, ...(alliance === 'red' || alliance === 'blue' ? { alliance } : {}), ...(path ? { path: { ...path, alliance: path.alliance || alliance || 'red' } } : {}) };
    onSave({ entry, detail });
    if (editing) return;
    setSaved({ team: n, match: entry.match, name: known?.name || '' });
    setTeam('');
    setD({});
    setRatings({});
    setNote('');
    setPath(null);
    setPhase('auto');
    setWhoOpen(true);
    window.scrollTo?.({ top: 0 });
  };

  const counterRow = (k) => {
    const [, lbl, , max] = counter[k];
    return <Counter key={k} id={k} label={lbl} value={d[k]} max={max} hint={POINTS_HINT[k] || ''} onChange={(v) => set(k, v)} />;
  };
  const yesNoRow = (k) => <YesNo key={k} id={k} label={yesNo[k][1]} value={d[k]} hint={POINTS_HINT[k] || ''} onChange={(v) => set(k, v)} />;
  const choiceRow = (k) => <Choice key={k} id={k} label={choice[k][1]} options={choice[k][3]} value={d[k]} onChange={(v) => set(k, v)} />;
  const rateRows = (p) => (PHASE_RATINGS[p] || []).map((id) => <Rate key={id} label={ratingName[id]} value={ratings[id]} onChange={(v) => rate(id, v)} />);

  const sides = line ? [['red', line.red || []], ['blue', line.blue || []]] : [];

  return (
    <div className={`s2-match${editing ? ' editing' : ''}`} data-tour="scout-match-form">
      {!editing && (
        <div className={`s2-who${whoOpen ? ' open' : ''}`}>
          {!whoOpen && ready ? (
            <button type="button" className="s2-who-line" onClick={() => setWhoOpen(true)} aria-label="Change the match or team">
              <span className="mono s2-who-match">{label || 'No match'}</span>
              <span className={`s2-dot ${alliance}`} aria-hidden="true" />
              <b className="mono">{n}</b>
              <span className="s2-who-name">{known?.name || ''}</span>
              <span className="s2-who-change">Change</span>
            </button>
          ) : (
            <>
              <div className="s2-match-row">
                <div className="sc-stepper s2-stepper">
                  <button type="button" className="sc-step" onClick={() => step(-1)} aria-label="One match back">
                    <Icon name="left" size={18} />
                  </button>
                  <input className="input mono" value={match} onChange={(e) => (setMatch(e.target.value.toUpperCase().slice(0, 8)), setTeam(''))} onBlur={() => setMatch(matchLabelOf(match) || match.trim())} placeholder="Q12" aria-label="Match" autoCapitalize="characters" />
                  <button type="button" className="sc-step" onClick={() => step(1)} aria-label="One match forward">
                    <Icon name="right" size={18} />
                  </button>
                </div>
                {nextUp && nextUp.label !== label && (
                  <button type="button" className="sc-chip s2-next-chip" onClick={() => (setMatch(nextUp.label), setTeam(''))}>
                    Next match <b className="mono">{nextUp.label}</b>
                  </button>
                )}
              </div>
              {sides.length > 0 && !typing ? (
                <>
                  <p className="s2-who-ask">Which robot are you watching?</p>
                  <div className="s2-sides">
                    {sides.map(([side, list]) => (
                      <div key={side} className={`s2-side ${side}`}>
                        <span className="s2-side-l">{side === 'red' ? 'Red' : 'Blue'}</span>
                        {list.map((t) => (
                          <button key={t} type="button" className={`s2-team-btn ${side}${n === t ? ' on' : ''}`} onClick={() => pickTeam(t, side)}>
                            <b className="mono">{t}</b>
                            <span>{teams.find((x) => x.number === t)?.name || ''}</span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                  <button type="button" className="text-btn s2-type" onClick={() => setTyping(true)}>
                    Type a team number instead
                  </button>
                </>
              ) : (
                <div className="s2-typed">
                  <label className="mf-field s2-team-in">
                    <span>Team number</span>
                    <input className="input mono" value={team} onChange={(e) => setTeam(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))} placeholder="12345" inputMode="numeric" enterKeyHint="done" aria-label="Team number" onKeyDown={(e) => e.key === 'Enter' && n && e.currentTarget.blur()} />
                  </label>
                  <div className="s2-opts two s2-alliance" role="group" aria-label="Alliance">
                    {['red', 'blue'].map((s) => (
                      <button key={s} type="button" className={`s2-opt s2-al ${s}${alliance === s ? ' on' : ''}`} aria-pressed={alliance === s} onClick={() => setAlliance(alliance === s ? '' : s)}>
                        {s === 'red' ? 'Red' : 'Blue'}
                      </button>
                    ))}
                  </div>
                  {n > 0 && (
                    <p className="muted small s2-typed-who">
                      {known ? (
                        <>
                          <b className="mono">{known.number}</b> {known.name}
                        </>
                      ) : (
                        `Team ${n} isn’t on the list yet. It’s added when you save.`
                      )}
                    </p>
                  )}
                  {n > 0 && (
                    <button type="button" className="btn primary s2-go" onClick={() => setWhoOpen(false)}>
                      Start scouting {n}
                    </button>
                  )}
                  {sides.length > 0 && (
                    <button type="button" className="text-btn s2-type" onClick={() => setTyping(false)}>
                      Pick from the match instead
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {saved && whoOpen && (
            <p className="sc-saved s2-saved" role="status">
              <Icon name="check" size={16} />
              <span className="sc-saved-text">
                Saved <b className="mono">{saved.team}</b>
                {saved.match ? ` in ${saved.match}` : ''}. Next robot?
              </span>
              {nextMatchLabel(saved.match) && label === saved.match && (
                <button type="button" className="text-btn" onClick={() => (setMatch(nextMatchLabel(saved.match)), setSaved(null))}>
                  Next match ({nextMatchLabel(saved.match)})
                </button>
              )}
            </p>
          )}
        </div>
      )}

      <div className="segmented s2-phases" role="tablist" aria-label="Match phase" data-tour="scout-phases">
        {PHASES.map(([id, name]) => {
          // A check only on a phase with an answer in it: passing a phase
          // with nothing tapped leaves it unknown, and unchecked.
          const answered = id !== phase && phaseAnswered(id, { d, ratings, path, note });
          return (
            <button key={id} role="tab" aria-selected={phase === id} aria-label={answered ? `${name}, answered` : undefined} className={`plain-seg${phase === id ? ' on' : ''}${answered ? ' past' : ''}`} onClick={() => setPhase(id)}>
              {name}
            </button>
          );
        })}
      </div>

      <div className="s2-body" role="tabpanel" aria-label={PHASES[phaseIdx][1]}>
        {phase === 'auto' && (
          <>
            <p className="s2-phase-help">First 30 seconds. Skip anything you didn’t see.</p>
            {yesNoRow('autoLeave')}
            {counterRow('autoPollenHive')}
            {counterRow('autoHiveTips')}
            {yesNoRow('autoPark')}
            {/* Turned on and then off is an explicit "no" (false); never touched stays unknown. */}
            <button type="button" className={`s2-nothing${d.autoDidNothing ? ' on' : ''}`} aria-pressed={!!d.autoDidNothing} onClick={() => set('autoDidNothing', !d.autoDidNothing)}>
              {d.autoDidNothing && <Icon name="check" size={16} />} Did nothing in auto
            </button>
            <AutoMapButton path={path} alliance={alliance || 'red'} onChange={(p) => (setPath(p), p?.alliance && p.alliance !== alliance && setAlliance(p.alliance))} />
            {rateRows('auto')}
          </>
        )}
        {phase === 'teleop' && (
          <>
            {counterRow('teleopPollen')}
            {counterRow('teleopNectar')}
            {counterRow('teleopHiveTips')}
            {choiceRow('scoringRating')}
            {yesNoRow('doesNectar')}
            {choiceRow('defense')}
            {rateRows('teleop')}
          </>
        )}
        {phase === 'endgame' && (
          <>
            <p className="s2-phase-help">The last minute.</p>
            {yesNoRow('endgamePark')}
            <div className="s2-row" role="group" aria-label="Problems">
              <span className="s2-row-l">
                Problems <span className="s2-pts">tap any you saw</span>
              </span>
              <div className="s2-opts two">
                {[
                  ['brokeDown', 'Broke down'],
                  ['lotsOfFouls', 'Lots of fouls'],
                ].map(([k, text]) => (
                  <button key={k} type="button" className={`s2-opt bad${d[k] ? ' on' : ''}`} aria-pressed={!!d[k]} onClick={() => set(k, d[k] ? undefined : true)}>
                    {text}
                  </button>
                ))}
              </div>
            </div>
            {rateRows('endgame')}
          </>
        )}
        {phase === 'done' && (
          <>
            <div className="s2-est" aria-label="Estimated points">
              {[
                ['Auto', est.auto],
                ['TeleOp', est.teleop],
                ['Endgame', est.endgame],
              ].map(([l, v]) => (
                <div key={l} className="s2-est-part">
                  <span className="muted small">{l}</span>
                  <b className="mono">{v}</b>
                </div>
              ))}
              <div className="s2-est-part total">
                <span className="muted small">About</span>
                <b className="mono">{est.total}</b>
                <span className="muted tiny">points</span>
              </div>
            </div>
            <p className="muted small s2-est-note">From leaving, parking and Hive tips. Pollen and Nectar are counted but not turned into points.</p>
            {matchLine(clean) && <p className="s2-summary">{matchLine(clean)}</p>}
            <label className="mf-field">
              <span>Note (optional)</span>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))} placeholder="Anything to remember" maxLength={NOTE_MAX} aria-label="Note" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            </label>
          </>
        )}
      </div>

      <div className="s2-foot">
        {editing ? (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        ) : phaseIdx > 0 ? (
          <button type="button" className="btn s2-back" onClick={() => go(-1)} aria-label="Back a phase">
            <Icon name="left" size={18} />
          </button>
        ) : null}
        <span className="s2-foot-est" aria-live="polite">
          <b className="mono">{est.total}</b> <span className="muted small">pts so far</span>
        </span>
        {phase === 'done' || editing ? (
          <button type="button" className="btn primary s2-save" onClick={save} disabled={!ready}>
            {editing ? 'Save changes' : 'Save, next robot'}
          </button>
        ) : (
          <button type="button" className="btn primary s2-next" onClick={() => go(1)}>
            Next: {PHASES[phaseIdx + 1][1]} <Icon name="right" size={18} />
          </button>
        )}
      </div>
      {!ready && !editing && !whoOpen && <p className="muted small">Pick a team first.</p>}
    </div>
  );
}
