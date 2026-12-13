import { useState } from 'react';
import { Icon } from './shell/icons.jsx';
import { usePeople } from './common.jsx';
import { SLOTS } from './Checkin.jsx';
import { answeredAll, capFirst, openSlots, usualWords } from '../../functions/shared/checkin.js';
import { cleanTimes, shortClock, windowOf } from '../../functions/shared/autoshift.js';
import { samePreview, shiftName, shortDay, dayOf } from '../labLog.js';
import { spanWords } from '../../functions/shared/autoshift.js';

// 4.0: what needs you, on top of Today. The lab check-in as one big button
// (your usual answer), and the lab log after a shift ("Log it" or "Same as
// Fri"). Neither blocks the app.

const firstName = (n) => (n || '').split(' ')[0];
const slotLabel = Object.fromEntries(SLOTS.map((s) => [s.id, s.label]));

// "11:50–12:35" for a Yes, from the shift times (auto shifts).
function shiftTimes(slot, grade, times) {
  const w = windowOf(slot, grade);
  if (!w) return '';
  const t = cleanTimes(times)[w];
  return `${shortClock(t.start)}–${shortClock(t.end)}`;
}

// checkin: today's check-in; mine: your answer (or null); usual: your usual
// for it (shared/checkin.js usualFor, or null); onAnswer(answer) saves it.
// atLab: you're on a shift and the location check found you there.
// compact: 4.0's one-glance Today, one line with the one-tap answer
// ("Lab today? Lunch 12:50–1:35, like usual [Yes, lunch]"), No lab today and
// Other times under it.
export function CheckinTodayCard({ checkin, mine, usual, grade, autoTimes, atLab = false, onAnswer, compact = false }) {
  const people = usePeople();
  const open = openSlots(checkin);
  const answered = answeredAll(checkin, mine);
  const [mode, setMode] = useState(''); // '' | 'other'
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState('');
  const words = usualWords(usual);
  const yes = open.filter((s) => mine?.[s] === true);
  const by = firstName(people?.rename ? people.rename(checkin.by || '') : checkin.by);
  const answer = async (a, kind) => {
    setBusy(kind);
    try {
      const { at: _at, ...kept } = mine || {};
      await onAnswer({ ...kept, ...a });
      setMode('');
      setPicked(null);
    } finally {
      setBusy('');
    }
  };
  const otherTimes = () => {
    setPicked(Object.fromEntries(open.map((s) => [s, mine?.[s] === true || (!mine && usual?.[s] === true)])));
    setMode('other');
  };

  if (answered && mode !== 'other')
    return (
      <section className={`nn-card nn-done${yes.length ? '' : ' nn-no'}`} data-tour="checkin-today" aria-label="Lab check-in">
        <span className="nn-done-icon" aria-hidden="true">
          <Icon name={yes.length ? 'check' : 'cross'} size={18} />
        </span>
        <span className="nn-done-main">
          <b>{yes.length ? `In for ${yes.map((s) => slotLabel[s].toLowerCase()).join(' and ')}` : 'No lab today'}</b>
          <small>
            {atLab
              ? 'Checked in at the lab ✓'
              : yes.length
                ? `${yes.map((s) => shiftTimes(s, grade, autoTimes)).join(' and ')}, starts by itself`
                : 'Thanks for letting the team know.'}
          </small>
        </span>
        <button type="button" className="text-btn nn-change" onClick={otherTimes}>
          Change
        </button>
      </section>
    );

  const allNo = () => answer(Object.fromEntries(open.map((s) => [s, false])), 'no');
  if (compact && mode !== 'other') {
    const usualYes = open.filter((s) => usual?.[s]);
    const times = usualYes.length === 1 ? ` ${shiftTimes(usualYes[0], grade, autoTimes)}` : '';
    return (
      <section className="nn-card nn-ask nn-compact" data-tour="checkin-today" aria-label={by ? `Lab check-in from ${by}` : 'Lab check-in'}>
        <div className="nn-line">
          <span className="nn-line-text">
            <b>Lab today?</b>
            <small>
              {words ? `${capFirst(words)}${times}, like usual` : 'No lab, like usual'}
            </small>
          </span>
          <button type="button" className="btn primary nn-yes" disabled={!!busy} onClick={() => (words ? answer(usual, 'yes') : allNo())}>
            {busy === 'yes' || busy === 'no' ? 'Saving…' : words ? `Yes, ${words}` : 'No lab today'}
          </button>
        </div>
        <div className="nn-links">
          {words && (
            <button type="button" className="text-btn nn-link" disabled={!!busy} onClick={allNo}>
              No lab today
            </button>
          )}
          <button type="button" className="text-btn nn-link" disabled={!!busy} onClick={otherTimes}>
            {words ? 'Other times' : 'I’m going: pick times'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={`nn-card nn-ask${compact ? ' nn-compact' : ''}`} data-tour="checkin-today" aria-label="Lab check-in">
      <p className="nn-kicker">Lab check-in · from {by || 'team management'}</p>
      <h2 className="nn-title">{checkin.question || 'Going to the lab today?'}</h2>
      {mode === 'other' ? (
        <div className="nn-other">
          <div className="nn-times" role="group" aria-label="Times">
            {open.map((s) => (
              <button
                key={s}
                type="button"
                className={`chip ll-chip nn-time${picked?.[s] ? ' on' : ''}`}
                aria-pressed={!!picked?.[s]}
                onClick={() => setPicked({ ...picked, [s]: !picked?.[s] })}
              >
                {picked?.[s] && <Icon name="check" size={13} />}
                {slotLabel[s] || s}
              </button>
            ))}
            <button type="button" className="btn primary nn-save" disabled={!!busy} onClick={() => answer(picked, 'save')}>
              {busy === 'save' ? 'Saving…' : 'Save'}
            </button>
          </div>
          <p className="nn-hint">
            {open.some((s) => picked?.[s]) ? 'Your shift starts by itself at that time.' : 'Nothing picked: No lab today.'}
            {answered && (
              <>
                {' '}
                <button type="button" className="text-btn inline" onClick={() => setMode('')}>
                  Keep my answer
                </button>
              </>
            )}
          </p>
        </div>
      ) : (
        <>
          {words ? (
            <>
              <button type="button" className="btn primary nn-big" disabled={!!busy} onClick={() => answer(usual, 'yes')}>
                {busy === 'yes' ? 'Saving…' : `Yes, ${words} like usual`}
              </button>
              <p className="nn-hint">
                Your shift starts by itself at{' '}
                {open
                  .filter((s) => usual[s])
                  .map((s) => shiftTimes(s, grade, autoTimes).replace('–', ' and ends at '))
                  .join(', then ')}
                .
              </p>
              <div className="nn-row">
                <button type="button" className="btn nn-half" disabled={!!busy} onClick={() => answer(Object.fromEntries(open.map((s) => [s, false])), 'no')}>
                  {busy === 'no' ? 'Saving…' : 'No lab today'}
                </button>
                <button type="button" className="btn nn-half" disabled={!!busy} onClick={otherTimes}>
                  Other times
                </button>
              </div>
            </>
          ) : (
            <>
              <button type="button" className="btn primary nn-big" disabled={!!busy} onClick={() => answer(Object.fromEntries(open.map((s) => [s, false])), 'no')}>
                {busy === 'no' ? 'Saving…' : 'No lab today, like usual'}
              </button>
              <div className="nn-row">
                <button type="button" className="btn nn-half" disabled={!!busy} onClick={otherTimes}>
                  I’m going: pick times
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

// The lab log after a shift. owed: the days to log here (labLog.js
// owedDays); sameFor(day): { label, form } for "Same as last time", or null.
// compact: 4.0's one-glance Today (the Same line stays on one line).
export function LabLogCard({ owed, sameFor, onLog, onSame, onCatchUp, compact = false }) {
  const people = usePeople();
  const nameOf = (n) => firstName(people?.rename ? people.rename(n) : n);
  const [busy, setBusy] = useState(false);
  if (!owed.length) return null;
  const one = owed.length === 1 ? owed[0] : null;
  const same = one ? sameFor(one.day) : null;
  const last = one?.shifts.at(-1);
  const kicker = one
    ? `${one.day === dayOf(Date.now()) ? '' : `${shortDay(one.day)} · `}${one.shifts.length === 1 ? shiftName(last) : 'Shifts'} done · ${spanWords(one.ms)}`
    : `${owed.length} shifts not logged`;
  return (
    <section className={`nn-card nn-ask nn-log${compact ? ' nn-compact' : ''}`} data-tour="lablog-card" aria-label="Lab log">
      <p className="nn-kicker">{kicker}</p>
      <h2 className="nn-title">Log what you did</h2>
      <div className="nn-row">
        {one ? (
          <>
            <button type="button" className="btn primary nn-half nn-tall" disabled={busy} onClick={() => onLog(one.day)}>
              Log it
            </button>
            {same && (
              <button
                type="button"
                className="btn nn-half nn-tall"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onSame(one.day, same.form);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Saving…' : same.label}
              </button>
            )}
          </>
        ) : (
          <button type="button" className="btn primary nn-half nn-tall" onClick={onCatchUp}>
            Catch up
          </button>
        )}
      </div>
      {same && <p className="nn-hint nn-same-line">{same.label} saves: {samePreview(same.form, nameOf)}</p>}
    </section>
  );
}
