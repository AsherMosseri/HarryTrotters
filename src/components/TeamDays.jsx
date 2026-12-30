import { useState } from 'react';
import DayInput from './DayInput.jsx';
import { CloseIcon, Overlay } from './common.jsx';
import { parseDay } from '../milestones.js';
import { TEAM_DAYS_MAX, TEAM_DAYS_AHEAD, cleanTeamDays, isSchoolDay, wasExamDay } from '../../functions/shared/school.js';
import { addDay } from '../../functions/shared/streaks.js';

// Team days (4.0, team management, Shifts → Manage): change a day for the
// team. Weekends, breaks, exam weeks and days off never count against anyone
// (functions/shared/school.js); here team management adds a day off the
// team meets anyway (a meet day) or a school day it doesn't (an off day).
// Saved as settings/team.teamDays = { meet, off, by, at }; the firestore
// rules let only team management write it, one day per save, and keep days
// already past as they were (none added or taken out): a change never
// reaches back to break anyone's streak or re-pay a streak milestone.
const dayWords = (d) => parseDay(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

export function teamDayRows(td, today) {
  const c = cleanTeamDays(td);
  return [...c.meet.map((day) => ({ day, kind: 'meet' })), ...c.off.map((day) => ({ day, kind: 'off' }))]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((r) => ({ ...r, past: r.day < today }));
}

export default function TeamDaysDialog({ teamDays, today, actor, onSave, onClose }) {
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const rows = teamDayRows(teamDays, today);
  const upcoming = rows.filter((r) => !r.past);
  const past = rows.filter((r) => r.past).slice(-5);
  // An exam day already counts like a day off, so what's left to say is that the team meets.
  const exam = (d) => d >= today && wasExamDay(d);
  const kindFor = (d) => (isSchoolDay(d) && !exam(d) ? 'off' : 'meet');
  const save = async (next) => {
    setBusy(true);
    setErr('');
    try {
      await onSave({ ...cleanTeamDays(next), by: actor.name, at: Date.now() });
      return true;
    } catch {
      // The rules keep days already past as they were (firestore.rules validTeamDays).
      setErr('Couldn’t save that. Days already past stay as they were.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const c = cleanTeamDays(teamDays);
  const add = () => {
    if (!day || day < today || tooFar || full) return;
    const kind = kindFor(day);
    const meet = c.meet.filter((d) => d !== day);
    const off = c.off.filter((d) => d !== day);
    save(kind === 'meet' ? { meet: [...meet, day], off } : { meet, off: [...off, day] }).then((ok) => ok && setDay(''));
  };
  const remove = (d) => save({ meet: c.meet.filter((x) => x !== d), off: c.off.filter((x) => x !== d) });
  const taken = rows.some((r) => r.day === day);
  // The rules' bounds (firestore.rules daysOk): days up to TEAM_DAYS_AHEAD
  // ahead, and TEAM_DAYS_MAX in each list. Days already past are never
  // dropped to make room: they decided streaks.
  const last = addDay(today, TEAM_DAYS_AHEAD);
  const tooFar = !!day && day > last;
  const full = !!day && (kindFor(day) === 'off' ? c.off : c.meet).length >= TEAM_DAYS_MAX;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog shift-dialog team-days" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Team days">
          <div className="panel-head">
            <h2>Team days</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            Weekends, school breaks, exam weeks and days off never count against anyone: streaks, overdue tasks, reminders and the weekly recap skip them. Change a day for the team here.
          </p>
          <div className="row gap td-add">
            <DayInput className="input" min={today} max={last} value={day} onPick={setDay} aria-label="Day" />
            <button className="btn primary" disabled={!day || day < today || taken || tooFar || full || busy} onClick={add}>
              {day && kindFor(day) === 'off' ? 'Team’s off' : 'Team meets'}
            </button>
          </div>
          <p className="muted tiny td-hint">
            {!day
              ? 'Pick a day off or an exam day the team meets anyway, or a school day it doesn’t.'
              : taken
                ? 'That day is already on the list.'
                : tooFar
                  ? `Pick a day by ${dayWords(last)}.`
                  : full
                    ? `The list is full (${TEAM_DAYS_MAX} days).`
                    : kindFor(day) === 'off'
                      ? `${dayWords(day)} is a school day. Marked off, nobody is counted missing.`
                      : `${dayWords(day)} ${exam(day) ? 'is in exam week' : 'has no school'}. Marked, it’s a team day: coming counts, missing it never breaks a streak.`}
          </p>
          {err && (
            <p className="small td-err" role="alert">
              {err}
            </p>
          )}
          {upcoming.length > 0 ? (
            <ul className="td-list">
              {upcoming.map((r) => (
                <li key={r.day} className="td-row">
                  <span className="mono">{dayWords(r.day)}</span>
                  <span className={`td-kind ${r.kind}`}>{r.kind === 'meet' ? 'Team meets' : 'Team’s off'}</span>
                  <span className="spacer" />
                  <button className="link-btn small" disabled={busy} onClick={() => remove(r.day)} aria-label={`Remove ${dayWords(r.day)}`}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No changes coming up. The school calendar decides.</p>
          )}
          {past.length > 0 && (
            <>
              <h3 className="muted tiny td-past-head">Already past (they stay as they were)</h3>
              <ul className="td-list past">
                {past.map((r) => (
                  <li key={r.day} className="td-row muted">
                    <span className="mono">{dayWords(r.day)}</span>
                    <span className={`td-kind ${r.kind}`}>{r.kind === 'meet' ? 'Team met' : 'Team was off'}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </Overlay>
  );
}
