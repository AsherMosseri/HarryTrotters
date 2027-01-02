import { useContext, useEffect, useRef, useState } from 'react';
import { Avatar, PlainName, usePeople } from '../common.jsx';
import robot from '../../assets/robot-dance.webp';
import { Icon } from './icons.jsx';
import { Quiet } from '../Waiting.jsx';
import { useHeard, useSure } from '../../data/heard.js';
import { STATUSES } from '../../config.js';
import { dueInfo } from '../../util.js';
import { daysBetween, milestoneProgress, parseDay, todayISO } from '../../milestones.js';
import { useLocalStorage } from '../../util.js';
import { teamDay } from '../../../functions/shared/coins.js';
import { confirmDialog } from '../Dialogs.jsx';
import { competitionOn } from '../../../functions/shared/matches.js';
import { compDates, daysUntil } from '../../competitions.js';
import PitScreen from './PitScreen.jsx';
import { hoursOf } from '../../../functions/shared/hours.js';
import { seasonStats } from '../../../functions/shared/stats.js';
import { useFlip } from '../../motion.js';
import CountUp from '../CountUp.jsx';
import { MascotCard } from '../Pet.jsx';
import { ShoutOuts } from '../Market.jsx';
import { ParkCardToday } from '../PetPark.jsx';
import { useMarket } from '../../market.js';
import { statusOf as eventStatus } from '../../../functions/shared/events.js';
import { useV4 } from '../../controls.js';
import { LabLogContext } from '../LabLog.jsx';
import { BingoCard, RecapRow } from '../Life.jsx';
import Readiness from './Readiness.jsx';
import PinnedChecklists from '../PinnedChecklists.jsx';
import { readiness } from '../../readiness.js';
import { mascotState } from '../../../functions/shared/pets.js';
import { LabCheckLine } from '../LabCheck.jsx';
import TodayV4 from './TodayV4.jsx';
import { compModeFar } from '../../../functions/shared/today.js';
import { isOverdue } from '../../../functions/shared/school.js';

// The first page, like a pit board: the countdown and the robot up top with a
// few plain lines on what needs you, then your tasks, what's due, who's at the
// lab, unread chat and the next milestone. With 4.0 it's TodayV4 instead
// (a countdown band, at most 3 one-tap cards, then one line per fact).
const statusOf = Object.fromEntries(STATUSES.map((s) => [s.id, s]));
const RANK = { blocked: 0, in_progress: 1, testing: 2, todo: 3, backlog: 4 };

