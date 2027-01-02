// Counting one robot in one match, then the few questions after. Nobody is
// told which robot to watch: you picked it on the Scout page. Two big screens
// of buttons (Auto, TeleOp) that count as the finger goes down, so you can
// keep your eyes on the field; then what you counted, three questions, and
// everything else under "Add more". Nothing waits for the server, and a half
// done match stays on this device until it's saved or thrown away
// (scoutDrafts.js). The math: matchModel.js.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { animOn } from '../../motion.js';
import { useMedia } from '../../util.js';
import { matchLabelOf } from '../../../functions/shared/scout.js';
import { COUNTERS, WANT } from '../../../functions/shared/scout2.js';
import { AutoMapButton } from './AutoMap.jsx';
import { RatingStar } from './RatingStar.jsx';
import { settle } from './secondTap.js';
import { Ask, Flow, Head, YES_NO_, sideName } from './pieces.jsx';
import { MATCH_S, NOTE_MAX, TELE_AT, answer, clockText, counted, details, didInAuto, moreAnswered, points, rate, secondsIn, setCount, tap, toggleAuto, undoLast } from './matchModel.js';

const counterName = Object.fromEntries(COUNTERS.map(([k, , phase]) => [k, `${phase === 'auto' ? 'Auto' : 'TeleOp'}: ${k.endsWith('Tips') ? 'Hive tips' : k === 'teleopNectar' ? 'Nectar' : 'Pollen'}`]));

// m: the match so far (matchModel.js). set(next or fn). onClose: back to the
// page, with it kept. practice: nothing is saved (the tour's).
export function CountFlow({ m, set, onSave, onClose, practice = false }) {
  return m.stage === 'after' ? (
    <After m={m} set={set} onSave={onSave} practice={practice} onClose={() => set((x) => ({ ...x, stage: 'count' }))} />
  ) : (
    <Counting m={m} set={set} onClose={onClose} practice={practice} />
  );
}

const where = (m) => [m.match, sideName(m.alliance)].filter(Boolean).join(', ');

