import { Fragment, useContext, useState } from 'react';
import { Avatar } from '../common.jsx';
import { Icon } from './icons.jsx';
import CountUp from '../CountUp.jsx';
import { compDates, daysUntil } from '../../competitions.js';
import { parseDay } from '../../milestones.js';
import { hoursOf } from '../../../functions/shared/hours.js';
import { seasonStats } from '../../../functions/shared/stats.js';
import { mascotState } from '../../../functions/shared/pets.js';
import { readiness } from '../../readiness.js';
import { useMarket } from '../../market.js';
import { LabLogContext } from '../LabLog.jsx';
import { TeamRobotCard } from '../TeamRobot.jsx';
import { ShoutOuts } from '../Market.jsx';
import { ParkCardToday } from '../PetPark.jsx';
import { BingoCard, RecapRow } from '../Life.jsx';
import { LabCheckLine } from '../LabCheck.jsx';
import PinnedChecklists from '../PinnedChecklists.jsx';
import { DoneThisWeek, QuickAdd, TaskRow, doneThisWeek, useTaskKit } from '../TaskList.jsx';
import Readiness from './Readiness.jsx';
import { FoldRow, Tile, TodayRow } from './TodayRow.jsx';
import { CaughtUp, PetFace } from './CaughtUp.jsx';
import { Quiet, useSureOnce } from '../Waiting.jsx';
import { useHeard, useSure } from '../../data/heard.js';
import * as F from '../../../functions/shared/today.js';
import { isOverdue } from '../../../functions/shared/school.js';
import { seasonYear } from '../../../functions/shared/winter.js';
import { useWinter } from '../../winter.js';
import SeasonScene, { sceneVars } from '../winter/Scenes.jsx';
import Snowfall from '../winter/Snowfall.jsx';
import NewYearLine from '../winter/NewYear.jsx';

// 4.0's one-glance Today (functions/shared/today.js has the logic): a small
// countdown band, "Needs you now" (at most 3 big one-tap cards: the lab
// check-in, the lab log after a shift, an overdue or due-today task with its
// circle, a mention, team management's approvals or Monday plan) with the
// quick-add line under them, then tiles (boxes): At a glance under the
// cards, and beside them the team robot and the smaller boxes (at the lab,
// done this week, the recap, your photo). A card that doesn't fit in the 3
// becomes a row, so nothing is lost. People
// without 4.0 get the Today from before (Today.jsx UsualToday).

const first = (name = '') => String(name).split(' ')[0];
// The pet tile's one word or two: what it needs, else how it feels.
const moodWord = (st) => (st.needs?.length ? st.needs.slice(0, 2).join(' and ').replace(/^./, (c) => c.toUpperCase()) : st.mood === 'happy' ? 'Happy' : st.mood === 'ok' ? 'Doing OK' : 'Sad');

function TaskCard({ task, overdue, dueToday, today, onOpen }) {
  // Past its day but not overdue yet: school's out (shared/school.js isOverdue).
  const late = isOverdue(task.dueDate, today);
  const past = !late && task.dueDate < today;
  const others = overdue + dueToday - 1;
  return (
    <section className={`nn-card t4-task${late ? ' late' : ''}`} aria-label={late ? 'Overdue task' : past ? 'Task due' : 'Task due today'}>
      <p className="nn-kicker">
        {late ? 'Overdue' : past ? `Due ${F.shortDay(task.dueDate)}` : 'Due today'}
        {others > 0 ? ` · ${others} more in Your tasks` : ''}
      </p>
      <ul className="tk-list">
        <TaskRow task={task} onOpen={onOpen} />
      </ul>
    </section>
  );
}

function MentionCard({ conv, msg, onOpenConv }) {
  const who = first(msg.by) || 'Someone';
  const title = conv.kind === 'dm' ? `Message from ${who}` : `${who} mentioned you`;
  const where = conv.kind === 'dm' ? '' : `#${conv.name}`;
  const text = msg.text || (msg.gif ? 'A GIF' : msg.photo ? 'A photo' : msg.voice ? 'A voice note' : '');
  const open = () => onOpenConv(conv.key);
  return (
    <section className="nn-card t4-mention" aria-label={title}>
      <button type="button" className="t4-mention-main" onClick={open}>
        <Avatar name={msg.by} size={36} />
        <span className="t4-mention-text">
          <b>{title}</b>
          <small>
            {[where, F.wholeWords(text)].filter(Boolean).join(' · ')}
          </small>
        </span>
      </button>
      <button type="button" className="btn t4-reply" onClick={open}>
        <Icon name="reply" size={16} /> Reply
      </button>
    </section>
  );
}

