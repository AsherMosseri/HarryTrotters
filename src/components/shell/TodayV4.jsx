import { Fragment, useContext } from 'react';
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
import { MascotCard } from '../Pet.jsx';
import { ShoutOuts } from '../Market.jsx';
import { ParkCardToday } from '../PetPark.jsx';
import { BingoCard, RecapRow } from '../Life.jsx';
import { LabCheckLine } from '../LabCheck.jsx';
import PinnedChecklists from '../PinnedChecklists.jsx';
import { DoneThisWeek, QuickAdd, TaskRow, doneThisWeek, useTaskKit } from '../TaskList.jsx';
import Readiness from './Readiness.jsx';
import { FoldRow, TodayRow } from './TodayRow.jsx';
import * as F from '../../../functions/shared/today.js';

// 4.0's one-glance Today (functions/shared/today.js has the logic): a small
// countdown band, "Needs you now" (at most 3 big one-tap cards: the lab
// check-in, the lab log after a shift, an overdue or due-today task with its
// circle, a mention, team management's approvals or Monday plan) with the
// quick-add line under them, then everything else as one-line rows that
// each say one fact and open their page (or fold open in place). A card
// that doesn't fit in the 3 becomes a row, so nothing is lost. People
// without 4.0 get the Today from before (Today.jsx UsualToday).

const first = (name = '') => String(name).split(' ')[0];

function TaskCard({ task, overdue, dueToday, today, onOpen }) {
  const late = task.dueDate < today;
  const others = overdue + dueToday - 1;
  return (
    <section className={`nn-card t4-task${late ? ' late' : ''}`} aria-label={late ? 'Overdue task' : 'Task due today'}>
      <p className="nn-kicker">
        {late ? 'Overdue' : 'Due today'}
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
            {[where, text].filter(Boolean).join(' · ')}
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
}) {
  const lab = useContext(LabLogContext);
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
  const { cards, rest } = F.needsNow(items);
  const capped = new Set(rest.map((c) => c.kind));
  const mentionCard = !!mention && !capped.has('mention');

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

  const rows = (
    <ul className="t4-rows">
      {needs?.checkin && needs.checkinAnswered && <li className="t4-li t4-checkin">{needs.checkin}</li>}
      {on.includes('tasks') && <TodayRow label="Your tasks" fact={fact || 'nothing open'} onClick={() => onPage('tasks', 'mine')} />}
      {goals && goalsCount && (
        <FoldRow label="Goals" fact={F.goalsFact(goalsCount)} tour="goals">
          {goals}
        </FoldRow>
      )}
      {on.includes('chat') && waiting.length > 0 && (
        <TodayRow label="Unread" fact={F.unreadFact(waiting)} tone={waiting.some((w) => w.mentions > 0) ? 'warn' : ''} onClick={() => onOpenConv(waiting[0].key)} />
      )}
      {capped.has('approve') && (
        <FoldRow label={approveTitle} fact={String(F.approveCount(approve))} tone="warn">
          <ApproveList lines={approve} />
        </FoldRow>
      )}
      {capped.has('plan') && (
        <FoldRow label="Monday plan" fact="what’s the plan this week?" tone="warn">
          {needs.plan}
        </FoldRow>
      )}
      {/* Only when someone else is there (your own shift is in the top bar). */}
      {on.includes('shifts') && others.length > 0 && <TodayRow label="At the lab" fact={F.labFact(others, !!myShift)} tone="good" onClick={() => onPage('shifts')} />}
      {on.includes('shifts') && <TodayRow label="Team this week" fact={F.weekFact({ hours: hoursOf(stats.hours.week), last: hoursOf(stats.hours.soFar) })} onClick={() => onPage('shifts')} />}
      {ready.show && tasks != null && (readyLeft > 0 ? (
        <FoldRow label="Before the event" fact={F.readyFact(ready, on)} tone={ready.due.overdue || ready.blocked.length ? 'bad' : 'warn'}>
          <Readiness r={ready} on={on} eventDate={competition.start} isManager={admin} api={api} onShowTasks={onShowTasks} onShowParts={onShowParts} onPage={onPage} onOpenTask={onOpenTask} />
        </FoldRow>
      ) : (
        <TodayRow label="Before the event" fact="Ready. Nothing left." tone="good" onClick={() => onPage('tasks', 'mine')} />
      ))}
      {on.includes('tasks') && doneList.length > 0 && (
        <FoldRow label="Done this week" fact={F.doneFact(doneList.length)}>
          <DoneThisWeek tasks={all} onOpen={onOpenTask} bare />
        </FoldRow>
      )}
      <ParkCardToday row onOpen={openPark} actor={actor} balance={balance} onArcadeChat={on.includes('chat') ? () => onOpenConv('arcade') : undefined} />
      <FoldRow label="Robot" fact={F.robotFact(mascot)}>
        <MascotCard shifts={shifts} tasks={all} logs={lab?.logs || []} roster={roster} />
      </FoldRow>
      {api && <BingoCard row actor={actor} api={api} sig={bingoSig} />}
      {api && admin && <RecapRow row api={api} />}
      {noPhoto && <TodayRow label="Add your photo" onClick={onEditProfile} />}
    </ul>
  );

  return (
    <main className="content today t4">
      <header className="t4-band" data-tour="today-band">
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
        {(pitButton || (!competition && admin && onCompetitions)) && (
          <div className="t4-band-actions">
            {!competition && admin && onCompetitions && (
              <button type="button" className="pit-btn on" onClick={onCompetitions}>
                <Icon name="plus" size={16} /> Add the next competition
              </button>
            )}
            {pitButton}
          </div>
        )}
        {on.includes('shifts') && myShift && labCheck && (
          <div className="t4-labcheck">
            <LabCheckLine {...labCheck} compact />
          </div>
        )}
      </header>

      <div className="today-grid t4-grid">
        <div className="today-col t4-col">
          {cards.length > 0 && (
            <section className="t4-needs" data-tour="today-needs" aria-labelledby="t4-needs-head">
              <h2 className="t4-head" id="t4-needs-head">
                Needs you now
              </h2>
              {cards.map(card)}
            </section>
          )}
          {on.includes('tasks') && kit && <QuickAdd compact placeholder="Add a task… “Fix intake @Leonard fri”" />}
          <ShoutOuts actor={actor} />
        </div>
        <div className="today-col t4-col side">
          <section className="t4-rest" aria-labelledby="t4-rest-head">
            <h2 className="t4-head" id="t4-rest-head">
              Everything else
            </h2>
            {rows}
          </section>
          {on.includes('checklists') && <PinnedChecklists pinned={pinned} checklists={checklists} matches={matches} settings={settings} api={api} onPage={onPage} />}
        </div>
      </div>
    </main>
  );
}