/* ---------- counting ---------- */
function Counting({ m, set, onClose, practice }) {
  const phase = m.phase === 'teleop' ? 'teleop' : 'auto';
  // The clock starts with the first tap, or by its own button. When the robots
  // start driving themselves no more, the screen goes to TeleOp by itself:
  // once, and only if you haven't already.
  // Not while the auto is being drawn: that stays open, and it goes once it's closed.
  const [drawing, setDrawing] = useState(false);
  useEffect(() => {
    if (!m.startedAt || m.switched || drawing) return undefined;
    const t = setTimeout(() => set((x) => (x.switched ? x : { ...x, phase: 'teleop', switched: true })), Math.max(0, TELE_AT * 1000 - (Date.now() - m.startedAt)));
    return () => clearTimeout(t);
  }, [m.startedAt, m.switched, drawing, set]);
  const start = (x) => (x.startedAt ? x : { ...x, startedAt: Date.now() - (x.phase === 'teleop' ? TELE_AT * 1000 : 0), switched: x.switched || x.phase === 'teleop' });
  const go = (p) =>
    set((x) => {
      // To TeleOp early: the clock was started late, so it catches up.
      const late = p === 'teleop' && x.startedAt && secondsIn(x.startedAt) < TELE_AT;
      return { ...x, phase: p, switched: x.switched || p === 'teleop', startedAt: late ? Date.now() - TELE_AT * 1000 : x.startedAt };
    });
  const count = (k) => set((x) => start(tap(x, k)));
  const flip = (k) => set((x) => start(toggleAuto(x, k)));
  const head = (
    <div className={`sq-who ${m.alliance || 'none'}`}>
      <button type="button" className="sq-back" onClick={onClose} aria-label="Back to Scout. Your count is kept.">
        <Icon name="left" size={24} />
      </button>
      <div className="sq-who-t">
        <h2>
          <b>{m.team || 'Practice'}</b> {m.name}
        </h2>
        <p>{practice ? 'Just trying it. Nothing is saved.' : where(m) || 'No match number'}</p>
      </div>
      <Clock startedAt={m.startedAt} onStart={() => set(start)} />
    </div>
  );
  return (
    <Flow label={m.team ? `Counting ${m.team}` : 'Counting practice'} className="sq-count" head={head} onClose={onClose}>
      {!m.alliance && !practice && (
        <div className="sq-side" role="group" aria-label="Which alliance are they on?">
          <span>Which alliance?</span>
          {['red', 'blue'].map((s) => (
            <button key={s} type="button" className={s} onClick={() => set((x) => ({ ...x, alliance: s }))}>
              {s === 'red' ? 'Red' : 'Blue'}
            </button>
          ))}
        </div>
      )}
      <div className="sq-seg" role="tablist" aria-label="Part of the match" data-tour="scout-phases">
        {[
          ['auto', 'Auto'],
          ['teleop', 'TeleOp'],
        ].map(([id, name]) => (
          <button key={id} type="button" role="tab" aria-selected={phase === id} className={phase === id ? 'on' : ''} onClick={() => go(id)}>
            {name}
          </button>
        ))}
      </div>
      {phase === 'auto' ? (
        <div className="sq-taps auto" role="tabpanel" aria-label="Auto">
          <Tap k="autoPollenHive" kind="p" label="Pollen" m={m} onCount={count} />
          <Tap k="autoHiveTips" kind="t" label="Hive tip" m={m} onCount={count} />
          <Flip k="autoLeave" area="l" label="Left the wall" m={m} onFlip={flip} />
          <Flip k="autoPark" area="k" label="Parked" m={m} onFlip={flip} />
        </div>
      ) : (
        <div className="sq-taps tele" role="tabpanel" aria-label="TeleOp">
          <Tap k="teleopPollen" kind="p" label="Pollen" m={m} onCount={count} />
          <Tap k="teleopNectar" kind={`n ${m.alliance}`} label="Nectar" m={m} onCount={count} />
          <Tap k="teleopHiveTips" kind="t" label="Hive tip" m={m} onCount={count} />
        </div>
      )}
      <div className="sq-under">
        <button type="button" className="btn sq-undo" disabled={!m.log.length} onClick={() => set(undoLast)}>
          <Icon name="rotateCcw" size={18} /> Undo
        </button>
        {phase === 'auto' && <AutoMapButton small onOpen={setDrawing} path={m.path} alliance={m.alliance || 'red'} onChange={(p) => set((x) => ({ ...x, path: p, alliance: x.alliance || p?.alliance || '' }))} />}
        <button type="button" className="btn primary sq-over" onClick={() => (settle(500, '.sq-save'), set((x) => ({ ...x, stage: 'after' })))}>
          Match over
        </button>
      </div>
    </Flow>
  );
}

// Counts when the finger goes down, not when it lifts. A keyboard and
// VoiceOver have no finger: theirs is the click.
function Tap({ k, kind, label, m, onCount }) {
  const el = useRef(null);
  const down = useRef(false); // the click that follows a finger is the same tap
  const n = m.taps[k] || 0;
  const go = () => {
    onCount(k);
    if (animOn('taps')) el.current?.firstElementChild?.animate?.([{ scale: 1 }, { scale: 1.16 }, { scale: 1 }], { duration: 200, easing: 'ease-out' });
  };
  return (
    <button
      ref={el}
      type="button"
      className={`sq-tap ${kind}`}
      data-count={k}
      aria-label={`${label}, ${n} counted. Count one more.`}
      onPointerDown={(e) => {
        if (e.button > 0) return;
        down.current = true;
        go();
      }}
      onPointerCancel={() => (down.current = false)}
      onKeyDown={(e) => {
        down.current = false;
        if ((e.key === 'Enter' || e.key === ' ') && e.repeat) e.preventDefault();
      }}
      onClick={() => {
        if (!down.current) go();
        down.current = false;
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <b>{n}</b>
      <span>{label}</span>
    </button>
  );
}
function Flip({ k, area, label, m, onFlip }) {
  const on = m.a[k] === true;
  return (
    <button type="button" className={`sq-tap yes ${area}${on ? ' on' : ''}`} aria-pressed={on} data-flip={k} onClick={() => onFlip(k)}>
      <span className="sq-check">
        <Icon name="check" size={24} />
      </span>
      <span>{label}</span>
    </button>
  );
}
function Clock({ startedAt, onStart }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!startedAt) return undefined;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [startedAt]);
  if (!startedAt)
    return (
      <button type="button" className="sq-start" onClick={onStart}>
        Start clock
      </button>
    );
  // (A match picked up again long after it was played: no clock.)
  const s = secondsIn(startedAt, Math.max(now, startedAt));
  return <span className="sq-clock">{s > MATCH_S + 120 ? '' : clockText(startedAt, now)}</span>;
}