const first = (name = '') => name.split(' ')[0];
// "Leonard", "Leonard and Grace", "Leonard and 2 others"
function namesLine(names) {
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]} and ${names.length - 1} others`;
}
const sinceLabel = (ms) => {
  const mins = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
};
const timeOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function TaskRow({ task, onOpen, showWho }) {
  const due = dueInfo(task.dueDate, task.status);
  const st = statusOf[task.status];
  return (
    <li data-flip={task.id}>
      <button className="t-row" onClick={() => onOpen(task.id)}>
        <span className={`t-mark s-${task.status}`} style={{ '--c': st?.color }} title={st?.label} aria-label={st?.label} />
        <span className="t-main">
          <span className="t-title">{task.title || 'Untitled'}</span>
          <span className="t-sub">
            {[st?.short || st?.label, task.subteam, task.status === 'blocked' && task.blockedReason].filter(Boolean).join(' · ')}
          </span>
        </span>
        {showWho && task.assignees?.length > 0 && (
          <span className="t-who">
            {task.assignees.slice(0, 2).map((n) => (
              <Avatar key={n} name={n} size={22} />
            ))}
          </span>
        )}
        {due && <span className={`t-due mono ${due.tone}`}>{due.label}</span>}
      </button>
    </li>
  );
}

export default function Today({
  actor,
  tasks,
  milestones,
  // The next competition (functions/shared/competitions.js), or null when
  // none is coming up; compDay is the team's day it goes by.
  competition = null,
  compDay,
  onCompetitions,
  settings = {},
  matches = [],
  batteries = [],
  checklists = [],
  pinned = [],
  roster = [],
  joinRequests = [],
  chanWaiting = 0,
  onChannelRequests,
  api,
  shifts,
  runs = [],
  predictions = [],
  myShift,
  convs,
  unread,
  chat,
  on,
  onOpenTask,
  onOpenConv,
  onPage,
  onNewTask,
  onShowTasks,
  onShowParts,
  parts = [],
  onStartShift,
  onOpenShift,
  // The lab location check for your running shift (LabCheck.jsx), when it's on.
  labCheck = null,
  onPerson,
  onEditProfile,
  disputes = 0,
  onDisputes,
  extraLines = [],
  // Your coins, for Pet City's food shop (the server checks the real number).
  balance,
  // Today's goals (Goals.jsx), when goals and coins are on.
  goals = null,
  // 4.0: open the practice match timer (the pit screen's button), and how
  // many judge interview practice runs there are (null: not shown).
  onTimer = null,
  interviewRuns = null,
  // 4.0: what needs you now, { checkin, checkinAnswered, lablog, plan, wrapped } (the
  // cards from NeedsNow.jsx and TaskList.jsx), and how many of today's goals
  // are done ({ done, total }, for the Goals row).
  needs = null,
  goalsCount = null,
  // 4.0: the Goals tile opens your goals (in Jackson coins).
  onGoals = null,
}) {
  const people = usePeople();
  const four = useV4();
  const today = todayISO();
  // Competition mode (on a competition's days, team time, or switched on by
  // team management) turns this page into the pit screen. Anyone can step
  // back to the usual page on their own device for the rest of the day.
  const compOn = competitionOn(settings.compMode, teamDay(Date.now()), competition, settings.compModeAt);
  const [usualOn, setUsualOn] = useLocalStorage('pit-usual-day', '');
  const usual = usualOn === teamDay(Date.now());
  // 4.0: Competition mode on Today only opens the page, for the person who tapped it. Turning it
  // on for the team is its own button in there, and asks first. (It used to turn it on at once,
  // and replace what was picked in Competition setup.)
  const [peek, setPeek] = useState(false);
  const peeking = peek && four && !compOn;
  useEffect(() => {
    if (compOn) setPeek(false); // on for the team now: there's nothing of your own to go back to
  }, [compOn]);
  const turnOn =
    four && actor.admin && api
      ? async () => {
          const yes = await confirmDialog({
            title: 'Turn on competition mode for the team?',
            body: 'Everyone’s Today turns into the competition page for a day. Then it goes back by itself.',
            okLabel: 'Turn on for a day',
          });
          if (!yes) return;
          api.saveSettings({ compMode: 'on', compModeAt: Date.now() });
          setUsualOn('');
          setPeek(false);
        }
      : null;
  if ((compOn && !usual) || peeking)
    return (
      <PitScreen
        actor={actor}
        settings={settings}
        matches={matches}
        batteries={batteries}
        checklists={checklists}
        pinned={pinned}
        roster={roster}
        competition={competition}
        api={api}
        predictions={predictions}
        onPerson={onPerson}
        onTimer={onTimer}
        onScout={four && onPage ? () => onPage('scout', 'match') : null}
        onUsual={() => (peeking ? setPeek(false) : setUsualOn(teamDay(Date.now())))}
        peek={peeking}
        onTurnOn={turnOn}
      />
    );
  // Big only when the event is close: weeks away it's a small button
  // (shared/today.js compModeFar).
  const compFar = compModeFar(competition ? daysUntil(competition, compDay || teamDay(Date.now())) : null);
  const pitButton = compOn ? (
    <button className="pit-btn on" onClick={() => setUsualOn('')}>
      <Icon name="trophy" size={16} /> Pit screen
    </button>
  ) : actor.admin && api ? (
    <button className={`pit-btn on${compFar ? ' far' : ''}`} onClick={() => (four ? setPeek(true) : api.saveSettings({ compMode: 'on', compModeAt: Date.now() }))}>
      <Icon name="trophy" size={compFar ? 14 : 16} /> Competition mode
    </button>
  ) : null;
  // 4.0: the one-glance Today (TodayV4.jsx). Without 4.0, Today as before.
  if (four)
    return (
      <TodayV4
        {...{ actor, tasks, milestones, competition, compDay: compDay || teamDay(Date.now()), onCompetitions, shifts, runs, myShift, convs, unread, on, onOpenTask, onOpenConv, onPage, roster, joinRequests, chanWaiting, onChannelRequests }}
        {...{ settings, checklists, parts, onShowTasks, onShowParts, pinned, matches }}
        {...{ labCheck, onPerson, onEditProfile, people, today, api, disputes, onDisputes, extraLines, balance, goals, goalsCount, interviewRuns, needs, pitButton, batteries, onGoals }}
      />
    );
  return (
    <UsualToday
      {...{ actor, tasks, milestones, competition, compDay: compDay || teamDay(Date.now()), onCompetitions, shifts, runs, myShift, convs, unread, chat, on, onOpenTask, onOpenConv, onPage, onNewTask, roster, joinRequests, chanWaiting, onChannelRequests }}
      {...{ settings, checklists, parts, onShowTasks, onShowParts, pinned, matches }}
      {...{ onStartShift, onOpenShift, labCheck, onPerson, onEditProfile, people, today, api, disputes, onDisputes, extraLines, balance, interviewRuns, pitButton }}
    />
  );
}

function UsualToday({
  actor,
  tasks,
  milestones,
  competition,
  compDay,
  onCompetitions,
  settings = {},
  checklists = [],
  pinned = [],
  matches = [],
  parts = [],
  onShowTasks,
  onShowParts,
  shifts,
  runs = [],
  myShift,
  convs,
  unread,
  chat,
  on,
  onOpenTask,
  onOpenConv,
  onPage,
  onNewTask,
  onStartShift,
  onOpenShift,
  labCheck,
  onPerson,
  onEditProfile,
  people,
  today,
  api,
  pitButton,
  roster = [],
  joinRequests = [],
  chanWaiting = 0, // team management: channel requests waiting
  onChannelRequests,
  disputes = 0,
  onDisputes,
  // More lines from elsewhere: loans (Loans.jsx loanLines), { tone, text, go }.
  extraLines = [],
  balance,
  interviewRuns = null,
}) {
  const lab = useContext(LabLogContext);
  const market = useMarket();
  const all = tasks || [];
  // Today as it was before 4.0 (4.0 has TodayV4.jsx): the park up top during
  // a team event, Next up in the band, unread for any chat, and At the lab
  // even when nobody's there.
  const eventOn = !!market?.events.some((e) => ['live', 'upcoming'].includes(eventStatus(e, market.now)));
  // The pet park (with a team event's meter, when one is on): first of the
  // fun things, after what needs you. Open goes to Market, Pets.
  const openPark = on.includes('market')
    ? () => {
        try {
          localStorage.setItem('market-shelf', JSON.stringify('pets'));
        } catch {
          /* storage unavailable */
        }
        onPage('market');
      }
    : null;
  const park = <ParkCardToday onOpen={openPark} actor={actor} balance={balance} />;
  // Rows ease in and out and slide into place as tasks change (Moving things).
  const gridRef = useRef(null);
  useFlip(gridRef, tasks);
  const mine = all
    .filter((t) => t.status !== 'done' && (t.assignees || []).includes(actor.name))
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9));
  const overdue = mine.filter((t) => isOverdue(t.dueDate, today)).length;
  const soon = all
    .filter((t) => t.status !== 'done' && t.dueDate && daysBetween(today, t.dueDate) >= 0 && daysBetween(today, t.dueDate) <= 7 && !(t.assignees || []).includes(actor.name))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 6);
  const atLab = shifts.filter((s) => !s.end && s.person).sort((a, b) => a.start - b.start);
  const waiting = [...convs.channels, ...convs.dms]
    .filter((c) => unread[c.key]?.count > 0 && !unread[c.key].muted)
    .map((c) => ({ c, last: (chat[c.key] || []).filter((m) => !m.deleted).at(-1), u: unread[c.key] }))
    .slice(0, 5);
  const nextMs = milestones.filter((m) => !m.done && m.end && m.end >= today).sort((a, b) => a.end.localeCompare(b.end))[0];
  const msProgress = nextMs ? milestoneProgress(nextMs, all) : null;
  // Days to the next competition (0 while it's on), -1 with none coming up.
  const left = competition ? daysUntil(competition, compDay) : -1;
  // "Before the event": from now until the next competition starts (D4).
  const ready = readiness({ tasks: all, parts, checklists, runs, goal: settings.runGoal, today, eventDate: competition?.start || '', interviewRuns });
  const showReady = ready.show && tasks != null && !ready.ready;

  // What's really known so far (data/heard.js): nothing here says "none"
  // before the server has answered.
  const tasksSure = useSure('Tasks');
  const shiftsSure = useSure('?Shifts');
  const runsSure = useSure('?Runs');
  const photoSure = useSure('?Profiles');
  const readySure = useSure(['Tasks', '?Parts', '?Checklists', '?Runs']);
  const weekSure = useSure(['Tasks', '?Shifts', '?Runs']);
  const robotIn = useHeard(['?Shifts', 'Tasks', '?LabLogs']);

  // The board's lines: short notes in plain words, each one tappable.
  const firstOverdue = mine.find((t) => isOverdue(t.dueDate, today));
  const others = atLab.filter((s) => s.person !== actor.name).map((s) => first(s.person));
  const unreadCount = waiting.reduce((n, w) => n + (w.u.count || 0), 0);
  const lines = [
    // Team management: new names waiting to be let in (Roster).
    actor.admin &&
      joinRequests.length > 0 && {
        tone: 'warn',
        text: joinRequests.length === 1 ? `${joinRequests[0].name} wants to join the team` : `${joinRequests.length} new people want to join the team`,
        go: () => onPage('team'),
      },
    // Team management: someone asked for a channel.
    actor.admin &&
      chanWaiting > 0 && {
        tone: 'warn',
        text: chanWaiting === 1 ? 'A channel request is waiting' : `${chanWaiting} channel requests are waiting`,
        go: onChannelRequests,
      },
    // The owner only (Asher; Workspace passes 0 to everyone else): casino
    // results someone reported (Casino reports).
    actor.admin &&
      disputes > 0 && {
        tone: 'warn',
        text: disputes === 1 ? 'A casino result was reported' : `${disputes} casino results were reported`,
        go: onDisputes,
      },
    ...extraLines,
    // Team management: photos of real pets waiting for a yes or no (Market, Pets).
    actor.admin &&
      openPark &&
      market?.photos?.waiting.length > 0 && {
        tone: 'warn',
        text: `${market.photos.waiting.length} pet photo${market.photos.waiting.length === 1 ? '' : 's'} waiting for you`,
        go: openPark,
      },
    // Overdue only: "Your tasks" sits right under the band with the rest, so
    // a "Next up" line here would say the same thing twice.
    on.includes('tasks') &&
      overdue > 0 &&
      (overdue === 1
        ? { tone: 'bad', text: `${firstOverdue.title || 'A task'} is overdue`, go: () => onOpenTask(firstOverdue.id) }
        : { tone: 'bad', text: `${overdue} of your tasks are overdue`, go: () => onOpenTask(firstOverdue.id) }),
    on.includes('tasks') &&
      overdue === 0 &&
      (mine.length || tasksSure) &&
      (mine.length
        ? { tone: 'warn', text: `Next up: ${mine[0].title || 'Untitled'}`, go: () => onOpenTask(mine[0].id) }
        : { tone: 'calm', text: 'Nothing on your plate', go: () => onPage('tasks') }),
    on.includes('shifts') && (atLab.length > 0 || shiftsSure) && {
      tone: atLab.length ? 'good' : 'calm',
      text: others.length
        ? `${namesLine(others)} ${others.length === 1 ? 'is' : 'are'} at the lab${myShift ? ' with you' : ''}`
        : myShift
          ? 'Just you at the lab'
          : 'Nobody’s at the lab',
      go: () => onPage('shifts'),
    },
    // Unread: only when someone mentioned you (the Unread list below has the rest).
    on.includes('chat') &&
      unreadCount > 0 && {
        tone: waiting.some((w) => w.u.mentions) ? 'warn' : 'calm',
        text: `${unreadCount} unread in ${waiting.length === 1 ? (waiting[0].c.kind === 'dm' ? first(waiting[0].c.short) + '’s DM' : `#${waiting[0].c.name}`) : `${waiting.length} chats`}`,
        go: () => onOpenConv(waiting[0].c.key),
      },
    // Team management, with nothing on the calendar: a nudge to add the next one.
    actor.admin &&
      !competition &&
      onCompetitions && { tone: 'calm', text: 'Add the next competition', go: onCompetitions },
    // Nothing left before the event (the card hides itself).
    ready.show &&
      tasks != null &&
      readySure &&
      ready.ready && { tone: 'good', text: 'Ready. Nothing left before the event.', go: () => onPage('tasks') },
  ].filter(Boolean);
  // Today's sections.
  const unreadSec = on.includes('chat') && waiting.length > 0 && (
    <section className="today-sec">
      <div className="sec-head">
        <h2>Unread</h2>
      </div>
      <ul className="c-list">
        {waiting.map(({ c, last, u }) => (
          <li key={c.key}>
            <button className="c-row" onClick={() => onOpenConv(c.key)}>
              <span className="c-name">
                {c.kind === 'dm' ? c.short : `#${c.name}`}
                <span className={`c-count${u.mentions ? ' strong' : ''}`}>{u.count}</span>
              </span>
              {last && (
                <span className="c-last">
                  {/* A one-on-one message doesn't need the sender's name again. */}
                  {!(c.kind === 'dm' && c.people.length === 2) && <b>{last.by?.split(' ')[0]} </b>}
                  {last.text || (last.gif ? 'sent a GIF' : last.photo ? 'sent a photo' : '')}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  const soonSec = on.includes('tasks') && soon.length > 0 && (
    <section className="today-sec">
      <div className="sec-head">
        <h2>Due this week</h2>
      </div>
      <ul className="t-list">
        {soon.map((t) => (
          <TaskRow key={t.id} task={t} onOpen={onOpenTask} showWho />
        ))}
      </ul>
    </section>
  );
  const msSec = on.includes('milestones') && nextMs && (
    <section className="today-sec">
      <div className="sec-head">
        <h2>Next milestone</h2>
        <button className="text-btn" onClick={() => onPage('milestones')}>
          All
        </button>
      </div>
      <button className="ms-row" onClick={() => onPage('milestones')}>
        <span className="ms-title">{nextMs.title}</span>
        <span className="ms-sub">
          {[
            nextMs.subteam,
            `ends ${parseDay(nextMs.end).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
            msProgress.total > 0 && `${msProgress.done} of ${msProgress.total} tasks done`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {msProgress.total > 0 && (
          <span className="ms-bar">
            <span style={{ width: `${Math.round(msProgress.pct * 100)}%` }} />
          </span>
        )}
      </button>
    </section>
  );
  // Who's at the lab.
  const atLabSec = on.includes('shifts') && (
    <section className="today-sec">
      <div className="sec-head">
        <h2>At the lab</h2>
        <button className="text-btn" onClick={() => onPage('shifts')}>
          Shifts
        </button>
      </div>
      {atLab.length ? (
        <ul className="p-list">
          {atLab.map((s) => (
            <li key={s.id}>
              <button className="p-row" onClick={() => onPerson(s.person)}>
                <Avatar name={s.person} size={26} showOnline />
                <span className="grow">
                  <PlainName name={s.person} />
                </span>
                <span className="p-since mono">{timeOf(s.start)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="today-empty">{shiftsSure ? 'Nobody’s clocked in.' : <Quiet />}</p>
      )}
    </section>
  );
  const noPhoto = people && !people.photoOf(actor.name);
  // The team's week, small, under the board (the full strip is on Shifts).
  const stats = seasonStats({ shifts, tasks: all, runs });
  const weekHours = hoursOf(stats.hours.week);
  // Lab bingo asks the server again when something that could fill a square
  // happens here (a shift ends, a task gets done, a run is logged).
  const bingoSig = `${shifts.filter((s) => s.person === actor.name && s.end).length}-${all.filter((t) => t.status === 'done').length}-${runs.length}`;
  const lastHours = Math.round(hoursOf(stats.hours.last) * 10) / 10;
  // Held against last week up to the same weekday and time, not all of it.
  const hourDiff = Math.round((weekHours - hoursOf(stats.hours.soFar)) * 10) / 10;
  const quietWeek = weekHours === 0 && !stats.tasks.week && !stats.runs.week;
  // The robot in the band shows the team robot's mood (Team robot card).
  const mood = mascotState({ shifts, tasks: all, logs: lab?.logs || [], roster }).mood;

  return (
    <main className="content today">
      <header className="pit" data-tour="today-band">
        <div className="pit-main">
          <p className="pit-date">
            {parseDay(today).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
            <span> · {first(actor.name)}</span>
          </p>
          {left >= 0 ? (
            // Tap for every competition this season.
            <button className="pit-count pit-count-btn" onClick={onCompetitions} disabled={!onCompetitions} aria-label={`${left === 0 ? `${competition.name} is on` : `${left} ${left === 1 ? 'day' : 'days'} to ${competition.name}`}. All competitions`}>
              <CountUp className="pit-num" value={left} />
              <span className="pit-num-label">
                {left === 0 ? `${competition.name} is ${competition.end && compDay > competition.start ? 'on' : 'today'}` : `${left === 1 ? 'day' : 'days'} to ${competition.name}`}
                <small>{compDates(competition)}</small>
              </span>
            </button>
          ) : (
            <h1 className="pit-title">Harry Trotters</h1>
          )}
          <ul className="pit-lines" data-tour="today-needs">
            {lines.map((l) => (
              <li key={l.text}>
                <button className={`pit-line ${l.tone}`} onClick={l.go}>
                  <span className="pit-dot" aria-hidden="true" />
                  {l.text}
                </button>
              </li>
            ))}
          </ul>
          {(on.includes('shifts') || pitButton) && (
            <div className="pit-actions">
              {!on.includes('shifts') ? null : myShift ? (
                <button className="pit-btn on" onClick={onOpenShift}>
                  <Icon name="shifts" size={16} /> On shift <span className="mono">{sinceLabel(myShift.start)}</span>
                </button>
              ) : (
                <button className="pit-btn" onClick={() => onStartShift()}>
                  <Icon name="shifts" size={16} /> Start a shift
                </button>
              )}
              {pitButton}
            </div>
          )}
          {on.includes('shifts') && myShift && labCheck && (
            <div className="pit-labcheck">
              <LabCheckLine {...labCheck} compact />
            </div>
          )}
          {on.includes('shifts') && quietWeek && !weekSure && (
            <span className="pit-quiet">
              <Quiet />
            </span>
          )}
          {on.includes('shifts') && quietWeek && weekSure && (
            <button className="pit-quiet" onClick={() => onPage('shifts')}>
              Quiet week so far: no lab hours, tasks done or practice runs yet.
              {lastHours > 0 && <> Last week the team put in <span className="mono">{lastHours}</span> h.</>}
            </button>
          )}
          {on.includes('shifts') && !quietWeek && (
            <button className="pit-stats" onClick={() => onPage('shifts')} title="Team this week, against the same time last week">
              <span className="ps-item">
                <span className="ps-label">Team this week</span>
                <span className="ps-val">
                  {weekHours ? <b className="mono nowrap">{weekHours.toFixed(1)} h</b> : shiftsSure ? <span className="ps-none">None yet</span> : <Quiet />}
                  {hourDiff !== 0 && shiftsSure && (
                    <span className={hourDiff > 0 ? 'ss-up' : 'ss-down'}>
                      {/* One line, even on the narrowest phones (there the words are only read out). */}
                      <span className="mono">
                        {hourDiff > 0 ? '+' : '−'}
                        {Math.abs(hourDiff)}&nbsp;h
                      </span>
                      <span className="ps-vs"> vs last week</span>
                    </span>
                  )}
                </span>
              </span>
              <span className="ps-item">
                <span className="ps-label">{stats.tasks.week === 1 ? 'Task done' : 'Tasks done'}</span>
                <span className="ps-val">{stats.tasks.week ? <b className="mono">{stats.tasks.week}</b> : tasksSure ? <span className="ps-none">None yet</span> : <Quiet />}</span>
              </span>
              <span className="ps-item">
                <span className="ps-label">{stats.runs.week === 1 ? 'Practice run' : 'Practice runs'}</span>
                <span className="ps-val">{stats.runs.week ? <b className="mono">{stats.runs.week}</b> : runsSure ? <span className="ps-none">None yet</span> : <Quiet />}</span>
              </span>
            </button>
          )}
        </div>
        <img className={`pit-robot m-${mood}`} src={robot} alt="" aria-hidden="true" />
      </header>

      <ShoutOuts actor={actor} />

      {noPhoto && photoSure && (
        <button className="photo-nudge" onClick={onEditProfile}>
          <Avatar name={actor.name} size={32} />
          <span className="grow">
            <b>Add your photo.</b> Right now your initials stand in for your face everywhere.
          </span>
          <span className="photo-nudge-go">Add photo</span>
        </button>
      )}

      <div className="today-grid" ref={gridRef}>
        <div className="today-col">
          {eventOn && park}
          {showReady && (
            <Readiness
              r={ready}
              on={on}
              eventDate={competition.start}
              isManager={!!actor.admin}
              api={api}
              onShowTasks={onShowTasks}
              onShowParts={onShowParts}
              onPage={onPage}
              onOpenTask={onOpenTask}
            />
          )}
          {on.includes('checklists') && <PinnedChecklists pinned={pinned} checklists={checklists} matches={matches} settings={settings} api={api} onPage={onPage} />}
          {on.includes('tasks') && (
            <section className="today-sec">
              <div className="sec-head">
                <h2>Your tasks</h2>
                <button className="text-btn" onClick={onNewTask}>
                  <Icon name="plus" size={16} /> New task
                </button>
              </div>
              {mine.length ? (
                <ul className="t-list">
                  {mine.slice(0, 8).map((t) => (
                    <TaskRow key={t.id} task={t} onOpen={onOpenTask} />
                  ))}
                </ul>
              ) : !tasksSure ? (
                <p className="today-empty">
                  <Quiet lines={2} />
                </p>
              ) : (
                <p className="today-empty">
                  Nothing on your plate.{' '}
                  <button className="text-btn inline" onClick={() => onPage('tasks')}>
                    Find something on the board
                  </button>
                </p>
              )}
              {mine.length > 8 && (
                <button className="text-btn more" onClick={() => onPage('tasks')}>
                  {mine.length - 8} more
                </button>
              )}
            </section>
          )}
          {soonSec}
        </div>

        <div className="today-col side">
          <MascotCard known={robotIn} shifts={shifts} tasks={all} logs={lab?.logs || []} roster={roster} />
          {!eventOn && park}
          {api && <BingoCard actor={actor} api={api} sig={bingoSig} />}
          {api && actor.admin && <RecapRow api={api} />}
          {atLabSec}
          {unreadSec}
          {msSec}
        </div>
      </div>
    </main>
  );
}
