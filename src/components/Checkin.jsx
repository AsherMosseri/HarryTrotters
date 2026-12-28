import { useEffect, useRef, useState } from 'react';
import { lunchOf } from '../config.js';
import { addDays, parseDay, todayISO } from '../milestones.js';
import { firstName, isTouch } from '../util.js';
import { AutoTextarea, Avatar, CloseIcon, Overlay } from './common.jsx';
import { nameKey, sameName } from '../../functions/shared/team.js';
import { checkPicks, optionLabel, pickBounds, writeCounts } from '../../functions/shared/polls.js';
import { teamDay } from '../../functions/shared/coins.js';
import { answeredAll, cleanOff, cleanSkips, offOf, offText, openSlots, upcomingDays, withOff, OFF_REASON_MAX } from '../../functions/shared/checkin.js';
import { confirmDialog } from './Dialogs.jsx';
import { RowMenu } from './shell/RowMenu.jsx';
import { Icon } from './shell/icons.jsx';
import { useV4 } from '../controls.js';
import './dialog4.css';
import { AUTO_WINDOWS, WINDOW_IDS, cleanTimes, shortClock, windowOf, yesText } from '../../functions/shared/autoshift.js';

export const SLOTS = [
  { id: 'lunch', label: 'Lunch', icon: '' },
  { id: 'after', label: 'After school', icon: '' },
];
const slotById = Object.fromEntries(SLOTS.map((s) => [s.id, s]));
const dayLabel = (iso) =>
  iso === todayISO()
    ? 'Today'
    : iso === addDays(todayISO(), 1)
      ? 'Tomorrow'
      : parseDay(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

// Someone's answer, also under a name they had before a rename, or saved with
// a slightly different spelling (an extra space, other capitals).
export const answerOf = (checkin, name, rename) =>
  Object.entries(checkin.answers || {}).find(([k]) => sameName(rename(k), name))?.[1] || null;

// Everyone's answers by person: through renames, and look-alike spellings
// matched to the roster's name, so nobody shows up twice. An answer saved
// under the exact name wins over a look-alike.
function answersByPerson(checkin, rename, roster) {
  const out = new Map();
  for (const [k, v] of Object.entries(checkin.answers || {})) {
    const saved = rename(k);
    const name = roster.find((n) => sameName(n, saved)) || saved;
    if (!out.has(name) || saved === name) out.set(name, v);
  }
  return out;
}

// Yes / No for each time of day that's asked; onDone gets { lunch: true,
// after: false }. A time team management marked not available shows grayed
// with the reason, and isn't asked; an answer already given for it is kept.
// hint(slot): what Yes means for you ("Yes starts your shift at 11:50").
function AnswerForm({ checkin, initial, submitLabel, onDone, hint }) {
  const off = offOf(checkin);
  const open = openSlots(checkin);
  const [a, setA] = useState(() =>
    Object.fromEntries((checkin.slots || []).map((s) => [s, typeof initial?.[s] === 'boolean' ? initial[s] : null])),
  );
  const done = open.length > 0 && open.every((s) => typeof a[s] === 'boolean');
  return (
    <div className="checkin-form">
      {(checkin.slots || []).map((s) =>
        s in off ? (
          <div key={s} className="checkin-slot off" aria-disabled="true">
            <span className="checkin-slot-label">{slotById[s]?.label || s}</span>
            <span className="checkin-off-note">{offText(off[s])}</span>
          </div>
        ) : (
          <div key={s} className="checkin-slot">
            <span className="checkin-slot-label">
              {slotById[s]?.label || s}
              {hint?.(s) && <span className="checkin-yes-hint">{hint(s)}</span>}
            </span>
            <div className="checkin-yn">
              <button
                className={`checkin-yes${a[s] === true ? ' on' : ''}`}
                aria-pressed={a[s] === true}
                onClick={() => setA({ ...a, [s]: true })}
              >
                Yes
              </button>
              <button
                className={`checkin-no${a[s] === false ? ' on' : ''}`}
                aria-pressed={a[s] === false}
                onClick={() => setA({ ...a, [s]: false })}
              >
                No
              </button>
            </div>
          </div>
        ),
      )}
      <button
        className="btn primary big-btn"
        disabled={!done}
        onClick={() => {
          // Only real answers, so a time that's off keeps what was said for it.
          const { at: _at, ...kept } = initial || {};
          const picked = Object.fromEntries(Object.entries(a).filter(([s, v]) => typeof v === 'boolean' && !(s in off)));
          onDone({ ...kept, ...picked });
        }}
      >
        {submitLabel}
      </button>
    </div>
  );
}

// Team management: mark one time not available, with a reason or none. days:
// [[iso, label]] to pick from (left out for one check-in); slots: the times
// that can be picked.
export function OffEditor({ days, slots, onSave, onCancel, busy = false }) {
  const [day, setDay] = useState(days?.[0]?.[0] || '');
  const [slot, setSlot] = useState(slots[0] || '');
  const [reason, setReason] = useState('');
  return (
    <div className="ci-off-editor">
      {days && (
        <label className="ci-off-row">
          <span className="field-label">Day</span>
          <select className="input" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Day">
            {days.map(([d, label]) => (
              <option key={d} value={d}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="ci-off-row">
        <span className="field-label">Not available</span>
        <div className="segmented">
          {slots.map((s) => (
            <button key={s} className={`plain-seg${slot === s ? ' on' : ''}`} aria-pressed={slot === s} onClick={() => setSlot(s)}>
              {slotById[s]?.label || s}
            </button>
          ))}
        </div>
      </div>
      <input
        className="input"
        value={reason}
        maxLength={OFF_REASON_MAX}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (optional)"
        aria-label="Reason (optional)"
      />
      <div className="row gap">
        <span className="spacer" />
        <button className="btn small-btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn small-btn primary" disabled={busy || !slot || (days && !day)} onClick={() => onSave({ day, slot, reason: reason.trim() })}>
          Mark not available
        </button>
      </div>
    </div>
  );
}

// "Lunch · Not available: Lab closed", with Turn back on for team management.
export function OffLine({ label, reason, onBack, busy }) {
  return (
    <div className="ci-off-line">
      <span>
        {label && (
          <>
            <b>{label}</b> ·{' '}
          </>
        )}
        {offText(reason)}
      </span>
      {onBack && (
        <button className="link-btn small" disabled={busy} onClick={onBack}>
          Turn back on
        </button>
      )}
    </div>
  );
}

// Today's check-in, unanswered: blocks the app until it's answered.
// What Yes means for this person on this check-in: an auto shift at the
// time's start (shared/autoshift.js), only for a check-in about today or later.
export const yesHint = (grade, times) => (slot) => yesText(slot, grade, times);

// auto: auto shifts are on for this person (they came with 4.0).
export function CheckinGate({ checkin, initial, rename, onAnswer, onSkip, grade, autoTimes, auto = true }) {
  const [busy, setBusy] = useState(false);
  return (
    <Overlay>
      <div className="checkin-gate" role="alertdialog" aria-labelledby="checkin-title">
        <div className="gate-card checkin-card">
          <p className="gate-eyebrow">Lab check-in</p>
          <h1 id="checkin-title">{checkin.question || 'Are you going to the lab today?'}</h1>
          <p className="muted">
            Lab check-in from {firstName(rename(checkin.by || ''))} · {dayLabel(checkin.date)}. Answer to keep going.
          </p>
          <AnswerForm
            checkin={checkin}
            initial={initial}
            hint={auto ? yesHint(grade, autoTimes) : null}
            submitLabel={busy ? 'Saving…' : 'Done'}
            onDone={async (a) => {
              setBusy(true);
              await onAnswer(a);
              setBusy(false);
            }}
          />
          <p className="muted tiny">
            {auto && 'Yes starts a shift for you at that time, and it ends by itself. '}Plans changed? Change your answer anytime in the Shifts tab.
          </p>
          {onSkip && <PreviewSkip onSkip={onSkip} />}
        </div>
      </div>
    </Overlay>
  );
}

// Asher previewing (Controls → View as): required screens can be skipped,
// since nothing can be answered in a look-only preview.
export function PreviewSkip({ onSkip }) {
  return (
    <button className="link-btn small preview-skip" onClick={onSkip}>
      Skip (preview)
    </button>
  );
}

function Names({ names }) {
  if (!names.length) return <span className="muted small">Nobody</span>;
  return (
    <div className="checkin-names">
      {names.map((n) => (
        <span key={n} className="checkin-name">
          <Avatar name={n} size={20} /> {n}
        </span>
      ))}
    </div>
  );
}

// Results in the Shifts tab: who's going when (lunch split by middle and high
// school lunch), who isn't, and who hasn't answered. A time marked not
// available shows that (and the reason) instead of who's going; answers
// given for it are kept but don't count while it's off. Team management can
// mark a time not available here, or turn it back on (onOff).
// compact (4.0's Shifts): one line, "Today · Lunch 7 · After 4 [I'm in ▾]".
// Tapping the line opens who's going; delete and times off are in its ⋯.
export function CheckinCard({ checkin, roster, inactive = null, gradeOf, autoTimes, auto = true, me, isManager, rename, onAnswer, onDelete, onOff, compact = false }) {
  const [changing, setChanging] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [editingOff, setEditingOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const answers = answersByPerson(checkin, rename, roster);
  const mine = answers.get(me);
  const off = offOf(checkin);
  const open = openSlots(checkin);
  const done = (n) => answeredAll(checkin, answers.get(n));
  const yes = (slot) => [...answers].filter(([, a]) => a[slot] === true).map(([n]) => n);
  const no = open.length ? [...answers].filter(([n, a]) => done(n) && open.every((s) => !a[s])).map(([n]) => n) : [];
  // Inactive members (functions/shared/activity.js) aren't asked, so they
  // aren't waited on either. Their answer still shows if they give one.
  const waiting = open.length ? roster.filter((n) => !done(n) && !inactive?.has(n)) : [];
  const setOff = async (slot, reason) => {
    setBusy(true);
    await onOff(slot, reason);
    setBusy(false);
  };
  const offCell = (s) => (
    <div key={`off-${s}`} className="checkin-off-cell">
      <h3>{slotById[s]?.label || s}</h3>
      <OffLine label="" reason={off[s]} busy={busy} onBack={isManager && onOff ? () => setOff(s, null) : null} />
    </div>
  );
  const form = (
    <>
      {open.length > 0 && (changing || (!done(me) && checkin.date !== todayISO())) && (
        <AnswerForm
          key={open.join()}
          checkin={checkin}
          initial={mine}
          hint={auto ? yesHint(gradeOf(me), autoTimes) : null}
          submitLabel="Save"
          onDone={async (a) => {
            await onAnswer(a);
            setChanging(false);
          }}
        />
      )}
      {auto && !changing && mine && open.some((s) => mine[s] === true) && (
        <p className="small checkin-auto-note" data-tour="checkin-auto">
          {open
            .filter((s) => mine[s] === true)
            .map((s) => {
              const w = windowOf(s, gradeOf(me));
              const t = cleanTimes(autoTimes)[w];
              return `Your ${s === 'after' ? 'after-school' : 'lunch'} shift starts by itself at ${shortClock(t.start)} and ends at ${shortClock(t.end)}`;
            })
            .join('. ')}
          . End it early or stay a bit later from the shift button.
        </p>
      )}
    </>
  );
  const grid = (
      <div className="checkin-grid">
        {(checkin.slots || []).includes('lunch') &&
          ('lunch' in off ? (
            offCell('lunch')
          ) : (
            <>
              <div>
                <h3>Middle school lunch</h3>
                <Names names={yes('lunch').filter((n) => lunchOf(gradeOf(n)) === 'Middle school lunch')} />
              </div>
              <div>
                <h3>High school lunch</h3>
                <Names names={yes('lunch').filter((n) => lunchOf(gradeOf(n)) === 'High school lunch')} />
              </div>
            </>
          ))}
        {(checkin.slots || []).includes('after') &&
          ('after' in off ? (
            offCell('after')
          ) : (
            <div>
              <h3>After school</h3>
              <Names names={yes('after')} />
            </div>
          ))}
        {open.length > 0 && (
          <>
            <div>
              <h3>Not going</h3>
              <Names names={no} />
            </div>
            <div className="checkin-waiting">
              <h3>Hasn’t answered ({waiting.length})</h3>
              <Names names={waiting} />
            </div>
          </>
        )}
      </div>
  );
  const offEditor = (
    <>
      {isManager &&
        onOff &&
        open.length > 0 &&
        (editingOff ? (
          <OffEditor
            slots={open}
            busy={busy}
            onCancel={() => setEditingOff(false)}
            onSave={async ({ slot, reason }) => {
              await setOff(slot, reason);
              setEditingOff(false);
            }}
          />
        ) : (
          <button className="link-btn small ci-card-off" onClick={() => setEditingOff(true)}>
            Mark a time not available
          </button>
        ))}
    </>
  );
  const remove = async () =>
    (await confirmDialog({ title: 'Delete this check-in?', body: 'Its answers go with it.', okLabel: 'Delete', danger: true })) && onDelete();
  if (compact) {
    const count = (slot) => (slot in off ? 'off' : yes(slot).length);
    const parts = (checkin.slots || []).map((x) => `${x === 'after' ? 'After' : 'Lunch'} ${count(x)}`);
    const myWord = !mine ? 'Answer' : open.some((x) => mine[x] === true) ? 'I’m in' : done(me) ? 'Not going' : 'Answer';
    return (
      <section className="s4-ci" data-tour="checkin" aria-label={checkin.question || 'Lab check-in'}>
        <div className="s4-ci-line">
          <button type="button" className="s4-ci-main" aria-expanded={roomOpen} onClick={() => setRoomOpen(!roomOpen)}>
            <b>{dayLabel(checkin.date)}</b>
            {parts.map((t) => (
              <span key={t} className="s4-ci-part">
                {'\u00a0· '}
                {t}
              </span>
            ))}
            <Icon name={roomOpen ? 'chevronUp' : 'chevronDown'} size={15} />
          </button>
          {open.length > 0 && (
            <button type="button" className={`chip s4-ci-me${myWord === 'I’m in' ? ' on' : ''}`} aria-expanded={changing} onClick={() => setChanging(!changing)}>
              {myWord} <Icon name="chevronDown" size={13} />
            </button>
          )}
          {isManager && (
            <RowMenu
              label="Check-in options"
              items={[
                onOff && open.length > 0 && { label: 'Mark a time not available', icon: 'ban', run: () => setEditingOff(true) },
                { label: 'Delete check-in', icon: 'trash', danger: true, run: remove },
              ]}
            />
          )}
        </div>
        {form}
        {roomOpen && grid}
        {isManager && onOff && open.length > 0 && editingOff && offEditor}
      </section>
    );
  }
  return (
    <section className="chart-card checkin-results" data-tour="checkin">
      <div className="shift-sec-head">
        <h2>
          {checkin.question || 'Lab check-in'}
          {/* "Who's going to the lab today?" already says when. */}
          {!(dayLabel(checkin.date) === 'Today' && /\btoday\b/i.test(checkin.question || '')) && (
            <span className="muted small"> · {dayLabel(checkin.date)}</span>
          )}
        </h2>
        <span className="spacer" />
        {mine && open.length > 0 && !changing && (
          <button className="btn small-btn" onClick={() => setChanging(true)}>
            Change my answer
          </button>
        )}
        {isManager && (
          <button
            className="icon-btn small"
            title="Delete this check-in"
            aria-label="Delete check-in"
            onClick={remove}
          >
            <CloseIcon />
          </button>
        )}
      </div>
      {form}
      {grid}
      {offEditor}
    </section>
  );
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const clock12 = (hhmm) => {
  const [h, m] = (hhmm || '07:00').split(':').map(Number);
  if (m === 0 && h === 0) return 'midnight';
  if (m === 0 && h === 12) return 'noon';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
// "every school day at midnight" / "every weekday at 7:00 AM" / "Mon, Wed, Fri at 3:00 PM"
// New day: "every school day, when you first open the app"
export function scheduleText(s) {
  const at = s.newDay ? ', the first time each person opens the app' : ` at ${clock12(s.time)}`;
  if (s.mode === 'school') return `every school day${at}`;
  const days = [...(s.days || [])].sort();
  const which =
    days.join() === WEEKDAYS.join() ? 'every weekday' : days.length === 7 ? 'every day' : days.map((d) => DAY_NAMES[d]).join(', ');
  return `${which}${at}`;
}
const repeatOf = (s) =>
  !s?.on || s.mode === 'school' ? 'school' : (s.days || []).join() === WEEKDAYS.join() ? 'weekdays' : 'days';
const chipDay = (d) => parseDay(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

// Team management: ask who's going to the lab, once or on a schedule.
// A schedule (settings.checkinSchedule, shared/checkin.js) is asked by the
// server at that time (New York time): every school day (shared/school.js),
// or on the picked weekdays, except the days picked to skip.
// 4.0: what most people change is on top; the rest is under More options, with
// scheduleLine (Shifts.jsx: skip today, ask today, stop) first.
export function CheckinDialog({ schedule, autoTimes, onTimes, onDone, onSchedule, onClose, scheduleLine = null }) {
  const four = useV4();
  const today = teamDay(Date.now());
  const [date, setDate] = useState(todayISO());
  const [question, setQuestion] = useState(schedule?.question || 'Who’s going to the lab today?');
  const [slots, setSlots] = useState(schedule?.slots || ['lunch', 'after']);
  const [repeat, setRepeat] = useState(() => (schedule?.on ? repeatOf(schedule) : 'once'));
  const [days, setDays] = useState(schedule?.days || WEEKDAYS);
  // Every school day is asked at midnight unless changed.
  const [time, setTime] = useState(schedule?.time || (repeatOf(schedule) === 'school' ? '00:00' : '07:00'));
  // 4.0: New day (no set time, nobody's phone buzzes), what a new schedule starts with.
  const [newDay, setNewDay] = useState(() => (schedule?.on ? schedule.newDay === true : four));
  const [more, setMore] = useState(false);
  const [skip, setSkip] = useState(() => cleanSkips(schedule?.skip, today));
  // Single times not asked on a day (shared/checkin.js).
  const [off, setOff] = useState(() => cleanOff(schedule?.off, today));
  const [addingOff, setAddingOff] = useState(false);
  const [moreDays, setMoreDays] = useState(false);
  // The buttons in scheduleLine save right away: what's picked here follows, so
  // saving this doesn't put the old days back.
  const savedSkip = JSON.stringify(schedule?.skip || []);
  const savedOff = JSON.stringify(schedule?.off || {});
  const savedOn = !!schedule?.on;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return;
    setSkip(cleanSkips(JSON.parse(savedSkip), today));
    setOff(cleanOff(JSON.parse(savedOff), today));
  }, [savedSkip, savedOff, today]);
  useEffect(() => {
    if (!first.current && !savedOn) setRepeat('once');
    first.current = false;
  }, [savedOn]);
  // Auto shift times (shared/autoshift.js): saved with either button.
  const [times, setTimes] = useState(() => cleanTimes(autoTimes));
  const timesChanged = JSON.stringify(cleanTimes(times)) !== JSON.stringify(cleanTimes(autoTimes));
  const timesOk = WINDOW_IDS.every((w) => times[w].start && times[w].end && times[w].end > times[w].start);
  const saveTimes = async () => timesChanged && timesOk && onTimes && (await onTimes(cleanTimes(times)));
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const toggle = (s) =>
    setSlots(slots.includes(s) ? slots.filter((x) => x !== s) : SLOTS.map((x) => x.id).filter((x) => x === s || slots.includes(x)));
  const draft = {
    on: true,
    mode: repeat === 'school' ? 'school' : 'days',
    days: repeat === 'weekdays' ? WEEKDAYS : days,
    time: newDay ? '00:00' : time,
    newDay, // off as false: the save merges, so one left out would stay on
    question: question.trim(),
    slots,
    skip: cleanSkips(skip, today),
    off: cleanOff(off, today),
  };
  // The next days it would ask on, to tap the ones to skip.
  const upcoming = repeat === 'once' ? [] : upcomingDays(draft, today, moreDays ? 30 : 10);
  // Times off on the days it asks (not on skipped ones), in day order.
  const offList = Object.entries(draft.off).flatMap(([d, v]) =>
    upcoming.includes(d) && !skip.includes(d) ? slots.filter((x) => x in v).map((x) => [d, x, v[x]]) : [],
  );
  const offDays = upcoming.filter((d) => !skip.includes(d)).map((d) => [d, chipDay(d)]);
  const questionField = (
    <>
      <label className="field-label" htmlFor="ci-q">
        Question
      </label>
      <input id="ci-q" className="input" value={question} maxLength={120} onChange={(e) => setQuestion(e.target.value)} />
      <span className="field-label">Repeat</span>
      <div className="segmented">
        {[
          ['once', 'Just once'],
          ['school', 'Every school day'],
          ['weekdays', 'Every weekday'],
          ['days', 'Pick days'],
        ].map(([id, label]) => (
          <button
            key={id}
            className={`plain-seg${repeat === id ? ' on' : ''}`}
            aria-pressed={repeat === id}
            onClick={() => {
              // Every school day starts out at midnight, so it's waiting when people wake up.
              if (id === 'school' && repeat !== 'school') {
                setTime('00:00');
                if (four) setNewDay(true);
              }
              setRepeat(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
  const dayField = (
    <>
      <label className="field-label" htmlFor="ci-date">
        Day
      </label>
      <input id="ci-date" type="date" className="input" value={date} min={todayISO()} onChange={(e) => setDate(e.target.value)} />
    </>
  );
  const daysField = (
    <>
      {repeat === 'days' && (
        <>
          <span className="field-label">Days</span>
          <div className="checkin-days">
            {DAY_NAMES.map((n, d) => (
              <button
                key={n}
                className={`chip${days.includes(d) ? ' on' : ''}`}
                aria-pressed={days.includes(d)}
                onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort())}
              >
                {n}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
  const askAtField = four ? (
    <>
      <span className="field-label">Ask at</span>
      <div className="ci-ask">
        <div className="segmented">
          <button className={`plain-seg${newDay ? ' on' : ''}`} aria-pressed={newDay} onClick={() => setNewDay(true)}>
            New day
          </button>
          <button
            className={`plain-seg${newDay ? '' : ' on'}`}
            aria-pressed={!newDay}
            onClick={() => {
              setNewDay(false);
              if (newDay && time === '00:00') setTime('07:00');
            }}
          >
            A set time
          </button>
        </div>
        {newDay ? (
          <p className="muted small ci-skip-help">The app asks each person the first time they open it that day. No notification.</p>
        ) : (
          <input type="time" className="input" aria-label="Ask at" value={time} onChange={(e) => setTime(e.target.value)} />
        )}
      </div>
    </>
  ) : (
    <>
      <label className="field-label" htmlFor="ci-time">
        Ask at
      </label>
      <input id="ci-time" type="time" className="input" value={time} onChange={(e) => (setNewDay(false), setTime(e.target.value))} />
    </>
  );
  const skipFields = (
    <>
      <span className="field-label">Skip</span>
      <div>
        <p className="muted small ci-skip-help">Tap the days not to ask.</p>
        <div className="checkin-days ci-skip-days">
          {upcoming.map((d) => {
            const off = skip.includes(d);
            return (
              <button
                key={d}
                className={`chip ci-skip-chip${off ? ' skipped' : ''}`}
                aria-pressed={off}
                aria-label={`${chipDay(d)}${off ? ', skipped' : ''}`}
                onClick={() => setSkip(off ? skip.filter((x) => x !== d) : [...skip, d])}
              >
                <span className="mono">{chipDay(d)}</span>
              </button>
            );
          })}
          {!upcoming.length && <span className="muted small">No days to ask on.</span>}
        </div>
        {!moreDays && upcoming.length >= 10 && (
          <button className="link-btn small" onClick={() => setMoreDays(true)}>
            More days
          </button>
        )}
      </div>
      <span className="field-label">Not available</span>
      <div className="ci-offs">
        <p className="muted small ci-skip-help">Not asking about lunch or after school on a day, with a reason if you like.</p>
        {offList.map(([d, x, why]) => (
          <OffLine
            key={`${d}-${x}`}
            label={`${chipDay(d)}, ${slotById[x]?.label.toLowerCase() || x}`}
            reason={why}
            onBack={() => setOff(withOff(off, d, x, null))}
          />
        ))}
        {addingOff ? (
          <OffEditor
            days={offDays}
            slots={slots}
            onCancel={() => setAddingOff(false)}
            onSave={({ day, slot, reason }) => {
              setOff(withOff(off, day, slot, reason));
              setAddingOff(false);
            }}
          />
        ) : (
          offDays.length > 0 &&
          slots.length > 0 && (
            <button className="link-btn small" onClick={() => setAddingOff(true)}>
              Mark a time not available
            </button>
          )
        )}
      </div>
    </>
  );
  const timesField = (
    <>
      {/* Auto shift times: only where auto shifts are on (4.0; onTimes). */}
      {onTimes && (
        <>
          <span className="field-label">Shift times</span>
          <div className="ci-times">
            <p className="muted small ci-skip-help">Yes starts a shift at the start and ends it at the end. People can end early or stay up to 20 minutes later.</p>
            {WINDOW_IDS.map((w) => (
              <div key={w} className="ci-time-row">
                <span className="small">{AUTO_WINDOWS[w].label}</span>
                <input
                  type="time"
                  className="input"
                  aria-label={`${AUTO_WINDOWS[w].label} starts`}
                  value={times[w].start}
                  onChange={(e) => setTimes({ ...times, [w]: { ...times[w], start: e.target.value } })}
                />
                <span className="muted">to</span>
                <input
                  type="time"
                  className="input"
                  aria-label={`${AUTO_WINDOWS[w].label} ends`}
                  value={times[w].end}
                  onChange={(e) => setTimes({ ...times, [w]: { ...times[w], end: e.target.value } })}
                />
              </div>
            ))}
            {!timesOk && <p className="small danger">Each time has to end after it starts.</p>}
          </div>
        </>
      )}
    </>
  );
  const whenField = (
    <>
      <span className="field-label">When</span>
      <div className="segmented">
        {SLOTS.map((s) => (
          <button
            key={s.id}
            className={`plain-seg${slots.includes(s.id) ? ' on' : ''}`}
            aria-pressed={slots.includes(s.id)}
            onClick={() => toggle(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
    </>
  );
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className={`dialog shift-dialog${four ? ' ci4' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Lab check-in">
          <div className="panel-head">
            <h2>Lab check-in</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {!(four && repeat !== 'once' && newDay) && (
            <p className="muted small">
              Everyone gets a notification, and the app asks them when they open it until they answer.
              {repeat !== 'once' &&
                (four ? ' Times are New York time.' : ' On a schedule, it’s asked automatically at that time (New York time), unless there’s already a check-in that day.')}
            </p>
          )}
          <div className="fields">
            {questionField}
            {repeat === 'once' ? (
              dayField
            ) : (
              <>
                {daysField}
                {askAtField}
                {!four && skipFields}
              </>
            )}
            {!four && timesField}
            {whenField}
          </div>
          {four && (repeat !== 'once' || onTimes) && (
            <div className="ci-more">
              <button type="button" className="d4-more" aria-expanded={more} onClick={() => setMore(!more)}>
                More options <Icon name={more ? 'chevronUp' : 'chevronDown'} size={16} />
              </button>
              {more && (
                <>
                  {savedOn && scheduleLine}
                  <div className="fields">
                    {repeat !== 'once' && skipFields}
                    {timesField}
                  </div>
                </>
              )}
            </div>
          )}
          <div className="row gap">
            <span className="spacer" />
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            {repeat === 'once' ? (
              <button
                className="btn primary"
                disabled={!slots.length || !question.trim() || !date || !timesOk}
                onClick={async () => {
                  await saveTimes();
                  onDone({ date, question: question.trim(), slots });
                }}
              >
                Ask everyone
              </button>
            ) : (
              <button
                className="btn primary"
                disabled={!slots.length || !question.trim() || !(newDay || time) || (repeat === 'days' && !days.length) || !timesOk}
                onClick={async () => {
                  await saveTimes();
                  onSchedule(draft);
                }}
              >
                Save schedule
              </button>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// A required poll from #announcements, not voted on yet: blocks the app,
// like a lab check-in, until it's answered (or the poll is ended).
export function PollGate({ msg, rename, me, onVote, onAnswer, onSkip }) {
  const [picked, setPicked] = useState([]);
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState('');
  const written = msg.poll.kind === 'text';
  // A choice poll that also takes written answers: pick, write, or both.
  const both = !written && !!msg.poll.write;
  // ...where your own answer is one of your picks (shared/polls.js writeCounts).
  const ownPick = both && writeCounts(msg.poll);
  const own = ownPick && answer.trim() ? 1 : 0;
  const [busy, setBusy] = useState(false);
  const { poll } = msg;
  const bounds = pickBounds(poll, nameKey(rename(me || '')), rename);
  const rule = poll.pick?.mode;
  // Your picks follow the poll's rule: tapping past the limit does nothing but say so.
  const toggle = (id) => {
    if (picked.includes(id)) return setPicked(picked.filter((x) => x !== id));
    if (bounds.max === 1) return setPicked([id]);
    if (picked.length + own >= bounds.max) return setHint(bounds.min === bounds.max ? `You can pick ${bounds.max}. Unselect one to change.` : `You can pick up to ${bounds.max}`);
    setHint('');
    setPicked([...picked, id]);
  };
  const valid = checkPicks({ ...poll, closed: false }, picked, me || '', rename, { written: !!own }).ok;
  const ask = written
    ? 'Write your answer'
    : rule === 'upto'
      ? `Pick up to ${bounds.max}`
      : rule === 'exact'
        ? `Pick exactly ${bounds.max}`
        : bounds.max === 1
          ? 'Pick one'
          : 'Pick one or more';
  const nPicked = picked.length + own;
  const counter =
    bounds.min === bounds.max && bounds.max > 1
      ? `${nPicked} of ${bounds.max} picked`
      : bounds.max > 1 && nPicked
        ? `${nPicked} of ${bounds.max} picked`
        : '';
  return (
    <Overlay>
      <div className="checkin-gate" role="alertdialog" aria-labelledby="pollgate-title">
        <div className="gate-card checkin-card">
          <p className="gate-eyebrow">Poll</p>
          <h1 id="pollgate-title">{poll.question}</h1>
          <p className="muted">
            Poll from {firstName(rename(msg.by || ''))} in #announcements. {ask}
            {ownPick ? '. Writing your own counts as one of your picks. Answer' : both ? ', or write your own,' : ''} to keep going.
          </p>
          {written && (
            <AutoTextarea
              className="input"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Your answer"
              maxLength={1000}
              autoFocus={!isTouch}
            />
          )}
          <div className={`pollgate-options${poll.options.length > 7 ? ' scroll' : ''}`} hidden={written}>
            {poll.options.map((o) => {
              const on = picked.includes(o.id);
              const self = poll.selfVote === false && !!o.person && nameKey(rename(o.person)) === nameKey(rename(me || ''));
              return (
                <button
                  key={o.id}
                  className={`pollgate-opt${on ? ' on' : ''}`}
                  aria-pressed={on}
                  disabled={self}
                  onClick={() => toggle(o.id)}
                >
                  <span className="poll-check">{on ? '✓' : ''}</span>
                  {o.person && <Avatar name={o.person} size={28} decoration="" />}
                  {optionLabel(o, rename)}
                  {self && <span className="muted tiny"> (you)</span>}
                </button>
              );
            })}
          </div>
          {!written && (hint || counter) && (
            <p className="small poll-counter" role="status" aria-live="polite">
              {hint || counter}
            </p>
          )}
          {both && (
            <AutoTextarea
              className="input"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder={ownPick ? (!own && picked.length >= bounds.max ? 'Unpick one to write your own' : 'Write your own (counts as a pick)') : 'Or write your own answer'}
              disabled={ownPick && !own && picked.length >= bounds.max}
              maxLength={1000}
            />
          )}
          <button
            className="btn primary big-btn"
            disabled={(written ? !answer.trim() : !valid && !(both && !ownPick && answer.trim() && !picked.length)) || busy}
            onClick={async () => {
              setBusy(true);
              if (written) await onAnswer(answer);
              else if (ownPick) await onVote(picked, answer.trim());
              else {
                if (picked.length) await onVote(picked);
                if (both && answer.trim()) await onAnswer(answer.trim());
              }
              setBusy(false);
            }}
          >
            {busy ? 'Saving…' : written ? 'Send answer' : 'Vote'}
          </button>
          <p className="muted tiny">You can change your {written ? 'answer' : 'vote'} anytime in #announcements.</p>
          {onSkip && <PreviewSkip onSkip={onSkip} />}
        </div>
      </div>
    </Overlay>
  );
}