/* ---------- after ---------- */
function After({ m, set, onSave, onClose, practice }) {
  const wide = useMedia('(min-width: 760px)');
  const [which] = useState(!m.match && !practice); // no match picked yet: asked here
  const any = Object.keys(details(m)).length > 0 || moreAnswered(m) > 0;
  const title = m.team ? `${m.team}${m.match ? ` in ${m.match}` : ''}` : 'Practice';
  return (
    <Flow
      label={title}
      className={`sq-after ${m.alliance || 'none'}`}
      head={<Head title={title} sub={m.name} onBack={onClose} back="Back to counting" className={`tint ${m.alliance || ''}`} />}
      onClose={onClose}
      foot={
        <button type="button" className="btn primary sq-save" onClick={onSave} disabled={!any && !practice}>
          {practice ? 'Done' : any ? 'Save' : 'Count or answer something first'}
        </button>
      }
    >
      <MatchAnswers m={m} set={set} wide={wide} which={which} />
    </Flow>
  );
}

// Everything about a match that isn't counting. Also used to change a saved
// one (TeamPage.jsx): then the counts, the match and the alliance are open.
// which: the match is still to be said.
export function MatchAnswers({ m, set, wide, editing = false, which = editing }) {
  const [fix, setFix] = useState(editing);
  const [more, setMore] = useState(false);
  const a = (k) => (v) => set((x) => answer(x, k, v));
  const nectar = (m.taps.teleopNectar || 0) > 0;
  const acted = didInAuto(m);
  const n = moreAnswered(m);
  const open = wide || editing || more;
  // The last two: under the rest on a phone, on the emptier side of a wide screen.
  const last = (
    <>
      <AutoMapButton path={m.path} alliance={m.alliance || 'red'} onChange={(p) => set((x) => ({ ...x, path: p, alliance: x.alliance || p?.alliance || '' }))} />
      <label className="sq-ask">
        <span className="sq-ask-l">Note</span>
        <textarea className="input sq-note" rows={2} value={m.note} maxLength={NOTE_MAX} placeholder="Anything to remember" onChange={(e) => set((x) => ({ ...x, note: e.target.value.slice(0, NOTE_MAX) }))} />
      </label>
    </>
  );
  return (
    <div className={`sq-answers${wide ? ' wide' : ''}`}>
      <div className="sq-col">
        {which && <MatchLine m={m} set={set} />}
        <div className="sq-got">
          <div className="sq-got-t">
            <b className="sq-got-n">
              {counted(m).length === 0 && 'Nothing counted'}
              {counted(m).map(([v, what], i, all) => (
                <span key={what}>
                  <strong>{v}</strong> {what}
                  {i < all.length - 1 && ','}
                </span>
              )).flatMap((x, i) => (i ? [' ', x] : [x]))}
            </b>
            {(counted(m).length > 0 || points(m) > 0) && <span>
              {`About ${points(m)} ${points(m) === 1 ? 'point' : 'points'}, from leaving, parking and Hive tips`}
              {m.exact ? '' : didAuto(m)}
            </span>}
          </div>
          {!editing && (
            <button type="button" className="sq-fix" onClick={() => setFix(!fix)} aria-expanded={fix}>
              {fix ? 'Done' : 'Fix'}
            </button>
          )}
          {fix && (
            <div className="sq-steps">
              {COUNTERS.map(([k, , , max]) => (
                <Stepper key={k} label={counterName[k]} value={m.taps[k]} exact={!!m.exact} max={max} onChange={(v) => set((x) => setCount(x, k, v))} />
              ))}
              <Ask label="Left the wall?" options={YES_NO_} value={m.a.autoLeave} onChange={a('autoLeave')} />
              <Ask label="Parked in auto?" options={YES_NO_} value={m.a.autoPark} onChange={a('autoPark')} />
            </div>
          )}
        </div>
        <Ask label="Did it break down?" options={[[false, 'No'], [true, 'Yes', 'bad']]} value={m.a.brokeDown} onChange={a('brokeDown')} />
        <Ask label="Parked at the end?" options={YES_NO_} value={m.a.endgamePark} onChange={a('endgamePark')} />
        <Ask label="Want them as a partner?" hint="Only our team sees this" options={WANT.map((w) => [w, w])} value={m.a.wantPartner} onChange={a('wantPartner')} />
        {!wide && !editing && (
          <button type="button" className="sq-more" onClick={() => setMore(!more)} aria-expanded={more}>
            <span>
              <b>Add more</b>
              <small>{n && !more ? `${n} answered` : 'Rating star, scoring, defense, a note'}</small>
            </span>
            <Icon name={more ? 'chevronUp' : 'chevronDown'} size={22} />
          </button>
        )}
        {wide && last}
      </div>
      {open && (
        <div className="sq-col sq-col-more">
          <Ask label="Scoring" options={['Weak', 'OK', 'Strong'].map((x) => [x, x])} value={m.a.scoringRating} onChange={a('scoringRating')} />
          <RatingStar value={m.ratings} onChange={(id, v) => set((x) => rate(x, id, v))} label="Ratings, 1 to 5" />
          <Ask label="Does Nectar?" hint={nectar && m.a.doesNectar == null ? 'from your count' : ''} options={YES_NO_} value={m.a.doesNectar ?? (nectar ? true : undefined)} onChange={a('doesNectar')} />
          <Ask label="Defense" options={['None', 'Some', 'Heavy'].map((x) => [x, x])} value={m.a.defense} onChange={a('defense')} />
          <div className="sq-ask" role="group" aria-label="Anything else you saw">
            <span className="sq-ask-l">
              Anything else? {acted && <small>You counted something in auto, so the first one is off.</small>}
            </span>
            <div className="sq-opts" style={{ '--n': 2 }}>
              <button type="button" className={`sq-opt bad${m.a.autoDidNothing ? ' on' : ''}`} aria-pressed={!!m.a.autoDidNothing} disabled={acted} onClick={() => a('autoDidNothing')(m.a.autoDidNothing ? undefined : true)}>
                Did nothing in auto
              </button>
              <button type="button" className={`sq-opt bad${m.a.lotsOfFouls ? ' on' : ''}`} aria-pressed={!!m.a.lotsOfFouls} onClick={() => a('lotsOfFouls')(m.a.lotsOfFouls ? undefined : true)}>
                Lots of fouls
              </button>
            </div>
          </div>
          {!wide && last}
        </div>
      )}
    </div>
  );
}
// What was seen in auto besides the counts.
function didAuto(m) {
  const did = [m.a.autoLeave && 'left the wall', m.a.autoPark && 'parked'].filter(Boolean);
  return did.length ? `. In auto they ${did.join(' and ')}.` : '';
}

