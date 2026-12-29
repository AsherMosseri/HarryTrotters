import { WEEKLY_GOALS, dailyGoals, goalRows } from '../../functions/shared/goals.js';
import { useSure } from '../data/heard.js';
import { Quiet } from './Waiting.jsx';
import { nameKey } from '../../functions/shared/team.js';
import { examWeek, isExamDay, isTeamDay, teamDaysInWeek } from '../../functions/shared/school.js';
import { CoinNum } from './CoinNum.jsx';

// Daily and weekly goals (functions/shared/goals.js): three for today, two
// for the week, each paid once by the server when it sees the real thing
// (a task someone gave you done, lab time). docs: { day, week } goals docs.

// How many of today's goals are done: { done, total } (4.0's Today row).
export function goalsToday(name, day, docs) {
  const daily = goalRows(dailyGoals(nameKey(name), day), docs?.day);
  return { done: daily.filter((g) => g.done).length, total: daily.length };
}

export function GoalsCard({ name, day, docs, compact = false, onOpen }) {
  const known = useSure('?Goals'); // until then, how far you are isn't known
  const daily = goalRows(dailyGoals(nameKey(name), day), docs?.day);
  const weekly = goalRows(WEEKLY_GOALS, docs?.week);
  const doneToday = daily.filter((g) => g.done).length;
  const row = (g) => (
    <li key={g.id} className={`gl-row${g.done ? ' done' : ''}`}>
      <span className="gl-check" aria-hidden="true">
        {g.done ? '✓' : ''}
      </span>
      <span className="gl-text">
        <span>{g.text}</span>
        {!g.done && g.left && <span className="muted tiny">{g.left}</span>}
        {!g.done && (
          <span className="gl-bar" aria-hidden="true">
            <span style={{ width: `${Math.round(g.part * 100)}%` }} />
          </span>
        )}
      </span>
      <span className={`gl-coins${g.done ? ' paid' : ''}`}>
        +<CoinNum n={g.coins} />
      </span>
    </li>
  );
  return (
    <section className={`today-sec gl-card${compact ? ' compact' : ''}`} aria-label="Goals" data-tour="goals">
      <div className="sec-head">
        <h2>Today’s goals</h2>
        <span className="muted tiny">
          {known ? `${doneToday} of ${daily.length} done` : <Quiet />}
        </span>
        {onOpen && (
          <button className="link-btn small gl-open" onClick={onOpen}>
            Coins
          </button>
        )}
      </div>
      <ul className="gl-list">{daily.map(row)}</ul>
      {!compact && (
        <>
          <h3 className="gl-sub muted tiny">{teamDaysInWeek(day) ? 'This week' : examWeek(day) ? 'This week (exams)' : 'This week (no school)'}</h3>
          <ul className="gl-list">{weekly.map(row)}</ul>
        </>
      )}
      {/* Goals pay the same any day; on a day off nothing is expected (shared/school.js). */}
      <p className="muted tiny gl-note">
        {isTeamDay(day) ? '' : `${isExamDay(day) ? 'Exam week' : 'No school today'}, so nothing’s expected. Goals still pay if you finish them. `}
        Paid when the app sees it: tasks someone gave you, marked done, and time at the lab. New goals every morning.
      </p>
    </section>
  );
}