function ApproveList({ lines }) {
  return (
    <ul className="t4-approve-list">
      {lines.map((l) => (
        <li key={l.text}>
          <button type="button" className={`t4-approve-line ${l.tone || ''}`} onClick={l.go}>
            <span className="t4-dot" aria-hidden="true" />
            <span className="t4-approve-text">{l.text}</span>
            <Icon name="chevron" size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function ApproveCard({ lines, title }) {
  return (
    <section className="nn-card t4-approve" aria-label={title}>
      <h2 className="nn-title t4-approve-title">
        {title} <span className="t4-approve-n">({F.approveCount(lines)})</span>
      </h2>
      <ApproveList lines={lines} />
    </section>
  );
}

export default function TodayV4({
  actor,
  tasks,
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
  shifts = [],
  runs = [],
  myShift,
  convs,
  unread = {},
  on,
  onOpenTask,
  onOpenConv,
  onPage,
  labCheck,
  onPerson: _onPerson,
  onEditProfile,
  people,
  today,
  api,
  pitButton,
  roster = [],
  joinRequests = [],
  chanWaiting = 0,
  onChannelRequests,
  disputes = 0,
  onDisputes,
  extraLines = [],
  balance,
  goals = null,
  goalsCount = null,
  interviewRuns = null,
  // { checkin, checkinAnswered, lablog, plan }: the cards Workspace.jsx makes.
  needs = null,
  batteries = [],
  onGoals = null,
}) {
  const lab = useContext(LabLogContext);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sideOpen, setSideOpen] = useState(null);
  const market = useMarket();
  const kit = useTaskKit();
  const all = tasks || [];
  const admin = !!actor.admin;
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

  // ---------- the band ----------
  const left = competition ? daysUntil(competition, compDay) : -1;
  const ready = readiness({ tasks: all, parts, checklists, runs, goal: settings.runGoal, today, eventDate: competition?.start || '', interviewRuns });
  const band = competition
    ? F.countdown({
        left,
        name: competition.name,
        dates: compDates(competition),
        on: !!competition.end && compDay > competition.start,
        tasksLeft: on.includes('tasks') && ready.show && tasks != null ? ready.due.n : 0,
      })
    : null;

  // ---------- Needs you now ----------
  const items = [];
  if (needs?.checkin && !needs.checkinAnswered) items.push({ kind: 'checkin', el: needs.checkin });
  if (needs?.lablog) items.push({ kind: 'lablog', el: needs.lablog });
  // A task just finished with the circle keeps its card (with Undo) for a few seconds.
  const shownTasks = kit?.recent?.size ? all.map((t) => kit.recent.get(t.id) || t) : all;
  const task = on.includes('tasks') && tasks != null ? F.needsTask(shownTasks, actor.name, today) : null;
  if (task) items.push({ kind: 'task', ...task });
  const convList = [...(convs?.channels || []), ...(convs?.dms || [])];
  const mention = on.includes('chat') ? F.newestMention(convList, unread) : null;
  if (mention) items.push({ kind: 'mention', ...mention });
  // For you to approve: team management's waiting decisions, plus loans (Loans.jsx loanLines).
  const approve = [
    admin &&
      joinRequests.length > 0 && {
        tone: 'warn',
        n: joinRequests.length,
        text: joinRequests.length === 1 ? `${joinRequests[0].name} wants to join the team` : `${joinRequests.length} new people want to join the team`,
        go: () => onPage('team'),
      },
    admin &&
      chanWaiting > 0 && {
        tone: 'warn',
        n: chanWaiting,
        text: chanWaiting === 1 ? 'A channel request is waiting' : `${chanWaiting} channel requests are waiting`,
        go: onChannelRequests,
      },
    // The owner only (Workspace passes 0 to everyone else).
    admin &&
      disputes > 0 && {
        tone: 'warn',
        n: disputes,
        text: disputes === 1 ? 'A casino result was reported' : `${disputes} casino results were reported`,
        go: onDisputes,
      },
    ...extraLines,
    admin &&
      openPark &&
      market?.photos?.waiting.length > 0 && {
        tone: 'warn',
        n: market.photos.waiting.length,
        text: `${market.photos.waiting.length} pet photo${market.photos.waiting.length === 1 ? '' : 's'} waiting for you`,
        go: openPark,
      },
  ].filter(Boolean);
  const approveTitle = admin ? 'For you to approve' : 'For you';
  if (approve.length) items.push({ kind: 'approve', lines: approve });
  if (needs?.plan) items.push({ kind: 'plan', el: needs.plan });
  // Every card in order; the top shows 3 of them (with the rows below) and "+N more".
  const { cards } = F.needsNow(items, Infinity);
  const mentionCard = !!mention;

  const card = (c) => {
    if (c.kind === 'task') return <TaskCard key="task" {...c} today={today} onOpen={onOpenTask} />;
    if (c.kind === 'mention') return <MentionCard key="mention" conv={c.conv} msg={c.msg} onOpenConv={onOpenConv} />;
    if (c.kind === 'approve') return <ApproveCard key="approve" lines={c.lines} title={approveTitle} />;
    return <Fragment key={c.kind}>{c.el}</Fragment>;
  };

  // ---------- the rows ----------
  const fact = F.tasksFact(all, actor.name, today);
  // Unread, once: the mention on its card isn't counted again here.
  const waiting = convList
    .filter((c) => unread[c.key]?.count > 0 && !unread[c.key].muted)
    .map((c) => ({
      key: c.key,
      kind: c.kind === 'dm' ? 'dm' : 'channel',
      name: c.name,
      short: c.short,
      count: unread[c.key].count - (mentionCard && mention.conv.key === c.key ? 1 : 0),
      mentions: unread[c.key].mentions - (mentionCard && mention.conv.key === c.key ? 1 : 0),
    }))
    .filter((w) => w.count > 0);
  const atLab = shifts.filter((s) => !s.end && s.person).sort((a, b) => a.start - b.start);
  const others = atLab.filter((s) => s.person !== actor.name).map((s) => first(s.person));
  const stats = seasonStats({ shifts, tasks: all, runs });
  const readyLeft = F.readyLeft(ready, on);
  const doneList = kit ? doneThisWeek(all, kit) : [];
  const mascot = mascotState({ shifts, tasks: all, logs: lab?.logs || [], roster });
  // Lab bingo asks the server again when something that could fill a square happens.
  const bingoSig = `${shifts.filter((s) => s.person === actor.name && s.end).length}-${all.filter((t) => t.status === 'done').length}-${runs.length}`;
  const noPhoto = people && !people.photoOf(actor.name);
  const dayLabel = parseDay(today).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

  // ---------- the rows on top (what needs you), then the tiles ----------
  const unreadRow = on.includes('chat') && waiting.length > 0 && (
    <TodayRow key="unread" label="Unread" fact={F.unreadFact(waiting)} tone={waiting.some((w) => w.mentions > 0) ? 'warn' : ''} onClick={() => onOpenConv(waiting[0].key)} />
  );
  const tasksRow = on.includes('tasks') && fact && <TodayRow key="tasks" label="Your tasks" fact={fact} onClick={() => onPage('tasks', 'mine')} />;
  const readyRow = ready.show && tasks != null && readyLeft > 0 && (
    <FoldRow key="ready" label="Before the event" fact={F.readyFact(ready, on)} tone={ready.due.overdue || ready.blocked.length ? 'bad' : 'warn'}>
      <Readiness r={ready} on={on} eventDate={competition.start} isManager={admin} api={api} onShowTasks={onShowTasks} onShowParts={onShowParts} onPage={onPage} onOpenTask={onOpenTask} />
    </FoldRow>
  );
  // All caught up: no card and nothing unread. The pet card takes the rows' place.
  const caughtUp = !cards.length && !unreadRow;
  // What's really known (data/heard.js). "All caught up", "Adopt a pet" and the
  // like wait for the server's word; numbers wait for the last known ones.
  const caughtSure = useSureOnce(['Tasks', 'Channels', '?Dms', '?ChatReads', '?Unread', '?Checkins', '?Shifts', '?LabLogs', '?Pets']);
  const petsSure = useSure('?Pets');
  const goalsIn = useSure('?Goals');
  const settingsIn = useHeard('?Settings');
  const photoSure = useSure('?Profiles');
  const shiftsIn = useHeard('?Shifts');
  const readySure = useSure(['Tasks', '?Parts', '?Checklists', '?Runs']);
  const robotIn = useHeard(['?Shifts', 'Tasks', '?LabLogs']);
  const entries = caughtUp ? [] : [...cards.map((c) => ({ card: c })), ...[unreadRow, tasksRow, readyRow].filter(Boolean).map((row) => ({ row }))];
  const top = F.topRows(entries);
  const showTop = (list) => (
    <>
      {list.filter((e) => e.card).map((e) => card(e.card))}
      {list.some((e) => e.row) && <ul className="t4-rows t4-top-rows">{list.filter((e) => e.row).map((e) => e.row)}</ul>}
    </>
  );
  // One next thing to do (Before the event stays a box in the side column).
  const next = fact
    ? { label: 'Your tasks', fact, onClick: () => onPage('tasks', 'mine') }
    : on.includes('tasks')
      ? { label: 'Pick up a task', fact: 'see Team', onClick: () => onPage('tasks', 'team') }
      : null;

  // The tiles: each hides when its feature or tab is off.
  const myPet = market?.petOf?.(actor.name) || null;
  const coinsOn = market?.coinsOn !== false;
  const gauge = on.includes('runs') ? F.batteryGauge(batteries) : null;
  const week = { hours: hoursOf(stats.hours.week), last: hoursOf(stats.hours.soFar) };
  const bars = F.hoursBars(week);
  const tileIds = F.todayTiles({
    goals: !!(goals && goalsCount && goalsCount.total > 0),
    pet: !!openPark && coinsOn,
    hours: on.includes('shifts'),
    battery: !!gauge,
    bingo: !!api,
    city: !!market,
  });
  const ring = goalsCount && goalsCount.total > 0 ? Math.min(1, goalsCount.done / goalsCount.total) : 0;
  const tileEls = {
    goals: (
      <Tile
        key="goals"
        label="Goals"
        tour="goals"
        className="tt-goals"
        num={goalsCount && goalsIn ? `${goalsCount.done}/${goalsCount.total}` : null}
        sub={!goalsIn ? <Quiet /> : goalsCount && goalsCount.done >= goalsCount.total ? 'All done today' : 'done today'}
        ariaLabel={goalsCount && goalsIn ? `Goals: ${F.goalsFact(goalsCount)}. Open your goals` : 'Goals'}
        onClick={onGoals || undefined}
      >
        <svg viewBox="0 0 44 44" width="52" height="52" className="tt-ring">
          <circle cx="22" cy="22" r="18" className="tt-ring-bg" />
          {ring > 0 && <circle cx="22" cy="22" r="18" className="tt-ring-fg" style={{ strokeDasharray: `${ring * 113.1} 113.1` }} />}
        </svg>
      </Tile>
    ),
    pet: myPet ? (
      <Tile key="pet" label={myPet.pet.name} className={`tt-pet m-${myPet.st.mood}`} sub={moodWord(myPet.st)} ariaLabel={`${myPet.pet.name}: ${moodWord(myPet.st)}. Open pets`} onClick={openPark}>
        <PetFace name={actor.name} size={58} />
      </Tile>
    ) : !petsSure ? (
      <Tile key="pet" label="Your pet" className="tt-pet" ariaLabel="Your pet. Open pets" onClick={openPark}>
        <Quiet className="tt-wait" lines={2} />
      </Tile>
    ) : (
      <Tile key="pet" label="Your pet" className="tt-pet" sub="Adopt a pet" ariaLabel="Adopt a pet" onClick={openPark}>
        <Icon name="paw" size={28} />
      </Tile>
    ),
    hours: !shiftsIn ? (
      <Tile key="hours" label="Team hours" className="tt-hours" ariaLabel="Team hours. Open Shifts" onClick={() => onPage('shifts')}>
        <Quiet className="tt-wait" lines={2} />
      </Tile>
    ) : (
      <Tile
        key="hours"
        label="Team hours"
        className="tt-hours"
        num={week.hours > 0 ? (Math.round(week.hours * 10) / 10).toFixed(1) : '0'}
        unit="h"
        sub={`${(Math.round(week.last * 10) / 10).toFixed(1)} h by now last week`}
        ariaLabel={`Team this week: ${F.weekFact(week)}. Open Shifts`}
        onClick={() => onPage('shifts')}
      >
        <span className="tt-bars">
          <span className="tt-bar now" style={{ width: `${Math.max(bars.now * 100, week.hours > 0 ? 4 : 0)}%` }} />
          <span className="tt-bar last" style={{ width: `${Math.max(bars.last * 100, week.last > 0 ? 4 : 0)}%` }} />
        </span>
      </Tile>
    ),
    battery: gauge && (
      <Tile
        key="battery"
        label="Batteries"
        className="tt-battery"
        num={`${gauge.charged}/${gauge.total}`}
        sub={gauge.robot ? 'charged · 1 in robot' : 'charged'}
        ariaLabel={`Robot batteries: ${gauge.charged} of ${gauge.total} charged. Open the Match log`}
        onClick={() => onPage('runs')}
      >
        <span className={`tt-gauge${gauge.level < 0.34 ? ' low' : ''}`}>
          <span style={{ width: `${Math.max(gauge.level * 100, gauge.charged ? 6 : 0)}%` }} />
        </span>
      </Tile>
    ),
    bingo: <BingoCard key="bingo" tile actor={actor} api={api} sig={bingoSig} />,
    city: <ParkCardToday key="city" tile onOpen={openPark} actor={actor} balance={balance} />,
  };

  // The side column's boxes (they were one-line rows under "Everything
  // else"): the same tiles as At a glance. Done this week and Before the
  // event open their list in a box under the tiles.
  const toggleBox = (id) => setSideOpen((o) => (o === id ? null : id));
  const readyTile = caughtUp && ready.show && tasks != null && readyLeft > 0;
  const readyTone = ready.due?.overdue || ready.blocked?.length ? 'bad' : 'warn';
  const sideTiles = [
    readyTile && (
      <Tile
        key="ready"
        label="Before the event"
        className={`tt-fold tt-${readyTone}${sideOpen === 'ready' ? ' open' : ''}`}
        num={readyLeft}
        unit="left"
        sub={F.readyFact(ready, on)}
        ariaLabel={`Before the event: ${F.readyFact(ready, on)}. ${sideOpen === 'ready' ? 'Hide' : 'Show'} the list`}
        onClick={() => toggleBox('ready')}
      >
        <Icon name="flag" size={26} />
      </Tile>
    ),
    ready.show && tasks != null && readyLeft === 0 && readySure && (
      <Tile key="ready" label="Before the event" className="tt-good" sub="Ready. Nothing left." ariaLabel="Before the event: ready, nothing left. Open your tasks" onClick={() => onPage('tasks', 'mine')}>
        <Icon name="check" size={28} />
      </Tile>
    ),
    // Only when someone else is there (your own shift is on the Shifts tab: its card and the tab's green dot).
    on.includes('shifts') && others.length > 0 && (
      <Tile key="lab" label="At the lab" className="tt-lab" sub={F.labFact(others, !!myShift)} ariaLabel={`At the lab: ${F.labFact(others, !!myShift)}. Open Shifts`} onClick={() => onPage('shifts')}>
        <span className="tt-faces">
          {atLab
            .filter((s) => s.person !== actor.name)
            .slice(0, 4)
            .map((s) => (
              <Avatar key={s.person} name={s.person} size={34} />
            ))}
          {others.length > 4 && <span className="tt-faces-more">+{others.length - 4}</span>}
        </span>
      </Tile>
    ),
    on.includes('tasks') && doneList.length > 0 && (
      <Tile
        key="done"
        label="Done this week"
        className={`tt-fold${sideOpen === 'done' ? ' open' : ''}`}
        num={doneList.length}
        sub={doneList.length === 1 ? 'task finished' : 'tasks finished'}
        ariaLabel={`Done this week: ${F.doneFact(doneList.length)}. ${sideOpen === 'done' ? 'Hide' : 'Show'} the list`}
        onClick={() => toggleBox('done')}
      >
        <Icon name="check" size={26} />
      </Tile>
    ),
    api && admin && <RecapRow key="recap" tile api={api} />,
    noPhoto && photoSure && (
      <Tile key="photo" label="Your photo" className="tt-photo" sub="Add your photo" ariaLabel="Add your photo" onClick={onEditProfile}>
        <Icon name="camera" size={28} />
      </Tile>
    ),
  ].filter(Boolean);
  const sideBox =
    sideOpen === 'ready' && readyTile ? (
      <section className="t4-box" aria-label="Before the event">
        <Readiness r={ready} on={on} eventDate={competition.start} isManager={admin} api={api} onShowTasks={onShowTasks} onShowParts={onShowParts} onPage={onPage} onOpenTask={onOpenTask} />
      </section>
    ) : sideOpen === 'done' && on.includes('tasks') && doneList.length > 0 ? (
      <section className="t4-box" aria-label="Done this week">
        <DoneThisWeek tasks={all} onOpen={onOpenTask} bare />
      </section>
    ) : null;

  // Winter (4.0, src/winter.js): the look's scene fills the top of the band
  // (sky, hills and its centerpiece), with snow falling in it on Medium and
  // Full. The band's own content sits below, on the scene's dark ground.
  const winter = useWinter();
  const scene = winter.on ? winter.look : null;
  return (
    <main className="content today t4">
      <header
        className={`t4-band${scene ? ` ws-band ws-${winter.deco.scene}` : ''}`}
        style={scene ? sceneVars(scene) : undefined}
        data-tour="today-band"
        data-scene={scene || undefined}
      >
        {scene && (
          <>
            <div className="ws-art" aria-hidden="true" data-tour="winter-scene">
              <SeasonScene look={scene} year={seasonYear(winter.day)} whole />
            </div>
            {/* Smoke from the cabin's chimney, and the snowbot's light (world.js has where they stand). */}
            {scene === 'winter' && winter.deco.snowHeader && (
              <div className="ws-live" aria-hidden="true">
                <i className="smoke" />
                <i className="smoke" />
                <i className="smoke" />
                <i className="beacon" />
              </div>
            )}
            {winter.deco.snowHeader && <Snowfall className="ws-band-snow" tone={scene === 'newyear' ? 'glitter' : 'dark'} density={1.4} count={36} speed={0.8} clocked={scene === 'winter'} />}
          </>
        )}
        {band ? (
          <button
            type="button"
            className="t4-count"
            onClick={onCompetitions}
            disabled={!onCompetitions}
            aria-label={`${band.num ? `${band.num} ${band.label}` : band.label}. ${band.sub}. All competitions`}
          >
            <CountUp className="t4-num" value={band.num} />
            <span className="t4-count-text">
              <b>{band.label}</b>
              {band.sub && <small>{band.sub}</small>}
            </span>
          </button>
        ) : (
          <div className="t4-count">
            <span className="t4-count-text">
              <b>Harry Trotters</b>
              <small>{dayLabel}</small>
            </span>
          </div>
        )}
        {(pitButton || (!competition && admin && onCompetitions && settingsIn)) && (
          <div className="t4-band-actions">
            {!competition && admin && onCompetitions && settingsIn && (
              <button type="button" className="pit-btn on" onClick={onCompetitions}>
                <Icon name="plus" size={16} /> Add the next competition
              </button>
            )}
            {pitButton}
          </div>
        )}
        <NewYearLine />
        {on.includes('shifts') && myShift && labCheck && (
          <div className="t4-labcheck">
            <LabCheckLine {...labCheck} compact />
          </div>
        )}
      </header>

      <div className="today-grid t4-grid">
        <div className="today-col t4-col">
          {needs?.wrapped}
          <section className="t4-needs" data-tour="today-needs" aria-labelledby={caughtUp ? undefined : 't4-needs-head'} aria-label={caughtUp ? (caughtSure ? 'All caught up' : 'Loading') : undefined}>
            {caughtUp ? (
              <CaughtUp me={actor.name} next={next} className="t4-caught" sure={caughtSure} />
            ) : (
              <>
                <h2 className="t4-head" id="t4-needs-head">
                  Needs you now
                </h2>
                {showTop(top.shown)}
                {top.hidden.length > 0 &&
                  (moreOpen ? (
                    showTop(top.hidden)
                  ) : (
                    <button type="button" className="t4-more" onClick={() => setMoreOpen(true)} aria-expanded={false}>
                      +{top.hidden.length} more
                    </button>
                  ))}
              </>
            )}
          </section>
          <ShoutOuts actor={actor} />
          {tileIds.length > 0 && (
            <section className="t4-tiles-wrap" aria-label="At a glance">
              <div className="t4-tiles">{tileIds.map((id) => tileEls[id])}</div>
            </section>
          )}
        </div>
        <div className="today-col t4-col side">
          {on.includes('tasks') && kit && <QuickAdd compact placeholder="Add “Fix intake @Sam fri”" />}
          {/* The check-in once answered: its own small box (Change still opens the times). */}
          {needs?.checkin && needs.checkinAnswered && <div className="t4-checkin">{needs.checkin}</div>}
          {/* The team robot, as itself: its face shows how the team's school week went. */}
          <TeamRobotCard m={mascot} known={robotIn} />
          {sideTiles.length > 0 && (
            <section className="t4-tiles-wrap t4-side-tiles" aria-label="More at a glance">
              <div className="t4-tiles">{sideTiles}</div>
            </section>
          )}
          {sideBox}
          {on.includes('checklists') && <PinnedChecklists pinned={pinned} checklists={checklists} matches={matches} settings={settings} api={api} onPage={onPage} />}
        </div>
      </div>
    </main>
  );
}
