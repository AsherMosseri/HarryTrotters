import { useState } from 'react';
import { Icon } from './shell/icons.jsx';
import { Quiet } from './Waiting.jsx';
import { robotFact } from '../../functions/shared/today.js';

// 4.0's team robot on Today (functions/shared/pets.js mascotState): a
// friendly robot drawing that shows its mood on its face, its charge on the
// battery on its chest, and arms up when it's happy. On a school break it
// sleeps. Under it, one line and the one thing that would help most; the
// numbers fold open on request.

const COLOR = { happy: '#22c55e', ok: '#f59e0b', sad: '#ef4444', rest: '#60a5fa' };
const LABEL = { hours: 'Lab hours', tasks: 'Tasks done', logs: 'Lab logs', streaks: 'On a streak' };

export function RobotArt({ mood = 'ok', energy = 0, onBreak = false, size = 76 }) {
  const face = onBreak ? 'rest' : mood;
  const color = COLOR[face] || COLOR.ok;
  const fill = Math.max(1.5, (19 * Math.min(100, Math.max(0, energy))) / 100);
  const eye = '#67e8f9';
  return (
    <svg className={`robot-art r-${face}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {/* antenna */}
      <line x1="50" y1="11" x2="50" y2="21" stroke="#475569" strokeWidth="3" strokeLinecap="round" />
      <circle className="robot-light" cx="50" cy="9" r="4.5" fill={color} />
      {/* arms: up when happy */}
      <g className="robot-arms" stroke="#475569" strokeWidth="5" strokeLinecap="round" fill="none">
        {face === 'happy' ? (
          <>
            <path d="M27 72 L16 60" />
            <path d="M73 72 L84 60" />
          </>
        ) : (
          <>
            <path d="M27 72 L18 86" />
            <path d="M73 72 L82 86" />
          </>
        )}
      </g>
      <g className="robot-body">
        {/* ears */}
        <rect x="13" y="35" width="8" height="14" rx="3" fill="#94a3b8" />
        <rect x="79" y="35" width="8" height="14" rx="3" fill="#94a3b8" />
        {/* head */}
        <rect x="19" y="21" width="62" height="42" rx="13" fill="#dbe4ee" stroke="#475569" strokeWidth="2.5" />
        <rect x="27" y="28" width="46" height="27" rx="8" fill="#1e293b" />
        {/* eyes */}
        {face === 'happy' && (
          <g stroke={eye} strokeWidth="3.2" strokeLinecap="round" fill="none">
            <path d="M36 42 q5 -6 10 0" />
            <path d="M54 42 q5 -6 10 0" />
          </g>
        )}
        {face === 'ok' && (
          <g fill={eye}>
            <circle cx="41" cy="39.5" r="3.6" />
            <circle cx="59" cy="39.5" r="3.6" />
          </g>
        )}
        {face === 'sad' && (
          <g>
            <g fill={eye}>
              <circle cx="41" cy="41" r="3.1" />
              <circle cx="59" cy="41" r="3.1" />
            </g>
            <g stroke={eye} strokeWidth="2.2" strokeLinecap="round">
              <path d="M36 37.5 l8 -2.5" />
              <path d="M64 37.5 l-8 -2.5" />
            </g>
          </g>
        )}
        {face === 'rest' && (
          <g stroke={eye} strokeWidth="3" strokeLinecap="round" fill="none">
            <path d="M36 40 q5 4 10 0" />
            <path d="M54 40 q5 4 10 0" />
          </g>
        )}
        {/* mouth */}
        <g stroke={eye} strokeWidth="2.6" strokeLinecap="round" fill="none">
          {face === 'happy' && <path d="M43 47 q7 5.5 14 0" />}
          {face === 'ok' && <path d="M44 48.5 q6 2.5 12 0" />}
          {face === 'sad' && <path d="M44 50.5 q6 -4 12 0" />}
          {face === 'rest' && <path d="M47 49 h6" />}
        </g>
        {/* neck and body */}
        <rect x="44" y="62" width="12" height="5" fill="#94a3b8" />
        <rect x="26" y="66" width="48" height="28" rx="9" fill="#dbe4ee" stroke="#475569" strokeWidth="2.5" />
        {/* the battery on its chest: its charge */}
        <rect x="38" y="73" width="22" height="13" rx="2.5" fill="#f8fafc" stroke="#475569" strokeWidth="2" />
        <rect x="60" y="76.5" width="3" height="6" rx="1" fill="#475569" />
        <rect x="39.5" y="74.5" width={fill} height="10" rx="1.2" fill={color} />
      </g>
      {face === 'rest' && (
        <g className="robot-z" fill="#60a5fa" fontFamily="system-ui, -apple-system, sans-serif" fontWeight="800">
          <text x="80" y="20" fontSize="13">z</text>
          <text x="89" y="11" fontSize="9">z</text>
        </g>
      )}
    </svg>
  );
}

// "Running fine. A little more would help." and friends.
export function robotLine(m) {
  if (m.exams) return 'Exam week. Resting until school’s back to normal.';
  if (m.onBreak) return 'On break. Resting until school starts again.';
  if (m.mood === 'happy') return 'Fully charged. The team’s been busy.';
  if (m.mood === 'ok') return 'Running fine. A little more would help.';
  return 'Low battery. It misses the team.';
}

// The team robot box in Today's side column. m: mascotState(...).
// known: false until the hours, tasks and logs it's made of are in.
export function TeamRobotCard({ m, known = true }) {
  const [open, setOpen] = useState(false);
  const face = m.onBreak ? 'rest' : m.mood;
  if (!known)
    return (
      <section className="robot-card r-ok" aria-label="Team robot">
        <div className="robot-main">
          <RobotArt mood="ok" energy={0} onBreak={false} />
          <div className="robot-text">
            <b>Team robot</b>
            <Quiet lines={2} />
          </div>
        </div>
      </section>
    );
  return (
    <section className={`robot-card r-${face}`} aria-label="Team robot">
      <div className="robot-main">
        <RobotArt mood={m.mood} energy={m.energy} onBreak={m.onBreak} />
        <div className="robot-text">
          <b>Team robot</b>
          <span className="robot-fact">{robotFact(m)}</span>
          <span className="robot-battery" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.max(0.03, m.energy / 100)})` }} />
          </span>
          <small className="robot-hint">{m.exams ? 'Keeps its charge until exams are over.' : m.onBreak ? 'Keeps its charge until school’s back.' : m.tips[0] ? `Would help: ${m.tips[0]}` : 'Nothing it needs right now.'}</small>
        </div>
      </div>
      <button type="button" className="text-btn robot-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide details' : 'How it’s doing'}
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={15} />
      </button>
      {open && (
        <div className="robot-details">
          <p className="robot-line">{robotLine(m)}</p>
          <ul className="robot-parts">
            {m.parts.map((p) => (
              <li key={p.key} className={p.pct >= 1 ? 'done' : ''}>
                <span>{LABEL[p.key]}</span>
                <span className="mono">
                  {p.key === 'hours' ? `${p.have.toFixed(1)} h` : p.have}
                  {p.pct >= 1 ? ' ✓' : <span className="robot-of">/{p.goal}{p.key === 'hours' ? ' h' : ''}</span>}
                </span>
              </li>
            ))}
          </ul>
          <small className="robot-note">{m.schoolDays ? `From the last ${m.schoolDays === 1 ? 'school day' : `${m.schoolDays} school days`}. Weekends, breaks and exam weeks don’t count against it.` : 'From the last 7 days.'}</small>
          {m.tips.length > 1 && (
            <ul className="robot-tips">
              {m.tips.slice(1).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
