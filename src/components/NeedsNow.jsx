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
// "at lunch", "after school", "at lunch and after school".
const whenWords = (slots) => slots.map((s) => (s === 'lunch' ? 'at lunch' : s === 'after' ? 'after school' : (slotLabel[s] || s).toLowerCase())).join(' and ');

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
// compact: 4.0's one-glance Today: "Going to the lab today?", your usual
// under it ("You usually go at lunch, 12:50–1:35"), and two answers, Yes and
// No, with your usual one filled in. Other times under them.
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
          <b>{yes.length ? `Going ${whenWords(yes)}` : 'Not going today'}</b>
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
    // One question, two answers: Yes and No, side by side. Your usual answer
    // is the filled button, and the line under the question says what your
    // usual is (with the times), so "no lab" is never a statement about the
    // lab, only your answer.
    const usualYes = open.filter((s) => usual?.[s]);
    const times = usualYes.map((s) => shiftTimes(s, grade, autoTimes)).filter(Boolean).join(' and ');
    const usuallyNo = !!usual && !words;
    const only = open.length === 1 ? open[0] : null;
    const note = words ? `You usually go ${whenWords(usualYes)}${times ? `, ${times}` : ''}` : usuallyNo ? 'You usually don’t go' : only ? `${slotLabel[only] || only} today` : 'Lunch or after school';
    // Yes: your usual times, the one time asked, or pick them.
    const yesLabel = words ? `Yes, ${words}` : only ? `Yes, ${(slotLabel[only] || only).toLowerCase()}` : 'Yes, pick times';
    const sayYes = () => (words ? answer(usual, 'yes') : only ? answer({ [only]: true }, 'yes') : otherTimes());
    const yesBtn = (
      <button key="yes" type="button" className={`btn nn-ans${words ? ' primary' : ''}`} disabled={!!busy} onClick={sayYes}>
        {busy === 'yes' ? 'Saving…' : yesLabel}
      </button>
    );
    const noBtn = (
      <button key="no" type="button" className={`btn nn-ans${words ? '' : ' primary'}`} disabled={!!busy} onClick={allNo}>
        {busy === 'no' ? 'Saving…' : 'No'}
      </button>
    );
    return (
      <section className="nn-card nn-ask nn-compact nn-q" data-tour="checkin-today" aria-label={by ? `Lab check-in from ${by}` : 'Lab check-in'}>
        <div className="nn-q-text">
          <b>Going to the lab today?</b>
          <small>{note}</small>
        </div>
        <div className="nn-q-answers" role="group" aria-label="Your answer">
          {yesBtn}
          {noBtn}
        </div>
        {words && open.length > 1 && (
          <button type="button" className="text-btn nn-link nn-q-other" disabled={!!busy} onClick={otherTimes}>
            Other times
          </button>
        )}
      </section>
    );
  }

  return (
    <section className={`nn-card nn-ask${compact ? ' nn-compact' : ''}`} data-tour="checkin-today" aria-label="Lab check-in">
      {/* 4.0 (compact): Other times and Change keep the same question as the card. */}
      {!compact && <p className="nn-kicker">Lab check-in · from {by || 'team management'}</p>}
      <h2 className="nn-title">{compact ? 'Going to the lab today?' : checkin.question || 'Going to the lab today?'}</h2>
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