// A saved match's own line: which match, and which side.
function MatchLine({ m, set }) {
  return (
    <div className="sq-mline">
      <label className="mf-field">
        <span>{m.match ? 'Match' : 'Which match?'}</span>
        <input className="input" value={m.match} placeholder="Q12" autoCapitalize="characters" autoComplete="off" onChange={(e) => set((x) => ({ ...x, match: e.target.value.toUpperCase().slice(0, 8) }))} onBlur={() => set((x) => ({ ...x, match: matchLabelOf(x.match) || x.match.trim() }))} />
      </label>
      <Ask label="Alliance" options={[['red', 'Red', 'red'], ['blue', 'Blue', 'blue']]} value={m.alliance || undefined} onChange={(v) => set((x) => ({ ...x, alliance: v || '' }))} />
    </div>
  );
}

function Stepper({ label, value, exact, max, onChange }) {
  const unknown = value == null && exact;
  const n = Number(value) || 0;
  return (
    <div className="sq-step" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" onClick={() => onChange(Math.max(0, n - 1))} disabled={!unknown && n <= 0} aria-label={unknown ? `${label}: none` : `${label}: one less`}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12" /></svg>
      </button>
      <output aria-live="polite">{unknown ? '?' : n}</output>
      <button type="button" onClick={() => onChange(n + 1)} disabled={n >= max} aria-label={`${label}: one more`}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M9 3v12" /></svg>
      </button>
    </div>
  );
}
