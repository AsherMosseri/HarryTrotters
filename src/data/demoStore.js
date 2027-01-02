// In-browser backend used with ?demo in the URL: no sign-in, data kept in
// localStorage. Handy for trying the UI before Firebase is set up.
import {
  describeChanges,
  derivedFields,
  newTaskDefaults,
  newMilestoneDefaults,
  newPartDefaults,
  newRunDefaults,
  personId,
} from './diff.js';
import { STARTER_CHECKLISTS, isQueueChecklist, starterItems } from '../checklists.js';
import { matchId, matchLabel } from '../../functions/shared/matches.js';
import { newRequestTitle } from '../../functions/shared/feedback.js';
import { statsFromScout, summaryOf } from '../../functions/shared/teamStats.js';
import { cleanPartnerName, partnerIdOf } from '../../functions/shared/scoutFeed.js';
import { readSettings, shareChange, sharingSummary } from '../../functions/shared/scoutExport.js';
import { claimId, cleanMatch, flatPts, isClaim } from '../../functions/shared/scout2.js';
import * as CL from '../../functions/shared/checklists.js';
import { TASK_LISTS, applyListOp } from '../../functions/shared/taskLists.js';
import { NAME_FAIL, rosterMatch } from '../../functions/shared/signin.js';
import { REQUESTS_TO } from '../config.js';
import { isOnline, onConnection } from '../connection.js';
import { DEMO_GRADES, DEMO_MANAGERS, DEMO_RENAMED, DEMO_ROSTER as ROSTER, demoRoles } from './demoRoster.js';
import { deliver } from '../adOrders.js';
import * as casino from '../../functions/shared/casino.js';
import { dayOf, logFields, taskArea } from '../labLog.js';
import { demoLabPage, seedLabPage } from './demoLabPage.js';
import { mergeInto } from './merge.js'; // saves the real store merges
import { demoWrapped } from './demoWrapped.js';
import * as arcade from '../../functions/shared/arcade.js';
import * as tourney from '../../functions/shared/tournament.js';
import * as empireRules from '../../functions/shared/empire.js';
import * as challenge from '../../functions/shared/challenge.js';
import * as dispute from '../../functions/shared/disputes.js';
import { ARCADE, ARCADE_NOTE, blocked, isOff, serverGroup } from '../../functions/shared/commandRules.js';
import { skipReason as moveSkip } from '../../functions/shared/moveArcade.js';
import { FIND } from '../../functions/shared/hiddenCoins.js';
import * as coinAsk from '../../functions/shared/coinRequests.js';
import * as seasons from '../../functions/shared/coinSeason.js';
import { buildUsage, gameUsage, learnEvents, marketEvents, playOf, playTotals, usageTeam } from '../../functions/shared/usage.js';
import { doneTodayText, milestoneShout, taskUsageEvents } from '../../functions/shared/tasks.js';
import * as goalsLib from '../../functions/shared/goals.js';
import * as loanRules from '../../functions/shared/loans.js';
import { AWARD_CAPS, betTooBig, bigWinLine, stakeOf, breakdown, capWin, cappedText, ceilingNote, ceilingRoom, coinRules, coinSettings, earnBalance, adPrizeOff, giftEntry, overCeiling, scaleId, scaledPay, sumCoins, groupGiftEntries, prizeEntry, teamDay, teamMidnight, teamWeek, weeklyFromDocs } from '../../functions/shared/coins.js';
import { SOON, V4_GAMES } from '../../functions/shared/v4.js';
import * as jackpotLib from '../../functions/shared/jackpot.js';
import { BOT, groupLabel, resolveTargets } from '../../functions/shared/groups.js';
import * as fun from '../../functions/shared/funGames.js';
import * as arcadeHome from '../../functions/shared/arcadeHome.js';
import * as mines from '../../functions/shared/minesweeper.js';
const MINE_LEVELS = mines.LEVELS;
import { attemptSeed, newSeed, secureRandom } from '../../functions/shared/rng.js';
import { asksOn, scheduledCheckinFields } from '../../functions/shared/checkin.js';
import { autoEnds, autoEndNote, autoLabel, autoShiftDoc, autoWord, endReminderNote, endReminders, planAutoShifts, timesOver } from '../../functions/shared/autoshift.js';
import { CHECKS_PER_SHIFT, better, checkRecord, cleanRadius, validPoint, RADIUS_DEFAULT } from '../../functions/shared/labspot.js';
import { DEFAULT_GRADE } from '../../functions/shared/team.js';
import * as market from '../../functions/shared/market.js';
import { PERK_IDEAS } from '../../functions/shared/market.js';
import { docOf, giftAccept, giftEnd, giftOffer, levelOf, petEdit, petsIn, totalXp, withPet } from '../../functions/shared/pets.js';
import { cleanRun, feedXp, gameXp, playingPet, withXp, xpPay } from '../../functions/shared/petxp.js';
import { displayChange } from '../../functions/shared/displayNames.js';
import { cleanScore, scoreAfter } from '../../functions/shared/petgames.js';
import { JAM_GEN, jamMax } from '../../functions/shared/petjam.js';
import { BEAT_GEN, beatMax } from '../../functions/shared/beatGames.js';
import { OWNER, SUBTEAMS, cleanName, isManagerName, nameKey, renameCheck, sameName } from '../../functions/shared/team.js';
import { managerChange, modeRefusal } from '../../functions/shared/roster.js';
import { overrideEntry } from '../../functions/shared/activity.js';
import * as chan from '../../functions/shared/channels.js';
import { checkPicks, myPicks, personOptionId, usesVoteButton } from '../../functions/shared/polls.js';
import { demoLife } from './demoLife.js';
import { demoLearn } from './demoLearn.js';
import { demoEvents } from './demoEvents.js';
import { demoPetPhotos } from './demoPetPhotos.js';
import { demoPetDeath } from './demoPetDeath.js';
import { demoBattles } from './demoBattles.js';
import { demoChess } from './demoChess.js';
import { demoBoards, demoEmpire } from './demoBoards.js';
import * as battleRules from '../../functions/shared/battles.js';
import { demoLoans } from './demoLoans.js';
import { demoBuddy } from './demoBuddy.js';
import { buddyBlocks, lockNote } from '../../functions/shared/buddy.js';
import { PHOTO_ACTIONS } from '../../functions/shared/petphotos.js';
import { DEATH_ACTIONS, adoptWait, adoptWaitNote } from '../../functions/shared/petdeath.js';
import { earnedIds } from '../../functions/shared/events.js';
import { coinsText } from '../../functions/shared/coinText.js';
import { addDay } from '../../functions/shared/streaks.js';
import * as wishlist from '../../functions/shared/wishlist.js';
import * as ftcLib from '../../functions/shared/ftc.js';
import { DEFAULT_QUESTIONS } from '../../functions/shared/ftc.js';
import { signedOut } from '../leaveGuard.js';
import { demoKudos, seedKudos } from './demoKudos.js';
import { FILM_NEEDS_4, filmOf, nextAt, stopped } from '../film/rules.js';

const KEY = 'ftc32313-demo-v14';
const listeners = new Set();
const uid = () => Math.random().toString(36).slice(2, 11);

// A big casino win, like the server (functions/index.js bigWin): Trotbot's
// line for #arcade, unless Big win posts is off. { extra, msg }: the bank
// fields to save and the message to add once the card is written.
function demoBigWin(who, label, bet, net, b, now, off) {
  // Big win posts came with 4.0 (functions/index.js bigWin does the same).
  if (!demoV4For(who)) return { extra: {}, msg: null };
  const line = bigWinLine(who, label, bet, net, b.bigWinAt, now);
  if (!line || (off || []).includes('bigWins')) return { extra: {}, msg: null };
  const msg = { id: uid(), text: line, by: 'Trotbot', byUid: 'trotbot', bot: true, at: now + 1, mentions: [], taskIds: [], replyTo: null, reactions: {} };
  return { extra: { bigWinAt: now }, msg };
}

// Sample outreach and interview practice for the demo (4.0's FTC tools).
const demoDay = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
function demoOutreach() {
  const at = (offset) => Date.now() + offset * 86400000;
  return [
    { id: 'or1', title: 'Robot demo at the town library', date: demoDay(-40), place: 'Town library', kind: 'demo', hours: { 'Asher Mosseri': 2, 'Leonard Brandt': 2, 'Emma Novak': 1.5 }, reached: 45, note: 'Kids took turns driving. Lots of questions about the claw.', link: '', photos: [], by: 'Emma Novak', at: at(-40) },
    { id: 'or2', title: 'Mentoring FLL team Lego Lightning', date: demoDay(-26), place: 'Middle school', kind: 'mentoring', hours: { 'Owen Parker': 1.5, 'Nicholas Fischer': 1.5 }, reached: 9, note: 'Helped them plan their robot game runs.', link: '', photos: [], by: 'Owen Parker', at: at(-26) },
    { id: 'or3', title: 'STEM night workshop', date: demoDay(-12), place: 'Elementary school gym', kind: 'workshop', hours: { 'Asher Mosseri': 3, 'Grace Molina': 3, 'Lucas Hart': 2.5, 'Leonard Brandt': 3 }, reached: 120, note: 'Ran a build-a-bristlebot table.', link: 'https://example.org/stem-night', photos: [], by: 'Grace Molina', at: at(-12) },
    { id: 'or4', title: 'Thank-you visit to our sponsor', date: demoDay(-5), place: 'Machine shop', kind: 'sponsor', hours: { 'Asher Mosseri': 1, 'Daniel Reyes': 1 }, reached: 6, note: '', link: '', photos: [], by: 'Asher Mosseri', at: at(-5) },
  ];
}
// The default bank, with some people already picked to answer.
function demoJudging() {
  const who = {
    q01: ['Leonard Brandt', 'Emma Novak'],
    q02: ['Leonard Brandt'],
    q04: ['Nicholas Fischer'],
    q05: ['Asher Mosseri'],
    q09: ['Owen Parker'],
    q11: ['Owen Parker', 'Daniel Reyes'],
    q12: ['Emma Novak', 'Asher Mosseri'],
    q15: ['Grace Molina'],
    q16: ['Asher Mosseri'],
    q17: ['Asher Mosseri', 'Grace Molina'],
    q23: ['Grace Molina'],
    q25: ['Lucas Hart'],
  };
  return {
    settings: { seeded: true, minutes: 10, presentMin: 5 },
    questions: DEFAULT_QUESTIONS.map((q) => ({ ...q, who: who[q.id] || [], by: 'Asher Mosseri', at: Date.now() - 20 * 86400000 })),
  };
}
function demoJudgeRuns() {
  const q = (id, rating, note = '') => ({ id, text: DEFAULT_QUESTIONS.find((x) => x.id === id).text, rating, note });
  return [
    { id: 'jr1', date: demoDay(-9), people: ['Asher Mosseri', 'Leonard Brandt', 'Emma Novak'], minutes: 10, presentMin: 5, presented: true, asked: [q('q01', 4), q('q05', 2, 'Talk about the decision matrix.'), q('q12', 3), q('q17', 2, 'Too vague. Give the intake example.')], by: 'Asher Mosseri', at: Date.now() - 9 * 86400000 },
    { id: 'jr2', date: demoDay(-3), people: ['Asher Mosseri', 'Owen Parker', 'Grace Molina'], minutes: 10, presentMin: 5, presented: true, asked: [q('q09', 5), q('q05', 3), q('q23', 4), q('q16', 4)], by: 'Asher Mosseri', at: Date.now() - 3 * 86400000 },
  ];
}

function seed() {
  const now = Date.now();
  const day = 86400000;
  const iso = (offset) => new Date(now + offset * day).toISOString().slice(0, 10);
  const t = (title, extra) => ({
    id: uid(),
    ...newTaskDefaults({ title, ...extra }),
    createdAt: now - 5 * day,
    createdBy: 'Asher Mosseri',
    updatedAt: now - day,
    updatedBy: 'Asher Mosseri',
    completedAt: extra.status === 'done' ? now - day : null,
  });
  const tasks = [
    t('Finish intake roller CAD', {
      status: 'in_progress',
      assignees: ['Leonard Brandt'],
      subteam: 'CAD',
      priority: 'high',
      dueDate: iso(2),
    }),
    t('Tune autonomous path for left start', {
      status: 'todo',
      assignees: ['Owen Parker', 'Asher Mosseri'],
      subteam: '',
      priority: 'urgent',
      dueDate: iso(-1),
    }),
    t('Order 2 more GoBILDA 312 RPM motors', {
      status: 'blocked',
      assignees: ['Grace Molina'],
      subteam: 'Team Management',
      priority: 'high',
      blockedReason: 'Waiting on coach to approve purchase order',
    }),
    t('Rewire control hub with labeled cables', {
      status: 'testing',
      assignees: ['Nicholas Fischer'],
      subteam: 'Electrical',
      priority: 'medium',
      dueDate: iso(4),
    }),
    t('Write portfolio page on drivetrain design', {
      status: 'backlog',
      assignees: ['Emma Novak'],
      subteam: 'Team Management',
      priority: 'low',
    }),
    t('Library outreach demo signup', { status: 'done', assignees: ['Lucas Hart'], subteam: 'Team Management', priority: 'medium' }),
    t('Driver practice: 10 full matches', {
      status: 'todo',
      assignees: ['Daniel Reyes'],
      subteam: 'Assembly',
      priority: 'medium',
      dueDate: iso(6),
    }),
    t('Fix drivetrain drift in TeleOp', {
      status: 'in_progress',
      assignees: ['Asher Mosseri', 'Emma Novak'],
      subteam: 'Programming',
      priority: 'high',
    }),
    t('Replace left drivetrain bearings', {
      status: 'in_progress',
      assignees: ['Leonard Brandt'],
      subteam: 'Mechanical',
      priority: 'high',
    }),
    t('Cable-manage the shooter wiring', {
      status: 'todo',
      assignees: ['Owen Parker'],
      subteam: 'Electrical',
      priority: 'medium',
    }),
    t('Mount the new shooter on the robot', {
      status: 'todo',
      assignees: ['Daniel Reyes', 'Leonard Brandt'],
      subteam: 'Assembly',
      priority: 'medium',
    }),
  ];
  const activity = {};
  for (const task of tasks) activity[task.id] = [{ id: uid(), type: 'created', by: 'Asher Mosseri', at: task.createdAt }];
  const m = (title, subteam, start, end, extra = {}) => ({
    id: uid(),
    ...newMilestoneDefaults({ title, subteam, start: iso(start), end: iso(end), ...extra }),
  });
  const milestones = [
    m('Review robot and pick revisions', 'Team Management', -1, 1, { owners: ['Daniel Reyes'], done: true }),
    m('CAD revised intake', 'CAD', 0, 6, { owners: ['Arjun Mehta', 'Lucas Hart'] }),
    m('Build and assemble revisions', 'Assembly', 7, 15, { owners: ['Leonard Brandt', 'Priya Mehta'] }),
    m('Autonomous + TeleOp updates', 'Programming', 10, 19, { owners: ['Emma Novak', 'Asher Mosseri'] }),
    m('Full-robot testing', 'Assembly', 18, 23),
  ];
  tasks[0].milestoneId = milestones[1].id;
  tasks[1].milestoneId = milestones[3].id;
  tasks[3].milestoneId = milestones[2].id;
  tasks[0].checklist = [
    { id: 'c1', text: 'Sketch roller layout', done: true },
    { id: 'c2', text: 'Model side plates', done: true },
    { id: 'c3', text: 'Check clearance with drivetrain', done: false },
  ];
  const p = (name, vendor, qty, unitCost, status, extra = {}) => ({
    id: uid(),
    ...newPartDefaults({ name, vendor, qty, unitCost, status, ...extra }),
  });
  const parts = [
    p('5203 Yellow Jacket motor, 312 RPM', 'goBILDA', 2, 39.99, 'needed', { subteam: 'Mechanical', taskId: tasks[2].id }),
    p('Smart Robot Servo', 'REV Robotics', 3, 34.0, 'ordered', { subteam: 'Assembly' }),
    p('1/4" ID polycarbonate tubing, 1 ft', 'McMaster-Carr', 4, 6.5, 'arrived', { subteam: 'Mechanical' }),
  ];
  const checklists = STARTER_CHECKLISTS.slice(0, 2).map((c) => ({ id: uid(), title: c.title, items: starterItems(c) }));
  const r = (offset, type, auto, teleop, endgame, extra = {}) => ({
    id: uid(),
    ...newRunDefaults({ date: iso(offset), type, auto, teleop, endgame, drivers: ['Daniel Reyes', 'Owen Parker'], ...extra }),
    createdAt: now + offset * day,
  });
  const runs = [
    r(-9, 'practice', 10, 42, 8, { issues: 'Intake jammed twice' }),
    r(-8, 'practice', 15, 48, 10),
    r(-6, 'practice', 15, 40, 0, { issues: 'Lift string snapped' }),
    r(-5, 'practice', 20, 55, 15),
    r(-3, 'practice', 25, 58, 15),
    r(-2, 'match', 20, 61, 20, { matchNumber: 'Q4', result: 'win' }),
    r(-1, 'practice', 30, 64, 20),
  ];
  const msg = (minsAgo, by, text, extra = {}) => ({
    id: uid(),
    text,
    by,
    byUid: by,
    at: now - minsAgo * 60000,
    mentions: [],
    taskIds: [],
    replyTo: null,
    photo: null,
    reactions: {},
    ...extra,
  });
  const chat = {
    announcements: [
      msg(45, 'Daniel Reyes', 'Inspection practice Thursday at 4pm. Everyone bring safety glasses 🥽', { byUid: 'daniel' }),
    ],
    general: [
      msg(180, 'Daniel Reyes', 'Practice moved to 4pm tomorrow, everyone bring safety glasses'),
      msg(170, 'Grace Molina', 'got it 👍', { reactions: { '👍': { 'Owen Parker': 'Owen Parker' } } }),
      msg(75, 'Daniel Reyes', 'Who should drive in match 1?', {
        poll: {
          question: 'Who should drive in match 1? Pick up to 2',
          kind: 'people',
          multi: true,
          pick: { mode: 'upto', n: 2 },
          selfVote: true,
          options: ['Daniel Reyes', 'Owen Parker', 'Leonard Brandt', 'Nicholas Fischer', 'Lucas Hart', 'Emma Novak'].map((n) => ({
            id: personOptionId(n),
            text: n,
            person: n,
          })),
        },
        votes: {
          [personOptionId('Daniel Reyes')]: { 'owen-parker': 'Owen Parker', 'emma-novak': 'Emma Novak', 'nicholas-fischer': 'Nicholas Fischer' },
          [personOptionId('Owen Parker')]: { 'daniel-reyes': 'Daniel Reyes', 'grace-molina': 'Grace Molina', 'priya-mehta': 'Priya Mehta' },
          [personOptionId('Leonard Brandt')]: { 'daniel-reyes': 'Daniel Reyes', 'lucas-hart': 'Lucas Hart' },
          [personOptionId('Nicholas Fischer')]: { 'owen-parker': 'Owen Parker', 'arjun-mehta': 'Arjun Mehta' },
        },
      }),
      msg(55, 'Nicholas Fischer', 'Which three should we practice most?', {
        poll: {
          question: 'Which 3 things should we practice most this week? Pick exactly 3',
          kind: 'choices',
          multi: true,
          pick: { mode: 'exact', n: 3 },
          options: [
            { id: 'a', text: 'Intake' },
            { id: 'b', text: 'Lift' },
            { id: 'c', text: 'Auto' },
            { id: 'd', text: 'Parking' },
            { id: 'e', text: 'Driver practice' },
          ],
        },
        votes: {
          a: { 'daniel-reyes': 'Daniel Reyes', 'owen-parker': 'Owen Parker', 'emma-novak': 'Emma Novak', 'priya-mehta': 'Priya Mehta' },
          b: { 'daniel-reyes': 'Daniel Reyes', 'emma-novak': 'Emma Novak' },
          c: { 'daniel-reyes': 'Daniel Reyes', 'owen-parker': 'Owen Parker', 'priya-mehta': 'Priya Mehta', 'arjun-mehta': 'Arjun Mehta' },
          d: { 'owen-parker': 'Owen Parker', 'arjun-mehta': 'Arjun Mehta' },
          e: { 'emma-novak': 'Emma Novak', 'priya-mehta': 'Priya Mehta', 'arjun-mehta': 'Arjun Mehta' },
        },
      }),
      msg(30, 'Leonard Brandt', '@Asher Mosseri can you check the auto path before practice?', {
        mentions: ['Asher Mosseri'],
        taskIds: [tasks[1].id],
      }),
    ],
    assembly: [msg(60, 'Priya Mehta', 'Intake side plates are printed')],
    programming: [
      msg(
        240,
        'Emma Novak',
        '## Auto plan for Saturday\n- **Left start:** score preload, park\n- *Right start:* 2 samples\n> Test both before 5pm\n-# updated after Tuesday practice',
        {
          pinned: true,
          pinnedBy: 'Asher Mosseri',
          pinnedAt: now - 200 * 60000,
        },
      ),
      msg(90, 'Nicholas Fischer', 'Which day works for the code review?', {
        poll: {
          question: 'Which day works for the code review?',
          multi: false,
          options: [
            { id: 'a', text: 'Thursday' },
            { id: 'b', text: 'Friday' },
            { id: 'c', text: 'Saturday' },
          ],
        },
        votes: {
          a: { 'emma-novak': 'Emma Novak' },
          c: { 'nicholas-fischer': 'Nicholas Fischer', 'asher-mosseri': 'Asher Mosseri' },
        },
      }),
      msg(20, 'Nicholas Fischer', 'Odometry docs: https://gm0.org/en/latest/docs/software/concepts/odometry.html ||spoiler: it works now||', {
        preview: {
          url: 'https://gm0.org/en/latest/docs/software/concepts/odometry.html',
          site: 'gm0.org',
          title: 'Odometry — Game Manual 0',
          description: 'A guide to odometry for FTC robots: dead wheels, localization, and tuning.',
        },
      }),
    ],
    'dm:asher-mosseri--leonard-brandt': [msg(15, 'Leonard Brandt', 'hey, can you send me the intake CAD link?', { byUid: 'leonard' })],
    'dm:leonard-brandt--grace-molina': [msg(20, 'Grace Molina', 'Can you take a few photos of the new intake for the portfolio?')],
  };
  const dms = [
    {
      id: 'asher-mosseri--leonard-brandt',
      people: ['Asher Mosseri', 'Leonard Brandt'],
      name: '',
      createdBy: 'Leonard Brandt',
      createdAt: now - 15 * 60000,
      lastAt: now - 15 * 60000,
      lastBy: 'Leonard Brandt',
      lastText: 'hey, can you send me the intake CAD link?',
    },
    {
      id: 'leonard-brandt--grace-molina',
      people: ['Leonard Brandt', 'Grace Molina'],
      name: '',
      createdBy: 'Grace Molina',
      createdAt: now - 20 * 60000,
      lastAt: now - 20 * 60000,
      lastBy: 'Grace Molina',
      lastText: 'Can you take a few photos of the new intake for the portfolio?',
    },
  ];
  const profiles = [
    {
      id: 'daniel-reyes',
      name: 'Daniel Reyes',
      status: { emoji: '🔧', text: 'at the lab' },
      decoration: 'crown',
      effect: 'sparkles',
      nameStyle: { font: 'chunky', colors: ['#f97316', '#db2777'] },
      theme: { a: '#f97316', b: '#7c3aed' },
      about: 'Team management, logistics, and assembly. Ask me about parts orders.',
      pronouns: 'he/him',
      updatedAt: now,
    },
    {
      id: 'emma-novak',
      name: 'Emma Novak',
      status: { emoji: '💻', text: 'tuning auto' },
      decoration: 'rainbow',
      nameStyle: { font: 'script', colors: ['#22c55e'] },
      about: 'Programming. Autonomous is my thing.',
      updatedAt: now,
    },
  ];
  const robot = {
    versions: [
      { id: 'sample-1', name: 'v1 – original robot', notes: 'Built-in sample model', sample: 1, by: 'Arjun Mehta', at: now - 6 * day },
      { id: 'sample-2', name: 'v2 – raised intake + claw', notes: 'Built-in sample model', sample: 2, by: 'Lucas Hart', at: now - day },
    ],
    pins: [
      {
        id: uid(),
        versionId: 'sample-2',
        key: 'Intake/Intake Roller',
        point: [0, 0.028, 0],
        text: 'Roller slips on the hex shaft, add a set screw',
        taskId: tasks[0].id,
        partId: '',
        resolved: false,
        by: 'Leonard Brandt',
        byUid: 'Leonard Brandt',
        at: now - 3 * 3600000,
      },
      {
        id: uid(),
        versionId: 'sample-2',
        key: 'Electronics/Battery',
        point: [0, 0.03, 0],
        text: 'Can the battery slide out the back? It takes two people to swap it now.',
        taskId: '',
        partId: '',
        state: 'doing',
        resolved: false,
        by: 'Lucas Hart',
        byUid: 'Lucas Hart',
        at: now - 20 * 3600000,
      },
      {
        id: uid(),
        versionId: 'sample-1',
        key: 'Lift/Lift Stage 2 R',
        point: [0, 0, 0],
        text: 'Lift rubs at the top',
        taskId: '',
        partId: '',
        resolved: true,
        by: 'Arjun Mehta',
        byUid: 'Arjun Mehta',
        at: now - 5 * day,
      },
    ],
    layouts: [
      {
        id: uid(),
        versionId: 'sample-2',
        name: 'Battery at the back',
        transforms: { 'Electronics/Battery': { p: [0.0889, 0.0965, 0.1778], q: [0, 0, 0, 1] } },
        hidden: [],
        by: 'Lucas Hart',
        byUid: 'Lucas Hart',
        at: now - 19 * 3600000,
      },
    ],
  };
  // Sample notifications, the same for whoever the demo signs in as.
  const inbox = [
    // What the queue alert looks like (the real one is sent by the queueAlert function).
    {
      id: uid(),
      type: 'queue',
      title: 'Match 9 in 20 min',
      body: 'Time to queue — start the checklist',
      open: 'view:today',
      at: now - 60000,
      read: false,
    },
    {
      id: uid(),
      type: 'announcement',
      title: 'Announcement from Daniel',
      body: chat.announcements?.[0]?.text || 'Team meeting Friday',
      open: 'chat:announcements',
      at: now - 2 * 3600000,
      read: false,
    },
    {
      id: uid(),
      type: 'assigned',
      title: 'Asher gave you a task',
      body: tasks[0].title,
      open: `task:${tasks[0].id}`,
      at: now - 5 * 3600000,
      read: false,
    },
    {
      id: uid(),
      type: 'mention',
      title: 'Owen mentioned you in #assembly',
      body: 'Can you check the drivetrain bolts?',
      open: 'chat:assembly',
      at: now - day,
      read: true,
    },
    { id: uid(), type: 'due', title: 'Due tomorrow', body: tasks[1].title, open: `task:${tasks[1].id}`, at: now - 1.5 * day, read: true },
  ];
  const shifts = demoShifts(now);
  const lab = demoLabLog(shifts, tasks);
  // 4.0: Asher's lunch shift today just ended and isn't logged yet, so
  // Today shows the "Log what you did" card.
  // (Kept on today's date even just after midnight.)
  const dawn = new Date(now).setHours(0, 1, 0, 0);
  const begun = Math.max(dawn, now - 100 * 60000);
  const ended = Math.min(now, Math.max(begun + 45 * 60000, now - 55 * 60000));
  shifts.push({ id: uid(), person: 'Asher Mosseri', start: begun, end: ended, auto: 'lunch', autoEndedAt: ended, note: '', subteam: 'Programming', taskIds: [], createdBy: 'Asher Mosseri' });
  return {
    tasks,
    activity,
    people: [],
    milestones,
    // The roster and org chart, as seeded in Firestore (demoRoster.js).
    roles: demoRoles(),
    renames: { ...DEMO_RENAMED },
    parts,
    checklists,
    runs,
    chat: { ...chat, 'lab-log': lab.posts },
    labLogs: lab.logs,
    checkins: demoCheckins(now),
    // How often the team taps each lab log chip (labChips/counts for real).
    labChips: { 'coding-test': 6, 'mech-fixed': 4, 'elec-cables': 3, 'gen-helped': 2 },
    robot,
    inbox,
    dms,
    profiles,
    channels: [],
    emoji: [],
    stickers: [],
    shifts,
    shiftPlans: demoPlans(),
    shiftRequests: demoShiftRequests(shifts, now),
    requests: [
      {
        id: uid(),
        text: 'A timer for driver practice that logs the run in the Match Log when it ends.',
        by: 'Grace Molina',
        at: now - 26 * 3600000,
        status: 'planned',
        votes: { 'Grace Molina': true, 'Owen Parker': true, 'Nicholas Fischer': true },
        reply: 'Good one. Adding it after the next competition.',
        updatedBy: 'Asher Mosseri',
      },
      {
        id: uid(),
        text: 'Dark mode for the robot viewer',
        by: 'Owen Parker',
        at: now - 4 * 86400000,
        status: 'done',
        votes: { 'Owen Parker': true },
        reply: 'Added in 2.2.',
        updatedBy: 'Asher Mosseri',
      },
    ],
  };
}

// Sample shifts: a few past ones this week and last, and Leonard at the lab now.
// Sample lab logs for the sample shifts that already ended, and #lab-log's
// post for each of those days (the onLabLog function makes these for real).
function demoLabLog(shifts, tasks) {
  const NOTES = {
    'Asher Mosseri': [
      'Tuned the autonomous path for the left start. It hits the backdrop 4 out of 5 times now.',
      'Planned the next two weeks with the leads and updated the milestones.',
    ],
    'Daniel Reyes': ['Mounted the shooter and re-tightened the drivetrain set screws.'],
    'Owen Parker': ['Labeled every wire on the Control Hub and redid the battery connector.'],
    'Leonard Brandt': ['Rebuilt the drivetrain: new bearings on the left side, and it drives straight again.'],
    'Grace Molina': ['Finished the intake roller CAD and exported the plates for cutting.'],
    'Nicholas Fischer': ['Started the arm pivot in CAD.'],
  };
  const extra = {
    'Asher Mosseri': { next: 'Try the right start, and record a video for the portfolio.' },
    'Owen Parker': { blockers: 'Waiting on the new Anderson connectors to arrive.' },
    'Leonard Brandt': { next: 'Check the motor temperatures after a full match run.' },
  };
  // Logged with taps (person|n: their nth most recent log).
  const TAPPED = {
    'Asher Mosseri|0': {
      areas: ['coding'],
      tasks: [
        ['Tune autonomous path for left start', 'progress'],
        ['Fix drivetrain drift in TeleOp', 'started'],
      ],
      note: 'Tuned auto, tested on the robot. Left start hits the backdrop 4 out of 5 times.',
      chips: ['coding-auto', 'coding-test'],
    },
    'Daniel Reyes|0': {
      areas: ['assembly', 'mechanical'],
      tasks: [['Mount the new shooter on the robot', 'progress']],
      note: 'Mounted parts on the robot, tightened / replaced screws',
      chips: ['asm-mounted', 'asm-screws'],
      with: ['Owen Parker'],
    },
    'Grace Molina|0': {
      areas: ['cad'],
      tasks: [['Finish intake roller CAD', 'done']],
      note: 'Modeled a part, exported for printing. The roller plates are ready to cut.',
      chips: ['cad-part', 'cad-print'],
      with: ['Nicholas Fischer'],
    },
    'Owen Parker|0': {
      areas: ['electrical', 'assembly'],
      tasks: [
        ['Cable-manage the shooter wiring', 'progress'],
        ['Mount the new shooter on the robot', 'stuck', 'Waiting on the new Anderson connectors'],
      ],
      note: 'Wired, cable managed',
      chips: ['elec-wired', 'elec-cables'],
      with: ['Daniel Reyes'],
    },
  };
  const logs = [];
  const used = {};
  for (const sh of shifts.filter((x) => x.end)) {
    const day = dayOf(sh.start);
    const id = `${day}_${personId(sh.person)}`;
    if (logs.some((l) => l.id === id)) continue;
    const i = (used[sh.person] = (used[sh.person] ?? -1) + 1);
    const notes = NOTES[sh.person] || ['Helped out around the lab.'];
    const mine = tasks.filter((t) => (t.assignees || []).includes(sh.person)).slice(0, 1);
    const tapped = TAPPED[`${sh.person}|${i}`];
    if (tapped) {
      const picks = tapped.tasks.map(([title, outcome, blocker = '']) => {
        const t = tasks.find((x) => x.title === title);
        return { id: t?.id || null, title, area: t ? taskArea(t) : tapped.areas[0], outcome, blocker };
      });
      logs.push({
        id,
        day,
        person: sh.person,
        uid: 'demo',
        ...logFields({ areas: tapped.areas, picks, note: tapped.note, chips: tapped.chips || [], photos: [], voice: null, workedWith: tapped.with || [] }),
        shiftIds: [sh.id],
        at: sh.end,
      });
      continue;
    }
    logs.push({
      id,
      day,
      person: sh.person,
      uid: 'demo',
      note: notes[i % notes.length],
      taskIds: mine.map((t) => t.id),
      doneTaskIds: [],
      photos: [],
      blockers: i === 0 ? extra[sh.person]?.blockers || '' : '',
      next: i === 0 ? extra[sh.person]?.next || '' : '',
      at: sh.end,
    });
  }
  const days = [...new Set(logs.map((l) => l.day))].sort();
  const posts = days.map((day) => {
    const mine = logs.filter((l) => l.day === day);
    const people = mine.map((l) => l.person);
    return {
      id: `labday-${day}`,
      text: `🧪 Lab log: ${people.join(', ')}`,
      by: 'Trotbot',
      byUid: 'trotbot',
      bot: true,
      at: Math.min(...mine.map((l) => l.at)),
      cmd: { name: 'labday', day, people },
      mentions: [],
      taskIds: [],
      replyTo: null,
      reactions: {},
    };
  });
  return { logs, posts };
}

function demoShifts(now) {
  const h = 3600000;
  const day = (n, hour) => {
    const d = new Date(now - n * 86400000);
    d.setHours(hour, 0, 0, 0);
    return d.getTime();
  };
  const s = (person, start, hours, extra = {}) => ({
    id: uid(),
    person,
    start,
    end: hours == null ? null : start + hours * h,
    note: '',
    subteam: '',
    taskIds: [],
    createdBy: person,
    ...extra,
  });
  return [
    s('Leonard Brandt', now - 1.4 * h, null, { subteam: 'Mechanical' }),
    s('Owen Parker', now - 2.5 * h, 1.5, { subteam: 'Electrical' }),
    s('Asher Mosseri', day(1, 15), 3, { subteam: 'Programming', note: 'Tuned the autonomous path' }),
    s('Daniel Reyes', day(1, 15), 2.5, { subteam: 'Assembly', note: 'Shooter mount' }),
    s('Owen Parker', day(1, 16), 2),
    s('Leonard Brandt', day(2, 15), 3.5, { subteam: 'Mechanical', note: 'Drivetrain rebuild' }),
    s('Grace Molina', day(3, 15), 2, { subteam: 'CAD' }),
    s('Asher Mosseri', day(8, 15), 4, { subteam: 'Team Management' }),
    s('Nicholas Fischer', day(8, 15), 3, { subteam: 'CAD', autoEnded: true }),
  ];
}
// Lab check-ins on the same weekday for the last three weeks, and one today
// that everyone but Asher already answered. With 4.0, Asher's usual (lunch)
// is one button on Today; without it nobody gets a pop-up.
const DEMO_USUAL = {
  'Asher Mosseri': { lunch: true, after: false },
  'Leonard Brandt': { lunch: false, after: true },
  'Owen Parker': { lunch: true, after: true },
  'Daniel Reyes': { lunch: true, after: false },
  'Grace Molina': { lunch: false, after: true },
  'Nicholas Fischer': { lunch: false, after: false },
};
function demoCheckins(now) {
  const today = dayOf(now); // the app's "today" is the phone's day
  const answers = (n, skip = []) =>
    Object.fromEntries(ROSTER.filter((p) => !skip.includes(p)).map((p, i) => [p, { ...(DEMO_USUAL[p] || { lunch: i % 2 === 0, after: i % 3 === 0 }), at: now - n * 86400000 }]));
  const ask = (n, skip) => ({
    id: n ? `demo-checkin-${n}` : 'demo-checkin-today',
    date: addDay(today, -n),
    question: 'Who’s going to the lab today?',
    slots: ['lunch', 'after'],
    answers: answers(n, skip),
    by: 'Daniel Reyes',
    at: now - n * 86400000 - 3 * 3600000,
  });
  return [ask(21), ask(14), ask(7), ask(0, ['Asher Mosseri'])];
}
// Owen asking for his shift yesterday to be 30 minutes longer, so team
// management has one to approve.
function demoShiftRequests(shifts, now) {
  const s = shifts.find((x) => x.person === 'Owen Parker' && x.end);
  if (!s) return [];
  return [
    {
      id: uid(),
      kind: 'extend',
      person: s.person,
      shiftId: s.id,
      start: s.start,
      end: s.end + 1800000,
      oldStart: s.start,
      oldEnd: s.end,
      note: 'Forgot to clock out, stayed to help with wiring',
      status: 'pending',
      by: s.person,
      at: now - 3 * 3600000,
    },
  ];
}
function demoPlans() {
  const iso = (n) => {
    const d = new Date(Date.now() + n * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  return [
    {
      id: uid(),
      date: iso(1),
      start: '15:30',
      end: '18:00',
      title: 'Build session',
      subteam: '',
      people: { 'Leonard Brandt': 'in', 'Daniel Reyes': 'in' },
    },
    {
      id: uid(),
      date: iso(3),
      start: '15:30',
      end: '17:30',
      title: 'Driver practice',
      subteam: 'Programming',
      people: { 'Owen Parker': 'out' },
    },
  ];
}

// Demo uploads: version id -> object URL (not saved across reloads).
const demoFiles = new Map();

const dataUrl = (blob) =>
  new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(blob);
  });

const findMsg = (conv, id) => (state.chat[conv] || []).find((m) => m.id === id);
function updateMsg(conv, id, fn) {
  state.chat = { ...state.chat, [conv]: (state.chat[conv] || []).map((m) => (m.id === id ? fn(m) : m)) };
  commit();
}

function demoPreview(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  return { url, site: host, title: `A page on ${host}`, description: 'Link previews are made by the server on the real board.' };
}

// A sample event around now: one match played and scored, one just played
// waiting for its score, and the next few coming up. Re-made once they're all
// more than half a day old. Also the drive team and the "before queueing"
// checklist the pit screen uses.
const DEMO_EVENT = 'DEMO';
function demoMatchesStale() {
  const list = state.matches;
  return !list || (list.length > 0 && list.every((m) => m.event === DEMO_EVENT && m.time && m.time < Date.now() - 12 * 3600000));
}
function seedDemoMatches() {
  const min = 60000;
  const base = Math.round(Date.now() / (5 * min)) * 5 * min;
  const m = (number, offset, alliance, partners, opponents, extra = {}) => {
    const label = matchLabel('qual', number);
    return { id: matchId(DEMO_EVENT, label), event: DEMO_EVENT, label, level: 'qual', number, time: base + offset * min, alliance, partners, opponents, source: 'typed', ...extra };
  };
  state.matches = [
    m(2, -95, 'blue', [24601], [11115, 8565], { ours: { auto: 25, teleop: 62, endgame: 20, total: 107, by: 'Owen Parker', at: base - 85 * min }, result: 'win' }),
    m(6, -35, 'red', [16236], [9794, 20409]),
    m(9, 22, 'red', [7244], [14270, 3491]),
    m(14, 70, 'blue', [19055], [23122, 12454]),
    m(19, 118, 'red', [5961], [16626, 21229]),
    m(23, 165, 'blue', [9773], [18421, 6022]),
  ];
  state.settings = {
    ...(state.settings || {}),
    compEvent: state.settings?.compEvent || { code: DEMO_EVENT, name: 'Demo Qualifier' },
    driveTeam: state.settings?.driveTeam || { coach: 'Asher Mosseri', drivers: ['Daniel Reyes', 'Owen Parker'], human: '' },
    // The practice score the "Before the event" card on Today measures against.
    runGoal: state.settings?.runGoal ?? 120,
  };
  if (!(state.checklists || []).some(isQueueChecklist)) {
    const list = STARTER_CHECKLISTS.find(isQueueChecklist);
    state.checklists = [...(state.checklists || []), { id: uid(), title: list.title, items: starterItems(list), createdAt: Date.now() }];
  }
}

// Six sample batteries: one on the robot (put on for the last match played),
// two charged (one rested longer), one charging, one waiting, one retired.
function seedDemoBatteries() {
  const min = 60000;
  const now = Date.now();
  const hist = (...steps) => steps.map(([ago, by, status, match]) => ({ at: now - ago * min, by, status, ...(match ? { match } : {}) }));
  const make = (label, color, order, steps) => {
    const history = hist(...steps);
    const last = history.at(-1);
    return {
      id: `bat${label}`,
      label,
      color,
      order,
      status: last.status,
      statusAt: last.at,
      statusBy: last.by,
      match: last.status === 'robot' ? last.match || '' : '',
      history,
      createdAt: now - 20 * 86400000,
      createdBy: 'Asher Mosseri',
    };
  };
  return [
    make('1', 'red', 1, [[300, 'Owen Parker', 'charged'], [150, 'Owen Parker', 'robot', 'Q2'], [100, 'Daniel Reyes', 'needs'], [60, 'Owen Parker', 'charging'], [25, 'Owen Parker', 'charged']]),
    make('2', 'blue', 2, [[400, 'Leonard Brandt', 'charged'], [75, 'Daniel Reyes', 'robot', 'Q6']]),
    make('3', 'green', 3, [[500, 'Leonard Brandt', 'charged']]),
    make('4', 'yellow', 4, [[240, 'Owen Parker', 'robot', 'Q1'], [190, 'Owen Parker', 'needs'], [45, 'Leonard Brandt', 'charging']]),
    make('5', 'purple', 5, [[200, 'Daniel Reyes', 'needs']]),
    make('6', 'gray', 6, [[600, 'Asher Mosseri', 'charged'], [30, 'Asher Mosseri', 'retired']]),
  ];
}

// ---------- checklists 3.3: what the server does on the real board ----------
// (functions/checklists.js): a note to someone given an item, the run saved
// and ticks cleared by auto-reset, runs trimmed to RUNS_KEPT, and an item
// ticked when the task made from it is done.
function editChecklist(id, fields = {}, remove = []) {
  const before = (state.checklists || []).find((c) => c.id === id);
  if (!before) return;
  const after = CL.applyFields(before, fields, remove);
  state.checklists = state.checklists.map((c) => (c.id === id ? after : c));
  const keys = new Set(state.checklistAssigns || []);
  for (const { item, who, by } of CL.newAssignees(before, after)) {
    const key = `${item.id}_${who}_${item.assignedAt || 0}`;
    if (keys.has(key)) continue;
    keys.add(key);
    if (who === by) continue;
    state.inbox = [
      {
        id: uid(),
        type: 'checklist',
        title: `${(by || 'Someone').split(' ')[0]} gave you a checklist item`,
        body: `${item.text} · ${after.title}`,
        open: `checklist:${id}/${item.id}`,
        at: Date.now(),
        read: false,
        to: who,
      },
      ...(state.inbox || []),
    ];
  }
  state.checklistAssigns = [...keys].slice(-500);
  commit();
}
function addDemoRun(listId, run) {
  const runs = [run, ...(state.checklistRuns?.[listId] || []).filter((r) => r.id !== run.id)].sort((a, b) => b.at - a.at);
  state.checklistRuns = { ...state.checklistRuns, [listId]: runs.slice(0, CL.RUNS_KEPT) };
}
let demoTickTimer = null;
function demoChecklistTick() {
  if (!demoTickTimer && typeof setInterval === 'function') demoTickTimer = setInterval(demoChecklistTick, 60000);
  const now = Date.now();
  const today = teamDay(now);
  const lists = state.checklists || [];
  const round = CL.currentRound({ matches: state.matches || [], settings: state.settings || {}, checklists: lists, now });
  let changed = false;
  state.checklists = lists.map((c) => {
    const due = CL.dailyDue(c, today);
    if (due === 'stamp') return (changed = true), { ...c, lastReset: today };
    if (due === 'reset') {
      changed = true;
      const items = Object.values(c.items || {});
      if (items.some((i) => i.done)) addDemoRun(c.id, { id: CL.dayRunId(c.lastReset), ...CL.runRecord(c, { at: now, reason: 'daily' }) });
      return { ...CL.applyFields(c, CL.uncheckFields(items)), lastReset: today };
    }
    let next = c;
    for (const [r, items] of Object.entries(CL.staleRounds(c, round, now))) {
      changed = true;
      const m = (state.matches || []).find((x) => x.id === r);
      addDemoRun(c.id, { id: CL.roundRunId(r, items), ...CL.runRecord(next, { at: now, reason: 'match', round: r, label: m?.label || '' }) });
      next = CL.applyFields(next, CL.uncheckFields(items));
    }
    return next;
  });
  if (changed) commit();
}
function demoTaskDone(task, by) {
  const ref = task?.fromList;
  if (!ref?.item) return;
  const list = (state.checklists || []).find((c) => c.items?.[ref.item]);
  const item = list?.items[ref.item];
  const round = CL.currentRound({ matches: state.matches || [], settings: state.settings || {}, checklists: state.checklists, now: Date.now() });
  if (!item || CL.isDone(list, item, round)) return;
  editChecklist(list.id, {
    [`items.${item.id}.done`]: true,
    [`items.${item.id}.doneBy`]: by,
    [`items.${item.id}.doneAt`]: Date.now(),
    [`items.${item.id}.doneRound`]: round,
  });
}

let state;
try {
  state = JSON.parse(localStorage.getItem(KEY)) || seed();
} catch {
  state = seed();
}
if (!state.marketSeeded) seedMarket();
// The lab location check: a made-up spot in the ocean (never the real lab),
// set but switched off, so team management can try it.
if (!state.labSpotSeeded) {
  state.labSpot = { lat: 30.5, lng: -70.25 };
  state.settings = { ...(state.settings || {}), locCheck: { on: false, set: true, radius: 75, since: 0 } };
  state.labSpotSeeded = 1;
}
if (!state.scoutSeeded) seedScout();
if (!state.scout2Seeded) seedScout2();
if (state.scout2Seeded < 3) seedScout3();
if (!state.petsFamilySeeded) seedPetFamily();
// The Lab log page (4.0, demoLabPage.js): weeks of logs, comments, reactions and missing logs.
if (!state.labPageSeeded) seedLabPage(state, uid);
// Kudos (4.0, demoKudos.js): a few made-up ones so the profiles aren't empty.
if (!state.kudosSeeded) seedKudos(state);
// Someone new waiting for team management to let them in (Roster, Today).
if (!state.joinSeeded) {
  state.joinRequests = [{ id: 'riley-chen', name: 'Riley Chen', at: Date.now() - 25 * 60000 }];
  state.joinSeeded = 1;
}

// 4.0's chat list: #arcade busy with 12 new messages (one folded row),
// channels nobody has posted in for over a week (Quiet channels), a mention
// for Leonard, and some unread to start with (the read marks every demo
// person shares here; the real app keeps them per person).
if (!state.chat40Seeded) {
  const now = Date.now();
  const min = 60000;
  const line = (minsAgo, by, text, extra = {}) => ({ id: uid(), text, by, byUid: by, at: now - minsAgo * min, mentions: [], taskIds: [], replyTo: null, photo: null, reactions: {}, ...extra });
  const add = (conv, msgs) => {
    state.chat = { ...(state.chat || {}), [conv]: [...((state.chat || {})[conv] || []), ...msgs].sort((a, b) => a.at - b.at) };
  };
  add('arcade', [
    line(95, 'Owen Parker', 'who’s up for checkers after practice?'),
    line(93, 'Lucas Hart', 'I’m in'),
    line(90, 'Arjun Mehta', 'me too, winner plays me'),
    line(84, 'Emma Novak', 'the jackpot is huge today 👀'),
    line(80, 'Owen Parker', 'I bought 3 tickets'),
    line(72, 'Nicholas Fischer', 'Parts Empire tonight? we need 4'),
    line(70, 'Priya Mehta', 'count me in'),
    line(66, 'Grace Molina', 'same'),
    line(52, 'Lucas Hart', 'gg Owen 😤'),
    line(50, 'Owen Parker', 'rematch tomorrow'),
    line(35, 'Arjun Mehta', 'Reversi is way harder than it looks'),
    line(12, 'Emma Novak', 'starting Parts Empire in 5'),
  ]);
  add('parts', [line(12 * 24 * 60, 'Daniel Reyes', 'Order list for the season is in the Parts tab')]);
  add('cad', [line(10 * 24 * 60, 'Arjun Mehta', 'Uploaded the new intake STEP to the drive')]);
  add('electrical', [line(15 * 24 * 60, 'Lucas Hart', 'Rewired the control hub, labels are on every port')]);
  add('team-management', [line(9 * 24 * 60, 'Daniel Reyes', 'Budget sheet is updated through November')]);
  add('mechanical', [
    line(8 * 24 * 60, 'Owen Parker', 'Lift string replaced'),
    line(25, 'Grace Molina', '@Leonard Brandt can you bring the spare bearings tomorrow?', { mentions: ['Leonard Brandt'] }),
  ]);
  state.chatReads = {
    ...(state.chatReads || {}),
    announcements: now - 60 * min,
    general: now - 100 * min,
    programming: now - 30 * min,
    arcade: now - 2 * 60 * min,
    mechanical: now - 60 * min,
    assembly: now - 50 * min,
  };
  state.chat40Seeded = 1;
}

// The owner's Usage page: a few days in Pet City and some practice in Learn.
if (!state.usageSeeded) {
  const dayAgo = (n) => teamDay(Date.now() - n * 86400000);
  const visits = [
    ['Grace Molina', 0],
    ['Leonard Brandt', 1],
    ['Grace Molina', 3],
    ['Leonard Brandt', 9],
  ];
  const seeded = visits.map(([person, n]) => [`${dayAgo(n)}_${personId(person)}`, { day: dayAgo(n), person, at: Date.now() - n * 86400000 }]);
  state.cityVisits = { ...Object.fromEntries(seeded), ...state.cityVisits };
  const answers = { 'Grace Molina': { [dayAgo(0)]: 6, [dayAgo(2)]: 11, [dayAgo(8)]: 4 }, 'Leonard Brandt': { [dayAgo(1)]: 3, [dayAgo(12)]: 9 } };
  const blank = { banks: {}, pending: {}, stats: {}, auto: {}, daily: {}, secrets: {} };
  state.quiz = { ...state.quiz };
  for (const [name, days] of Object.entries(answers)) state.quiz[name] = { ...blank, ...state.quiz[name], days: { ...days, ...state.quiz[name]?.days } };
  state.usageSeeded = 1;
}

// 3.7: the robot wishlist (functions/shared/wishlist.js): a handful of
// wishes across the categories, with votes and every status. The servo is
// linked both ways to the Smart Robot Servo in Parts (ordered).
if (!state.wishSeeded) {
  const now = Date.now();
  const h = 3600000;
  const votes = (...names) => Object.fromEntries(names.map((n) => [n, true]));
  const w = (name, category, by, ago, extra = {}) => ({
    id: uid(),
    ...wishlist.newWish({ name, category, why: '', url: '', price: null, qty: 1, priority: 'want', subteam: '', ...extra }, { name: by, uid: 'demo' }),
    createdAt: now - ago * h,
    updatedAt: now - ago * h,
    ...extra,
    url: wishlist.normalizeUrl(extra.url),
  });
  const moved = (status, by, agoH, reason = '') => ({ status, statusBy: by, statusAt: now - agoH * h, reason });
  const servo = (state.parts || []).find((p) => /Smart Robot Servo/.test(p.name));
  const servoWish = w('REV Smart Robot Servo', 'arm', 'Nicholas Fischer', 200, {
    why: 'The claw wrist needs a stronger servo than the one we have.',
    url: 'https://www.revrobotics.com/rev-41-1097/',
    price: 34,
    qty: 3,
    priority: 'need',
    subteam: 'Assembly',
    votes: votes('Leonard Brandt'),
    ...moved('ordered', 'Asher Mosseri', 90),
    partId: servo?.id || '',
  });
  if (servo) state.parts = state.parts.map((p) => (p.id === servo.id ? { ...p, wishId: servoWish.id } : p));
  state.wishes = [
    w('goBILDA 5203 motor, 435 RPM', 'drivetrain', 'Owen Parker', 30, {
      why: 'Faster drive for cycling to the basket. Our 312s feel slow in matches.',
      url: 'https://www.gobilda.com/5203-series-yellow-jacket-planetary-gear-motor-13-7-1-ratio-24mm-length-8mm-rex-shaft-435-rpm-3-3-5v-encoder/',
      price: 41.99,
      qty: 4,
      priority: 'need',
      subteam: 'Mechanical',
      votes: votes('Daniel Reyes', 'Leonard Brandt', 'Nicholas Fischer'),
      ...moved('approved', 'Asher Mosseri', 6),
    }),
    w('Mecanum wheel set, 104 mm', 'drivetrain', 'Daniel Reyes', 52, {
      why: 'Strafing would make lining up with the submersible so much easier.',
      url: 'gobilda.com/104mm-mecanum-wheel-set',
      price: 129.99,
      priority: 'want',
      subteam: 'Mechanical',
      votes: votes('Owen Parker', 'Arjun Mehta'),
    }),
    w('Compliant wheels for the intake (2-pack)', 'intake', 'Leonard Brandt', 20, {
      why: 'They grab samples faster than the rubber bands and don’t snap.',
      url: 'https://www.andymark.com/products/2-in-compliant-wheels',
      price: 14.99,
      qty: 3,
      priority: 'want',
      subteam: 'Mechanical',
      votes: votes('Owen Parker', 'Nicholas Fischer', 'Grace Molina', 'Asher Mosseri'),
    }),
    servoWish,
    w('Viper slide kit, 2 stages', 'arm', 'Nicholas Fischer', 70, {
      why: 'A second lift stage so we can reach the high basket.',
      url: 'https://www.gobilda.com/viper-slide-kit/',
      price: 89.99,
      qty: 2,
      priority: 'need',
      subteam: 'Assembly',
      votes: votes('Owen Parker', 'Daniel Reyes'),
      ...moved('approved', 'Daniel Reyes', 30),
    }),
    w('Limelight 3A camera', 'sensors', 'Emma Novak', 96, {
      why: 'Find samples on the field in auto without guessing.',
      url: 'https://limelightvision.io/products/limelight-3a',
      price: 199,
      priority: 'nice',
      subteam: 'Programming',
      votes: votes('Arjun Mehta', 'Leonard Brandt', 'Owen Parker', 'Grace Molina', 'Lucas Hart'),
    }),
    w('REV Color Sensor V3', 'sensors', 'Arjun Mehta', 400, {
      why: 'Tell red and blue samples apart in the intake.',
      url: 'https://www.revrobotics.com/rev-31-1557/',
      price: 29.99,
      qty: 2,
      priority: 'want',
      subteam: 'Programming',
      votes: votes('Emma Novak'),
      ...moved('got', 'Asher Mosseri', 150),
    }),
    w('Second Control Hub for testing code', 'electronics', 'Emma Novak', 10, {
      why: 'Programmers can test while the robot is being rebuilt.',
      url: 'https://www.revrobotics.com/rev-31-1595/',
      price: 269.99,
      priority: 'want',
      subteam: 'Programming',
      votes: votes('Arjun Mehta'),
    }),
    w('Two more batteries and a charger', 'electronics', 'Owen Parker', 120, {
      why: 'We run out of charged batteries at long practices.',
      price: 49.99,
      qty: 2,
      priority: 'need',
      subteam: 'Electrical',
      votes: votes('Leonard Brandt', 'Daniel Reyes', 'Priya Mehta'),
      ...moved('approved', 'Asher Mosseri', 48),
    }),
    w('Ball-end hex key set', 'tools', 'Grace Molina', 26, {
      why: 'Reaching the screws behind the lift is impossible with straight keys.',
      url: 'amazon.com/dp/B0000302Z4',
      price: 18.5,
      priority: 'nice',
      subteam: 'Assembly',
    }),
    w('Spare servo horns', 'spares', 'Leonard Brandt', 160, {
      why: 'We strip them every few weeks.',
      price: 9.99,
      qty: 4,
      priority: 'want',
      ...moved('notnow', 'Asher Mosseri', 100, 'We still have 6 in the bin. Ask again before the qualifier.'),
    }),
    w('Team hoodies with the horse logo', 'gear', 'Grace Molina', 4, {
      why: 'For competitions, so judges can spot us.',
      price: 35,
      qty: 14,
      priority: 'nice',
      subteam: 'Team Management',
      votes: votes('Leonard Brandt', 'Priya Mehta', 'Lucas Hart', 'Emma Novak', 'Owen Parker', 'Nicholas Fischer'),
    }),
  ];
  state.wishCats = null;
  state.wishSeeded = 1;
}

// 3.2.11: the season's competitions (settings/team.competitions): one that
// already happened and three coming up, around the day the demo starts.
// DEMO_FTC_EVENTS is what "Add from FTC Events" gets here: two already on
// the list (same code) and two new ones.
function demoCompDay(n) {
  return addDay(teamDay(Date.now()), n);
}
if (!state.compsSeeded) {
  state.settings = {
    ...(state.settings || {}),
    competitions: [
      { id: 'demo-scrim', name: 'Fall Scrimmage', kind: 'scrimmage', start: demoCompDay(-23), place: 'Brooklyn Tech, Brooklyn, NY', note: 'Practice matches, no awards.' },
      { id: 'demo-lm2', name: 'League Meet 2', kind: 'league', start: demoCompDay(12), place: 'Queens, NY', code: 'DEMOLM2' },
      { id: 'demo-q1', name: 'NYC Qualifier', kind: 'qualifier', start: demoCompDay(40), end: demoCompDay(41), place: 'New York, NY', code: 'DEMOQ1', note: 'Two days. Load-in at 7:30 on the first day.' },
      { id: 'demo-champ', name: 'State Championship', kind: 'championship', start: demoCompDay(96), end: demoCompDay(97), place: 'Albany, NY' },
    ],
  };
  state.compsSeeded = 1;
}
// 4.0's easier Tasks: a few more tasks so Mine shows every group (one
// overdue, some due this week, one finished this week) for Asher and Leonard,
// and finished work from yesterday and today for Trotbot's Done today post.
// League Meet 2 (in 12 days) has no milestone yet, so Milestones suggests one.
if (!state.easyTasksSeeded && Array.isArray(state.tasks)) {
  const now = Date.now();
  const day = 86400000;
  const iso = (n) => addDay(teamDay(now), n);
  const t = (title, extra) => ({
    id: uid(),
    ...newTaskDefaults({ title, ...extra }),
    createdAt: now - 4 * day,
    createdBy: extra.createdBy || 'Daniel Reyes',
    updatedAt: extra.completedAt || now - day,
    updatedBy: extra.updatedBy || extra.createdBy || 'Daniel Reyes',
    completedAt: extra.completedAt || null,
  });
  const added = [
    t('Charge and label all the batteries', { status: 'todo', assignees: ['Asher Mosseri'], subteam: 'Electrical', priority: 'medium', dueDate: iso(2) }),
    t('Review the portfolio drafts', { status: 'in_progress', assignees: ['Asher Mosseri'], subteam: 'Team Management', priority: 'high', dueDate: iso(5) }),
    t('Print the robot inspection checklist', { status: 'done', assignees: ['Asher Mosseri'], subteam: 'Team Management', completedAt: now - 2 * 3600000, createdBy: 'Asher Mosseri' }),
    t('Fix the intake jam on the left side', { status: 'todo', assignees: ['Leonard Brandt'], subteam: 'Mechanical', priority: 'high', dueDate: iso(-2), createdBy: 'Asher Mosseri' }),
    t('Sand the new side plates', { status: 'done', assignees: ['Leonard Brandt'], subteam: 'Mechanical', completedAt: now - day - 3600000, createdBy: 'Asher Mosseri' }),
    t('Tighten the drivetrain chains', { status: 'done', assignees: ['Owen Parker'], subteam: 'Assembly', completedAt: now - 3 * 3600000, createdBy: 'Asher Mosseri' }),
    t('Pack spare servos for the pit', { status: 'todo', assignees: ['Priya Mehta'], subteam: 'Assembly', dueDate: iso(9), createdBy: 'Asher Mosseri' }),
  ];
  state.tasks = [...state.tasks, ...added];
  state.activity = { ...(state.activity || {}) };
  for (const task of added) state.activity[task.id] = [{ id: uid(), type: 'created', by: task.createdBy, at: task.createdAt }];
  state.easyTasksSeeded = 1;
}
// Trotbot's Done today line in #general (functions/doneposts.js): one post a
// team day, after 8:45 PM, only if something was finished; yesterday's comes
// in when the demo opens. Same words and same id as the server's.
const DONE_AT = (20 * 60 + 45) * 60000;
function demoDonePosts(now = Date.now()) {
  const general = (state.chat || {}).general;
  if (!Array.isArray(general)) return false;
  let changed = false;
  for (const back of [1, 0]) {
    const day = addDay(teamDay(now), -back);
    const at = teamMidnight(day) + DONE_AT;
    if (at > now || general.some((m) => m.id === `doneday-${day}`)) continue;
    // Only what was finished by post time, like the real 8:45 PM run.
    const text = doneTodayText((state.tasks || []).filter((t) => !t.completedAt || t.completedAt <= at), day, { everyone: demoNames() });
    if (!text) continue;
    state.chat = { ...state.chat, general: [...state.chat.general, { id: `doneday-${day}`, text, by: 'Trotbot', byUid: 'trotbot', bot: true, at, four: true, kind: 'doneday', day, mentions: [], taskIds: [], replyTo: null, reactions: {}, photo: null }].sort((a, b) => a.at - b.at) };
    changed = true;
  }
  return changed;
}
// A milestone marked done: its shout-out, once (functions/doneposts.js).
function demoMilestoneShout(m, now = Date.now()) {
  const general = (state.chat || {}).general || [];
  if (general.some((x) => x.id === `msdone-${m.id}`)) return;
  const text = milestoneShout(m, { everyone: demoNames(), tasks: state.tasks || [] });
  state.chat = { ...state.chat, general: [...general, { id: `msdone-${m.id}`, text, by: 'Trotbot', byUid: 'trotbot', bot: true, at: now, four: true, kind: 'msdone', milestone: m.id, mentions: [], taskIds: [], replyTo: null, reactions: {}, photo: null }] };
}
let doneTimer = null;
function demoDoneTick() {
  if (!doneTimer && typeof setInterval === 'function') doneTimer = setInterval(demoDoneTick, 60000);
  if (demoDonePosts()) commit();
}
const demoFtcEvents = () => [
  { code: 'DEMOLM2', name: 'League Meet 2', start: demoCompDay(12), city: 'Queens, NY' },
  { code: 'DEMOLM3', name: 'League Meet 3', start: demoCompDay(26), city: 'Queens, NY' },
  { code: 'DEMOQ1', name: 'NYC Qualifier', start: demoCompDay(40), end: demoCompDay(41), city: 'New York, NY' },
  { code: 'DEMOLT', name: 'League Tournament', start: demoCompDay(61), city: 'The Bronx, NY' },
];

// 3.2.8: older shifts for teammates who come now and then, so two of them
// (Lucas, 26 days ago, and Priya, 45) are inactive: 3 weeks with no lab time
// (functions/shared/activity.js). Not in the lab log: these are from before.
if (!state.inactiveSeeded) {
  const now = Date.now();
  const h = 3600000;
  const s = (person, days, hours, subteam) => {
    const start = now - days * 86400000 - 3 * h;
    return { id: uid(), person, start, end: start + hours * h, note: '', subteam, taskIds: [], createdBy: person };
  };
  state.shifts = [
    ...(state.shifts || []),
    s('Emma Novak', 5, 2, 'Programming'),
    s('Arjun Mehta', 12, 2.5, 'CAD'),
    s('Lucas Hart', 26, 2, 'CAD'),
    s('Priya Mehta', 45, 1.5, 'Assembly'),
  ];
  state.inactiveSeeded = 1;
}

// Channel requests waiting for team management (the real ones are made and
// answered by functions/channels.js; the demo runs the same checks).
if (!state.channelRequestsSeeded) {
  const at = Date.now();
  const sample = (id, by, name, purpose, kind, invitees, ago) => ({
    id, name, purpose, kind, invitees, by, byUid: 'demo', at: at - ago, status: 'pending', decidedBy: '', decidedAt: null, note: '', channelId: '',
  });
  state.channelRequests = [
    ...(state.channelRequests || []),
    sample('cr-grace', 'Grace Molina', 'prototypes', 'Early sketches and ideas before we build them', 'public', [], 3 * 3600000),
    sample('cr-owen', 'Owen Parker', 'driver-prep', 'Driver practice plans, only for the drive team', 'private', ['Leonard Brandt', 'Nicholas Fischer'], 40 * 60000),
  ];
  state.privateChannels = state.privateChannels || [];
  state.channelRequestsSeeded = 1;
}

// The market and pets in the demo: a few perks, Asher's dog, a shout-out, a
// perk waiting for approval and an open tournament (the real ones are made
// by team management and functions/market.js).
function seedMarket() {
  const now = Date.now();
  const day = 86400000;
  const idea = (i, extra = {}) => ({ id: `perk${i}`, ...PERK_IDEAS[i], stock: null, limit: null, per: 'season', approval: true, active: true, by: 'Asher Mosseri', at: now - 9 * day, ...extra });
  state.perks = [idea(0, { limit: 1, per: 'week' }), idea(1), idea(3, { stock: 3 }), idea(6, { approval: false, price: 30 })];
  // The candy shop: two of the starting items turned on (the rest show to Asher, off).
  const candy = (key, extra = {}) => {
    const { key: _k, ...c } = market.CANDY_SEED.find((x) => x.key === key);
    return { id: market.candyId(key), ...c, desc: '', limit: null, per: 'season', approval: false, active: true, candy: true, by: 'Asher Mosseri', at: now - 4 * day, ...extra };
  };
  state.perks.push(candy('small-candy'), candy('medium-chocolate'), candy('candy-box', { stock: 2 }));
  // This week's casino board (the weekly tournament): a few people's week so far.
  const mon = teamWeek(now);
  const week = (name, net, played) => ({ name, net: 0, week: { mon, net, played } });
  state.bank = { ...(state.bank || {}), 'Owen Parker': week('Owen Parker', 180, 9), 'Grace Molina': week('Grace Molina', 65, 4), 'Leonard Brandt': week('Leonard Brandt', -40, 6), ...(state.bank || {}) };
  state.purchases = [];
  state.coins = state.coins || [];
  // Each seeded buy comes with a bonus that pays for it, so nobody starts the
  // demo with fewer coins than before.
  const bonus = (to, amount, at) =>
    state.coins.push({ id: `c${uid()}`, type: 'grant', to, amount, note: 'Helped at the open house', by: 'Asher Mosseri', at: at - 60000 });
  const buy = (person, item, name, price, at, extra = {}) => {
    const id = uid();
    bonus(person, price, at);
    state.purchases.push({ id, item, kind: item.split(':')[0], name, price, person, at, ...extra });
    state.coins.push({ id: `c${id}`, ...market.spendEntry(person, item, price, name, at) });
  };
  buy('Leonard Brandt', 'perk:perk1', PERK_IDEAS[1].name, PERK_IDEAS[1].price, now - 3 * 3600000, { status: 'pending' });
  buy('Owen Parker', 'perk:perk0', PERK_IDEAS[0].name, PERK_IDEAS[0].price, now - 2 * day, { status: 'approved', decidedBy: 'Asher Mosseri', decidedAt: now - day });
  buy('Leonard Brandt', 'perk:candy-small-candy', 'Small candy', 30, now - 50 * 60000, { status: 'waiting', candy: true, emoji: '🍬' });
  buy('Grace Molina', 'perk:candy-candy-box', 'Small box of candy', 2000, now - 3 * day, { status: 'handed', candy: true, emoji: '🎁', handedBy: 'Asher Mosseri', handedAt: now - 3 * day + 3600000 });
  buy('Grace Molina', 'extra:banner', 'Shout-out on Today', 40, now - 2 * 3600000, {
    status: 'active',
    until: now + 22 * 3600000,
    text: 'Huge thanks to the CAD crew for the new intake! 🎉',
  });
  buy('Owen Parker', 'extra:glow', 'Glowing messages', 25, now - 5 * 3600000, { status: 'active', until: now + 19 * 3600000 });
  state.pets = [
    {
      id: 'asher-mosseri',
      person: 'Asher Mosseri',
      species: 'dog',
      name: 'Bolt',
      adoptedAt: now - 20 * day,
      food: { v: 70, at: now - 6 * 3600000 },
      fun: { v: 45, at: now - day },
      inChat: true,
      cared: 6,
    },
    {
      id: 'owen-parker',
      person: 'Owen Parker',
      species: 'owl',
      name: 'Hoot',
      adoptedAt: now - 12 * day,
      food: { v: 60, at: now - day },
      fun: { v: 80, at: now - day },
      inChat: true,
      cared: 3,
    },
  ];
  // Pet games' best scores (functions/petgames.js), for the team boards.
  const lap = (ms, ago) => ({ ms, at: now - ago });
  // Pet Jam bests: a share of the most each song and difficulty can score
  // (each carries the chart generation it was set on, v: JAM_GEN is
  // today's charts; older ones, from before 3.7, are off the boards).
  // Pet Stack and Pet Catch bests (3.6): { best, ms, at } per difficulty;
  // Pet Putt: strokes per hole ({ s, at }), holes in order, per difficulty.
  const run = (best, sec, ago) => ({ best, ms: sec * 1000, at: now - ago });
  const holes = (strokes, ago) => Object.fromEntries(strokes.map((s, i) => [i + 1, { s, at: now - ago }]));
  const jam = (level, share, ago, v) => ({ [level]: { score: Math.floor((jamMax(level) * share) / 100) * 100, at: now - ago, ...(v ? { v } : {}) } });
  // Beat Run, Beat Pads and Pit Drums (3.8): the same, per game.
  const beat = (game, level, share, ago) => ({ [level]: { score: Math.floor((beatMax(game, level) * share) / 100) * 100, at: now - ago, v: BEAT_GEN } });
  state.petGames = [
    {
      id: 'owen-parker',
      person: 'Owen Parker',
      hop: { best: 23, at: now - day },
      rally: { 1: lap(8420, 2 * day), 2: lap(12950, 2 * day), 3: lap(19310, day) },
      // His 3.6 Pit Crew Way harder best (24) was on the old chart: it's off the board now.
      jam: {
        ...jam(11, 0.93, day, JAM_GEN),
        ...jam(21, 0.86, day, JAM_GEN),
        ...jam(52, 0.71, 3600000, JAM_GEN),
        ...jam(33, 0.88, 3600000, JAM_GEN),
        ...jam(35, 0.64, 1800000, JAM_GEN),
        24: { score: 61200, at: now - 4 * day, v: 3 },
        // 3.8's songs.
        ...jam(61, 0.84, 3600000, JAM_GEN),
        ...jam(71, 0.79, 2 * 3600000, JAM_GEN),
        ...jam(81, 0.95, day, JAM_GEN),
        // 3.9's Nightmare (Bench Warmup).
        ...jam(16, 0.58, 1800000, JAM_GEN),
      },
      run: { ...beat('run', 11, 0.96, day), ...beat('run', 61, 0.81, 3600000), ...beat('run', 82, 0.9, 2 * 3600000) },
      pads: { ...beat('pads', 11, 0.93, day), ...beat('pads', 21, 0.88, day), ...beat('pads', 91, 0.97, 3600000) },
      drums: { ...beat('drums', 61, 0.86, 3600000), ...beat('drums', 71, 0.74, 1800000), ...beat('drums', 21, 0.91, day) },
      // The difficulties and Infinite (3.5).
      hopBy: { hard: { best: 14, at: now - day }, impossible: { best: 4, at: now - 3600000 }, nightmare: { best: 3, at: now - 1800000 } },
      rallyBy: { hard: { 1: lap(8650, day), 2: lap(13400, day) } },
      inf: {
        hop: { best: 41, ms: 52000, at: now - day },
        rally: { best: 612, ms: 84000, seed: 20251, at: now - 2 * 3600000 },
        jam: { best: 18400, ms: 141000, seed: 4242, at: now - 3600000 },
        stack: { best: 48, ms: 61000, at: now - 3600000 },
        catch: { best: 9450, ms: 142000, seed: 3131, at: now - 2 * 3600000 },
        putt: { best: 7, ms: 236000, seed: 9001, at: now - day },
      },
      stack: { normal: run(64, 58, day), hard: run(37, 41, day), harder: run(22, 30, 3600000), impossible: run(9, 16, 3600000), nightmare: run(6, 13, 1800000) },
      catch: { normal: run(3120, 79, day), hard: run(2860, 79, 2 * 3600000), wayharder: run(1940, 52, 3600000) },
      putt: { normal: holes([2, 3, 2, 2, 3, 2, 3, 4, 3], day), hard: holes([2, 3, 3, 2], 3600000), impossible: holes([3], 1800000), nightmare: holes([2], 900000) },
    },
    {
      id: 'grace-molina',
      person: 'Grace Molina',
      hop: { best: 31, at: now - 5 * 3600000 },
      rally: { 1: lap(7990, day) },
      // Her 3.4 Bench Warmup Easy best (10) was on an old chart: it's off the board now.
      jam: {
        ...jam(11, 0.97, 2 * day, JAM_GEN),
        ...jam(31, 0.9, day, JAM_GEN),
        10: { score: 12000, at: now - 3 * day },
        ...jam(14, 0.91, day, JAM_GEN),
        ...jam(33, 0.93, day, JAM_GEN),
        ...jam(91, 0.98, 3600000, JAM_GEN),
        ...jam(92, 0.9, 3600000, JAM_GEN),
        ...jam(82, 0.87, day, JAM_GEN),
        ...jam(61, 0.9, 1800000, JAM_GEN),
      },
      run: { ...beat('run', 11, 0.99, day), ...beat('run', 91, 0.94, 3600000), ...beat('run', 61, 0.77, 1800000) },
      pads: { ...beat('pads', 11, 0.9, day), ...beat('pads', 81, 0.92, 3600000) },
      drums: { ...beat('drums', 21, 0.95, day), ...beat('drums', 61, 0.89, 3600000), ...beat('drums', 92, 0.83, 3600000), ...beat('drums', 16, 0.71, 1800000) },
      hopBy: { easy: { best: 58, at: now - 2 * day }, hard: { best: 19, at: now - day } },
      rallyBy: { easy: { 1: lap(9100, 2 * day), 2: lap(12800, 2 * day), 3: lap(20100, day) } },
      inf: {
        rally: { best: 935, ms: 131000, seed: 777, at: now - day },
        jam: { best: 9100, ms: 88000, seed: 99, at: now - day },
        stack: { best: 71, ms: 83000, at: now - day },
        putt: { best: 11, ms: 402000, seed: 515, at: now - 3 * 3600000 },
      },
      stack: { easy: run(132, 96, 2 * day), normal: run(88, 74, day), hard: run(41, 44, 5 * 3600000), wayharder: run(15, 22, 3600000), nightmare: run(4, 9, 3600000) },
      catch: { easy: run(2480, 79, 2 * day), normal: run(3390, 79, day), harder: run(3710, 79, 3600000), impossible: run(1260, 35, 1800000), nightmare: run(780, 24, 1800000) },
      putt: { easy: holes([2, 2, 2, 2, 2, 2, 3, 3, 2, 2, 2, 2, 3, 3, 3, 2, 2, 3], 2 * day), normal: holes([2, 2, 3, 2, 2, 3], day), wayharder: holes([3, 3], 3600000) },
    },
    {
      id: 'leonard-brandt',
      person: 'Leonard Brandt',
      hop: { best: 12, at: now - 2 * day },
      rally: {},
      inf: { hop: { best: 23, ms: 31000, at: now - 2 * day }, catch: { best: 5120, ms: 101000, seed: 64, at: now - day } },
      stack: { easy: run(97, 70, 2 * day), normal: run(51, 47, day) },
      catch: { easy: run(2210, 79, 2 * day), hard: run(2540, 79, day) },
      putt: { easy: holes([3, 2, 4, 2, 3], 2 * day), harder: holes([4], day) },
      jam: { ...jam(71, 0.82, day, JAM_GEN), ...jam(80, 0.99, 2 * day, JAM_GEN) },
      run: { ...beat('run', 81, 0.88, day) },
      drums: { ...beat('drums', 61, 0.93, day), ...beat('drums', 71, 0.81, 3600000) },
    },
  ];
  const players = {
    'Owen Parker': { joinedAt: now - day, best: 4200, at: now - 20 * 3600000 },
    'Grace Molina': { joinedAt: now - 20 * 3600000, best: 3100, at: now - 10 * 3600000 },
    'Daniel Reyes': { joinedAt: now - 3 * 3600000, best: null, at: null },
  };
  state.tournaments = [
    { id: 'tour1', game: 'tetris', title: 'Friday Tetris', entry: 15, pot: 45, seed: 'demo1', better: 'high', status: 'open', opensAt: now - day, endsAt: now + 2 * day, players, winners: [], by: 'Asher Mosseri', at: now - day },
  ];
  for (const [name, p] of Object.entries(players)) {
    bonus(name, 15, p.joinedAt);
    state.coins.push({ id: `c${uid()}`, type: 'spend', person: name, amount: 15, what: 'tournament', item: 'tour:tour1', label: 'Tournament entry: Friday Tetris', at: p.joinedAt });
  }
  state.marketSeeded = 1;
}
// Scouting in the demo: a dozen teams at the demo event with standings, twenty
// scouting entries from a few people, and a short pick list.
// Pets with levels and babies (functions/shared/pets.js): Asher's dog Bolt
// gets weeks of lab time behind him, so he is a high-level pet to try the
// style sheet, a baby and giving a pet away on (the same math as the real
// app: lab time since adoption).
function seedPetFamily() {
  const now = Date.now();
  const day = 86400000;
  const hour = 3600000;
  state.petGifts = state.petGifts || [];
  const bolt = (state.pets || []).find((p) => p.person === 'Asher Mosseri');
  if (bolt) {
    bolt.adoptedAt = now - 40 * day;
    bolt.gear = { head: 'cap', face: '', neck: 'bandana', extra: '', palette: '' };
    state.shifts = [
      ...(state.shifts || []),
      ...Array.from({ length: 20 }, (_, i) => {
        const d = new Date(now - (14 + i) * day);
        d.setHours(15, 0, 0, 0);
        return { id: uid(), person: 'Asher Mosseri', start: d.getTime(), end: d.getTime() + 8 * hour, note: '', subteam: '', taskIds: [], createdBy: 'Asher Mosseri', at: d.getTime() };
      }),
    ];
    // Logged, all but the last two, so 4.0's catch-up list has two short
    // rows with "Same as" (one tap each).
    const NOTES = ['Worked on the autonomous code and tested it on the field.', 'Planned the week with the leads.', 'Tuned TeleOp controls with the drivers.'];
    const old = state.shifts.slice(-20).slice(2);
    state.labLogs = [
      ...(state.labLogs || []),
      ...old
        .map((sh, i) => ({
          id: `${dayOf(sh.start)}_${personId(sh.person)}`,
          day: dayOf(sh.start),
          person: sh.person,
          uid: 'demo',
          ...logFields({ areas: ['coding'], picks: [], note: NOTES[i % NOTES.length], chips: [], photos: [], voice: null, workedWith: [] }),
          shiftIds: [sh.id],
          at: sh.end,
        }))
        .filter((l) => !(state.labLogs || []).some((x) => x.id === l.id)),
    ];
  }
  state.petsFamilySeeded = 1;
}

const DEMO_STATS_TEAMS = [32313, 24601, 16236, 9794, 7244, 19055, 11115, 5961, 9773, 14270, 20409, 3491, 8565, 23122, 12454, 16626, 21229, 18421, 6022];
const demoStatsCache = new Map();
function demoTeamStats(number) {
  number = Number(number);
  if (!DEMO_STATS_TEAMS.includes(number)) return null;
  if (demoStatsCache.has(number)) return demoStatsCache.get(number);
  let seed = number * 2654435761;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const skillOf = (n) => 25 + (n % 89) * 0.6 + ((n * 7919) % 23);
  const skill = skillOf(number);
  const others = DEMO_STATS_TEAMS.filter((t) => t !== number);
  const pick = (not = []) => {
    let t;
    do t = others[Math.floor(rnd() * others.length)];
    while (not.includes(t));
    return t;
  };
  const day = 86400000;
  const now = Date.now();
  const events = [
    ['USFLL1', 'Miami League Meet 1', now - 28 * day],
    ['USFLL2', 'Miami League Meet 2', now - 14 * day],
  ].map(([code, name, start], k) => {
    const matches = Array.from({ length: 5 }, (_, i) => {
      const side = rnd() < 0.5 ? 'Red' : 'Blue';
      const mine = [number, pick()];
      const opp = [pick(mine), 0];
      opp[1] = pick([...mine, opp[0]]);
      const us = Math.round(skill + skillOf(mine[1]) + k * 6 + (rnd() - 0.5) * 36);
      const them = Math.round(skillOf(opp[0]) + skillOf(opp[1]) + (rnd() - 0.5) * 36);
      return {
        alliance: side,
        match: {
          matchNum: 3 + i * 6,
          tournamentLevel: 'Quals',
          scheduledStartTime: new Date(start + (9 + i) * 3600000).toISOString(),
          scores: { red: { totalPoints: side === 'Red' ? us : them }, blue: { totalPoints: side === 'Blue' ? us : them } },
          teams: [...(side === 'Red' ? mine : opp).map((t) => ({ alliance: 'Red', teamNumber: t })), ...(side === 'Blue' ? mine : opp).map((t) => ({ alliance: 'Blue', teamNumber: t }))],
        },
      };
    });
    const won = matches.filter((m) => (m.alliance === 'Red' ? m.match.scores.red.totalPoints > m.match.scores.blue.totalPoints : m.match.scores.blue.totalPoints > m.match.scores.red.totalPoints)).length;
    const opr = skill + k * 6;
    return {
      eventCode: code,
      event: { name, start: new Date(start).toISOString().slice(0, 10) },
      stats: { rank: 1 + (5 - won) * 3 + Math.floor(rnd() * 3), rp: won * 0.6, wins: won, losses: 5 - won, ties: 0, qualMatchesPlayed: 5, opr: { totalPointsNp: opr, autoPoints: opr * 0.35, dcPoints: opr * 0.55 }, avg: { totalPointsNp: opr + 10, autoPoints: opr * 0.35, dcPoints: opr * 0.6 } },
      matches,
    };
  });
  const name = (state.scoutTeams || []).find((t) => t.number === number)?.name || (number === 32313 ? 'Harry Trotters' : `Team ${number}`);
  const stats = statsFromScout(
    {
      number,
      name,
      rookieYear: 2015 + (number % 10),
      location: { city: 'Miami', state: 'FL' },
      quickStats: { tot: { value: skill + 3, rank: Math.max(1, Math.round(9000 - skill * 105)) }, auto: { value: skill * 0.35, rank: Math.max(1, Math.round(9000 - skill * 100)) }, dc: { value: skill * 0.55, rank: Math.max(1, Math.round(9000 - skill * 95)) }, eg: { value: 8, rank: 4000 }, count: 9000 },
      events,
    },
    2026,
  );
  const doc = { ...stats, syncedAt: now - 15 * 60000 };
  demoStatsCache.set(number, doc);
  return doc;
}

function demoEventMatches() {
  const ours = (state.matches || []).filter((m) => m.event === DEMO_EVENT && m.level === 'qual' && m.time);
  if (!ours.length) return null;
  const teams = [24601, 16236, 9794, 7244, 19055, 11115, 5961, 9773, 14270, 20409, 3491, 8565, 23122, 12454, 16626, 21229, 18421, 6022];
  const byNum = new Map(ours.map((m) => [m.number, m]));
  const sorted = [...ours].sort((a, b) => a.number - b.number);
  const first = sorted[0];
  const last = sorted.at(-1);
  const pace = sorted.length > 1 ? (last.time - first.time) / (last.number - first.number) : 6 * 60000;
  const timeOf = (n) => {
    const after = sorted.findIndex((m) => m.number > n);
    if (after > 0) {
      const [a, b] = [sorted[after - 1], sorted[after]];
      return Math.round(a.time + ((b.time - a.time) * (n - a.number)) / (b.number - a.number));
    }
    return Math.round(after === 0 ? first.time - pace * (first.number - n) : last.time + pace * (n - last.number));
  };
  const now = Date.now();
  const matches = [];
  for (let n = 1; n <= last.number + 4; n++) {
    const m = byNum.get(n);
    let red;
    let blue;
    if (m) {
      const us = [32313, ...(m.partners || [])];
      [red, blue] = m.alliance === 'blue' ? [m.opponents || [], us] : [us, m.opponents || []];
    } else {
      const pick = (k) => teams[(n * 7 + k * 5) % teams.length];
      red = [pick(0), pick(1)];
      blue = [pick(2), pick(3)];
    }
    const time = m ? m.time : timeOf(n);
    const played = m ? !!m.ours : time + 8 * 60000 < now;
    // Scores in line with the demo teams' made-up OPRs, split into parts like FTC Events'.
    const skillOf = (t) => 25 + (t % 89) * 0.6 + ((t * 7919) % 23);
    const sideScore = (list, k) => {
      const np = Math.max(12, Math.round(list.reduce((sum, t) => sum + skillOf(t) * 0.9 + 8, 0) + (((n * 7919 + k * 104729) % 41) - 20)));
      const auto = Math.round(np * 0.36);
      const endgame = Math.min(np - auto, 8 * list.length + ((n + k) % 3) * 3);
      const foul = (n + k) % 4 === 0 ? 5 * (1 + ((n + k) % 3)) : 0;
      return { total: np + foul, parts: { auto, teleop: np - auto - endgame, endgame, foul } };
    };
    const oursOf = (o) => ({ total: o.total, parts: { auto: o.auto || 0, teleop: o.teleop || 0, endgame: o.endgame || 0, foul: 0 } });
    const them88 = { total: 88, parts: { auto: 30, teleop: 46, endgame: 12, foul: 0 } };
    let score = null;
    if (played) {
      const [r, b] = m?.ours ? (m.alliance === 'blue' ? [them88, oursOf(m.ours)] : [oursOf(m.ours), them88]) : [sideScore(red, 1), sideScore(blue, 2)];
      score = { red: r.total, blue: b.total, parts: { red: r.parts, blue: b.parts } };
    }
    matches.push({ label: `Q${n}`, level: 'qual', number: n, time, field: String(1 + (n % 2)), red, blue, score });
  }
  return { event: DEMO_EVENT, matches, syncedAt: now - 20 * 60000 };
}

function seedScout() {
  const now = Date.now();
  const min = 60000;
  const rows = [
    [24601, 'Les Mécaniques', 'Brooklyn, NY', [4, 0, 0, 12.5]],
    [16236, 'Gear Goblins', 'Queens, NY', [3, 1, 0, 9.5]],
    [9794, 'Cardboard Dynamics', 'Yonkers, NY', [3, 1, 0, 9]],
    [32313, 'Harry Trotters', 'Miami, FL', [2, 1, 1, 7.25]],
    [7244, 'Byte Force', 'Newark, NJ', [2, 2, 0, 6.5]],
    [19055, 'Wrench Wizards', 'Stamford, CT', [2, 2, 0, 6]],
    [11115, 'The Bolt Bunch', 'Hoboken, NJ', [2, 2, 0, 5.5]],
    [5961, 'Servo Squad', 'White Plains, NY', [1, 3, 0, 4]],
    [9773, 'Torque Titans', 'Bronx, NY', [1, 3, 0, 3.5]],
    [14270, 'Red Hot Cobalt', 'Staten Island, NY', [1, 3, 0, 3]],
    [20409, 'Loose Screws', 'Paterson, NJ', [0, 4, 0, 1.5]],
    [3491, 'Open Circuit', 'Jersey City, NJ', [0, 4, 0, 1]],
  ];
  state.scoutTeams = rows.map(([number, name, city, [w, l, t, rp]], i) => ({
    id: String(number),
    number,
    name,
    city,
    event: DEMO_EVENT,
    source: 'api',
    rank: { rank: i + 1, wins: w, losses: l, ties: t, played: w + l + t, rp, tb1: 40 + (12 - i) * 3, tb2: 80 + (12 - i) * 5 },
    notes: number === 16236 ? 'Wide drivetrain. Cycles from the left side, good partner for a team that scores in auto.' : '',
    notesBy: number === 16236 ? 'Leonard Brandt' : '',
    syncedAt: now - 20 * min,
  }));
  const who = ['Leonard Brandt', 'Owen Parker', 'Daniel Reyes', 'Emma Novak', 'Grace Molina'];
  const e = (team, match, [a, tp, en, r, d], tags, note, ago, by) => ({
    id: `s${uid()}`,
    team,
    match,
    ratings: { auto: a, teleop: tp, endgame: en, reliability: r, drive: d },
    tags,
    note,
    event: DEMO_EVENT,
    createdBy: by,
    createdByUid: `demo-${personId(by)}`,
    createdAt: now - ago * min,
  });
  state.scoutEntries = [
    e(24601, 'Q2', [5, 5, 4, 5, 3], ['autoScores', 'fastCycles', 'consistent'], 'Best robot we saw so far. Never missed.', 150, who[1]),
    e(24601, 'Q8', [5, 4, 5, 5, 2], ['autoScores', 'strongEndgame'], '', 80, who[0]),
    e(16236, 'Q6', [4, 4, 3, 4, 5], ['goodDefense', 'fastCycles'], 'Blocked two of ours in the middle.', 110, who[0]),
    e(16236, 'Q11', [3, 4, 3, 4, 4], ['goodDefense'], '', 60, who[2]),
    e(9794, 'Q6', [2, 4, 4, 3, 2], ['strongEndgame'], 'Slow to start but a solid finish.', 110, who[3]),
    e(9794, 'Q13', [3, 3, 4, 3, 3], [], '', 45, who[3]),
    e(7244, 'Q9', [4, 3, 2, 4, 3], ['autoScores', 'consistent'], '', 95, who[4]),
    e(7244, 'Q15', [4, 3, 3, 4, 3], ['autoScores'], '', 30, who[1]),
    e(19055, 'Q14', [1, 3, 2, 2, 2], ['penalties'], 'Two penalties for pinning.', 40, who[2]),
    e(19055, 'Q5', [2, 3, 2, 3, 3], [], '', 100, who[4]),
    e(11115, 'Q2', [2, 2, 1, 2, 2], ['brokeDown', 'tippy'], 'Lost a wheel mid-match.', 150, who[1]),
    e(11115, 'Q10', [3, 3, 2, 3, 2], [], '', 85, who[0]),
    e(5961, 'Q19', [3, 2, 3, 3, 4], ['goodDefense'], '', 20, who[0]),
    e(9773, 'Q4', [1, 2, 1, 1, 2], ['brokeDown'], 'Dead on the field for the last minute.', 125, who[2]),
    e(14270, 'Q3', [3, 4, 4, 4, 3], ['fastCycles', 'consistent'], 'Surprisingly quick for a 1-3 team.', 135, who[3]),
    e(14270, 'Q12', [3, 4, 3, 4, 3], ['fastCycles'], '', 55, who[4]),
    e(20409, 'Q7', [1, 1, 1, 2, 1], ['brokeDown'], '', 90, who[1]),
    e(3491, 'Q1', [2, 2, 3, 3, 2], [], 'Still figuring out their endgame.', 160, who[2]),
    e(3491, 'Q16', [2, 3, 3, 3, 3], ['penalties'], '', 15, who[3]),
    e(16236, 'Q17', [4, 5, 3, 4, 5], ['goodDefense', 'fastCycles', 'consistent'], 'Even better this time.', 10, who[1]),
  ];
  state.scoutPicks = { order: [24601, 16236, 14270, 9794, 7244], dont: [11115], taken: [24601], updatedBy: 'Asher Mosseri', updatedAt: now - 5 * min };
  state.scoutSeeded = 1;
}
// Scout 2.0 in the demo (4.0): match details for most of the scouting
// entries (from their ratings), auto paths for a few teams, pit scouts with
// a robot drawing for a photo, and a partner site's entries ("Stallyn
// Scout"), one of them marked Not used.
function seedScout2() {
  const DEMO_ROBOT = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#dfe6ee"/><rect x="34" y="40" width="92" height="50" rx="6" fill="#3b5b8c"/><rect x="58" y="22" width="44" height="22" rx="4" fill="#f2b632"/><circle cx="48" cy="92" r="12" fill="#222"/><circle cx="112" cy="92" r="12" fill="#222"/><rect x="118" y="50" width="26" height="8" rx="3" fill="#888"/></svg>',
)}`;
  const now = Date.now();
  const min = 60000;
  const PATHS = {
    rear: { pts: [[24, 9], [29, 22], [34, 38], [31, 48], [17, 40]], marks: [{ x: 34, y: 38, k: 'score' }, { x: 17, y: 40, k: 'park' }] },
    rear2: { pts: [[24, 9], [36, 26], [38, 44], [34, 62]], marks: [{ x: 38, y: 44, k: 'score' }] },
    wall: { pts: [[9, 72], [24, 74], [33, 62], [24, 46], [15, 38]], marks: [{ x: 33, y: 62, k: 'score' }, { x: 15, y: 38, k: 'park' }] },
    garden: { pts: [[9, 120], [20, 112], [31, 96], [33, 78]], marks: [{ x: 31, y: 96, k: 'score' }] },
    audience: { pts: [[40, 135], [37, 118], [31, 100], [30, 84]], marks: [{ x: 31, y: 100, k: 'score' }] },
  };
  const pathFor = { 24601: ['rear', 'rear2'], 16236: ['wall', 'wall'], 7244: ['rear', 'garden'], 14270: ['audience', 'audience'], 9794: ['garden'] };
  const used = {};
  const path = (team, alliance) => {
    const list = pathFor[team];
    if (!list) return null;
    const i = used[team] || 0;
    used[team] = i + 1;
    const p = PATHS[list[i % list.length]];
    return { alliance, start: list[i % list.length].replace(/\d$/, ''), pts: flatPts(p.pts), marks: p.marks };
  };
  const fromRatings = (e, i) => {
    const { auto: a = 3, teleop: t = 3, endgame: g = 3, drive: dr = 3 } = e.ratings || {};
    const tags = e.tags || [];
    const alliance = i % 2 ? 'blue' : 'red';
    return {
      ...cleanMatch({
        autoLeave: a >= 2,
        autoPark: a >= 4,
        autoPollenHive: Math.max(0, a - 1),
        autoHiveTips: a >= 5 ? 1 : 0,
        teleopPollen: t * 3 + (i % 3),
        teleopNectar: t >= 4 ? 2 : 0,
        teleopHiveTips: t >= 4 ? 1 : 0,
        scoringRating: t <= 2 ? 'Weak' : t === 3 ? 'OK' : 'Strong',
        defense: dr >= 4 ? 'Heavy' : dr === 3 ? 'Some' : 'None',
        endgamePark: g >= 3,
        brokeDown: tags.includes('brokeDown'),
        lotsOfFouls: tags.includes('penalties'),
      }),
      alliance,
      ...(a >= 3 && pathFor[e.team] ? { path: path(e.team, alliance) } : {}),
    };
  };
  // Every other entry has details (the rest stay as they were before 4.0).
  state.scoutData = (state.scoutEntries || [])
    .filter((e, i) => i % 3 !== 2)
    .map((e, i) => ({ id: e.id, kind: 'match', team: e.team, event: e.event, d: fromRatings(e, i), by: e.createdBy, byUid: e.createdByUid, at: e.createdAt }));
  const photo = (by, ago) => ({ id: uid(), path: `scout/demo-${uid()}`, url: DEMO_ROBOT, thumbUrl: DEMO_ROBOT, width: 160, height: 120, by, at: now - ago * min });
  const pit = (team, d, by, ago, event = DEMO_EVENT) => ({ id: `p${uid()}`, kind: 'pit', team, event, d, by, byUid: `demo-${personId(by)}`, at: now - ago * min });
  state.scoutData.push(
    pit(24601, { drivetrain: 'Mecanum', scoresIn: ['Hive', 'Flower'], autoCapabilities: ['Leave / Park', 'Launches', 'Tips Hive'], parksAtEnd: true, endgameFlowers: true, extraNotes: 'Two-stage launcher. Very proud of their auto.', photos: [photo('Owen Parker', 170)] }, 'Owen Parker', 170),
    pit(16236, { drivetrain: 'Tank', scoresIn: ['Hive', 'Garden'], autoCapabilities: ['Leave / Park'], parksAtEnd: true, endgameFlowers: false, extraNotes: 'Wide and heavy. Plays defense on purpose.' }, 'Leonard Brandt', 160),
    pit(7244, { drivetrain: 'Mecanum', scoresIn: ['Hive'], autoCapabilities: ['Launches'], parksAtEnd: true, endgameFlowers: false, photos: [photo('Grace Molina', 60 * 24 * 30)] }, 'Grace Molina', 60 * 24 * 30, 'USNYNYM1'),
  );
  const imp = (srcId, team, kind, rest, ago) => ({
    id: `stallyn-scout__demo${srcId}`,
    srcId,
    kind,
    team,
    event: DEMO_EVENT,
    eventName: 'Demo Meet',
    partner: 'Stallyn Scout',
    partnerId: 'stallyn-scout',
    at: now - ago * min,
    receivedAt: now - ago * min + 30000,
    ...rest,
  });
  const by = (scouter, scouterTeam = 16759) => ({ scouter, scouterTeam });
  state.scoutImports = [
    imp('m1', 24601, 'match', { match: 'Q8', alliance: 'red', ...by('Riley S'), approved: true, d: cleanMatch({ autoLeave: true, autoPark: true, autoPollenHive: 4, autoHiveTips: 1, teleopPollen: 14, teleopNectar: 3, teleopHiveTips: 2, scoringRating: 'Strong', defense: 'None', endgamePark: true }), note: 'Never missed a launch.' }, 75),
    imp('m2', 16236, 'match', { match: 'Q11', alliance: 'blue', ...by('Jordan P', 16760), approved: true, d: cleanMatch({ autoLeave: true, autoPollenHive: 2, teleopPollen: 9, teleopHiveTips: 1, scoringRating: 'OK', defense: 'Heavy', endgamePark: true, lotsOfFouls: true }) }, 58),
    imp('m3', 9794, 'match', { match: 'Q13', alliance: 'red', ...by('Riley S'), approved: true, d: cleanMatch({ autoLeave: true, teleopPollen: 8, scoringRating: 'OK', defense: 'Some', endgamePark: true }), nums: { auto: 3, teleop: 0, endgame: 5, total: 8 } }, 44),
    imp('m4', 5961, 'match', { match: 'Q19', alliance: 'blue', ...by('Casey T', 28147), approved: false, d: cleanMatch({ autoDidNothing: true, teleopPollen: 40, scoringRating: 'Strong', endgamePark: false }), note: 'Counted the wrong robot.' }, 18),
    imp('m5', 3491, 'match', { match: 'Q16', alliance: 'red', ...by('Jordan P', 16760), d: cleanMatch({ autoLeave: false, teleopPollen: 5, scoringRating: 'Weak', defense: 'None', endgamePark: true, brokeDown: true }) }, 14),
    imp('p1', 14270, 'pit', { ...by('Casey T', 28147), approved: true, pit: { drivetrain: 'Swerve', scoresIn: ['Hive', 'Flower'], autoCapabilities: ['Launches'], parksAtEnd: true, endgameFlowers: true, extraNotes: 'New swerve this meet.' } }, 150),
    imp('r1', 24601, 'rating', { ...by('Riley S'), ratings: { auto: 5, teleop: 4, reliability: 5 } }, 70),
    imp('n1', 16236, 'note', { ...by('Jordan P', 16760), note: 'Their driver said they are adding a second intake before the tournament.' }, 50),
    imp('a1', 9794, 'auto', { ...by('Riley S'), alliance: 'blue', name: 'Garden side, 1 launch', path: { alliance: 'blue', start: 'garden', pts: flatPts([[9, 120], [22, 106], [32, 92]]), marks: [], mode: 'Draw Path' } }, 40),
    imp('ph1', 9794, 'photo', { ...by('Casey T', 28147), photos: [DEMO_ROBOT] }, 120),
    imp('v1', 24601, 'video', { ...by('Riley S'), videoUrl: 'https://videos.example.org/24601-q8.mp4', part: 'Auto', caption: 'Their three-launch auto', match: 'Q8' }, 72),
  ];
  state.scoutKeys = [
    { id: 'demo-key-1', name: 'Stallyn Scout', partnerId: 'stallyn-scout', hint: 'htk_Xq3v', createdAt: now - 3 * 86400000, createdBy: REQUESTS_TO, lastUsedAt: now - 14 * min, received: 11, revoked: false, revokedAt: 0, canRead: true, share: { matches: true, pit: true, photos: false, autos: true }, lastReadAt: now - 9 * min, reads: 37, sent: 212 },
  ];
  state.scout2Seeded = 1;
}
// The new Scout pages in the demo: who they'd want as a partner on the
// matches already scouted, and somebody watching a robot in the next match.
function seedScout3() {
  const rated = new Map((state.scoutEntries || []).map((e) => [e.id, Object.values(e.ratings || {})]));
  state.scoutData = (state.scoutData || []).map((x, i) => {
    const r = rated.get(x.id) || [];
    if (x.kind !== 'match' || x.d?.wantPartner || !r.length || i % 4 === 3) return x;
    const mean = r.reduce((a, b) => a + b, 0) / r.length;
    return { ...x, d: { ...x.d, wantPartner: mean >= 3.8 ? 'Yes' : mean >= 2.8 ? 'Maybe' : 'No', ...(x.d.brokeDown == null ? { brokeDown: mean < 2 } : {}) } };
  });
  state.scoutData = [
    ...state.scoutData.filter((x) => !isClaim(x)),
    { id: claimId('demo-emma-novak'), kind: 'claim', team: 0, event: DEMO_EVENT, d: { match: '', at: 0 }, by: 'Emma Novak', byUid: 'demo-emma-novak', at: 0, pretend: true },
  ];
  // The rest of the teams on the demo's schedule.
  const more = [
    [8565, 'Night Shift', 'Yonkers, NY', [2, 2, 0, 5]],
    [23122, 'Quantum Quokkas', 'Queens, NY', [2, 2, 0, 4.5]],
    [12454, 'Bolts and Jolts', 'Trenton, NJ', [1, 3, 0, 4]],
    [16626, 'Cedar Circuits', 'Albany, NY', [1, 3, 0, 3.5]],
    [21229, 'Rookie’s Revenge', 'Hartford, CT', [1, 3, 0, 2.5]],
    [18421, 'Paper Airplanes', 'Brooklyn, NY', [0, 4, 0, 1]],
    [6022, 'To Infinity and Beyond', 'New Rochelle, NY', [0, 4, 0, 0.5]],
  ].filter(([n]) => !(state.scoutTeams || []).some((t) => t.number === n));
  const now = Date.now();
  state.scoutTeams = [
    ...(state.scoutTeams || []),
    ...more.map(([number, name, city, [w, l, t, rp]], i) => ({ id: String(number), number, name, city, event: DEMO_EVENT, source: 'api', rank: { rank: 13 + i, wins: w, losses: l, ties: t, played: w + l + t, rp, tb1: 40 - i * 3, tb2: 80 - i * 5 }, notes: '', notesBy: '', syncedAt: now - 20 * 60000 })),
  ];
  state.scout2Seeded = 3;
}
// Emma is always watching a robot in the next match, whenever the demo is open.
function demoClaims(list) {
  if (!list.some((x) => x.pretend)) return list;
  const now = Date.now();
  const next = demoEventMatches()?.matches.find((m) => !m.score && m.time > now - 4 * 60000);
  const team = (next?.red || []).concat(next?.blue || []).filter((n) => n !== 32313)[1];
  return list.flatMap((x) => (!x.pretend ? [x] : team ? [{ ...x, team, d: { match: next.label, at: now }, at: now }] : []));
}
// Tournaments that ended get paid, the way payTournaments does it.
function settleDemoTournaments(now = Date.now()) {
  let changed = false;
  for (const t of state.tournaments || []) {
    if (t.status !== 'open' || t.endsAt > now || market.reviewHolds(t, now)) continue;
    settleDemoTournament(t, now, false);
    changed = true;
  }
  return changed;
}
// The app's balances, from the last market call (the server reads them
// fresh), so payouts stop at a googol like capPays does there.
let demoBalanceOf = null;
function settleDemoTournament(t, now, cancel, by = '', del = false) {
  const r0 = cancel ? { winners: [], pays: [], refunds: Object.keys(t.players || {}).map((name) => ({ name, amount: t.entry })) } : market.payoutOf(t);
  const have = demoBalanceOf ? Object.fromEntries([...r0.pays, ...r0.refunds].map((p) => [p.name, demoBalanceOf(p.name)])) : {};
  const r = { ...r0, pays: market.capPays(r0.pays, have, demoRules), refunds: market.capPays(r0.refunds, have, demoRules) };
  state.coins = state.coins || [];
  for (const p of r.pays)
    for (const amount of market.payParts(p))
      state.coins.push({ id: `c${uid()}`, type: 'prize', person: p.name, amount, what: 'tournament', label: market.prizeLabel(t), item: `tour:${t.id}`, at: now });
  for (const p of r.refunds) state.coins.push({ id: `c${uid()}`, ...market.refundEntry(p.name, p.amount, t.title, `tour:${t.id}`, now) });
  Object.assign(t, { status: 'done', winners: r.winners, paid: r.pays.map(({ parts: _p, ...x }) => x), paidAt: now, ...(cancel && { cancelled: true, cancelledBy: by }), ...(cancel && del && { deleted: true, deletedBy: by, deletedAt: now }) });
}

// A finished tournament game, the way recordTournamentRun saves it: the
// player's best, or a run held for review (too fast for a person).
function recordDemoRun(s, me, r, score, problem, review, now) {
  const note = (title, body = '') => ({ note: { title, body } });
  Object.assign(s, { done: true, finishedAt: now, result: r, score, problem, review: review || null });
  commit();
  const t = (state.tournaments || []).find((x) => x.id === s.tournament);
  if (problem) return note(problem);
  if (!t?.players?.[me] || t.status !== 'open') return note('That tournament is over.');
  if (t.players[me].voided) return note('Your result in this tournament was voided.', 'Team management voided it, so new games don’t count.');
  const before = t.players[me].best ?? null;
  const text = fun.tournamentText(s.game, score);
  const id = Object.keys(state.funGames || {}).find((k) => state.funGames[k] === s);
  if (review) {
    t.review = { ...(t.review || {}), [id]: { name: me, score, at: now, why: review } };
    commit();
    return { ok: true, score, best: before, improved: false, held: true, why: review, text, bestText: fun.tournamentText(s.game, before) };
  }
  const improved = fun.beats(fun.betterOf(t), score, before);
  const best = improved ? score : before;
  if (improved) t.players = { ...t.players, [me]: { ...t.players[me], best, at: now } };
  commit();
  return { ok: true, score, best, improved, text, bestText: fun.tournamentText(s.game, best) };
}

// Team life (demoLife.js): bingo, predictions, streak coins, the weekly recap.
const life = demoLife({ get: () => state, commit: () => commit(), uid });
life.seedSamples();

// Team events and the pet park (demoEvents.js): a running event with progress.
const events = demoEvents({ get: () => state, commit: () => commit(), uid, v4For: (n) => demoV4For(n) });
const petPhotos = demoPetPhotos({ get: () => state, commit: () => commit(), uid });
events.seedSamples();
// 3.2: one of the new pets in the park (Leonard had none). The food values are
// stored as of a day ago, like the other sample pets.
if (!state.pets32Seeded) {
  const at = Date.now() - 9 * 86400000;
  const fed = Date.now() - 86400000;
  if (!(state.pets || []).some((p) => p.person === 'Leonard Brandt'))
    state.pets = [
      ...(state.pets || []),
      {
        id: 'leonard-brandt',
        person: 'Leonard Brandt',
        species: 'goldendoodle',
        name: 'Waffles',
        adoptedAt: at,
        food: { v: 85, at: fed },
        fun: { v: 90, at: fed },
        inChat: true,
        cared: 1,
        gear: { head: '', face: '', neck: 'bandana', body: '', extra: '', palette: '' },
        babyBorn: false,
      },
    ];
  state.pets32Seeded = 1;
}
// The pig: a second pet for Leonard (he asked for it), round and pink. The pig
// came with 4.0, so only once it's on for everyone.
if (!state.pigSeeded && state.controls?.v4Live === true) {
  const waffles = (state.pets || []).find((p) => p.person === 'Leonard Brandt');
  if (waffles && !waffles.extra) {
    const fed = Date.now() - 86400000;
    waffles.extra = {
      species: 'pig',
      name: 'Pudding',
      adoptedAt: Date.now() - 2 * 86400000,
      food: { v: 95, at: fed },
      fun: { v: 80, at: fed },
      inChat: true,
      cared: 1,
      gear: { head: '', face: '', neck: '', body: '', extra: '', palette: '' },
      babyBorn: false,
    };
  }
  state.pigSeeded = 1;
}
// Cats for the Cat Cup (4.0): a cat for Asher and a few teammates (each a
// second pet, after the one they have), so a cats-only bracket has players.
if (!state.catCupSeeded) {
  const fed = Date.now() - 86400000;
  const cat = (name, days) => ({
    species: 'cat',
    name,
    adoptedAt: Date.now() - days * 86400000,
    food: { v: 80, at: fed },
    fun: { v: 85, at: fed },
    inChat: true,
    cared: 1,
    gear: { head: '', face: '', neck: '', body: '', extra: '', palette: '' },
    babyBorn: false,
  });
  const give = (person, name, days) => {
    const doc = (state.pets || []).find((p) => p.person === person);
    if (!doc || petsIn(doc).some((p) => p.species === 'cat')) return;
    const merged = docOf(person, [...petsIn(doc), cat(name, days)]);
    Object.keys(doc).forEach((k) => k !== 'id' && delete doc[k]);
    Object.assign(doc, merged);
  };
  give(REQUESTS_TO, 'Pixel', 9);
  give('Owen Parker', 'Socks', 12);
  give('Grace Molina', 'Juniper', 7);
  give('Daniel Reyes', 'Tofu', 10);
  state.catCupSeeded = 1;
}
// Pets can die (demoPetDeath.js): its samples, then the same check the
// server runs, as of now (and every minute while the pets are shown).
const petDeath = demoPetDeath({ get: () => state, commit: () => commit(), uid });
petDeath.seedSamples();
petDeath.sweep();
// Pet battles (demoBattles.js): the server's checks on the demo's pets, and a
// demo teammate who answers a battle on their own.
const petBattles = demoBattles({ get: () => state, commit: () => commit(), play: (...a) => demoStore.play(...a) });
// Chess (demoChess.js): a demo teammate who plays a chess challenge on their own.
const chessDriver = demoChess({ get: () => state, play: (...a) => demoStore.play(...a) });
// The other board games (demoBoards.js): the same, with each game's own Trotbot.
const boardDriver = demoBoards({ get: () => state, play: (...a) => demoStore.play(...a) });
const empireDriver = demoEmpire({ get: () => state, play: (...a) => demoStore.play(...a) });
petBattles.seed();
// Loans (demoLoans.js): the same checks as functions/loans.js.
const loans = demoLoans({ get: () => state, commit: () => commit(), uid, rulesFor: (name) => demoRules(name) });
// Gambling buddy (demoBuddy.js): the same decisions as functions/buddy.js.
const buddies = demoBuddy({ get: () => state, commit: () => commit(), uid });

// Refunds on game cards (ownerRefund, disputeDecide): the person's history
// line for the card, and the card's "Refunded by Asher" tag, like the server.
function demoLine({ who, conv, msgId, game, net, cardAt }) {
  const recent = (state.bank || {})[who]?.recent || [];
  const note = (title, body = '') => ({ note: { title, body } });
  if (recent.some((x) => x.hold === msgId)) return { problem: note('Their bet in that game is still held.', 'Finish or cancel the game first.') };
  const theirs = (state.coins || []).filter((x) => x.reverses && (x.to === who || x.person === who));
  const gone = theirs.filter((x) => x.type === 'grant').map((x) => x.reverses);
  const link = dispute.linkCard(recent, gone, { conv, msgId, game, net, cardAt }, theirs.map((x) => x.reverses));
  return link.problem ? { problem: note(link.problem, link.body) } : link;
}
// A handled casino report: the owner's "X reported a … result" notification
// goes away (by its report id; older ones by who sent it and when).
function clearReportNote(x) {
  state.inbox = (state.inbox || []).filter(
    (n) => !(n.type === 'dispute' && (n.report === x.id || (!n.report && /reported a/.test(n.title || '') && Math.abs((n.at || 0) - (x.at || 0)) < 120000 && n.title.startsWith(x.by.split(' ')[0])))),
  );
}
// Who's watching the move to #arcade (the owner's Controls screen).
const moveWatchers = new Set();
function demoTag(conv, msgId, tag) {
  const list = (state.chat || {})[conv] || [];
  const k = personId(tag.name);
  state.chat = { ...state.chat, [conv]: list.map((x) => (x.id === msgId ? { ...x, cmd: { ...x.cmd, adjust: { ...(x.cmd.adjust || {}), [k]: tag } } } : x)) };
}

function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: keep in memory */
  }
  // Tests: localStorage 'demo-snap-lag' ("1000-3000", ms) shows changes that
  // late, like a slow connection's snapshots coming after the play answer.
  const lag = snapLag();
  if (lag) return setTimeout(() => listeners.forEach((fn) => fn()), lag);
  for (const fn of listeners) fn();
}
function snapLag() {
  try {
    const [a, b = a] = (localStorage.getItem('demo-snap-lag') || '').split('-').map(Number);
    return a > 0 ? a + Math.random() * (b - a) : 0;
  } catch {
    return 0;
  }
}

// Firestore refuses undefined anywhere in what it's given, so this does too:
// a save that would fail in the real app fails here.
function noUndefined(x, at = '') {
  if (x === undefined) throw new Error(`Unsupported field value: undefined (found in field ${at})`);
  if (Array.isArray(x)) x.forEach((v, i) => noUndefined(v, `${at}[${i}]`));
  else if (x && Object.getPrototypeOf(x) === Object.prototype) for (const [k, v] of Object.entries(x)) noUndefined(v, at ? `${at}.${k}` : k);
  return x;
}

function listen(fn) {
  listeners.add(fn);
  fn();
  return () => listeners.delete(fn);
}

// Learn in demo mode (demoLearn.js plays from demo-only sample questions).
const learn = demoLearn(() => state, commit, listen, () => ({ rename: demoRenameNow, roles: demoNames().map((name) => ({ name })), managers: [OWNER, ...(state.managers || DEMO_MANAGERS)] }));
learn.ensureDaily();

// A shiftEdits record (the same shape firebaseStore.js writes).
function addShiftEdit(shift, kind, after, actor, at, requestId) {
  const edit = {
    id: uid(),
    shiftId: shift.id,
    person: shift.person,
    kind,
    by: actor.name,
    at,
    before: shift.start != null ? { start: shift.start, end: shift.end ?? null } : null,
    after,
    ...(requestId ? { requestId } : {}),
  };
  state.shiftEdits = [edit, ...(state.shiftEdits || [])].slice(0, 200);
}

// The server asks the scheduled lab check-in (functions/index.js
// scheduledCheckin); the demo asks it when the app opens, on the same days.
function demoScheduledCheckin() {
  const s = state.settings?.checkinSchedule;
  if (!s?.on || !(s.slots || []).length) return;
  const today = teamDay(Date.now());
  if (!asksOn(s, today) || Date.now() < teamMidnight(today) + (s.newDay ? 0 : clockMs(s.time))) return;
  // Not once the times are over, like the server's (shared/checkin.js askWindow).
  const until = timesOver(today, scheduledCheckinFields(s, today), state.settings?.autoShiftTimes);
  if (Date.now() >= until && (s.newDay || teamMidnight(today) + clockMs(s.time) < until)) return;
  if ((state.checkins || []).some((c) => c.date === today)) return;
  state.checkins = [
    ...(state.checkins || []),
    { id: `auto-${today}`, date: today, question: s.question || 'Who’s going to the lab today?', ...scheduledCheckinFields(s, today), answers: {}, by: s.by || 'Team management', auto: true, at: Date.now() },
  ];
  commit();
}
// Auto shifts and the lab location check (functions/autoshift.js), run by
// the demo every 15 seconds while the app is open: shifts start for Yes
// answers at the time's start, end at their planned end, and the check-in
// pushes land in the bell. The demo's lab spot is made up (labSpot below).
const clockText = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
let autoTimer = null;
function demoAutoShifts() {
  if (!autoTimer && typeof setInterval === 'function') autoTimer = setInterval(demoAutoShifts, 15000);
  const now = Date.now();
  const day = teamDay(now);
  const tell = (to, title, body, open) => {
    state.inbox = [{ id: uid(), type: 'shift', title, body, open, at: now, read: false, to }, ...(state.inbox || [])];
  };
  const loc = state.settings?.locCheck || {};
  const locOn = !!(loc.on && loc.set);
  let changed = false;
  const ends = new Map(autoEnds(state.shifts || [], now).map((e) => [e.id, e.end]));
  const remind = new Set(endReminders(state.shifts || [], now).map((s) => s.id));
  const labLog = state.controls?.labLog || 'required';
  // Logged since the shift began (functions/autoshift.js loggedSince).
  const loggedSince = (s) => {
    const l = (state.labLogs || []).find((x) => x.id === `${teamDay(s.start)}_${personId(s.person)}`);
    return !!l && Math.max(l.at || 0, l.updatedAt || 0) >= s.start;
  };
  if (ends.size || remind.size) {
    changed = true;
    state.shifts = (state.shifts || []).map((s) => {
      if (ends.has(s.id)) {
        life.shiftEnded(s.person);
        // 4.0: "Lunch shift done · 45 min. Tap to log it."
        const four = demoV4For(s.person);
        const note = autoEndNote(s, ends.get(s.id), { four, labLog, logged: four && loggedSince(s) });
        if (note) tell(s.person, note.title, note.body, note.open);
        return { ...s, end: ends.get(s.id), autoEndedAt: now };
      }
      if (remind.has(s.id)) {
        tell(s.person, `${autoLabel(s)} ends at ${clockText(s.plannedEnd)}`, endReminderNote(s, { four: demoV4For(s.person), labLog }).body, 'shift:end');
        return { ...s, endReminded: true };
      }
      return s;
    });
  }
  if (!(state.controls?.off || []).includes('checkins')) {
    const made = new Set(state.autoShiftLog || []);
    const grades = Object.fromEntries((state.roles || []).map((r) => [r.id, r.grade]));
    const plans = planAutoShifts({
      day,
      now,
      checkins: state.checkins || [],
      times: state.settings?.autoShiftTimes,
      gradeOf: (n) => grades[personId(n)] || DEMO_GRADES[n] || DEFAULT_GRADE,
      shifts: state.shifts || [],
      made,
    });
    for (const p of plans) {
      changed = true;
      state.autoShiftLog = [...(state.autoShiftLog || []), p.id].slice(-300);
      // Auto shifts came with 4.0: a Yes from someone without it makes no
      // shift (and the log keeps a later launch from making it late).
      if (!demoV4For(p.person)) continue;
      state.shifts = [...(state.shifts || []), { id: p.id, ...autoShiftDoc({ ...p, day }, now), ...(locOn && { locAsked: true }) }];
      if (locOn) tell(p.person, `${autoLabel({ auto: p.slot })} started. Are you at the lab?`, 'Tap to check in.', 'shift:check');
      else tell(p.person, `Your ${autoWord({ auto: p.slot })} shift started`, `Ends at ${clockText(p.end)}. You can end it early or stay up to 20 minutes later.`, 'shift:end');
    }
  }
  if (locOn) {
    const checked = state.shiftLocs || {};
    state.shifts = (state.shifts || []).map((s) => {
      if (s.end != null || checked[s.id] || !demoV4For(s.person)) return s;
      const began = Math.max(s.start || 0, s.at || 0);
      if (!(began >= (loc.since || Infinity))) return s;
      const ask = !s.locAsked && now - began <= 30 * 60000;
      const rem = !s.locReminded && now - began >= 10 * 60000 && now - began <= 2 * 3600000;
      if (!ask && !rem) return s;
      changed = true;
      tell(s.person, ask ? `${s.auto ? autoLabel(s) : 'Shift'} started. Are you at the lab?` : 'Still need to check in at the lab', 'Tap to check in.', 'shift:check');
      return { ...s, locAsked: true, ...(rem && { locReminded: true }) };
    });
  }
  if (changed) commit();
}
// The labLocation callable (functions/autoshift.js), on the demo's docs.
function demoLabLocation(input, actor) {
  const now = Date.now();
  const me = actor.name;
  const loc = state.settings?.locCheck || {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const point = { lat: num(input?.lat), lng: num(input?.lng) };
  const acc = num(input?.acc);
  const fail = (title) => ({ ok: false, note: { title, body: '' } });
  const setLoc = (patch) => {
    state.settings = { ...(state.settings || {}), locCheck: { ...loc, ...patch } };
    commit();
  };
  // The lab location check came with 4.0.
  const v4 = demoV4For(me);
  if (input?.action === 'check') {
    if (!loc.on || !loc.set || !v4) return { ok: false, off: true };
    const shift = (state.shifts || []).find((s) => s.id === input.shiftId);
    if (!shift || shift.person !== me) return fail('That shift isn’t yours.');
    if (shift.end != null) return fail('That shift already ended.');
    const prev = (state.shiftLocs || {})[shift.id] || null;
    const tries = (prev?.tries || 0) + 1;
    if (tries > CHECKS_PER_SHIFT) return { ok: true, result: prev.result, limited: true };
    const rec = checkRecord({ spot: state.labSpot, point, acc, denied: input.denied === true, radius: loc.radius, now });
    const keep = better(rec.result, prev?.result);
    state.shiftLocs = { ...(state.shiftLocs || {}), [shift.id]: keep ? { ...rec, id: shift.id, person: shift.person, shiftId: shift.id, start: shift.start, tries } : { ...prev, tries } };
    commit();
    return { ok: true, result: keep ? rec.result : prev.result };
  }
  if (!actor.admin) return fail('Only team management can do that.');
  if (!v4) return fail('That isn’t on yet.');
  if (input?.action === 'test') {
    if (!validPoint(state.labSpot)) return fail('Set the lab’s location first.');
    if (!validPoint(point)) return fail('Couldn’t read your location.');
    const rec = checkRecord({ spot: state.labSpot, point, acc, radius: loc.radius, now });
    return { ok: true, dist: rec.dist, acc: rec.acc, result: rec.result, radius: cleanRadius(loc.radius ?? RADIUS_DEFAULT) };
  }
  if (input?.action === 'set') {
    if (!validPoint(point)) return fail('Those coordinates aren’t right. Use “lat, lng”, like 12.3, -45.6.');
    const radius = cleanRadius(input.radius ?? loc.radius ?? RADIUS_DEFAULT);
    state.labSpot = { lat: point.lat, lng: point.lng };
    setLoc({ set: true, radius, setBy: me, setAt: now, on: !!loc.on, since: loc.since || 0 });
    return { ok: true, radius, ...(Number.isFinite(acc) && { acc: Math.round(acc) }) };
  }
  if (input?.action === 'radius') {
    const radius = cleanRadius(input.radius);
    setLoc({ radius });
    return { ok: true, radius };
  }
  if (input?.action === 'on') {
    const on = input.on === true;
    if (on && !loc.set) return fail('Set the lab’s location first.');
    setLoc({ radius: cleanRadius(loc.radius ?? RADIUS_DEFAULT), on, since: on ? (loc.on ? loc.since : now) : loc.since || 0 });
    return { ok: true, on };
  }
  return fail('Unknown action.');
}

const clockMs = (hhmm) => {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return ((h || 0) * 60 + (m || 0)) * 60000;
};

// Fridays at 6 PM, like the real draw (local time in the demo).
function nextFridayLocal(now) {
  const d = new Date(now);
  d.setHours(18, 0, 0, 0);
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  if (d.getTime() <= now) d.setDate(d.getDate() + 7);
  return d.getTime();
}
// Change fields on a command card's cmd (the open lottery card).
// The app's own wallets (Workspace hands them over with useWallets), for the
// ceiling on awards, as on the server.
let demoWallet = null;
// The daily and weekly goals' check (set below, once goals are defined).
let demoGoalsTick = null;
const demoBalance = (name) => {
  try {
    return demoWallet ? demoWallet(name).balance : 0;
  } catch {
    return 0;
  }
};
// The coin settings as the server reads them (bet limits, the season).
const demoCfg = () => coinSettings(state.settings?.coins, state.coinSeason);
// 4.0 in the demo, like the server's v4For / rulesFor (functions/v4.js): the
// owner always, everyone else once he launches it (settings/controls v4Live).
const demoV4For = (name) => state.controls?.v4Live === true || name === REQUESTS_TO;
const demoRules = (name) => coinRules(demoV4For(name));
// The lowest balance in the last day (pay that grows with it, before 4.0).
const demoLow = (name, now = Date.now()) => {
  try {
    return demoWallet ? earnBalance(demoWallet(name).history, now) : 0;
  } catch {
    return 0;
  }
};

// ---------- Tournaments in demo mode (shared/tournament.js) ----------
const arcadeList = () => (state.chat || {})[ARCADE] || [];
const findCard = (id) => arcadeList().find((x) => x.id === id) || null;
const putCard = (id, patch) => {
  state.chat = { ...state.chat, [ARCADE]: arcadeList().map((x) => (x.id === id ? { ...x, ...patch } : x)) };
};
const addArcade = (m) => {
  state.chat = { ...(state.chat || {}), [ARCADE]: [...arcadeList(), m] };
  return m;
};
// Coins for a tournament (fees held and back, the pot), like the server's payOut.
function tourneyMoney(money, id, balanceOf, now) {
  const winners = money.filter((x) => x.delta > 0 && x.entry?.shown > 0).map((x) => x.name);
  const { money: paid } = arcade.capMoney(money, Object.fromEntries(winners.map((n) => [n, balanceOf(n)])), demoRules);
  for (const x of paid) {
    const b = (state.bank || {})[x.name] || {};
    state.bank = { ...(state.bank || {}), [x.name]: casino.bankAfter(b, x.name, x.delta, arcade.moneyLine(x, 'tourney', id, ARCADE), {}, now) };
  }
}
const tourneyTimers = new Set();
// Run tourneyTick when sign-up closes (the server's settleGames does it there).
function tickAt(id, at, ctx) {
  if (tourneyTimers.has(id)) return;
  tourneyTimers.add(id);
  setTimeout(() => {
    tourneyTimers.delete(id);
    tourneyTick(id, Date.now(), ctx);
    commit();
  }, Math.max(500, at - Date.now() + 200));
}
// A demo match: a teammate against you plays like a demo challenger (chess
// and the board games); two teammates finish on their own a moment later.
function driveMatch(cardId, pub, ctx) {
  const me = actorName();
  const demoSide = [pub.a, pub.b].filter((n) => n !== me);
  if (demoSide.length === 2) {
    setTimeout(async () => {
      const c = findCard(cardId)?.cmd;
      if (!c || c.status === 'done') return;
      const loser = Math.random() < 0.5 ? pub.a : pub.b;
      await demoStore.play({ action: 'move', conv: ARCADE, msgId: cardId, move: 'resign' }, { name: loser, uid: `demo-${personId(loser)}` }, ctx);
    }, 2500 + Math.random() * 2500);
    return;
  }
  const opp = demoSide[0];
  // A Cat Cup match: the demo teammate picks a move each round.
  if (findCard(cardId)?.cmd?.name === 'battle') petBattles.drive({ conv: ARCADE, msgId: cardId, opp, ctx });
  else if (pub.tourney && arcade.BOARD_GAMES.includes(findCard(cardId)?.cmd?.name)) boardDriver.drive({ conv: ARCADE, msgId: cardId, opp, game: findCard(cardId).cmd.name, ctx });
  else if (findCard(cardId)?.cmd?.name === 'chess') chessDriver.drive({ conv: ARCADE, msgId: cardId, opp, ctx });
}
// The person using the demo (the last one to touch a tournament): their own matches wait for them.
let tourneyHuman = '';
const actorName = () => tourneyHuman;
function tourneyTick(id, now, ctx) {
  const card = findCard(id);
  const c = card?.cmd;
  if (!c || c.name !== 'tourney') return;
  let t = c.game;
  if (t.status === 'done' || t.status === 'cancelled') return;
  const ended = {};
  if (t.status === 'playing')
    t.matches.forEach((m, i) => {
      if (!m.card || m.winner) return;
      const mc = findCard(m.card)?.cmd;
      if (!mc) t = tourney.setCard(t, i, '');
      else ended[i] = { status: mc.status, winner: mc.game?.winner || '' };
    });
  const s = tourney.step(t, ended, now, secureRandom);
  t = s.t;
  let xp = s.xp || [];
  const made = [];
  const tried = new Set();
  // A walkover (a Cat Cup cat that left) can make the next match ready.
  for (let pass = 0; pass < 8; pass++) {
    const ready = tourney.readyOf(t).filter((i) => !tried.has(i));
    if (!ready.length) break;
    for (const i of ready) {
      tried.add(i);
      const m = t.matches[i];
      const mc = tourney.isCup(t) ? tourney.matchCard(t, i, now, secureRandom, { [m.a]: demoCat(t, m.a, now), [m.b]: demoCat(t, m.b, now) }) : tourney.matchCard(t, i, now, secureRandom);
      if (mc.walkover) {
        const w = tourney.walkover(t, i, mc.walkover);
        if (!w.same) (t = w.t), (xp = xp.concat(w.xp));
        continue;
      }
      if (mc.error) continue;
      const { status, ...game } = mc.pub;
      const msg = addArcade({ id: uid(), text: `🏆 ${game.tourney.label}: ${m.a} vs ${m.b}`, by: 'Trotbot', byUid: 'trotbot', bot: true, at: now, cmd: { name: t.game, game, status, bet: 0 }, mentions: mc.mentions, taskIds: [], replyTo: null, reactions: {}, four: true });
      state.gameSecrets = { ...(state.gameSecrets || {}), [msg.id]: mc.secret };
      t = tourney.setCard(t, i, msg.id);
      made.push([msg.id, game]);
    }
  }
  // The Cat Cup's XP, on the cats (like the server), once.
  if (xp.length) {
    const paid = xp.map((x) => {
      let got = 0;
      state.pets = (state.pets || []).map((p) => {
        if (p.person !== x.name) return p;
        const k = petsIn(p).findIndex((q) => Number(q.adoptedAt) === Number(x.born));
        if (k < 0) return p;
        got = x.xp;
        return { ...withXp(p, k, x.xp), id: p.id };
      });
      return { name: x.name, pet: x.pet, xp: got };
    });
    t = { ...t, xpPaid: paid };
  }
  if (s.money.length) tourneyMoney(s.money, id, ctx.balanceOf, now);
  const over = t.status === 'done' || t.status === 'cancelled';
  putCard(id, { cmd: { ...c, game: t, status: t.status }, ...(over && { pinned: false }) });
  if (t.status === 'done')
    addArcade({ id: uid(), text: tourney.isCup(t) ? tourney.cupResult(t) : `🏆 ${t.winner} won ${t.name}!${t.second ? ` ${t.second} came second.` : ''}${t.prize ? ` Prize: ${t.prize}` : ''}`, four: true, by: 'Trotbot', byUid: 'trotbot', bot: true, at: now + 1, mentions: [t.winner, t.second].filter(Boolean), taskIds: [], replyTo: null, reactions: {} });
  for (const [cid, game] of made) driveMatch(cid, game, ctx);
  if (t.status === 'signup') tickAt(id, t.signupEnds, ctx);
}
// A Cat Cup player's cat as it is now, with its level (the server's catNow), or null.
function demoCat(t, name, now) {
  const born = t.pets?.[name]?.born;
  const doc = (state.pets || []).find((p) => p.person === name) || null;
  const pet = petsIn(doc).find((p) => Number(p.adoptedAt) === Number(born) && p.species === tourney.CUP_SPECIES);
  return pet ? { pet, level: levelOf(totalXp(name, pet, state.shifts || [], now)).level } : null;
}
// Which pet someone signs up for the Cat Cup (the server's catToEnter).
function demoCatToEnter(name, born) {
  const list = petsIn((state.pets || []).find((p) => p.person === name) || null);
  return (born == null || born === '' ? list.find((p) => p.species === tourney.CUP_SPECIES) : list.find((p) => Number(p.adoptedAt) === Number(born))) || null;
}
function demoTourney({ req, actor, me, now, balanceOf, ctx }) {
  const note = (title, body = '') => ({ note: { title, body } });
  const op = String(req.op || '');
  tourneyHuman = me;
  const coinsOff = me !== REQUESTS_TO && (state.controls?.off || []).includes('coins');
  // Tournaments came with 4.0 (like the server's tourneyAction).
  if ((op === 'create' || op === 'join') && !demoV4For(me)) return note(SOON);
  const battlesOff = me !== REQUESTS_TO && (state.controls?.off || []).includes(battleRules.FEATURE);
  if (op === 'create') {
    if (!actor.admin) return note('Only team management can start a tournament.');
    if (req.t?.game === tourney.CAT_CUP && battlesOff) return note(...battleRules.OFF_NOTE);
    const id = uid();
    const t = tourney.create(req.t || {}, { by: me, now, id });
    if (t.error) return note(t.error, t.body);
    if (t.fee && coinsOff) return note('🪙 Jackson coins are off right now.', 'Make it with no entry fee, or wait until they’re back.');
    if (t.fee > demoCfg().bets.max) return note(`The entry fee can be ${coinsText(demoCfg().bets.max)} coins at most.`, 'That’s the most a bet can be.');
    addArcade({ id, text: tourney.isCup(t) ? `🏆 ${t.name}: a pet battle tournament for cats` : `🏆 ${t.name}: a ${tourney.GAME_NAMES[t.game]} tournament`, by: 'Trotbot', byUid: 'trotbot', bot: true, at: now, cmd: { name: 'tourney', game: t, status: t.status }, mentions: [], taskIds: [], replyTo: null, reactions: {}, pinned: true, pinnedAt: now, pinnedBy: me });
    // Demo teammates sign up over the next few seconds (for the Cat Cup, the ones with a cat).
    const others = ROSTER.filter((n) => n !== me && (!tourney.isCup(t) || demoCatToEnter(n))).slice(0, 4);
    others.forEach((n, k) =>
      setTimeout(() => {
        const c = findCard(id)?.cmd;
        if (!c || c.status !== 'signup' || !demoV4For(n)) return;
        const r = tourney.join(c.game, n, { balance: balanceOf(n), now: Date.now(), cat: tourney.isCup(c.game) ? demoCatToEnter(n) : null });
        if (r.error) return;
        tourneyMoney(r.money, id, balanceOf, Date.now());
        putCard(id, { cmd: { ...c, game: r.t } });
        commit();
      }, 1200 * (k + 1)),
    );
    tickAt(id, t.signupEnds, ctx);
    return { ok: true, id };
  }
  const id = String(req.id || '');
  const card = findCard(id);
  const c = card?.cmd;
  if (!c || c.name !== 'tourney') return note('That tournament is gone.');
  if (op === 'peek') {
    tourneyTick(id, now, ctx);
    return { ok: true };
  }
  if (op === 'start') {
    if (!actor.admin) return note('Only team management can start it early.');
    if (c.game.status === 'signup') putCard(id, { cmd: { ...c, game: { ...c.game, signupEnds: Math.min(c.game.signupEnds, now) } } });
    tourneyTick(id, now, ctx);
    return { ok: true };
  }
  if (op === 'cancel' && !actor.admin) return note('Only team management can call it off.');
  const t = c.game;
  let r;
  if (op === 'join') {
    if (tourney.isCup(t) && battlesOff) return note(...battleRules.OFF_NOTE);
    if (t.fee) {
      if (coinsOff) return note('🪙 Jackson coins are off right now.', 'A tournament with an entry fee can’t take sign-ups while they’re off.');
      const lock = loans.lockFor(me, balanceOf);
      if (lock) return note(lock.title, lock.body);
      const big = betTooBig(t.fee, balanceOf(me), demoCfg(), demoRules(me));
      if (big) return note(...big);
    }
    r = tourney.join(t, me, { balance: balanceOf(me), now, cat: tourney.isCup(t) ? demoCatToEnter(me, req.born) : null });
  } else if (op === 'leave') r = tourney.leave(t, me);
  else if (op === 'cancel') r = tourney.cancel(t);
  else return note('Unknown tournament action.');
  if (r.error) return note(r.error);
  tourneyMoney(r.money, id, balanceOf, now);
  putCard(id, { cmd: { ...c, game: r.t, status: r.t.status }, ...(r.t.status === 'cancelled' && { pinned: false }) });
  return { ok: true, card: { game: r.t, status: r.t.status } };
}


// Coins from games and quizzes, the way functions/award.js pays them: each
// source capped per person per team day, and a key pays only once.
function demoAward({ person, amount, source, label = '', key = '' }, now = Date.now()) {
  const want = Math.floor(Number(amount) || 0);
  const cap = AWARD_CAPS[source] || 0;
  if (!person || want <= 0 || !cap) return 0;
  const keys = state.awardKeys || {};
  if (key && keys[key]) return 0;
  const day = teamDay(now);
  const sofar = (state.coins || [])
    .filter((x) => x.type === 'award' && x.person === person && x.source === source && x.day === day)
    .reduce((t, x) => t + (x.base ?? x.amount ?? 0), 0);
  // Cut to what still fits under the ceiling, like the server. Before 4.0
  // the cap counts normal coins and a big balance pays more for them (3.2).
  const rules = demoRules(person);
  const base = Math.min(want, Math.max(0, cap - sofar));
  const pay = rules.scale ? scaledPay(source, base, demoLow(person, now), rules) : Math.min(base, Math.floor(ceilingRoom(demoBalance(person), rules)));
  if (!(pay > 0)) return 0;
  state.coins = [...(state.coins || []), { id: uid(), type: 'award', person, amount: pay, ...(pay !== base && { base }), source, label: String(label).slice(0, 80), day, at: now }];
  if (key) state.awardKeys = { ...keys, [key]: { person, source, day, at: now } };
  return pay;
}
// The daily and weekly goals (functions/goals.js), from the demo's own tasks
// and shifts: the same docs, the same picks, paid once through demoAward.
demoGoalsTick = (name, now = Date.now()) => {
  if ((state.controls?.off || []).includes('goals')) return false;
  // Goals came with 4.0: nothing counts or pays without it.
  if (!demoV4For(name)) return false;
  const key = nameKey(name);
  const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : Number(v) || 0);
  let changed = false;
  const apply = (id, base, goals, span, change) => {
    const docs = state.goals || {};
    const doc = docs[id] || {};
    const patch = change(doc);
    if (!patch) return;
    const next = { ...doc, ...patch };
    const reached = goalsLib.newlyReached(goals, next);
    for (const g of reached) demoAward({ person: name, amount: g.coins, source: 'goal', label: `Goal: ${g.text}`, key: goalsLib.goalKey(key, span, g.id) }, now);
    state.goals = { ...docs, [id]: { ...base, ...next, paid: [...new Set([...(doc.paid || []), ...reached.map((g) => g.id)])], person: name, at: now } };
    changed = true;
  };
  const both = (span, change) => {
    apply(goalsLib.dayDocId(key, span.day), { day: span.day }, goalsLib.dailyGoals(key, span.day), span.day, change);
    apply(goalsLib.weekDocId(key, span.mon), { mon: span.mon }, goalsLib.WEEKLY_GOALS, `w${span.mon}`, change);
  };
  const today = goalsLib.todaySpan(now);
  for (const t of state.tasks || [])
    if (t.status === 'done' && !t.deletedAt && (t.assignees || []).includes(name) && t.createdBy !== name && teamDay(ms(t.completedAt)) === today.day)
      both(today, (doc) => goalsLib.withTask(doc, t.id));
  for (const x of state.shifts || []) {
    if (x.person !== name || x.end == null || !(x.end > x.start)) continue;
    const span = goalsLib.shiftSpan(x.start, now);
    if (span) both(span, (doc) => goalsLib.withShift(doc, x.id, (x.end - x.start) / 60000));
  }
  return changed;
};
// Returns { name: paid } for prizes the daily limit cut short (shown on the card).
const payDemoAwards = (awards, msgId, now) => {
  const cut = {};
  for (const a of awards || []) {
    const paid = demoAward({ ...a, source: 'game', key: `game-${msgId}-${personId(a.person)}` }, now);
    if (paid < a.amount) cut[a.person] = paid;
  }
  return cut;
};
// Demo mode's own few /trivia questions and /hangman words. The real ones
// stay on the server (Firestore's quizBanks, functions/bankStore.js), out of the app.
const DEMO_ARCADE = {
  trivia: [
    ['How long is the autonomous period of an FTC match?', '30 seconds', '15 seconds', '45 seconds', '1 minute'],
    ['What does CAD stand for?', 'Computer-aided design', 'Custom assembly drawing', 'Calibrated axis drive', 'Coded arm design'],
    ['Which tool measures a part’s thickness most precisely?', 'Calipers', 'A tape measure', 'A ruler', 'A square'],
    ['What does a motor encoder count?', 'How far the shaft turned', 'The battery’s voltage', 'The motor’s temperature', 'The robot’s weight'],
  ],
  words: [
    ['ALLEN KEY', 'Tool'],
    ['GYROSCOPE', 'Sensor'],
    ['SPROCKET', 'Part'],
    ['AUTONOMOUS', 'Match'],
  ],
};

function setCard({ conv, id }, fields) {
  const list = state.chat?.[conv];
  if (!list) return;
  state.chat = { ...state.chat, [conv]: list.map((x) => (x.id === id ? { ...x, cmd: { ...x.cmd, ...fields } } : x)) };
}

let reminderTimer = null;
function startReminders() {
  if (reminderTimer) return;
  const tick = () => {
    const now = Date.now();
    const due = (state.reminders || []).filter((r) => r.at <= now);
    if (!due.length) return;
    state.reminders = state.reminders.filter((r) => r.at > now);
    state.inbox = [
      ...due.map((r) => ({
        id: uid(),
        type: 'reminder',
        icon: '⏰',
        title: 'Reminder',
        body: r.text,
        open: r.conv ? `chat:${r.conv}` : '',
        at: now,
        read: false,
      })),
      ...(state.inbox || []),
    ];
    commit();
  };
  tick();
  reminderTimer = setInterval(tick, 5000);
}
if ((state.reminders || []).length) startReminders();

// Tests (scripts/test-no-shift.mjs): other people busy in a demo chat while
// you play. demo-post { conv, m } adds a message from someone else at the end;
// demo-edit { conv, id, patch } changes one that's there (a reaction, their
// game card moving on). localStorage 'demo-lag' (ms) answers game moves like a
// server a phone's round trip away; 'demo-no-card' leaves the card out of a
// casino move's answer (like the server before 3.1.1).
if (typeof window !== 'undefined') {
  window.addEventListener('demo-post', (e) => {
    const { conv, m } = e.detail || {};
    if (!conv || !m?.by) return;
    const msg = { id: uid(), text: '', mentions: [], taskIds: [], replyTo: null, reactions: {}, at: Date.now(), ...m };
    state.chat = { ...(state.chat || {}), [conv]: [...((state.chat || {})[conv] || []), msg] };
    commit();
  });
  window.addEventListener('demo-edit', (e) => {
    const { conv, id, patch } = e.detail || {};
    const list = (state.chat || {})[conv];
    if (!list || !patch) return;
    state.chat = { ...state.chat, [conv]: list.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
    commit();
  });
}
const demoLag = () => {
  try {
    const ms = Number(localStorage.getItem('demo-lag')) || 0;
    return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : null;
  } catch {
    return null;
  }
};

// Who counts as on the team in the demo (the starting roster and anyone added).
const demoNames = () => [...new Set([...ROSTER, ...(state.roles || []).filter((r) => r.name && !r.removed).map((r) => r.name)])];

// The Lab log page's reads and server calls (demoLabPage.js).
const labPage = demoLabPage({ get: () => state, commit: () => commit(), uid, v4For: (n) => demoV4For(n), listen: (fn) => listen(fn) });
// Season Wrapped (demoWrapped.js): a made-up season, and the wrapped calls.
const wrappedCalls = demoWrapped({ get: () => state, commit: () => commit(), uid, v4For: (n) => demoV4For(n), roster: () => demoNames(), listen: (fn) => listen(fn) });
// Kudos (4.0, demoKudos.js): the same checks as functions/kudos.js.
const demoRenameNow = (n) => {
  const renames = { ...DEMO_RENAMED, ...(state.renames || {}) };
  let x = n;
  for (let i = 0; i < 10 && renames[x] && renames[x] !== x; i++) x = renames[x];
  return x;
};
const kudosCalls = demoKudos({
  get: () => state,
  commit: () => commit(),
  uid,
  v4For: (n) => demoV4For(n),
  listen: (fn) => listen(fn),
  lag: () => demoLag(),
  team: () => ({ rename: demoRenameNow, roles: demoNames().map((name) => ({ name })), people: [], managers: [OWNER, ...(state.managers || DEMO_MANAGERS)] }),
  notifyOn: (n) => (state.profiles || []).find((p) => p.name === n)?.notify?.kudos !== 'none',
});
export const demoStore = {
  ...labPage,
  ...kudosCalls,
  ...wrappedCalls,
  ...learn,
  mode: 'demo',

  onAuth(cb) {
    cb({ uid: 'demo' });
    return () => {};
  },
  async getMember() {
    // ?demo=member previews the app as a regular teammate; ?demo=signin shows
    // the sign-in screen (Asher "has" a password there, everyone else makes one);
    // ?demo=pending, a new name waiting for team management to let it in;
    // ?demo=manager, Daniel: team management, but not the owner.
    const as = new URLSearchParams(location.search).get('demo');
    if (as === 'signin' && !sessionStorage.getItem('demo-signed-in')) return null;
    // Removed from the team (the preview's stand-in for the server deleting this device's sign-in).
    if (localStorage.getItem('demo-removed') === '1') return null;
    if (as === 'pending') return { name: 'Riley Chen', admin: false, via: 'password', pending: true };
    if (as === 'manager') return { name: 'Daniel Reyes', admin: true, via: 'password' };
    // ?demo=newapp: an old Home Screen app still signed in with the team code
    // (Leonard, no password yet); ?demo=newapp-pw: Asher, who has one;
    // ?demo=newapp-offline: the server can't be reached.
    if (as === 'newapp' || as === 'newapp-offline') return { name: 'Leonard Brandt', admin: false, via: '' };
    if (as === 'newapp-pw') return { name: 'Asher Mosseri', admin: true, via: '' };
    const asMember = as === 'member';
    return asMember ? { name: 'Leonard Brandt', admin: false, via: 'password' } : { name: 'Asher Mosseri', admin: true, via: 'password' };
  },
  // Says so when this device's sign-in is gone: a test sets demo-removed in
  // localStorage and sends a demo-member-check event (or reopens the app).
  subscribeMember(uid, cb) {
    const check = () => localStorage.getItem('demo-removed') === '1' && cb(null, { cached: false });
    check();
    window.addEventListener('demo-member-check', check);
    return () => window.removeEventListener('demo-member-check', check);
  },
  forgetDevice() {},
  subscribeJoinRequests(cb) {
    return listen(() => cb([...(state.joinRequests || [])]));
  },
  async account({ action, name, password }) {
    if (new URLSearchParams(location.search).get('demo') === 'newapp-offline')
      throw new Error('Can’t reach the server right now. Try again in a minute.');
    // Letting a new name in puts them on the Roster; turning them away just
    // drops the request (the way functions/index.js does it). addedAt stands
    // in for the people doc the server writes (when they joined, activity.js).
    if (action === 'approve' || action === 'turnAway') {
      state.joinRequests = (state.joinRequests || []).filter((r) => r.name !== name);
      if (action === 'approve')
        state.roles = [...(state.roles || []).filter((r) => r.id !== personId(name)), { id: personId(name), name, removed: false, addedAt: Date.now(), updatedAt: Date.now(), updatedBy: REQUESTS_TO }];
      commit();
      return { ok: true };
    }
    if (action === 'answerReset') {
      state.resetRequest = null;
      commit();
      return { ok: true };
    }
    if (action === 'reset') {
      state.resetRequest = { name, by: 'Asher Mosseri', at: Date.now() };
      commit();
      return { ok: true, asked: true };
    }
    if (action === 'status' && !name) return { member: null, ...(localStorage.getItem('demo-removed') === '1' && { removed: true }) };
    if (action === 'status')
      return { hasPassword: name === 'Asher Mosseri', thisDevice: new URLSearchParams(location.search).get('demo')?.startsWith('newapp') === true };
    // Name and password, no team code (only Asher "has" a password here):
    // one answer for every failure, like the server.
    if (action === 'signInName') {
      const who = rosterMatch(name, demoNames());
      if (who !== 'Asher Mosseri' || password !== 'trotters1') return { error: NAME_FAIL };
      sessionStorage.setItem('demo-signed-in', '1');
      localStorage.removeItem('demo-removed');
      return { ok: true, member: { name: who, admin: true, via: 'password' } };
    }
    if (action === 'signIn' && password !== 'trotters1') return { error: 'That password isn’t right.' };
    if (action === 'signIn' || action === 'create') {
      sessionStorage.setItem('demo-signed-in', '1');
      localStorage.removeItem('demo-removed');
      return { ok: true, member: { name, admin: name === 'Asher Mosseri', via: 'password' } };
    }
    if (action === 'list')
      return { accounts: ['Asher Mosseri', 'Daniel Reyes', 'Leonard Brandt'].map((name, i) => ({ name, hasPassword: i < 2, setAt: Date.now() - 864e5, lastSignIn: Date.now() - i * 36e5 })) };
    return { ok: true };
  },
  // The demo's team code is "trotters" (functions/signin.js checks the real one).
  async signInNames(code) {
    if (String(code || '').trim().toLowerCase() !== 'trotters') return { error: 'That team code isn’t right. Check with a teammate.' };
    return { names: demoNames().sort((a, b) => a.localeCompare(b)) };
  },
  async saveSetupTicket() {},
  subscribeResetRequest(name, cb) {
    return listen(() => cb(state.resetRequest?.name === name ? state.resetRequest : null));
  },
  async leave() {
    localStorage.removeItem(KEY);
    globalThis.caches?.delete('robot-files').catch(() => {}); // bigModel.js
    signedOut(); // (or the browser asks about what was left)
    location.search = '';
  },
  subscribeInbox(name, cb) {
    // Pet offers carry who they are for; the rest is one shared inbox.
    return listen(() => cb([...(state.inbox || [])].filter((n) => !n.to || n.to === name).sort((a, b) => b.at - a.at)));
  },
  async markInboxRead(name, ids, read = true) {
    state.inbox = (state.inbox || []).map((n) => (ids.includes(n.id) ? { ...n, read } : n));
    commit();
  },
  async clearInbox(name, ids) {
    state.inbox = (state.inbox || []).filter((n) => !ids.includes(n.id));
    commit();
  },
  pushStatus: () => 'demo',
  async enablePush() {
    return 'demo';
  },
  async disablePush() {
    return 'demo';
  },
  async refreshPush() {},

  subscribePeople(cb) {
    return listen(() => cb([...(state.people || [])]));
  },

  subscribeTasks(cb) {
    // Trotbot's Done today posts (like the server's evening run).
    setTimeout(demoDoneTick, 0);
    return listen(() => cb(state.tasks.map((t) => ({ ...t }))));
  },

  async createTask(data, actor) {
    const now = Date.now();
    const task = {
      id: uid(),
      ...newTaskDefaults(data),
      createdAt: now,
      createdBy: actor.name,
      updatedAt: now,
      updatedBy: actor.name,
      completedAt: data.status === 'done' ? now : null,
    };
    state.tasks.push(task);
    state.activity[task.id] = [{ id: uid(), type: 'created', by: actor.name, at: now }];
    commit();
    return task.id;
  },

  async updateTask(id, patch, actor, prev) {
    const changes = describeChanges(prev, patch);
    if (!changes.length) return;
    const now = Date.now();
    state.tasks = state.tasks.map((t) =>
      t.id === id ? { ...t, ...patch, ...derivedFields(prev, patch, now), updatedAt: now, updatedBy: actor.name } : t,
    );
    const log = (state.activity[id] ||= []);
    for (const c of changes) log.push({ id: uid(), ...c, by: actor.name, at: now });
    commit();
    // The server ticks the checklist item a task was made from (onTaskChecklist).
    if (patch.status === 'done' && prev?.status !== 'done') demoTaskDone(state.tasks.find((t) => t.id === id), actor.name);
  },

  // Take it: only a task nobody has (like the real app's transaction).
  async takeTask(id, actor) {
    const now = state.tasks.find((t) => t.id === id);
    if (!now || now.deletedAt || now.assignees?.length) return false;
    await this.updateTask(id, { assignees: [actor.name] }, actor, now);
    return true;
  },

  // One change to a checklist or the links, on the newest copy (like the real
  // app's transaction).
  async updateTaskList(id, field, op, actor) {
    const prev = state.tasks.find((t) => t.id === id);
    if (!prev || !TASK_LISTS.includes(field)) return;
    return this.updateTask(id, { [field]: applyListOp(prev[field], op) }, actor, prev);
  },

  async trashTask(id, actor, restore = false) {
    state.tasks = state.tasks.map((t) =>
      t.id === id ? { ...t, deletedAt: restore ? null : Date.now(), deletedBy: restore ? '' : actor.name } : t,
    );
    (state.activity[id] ||= []).push({
      id: uid(),
      type: 'change',
      field: 'deleted',
      to: restore ? 'restored' : 'deleted',
      by: actor.name,
      at: Date.now(),
    });
    commit();
  },
  async deleteTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    delete state.activity[id];
    commit();
  },

  // Demo keeps only the thumbnail, as a data URL, so localStorage doesn't fill up.
  async addTaskPhoto(taskId, { thumb, width, height }, actor) {
    const dataUrl = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(thumb);
    });
    const photo = { id: uid(), url: dataUrl, thumbUrl: dataUrl, width, height, by: actor.name, at: Date.now() };
    state.tasks = state.tasks.map((t) => (t.id === taskId ? { ...t, photos: [...(t.photos || []), photo] } : t));
    (state.activity[taskId] ||= []).push({ id: uid(), type: 'change', field: 'photos', to: 'added', by: actor.name, at: Date.now() });
    commit();
  },
  async removeTaskPhoto(taskId, photo, actor) {
    state.tasks = state.tasks.map((t) => (t.id === taskId ? { ...t, photos: (t.photos || []).filter((p) => p.id !== photo.id) } : t));
    (state.activity[taskId] ||= []).push({ id: uid(), type: 'change', field: 'photos', to: 'removed', by: actor.name, at: Date.now() });
    commit();
  },

  subscribeActivity(taskId, cb) {
    return listen(() => cb([...(state.activity[taskId] || [])]));
  },

  async addComment(taskId, text, actor) {
    (state.activity[taskId] ||= []).push({ id: uid(), type: 'comment', text, by: actor.name, at: Date.now() });
    state.tasks = state.tasks.map((t) => (t.id === taskId ? { ...t, commentCount: (t.commentCount || 0) + 1 } : t));
    commit();
  },

  subscribeMilestones(cb) {
    return listen(() => cb([...(state.milestones || [])]));
  },
  async createMilestone(data, actor) {
    const now = Date.now();
    const ms = { id: uid(), ...newMilestoneDefaults(data), createdAt: now, createdBy: actor.name, updatedAt: now, updatedBy: actor.name };
    state.milestones = [...(state.milestones || []), ms];
    commit();
    return ms.id;
  },
  async updateMilestone(id, patch, actor) {
    const was = (state.milestones || []).find((m) => m.id === id);
    state.milestones = state.milestones.map((m) => (m.id === id ? mergeInto(m, { ...patch, updatedAt: Date.now(), updatedBy: actor.name }) : m));
    // The server's shout-out when a milestone is finished (once per milestone).
    if (patch.done === true && was && !was.done) demoMilestoneShout(state.milestones.find((m) => m.id === id));
    commit();
  },
  async deleteMilestone(id, taskIds) {
    state.milestones = state.milestones.filter((m) => m.id !== id);
    state.tasks = state.tasks.map((t) => (taskIds.includes(t.id) ? { ...t, milestoneId: '' } : t));
    commit();
  },

  subscribeRoles(cb) {
    return listen(() => cb([...(state.roles || [])]));
  },
  async saveRole(id, data, actor) {
    state.roles = [...(state.roles || []).filter((r) => r.id !== id), { id, ...data, updatedAt: Date.now(), updatedBy: actor.name }];
    commit();
  },

  subscribeNames(cb) {
    return listen(() => cb({ ...(state.renames || {}) }));
  },
  // Team management besides the owner (settings/managers).
  subscribeManagers(cb) {
    return listen(() => cb({ names: [...(state.managers || DEMO_MANAGERS)] }));
  },
  // Like functions/managers.js setManager: the owner only, never himself.
  async setManager(name, on, actor) {
    if (!(actor?.admin && actor.name === OWNER)) return { error: 'Only the owner can change who’s team management.' };
    const r = managerChange({ list: state.managers || DEMO_MANAGERS, name, on });
    if (r.error) return { error: r.error };
    state.managers = r.names;
    commit();
    return { ok: true, managers: r.names };
  },
  // Like the server's renamePerson (functions/renames.js): the same checks
  // (shared/team.js renameCheck), then tasks, milestones, DMs and the role follow.
  async renamePerson(oldName, newName, role, actor) {
    const renames = { ...DEMO_RENAMED, ...(state.renames || {}) };
    const rename = (n) => {
      let x = n;
      for (let i = 0; i < 10 && renames[x] && renames[x] !== x; i++) x = renames[x];
      return x;
    };
    const r = renameCheck({ from: oldName, to: newName, names: demoNames().map(rename), renames, rename, managers: [OWNER, ...(state.managers || DEMO_MANAGERS)] });
    if (r.error) return { error: r.error };
    const swap = (list) => (list || []).map((n) => (n === r.from ? r.to : n));
    state.dms = (state.dms || []).map((d) => (d.people?.includes(r.from) ? { ...d, people: swap(d.people) } : d));
    state.renames = r.renames;
    state.tasks = state.tasks.map((t) => (t.assignees?.includes(r.from) ? { ...t, assignees: swap(t.assignees) } : t));
    state.milestones = state.milestones.map((m) => (m.owners?.includes(r.from) ? { ...m, owners: swap(m.owners) } : m));
    const { name: _n, removed: _r, updatedAt: _u, updatedBy: _b, ...rest } = role || {};
    const old = (state.roles || []).find((x) => x.id === personId(r.from)) || {};
    state.roles = [
      ...(state.roles || []).filter((x) => x.id !== personId(r.from) && x.id !== personId(r.to)),
      { ...old, ...rest, id: personId(r.to), name: r.to, removed: false, updatedBy: actor.name },
    ];
    commit();
    return { ok: true, from: r.from, to: r.to };
  },

  subscribeSettings(cb) {
    return listen(() => cb({ ...(state.settings || {}) }));
  },
  async saveSettings(patch) {
    state.settings = mergeInto(state.settings, patch);
    commit();
  },
  // Like the real store: settings/team.inactive, one entry per person.
  // Like functions/managers.js activeMode: a manager's status is the owner's.
  async setActiveMode(name, mode, actor) {
    const managers = [OWNER, ...(state.managers || DEMO_MANAGERS)];
    const why = modeRefusal({ admin: !!actor?.admin, owner: actor?.name === OWNER && !!actor?.admin, targetManager: isManagerName(name, managers), targetOwner: name === OWNER, mode });
    if (why) return { error: why };
    const id = personId(name);
    const entry = overrideEntry(name, mode, actor.name);
    const inactive = { ...(state.settings?.inactive || {}) };
    if (entry) inactive[id] = entry;
    else delete inactive[id];
    state.settings = { ...(state.settings || {}), inactive };
    commit();
  },
  async saveAdSettings(ads) {
    state.settings = { ...(state.settings || {}), ads };
    commit();
  },
  subscribeAdStats(cb) {
    return listen(() => cb({ ...(state.adStats || {}) }));
  },
  subscribeAdPeople(cb) {
    return listen(() => cb({ ...(state.adPeople || {}) }));
  },
  async bumpAdStats(counts, name) {
    if (name) {
      const was = (state.adPeople || {})[name] || { name, views: 0, taps: 0 };
      const add = (k) => Object.values(counts).reduce((t, c) => t + (c[k] || 0), 0);
      state.adPeople = { ...(state.adPeople || {}), [name]: { name, views: was.views + add('views'), taps: was.taps + add('taps') } };
    }
    const stats = { ...(state.adStats || {}) };
    for (const [id, c] of Object.entries(counts)) {
      const was = stats[id] || { views: 0, taps: 0 };
      stats[id] = { views: was.views + (c.views || 0), taps: was.taps + (c.taps || 0) };
    }
    state.adStats = stats;
    commit();
  },
  subscribeCoins(cb) {
    return listen(() => cb([...(state.coins || [])]));
  },
  async addCoinTx(tx) {
    state.coins = [
      ...(state.coins || []),
      { ...tx, id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, at: Date.now() },
    ];
    commit();
  },
  async deleteCoinTx(id) {
    state.coins = (state.coins || []).filter((x) => x.id !== id);
    commit();
  },
  // The market and pets, run here the way functions/market.js runs them,
  // with the same checks (shared/market.js, shared/pets.js).
  subscribePerks(cb) {
    return listen(() => cb([...(state.perks || [])]));
  },
  async savePerk(id, data, actor) {
    const now = Date.now();
    // An id that isn't saved yet (a candy item turned on) is added under it, like setDoc.
    const had = id && (state.perks || []).some((p) => p.id === id);
    state.perks = had
      ? (state.perks || []).map((p) => (p.id === id ? mergeInto(p, { ...data, by: actor.name, updatedAt: now }) : p))
      : [...(state.perks || []), { id: id || `perk${uid()}`, ...data, by: actor.name, at: now }];
    commit();
  },
  async deletePerk(id) {
    state.perks = (state.perks || []).filter((p) => p.id !== id);
    commit();
  },
  subscribePurchases(cb) {
    return listen(() => cb([...(state.purchases || [])]));
  },
  subscribePets(cb) {
    const tick = () => petDeath.sweep() && commit();
    const t = setInterval(tick, 60000);
    const off = listen(() => cb([...(state.pets || [])]));
    return () => {
      clearInterval(t);
      off();
    };
  },
  // Pets that died and asking to turn pet death off (demoPetDeath.js).
  subscribePetMemorials(cb) {
    return petDeath.subscribeMemorials(listen, cb);
  },
  subscribePetDeathOff(actor, names, cb) {
    return petDeath.subscribeAsks(listen, actor, cb);
  },
  subscribePetGifts(name, cb) {
    return listen(() => cb((state.petGifts || []).filter((g) => g.from === name || g.to === name).map((g) => ({ ...g }))));
  },
  // Team events (functions/petevents.js, demoEvents.js here).
  subscribePetEvents(cb) {
    return listen(() => cb((state.petEvents || []).map((e) => ({ ...e }))));
  },
  subscribePetUnlocks(cb) {
    return listen(() => cb((state.petUnlocks || []).map((u) => ({ ...u }))));
  },
  async petEvent(req, actor) {
    return events.petEvent(req, actor);
  },
  // Pet battle records (petBattles on the server).
  subscribePetBattles(cb) {
    return petBattles.subscribe(listen, cb);
  },
  // Best scores in the pet games (functions/petgames.js does the same).
  subscribePetGames(cb) {
    return listen(() => cb((state.petGames || []).map((d) => ({ ...d }))));
  },
  // Photos of real pets (demoPetPhotos.js).
  subscribePetPhotos(cb) {
    return petPhotos.subscribeLive(listen, cb);
  },
  subscribePetPhotoRequests(actor, names, cb) {
    return petPhotos.subscribeRequests(listen, actor, cb);
  },
  uploadPetPhoto(blob) {
    return petPhotos.upload(blob);
  },
  subscribeTournaments(cb) {
    const tick = () => settleDemoTournaments() && commit();
    tick();
    const t = setInterval(tick, 15000);
    const off = listen(() => cb((state.tournaments || []).map((x) => ({ ...x }))));
    return () => {
      clearInterval(t);
      off();
    };
  },
  // fn: 'buy' | 'joinTournament' | 'marketManage' | 'pet'. balanceOf: the
  // person's coins from the app's wallet (the server reads them fresh).
  async market(fn, data = {}, actor, { balanceOf, coinsOff = false }) {
    // The demo's petXp docs (functions/shared/petxp.js): each person's XP paid today and the runs paid.
    const demoXpDoc = (n) => (state.petXp || []).find((d) => d.person === n) || null;
    const putXpDoc = (n, ledger, at) => (state.petXp = [...(state.petXp || []).filter((d) => d.person !== n), { id: personId(n), ...ledger, person: n, at }]);
    const me = actor.name;
    const now = Date.now();
    const note = (title, body = '') => ({ note: { title, body } });
    const done = (r) => (commit(), r);
    const myPet = () => (state.pets || []).find((p) => p.person === me);
    demoBalanceOf = balanceOf;
    // Turning your own chat extra off or back on (functions/market.js extraSwitch): no coins move.
    if (fn === 'buy' && data.action === 'extraSwitch') {
      const p = (state.purchases || []).find((x) => x.id === data.id) || null;
      const on = data.on === true;
      const r = market.extraSwitchCheck(p, on, { aliases: [me], now, purchases: (state.purchases || []).filter((x) => x !== p && x.item === p?.item) });
      if (r.error) return note(r.error, r.body);
      if (r.patch) {
        const { pausedAt, ...rest } = r.patch;
        Object.assign(p, rest, pausedAt == null ? {} : { pausedAt });
        if (pausedAt == null) delete p.pausedAt;
      }
      return done({ ok: true, on, changed: !r.same });
    }
    // The buyer saying they got their candy (functions/market.js candyGot): no coins move.
    if (fn === 'buy' && data.action === 'candyGot') {
      const p = (state.purchases || []).find((x) => x.id === data.id) || null;
      const r = market.candyGotCheck(p, { aliases: [me], now });
      if (r.error) return note(r.error);
      if (r.patch) Object.assign(p, r.patch);
      return done({ ok: true, changed: !r.same });
    }
    if (coinsOff && (fn === 'buy' || fn === 'joinTournament')) return note('🪙 Jackson coins are off right now.');
    // An overdue loan locks buying (functions/market.js does the same).
    const lock = fn === 'buy' || fn === 'joinTournament' ? loans.lockFor(me, balanceOf) : null;
    if (lock) return note(lock.title, lock.body);

    if (fn === 'buy') {
      const item = String(data.item || '');
      const [kind, id] = item.split(/:(.*)/s);
      const r = market.buyCheck(item, {
        me,
        // The candy shop and the new overfeeding came with 4.0.
        v4: demoV4For(me),
        balance: balanceOf(me),
        now,
        pet: kind === 'pet' ? petsIn(myPet())[data.born == null ? 0 : petsIn(myPet()).findIndex((p) => p.adoptedAt === Number(data.born))] || null : null,
        perk: kind === 'perk' ? (state.perks || []).find((p) => p.id === id) || null : null,
        purchases: (state.purchases || []).filter((p) => p.item === item),
        text: data.text,
        extra: data.extra === true,
        owner: 'Asher',
        // Cat gear: their petUnlocks doc, like the server reads it.
        unlocks: kind === 'gear' ? (state.petUnlocks || []).find((u) => u.person === me) || null : null,
      });
      if (r.error) return note(r.error, r.body);
      state.coins = [...(state.coins || []), { id: `c${uid()}`, ...market.spendEntry(me, item, r.price, r.label, now) }];
      // Cat gear: it's theirs (the server writes it in the sale's transaction).
      if (r.unlock) {
        const at = (state.petUnlocks || []).findIndex((u) => u.person === me);
        state.petUnlocks = at < 0 ? [...(state.petUnlocks || []), { id: personId(me), ...r.unlock }] : state.petUnlocks.map((u, k) => (k === at ? { ...r.unlock, id: u.id } : u));
      }
      // Candy: one fewer left (the server does it in the sale's transaction).
      if (r.stockLeft != null) state.perks = state.perks.map((p) => (p.id === id ? { ...p, stock: r.stockLeft } : p));
      let purchase = null;
      if (r.purchase) {
        purchase = { id: uid(), ...r.purchase };
        state.purchases = [...(state.purchases || []), purchase];
        // The demo's one inbox stands in for team management's.
        if (purchase.kind === 'perk' && !actor.admin)
          state.inbox = [
            {
              id: uid(),
              type: 'market',
              icon: purchase.candy ? purchase.emoji || '🍬' : '🛍️',
              title: `${me.split(' ')[0]} bought “${purchase.name}”`,
              body: purchase.candy
                ? 'Asher hands it over, then taps Handed over in the Market’s Candy shop.'
                : purchase.status === 'pending'
                  ? 'Approve or decline it in the Market.'
                  : 'Mark it done in the Market once it happens.',
              open: 'view:market',
              at: now,
              read: false,
            },
            ...(state.inbox || []),
          ];
      }
      // The pet fed gets some XP (3.12, functions/market.js does the same), up to the day's cap.
      let xp = null;
      if (r.pet) {
        const pay = xpPay(demoXpDoc(me), 'feed', feedXp(id), { now });
        if (pay.ledger) putXpDoc(me, pay.ledger, now);
        state.pets = state.pets.map((p) => {
          if (p.person !== me) return p;
          const list = petsIn(p);
          const at = data.born == null ? 0 : list.findIndex((x) => x.adoptedAt === Number(data.born));
          xp = { xp: pay.xp, xpPet: list[at].name || '', ...(pay.capped && { xpCapped: true }) };
          return { ...withXp(withPet(p, at, { ...r.pet, cared: (list[at].cared || 0) + 1, caredAt: now }), at, pay.xp), id: p.id };
        });
      }
      return done({ ok: true, price: r.price, purchase, pet: r.pet || null, ...(r.unlock && { gear: id }), ...xp });
    }

    if (fn === 'joinTournament') {
      const t = (state.tournaments || []).find((x) => x.id === data.id);
      const r = market.joinCheck(t, { me, balance: balanceOf(me), now });
      if (r.error) return note(r.error);
      state.coins = [
        ...(state.coins || []),
        { id: `c${uid()}`, type: 'spend', person: me, amount: t.entry, what: 'tournament', item: `tour:${t.id}`, label: `Tournament entry: ${t.title}`.slice(0, 80), at: now },
      ];
      t.pot = r.pot;
      t.players = { ...(t.players || {}), [me]: r.player };
      return done({ ok: true, pot: r.pot });
    }

    if (fn === 'marketManage') {
      if (!actor.admin) return note('Team management only.');
      const { action, id } = data;
      if (action === 'decide') {
        const p = (state.purchases || []).find((x) => x.id === id);
        const d = market.decideCheck(p, data.status);
        if (d.error) return note(d.error);
        Object.assign(p, { status: d.status, decidedBy: me, decidedAt: now }, d.status === 'handed' ? { handedBy: me, handedAt: now } : {});
        // Up to the buyer's ceiling at most (like the server).
        const back = d.refund ? market.capPays([{ name: p.person, amount: p.price }], demoBalanceOf ? { [p.person]: demoBalanceOf(p.person) } : {}, demoRules)[0]?.amount || 0 : 0;
        if (back > 0) state.coins = [...(state.coins || []), { id: `c${uid()}`, ...market.refundEntry(p.person, back, p.name, p.item, now) }];
        if (d.restock) state.perks = state.perks.map((x) => (`perk:${x.id}` === p.item && x.stock != null ? { ...x, stock: Math.min(1000, x.stock + 1) } : x));
        return done({ ok: true, status: d.status });
      }
      if (action === 'removeBanner') {
        const p = (state.purchases || []).find((x) => x.id === id && x.item === 'extra:banner');
        if (!p) return note('That shout-out is gone.');
        Object.assign(p, { status: 'removed', removedBy: me, removedAt: now });
        return done({ ok: true });
      }
      if (action === 'createTournament') {
        const t = market.newTournament(data, { by: me, now, seed: uid() });
        if (t.error) return note(t.error);
        const tid = `tour${uid()}`;
        state.tournaments = [...(state.tournaments || []), { id: tid, ...t }];
        return done({ ok: true, id: tid });
      }
      // The same as functions/market.js: cancel (and with delete, off the
      // list too), or delete one that's cancelled or finished.
      const deleteOne = (t) => {
        const d = market.deleteCheck(t);
        if (d.error) return note(d.error);
        if (!d.same) Object.assign(t, { deleted: true, deletedBy: me, deletedAt: now });
        return done({ ok: true, changed: !d.same });
      };
      if (action === 'cancelTournament') {
        const t = (state.tournaments || []).find((x) => x.id === id);
        const del = data.delete === true;
        if (t?.status === 'open') {
          settleDemoTournament(t, now, true, me, del);
          return done({ ok: true });
        }
        return del ? deleteOne(t || null) : note('That tournament is already over.');
      }
      if (action === 'deleteTournament') return deleteOne((state.tournaments || []).find((x) => x.id === id) || null);
      if (action === 'voidResult') {
        const t = (state.tournaments || []).find((x) => x.id === id);
        const p = t?.players?.[data.name];
        if (!t || t.cancelled) return note('That tournament is gone.');
        if (!p) return note('They’re not in that tournament.');
        if (p.voided) return note('Already voided.');
        t.players = { ...t.players, [data.name]: { ...p, voided: { by: me, at: now, afterPayout: t.status === 'done' } } };
        t.review = Object.fromEntries(Object.entries(t.review || {}).filter(([, r]) => r.name !== data.name));
        return done({ ok: true });
      }
      if (action === 'review') {
        const t = (state.tournaments || []).find((x) => x.id === id);
        const r = t?.review?.[data.run];
        if (!r) return note('That run was already checked.');
        t.review = Object.fromEntries(Object.entries(t.review).filter(([k]) => k !== data.run));
        const best = data.clear === true && t.status === 'open' ? market.clearedBest(t, r) : null;
        if (best) t.players = { ...t.players, [r.name]: { ...t.players[r.name], ...best } };
        const g = (state.funGames || {})[data.run];
        if (g) Object.assign(g, { review: data.clear === true ? 'cleared' : 'voided', reviewedBy: me, reviewedAt: now });
        return done({ ok: true, counted: !!best });
      }
      return note('Unknown action.');
    }

    if (fn === 'pet' && PHOTO_ACTIONS.includes(data.action)) return petPhotos.run(data, actor);
    if (fn === 'pet' && DEATH_ACTIONS.includes(data.action)) return petDeath.run(data, actor);

    // A best score in the pet games: the same checks as functions/petgames.js.
    if (fn === 'pet' && data.action === 'gameScore') {
      const score = cleanScore(data);
      if (score.note) return score;
      const list = state.petGames || (state.petGames = []);
      const had = list.find((d) => d.person === me) || null;
      const r = scoreAfter(had, score, { me, now });
      if (r.note) return r;
      if (r.better) state.petGames = [...list.filter((d) => d.person !== me), { id: personId(me), ...r.doc }];
      // 3.12: a finished game (with its run id) pays the pet played with some XP, once per run.
      const runId = cleanRun(data.run);
      const mine = runId ? petsIn(myPet()) : [];
      const at = playingPet(mine, data.born);
      const lead = mine[at] || null;
      if (!lead) return done({ ok: true, better: r.better, xp: 0 });
      const pay = xpPay(demoXpDoc(me), 'games', gameXp(score, r.better), { now, run: runId });
      if (pay.ledger) putXpDoc(me, pay.ledger, now);
      if (pay.xp > 0) state.pets = state.pets.map((p) => (p.person === me ? { ...withXp(p, at, pay.xp), id: p.id } : p));
      return done({ ok: true, better: r.better, xp: pay.xp, xpPet: lead.name || '', ...(pay.capped && { xpCapped: true }), ...(pay.dup && { dup: true }) });
    }

    if (fn === 'pet') {
      // The same moves as functions/petfamily.js, on the demo's own docs.
      const docOfName = (n) => (state.pets || []).find((p) => p.person === n) || null;
      const putDoc = (n, doc) => {
        state.pets = (state.pets || []).filter((p) => p.person !== n);
        if (!doc) return;
        // docOf already leaves ids off the pets after the first.
        state.pets.push({ ...doc, id: personId(n) });
      };
      const tell = (to, title, body) => {
        state.inbox = [{ id: uid(), type: 'market', icon: '🐾', title, body, open: 'view:market', at: now, read: false, to }, ...(state.inbox || [])];
      };
      const first = (n) => (n || '').split(' ')[0];
      const gifts = state.petGifts || (state.petGifts = []);
      const action = data.action;
      // A pet in a battle going on can't leave its owner (like the server).
      const liveCards = Object.values(state.chat || {}).flatMap((list) => list.map((m) => m.cmd).filter(Boolean));
      const busy = (owner, born) => battleRules.petBusy(liveCards, { me: owner, born: born ?? petsIn(docOfName(owner))[0]?.adoptedAt });
      if ((action === 'release' || action === 'offer') && busy(me, data.born)) return note(...battleRules.BUSY_NOTE);
      if (['adopt', 'rename', 'inChat', 'photoAsPet', 'release', 'style', 'hatch'].includes(action)) {
        // Event gear counts only for whoever earned it (petUnlocks, like the server).
        const earned = earnedIds((state.petUnlocks || []).find((u) => u.person === me));
        // A pet that died holds back a new one (3 respects or 3 days), like the server.
        const wait = action === 'adopt' ? adoptWait(state.petMemorials || [], { me, now }) : null;
        if (wait) return adoptWaitNote(wait, now);
        const r = petEdit(action, data, { me, doc: docOfName(me), shifts: state.shifts || [], earned, now, v4: demoV4For(me) });
        if (r.unknown) return note('Unknown action.');
        if (r.note) return r;
        putDoc(me, r.doc);
        return done({ ok: true, ...(r.born && { born: r.born }) });
      }
      if (action === 'offer') {
        const to = ROSTER.find((n) => sameName(n, cleanName(data.to))) || cleanName(data.to);
        const r = giftOffer(data, {
          me,
          doc: docOfName(me),
          to,
          toOk: ROSTER.includes(to),
          gifts: gifts.filter((g) => g.from === me),
          shifts: state.shifts || [],
          now,
        });
        if (r.note) return r;
        const gift = { id: uid(), ...r.gift };
        gifts.push(gift);
        tell(gift.to, `${first(me)} wants to give you ${gift.pet.name}`, `A ${gift.pet.species}. Open Market, Pets to say yes or no thanks.`);
        return done({ ok: true, id: gift.id });
      }
      if (action === 'cancelOffer' || action === 'decline' || action === 'accept') {
        const gift = gifts.find((g) => g.id === data.id) || null;
        if (action !== 'accept') {
          const r = giftEnd(action === 'decline' ? 'decline' : 'cancel', gift, { me, now });
          if (r.status) Object.assign(gift, { status: r.status, decidedAt: now });
          if (r.note) return done(r);
          if (r.status === 'declined') tell(gift.from, `${first(me)} said no thanks`, `${gift.pet.name} stays with you.`);
          return done({ ok: true });
        }
        if (!gift || gift.to !== me) return note('That offer is gone.');
        if (busy(gift.from, gift.pet?.adoptedAt)) return note(`${first(gift.from)}’s pet is in a battle.`, 'Try again when it’s over.');
        const r = giftAccept(gift, { me, doc: docOfName(me), giverDoc: docOfName(gift.from), giver: gift.from, shifts: state.shifts || [], now });
        if (r.status && r.status !== 'accepted') Object.assign(gift, { status: r.status, decidedAt: now });
        if (r.note) return done(r);
        putDoc(me, r.doc);
        putDoc(gift.from, r.giverDoc);
        Object.assign(gift, { status: 'accepted', decidedAt: now });
        tell(gift.from, `${first(me)} took ${gift.pet.name}`, `${gift.pet.name} has a new home.`);
        return done({ ok: true, name: r.pet.name });
      }
      return note('Unknown action.');
    }
    return note('Unknown action.');
  },
  // Coin requests (/request @person amount), run the way the coinRequest
  // function runs them (functions/coinRequests.js), with the same checks
  // (shared/coinRequests.js). Paying adds the same gift /give adds.
  async coinRequest(req, actor, { balanceOf, roster = [], subteamsOf = () => [] }) {
    const now = Date.now();
    const me = actor.name;
    const note = (title, body = '') => ({ note: { title, body } });
    const asks = state.coinRequests || (state.coinRequests = {});
    const groups = state.coinRequestGroups || (state.coinRequestGroups = {});
    const ctl = state.controls || {};
    const cfg = state.settings?.commands;
    const coinsOff = me !== REQUESTS_TO && (ctl.off || []).includes('coins');
    const action = String(req.action || '');
    const first = (n) => (n || '').split(' ')[0];
    const tell = (to, title, body, conv) => {
      state.inbox = [{ id: uid(), type: 'coinRequest', title, body, open: `chat:${conv}`, at: now, read: false, to }, ...(state.inbox || [])];
    };
    const msgs = (conv) => (state.chat || {})[conv] || [];
    const setCard = (conv, id, fn) => {
      state.chat = { ...state.chat, [conv]: msgs(conv).map((x) => (x.id === id ? { ...x, cmd: fn(x.cmd) } : x)) };
    };
    // No count limits since 3.1.5 (like the server): any number waiting or
    // made in a day, the same person again, and groups as big as the team.
    // The switches /give has, where a request is made.
    const switchedOff = (conv) => {
      if (coinsOff) return note('🪙 Jackson coins are off right now.');
      if (me !== REQUESTS_TO && (ctl.channelsOff || []).includes(conv)) return note('Not here.', 'This channel is off right now.');
      if (isOff('give', cfg)) return note('/give is turned off', 'Sending coins is off for now, so coin requests are too.');
      const stop = blocked('request', 'basics', conv, cfg) || blocked('give', 'economy', conv, cfg);
      return stop ? { note: stop } : null;
    };
    if (action === 'create' && req.group != null) {
      // A group: the same steps as the server's createGroup.
      const conv = String(req.conv || '');
      // Coins and games only in #arcade (3.2), like the server.
      if (conv !== ARCADE) return { note: { ...ARCADE_NOTE } };
      if (conv.startsWith('dm:')) return note('Groups work in channels.', 'In a DM, ask people one by one.');
      const off = switchedOff(conv);
      if (off) return off;
      const g = req.group && typeof req.group === 'object' ? req.group : {};
      const gs = (Array.isArray(g.groups) ? g.groups : []).map(String);
      if (gs.some((x) => !SUBTEAMS.includes(x))) return note('Which group?', `Groups: @everyone, ${SUBTEAMS.map((x) => `@${x}`).join(', ')}.`);
      const everyone = g.everyone === true;
      if (!gs.length && !everyone) return note('Which group?', 'Try: /request @Programming 5 for pizza');
      const team = roster.filter((n) => n !== BOT);
      const named = (Array.isArray(g.people) ? g.people : []).map(String);
      for (const n of named) if (n !== me && !team.includes(n)) return note(`Who’s ${n}?`, 'They aren’t on the team. Nobody was asked.');
      const label = groupLabel({ groups: gs, everyone });
      const people = resolveTargets({ groups: gs, everyone, people: named }, { roster: team, subteamsOf, me });
      if (!people.length) return note(`Nobody in ${label} to ask.`, `${label} has nobody in it besides you.`);
      const id = `g-${req.key || uid()}-${personId(me)}`;
      const was = groups[id];
      if (was) return { ok: true, id, repeat: true, asked: was.rows.length, skipped: was.skipped, reply: coinAsk.groupReply({ asked: was.rows.map((x) => x.to), skipped: was.skipped, amount: was.amount }) };
      const ask = people;
      const skipped = [];
      const r = coinAsk.startGroupAsk({ me, people: ask, label, amount: req.amount, reason: req.reason, now, rules: demoRules(me) });
      if (r.error) return note(r.error, r.body);
      const pub = r.pub;
      const rows = ask.map((to, i) => ({ id: `${id}-${i}`, to, row: `r${i}` }));
      groups[id] = { id, from: me, conv, amount: pub.amount, reason: pub.reason, label, everyone, quiet: everyone && !actor.admin, at: now, expiresAt: pub.expiresAt, rows, skipped };
      for (const x of rows) asks[x.id] = { from: me, to: x.to, amount: pub.amount, reason: pub.reason, at: now, expiresAt: pub.expiresAt, status: 'open', id: x.id, conv, group: id, row: x.row };
      const m = {
        id,
        text: `/request ${label} ${pub.amount}${pub.reason ? ` ${pub.reason}` : ''}`,
        by: me,
        byUid: actor.uid,
        at: now,
        cmd: {
          name: 'request',
          kind: 'coins',
          group: { label, count: rows.length },
          ask: { from: me, amount: pub.amount, reason: pub.reason, at: now, expiresAt: pub.expiresAt, label },
          rows: Object.fromEntries(rows.map((x) => [x.row, { to: x.to, status: 'open' }])),
          status: 'open',
          line: coinAsk.groupAskLine(pub),
        },
        mentions: [],
        taskIds: [],
        replyTo: req.replyTo || null,
        reactions: {},
      };
      state.chat = { ...(state.chat || {}), [conv]: [...msgs(conv), m] };
      for (const x of rows) tell(x.to, `${first(me)} asks you for ${coinAsk.coinText(pub.amount)}`, `${label}${pub.reason ? `: ${pub.reason}` : '. Tap to pay or decline.'}`, conv);
      commit();
      return { ok: true, id, group: label, asked: rows.length, skipped, reply: coinAsk.groupReply({ asked: ask, skipped, amount: pub.amount }) };
    }
    if (action === 'create') {
      const conv = String(req.conv || '');
      if (conv !== ARCADE) return { note: { ...ARCADE_NOTE } };
      const off = switchedOff(conv);
      if (off) return off;
      const to = String(req.to || '');
      const r = coinAsk.startAsk({ me, to, amount: req.amount, reason: req.reason, roster, active: roster.includes(to), now, rules: demoRules(me) });
      if (r.error) return note(r.error, r.body);
      const dm = conv.startsWith('dm:') ? (state.dms || []).find((d) => `dm:${d.id}` === conv) : null;
      if (dm && !dm.people.includes(to)) return note(`${first(to)} isn’t in this conversation.`, 'Ask in a channel they can see, or in a DM with them.');
      const id = uid();
      const pub = r.pub;
      asks[id] = { ...pub, id, conv };
      const m = {
        id,
        text: `/request @${to} ${pub.amount}${pub.reason ? ` ${pub.reason}` : ''}`,
        by: me,
        byUid: actor.uid,
        at: now,
        cmd: { name: 'request', kind: 'coins', ask: { from: me, to, amount: pub.amount, reason: pub.reason, at: now, expiresAt: pub.expiresAt }, status: 'open', line: coinAsk.askLine(pub) },
        mentions: [],
        taskIds: [],
        replyTo: req.replyTo || null,
        reactions: {},
      };
      state.chat = { ...(state.chat || {}), [conv]: [...msgs(conv), m] };
      if (dm) state.dms = state.dms.map((d) => (d === dm ? { ...d, lastAt: now, lastBy: me, lastText: `${first(me)} ${m.cmd.line}` } : d));
      else tell(to, `${first(me)} asks you for ${coinAsk.coinText(pub.amount)}`, pub.reason || 'Tap to pay or decline.', conv);
      commit();
      return { ok: true, id };
    }
    if (!coinAsk.MOVES.includes(action)) return note('Unknown action.');
    if (action === 'pay') {
      if (coinsOff) return note('🪙 Jackson coins are off right now.');
      if (isOff('give', cfg)) return note('/give is turned off', 'Sending coins is off for now, so coin requests are too.');
      if (isOff('request', cfg)) return note('/request is turned off', 'It’s off for now.');
    }
    // One request (a person's own, or one row of a group), as the server's move().
    const moveOne = (id, mv) => {
      const pub = asks[id];
      if (!pub) return note('That request is gone.');
      const balance = mv === 'pay' && me === pub.to ? balanceOf(me) : 0;
      const toBalance = mv === 'pay' && me === pub.to && pub.from !== me ? balanceOf(pub.from) : undefined;
      const r = coinAsk.askMove({ pub, me, move: mv, balance, toBalance, roster, now, toRules: demoRules(pub.from) });
      if (!r.write) return r.error ? note(r.error, r.body) : { ok: true, status: pub.status, ...(r.already && { already: r.already }) };
      const { status, decidedAt, paidAt } = r.pub;
      asks[id] = { ...pub, status, decidedAt, ...(paidAt && { paidAt }) };
      if (r.entry && !(state.coins || []).some((x) => x.id === `req-${id}`))
        state.coins = [...(state.coins || []), { ...r.entry, id: `req-${id}`, request: id }];
      if (pub.group)
        setCard(pub.conv, pub.group, (c) => {
          const rows = { ...c.rows, [pub.row]: { ...c.rows[pub.row], status, at: decidedAt, ...(paidAt && { paidAt }) } };
          return { ...c, rows, status: Object.values(rows).some((x) => x.status === 'open') ? 'open' : 'closed' };
        });
      else setCard(pub.conv, id, (c) => ({ ...c, status, decidedAt, ...(paidAt && { paidAt }) }));
      if (status === 'paid') tell(pub.from, `${first(pub.to)} paid your request: ${coinAsk.coinText(pub.amount)}`, pub.reason || 'The coins are in your balance.', pub.conv);
      if (status === 'declined') tell(pub.from, `${first(pub.to)} declined your request for ${coinAsk.coinText(pub.amount)}`, pub.reason || '', pub.conv);
      return { ok: true, status, ...(r.error && { note: { title: r.error, body: '' } }) };
    };
    let out;
    if (String(req.id || '').startsWith('g-')) {
      // A tap on a group card: your own row, or (Cancel, time's up) every open row.
      const g = groups[req.id];
      if (!g) return note('That request is gone.');
      if (action === 'pay' || action === 'decline') {
        const mine = g.rows.find((x) => x.to === me);
        if (!mine) return me === g.from ? note('Waiting for their answers.') : note('This request isn’t for you.', `${first(g.from)} asked ${g.label}.`);
        out = moveOne(mine.id, action);
      } else if (action === 'cancel' && me !== g.from) return note(`Only ${first(g.from)} can cancel this.`);
      else if (action === 'peek' && now < g.expiresAt) return { ok: true, status: 'open' };
      else {
        const done = g.rows.filter((x) => asks[x.id]?.status === 'open').map((x) => moveOne(x.id, action));
        out = { ok: true, status: action === 'cancel' ? 'cancelled' : 'expired', closed: done.filter((x) => x.ok && !x.already).length };
      }
    } else out = moveOne(req.id, action);
    commit();
    return out;
  },
  subscribeAdSubmissions(cb) {
    return listen(() => cb([...(state.adSubmissions || [])]));
  },
  async submitAd(data, actor) {
    state.adSubmissions = [
      ...(state.adSubmissions || []),
      { ...data, id: `sub${Date.now().toString(36)}`, by: actor.name, status: 'pending', note: '', at: Date.now() },
    ];
    commit();
  },
  async updateAdSubmission(id, patch) {
    state.adSubmissions = (state.adSubmissions || []).map((x) => (x.id === id ? { ...x, ...patch } : x));
    commit();
  },
  async deleteAdSubmission(id) {
    state.adSubmissions = (state.adSubmissions || []).filter((x) => x.id !== id);
    commit();
  },
  // What happens after an ad's booking / order (see adOrders.js). The demo
  // delivers the notifications itself, like the adDeliveries function does.
  subscribeAdOrders(name, cb) {
    const tick = () => {
      const now = Date.now();
      let changed = false;
      state.adOrders = (state.adOrders || []).map((o) => {
        if (o.due == null || o.due > now) return o;
        const { latest, sent, due } = deliver(o, now);
        if (latest) {
          state.inbox = [
            {
              id: uid(),
              type: 'ad',
              icon: latest.icon,
              title: latest.title,
              body: latest.body,
              open: `adorder:${o.id}`,
              at: now,
              read: false,
            },
            ...(state.inbox || []),
          ];
        }
        changed = true;
        return { ...o, sent, due };
      });
      if (changed) commit();
    };
    tick();
    const t = setInterval(tick, 5000);
    const off = listen(() => cb((state.adOrders || []).filter((o) => o.by === name)));
    return () => {
      clearInterval(t);
      off();
    };
  },
  async addAdOrder(order, actor) {
    const id = `ord${Date.now().toString(36)}`;
    state.adOrders = [...(state.adOrders || []), { ...order, id, by: actor.name }];
    commit();
    return id;
  },
  async deleteAdOrder(id) {
    state.adOrders = (state.adOrders || []).filter((o) => o.id !== id);
    commit();
  },
  // The casino and economy, run here the way the play function runs them on
  // the server (functions/index.js), with the same rules (casino.js).
  // balanceOf(name): the person's coins, from the app's wallet; roster: the team.
  async play(req, actor, { balanceOf, roster = [], subteamsOf = () => [] }, verified = null) {
    await demoLag();
    const now = Date.now();
    const me = actor.name;
    const { action, game, conv = '', args = [], msgId, move } = req;
    const words = args.map(String);
    const note = (title, body = '') => ({ note: { title, body } });
    const bank = (n) => (state.bank || {})[n] || {};
    const setBank = (n, b) => (state.bank = { ...(state.bank || {}), [n]: b });
    const ICON = { slots: '🎰', dice: '🎲', coinflip: '🪙', roulette: '🎡', blackjack: '🃏', crash: '🚀', mines: '💣', highlow: '🔼' };
    const LABEL = {
      slots: 'Slots',
      dice: 'Dice',
      coinflip: 'Coin flip',
      roulette: 'Roulette',
      blackjack: 'Blackjack',
      crash: 'Crash',
      mines: 'Mines',
      highlow: 'High-low',
    };
    const result = (net, g, capped = false) => ({
      game: g,
      icon: ICON[g],
      label: `${LABEL[g]}: ${net >= 0 ? `won ${net}` : `lost ${-net}`}${capped ? cappedText(demoRules(me)) : ''}`,
    });
    const post = (cmd, mentions = []) => {
      const m = {
        id: uid(),
        text: `/${game}${words.length ? ` ${words.join(' ')}` : ''}`,
        by: me,
        byUid: actor.uid,
        at: now,
        cmd: { ...cmd, name: game },
        mentions,
        taskIds: [],
        replyTo: null,
        reactions: {},
      };
      state.chat = { ...(state.chat || {}), [conv]: [...((state.chat || {})[conv] || []), m] };
      return m;
    };
    const done = (r) => (commit(), r);
    // An overdue loan locks gifts and bets, the same check as play on the
    // server (a pet battle only with a bet).
    const joining = action === 'move' && ['accept', 'join'].includes(String(move)) ? ((state.chat || {})[conv] || []).find((x) => x.id === msgId)?.cmd || null : null;
    const battleBet = (c) => c?.name === 'battle' && c.game?.bet > 0;
    const betting =
      action === 'gift' ||
      (action === 'move'
        ? ['accept', 'join', 'double', 'rock', 'paper', 'scissors'].includes(String(move)) && !(joining?.name === 'battle' && !battleBet(joining))
        : action !== 'prize' &&
          (game === 'battle'
            ? battleRules.hasBet(words)
            : casino.CASINO.includes(game) || (arcade.MULTI.includes(game) && !['trivia', 'hangman', 'typerace'].includes(game))));
    const lock = betting ? loans.lockFor(me, balanceOf) : null;
    if (lock) return note(lock.title, lock.body);
    // A gambling buddy's lock refuses new casino bets, like the server's play.
    const buddyLock = buddyBlocks({ action, game, move, args: words }) ? buddies.lockFor(me) : null;
    if (buddyLock) return note(lockNote(buddyLock).title, lockNote(buddyLock).body);
    // Several people's coins at once (multiplayer games).
    // card: the game and its card's id, so a held bet and its result share a history line.
    // A win past a googol is cut (arcade.capMoney, like the server's payOut);
    // returns { name: net paid } for the card (pub.capped).
    const payOut = (money, card) => {
      const winners = money.filter((x) => x.delta > 0 && x.entry?.shown > 0).map((x) => x.name);
      const { money: paid, capped } = arcade.capMoney(money, Object.fromEntries(winners.map((n) => [n, balanceOf(n)])), demoRules);
      for (const x of paid)
        setBank(x.name, casino.bankAfter(bank(x.name), x.name, x.delta, arcade.moneyLine(x, card.game, card.id, conv), x.extra || {}, now));
      return capped;
    };
    const withCapped = (pub, capped) => (Object.keys(capped).length ? { ...pub, capped: { ...(pub.capped || {}), ...capped } } : pub);

    // Tournaments (3.15): the same shared rules as the server's
    // tourneyAction and tourneyTick (functions/index.js). The card is the
    // tournament; demo teammates sign up on their own and play their matches.
    if (action === 'tourney') {
      const r = demoTourney({ req, actor, me, now, balanceOf, payOut: (money, id) => payOut(money, { game: 'tourney', id }), ctx: { balanceOf, roster, subteamsOf } });
      return r.ok ? done(r) : r.note ? r : done(r);
    }

    // A group gift (/give @Programming 10): the same rules as the server's
    // giveMany, against the demo team. A second send with the same key is
    // already done.
    // /give switched off in Commands: the Coins screen's Send is too (like the server).
    if (action === 'gift' && me !== REQUESTS_TO && isOff('give', state.settings?.commands)) return note('/give is turned off', 'Sending coins is off for now.');
    if (action === 'gift' && req.group) {
      const g = req.group;
      const groups = (g.groups || []).filter((x) => SUBTEAMS.includes(x));
      const team = roster.filter((n) => n !== BOT);
      for (const n of g.people || [])
        if (n !== me && !team.includes(n)) return note(`Who’s ${n}?`, 'They aren’t on the team. Nothing was sent.');
      const people = resolveTargets({ groups, everyone: !!g.everyone, people: g.people || [] }, { roster: team, subteamsOf, me });
      const label = groupLabel({ groups, everyone: !!g.everyone });
      if (!people.length) return note(`Nobody in ${label} to give to.`, `${label} has nobody in it besides you.`);
      const batch = `${personId(me)}-${req.key}`;
      const before = (state.coins || []).filter((x) => x.type === 'gift' && x.batch === batch);
      const total = before.reduce((t, x) => t + x.amount, 0);
      if (before.length) return { ok: true, repeat: true, people: before.map((x) => x.to), amount: before[0].amount, total, group: label, batch };
      const made = groupGiftEntries(
        me,
        { people, amount: req.amount, note: req.note, batch, group: label },
        { roster: team, balance: balanceOf(me), balances: Object.fromEntries(people.filter((n) => n !== me).map((n) => [n, balanceOf(n)])), now, rulesOf: demoRules },
      );
      if (made.error) return note(made.error, made.body);
      for (const e of made.entries) await demoStore.addCoinTx(e);
      return { ok: true, people, amount: made.entries[0].amount, total: made.total, group: label, batch };
    }
    // Gifts and ad prizes, checked the way the server checks them.
    if (action === 'prize') {
      const off = adPrizeOff(state.settings?.ads, req.what, me, { admin: actor.admin === true });
      if (off) return note(...off);
    }
    if (action === 'gift' || action === 'prize') {
      // Sent before with this key (a retry): done already, like the server.
      if (action === 'gift' && req.key && (state.coins || []).some((x) => x.type === 'gift' && x.key === `${personId(me)}-${req.key}`))
        return { ok: true, repeat: true, batch: `${personId(me)}-${req.key}` };
      const entry =
        action === 'gift'
          ? giftEntry(me, req, { roster, balance: balanceOf(me), toBalance: roster.includes(req.to) && req.to !== me ? balanceOf(req.to) : undefined, toRules: demoRules(req.to), now })
          : prizeEntry(me, req, { ledger: state.coins || [], gameCap: state.settings?.ads?.games?.cap ?? 10, now, balance: balanceOf(me), rules: demoRules(me) });
      if (entry.error) return note(entry.error, entry.body);
      // A /give with a key: the card keeps it, for the owner's Undo (key, not
      // batch: batch makes a group line in the giver's history).
      const batch = action === 'gift' && req.key ? `${personId(me)}-${req.key}` : '';
      await demoStore.addCoinTx(batch ? { ...entry, key: batch } : entry);
      return { ok: true, entry, ...(batch && { batch }) };
    }

    if (action === 'move') {
      // A warm-up (the server wakes up for a live game); nothing to do here.
      if (move === 'warm') return { ok: true, serverNow: now };
      const list = (state.chat || {})[conv] || [];
      const m = list.find((x) => x.id === msgId);
      const secret = (state.gameSecrets || {})[msgId];
      if (!m?.cmd || !secret) return note('That game is gone.');
      const c = m.cmd;
      // Gambling buddy: accepting a challenge (or a pet battle with a bet) is a bet too, like the server.
      if (String(move) === 'accept' && (c.name === 'challenge' || battleBet(c))) {
        const bl = buddies.lockFor(me);
        if (bl) return note(lockNote(bl).title, lockNote(bl).body);
      }
      // Pet battles off (Controls), or coins off for one with a bet: no accepting.
      if (String(move) === 'accept' && c.name === 'battle' && me !== REQUESTS_TO) {
        if ((state.controls?.off || []).includes(battleRules.FEATURE)) return note(...battleRules.OFF_NOTE);
        if (battleBet(c) && (state.controls?.off || []).includes('coins')) return note('🪙 Jackson coins are off right now.', 'A pet battle with a bet can’t start while they’re off.');
      }
      // Board games and Parts Empire came with 4.0: no accepting or joining
      // without it (moves in games already going still work).
      if ((String(move) === 'accept' || String(move) === 'join') && V4_GAMES.includes(c.name) && !demoV4For(me)) return note(SOON);
      // A chess game with a bet: not while coins are off (like the server).
      if (String(move) === 'accept' && c.name === 'chess' && c.game?.bet > 0 && me !== REQUESTS_TO && (state.controls?.off || []).includes('coins'))
        return note('🪙 Jackson coins are off right now.', 'A chess game with a bet can’t start while they’re off.');
      if (String(move) === 'accept' && arcade.BOARD_GAMES.includes(c.name) && c.game?.bet > 0 && me !== REQUESTS_TO && (state.controls?.off || []).includes('coins'))
        return note('🪙 Jackson coins are off right now.', 'A game with a bet can’t start while they’re off.');
      if (String(move) === 'join' && c.name === 'empire' && c.game?.bet > 0 && me !== REQUESTS_TO && (state.controls?.off || []).includes('coins'))
        return note('🪙 Jackson coins are off right now.', 'A game with a bet can’t take players while they’re off.');
      // Controls: Casino and games during shifts off: no accepting or joining while clocked in.
      if (
        (move === 'accept' || move === 'join') &&
        casino.shiftLocked(c.name) &&
        me !== REQUESTS_TO &&
        (state.controls?.off || []).includes('casinoOnShift') &&
        (state.shifts || []).some((x) => !x.end && x.person === me)
      )
        return note(...casino.SHIFT_NOTE);
      if (arcade.MULTI.includes(c.name)) {
        if (move === 'mine') return { ok: true, mine: arcade.myFleet(c.name, secret, me) };
        if (move === 'sync') return { ok: true, serverNow: now, card: { game: c.game, status: c.status } };
        if (!arcade.isLive(c.status)) return { ok: true };
        const r = arcade.move(c.name, {
          pub: { ...c.game, status: c.status },
          secret,
          me,
          move: String(move),
          balance: balanceOf(me),
          now,
          verified,
          // A pet battle: both pets still with their owners (like the server).
          ...(c.name === 'battle' && { alive: petBattles.alive(c.game) }),
        });
        if (r.error) return note(r.error);
        if (!r.write) return { ok: true, serverNow: now };
        const big = betTooBig(stakeOf(r.money, me), balanceOf(me), demoCfg(), demoRules(me));
        if (big) return note(...big);
        const capped = payOut(r.money, { game: c.name, id: msgId });
        if (c.name === 'battle') petBattles.record({ ...r.pub }, now);
        const cut = payDemoAwards(r.awards, msgId, now);
        const { status, ...g } = withCapped(r.pub, capped);
        if (Object.keys(cut).length) g.paid = cut;
        if (arcade.isLive(status)) state.gameSecrets = { ...state.gameSecrets, [msgId]: r.secret };
        else delete state.gameSecrets[msgId];
        state.chat = { ...state.chat, [conv]: list.map((x) => (x.id === msgId ? { ...x, cmd: { ...c, game: g, status } } : x)) };
        // A tournament game that ended: the winner moves on.
        if (g.tourney?.id && !arcade.isLive(status)) tourneyTick(g.tourney.id, now, { balanceOf, roster, subteamsOf });
        return done({ ok: true, serverNow: now, card: { game: g, status } });
      }
      if (move !== 'peek' && m.by !== me) return note('That’s not your game.');
      if (c.status !== 'playing') return { ok: true };
      if (move === 'double' && balanceOf(m.by) < c.bet) return note('Not enough coins to double.');
      const bigDouble = move === 'double' ? betTooBig(2 * c.bet, balanceOf(m.by) + c.bet, demoCfg(), demoRules(m.by)) : null;
      if (bigDouble) return note(bigDouble[0], 'Doubling would put this bet over it.');
      const r = casino.moveGame(c.name, { ...c.game, status: c.status }, secret, String(move), c.bet, now);
      if (r.error) return note(r.error);
      if (move === 'peek' && !r.done) return { ok: true, serverNow: now };
      const bet = c.bet + (r.extraBet || 0);
      const { status, ...g } = r.pub;
      const cmd = { ...c, game: g, status, bet };
      let loud = null;
      if (r.done) {
        // Like the server: a win pays up to a googol at most (before: now plus the bet held).
        const won = r.payout - bet;
        const byRules = demoRules(m.by);
        const net = won > 0 ? capWin(won, balanceOf(m.by) + c.bet, byRules) : won;
        const capped = net < won;
        const label = `${LABEL[c.name]}: ${net > 0 ? `won ${net}` : net < 0 ? `lost ${-net}` : 'bet back'}${capped ? cappedText(byRules) : ''}`;
        loud = demoBigWin(m.by, LABEL[c.name], bet, net, bank(m.by), now, state.controls?.off);
        setBank(m.by, casino.bankAfter(bank(m.by), m.by, bet + net - (r.extraBet || 0), { ...result(net, c.name), label, shown: net, settles: msgId, card: `${conv}/${msgId}` }, loud.extra, now));
        Object.assign(cmd, { payout: bet + net, net, ...(capped && { capped: true }) });
        delete state.gameSecrets[msgId];
      } else state.gameSecrets = { ...state.gameSecrets, [msgId]: r.secret };
      state.chat = { ...state.chat, [conv]: list.map((x) => (x.id === msgId ? { ...x, cmd } : x)) };
      if (loud?.msg) state.chat = { ...state.chat, arcade: [...(state.chat.arcade || []), loud.msg] };
      const card = { game: g, status, bet, ...(r.done && { payout: cmd.payout, net: cmd.net, ...(cmd.capped && { capped: true }) }) };
      return done({ ok: true, serverNow: now, ...(localStorage.getItem('demo-no-card') ? {} : { card }) });
    }

    // Coins and games only in #arcade (3.2), like the server.
    if (conv !== ARCADE) return { note: { ...ARCADE_NOTE } };
    const isCasino = casino.CASINO.includes(game);
    const stop = blocked(game, serverGroup(game), conv, state.settings?.commands);
    if (stop) return { note: stop };
    // A bet that isn't a whole number of coins ("1.2345k"), like the server.
    const whole = casino.wholeCoinsNote(words);
    if (whole) return note(...whole);
    // Controls, "Casino and games during shifts" off: not while you're clocked in (like the server; Asher is exempt).
    if (
      casino.shiftLocked(game) &&
      me !== REQUESTS_TO &&
      (state.controls?.off || []).includes('casinoOnShift') &&
      (state.shifts || []).some((x) => !x.end && x.person === me)
    )
      return note(...casino.SHIFT_NOTE);
    // Board games, Parts Empire and the daily jackpot came with 4.0 (like the server).
    if ((V4_GAMES.includes(game) || game === jackpotLib.GAME) && !demoV4For(me)) return note(SOON);
    // The Daily jackpot switch (Controls; Asher is exempt), like the server.
    if (game === jackpotLib.GAME && me !== REQUESTS_TO && (state.controls?.off || []).includes(jackpotLib.FEATURE)) return note(...jackpotLib.OFF_NOTE);
    const balance = balanceOf(me);
    const mine = bank(me);
    const myRules = demoRules(me);
    if (arcade.MULTI.includes(game)) {
      // /challenge: who they asked, and whether you already have one waiting (like the server).
      let more = {};
      if (game === 'challenge') {
        const { them, known } = challenge.parseWords(words, roster);
        const old = mine.chOpen ? ((state.chat || {})[mine.chOpen.conv] || []).find((x) => x.id === mine.chOpen.id)?.cmd : null;
        more = {
          peer: known && them !== me && them !== arcade.BOT ? { name: them, active: roster.includes(them), balance: balanceOf(them) } : null,
          hasOpen: old?.name === 'challenge' && old.status === 'open' && old.game.expiresAt > now,
        };
      }
      // A pet battle: the pets and the switches, like the server (Asher is never switched off).
      if (game === 'battle') {
        const off = me === REQUESTS_TO ? [] : state.controls?.off || [];
        if (off.includes(battleRules.FEATURE)) return note(...battleRules.OFF_NOTE);
        more = { ...petBattles.context({ me, words, roster, balanceOf, bank: mine, now }), coinsOff: off.includes('coins') };
      }
      const r = arcade.start(game, { me, words, roster, balance, bank: mine, now, content: { ...DEMO_ARCADE, empire: state.settings?.partsEmpire || null }, ...more });
      if (r.error) return note(r.error);
      // The owner can't start one with someone who doesn't have 4.0 yet.
      if (V4_GAMES.includes(game)) {
        const without = [r.pub.b, ...(r.pub.invited || [])].filter((n) => n && n !== arcade.BOT && n !== me && !demoV4For(n));
        if (without.length) return note(`${String(without[0]).split(' ')[0]} can’t play this one yet.`, 'Play Trotbot for now.');
      }
      const big = betTooBig(stakeOf(r.money, me), balance, demoCfg(), myRules);
      if (big) return note(...big);
      const { status, ...g } = r.pub;
      const m = post({ game: g, status, bet: g.bet || 0 }, r.mentions);
      const capped = payOut(r.money, { game, id: m.id });
      if (Object.keys(capped).length) setCard({ conv, id: m.id }, { game: withCapped(g, capped) });
      if (r.open) setBank(me, { ...bank(me), [game === 'battle' ? 'btOpen' : 'chOpen']: { conv, id: m.id } });
      state.gameSecrets = { ...(state.gameSecrets || {}), [m.id]: r.secret };
      // The demo teammate answers a battle on their own.
      if (game === 'battle') petBattles.drive({ conv, msgId: m.id, opp: g.b, ctx: { balanceOf, roster, subteamsOf } });
      if (game === 'chess' && g.b !== arcade.BOT) chessDriver.drive({ conv, msgId: m.id, opp: g.b, ctx: { balanceOf, roster, subteamsOf } });
      if (arcade.BOARD_GAMES.includes(game) && g.b !== arcade.BOT) boardDriver.drive({ conv, msgId: m.id, opp: g.b, game, ctx: { balanceOf, roster, subteamsOf } });
      if (game === 'empire') empireDriver.drive({ conv, msgId: m.id, human: me, ctx: { balanceOf, roster, subteamsOf } });
      return done({ ok: true, serverNow: now, id: m.id });
    }

    if (game === 'lottery') {
      const lot = state.lottery || {};
      const drawAt = lot.drawAt && lot.drawAt > now ? lot.drawAt : nextFridayLocal(now);
      const n = words[0] ? casino.parseBet(words[0], Math.floor(balance / casino.TICKET)) : 0;
      if (words[0] && (!n || n < 1)) return note('How many tickets?', `Tickets are ${casino.TICKET} coins. Try: /lottery 3`);
      const cost = (n || 0) * casino.TICKET;
      if (cost > balance) return note(`That’s ${coinsText(cost, balance)} coins. You have ${coinsText(balance, cost)}.`);
      const bigLot = betTooBig(cost, balance, demoCfg(), myRules);
      if (bigLot) return note(...bigLot);
      const tickets = { ...(lot.tickets || {}) };
      if (n) tickets[me] = (tickets[me] || 0) + n;
      const pot = (lot.pot || 0) + cost;
      const people = Object.keys(tickets).length;
      const bought = n ? { ticket: { n, mine: tickets[me], drawAt } } : {};
      // One open lottery card at a time (like the play function).
      const open = lot.open && (state.chat?.[lot.open.conv] || []).some((x) => x.id === lot.open.id) ? lot.open : null;
      if (n) setBank(me, casino.bankAfter(mine, me, -cost, { icon: '🎟️', label: `Lottery: ${n} ticket${n > 1 ? 's' : ''}` }, {}, now));
      if (!open) {
        const m = post({ bought: n || 0, mine: tickets[me] || 0, pot, drawAt, people, last: lot.last || null });
        state.lottery = { pot, tickets, drawAt, round: lot.round || 1, last: lot.last || null, open: { conv, id: m.id } };
        return done({ ok: true, ...bought });
      }
      state.lottery = { pot, tickets, drawAt, round: lot.round || 1, last: lot.last || null, open };
      setCard(open, { pot, people });
      return done({ ok: true, ...bought, note: casino.lotteryNote(n, tickets[me] || 0, pot, open.conv, conv) });
    }
    // The daily jackpot (shared/jackpot.js), like the play function: tickets
    // are a held bet for the day's pot; one card a day.
    if (game === jackpotLib.GAME) {
      const day = jackpotLib.jackpotDay(now);
      const had = (state.jackpot || {})[day];
      if (had?.drawn) return note('Today’s jackpot was just drawn.', 'Try again in a minute for tomorrow’s.');
      const pot = had || jackpotLib.emptyPot(day);
      const cfgJ = demoCfg().jackpot;
      if (!words[0]) return { note: jackpotLib.lookNote(pot, me, cfgJ) };
      const r = jackpotLib.buy(pot, { me, word: words[0], cfg: cfgJ, balance, now });
      if (r.error) return note(...r.error);
      const bigJp = betTooBig(r.cost, balance, demoCfg(), myRules);
      if (bigJp) return note(...bigJp);
      setBank(me, casino.bankAfter(mine, me, -r.cost, casino.holdEntry(jackpotLib.ICON, jackpotLib.LABEL, r.cost, jackpotLib.holdId(day)), {}, now));
      const open = pot.open && (state.chat?.[pot.open.conv] || []).some((x) => x.id === pot.open.id) ? pot.open : null;
      const people = jackpotLib.peopleIn(r.pot);
      const ticket = jackpotLib.ticketOf(r, me, cfgJ);
      if (!open) {
        const m = post({ day, bought: r.n, mine: r.pot.tickets[me], pot: r.pot.pot, drawAt: r.pot.drawAt, people });
        state.jackpot = { ...(state.jackpot || {}), [day]: { ...r.pot, open: { conv, id: m.id } } };
        return done({ ok: true, ticket });
      }
      state.jackpot = { ...(state.jackpot || {}), [day]: { ...r.pot, open } };
      setCard(open, { pot: r.pot.pot, people });
      return done({ ok: true, ticket, note: jackpotLib.boughtNote(r.n, r.pot.tickets[me], r.pot.pot, open.conv, conv) });
    }
    if (isCasino) {
      const bet = casino.parseBet(words[0], balance);
      if (!bet || bet < 1) return note(`/${game} needs a bet`, `Try: /${game} 20 (or 1k, all, half, 25%). You have ${coinsText(balance)} coins.`);
      if (bet > balance) return note(`You only have ${coinsText(balance)} coins.`, 'Try /daily, /work, or /beg.');
      const big = betTooBig(bet, balance, demoCfg(), myRules);
      if (big) return note(...big);
      const r = casino.startGame(game, bet, words.slice(1), secureRandom, now);
      if (r.error) return note(r.error);
      const { status = 'done', ...g } = r.pub;
      if (r.done) {
        // Like the server: a win pays up to a googol at most.
        const net = capWin(r.payout - bet, balance, myRules);
        const capped = net < r.payout - bet;
        const m = post({ game: g, status, bet, payout: bet + net, net, ...(capped && { capped: true }) });
        const loud = demoBigWin(me, LABEL[game], bet, net, mine, now, state.controls?.off);
        setBank(me, casino.bankAfter(mine, me, net, { ...result(net, game, capped), card: `${conv}/${m.id}` }, loud.extra, now));
        if (loud.msg) state.chat = { ...state.chat, arcade: [...(state.chat.arcade || []), loud.msg] };
        return done({ ok: true, serverNow: now, id: m.id });
      } else {
        const m = post({ game: g, status, bet });
        setBank(me, casino.bankAfter(mine, me, -bet, casino.holdEntry(ICON[game], LABEL[game], bet, m.id), {}, now));
        state.gameSecrets = { ...(state.gameSecrets || {}), [m.id]: r.secret };
        return done({ ok: true, serverNow: now, id: m.id });
      }
    }
    if (game === 'rob') {
      const target = words.join(' ').replace(/^@/, '').toLowerCase();
      const people = roster;
      const them =
        people.find((n) => target.includes(n.toLowerCase())) || people.find((n) => n.toLowerCase().split(' ')[0] === target.split(' ')[0]);
      if (!them) return note('Rob who?', 'Try: /rob @name');
      if (them === me) return note('You can’t rob yourself.', 'You’d just be moving coins between pockets.');
      const r = casino.capRob(casino.rob(mine, balance, balanceOf(them), now), balance, balanceOf(them), myRules, demoRules(them));
      if (r.error) return note(r.error);
      setBank(
        me,
        casino.bankAfter(
          mine,
          me,
          r.amount,
          { icon: r.card.ok ? '🦹' : '🚓', label: r.card.ok ? `Robbed ${them}` : `Caught robbing ${them}` },
          r.bank,
          now,
        ),
      );
      setBank(
        them,
        casino.bankAfter(
          bank(them),
          them,
          r.theirs,
          { icon: r.card.ok ? '😱' : '🚓', label: r.card.ok ? `Robbed by ${me}` : `${me} paid you a fine` },
          {},
          now,
        ),
      );
      post(
        {
          ...r.card,
          to: them,
          line: r.card.ok ? `robbed you and got away with ${coinsText(r.amount)} coins` : `tried to rob you and paid you a ${coinsText(r.amount)} coin fine`,
        },
        [them],
      );
      return done({ ok: true, id: state.chat[conv].at(-1).id });
    }
    const r =
      game === 'daily'
        ? casino.daily(mine, teamDay(now), teamDay(now - 86400000))
        : game === 'work'
          ? casino.work(mine, now, Math.random, {
              onShift: (state.shifts || []).some((x) => !x.end && x.person === me),
              tasks: (state.tasks || [])
                .filter((t) => t.status !== 'done' && !t.deletedAt && (t.assignees || []).includes(me))
                .map((t) => t.title || 'a task'),
            })
          : casino.beg(mine, now);
    if (r.error) return note(r.error);
    // Before 4.0, /work grows with the balance (3.2), like the server.
    const workRules = demoRules(me);
    if (game === 'work' && r.amount > 0 && workRules.scale) {
      const scaled = scaledPay('work', r.amount, demoLow(me, now), workRules);
      if (scaled > r.amount) {
        r.amount = scaled;
        r.card = { ...r.card, amount: scaled, scaled: true };
      }
    }
    // /work and /beg pay up to the ceiling at most (like the server).
    if (game !== 'daily' && capWin(r.amount, balance, workRules) < r.amount) {
      r.amount = capWin(r.amount, balance, workRules);
      r.card = { ...r.card, amount: r.amount, capped: true };
    }
    const label = { daily: `Daily coins (streak ${r.card.streak})`, work: `Work: ${r.card.job}`, beg: 'Begging' }[game];
    if (game === 'daily') {
      // Like the server: an award within the 20-a-day game limit; the bank keeps the streak.
      const paid = demoAward({ person: me, amount: r.amount, source: 'game', label, key: `cmd-daily-${personId(me)}-${teamDay(now)}` }, now);
      setBank(me, casino.bankAfter(mine, me, 0, null, r.bank, now));
      const m = post({ ...r.card, amount: paid, ...(paid < r.amount && { limit: AWARD_CAPS.game }) });
      return done({ ok: true, id: m.id });
    }
    setBank(
      me,
      casino.bankAfter(mine, me, r.amount, r.amount ? { icon: { daily: '📅', work: '🛠️', beg: '🥺' }[game], label } : null, r.bank, now),
    );
    const m = post(r.card);
    return done({ ok: true, id: m.id });
  },
  subscribeBank(cb) {
    return listen(() => cb({ ...(state.bank || {}) }));
  },
  // The owner's Usage page (functions/usage.js): the same summary from the
  // demo's own data. Owner only, like the server.
  async usage(req, actor) {
    if (!(actor?.admin && actor.name === 'Asher Mosseri')) throw Object.assign(new Error('Only the owner can see this.'), { code: 'permission-denied' });
    const now = Date.now();
    const events = [];
    for (const [conv, list] of Object.entries(state.chat || {}))
      for (const m of list || []) events.push({ name: m.by, feature: conv === 'arcade' ? 'arcade' : 'chat', at: Number(m.at) });
    for (const key of Object.keys(state.labTouches || {})) {
      const day = key.slice(0, 10);
      const who = demoNames().find((n) => `${day}_${personId(n)}` === key);
      if (who) events.push({ name: who, feature: 'tasks', day });
    }
    for (const x of state.shifts || []) events.push({ name: x.person, feature: 'shifts', at: Number(x.start) });
    for (const x of state.labLogs || []) events.push({ name: x.person, feature: 'lablogs', day: x.day });
    events.push(...marketEvents(state.coins || []));
    events.push(
      ...learnEvents({
        daily: Object.values(state.dailyAnswers || {}),
        ledger: state.coins || [],
        states: Object.entries(state.quiz || {}).map(([name, q]) => ({ name, days: q.days })),
      }),
    );
    for (const x of Object.values(state.cityVisits || {})) events.push({ name: x.person, feature: 'city', day: x.day });
    for (const x of state.scoutEntries || []) events.push({ name: x.createdBy, feature: 'scouting', at: Number(x.createdAt) });
    events.push(...taskUsageEvents(state.tasks || [], state.milestones || []));
    // Barely used games: game cards and draws in #arcade, open rounds, all-time plays (like the server).
    const plays = ((state.chat || {}).arcade || []).map(playOf).filter(Boolean);
    for (const p of Object.values(state.jackpot || {})) if (!p.drawn && jackpotLib.peopleIn(p)) plays.push({ game: 'jackpot', at: p.lastAt || now, n: jackpotLib.peopleIn(p) });
    const lotPeople = Object.keys(state.lottery?.tickets || {}).length;
    if (lotPeople) plays.push({ game: 'lottery', at: ((state.chat || {}).arcade || []).find((m) => m.id === state.lottery?.open?.id)?.at || now, n: lotPeople });
    const games = gameUsage(plays, { now, totals: playTotals(plays) });
    const { team, others } = usageTeam({ people: state.people || [], roles: [...ROSTER.map((name) => ({ name })), ...(state.roles || [])], managers: [OWNER] });
    return { ok: true, at: now, cached: false, usage: { ...buildUsage(events, { now, people: team, others }), games } };
  },
  // Your goals docs for today and this week (functions/goals.js writes them on the server).
  subscribeGoals(name, day, mon, cb) {
    const key = nameKey(name);
    return listen(() => cb({ day: (state.goals || {})[goalsLib.dayDocId(key, day)] || null, week: (state.goals || {})[goalsLib.weekDocId(key, mon)] || null }));
  },
  // The coin season and the hall of fame (functions/coinSeason.js), run here.
  subscribeCoinSeason(cb) {
    return listen(() => cb(state.coinSeason || null));
  },
  subscribeSeasons(cb) {
    return listen(() => cb(Object.entries(state.coinSeasons || {}).map(([id, x]) => ({ id, ...x }))));
  },
  async coinSeason(req, actor) {
    await demoLag();
    const note = (title, body = '') => ({ note: { title, body } });
    if (!(actor.admin && actor.name === REQUESTS_TO)) return note('Only the owner can do that.');
    const now = Date.now();
    const cur = state.coinSeason || null;
    if (req?.action === 'undo') {
      if (!cur || !(cur.n >= 2)) return note('There’s no reset to undo.');
      for (const [name, b] of Object.entries(state.bank || {})) {
        const next = seasons.bankAtUndo(b, cur.n);
        if (next) state.bank[name] = next;
      }
      state.coinSeasons = { ...(state.coinSeasons || {}), [cur.n - 1]: { ...(state.coinSeasons?.[cur.n - 1] || {}), undone: true, undoneAt: now } };
      state.coinSeason = { ...seasons.previousSeason(cur), undoneAt: now, undid: cur.n };
      commit();
      return { ok: true };
    }
    const launch = req?.action === 'launch';
    if (req?.action !== 'reset' && !launch) return note('Unknown action.');
    const opts = launch ? { ...seasons.resetOptions(req), cancelLoans: true, clearExtras: false } : seasons.resetOptions(req);
    if (!opts.confirmed) return note(`Type ${seasons.RESET_WORD} to start a new season.`);
    // Launch 4.0: once, and with its reset (if asked) in one go.
    if (launch && state.controls?.v4Live === true) return { already: true, ...seasons.alreadyOn(cur?.n) };
    if (launch) state.controls = { ...(state.controls || {}), v4Live: true, v4LiveAt: now, by: actor.name, updatedAt: now };
    if (launch && !req.reset) {
      commit();
      return { ok: true };
    }
    const { ending, doc } = seasons.nextSeason(cur, { now, by: actor.name });
    const names = [...new Set([...demoNames(), ...Object.keys(state.bank || {})].filter(Boolean))];
    const rows = names.map((name) => {
      const w = demoWallet ? demoWallet(name) : { balance: 0, earned: 0 };
      const b = state.bank?.[name] || {};
      return { name, balance: w.balance, earned: w.earned, casino: b.net || 0, played: b.stats?.played || 0, best: b.stats?.best || 0 };
    });
    state.coinSeasons = { ...(state.coinSeasons || {}), [ending]: { ...seasons.seasonSnapshot(rows, { n: ending, from: cur?.from || null, to: now, by: actor.name }), undone: false } };
    for (const [name, b] of Object.entries(state.bank || {})) {
      const next = seasons.bankAtReset(b, doc.n);
      if (next) state.bank[name] = next;
    }
    // Like the server: games going on end with no payout, the lottery and the
    // jackpot start over empty, open market tournaments close with nothing paid.
    const setPath = (o, path, v) => {
      const keys = path.split('.');
      let x = o;
      for (const k of keys.slice(0, -1)) x = x[k] = { ...(x[k] || {}) };
      x[keys[keys.length - 1]] = v;
    };
    const patchMsg = (id, patch) => {
      for (const [conv, list] of Object.entries(state.chat || {}))
        if (list.some((m) => m.id === id)) {
          state.chat = { ...state.chat, [conv]: list.map((m) => (m.id === id ? Object.entries(patch).reduce((acc, [k, v]) => (setPath(acc, k, v), acc), { ...m }) : m)) };
          return;
        }
    };
    const findMsg = (id) => Object.values(state.chat || {}).flat().find((m) => m.id === id);
    for (const id of Object.keys(state.gameSecrets || {})) {
      const patch = seasons.endAtReset(findMsg(id)?.cmd, doc.n);
      if (patch) patchMsg(id, patch);
    }
    state.gameSecrets = {};
    if (state.lottery) state.lottery = seasons.lotteryAtReset(state.lottery, doc.n);
    for (const [day, p] of Object.entries(state.jackpot || {}))
      if (!p.drawn) {
        if (p.open?.id) patchMsg(p.open.id, { 'cmd.closed': true, 'cmd.winner': null });
        state.jackpot = { ...state.jackpot, [day]: { ...jackpotLib.emptyPot(day), drawAt: p.drawAt } };
      }
    state.tournaments = (state.tournaments || []).map((t) => (t.status === 'open' ? { ...t, status: 'done', cancelled: true, cancelledBy: 'season', winners: [], paid: [], paidAt: now } : t));
    state.coinSeason = doc;
    let loansClosed = 0;
    if (opts.cancelLoans)
      state.loans = (state.loans || []).map((l) => (loanRules.OPEN.includes(l.status) ? (loansClosed++, { ...l, ...loanRules.seasonClosePatch(l, now) }) : l));
    if (opts.clearExtras)
      state.purchases = (state.purchases || []).map((p) =>
        p.kind === 'extra' && p.status === 'active'
          ? { ...p, status: 'removed', removedBy: 'season', removedAt: now }
          : p.kind === 'perk' && !p.candy && ['pending', 'approved'].includes(p.status)
            ? { ...p, status: 'cleared', decidedBy: 'season', decidedAt: now }
            : p,
      );
    commit();
    return { ok: true, n: doc.n, ended: ending, loans: loansClosed };
  },
  // Casino reports, checked the way functions/disputes.js checks them
  // (shared/disputes.js). The owner (Asher) sees every report, everyone else
  // (Daniel too, ?demo=manager) their own.
  subscribeDisputes(actor, cb) {
    const owner = actor.admin && actor.name === REQUESTS_TO;
    return listen(() => cb((state.disputes || []).filter((x) => owner || x.by === actor.name).sort((a, b) => b.at - a.at)));
  },
  // The Parts Empire board, like the server's empireBoard.
  async empireBoard(req, actor) {
    await demoLag();
    const action = String(req?.action || 'get');
    if (action === 'get') return { ok: true, board: empireRules.boardOf(state.settings?.partsEmpire), base: empireRules.DEFAULT_BOARD };
    if (!actor.admin) return { note: { title: 'Only team management can change the board.', body: '' } };
    if (!demoV4For(actor.name)) return { note: { title: SOON, body: '' } };
    if (action === 'reset') {
      const { partsEmpire, ...rest } = state.settings || {};
      void partsEmpire;
      state.settings = rest;
      commit();
      return { ok: true, board: empireRules.DEFAULT_BOARD };
    }
    const c = empireRules.cleanBoard(req?.board);
    if (c.error) return { note: { title: c.error, body: '' } };
    state.settings = { ...(state.settings || {}), partsEmpire: { ...c.board, by: actor.name, at: Date.now() } };
    commit();
    return { ok: true, board: c.board };
  },
  async dispute(req, actor) {
    const now = Date.now();
    const me = actor.name;
    const note = (title, body = '') => ({ note: { title, body } });
    const { conv, msgId, reason, note: text } = req;
    if (!dispute.REASONS[reason]) return note('What looks wrong?', 'Pick one of the reasons.');
    const m = ((state.chat || {})[conv] || []).find((x) => x.id === msgId);
    const problem = dispute.reportProblem(m, me);
    if (problem) return note('Can’t report that.', problem);
    const id = dispute.reportId(msgId, me);
    const list = state.disputes || [];
    if (list.some((x) => x.id === id)) return note('You already reported this one.', `${REQUESTS_TO.split(' ')[0]} will get to it.`);
    const day = teamDay(now);
    const snapshot = dispute.snapshotOf(m, me);
    state.disputes = [
      ...list,
      { id, conv, msgId, cmd: m.cmd.name, by: me, at: now, day, reason, note: String(text || '').trim().slice(0, dispute.LIMITS.note), status: 'open', snapshot },
    ];
    const first = me.split(' ')[0];
    state.inbox = [
      ...[REQUESTS_TO].filter((n) => n !== me).map((to) => ({
        id: uid(),
        type: 'dispute',
        title: `${first} reported a ${dispute.GAME_LABEL[snapshot.game]} result`,
        body: dispute.REASONS[reason],
        open: 'disputes:',
        report: id,
        at: now,
        read: false,
        to,
      })),
      ...(state.inbox || []),
    ];
    commit();
    return { ok: true, id };
  },
  // ctx.balanceOf (when given): the ceiling, like the server (a refund that
  // would put them over a googol is refused).
  async disputeDecide(req, actor, ctx = {}) {
    const now = Date.now();
    const note = (title, body = '') => ({ note: { title, body } });
    if (!actor.admin || actor.name !== REQUESTS_TO) return note(`Only ${REQUESTS_TO.split(' ')[0]} can do that.`);
    const { id, decision } = req;
    const resolution = String(req.note || '').trim().slice(0, dispute.LIMITS.resolution);
    const x = (state.disputes || []).find((y) => y.id === id);
    if (!x) return note('That report is gone.');
    if (x.status !== 'open') return note('Already handled.', x.status === 'refunded' ? `Refunded ${coinsText(x.refund)} coins.` : 'It was dismissed.');
    if (decision !== 'refund' && decision !== 'dismiss') return note('Refund or dismiss?');
    let refund = 0;
    if (decision === 'refund') {
      const m = ((state.chat || {})[x.conv] || []).find((y) => y.id === x.msgId);
      const keys = (state.refundKeys ||= {});
      // Shared with Refund / Take back on the card (ownerRefund).
      const key = dispute.refundKeyId(x.msgId, x.by);
      if (keys[key]) return note(keys[key].mode === 'takeback' ? 'That win was already taken back.' : 'That result was already refunded.');
      const live = m?.cmd ? dispute.cardLoss(m.cmd, x.by) : null;
      const kept = x.snapshot || {};
      refund = live ? (kept.final ? Math.min(live.loss, kept.loss || 0) : live.loss) : kept.loss || 0;
      if (!(refund > 0))
        return note('There’s no loss to refund.', live && !live.final ? 'The game isn’t finished yet. Wait for it to settle, or dismiss.' : 'That card doesn’t show them losing coins.');
      const seen = dispute.historyCheck(state.bank?.[x.by]?.recent || [], x.cmd, refund, kept.cardAt || x.at);
      if (seen === 'missing') return note('I can’t find that loss in their coin history.', 'Dismiss it, or add the coins yourself as a bonus.');
      const link = demoLine({ who: x.by, conv: x.conv, msgId: x.msgId, game: x.cmd, net: -refund, cardAt: kept.cardAt || m?.at || x.at });
      if (link.problem) return link.problem;
      if (ctx.balanceOf && overCeiling(ctx.balanceOf(x.by) + (ctx.paid?.[x.by] || 0), refund, demoRules(x.by))) {
        const c = ceilingNote(x.by, 'Nobody can hold more than that. Nothing was refunded.', demoRules(x.by));
        return note(c.error, c.body);
      }
      keys[key] = { mode: 'refund', via: 'report', at: now };
      state.coins = [...(state.coins || []), { id: `dispute-${id}`, ...dispute.refundEntry(x.by, refund, x.cmd, id, now, link.reverses) }];
      if (m?.cmd) demoTag(x.conv, x.msgId, dispute.adjustTag({ person: x.by, mode: 'refund', amount: refund, by: actor.name, now, via: 'report' }));
    }
    Object.assign(x, { status: decision === 'refund' ? 'refunded' : 'dismissed', handledBy: actor.name, handledAt: now, refund, resolutionNote: resolution });
    clearReportNote(x);
    if (req.quiet) {
      commit();
      return { ok: true, status: x.status, refund, x };
    }
    state.inbox = [
      {
        id: uid(),
        type: 'dispute',
        ...(refund && { icon: '↩️' }),
        title: refund ? `${coinsText(refund)} coins refunded` : 'Your report was looked at',
        body: refund
          ? `${REQUESTS_TO.split(' ')[0]} refunded your ${dispute.GAME_LABEL[x.cmd] || 'casino'} result.${resolution ? ` ${resolution}` : ''}`
          : `${REQUESTS_TO.split(' ')[0]} kept the result as it was.${resolution ? ` ${resolution}` : ''}`,
        open: 'disputes:',
        at: now,
        read: false,
        to: x.by,
      },
      ...(state.inbox || []),
    ];
    commit();
    return { ok: true, status: x.status, refund };
  },
  // Refund all (the disputeRefundAll function): every waiting report, or one
  // person's, each through disputeDecide; one notification per person.
  async disputeRefundAll(req, actor, ctx = {}) {
    const note = (title, body = '') => ({ note: { title, body } });
    if (!actor.admin || actor.name !== REQUESTS_TO) return note(`Only ${REQUESTS_TO.split(' ')[0]} can do that.`);
    const only = String(req?.person || '').trim();
    const open = (state.disputes || []).filter((x) => x.status === 'open' && (!only || x.by === only)).sort((a, b) => a.at - b.at);
    if (!open.length) return note(only ? `Nothing waiting from ${only.split(' ')[0]}.` : 'Nothing waiting.');
    const paid = new Map();
    const skipped = [];
    let coins = 0;
    let closed = 0;
    for (const x of open) {
      // What this run already paid each person counts toward their ceiling.
      const sofar = Object.fromEntries([...paid].map(([n, r]) => [n, r.coins]));
      const out = await this.disputeDecide({ id: x.id, decision: 'refund', note: req?.note, quiet: true }, actor, { ...ctx, paid: sofar });
      if (out?.ok) {
        const row = paid.get(x.by) || { count: 0, coins: 0, game: x.cmd };
        row.count += 1;
        row.coins += out.refund;
        paid.set(x.by, row);
        coins += out.refund;
      } else if (/already (refunded|taken back)/.test(out?.note?.title || '')) {
        const done = await this.disputeDecide({ id: x.id, decision: 'dismiss', note: 'Already put right from the card.', quiet: true }, actor, ctx);
        if (done?.ok) closed += 1;
        else skipped.push({ id: x.id, by: x.by, game: x.cmd || '', why: out.note.title });
      } else skipped.push({ id: x.id, by: x.by, game: x.cmd || '', why: out?.note?.title || 'Skipped.' });
    }
    const now = Date.now();
    const boss = REQUESTS_TO.split(' ')[0];
    state.inbox = [
      ...[...paid].map(([to, r]) => ({
        id: uid(),
        type: 'dispute',
        icon: '↩️',
        title: `${coinsText(r.coins)} coins refunded`,
        body: r.count === 1 ? `${boss} refunded your ${dispute.GAME_LABEL[r.game] || 'casino'} result.` : `${boss} refunded ${r.count} of your casino reports.`,
        open: 'disputes:',
        at: now,
        read: false,
        to,
      })),
      ...(state.inbox || []),
    ];
    commit();
    return { ok: true, refunded: [...paid.values()].reduce((n, r) => n + r.count, 0), coins, people: paid.size, skipped, closed };
  },
  // The app's wallets (the ceiling on awards, goals).
  useWallets(fn) {
    demoWallet = fn;
  },
  // What the server's onTaskEarn and onShiftEarn do (functions/earn.js), run
  // while the app is open. name: whose (the demo's signed-in person).
  // Before 4.0 (rules.scale): a task's top-up once, a lab day's top-up up to
  // what the day pays now (pay that grows with the balance). Then the daily
  // and weekly goals see finished tasks and lab time. (One method: two used
  // to share this name, and the second silently replaced the first.)
  scaleTick(name, now = Date.now()) {
    if ((state.controls?.off || []).includes('coins')) return;
    let changed = false;
    const rules = demoRules(name);
    if (demoWallet && rules.scale) {
      const w = demoWallet(name);
      for (const item of w.history) {
        if (!(item.amount > 0) || (item.kind !== 'task' && item.kind !== 'hours') || item.note) continue;
        if (item.kind === 'hours' && item.day === teamDay(now) && (state.shifts || []).some((x) => !x.end && x.person === name)) continue;
        const base = item.base ?? item.amount;
        const kind = item.kind;
        const ref = kind === 'task' ? item.id : item.day;
        const id = scaleId(kind, ref, name);
        const had = (state.coins || []).find((x) => x.id === id);
        if (kind === 'task' && (had || item.boost)) continue;
        const extra = scaledPay(kind, base, earnBalance(w.history.filter((x) => x !== item), now), rules) - base;
        if (!(extra > 0) || (had && had.amount >= extra)) continue;
        const entry = { id, type: 'scale', person: name, ref: `${kind}:${ref}`, source: kind, amount: extra, base, label: item.label, at: had?.at || now };
        state.coins = [...(state.coins || []).filter((x) => x.id !== id), entry];
        changed = true;
      }
    }
    if (demoGoalsTick?.(name, now)) changed = true;
    if (changed) commit();
  },
  // Hidden coins (3.2), the way the hiddenCoin function hands them out and
  // pays them (functions/earn.js FIND): a token now and then, at most 5 a
  // day, each paid once.
  async hiddenCoin(req, actor) {
    await demoLag();
    const now = Date.now();
    const me = actor.name;
    const off = state.controls?.off || [];
    if (me !== REQUESTS_TO && (off.includes('coins') || off.includes('hiddenCoins'))) return { ok: true, none: true, off: true };
    const day = teamDay(now);
    const finds = (state.coinFinds ||= {});
    const tokens = (state.coinTokens ||= {});
    const key = `${personId(me)}-${day}`;
    const d = finds[key] || {};
    if (req?.action === 'spawn') {
      const issued = d.issued || 0;
      if (issued >= FIND.perDay) return { ok: true, none: true, left: 0 };
      // Demo mode: a shorter wait, so a coin shows up while someone looks around.
      if (now - (d.lastAt || 0) < FIND.demoGap) return { ok: true, none: true, left: FIND.perDay - issued };
      if (d.lastAt && Math.random() >= FIND.chance) {
        finds[key] = { ...d, lastAt: now };
        commit();
        return { ok: true, none: true, left: FIND.perDay - issued };
      }
      const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      tokens[token] = { person: me, day, at: now, exp: now + FIND.ttl, base: FIND.min + Math.floor(Math.random() * (FIND.max - FIND.min + 1)), claimed: false };
      finds[key] = { ...d, issued: issued + 1, lastAt: now };
      commit();
      return { ok: true, token, exp: now + FIND.ttl, left: FIND.perDay - issued - 1 };
    }
    if (req?.action === 'claim') {
      const t = tokens[req.token];
      const note = (title) => ({ note: { title, body: '' } });
      if (!t || t.person !== me) return note('That coin isn’t yours.');
      if (t.claimed) return note('Already picked up.');
      if (now > t.exp) return note('Too late: it rolled away.');
      const paid = demoAward({ person: me, amount: t.base, source: 'find', label: 'Found a hidden coin', key: `find-${req.token}` }, now);
      tokens[req.token] = { ...t, claimed: true, claimedAt: now, paid };
      commit();
      return { ok: true, paid };
    }
    return { note: { title: 'Unknown.', body: '' } };
  },
  // 3.2, once: past coin and game cards from other channels into #arcade,
  // the way the moveToArcade function does it (functions/moveArcade.js): same
  // id and time, marked moved, everything that names the channel follows,
  // live games, open requests and pinned cards wait. DMs stay.
  watchMoveToArcade(cb) {
    moveWatchers.add(cb);
    return () => moveWatchers.delete(cb);
  },
  async moveToArcade(req, actor) {
    await demoLag();
    const note = (title, body = '') => ({ note: { title, body } });
    if (!actor.admin || actor.name !== REQUESTS_TO) return note(`Only ${REQUESTS_TO.split(' ')[0]} can do that.`);
    const now = Date.now();
    const chat = state.chat || {};
    const ctx = { lotteryOpenId: state.lottery?.open?.id || '' };
    const byChannel = {};
    const byKind = {};
    const skipped = [];
    const todo = [];
    for (const [conv, list] of Object.entries(chat)) {
      if (conv === ARCADE || conv.startsWith('dm:')) continue;
      for (const m of list) {
        const why = moveSkip(m, { ...ctx, secretExists: !!(state.gameSecrets || {})[m.id] }, m.id);
        if (why === 'not coins') continue;
        if (why) {
          skipped.push({ conv, id: m.id, kind: m.cmd.name, why, at: m.at || 0 });
          continue;
        }
        byChannel[conv] = (byChannel[conv] || 0) + 1;
        byKind[m.cmd.name] = (byKind[m.cmd.name] || 0) + 1;
        todo.push({ conv, m });
      }
    }
    // Waiting cards by kind, so the owner sees the whole split (moving + waiting).
    const waitByKind = {};
    for (const x of skipped) waitByKind[x.kind] = (waitByKind[x.kind] || 0) + 1;
    const report = { byChannel, byKind, waitByKind, total: todo.length, skipped: skipped.slice(0, 100), skippedCount: skipped.length };
    if (req?.dry) return { ok: true, dry: true, ...report };
    // Live progress, card by card, like the server's settings/moveToArcadeRun.
    const base = Math.max(0, Number(req?.base) || 0);
    for (let i = 0; i <= todo.length; i++) {
      for (const f of moveWatchers) f({ run: req?.run || '', moved: base + i, left: todo.length - i });
      if (i < todo.length) await new Promise((r) => setTimeout(r, 120));
    }
    const ids = new Set(todo.map((x) => x.m.id));
    const from = Object.fromEntries(todo.map((x) => [x.m.id, x.conv]));
    const next = { ...chat };
    for (const conv of new Set(todo.map((x) => x.conv))) next[conv] = (next[conv] || []).filter((m) => !ids.has(m.id));
    next[ARCADE] = [...(next[ARCADE] || []), ...todo.map(({ conv, m }) => ({ ...m, moved: { from: conv, at: now } }))].sort((a, b) => (a.at || 0) - (b.at || 0));
    state.chat = next;
    const to = (x, idKey = 'msgId') => (ids.has(x?.[idKey]) && x.conv === from[x[idKey]] ? { ...x, conv: ARCADE } : x);
    state.disputes = (state.disputes || []).map((x) => to(x));
    for (const k of Object.keys(state.refundKeys || {})) state.refundKeys[k] = to(state.refundKeys[k]);
    for (const k of Object.keys(state.coinRequests || {})) {
      const r = state.coinRequests[k];
      if ((ids.has(k) || ids.has(r.group)) && r.conv !== ARCADE) state.coinRequests[k] = { ...r, conv: ARCADE };
    }
    for (const k of Object.keys(state.coinRequestGroups || {})) if (ids.has(k)) state.coinRequestGroups[k] = { ...state.coinRequestGroups[k], conv: ARCADE };
    for (const g of Object.values(state.funGames || {})) if (g?.race && ids.has(g.race.msgId)) g.race = { ...g.race, conv: ARCADE };
    let history = 0;
    for (const [name, b] of Object.entries(state.bank || {})) {
      const recent = (b.recent || []).map((x) => {
        const [conv, id] = typeof x.card === 'string' ? x.card.split('/') : [];
        if (conv && conv !== ARCADE && ids.has(id)) {
          history++;
          return { ...x, card: `${ARCADE}/${id}` };
        }
        return x;
      });
      const chOpen = b.chOpen && ids.has(b.chOpen.id) ? { ...b.chOpen, conv: ARCADE } : b.chOpen;
      state.bank[name] = { ...b, recent, ...(chOpen && { chOpen }) };
    }
    commit();
    return { ok: true, moved: todo.length, more: false, history, ...report };
  },
  // The owner's Refund / Take back on a game card, checked the way the
  // ownerRefund function checks it (shared/disputes.js): the card's own
  // result, once per card and person (the key reports use too).
  async ownerRefund(req, actor, ctx = {}) {
    const now = Date.now();
    const note = (title, body = '') => ({ note: { title, body } });
    if (!actor.admin || actor.name !== REQUESTS_TO) return note(`Only ${REQUESTS_TO.split(' ')[0]} can do that.`);
    const { conv, msgId, person, mode } = req || {};
    // Reverse on a history line with no card, like the server's reverseLine:
    // once per line, for the amount the history has.
    if (mode === 'line') {
      const who = String(person || '').trim();
      const history = ctx.historyOf?.(who) || [];
      if ((state.coins || []).some((x) => x.reverses === req.line && (x.to === who || x.person === who))) return note('That line was already reversed.', 'Each line is put right once.');
      const check = dispute.reverseCheck(history, req.line, { now });
      if (check.problem) return note(check.problem, check.body);
      // A gift's card (Undo) and its lines don't both move the coins.
      const side = { 'gift-out': 'from', 'gift-in': 'to' }[check.line.kind];
      const batches = side ? (state.coins || []).filter((x) => x.type === 'gift' && x[side] === who && x.at === check.line.at).map((x) => x.batch || x.key).filter(Boolean) : [];
      if (batches.some((b) => (state.coins || []).some((x) => x.id === `undo-${b}-from`))) return note('That gift was already undone.', 'The coins went back when its card was undone.');
      const entry = dispute.reverseEntry(check.line, { person: who, by: actor.name, now });
      if (entry.amount > 0 && overCeiling(sumCoins(history), entry.amount, demoRules(who))) {
        const c = ceilingNote(who, 'Nobody can hold more than that. Nothing was refunded.', demoRules(who));
        return note(c.error, c.body);
      }
      state.coins = [...(state.coins || []), { id: uid(), ...entry }];
      commit();
      return { ok: true, mode: 'line', amount: entry.amount, person: who };
    }
    const m = ((state.chat || {})[conv] || []).find((y) => y.id === msgId);
    if (!m?.cmd) return note('That game is gone.');
    // Undo on a /give card, the way the ownerRefund function does it.
    if (mode === 'undogift') {
      const c = m.cmd;
      if (c.name !== 'give') return note('That gift is gone.');
      if (!c.batch) return note('This gift can’t be undone from its card.', 'It was sent before Undo existed. Reverse it from their coin history instead.');
      if (c.undone) return note('That gift was already undone.');
      const sent = (state.coins || []).filter((x) => x.type === 'gift' && (x.batch === c.batch || x.key === c.batch) && x.from === m.by);
      const lineUndone = (x) => sent.some((g) => (x.to === g.to && x.reverses.startsWith(`gift-in|${g.at}|`)) || (x.to === g.from && x.reverses.startsWith(`gift-out|${g.at}|`)));
      if ((state.coins || []).some((x) => x.reverses && lineUndone(x))) return note('Part of that gift was already reversed.', 'It was put right from their coin history, so undoing it all would move those coins twice. Reverse the rest from there too.');
      const boss = REQUESTS_TO.split(' ')[0];
      const list = sent;
      if (!list.length) return note('I can’t find that gift in the coin history.', 'Nothing was changed.');
      const total = sumCoins(list);
      // Like the server: the giver never goes past a googol.
      if (ctx.balanceOf && overCeiling(ctx.balanceOf(m.by), total, demoRules(m.by))) return note(ceilingNote(m.by, undefined, demoRules(m.by)).error, 'Nobody can hold more than that. Nothing was undone.');
      state.coins = [
        ...(state.coins || []),
        ...list.map((x) => ({ id: `undo-${c.batch}-${personId(x.to)}`, type: 'refund', person: x.to, amount: -x.amount, label: `Gift undone by ${boss}: from ${x.from}`, at: now })),
        { id: `undo-${c.batch}-from`, type: 'refund', person: m.by, amount: total, label: `Gift undone by ${boss}: to ${c.group || list[0].to}`, at: now },
      ];
      state.chat = { ...state.chat, [conv]: state.chat[conv].map((x) => (x.id === msgId ? { ...x, cmd: { ...x.cmd, undone: { by: actor.name, at: now, total, n: list.length } } } : x)) };
      commit();
      return { ok: true, mode: 'undogift', total, n: list.length };
    }
    const who = String(person || '').trim();
    const check = dispute.fixCheck(m, who, mode);
    if (check.problem) return note(check.problem, check.body);
    const keys = (state.refundKeys ||= {});
    const key = dispute.refundKeyId(msgId, who);
    if (keys[key]) return note(keys[key].mode === 'takeback' ? 'That win was already taken back.' : 'That result was already refunded.', 'Each result is put right once.');
    const link = demoLine({ who, conv, msgId, game: check.game, net: check.net, cardAt: m.at || 0 });
    if (link.problem) return link.problem;
    const amount = check.amount;
    if (mode === 'refund' && ctx.balanceOf && overCeiling(ctx.balanceOf(who), amount, demoRules(who))) {
      const c = ceilingNote(who, 'Nobody can hold more than that. Nothing was refunded.', demoRules(who));
      return note(c.error, c.body);
    }
    keys[key] = { mode, via: 'card', at: now };
    state.coins = [
      ...(state.coins || []),
      { id: `card-${msgId}-${personId(who)}`, ...dispute.fixEntry({ person: who, mode, amount, game: check.game, msgId, by: actor.name, now, reverses: link.reverses }) },
    ];
    demoTag(conv, msgId, dispute.adjustTag({ person: who, mode, amount, by: actor.name, now }));
    const rep = (state.disputes || []).find((y) => y.id === dispute.reportId(msgId, who) && y.status === 'open');
    if (rep)
      Object.assign(
        rep,
        mode === 'refund'
          ? { status: 'refunded', handledBy: actor.name, handledAt: now, refund: amount, resolutionNote: 'Refunded from the card in chat.', via: 'card' }
          : { status: 'dismissed', handledBy: actor.name, handledAt: now, refund: 0, resolutionNote: 'The win was taken back.', via: 'card' },
      );
    if (rep) clearReportNote(rep);
    if (who !== actor.name)
      state.inbox = [
        { id: uid(), type: 'dispute', ...dispute.fixNote({ mode, amount, game: check.game, by: actor.name }), open: `chat:${conv}`, at: now, read: false, to: who },
        ...(state.inbox || []),
      ];
    commit();
    return { ok: true, mode, amount, person: who, game: check.game };
  },
  // Tetris and Minesweeper, run here the way the funGame function runs them
  // (functions/shared/funGames.js): a game gets its seed here and its moves
  // are replayed here before anything is paid or counted.
  // Demo mode has no server: its numbers are worked out here, so the check
  // reads the same wallet the app shows (and always matches).
  async coinCheck(req, actor, { walletOf }) {
    const name = req?.name || actor.name;
    if (name !== actor.name && !actor.admin) throw new Error('You can only check your own balance.');
    const w = walletOf(name);
    return {
      ok: true,
      demo: true,
      name,
      serverNow: Date.now(),
      cacheAgeMs: 0,
      aliases: [name],
      balance: w.balance,
      earned: w.earned,
      breakdown: breakdown(w.history),
      items: w.history.slice(0, 400).map((x) => ({ at: x.at, kind: x.kind, amount: x.amount, label: x.label, ...(x.day && { day: x.day }) })),
      bank: { net: (state.bank || {})[name]?.net || 0, since: (state.bank || {})[name]?.since || null, docs: [], recent: [] },
    };
  },
  async funGame(req, actor, ctx) {
    const now = Date.now();
    const me = actor.name;
    const note = (title, body = '') => ({ note: { title, body } });
    const games = (state.funGames ||= {});
    if (req.action === 'start') {
      const { game, mode } = req;
      if (!fun.GAMES.includes(game) || !fun.MODES[game]?.[mode]) return note('Which game?');
      if ((state.settings?.commands?.off || []).includes(game)) return note(`/${game} is turned off`);
      if (me !== REQUESTS_TO && (state.controls?.off || []).includes('casinoOnShift') && (state.shifts || []).some((x) => !x.end && x.person === me))
        return note(...casino.SHIFT_NOTE);
      const s = { person: me, game, mode, startedAt: now, done: false, level: 1, speed: '', race: null, tournament: null };
      if (mode === 'race') {
        const { conv, msgId } = req.race || {};
        const c = ((state.chat || {})[conv] || []).find((x) => x.id === msgId)?.cmd;
        if (!c || c.name !== game || c.status !== 'playing') return note('That race isn’t on.');
        if (me !== c.game.a && me !== c.game.b) return note('You’re not in this race.');
        if (c.game.results?.[me]) return note('You already finished this race.');
        Object.assign(s, { seed: c.game.seed, level: c.game.level || 'beginner', race: { conv, msgId } });
      } else if (mode === 'tournament') {
        const t = (state.tournaments || []).find((x) => x.id === req.tournament);
        if (!t || t.game !== fun.tourGame(game) || t.status !== 'open' || now >= t.endsAt) return note('That tournament is over.');
        if (!t.players?.[me]) return note('Join it first.', 'Tournament entries are in the market.');
        if (t.players[me].voided) return note('Your result in this tournament was voided.', 'Team management voided it, so new games don’t count.');
        const attempt = Object.values(games).filter((x) => x.tournament === t.id && x.person === me).length + 1;
        // Minesweeper: a board of your own each time, played "on the server" (here).
        const seed = game === 'minesweep' ? attemptSeed(`${t.seed}:demo:${me}`, attempt) : attemptSeed(`${t.seed}:demo`, attempt);
        Object.assign(s, { tournament: t.id, attempt, seed, level: game === 'minesweep' ? fun.TOURNAMENT_LEVEL : 1 });
      } else {
        s.seed = newSeed();
        if (game === 'tetris') s.level = Math.max(1, Math.min(15, Math.floor(Number(req.level)) || 1));
        else s.level = MINE_LEVELS[req.level] ? req.level : 'beginner';
        if (mode === 'bot') Object.assign(s, fun.botPick(req));
      }
      const id = uid();
      games[id] = s;
      commit();
      const server = fun.serverRun(s);
      return { ok: true, id, seed: server ? null : s.seed, server, mode, level: s.level, speed: s.speed, botLevel: s.botLevel || '', attempt: s.attempt || 0, serverNow: now };
    }
    const s = games[req.id];
    // A Minesweeper tournament tap, the way funGame 'sweep' plays it.
    if (req.action === 'sweep') {
      if (!s || s.person !== me || !fun.serverRun(s)) return note('That game is gone.');
      if (s.done) return note('That game is already over.');
      const from = req.from;
      const received = s.received || 0;
      if (!Array.isArray(req.acts) || from > received) return note('That game got out of step.', 'Start a new one.');
      const fresh = req.acts.slice(received - from);
      const log = s.log || [];
      const tooLong = now > s.startedAt + fun.tournamentGrace(s.game);
      const firstAt = s.firstAt || (fresh.some(([k]) => k !== mines.ACT.flag) ? now : 0);
      const ms = firstAt ? Math.max(log.length ? log[log.length - 3] : 0, now - firstAt) : 0;
      const opts = fun.gameOpts(s);
      const turn = mines.serverTurn(opts, log, tooLong ? [] : fresh, ms);
      Object.assign(s, { log: turn.log, received: from + req.acts.length, firstAt });
      const view = {
        open: received > from ? mines.openCells(turn.game) : turn.open,
        done: turn.done || turn.full || tooLong,
        won: turn.won,
        lost: turn.lost,
        boom: turn.boom,
        ms: turn.game.ms,
      };
      if (!view.done) {
        commit();
        return { ok: true, ...view };
      }
      const r = mines.replay(opts, turn.log);
      const problem = tooLong ? 'That game took too long to count.' : turn.full ? 'That game had too many taps.' : r.error || '';
      const result = r.error ? mines.summary(turn.game) : r;
      const rec = recordDemoRun(s, me, result, problem ? null : fun.tournamentScore(s.game, result), problem, '', now);
      const where = (turn.game.mines || []).flatMap((m, i) => (m ? [i] : []));
      return { ...rec, ...view, mines: where, result };
    }
    if (req.action === 'finish' || req.action === 'tournament') {
      if (!s || s.person !== me) return note('That game is gone.');
      if (s.done) return note('That game is already in.');
      if (fun.serverRun(s)) return note('That game is played on the server.');
      const r = fun.replayGame(s, req.moves);
      if (r.error) return note(r.error);
      const problem = fun.timingProblem(s, r, now - s.startedAt);
      if (s.mode === 'tournament') {
        const review = problem ? '' : fun.reviewReason(s, req.moves);
        return recordDemoRun(s, me, r, fun.tournamentScore(s.game, r), problem, review, now);
      }
      Object.assign(s, { done: true, finishedAt: now, result: r, problem });
      if (s.mode === 'race') {
        commit();
        const out = await demoStore.play({ action: 'move', conv: s.race.conv, msgId: s.race.msgId, move: problem ? 'resign' : 'finish' }, actor, ctx, problem ? null : r);
        if (problem) return note(problem);
        return out.note ? out : { ok: true, result: r };
      }
      const bot = s.mode === 'bot' ? fun.botResult(s) : null;
      const won = bot ? fun.beatBot(s.game, r, bot) : false;
      const coins = problem || (state.controls?.off || []).includes('coins') ? 0 : fun.coinsFor(s, r, won);
      Object.assign(s, { bot, won, coins });
      const label = `${fun.GAME_LABEL[s.game]}: ${bot ? (won ? 'beat Trotbot' : 'lost to Trotbot') : fun.resultLine(s.game, s.mode, r)}`;
      const paid = coins ? demoAward({ person: me, amount: coins, source: 'game', label, key: `game-${req.id}` }, now) : 0;
      s.paid = paid;
      commit();
      if (problem) return note(problem, 'It doesn’t count, and pays nothing.');
      return { ok: true, result: r, bot, won, coins, paid };
    }
    if (req.action === 'share') {
      if (req.conv !== ARCADE) return { note: { ...ARCADE_NOTE } };
      if (!s || s.person !== me || !s.done || s.problem) return note('That game can’t be shared.');
      if (s.shared) return note('Already posted.');
      const line = fun.resultLine(s.game, s.mode, s.result);
      s.shared = true;
      const m = {
        id: uid(),
        text: `/${s.game} · ${line}`,
        by: me,
        byUid: actor.uid,
        at: now,
        cmd: {
          name: s.game,
          share: true,
          mode: s.mode,
          level: s.level,
          speed: s.speed || '',
          result: s.result,
          line,
          bot: s.bot ? { ...s.bot, line: fun.resultLine(s.game, 'bot', s.bot) } : null,
          won: !!s.won,
          paid: s.paid || 0,
        },
        mentions: [],
        taskIds: [],
        replyTo: null,
        reactions: {},
      };
      state.chat = { ...(state.chat || {}), [req.conv]: [...((state.chat || {})[req.conv] || []), m] };
      commit();
      return { ok: true };
    }
    return note('Unknown action.');
  },
  // The Arcade's Share (4.0), like functions/arcadeShare.js: the thing is
  // read here and checked (shared/arcadeHome.js shareFrom), one card per
  // thing per place (its id comes from the thing and the sharer), no coins.
  async arcadeShare(req, actor) {
    await demoLag();
    const note = (title, body = '') => ({ note: { title, body } });
    const me = actor.name;
    if (!demoV4For(me)) return note(SOON);
    const body = req || {};
    const conv = body.conv == null || body.conv === '' ? arcadeHome.ARCADE_CONV : body.conv;
    const place = arcadeHome.sharePlace(conv);
    if (!place) return note('Where?');
    const kind = String(body.kind || '');
    let src;
    if (kind === 'result' || kind === 'invite' || kind === 'tourney') {
      const m = arcadeList().find((x) => x.id === body.id);
      if (!m) return note('That game is gone.');
      src = { m };
    } else if (kind === 'fun') {
      const s = (state.funGames || {})[body.id];
      if (!s) return note('That game is gone.');
      src = { id: body.id, s, line: s.result ? fun.resultLine(s.game, s.mode, s.result) : '' };
    } else if (kind === 'pet') {
      const doc = (state.petGames || []).find((d) => d.person === me);
      src = { best: arcadeHome.petBestOf(doc, String(body.game || ''), String(body.mode || 'normal')) };
    } else if (kind === 'week') {
      const mon = teamWeek(Date.now());
      const docs = Object.entries(state.bank || {}).map(([name, b]) => ({ ...b, name }));
      src = { week: { mon, rows: weeklyFromDocs(docs, mon) } };
    } else return note('What do you want to share?');
    const r = arcadeHome.shareFrom(kind, src, me);
    if (r.error) return note(r.error);
    // Where: like the server's placeCheck.
    const ctl = state.controls || {};
    const owner = me === REQUESTS_TO;
    if (place.dm) {
      if (!owner && (ctl.off || []).includes('dms')) return note('Not here.', 'Direct messages are off right now.');
      const dm = (state.dms || []).find((d) => d.id === place.dm);
      if (!dm?.people?.includes(me)) return note('Not here.');
    } else {
      if (!owner && (ctl.channelsOff || []).includes(conv)) return note('Not here.', 'This channel is off right now.');
      const priv = (state.privateChannels || []).find((c) => c.id === conv);
      if (priv) {
        if (!(priv.members || []).includes(me)) return note('Not here.');
      } else if (conv === 'team-management' && !actor.admin) return note('Not here.');
      else if (!chan.DEFAULT_CHANNEL_IDS.includes(conv) && !(state.channels || []).some((c) => c.id === conv && !c.deleted)) return note('Not here.', 'That channel isn’t there.');
    }
    const id = arcadeHome.shareMsgId(r.key, personId(me));
    const list = (state.chat || {})[conv] || [];
    const had = list.find((x) => x.id === id);
    if (had) return had.cmd?.name === arcadeHome.SHARE && had.cmd.key === r.key ? { ok: true, already: true, id, conv } : note('That didn’t go through.', 'Try again in a moment.');
    const at = Date.now();
    const msg = { id, ...arcadeHome.shareMessage({ card: r.card, key: r.key, me, uid: actor.uid, at, note: body.note }) };
    state.chat = { ...(state.chat || {}), [conv]: [...list, msg] };
    if (place.dm) state.dms = state.dms.map((d) => (d.id === place.dm ? { ...d, lastAt: at, lastBy: me, lastText: msg.text.slice(0, 120) } : d));
    commit();
    return { ok: true, id, conv };
  },
  // The Arcade's games still going (Waiting on you, Live now), even ones
  // older than the last messages the chat loads.
  subscribeLiveGames(cb) {
    return listen(() => cb(arcadeList().filter((m) => ['open', 'placing', 'playing', 'signup'].includes(m.cmd?.status))));
  },
  async submitTournamentScore({ id, moves, session }, actor) {
    const s = (state.funGames || {})[session];
    if (!s || s.tournament !== id) return { note: { title: 'That game is gone.' } };
    return demoStore.funGame({ action: 'tournament', id: session, moves }, actor);
  },
  // Races in demo mode are against Trotbot, so nobody else's picture comes in.
  async setRaceLive(race, data, actor) {
    state.raceLive = { ...(state.raceLive || {}), [`${race}_${actor.name}`]: { ...data, race, name: actor.name, at: Date.now() } };
  },
  subscribeRaceLive(race, cb) {
    cb(Object.values(state.raceLive || {}).filter((x) => x.race === race));
    return () => {};
  },
  // The daily jackpot (4.0): the latest pot docs, newest first; a day whose
  // 6 PM came and went is drawn here (the real one is functions/jackpot.js).
  subscribeJackpot(cb) {
    const check = () => Object.values(state.jackpot || {}).some((p) => jackpotLib.isDue(p, Date.now())) && demoStore.drawJackpot();
    check();
    const t = setInterval(check, 10000);
    const off = listen(() =>
      cb(
        Object.entries(state.jackpot || {})
          .map(([id, x]) => ({ id, ...x }))
          .sort((a, b) => b.drawAt - a.drawAt)
          .slice(0, 4),
      ),
    );
    return () => {
      clearInterval(t);
      off();
    };
  },
  // The demo's 6 PM draw, with the same rules and payout as the server.
  drawJackpot() {
    const now = Date.now();
    for (const [day, pot] of Object.entries(state.jackpot || {})) {
      if (!jackpotLib.isDue(pot, now)) continue;
      const result = jackpotLib.drawResult(pot, secureRandom);
      if (result.kind === 'none') {
        state.jackpot = { ...state.jackpot, [day]: { ...pot, drawn: true, result: { kind: 'none' } } };
        if (pot.open) setCard(pot.open, { closed: true, winner: null });
        continue;
      }
      const money = jackpotLib.drawMoney(pot, result);
      const winners = money.filter((x) => x.delta > 0 && x.entry?.shown > 0).map((x) => x.name);
      const { money: paid, capped } = arcade.capMoney(money, Object.fromEntries(winners.map((n) => [n, demoBalance(n)])), demoRules);
      for (const x of paid)
        state.bank = { ...(state.bank || {}), [x.name]: casino.bankAfter((state.bank || {})[x.name] || {}, x.name, x.delta, arcade.moneyLine(x, jackpotLib.GAME, jackpotLib.holdId(day), ''), {}, now) };
      const cut = result.kind === 'win' && capped[result.winner] !== undefined;
      const won = result.kind === 'win' ? (cut ? jackpotLib.paidBy(pot, result.winner) + capped[result.winner] : result.pot) : 0;
      const draw = {
        day,
        at: now,
        kind: result.kind,
        pot: pot.pot,
        people: jackpotLib.peopleIn(pot),
        ...(result.kind === 'win' ? { winner: result.winner, tickets: result.tickets, of: result.of, won, ...(cut && { capped: true }) } : { refunded: result.name, refund: result.refund }),
      };
      state.jackpot = { ...state.jackpot, [day]: { ...pot, drawn: true, result: draw } };
      if (pot.open) setCard(pot.open, { closed: true, pot: pot.pot, people: draw.people, winner: draw.winner || null, ...(cut && { won }) });
      const text = jackpotLib.drawText(day, result, { now, won, cut: cut ? cappedText(demoRules(result.winner)) : '' });
      state.chat = {
        ...(state.chat || {}),
        arcade: [
          ...((state.chat || {}).arcade || []),
          { id: uid(), text, by: 'Trotbot', byUid: 'trotbot', bot: true, at: now, cmd: { name: jackpotLib.GAME, draw, line: text.replace(/^🎰 /, '') }, mentions: [draw.winner || draw.refunded], taskIds: [], replyTo: null, reactions: {} },
        ],
      };
    }
    commit();
  },
  subscribeLottery(cb) {
    // Friday 6 PM came and went: draw it (the real one is a scheduled function).
    const check = () => state.lottery?.drawAt && state.lottery.drawAt <= Date.now() && state.lottery.pot && demoStore.drawLottery();
    check();
    const t = setInterval(check, 10000);
    const off = listen(() => cb(state.lottery || null));
    return () => {
      clearInterval(t);
      off();
    };
  },
  subscribeControls(cb) {
    return listen(() => cb(state.controls || {}));
  },
  // Loans (functions/loans.js; demoLoans.js here). ctx: { balanceOf, roster }.
  async loan(fn, req, actor, ctx) {
    return loans.call(fn, req, actor, ctx);
  },
  subscribeLoans(actor, cb) {
    return listen(() => cb(loans.visible(actor).map((l) => ({ ...l }))));
  },
  subscribeLoanSettings(cb) {
    return listen(() => cb(state.loanSettings || {}));
  },
  // Gambling buddy (functions/buddy.js; demoBuddy.js here): { ok, done, lock } or { note }.
  async buddy(req, actor, ctx) {
    await demoLag();
    return buddies.call(req, actor, ctx);
  },
  // The locks this person is in (theirs, or as someone's buddy); every lock for the owner.
  subscribeBuddy(actor, cb) {
    return listen(() => cb(buddies.visible(actor).map((l) => ({ ...l }))));
  },
  // The server's loanTick (due dates, reminders), run while the app is open.
  loanTick(ctx) {
    loans.tick(ctx);
  },
  async saveControls(patch, actor) {
    state.controls = mergeInto(state.controls, { ...patch, by: actor.name, updatedAt: Date.now() });
    commit();
  },
  async setFilm(on, actor) {
    if (on && state.controls?.v4Live !== true) throw new Error(FILM_NEEDS_4);
    const film = on ? { at: nextAt(filmOf(state.controls), Date.now()), by: actor.name } : stopped(actor.name);
    state.controls = mergeInto(state.controls, { film, by: actor.name, updatedAt: Date.now() });
    commit();
  },
  subscribeShutdown(cb) {
    return listen(() => cb(state.shutdown || null));
  },
  async setShutdown(data, actor) {
    state.shutdown = { ...data, by: actor.name, updatedAt: Date.now() };
    commit();
  },
  async sendShutdownReply(text, round, actor, person = actor.name) {
    const sd = state.shutdown;
    const forMe = sd?.on && (!sd.people?.length || sd.people.includes(actor.name));
    if (!forMe && person === actor.name) throw new Error('The app is back on.');
    state.shutdownReplies = [
      { id: uid(), text, round, person, name: actor.name, byUid: actor.uid, at: Date.now() },
      ...(state.shutdownReplies || []),
    ];
    commit();
  },
  subscribeShutdownThread(person, cb) {
    return listen(() => cb((state.shutdownReplies || []).filter((r) => (r.person || r.name) === person).sort((a, b) => a.at - b.at)));
  },
  subscribeShutdownReplies(cb) {
    return listen(() => cb([...(state.shutdownReplies || [])]));
  },
  async deleteShutdownReply(id) {
    state.shutdownReplies = (state.shutdownReplies || []).filter((r) => r.id !== id);
    commit();
  },
  // The demo's Friday draw (the drawLottery function on the server).
  drawLottery() {
    const lot = state.lottery;
    const now = Date.now();
    if (!lot?.pot) return;
    const entries = Object.entries(lot.tickets || {});
    const total = entries.reduce((t, [, n]) => t + n, 0);
    let r = Math.floor(Math.random() * total);
    const [winner, theirs] = entries.find(([, n]) => (r -= n) < 0) || entries[0];
    state.bank = {
      ...(state.bank || {}),
      [winner]: casino.bankAfter(
        (state.bank || {})[winner] || {},
        winner,
        lot.pot,
        { icon: '🎟️', label: `Won the lottery (${lot.pot} coins)` },
        {},
        now,
      ),
    };
    const last = { winner, pot: lot.pot, tickets: theirs, of: total, people: entries.length, at: now };
    if (lot.open) setCard(lot.open, { closed: true, pot: lot.pot, people: entries.length, winner });
    state.lottery = { pot: 0, tickets: {}, drawAt: nextFridayLocal(now + 60000), round: (lot.round || 1) + 1, last };
    const m = {
      id: uid(),
      text: `🎟️ ${winner} won the lottery: ${coinsText(lot.pot)} coins!`,
      by: 'Trotbot',
      byUid: 'trotbot',
      bot: true,
      at: now,
      cmd: { name: 'lottery', draw: last },
      mentions: [winner],
      taskIds: [],
      replyTo: null,
      reactions: {},
    };
    state.chat = { ...(state.chat || {}), arcade: [...((state.chat || {}).arcade || []), m] };
    commit();
  },
  async ping() {
    return 18 + Math.floor(Math.random() * 40);
  },
  // /remind: the demo delivers them itself, like the reminders function does.
  async addReminder({ at, text, conv }, actor) {
    state.reminders = [...(state.reminders || []), { id: uid(), by: actor.name, at, text, conv: conv || '' }];
    commit();
    startReminders();
  },
  async resetAdStats() {
    state.adStats = {};
    state.adPeople = {};
    commit();
  },

  subscribeParts(cb) {
    return listen(() => cb([...(state.parts || [])]));
  },
  async createPart(data, actor) {
    state.parts = [...(state.parts || []), { id: uid(), ...newPartDefaults(data), createdBy: actor.name, updatedAt: Date.now() }];
    commit();
  },
  async updatePart(id, patch, actor) {
    const before = state.parts.find((p) => p.id === id);
    state.parts = state.parts.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: Date.now(), updatedBy: actor.name } : p));
    // What functions/wishlist.js onWishPart does: a part made from a wish
    // moves the wish along when it's ordered or arrives.
    const after = state.parts.find((p) => p.id === id);
    const wish = after?.wishId && (state.wishes || []).find((w) => w.id === after.wishId && w.partId === id);
    const next = wish && before?.status !== after.status && wishlist.wishStatusFromPart(wish.status, after.status);
    if (next) return this.setWishStatus(wish.id, next, '', actor);
    commit();
  },
  async deletePart(id) {
    state.parts = state.parts.filter((p) => p.id !== id);
    commit();
  },

  // Robot wishlist: the same writes as the real store; the notification the
  // server sends (functions/wishlist.js) goes into the demo's inbox.
  subscribeWishes(cb) {
    return listen(() => cb([...(state.wishes || [])]));
  },
  subscribeWishCategories(cb) {
    return listen(() => cb(state.wishCats || null));
  },
  async createWish(fields, actor) {
    const w = { id: uid(), ...wishlist.newWish(fields, actor), createdAt: Date.now(), updatedAt: Date.now(), updatedBy: actor.name };
    state.wishes = [...(state.wishes || []), w];
    commit();
    return w.id;
  },
  async updateWish(id, patch, actor) {
    this._wishChange(id, { ...patch, updatedAt: Date.now(), updatedBy: actor.name });
  },
  async setWishStatus(id, status, reason, actor) {
    this._wishChange(id, { ...wishlist.statusPatch(status, actor, reason), updatedAt: Date.now(), updatedBy: actor.name });
  },
  _wishChange(id, patch) {
    const before = (state.wishes || []).find((w) => w.id === id);
    if (!before) return;
    const after = { ...before, ...patch };
    state.wishes = state.wishes.map((w) => (w.id === id ? after : w));
    const note = wishlist.wishNews(before, after);
    if (note) state.inbox = [{ id: uid(), ...note, open: `wish:${id}`, at: Date.now(), read: false }, ...(state.inbox || [])];
    commit();
  },
  async voteWish(id, name, on) {
    state.wishes = (state.wishes || []).map((w) => {
      if (w.id !== id) return w;
      const votes = { ...(w.votes || {}) };
      if (on) votes[name] = true;
      else delete votes[name];
      return { ...w, votes };
    });
    commit();
  },
  async deleteWish(wish) {
    state.wishes = (state.wishes || []).filter((w) => w.id !== wish.id);
    commit();
  },
  async uploadWishPhoto({ thumb, width, height }, actor) {
    const dataUrl = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(thumb);
    });
    return { id: uid(), path: 'wishes/demo', url: dataUrl, thumbUrl: dataUrl, width, height, by: actor.name, at: Date.now() };
  },
  async deleteWishPhoto() {},
  async uploadFeedbackPhoto({ thumb, width, height }, actor) {
    const dataUrl = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(thumb);
    });
    return { id: uid(), path: 'feedback/demo', url: dataUrl, thumbUrl: dataUrl, width, height, by: actor.name, at: Date.now() };
  },
  async addWishToParts(wish, actor) {
    const part = { id: uid(), ...newPartDefaults(wishlist.partFromWish(wish)), createdBy: actor.name, updatedAt: Date.now(), updatedBy: actor.name };
    state.parts = [...(state.parts || []), part];
    state.wishes = (state.wishes || []).map((w) => (w.id === wish.id ? { ...w, partId: part.id, updatedAt: Date.now(), updatedBy: actor.name } : w));
    commit();
    return part.id;
  },
  async saveWishCategories({ start, mine }) {
    const { cats, gone, full } = wishlist.mergeCategories(start, mine, wishlist.categoryList(state.wishCats));
    if (full) return { full };
    state.wishCats = cats;
    state.wishes = (state.wishes || []).map((w) => (gone.includes(w.category) ? { ...w, category: wishlist.OTHER } : w));
    commit();
    return { full };
  },

  subscribeResources(cb) {
    return listen(() => cb([...(state.resources || [])]));
  },
  async addResource(data, actor) {
    state.resources = [...(state.resources || []), { id: uid(), ...data, by: actor.name, byUid: actor.uid, at: Date.now() }];
    commit();
  },
  async updateResource(id, patch, actor) {
    state.resources = (state.resources || []).map((r) =>
      r.id === id ? { ...r, ...patch, updatedBy: actor.name, updatedAt: Date.now() } : r,
    );
    commit();
  },
  async deleteResource(id) {
    state.resources = (state.resources || []).filter((r) => r.id !== id);
    commit();
  },
  subscribeChatReads(owner, cb) {
    return listen(() => cb({ ...(state.chatReads || {}) }));
  },
  async saveChatReads(owner, reads) {
    state.chatReads = { ...(state.chatReads || {}), ...reads };
    commit();
  },
  // Like the real one, but each demo person has their own (the demo's chat
  // reads are shared). Offline it never says loaded, like Firestore's copy.
  subscribeSeen(owner, cb) {
    const id = personId(owner);
    const send = () => cb({ seen: { ...(state.seen?.[id] || {}) }, had: !!state.seen?.[id] || !!Object.keys(state.chatReads || {}).length, loaded: isOnline() });
    const offData = listen(send);
    const offLine = onConnection(send);
    return () => {
      offData();
      offLine();
    };
  },
  async saveSeen(owner, seen) {
    const id = personId(owner);
    state.seen = { ...(state.seen || {}), [id]: mergeInto(state.seen?.[id], seen) };
    commit();
  },
  subscribeNotes(owner, cb) {
    return listen(() => cb({ ...(state.notes || {}) }));
  },
  async saveNote(owner, about, text) {
    const notes = { ...(state.notes || {}) };
    if (text) notes[about] = text.slice(0, 500);
    else delete notes[about];
    state.notes = notes;
    commit();
  },
  subscribeDiagram(id, cb) {
    return listen(() => cb(state.diagrams?.[id] ? { id, ...state.diagrams[id] } : null));
  },
  async saveDiagram(id, data, actor) {
    state.diagrams = { ...state.diagrams, [id]: { ...data, updatedBy: actor.name, updatedAt: Date.now() } };
    commit();
  },
  subscribeChecklists(cb) {
    demoChecklistTick();
    return listen(() => cb((state.checklists || []).map((c) => ({ ...c, items: { ...c.items } }))));
  },
  async createChecklist(data, actor) {
    const id = uid();
    state.checklists = [...(state.checklists || []), { id, title: '', items: {}, ...data, createdAt: Date.now(), createdBy: actor.name }];
    commit();
    return id;
  },
  async renameChecklist(id, title) {
    state.checklists = state.checklists.map((c) => (c.id === id ? { ...c, title } : c));
    commit();
  },
  async setChecklistItem(id, item) {
    editChecklist(id, { [`items.${item.id}`]: item });
  },
  async patchChecklistItems(id, patches) {
    const fields = {};
    for (const [itemId, patch] of Object.entries(patches)) for (const [k, v] of Object.entries(patch)) fields[`items.${itemId}.${k}`] = v;
    editChecklist(id, fields);
  },
  async removeChecklistItem(id, itemId) {
    editChecklist(id, {}, [`items.${itemId}`]);
  },
  async deleteChecklist(id) {
    state.checklists = state.checklists.filter((c) => c.id !== id);
    if (state.checklistRuns) delete state.checklistRuns[id];
    commit();
  },
  // 3.3 (the same writes as the real store; the server's parts are in
  // demoChecklistTick and editChecklist below).
  async saveChecklistFields(id, fields = {}, remove = []) {
    editChecklist(id, fields, remove);
  },
  async moveChecklistItem(fromId, toId, item, fields = {}) {
    state.checklists = state.checklists.map((c) => (c.id === fromId ? CL.applyFields(c, {}, [`items.${item.id}`]) : c));
    editChecklist(toId, { ...fields, [`items.${item.id}`]: item });
  },
  async orderChecklists(orders) {
    state.checklists = state.checklists.map((c) => (orders[c.id] !== undefined ? { ...c, order: orders[c.id] } : c));
    commit();
  },
  saveChecklistRun(listId, run, fields = {}) {
    const id = uid();
    addDemoRun(listId, { id, ...run });
    editChecklist(listId, fields);
    return { id, done: Promise.resolve() };
  },
  async deleteChecklistRun(listId, runId) {
    state.checklistRuns = { ...state.checklistRuns, [listId]: (state.checklistRuns?.[listId] || []).filter((r) => r.id !== runId) };
    commit();
  },
  subscribeChecklistRuns(listId, cb) {
    return listen(() => cb([...(state.checklistRuns?.[listId] || [])].sort((a, b) => b.at - a.at)));
  },
  async uploadChecklistPhoto(itemId, { thumb, width, height }, actor) {
    const dataUrl = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(thumb);
    });
    return { id: uid(), path: `checklists/${itemId}/demo`, url: dataUrl, thumbUrl: dataUrl, width, height, by: actor.name, at: Date.now() };
  },
  async deleteChecklistPhoto() {},

  subscribeRuns(cb) {
    return listen(() => cb([...(state.runs || [])]));
  },
  async createRun(data, actor) {
    const run = { id: uid(), ...newRunDefaults(data), createdAt: Date.now(), createdBy: actor.name };
    state.runs = [...(state.runs || []), run];
    life.runLogged(run);
    commit();
  },
  async updateRun(id, patch, actor) {
    state.runs = state.runs.map((r) => (r.id === id ? { ...r, ...patch, updatedBy: actor.name } : r));
    commit();
  },
  async deleteRun(id) {
    state.runs = state.runs.filter((r) => r.id !== id);
    commit();
  },

  // Judge interview practice and the outreach log (4.0), like functions/ftc.js:
  // the same planFtc decides each change, and only people with 4.0 make one.
  subscribeJudging(cb) {
    if (!state.judging) {
      state.judging = demoJudging();
      commit();
    }
    return listen(() => cb({ settings: state.judging?.settings || null, questions: [...(state.judging?.questions || [])] }));
  },
  subscribeJudgeRuns(cb) {
    if (!state.judgeRuns) {
      state.judgeRuns = demoJudgeRuns();
      commit();
    }
    return listen(() => cb([...(state.judgeRuns || [])].sort((a, b) => b.at - a.at)));
  },
  subscribeOutreach(cb) {
    if (!state.outreach) {
      state.outreach = demoOutreach();
      commit();
    }
    return listen(() => cb([...(state.outreach || [])]));
  },
  async ftcTools(action, data, actor) {
    if (!demoV4For(actor.name)) throw new Error(SOON);
    const path = ftcLib.targetPath(action, data);
    const [col, id] = path ? path.split('/') : [];
    const target = col ? (state[col === 'judgeRuns' ? 'judgeRuns' : 'outreach'] || []).find((x) => x.id === id) || null : null;
    const plan = ftcLib.planFtc(action, data, {
      me: actor.name,
      admin: !!actor.admin,
      now: Date.now(),
      newId: uid(),
      allowData: true,
      settings: state.judging?.settings || null,
      questions: state.judging?.questions || [],
      target,
    });
    if (plan.error) throw new Error(plan.error);
    for (const w of plan.writes) {
      const [c, docId] = w.path.split('/');
      if (c === 'judging') {
        const j = { settings: state.judging?.settings || null, questions: [...(state.judging?.questions || [])] };
        if (docId === 'settings') j.settings = w.remove ? null : w.data;
        else j.questions = [...j.questions.filter((q) => q.id !== docId), ...(w.remove ? [] : [{ id: docId, ...w.data }])];
        state.judging = j;
      } else {
        const list = (state[c] || []).filter((x) => x.id !== docId);
        state[c] = w.remove ? list : [...list, { id: docId, ...w.data }];
      }
    }
    commit();
    return { ok: true, ...plan.result };
  },
  async uploadOutreachPhoto({ thumb, width, height }, actor) {
    const dataUrl = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(thumb);
    });
    return { id: uid(), path: 'outreach/demo', url: dataUrl, thumbUrl: dataUrl, width, height, by: actor.name, at: Date.now() };
  },
  async deleteOutreachPhoto() {},

  // Competition matches: a sample event around now, so the pit screen has
  // something to show (team management turns competition mode on by hand).
  subscribeMatches(cb) {
    if (demoMatchesStale()) {
      seedDemoMatches();
      commit();
    }
    return listen(() => cb([...(state.matches || [])]));
  },
  async saveMatch({ id, ...data }, actor, oldId = null) {
    const was = (state.matches || []).find((m) => m.id === id);
    state.matches = [
      ...(state.matches || []).filter((m) => m.id !== id && m.id !== oldId),
      mergeInto(was, { id, ...data, updatedAt: Date.now(), updatedBy: actor.name }),
    ];
    commit();
  },
  async deleteMatch(id) {
    state.matches = (state.matches || []).filter((m) => m.id !== id);
    commit();
  },
  async logMatchScore(matchId, run, ours, result, actor) {
    const runId = ours.runId && (state.runs || []).some((r) => r.id === ours.runId) ? ours.runId : uid();
    state.runs = ours.runId
      ? (state.runs || []).filter((r) => r.id !== runId).concat({ id: runId, ...newRunDefaults(run), updatedBy: actor.name, createdAt: Date.now() })
      : [...(state.runs || []), { id: runId, ...newRunDefaults(run), createdAt: Date.now(), createdBy: actor.name }];
    state.matches = (state.matches || []).map((m) => (m.id === matchId ? { ...m, ours: { ...ours, runId }, result, updatedBy: actor.name } : m));
    life.runLogged(state.runs.find((r) => r.id === runId));
    commit();
  },
  // Robot batteries: six sample packs, some used in the sample matches.
  subscribeBatteries(cb) {
    if (!state.batteries) {
      state.batteries = seedDemoBatteries();
      commit();
    }
    return listen(() => cb([...(state.batteries || [])]));
  },
  async addBattery(data) {
    state.batteries = [...(state.batteries || []), { id: uid(), ...data }];
    commit();
  },
  async changeBatteries(changes) {
    const by = new Map(changes.map((c) => [c.id, c.patch]));
    state.batteries = (state.batteries || []).map((b) => (by.has(b.id) ? { ...b, ...by.get(b.id) } : b));
    commit();
  },
  async updateBattery(id, patch) {
    state.batteries = (state.batteries || []).map((b) => (b.id === id ? { ...b, ...patch } : b));
    commit();
  },
  async deleteBattery(id) {
    state.batteries = (state.batteries || []).filter((b) => b.id !== id);
    commit();
  },
  async setChecklistQueue(id, queue) {
    state.checklists = state.checklists.map((c) => (c.id === id ? { ...c, queue } : c));
    commit();
  },
  // No FTC Events key in the demo: the same answer the real function gives
  // before one is set up.
  // Team life (demoLife.js), the same answers as the server's functions.
  async claimBingo(req, actor) {
    return life.claimBingo(req, actor);
  },
  async predict(req, actor) {
    return life.predict(req, actor);
  },
  async recap(req, actor) {
    return life.recap(req, actor);
  },
  subscribePredictions(cb) {
    life.tick();
    return listen(() => cb([...(state.predictions || [])]));
  },
  // FTC Events: the team's events this season (action 'events', for
  // Competitions) are samples; the schedule and scouting need the real key.
  async ftcEvents(req) {
    await new Promise((r) => setTimeout(r, 400));
    if (req?.action === 'events') return { events: demoFtcEvents() };
    // A past event's results: a made-up finish saved like the server does.
    if (req?.action === 'past') {
      const result = { name: req.event, rank: { rank: 7, wins: 4, losses: 1, ties: 0, played: 5, of: 24 }, matches: 5, at: Date.now() };
      state.settings = { ...state.settings, pastResults: { ...(state.settings?.pastResults || {}), [req.event]: result } };
      commit();
      return { ok: true, name: req.event, count: 5, added: 5, logged: 5, scored: 5, rank: result.rank };
    }
    return { notSetUp: true };
  },
  // Team stats: made-up seasons for the demo teams, shaped like FTCScout's
  // answers and read by the same code as the real ones.
  subscribeTeamStats(number, cb) {
    return listen(() => cb(demoTeamStats(number)));
  },
  subscribeTeamStatsIndex(season, cb) {
    return listen(() => {
      const teams = {};
      for (const n of DEMO_STATS_TEAMS) {
        const st = demoTeamStats(n);
        if (st) teams[n] = { ...summaryOf(st), syncedAt: st.syncedAt };
      }
      cb({ season, teams, updatedAt: Date.now() - 15 * 60000 });
    });
  },
  async refreshTeamStats(req) {
    await new Promise((r) => setTimeout(r, 700));
    const n = req?.all ? DEMO_STATS_TEAMS.length : (req?.teams || []).length;
    return { ok: true, asked: n, updated: n, fresh: 0, missing: [] };
  },

  // Scouting (the Scout page).
  // The demo event's full schedule: our matches as they are, the rest
  // filled in around them from the demo teams, scores on the played ones.
  subscribeEventMatches(event, cb) {
    return listen(() => cb(event ? demoEventMatches() : null));
  },
  subscribeScoutTeams(cb) {
    return listen(() => cb([...(state.scoutTeams || [])]));
  },
  subscribeScoutEntries(cb) {
    return listen(() => cb([...(state.scoutEntries || [])]));
  },
  subscribeScoutPicks(cb) {
    return listen(() => cb({ ...(state.scoutPicks || {}) }));
  },
  async saveScoutTeam({ number, ...data }, actor) {
    noUndefined({ number, ...data });
    const id = String(number);
    const was = (state.scoutTeams || []).find((t) => t.id === id);
    state.scoutTeams = [...(state.scoutTeams || []).filter((t) => t.id !== id), mergeInto(was, { id, number, ...data, updatedAt: Date.now(), updatedBy: actor.name })];
    commit();
  },
  async deleteScoutTeam(number) {
    state.scoutTeams = (state.scoutTeams || []).filter((t) => t.id !== String(number));
    commit();
  },
  async saveScoutNotes(number, notes, actor) {
    state.scoutTeams = (state.scoutTeams || []).map((t) =>
      t.id === String(number) ? { ...t, notes, notesBy: actor.name, notesAt: Date.now(), updatedAt: Date.now(), updatedBy: actor.name } : t,
    );
    commit();
  },
  async createScoutEntry(entry, actor) {
    noUndefined(entry);
    state.scoutEntries = [...(state.scoutEntries || []), { id: `s${uid()}`, ...entry, createdBy: actor.name, createdByUid: actor.uid || 'demo', createdAt: Date.now() }];
    commit();
  },
  async updateScoutEntry(id, patch, actor) {
    noUndefined(patch);
    state.scoutEntries = (state.scoutEntries || []).map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now(), updatedBy: actor.name } : e));
    commit();
  },
  async deleteScoutEntry(id) {
    state.scoutEntries = (state.scoutEntries || []).filter((e) => e.id !== id);
    commit();
  },
  // Scout 2.0 (4.0): match details and pit scouts, and a partner site's
  // entries (made up here; the real ones come through the scoutFeed function).
  subscribeScoutData(cb) {
    return listen(() => cb(demoClaims([...(state.scoutData || [])])));
  },
  subscribeScoutImports(cb) {
    return listen(() => cb([...(state.scoutImports || [])]));
  },
  async createScoutMatch(entry, detail, actor) {
    const id = `s${uid()}`;
    const at = Date.now();
    const made = noUndefined({ id, ...entry, createdBy: actor.name, createdByUid: actor.uid || 'demo', createdAt: at });
    const doc = noUndefined({ id, kind: 'match', team: entry.team, event: entry.event || '', d: detail, by: actor.name, byUid: actor.uid || 'demo', at });
    state.scoutEntries = [...(state.scoutEntries || []), made];
    state.scoutData = [...(state.scoutData || []), doc];
    commit();
  },
  // (The same as firebaseStore's: the team comes from the patch or prev.)
  async updateScoutMatch(id, patch, detail, prev, actor) {
    noUndefined(patch);
    const doc = noUndefined({ id, kind: 'match', team: patch.team ?? prev?.team, event: prev?.event ?? patch.event ?? '', d: detail, by: prev?.by || actor.name, byUid: prev?.byUid || actor.uid || 'demo', at: prev?.at || Date.now(), updatedAt: Date.now() });
    state.scoutEntries = (state.scoutEntries || []).map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now(), updatedBy: actor.name } : e));
    state.scoutData = [...(state.scoutData || []).filter((x) => x.id !== id), doc];
    commit();
  },
  async deleteScoutMatch(id) {
    state.scoutEntries = (state.scoutEntries || []).filter((e) => e.id !== id);
    state.scoutData = (state.scoutData || []).filter((x) => x.id !== id);
    commit();
  },
  async saveScoutClaim({ team, event, match }, actor) {
    const byUid = actor.uid || 'demo';
    const doc = { id: claimId(byUid), kind: 'claim', team, event: event || '', d: { match, at: Date.now() }, by: actor.name, byUid, at: Date.now() };
    state.scoutData = [...(state.scoutData || []).filter((x) => x.id !== doc.id), doc];
    commit();
  },
  async clearScoutClaim(actor) {
    const id = claimId(actor.uid || 'demo');
    if (!(state.scoutData || []).some((x) => x.id === id)) return;
    state.scoutData = state.scoutData.filter((x) => x.id !== id);
    commit();
  },
  async createScoutPit(id, { team, event, d }, actor) {
    const doc = noUndefined({ id, kind: 'pit', team, event: event || '', d, by: actor.name, byUid: actor.uid || 'demo', at: Date.now() });
    state.scoutData = [...(state.scoutData || []).filter((x) => x.id !== id), doc];
    commit();
  },
  async updateScoutPit(id, patch) {
    const { set = {}, unset = [], add = [], take = [] } = noUndefined(patch);
    const was = (state.scoutData || []).find((x) => x.id === id);
    if (!was) throw Object.assign(new Error('No document to update'), { code: 'not-found' });
    const d = Object.fromEntries(Object.entries({ ...was.d, ...set }).filter(([k]) => !unset.includes(k)));
    const photos = [...(was.d.photos || []), ...add.filter((p) => !(was.d.photos || []).some((q) => q.path === p.path))].filter((p) => !take.some((q) => q.path === p.path));
    const { photos: _, ...rest } = d;
    state.scoutData = state.scoutData.map((x) => (x.id === id ? { ...x, d: { ...rest, ...(photos.length ? { photos } : {}) }, updatedAt: Date.now() } : x));
    commit();
  },
  async getScoutPit(id) {
    return (state.scoutData || []).some((x) => x.id === id);
  },
  async getScoutPits(team) {
    return (state.scoutData || []).filter((x) => x.kind === 'pit' && x.team === team);
  },
  async deleteScoutData(id) {
    state.scoutData = (state.scoutData || []).filter((x) => x.id !== id);
    commit();
  },
  // Tests: localStorage 'demo-upload-lag' (ms) is a slow connection.
  async uploadScoutPhoto({ thumb, width, height }, actor) {
    const lag = Number(localStorage.getItem('demo-upload-lag')) || 0;
    if (lag) await new Promise((r) => setTimeout(r, lag));
    const url = await dataUrl(thumb);
    const id = uid();
    return { id, path: `scout/demo-${id}`, url, thumbUrl: url, width, height, by: actor.name, at: Date.now() };
  },
  // (There's no photo storage here: which ones were deleted is kept for tests.)
  async deleteScoutPhoto(photo) {
    (globalThis.__scoutPhotosDeleted ||= []).push(photo.path || photo.url);
  },
  // The owner's partner keys. Like the server: the key is shown once and
  // only a short hint of it is kept.
  // The same as functions/scoutFeed.js scoutPartnerActions: 'sharing' for
  // everyone (who reads our scouting, names only), the rest the owner only.
  async scoutPartners(action, data = {}, actor = {}) {
    const keys = state.scoutKeys || [];
    if (action === 'sharing') return sharingSummary(keys);
    if (actor.name !== REQUESTS_TO || !actor.admin) throw Object.assign(new Error('Only the owner can make partner keys.'), { code: 'permission-denied' });
    const row = (k) => ({ lastReadAt: 0, reads: 0, sent: 0, ...k, ...readSettings(k) });
    if (action === 'list') return { keys: keys.map(row).sort((a, b) => b.createdAt - a.createdAt) };
    if (action === 'share') {
      const k = keys.find((x) => x.id === data.id && !x.revoked);
      if (!k) throw new Error('That key isn’t there any more.');
      const next = shareChange(k, { canRead: data.canRead, share: data.share });
      if (next.error) throw new Error(next.error);
      state.scoutKeys = keys.map((x) => (x === k ? { ...x, canRead: next.canRead, share: next.share } : x));
      commit();
      return { ok: true, key: row({ ...k, ...next }) };
    }
    if (action === 'make') {
      const name = cleanPartnerName(data.name);
      if (!name || !partnerIdOf(name)) throw new Error('Name the partner app first.');
      if (keys.filter((k) => !k.revoked).length >= 10) throw new Error('There are already 10 keys. Revoke one first.');
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const key = `htk_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
      const id = uid() + uid();
      state.scoutKeys = [...keys, { id, name, partnerId: partnerIdOf(name), hint: key.slice(0, 8), createdAt: Date.now(), createdBy: actor.name, lastUsedAt: 0, received: 0, revoked: false, revokedAt: 0 }];
      commit();
      return { key, id };
    }
    if (action === 'revoke') {
      state.scoutKeys = keys.map((k) => (k.id === data.id ? { ...k, revoked: true, revokedAt: Date.now() } : k));
      commit();
      return { ok: true };
    }
    throw new Error('Unknown action.');
  },
  async saveScoutPicks(patch, actor) {
    state.scoutPicks = mergeInto(state.scoutPicks, { ...patch, updatedAt: Date.now(), updatedBy: actor.name });
    commit();
  },

  // Chat: messages kept per conversation (channel id or 'dm:<id>'); photos
  // stored as small data URLs.
  subscribeChannel(conv, count, cb) {
    return listen(() => cb([...((state.chat || {})[conv] || [])].sort((a, b) => a.at - b.at).slice(-count)));
  },
  subscribeNewest(conv, cb) {
    return demoStore.subscribeChannel(conv, 1, (msgs) => cb(msgs[0] || null));
  },
  async loadOlderMessages(conv, beforeAt, count) {
    await demoLag();
    return [...((state.chat || {})[conv] || [])]
      .filter((m) => m.at < beforeAt)
      .sort((a, b) => a.at - b.at)
      .slice(-count);
  },
  subscribeSince(conv, at, cb) {
    return listen(() => cb([...((state.chat || {})[conv] || [])].filter((m) => m.at >= at).sort((a, b) => a.at - b.at)));
  },
  subscribeMessage(conv, id, cb) {
    return listen(() => cb(((state.chat || {})[conv] || []).find((m) => m.id === id) || null));
  },
  async recentMessages(conv, count) {
    return [...((state.chat || {})[conv] || [])].sort((a, b) => b.at - a.at).slice(0, count);
  },
  async sendMessage(conv, data, actor, photoFiles) {
    // Like the rules (3.2): the app's own coin cards only in #arcade.
    if (conv !== ARCADE && ['give', 'balance', 'leaderboard'].includes(data?.cmd?.name)) throw Object.assign(new Error('Coins and games are in #arcade'), { code: 'permission-denied' });
    let photo = null;
    if (photoFiles) {
      const url = await dataUrl(photoFiles.thumb);
      photo = { id: uid(), url, thumbUrl: url, width: photoFiles.width, height: photoFiles.height };
    }
    const m = {
      id: uid(),
      text: '',
      mentions: [],
      taskIds: [],
      replyTo: null,
      reactions: {},
      ...data,
      photo,
      by: actor.name,
      byUid: actor.uid,
      at: Date.now(),
    };
    // Pretend the server found a preview for the first link.
    const link = /https?:\/\/[^\s<>()]+/.exec(m.text || '')?.[0];
    if (link) m.preview = demoPreview(link);
    state.chat = { ...(state.chat || {}), [conv]: [...((state.chat || {})[conv] || []), m] };
    if (conv.startsWith('dm:'))
      state.dms = state.dms.map((d) =>
        `dm:${d.id}` === conv ? { ...d, lastAt: m.at, lastBy: actor.name, lastText: m.text || 'Photo' } : d,
      );
    commit();
  },
  async uploadChatGif(conv, file) {
    if (file.size > 1.5e6) throw new Error('Demo mode only keeps GIFs under 1.5 MB.');
    return { url: await dataUrl(file) };
  },
  async editMessage(conv, id, patch) {
    updateMsg(conv, id, (m) => ({ ...m, ...patch, editedAt: Date.now() }));
  },
  async deleteMessages(conv, msgs, hard) {
    if (!hard) {
      for (const m of msgs) if (!m.deleted) await this.deleteMessage(conv, m);
      return;
    }
    const gone = new Set(msgs.map((m) => m.id));
    state.chat = { ...state.chat, [conv]: ((state.chat || {})[conv] || []).filter((m) => !gone.has(m.id)) };
    commit();
  },
  async deleteMessage(conv, msg) {
    updateMsg(conv, msg.id, (m) => ({
      ...m,
      deleted: true,
      text: '',
      photo: null,
      gif: null,
      poll: null,
      preview: null,
      taskIds: [],
      mentions: [],
      reactions: {},
      votes: {},
      supers: {},
      sticker: null,
      files: [],
      pinned: false,
    }));
  },
  async react(conv, id, emoji, actor, on) {
    updateMsg(conv, id, (m) => {
      const who = { ...((m.reactions || {})[emoji] || {}) };
      if (on) who[actor.uid] = actor.name;
      else delete who[actor.uid];
      return { ...m, reactions: { ...m.reactions, [emoji]: who } };
    });
  },
  async superReact(conv, id, emoji, actor, on) {
    updateMsg(conv, id, (m) => {
      const who = { ...((m.supers || {})[emoji] || {}) };
      if (on) who[actor.uid] = actor.name;
      else delete who[actor.uid];
      return { ...m, supers: { ...m.supers, [emoji]: who } };
    });
  },
  // Demo files stay in this browser only (an object URL).
  async uploadChatFile(conv, file, onProgress) {
    onProgress?.(1);
    return { name: file.name, size: file.size, type: file.type || '', url: URL.createObjectURL(file), path: '' };
  },
  async removeReaction(conv, id, emoji) {
    updateMsg(conv, id, (m) => {
      const reactions = { ...m.reactions };
      delete reactions[emoji];
      return { ...m, reactions };
    });
  },
  async removeSuperReaction(conv, id, emoji) {
    updateMsg(conv, id, (m) => {
      const supers = { ...m.supers };
      delete supers[emoji];
      return { ...m, supers };
    });
  },
  async vote(conv, msg, optionId, actor, on, rename) {
    const me = personId(actor.name);
    const cur = findMsg(conv, msg.id) || msg;
    if (cur.poll.closed) throw new Error('This poll has ended.');
    if (on && usesVoteButton(cur.poll)) return this.votePicks(conv, msg, [...myPicks(cur, actor.name, rename), optionId], actor, rename);
    if (on && cur.poll.selfVote === false && !checkPicks({ ...cur.poll, pick: { mode: 'any' }, multi: true }, [optionId], actor.name, rename).ok)
      throw new Error('You can’t vote for yourself here.');
    updateMsg(conv, msg.id, (m) => {
      const votes = Object.fromEntries(Object.entries(m.votes || {}).map(([k, v]) => [k, { ...v }]));
      if (on && !m.poll.multi) for (const k of Object.keys(votes)) delete votes[k][me];
      votes[optionId] = votes[optionId] || {};
      if (on) votes[optionId][me] = actor.name;
      else delete votes[optionId][me];
      return { ...m, votes };
    });
  },
  // A person's whole vote at once; the picks have to follow the poll's rule.
  async votePicks(conv, msg, ids, actor, rename, text) {
    const me = personId(actor.name);
    const cur = findMsg(conv, msg.id) || msg;
    const written = text !== undefined ? !!text : !!cur.votes?.text?.[me]?.text;
    const check = checkPicks(cur.poll, ids, actor.name, rename, { written });
    if (!check.ok) throw new Error(check.why);
    updateMsg(conv, msg.id, (m) => {
      const votes = Object.fromEntries(Object.entries(m.votes || {}).map(([k, v]) => [k, { ...v }]));
      for (const o of m.poll.options) {
        votes[o.id] = votes[o.id] || {};
        if (check.ids.includes(o.id)) votes[o.id][me] = actor.name;
        else delete votes[o.id][me];
      }
      if (text !== undefined) {
        if (text) votes.text = { ...(votes.text || {}), [me]: { name: actor.name, text, at: Date.now() } };
        else if (votes.text) delete votes.text[me];
      }
      return { ...m, votes };
    });
  },
  // A written-answer poll: votes.text[person] = { name, text, at } (empty text removes it).
  async answerPoll(conv, msg, text, actor) {
    const me = personId(actor.name);
    updateMsg(conv, msg.id, (m) => {
      const answers = { ...(m.votes?.text || {}) };
      if (text) answers[me] = { name: actor.name, text, at: Date.now() };
      else delete answers[me];
      return { ...m, votes: { ...(m.votes || {}), text: answers } };
    });
  },
  async pin(conv, id, on, actor) {
    updateMsg(conv, id, (m) => ({ ...m, pinned: on, pinnedBy: on ? actor.name : '', pinnedAt: on ? Date.now() : 0 }));
  },
  subscribePins(conv, cb) {
    return listen(() => cb(((state.chat || {})[conv] || []).filter((m) => m.pinned)));
  },
  async hidePreview(conv, id, preview = false) {
    updateMsg(conv, id, (m) => ({ ...m, preview }));
  },

  subscribeChannels(cb) {
    return listen(() => cb([...(state.channels || [])]));
  },
  async saveChannel(id, data) {
    const rest = (state.channels || []).filter((c) => c.id !== id);
    const prev = (state.channels || []).find((c) => c.id === id) || {};
    state.channels = [...rest, mergeInto(prev, { ...data, id })];
    commit();
  },

  // Channel requests, like functions/channels.js (same checks from shared/channels.js).
  subscribeChannelRequests(actor, all, cb) {
    return listen(() => cb((state.channelRequests || []).filter((r) => all || r.by === actor.name).sort((a, b) => a.at - b.at)));
  },
  subscribePrivateChannels(actor, all, cb) {
    return listen(() => cb((state.privateChannels || []).filter((c) => all || (c.members || []).includes(actor.name))));
  },
  async savePrivateChannel(id, data, actor) {
    state.privateChannels = (state.privateChannels || []).map((c) => (c.id === id ? { ...c, ...data, updatedAt: Date.now(), updatedBy: actor.name } : c));
    commit();
  },
  async requestChannel(data, actor) {
    const mine = (state.channelRequests || []).filter((r) => r.by === actor.name);
    const limit = chan.limitError(mine, Date.now(), teamDay);
    if (limit) throw new Error(limit);
    const checked = chan.checkRequest(data, {
      me: actor.name,
      known: demoNames(),
      taken: chan.takenNames({ channels: state.channels || [], privates: state.privateChannels || [], requests: state.channelRequests || [] }),
    });
    if (checked.error) throw new Error(checked.error);
    const id = `cr-${uid()}`;
    const at = Date.now();
    state.channelRequests = [
      ...(state.channelRequests || []),
      { id, ...checked.value, by: actor.name, byUid: actor.uid || 'demo', at, status: 'pending', decidedBy: '', decidedAt: null, note: '', channelId: '' },
    ];
    // Team management's bell.
    state.inbox = [
      { id: uid(), type: 'channelRequest', title: `${actor.name.split(' ')[0]} asked for #${checked.value.name}`, body: checked.value.purpose, open: 'channels:requests', at, read: false, to: REQUESTS_TO },
      ...(state.inbox || []),
    ];
    commit();
    return { ok: true, id };
  },
  async cancelChannelRequest(id, actor) {
    const r = (state.channelRequests || []).find((x) => x.id === id);
    if (!r || r.by !== actor.name) throw new Error('That isn’t your request.');
    if (r.status !== 'pending') throw new Error(`It was already ${r.status}.`);
    state.channelRequests = state.channelRequests.map((x) => (x.id === id ? { ...x, status: 'cancelled', decidedBy: actor.name, decidedAt: Date.now() } : x));
    commit();
    return { ok: true };
  },
  // decision: { approve: true, name?, kind?, invitees? } or { decline: true, note? }
  async decideChannelRequest(id, decision, actor) {
    if (!actor.admin) throw new Error('Only team management decides.');
    const r = (state.channelRequests || []).find((x) => x.id === id);
    if (!r) throw new Error('That request is gone.');
    if (r.status !== 'pending') throw new Error(`It was already ${r.status}.`);
    const now = Date.now();
    const tell = (title, body, open) => {
      state.inbox = [{ id: uid(), type: 'channelRequest', title, body, open, at: now, read: false, to: r.by }, ...(state.inbox || [])];
    };
    if (decision.decline) {
      const note = chan.cleanNote(decision.note);
      state.channelRequests = state.channelRequests.map((x) => (x.id === id ? { ...x, status: 'declined', decidedBy: actor.name, decidedAt: now, note } : x));
      tell(`Your channel request for #${r.name} was declined`, note ? `${actor.name.split(' ')[0]}: ${note}` : 'Ask team management if you want to know more.', '');
      commit();
      return { ok: true };
    }
    const chans = state.channels || [];
    const privs = state.privateChannels || [];
    const checked = chan.checkRequest(
      { name: decision.name ?? r.name, purpose: r.purpose, kind: decision.kind ?? r.kind, invitees: decision.invitees ?? r.invitees },
      { me: r.by, known: demoNames(), taken: chan.takenNames({ channels: chans, privates: privs }) },
    );
    if (checked.error) throw new Error(checked.error);
    const v = checked.value;
    const cid = chan.freeId(v.name, chan.usedIds({ channels: chans, privates: privs }));
    const members = [r.by, ...v.invitees];
    const order = Math.max(20, ...[...chans, ...privs].map((c) => (typeof c.order === 'number' ? c.order : 0))) + 1;
    const channel = { id: cid, name: v.name, topic: v.purpose, subteam: '', order, deleted: false, createdBy: r.by, requestId: id, updatedAt: now, updatedBy: actor.name };
    if (v.kind === 'private') state.privateChannels = [...privs, { ...channel, members }];
    else state.channels = [...chans, channel];
    state.chat = {
      ...(state.chat || {}),
      [cid]: [
        {
          id: uid(), text: chan.createdText(r.by, v.purpose, v.kind, members.length), by: 'Trotbot', byUid: 'trotbot', bot: true, at: now,
          mentions: [], taskIds: [], replyTo: null, reactions: {}, photo: null,
        },
      ],
    };
    state.channelRequests = state.channelRequests.map((x) =>
      x.id === id ? { ...x, status: 'approved', name: v.name, kind: v.kind, invitees: v.invitees, decidedBy: actor.name, decidedAt: now, note: '', channelId: cid } : x,
    );
    tell(`Your channel #${v.name} was approved`, v.kind === 'private' ? 'It’s private: only the people you invited can see it.' : 'It’s ready in your channel list.', `chat:${cid}`);
    commit();
    return { ok: true, channelId: cid };
  },

  subscribeDms(actor, all, cb) {
    return listen(() => cb((state.dms || []).filter((d) => all || d.people.includes(actor.name))));
  },
  async openDm(people, actor, name = '') {
    const sorted = [...new Set(people)].sort();
    const id = sorted.length === 2 ? sorted.map(personId).join('--') : uid();
    if (!(state.dms || []).some((d) => d.id === id)) {
      state.dms = [
        ...(state.dms || []),
        { id, people: sorted, name, createdBy: actor.name, createdAt: Date.now(), lastAt: Date.now(), lastBy: '', lastText: '' },
      ];
      commit();
    }
    return `dm:${id}`;
  },
  async renameDm(id, name) {
    state.dms = state.dms.map((d) => (d.id === id ? { ...d, name } : d));
    commit();
  },

  subscribeProfiles(cb) {
    return listen(() => cb([...(state.profiles || [])]));
  },
  // Display names (3.12): the same checks as functions/names.js, on the demo's own docs.
  subscribeDisplayNames(cb) {
    return listen(() => cb([...(state.displayNames || [])]));
  },
  async displayName(req = {}, actor) {
    const me = actor.name;
    const target = req.action === 'clear' && req.person ? demoNames().find((n) => sameName(n, cleanName(String(req.person)))) || cleanName(String(req.person)) : me;
    const docs = state.displayNames || [];
    const had = docs.find((d) => d.name === target) || null;
    const r = displayChange(req.action, req, { me, target, admin: !!actor.admin, doc: had, others: demoNames(), now: Date.now() });
    if (r.note) return r;
    if (r.doc) state.displayNames = [...docs.filter((d) => d.name !== target), { id: personId(target), ...r.doc }];
    commit();
    return { ok: true, display: r.doc ? r.doc.display : had?.display || '', changed: !r.same };
  },
  async saveProfile(name, patch) {
    const id = personId(name);
    const prev = (state.profiles || []).find((p) => p.id === id) || {};
    const merged = mergeInto(prev, { ...patch, id, name, updatedAt: Date.now() });
    state.profiles = [...(state.profiles || []).filter((p) => p.id !== id), merged];
    commit();
  },
  async uploadAvatar(name, blob) {
    const photo = { url: await dataUrl(blob), path: '' };
    await this.saveProfile(name, { photo });
    return photo;
  },
  async uploadAdImage(name, blob) {
    return dataUrl(blob);
  },
  async uploadBanner(name, blob) {
    await this.saveProfile(name, { banner: { url: await dataUrl(blob), path: '' } });
  },
  async uploadEffectImage(name, file) {
    return { url: await dataUrl(file), path: '' };
  },
  async removeBanner(name) {
    await this.saveProfile(name, { banner: null });
  },
  async removeAvatar(name) {
    await this.saveProfile(name, { photo: null });
  },
  async deleteProfileFile() {},

  // A few teammates look online, and one is "typing" in #general.
  subscribePresence(cb) {
    return listen(() => {
      const now = Date.now();
      cb([
        ...(state.presence || []),
        { id: 'p-dan', name: 'Daniel Reyes', at: now },
        { id: 'p-leonard', name: 'Leonard Brandt', at: now, typing: 'general', typingAt: now + 3600000 },
        { id: 'p-grace', name: 'Grace Molina', at: now - 60000 },
      ]);
    });
  },
  async setPresence(actor, patch) {
    state.presence = [...(state.presence || []).filter((p) => p.id !== actor.uid), { id: actor.uid, name: actor.name, ...patch }];
    // Presence isn't saved, so skip localStorage and just notify.
    for (const fn of listeners) fn();
  },

  subscribeStickers(cb) {
    return listen(() => cb([...(state.stickers || [])]));
  },
  async addSticker(name, file, actor) {
    if (file.size > 400000) throw new Error('Demo mode only keeps stickers under 400 KB.');
    state.stickers = [...(state.stickers || []), { id: uid(), name, url: await dataUrl(file), path: '', by: actor.name, at: Date.now() }];
    commit();
  },
  async deleteSticker(s) {
    state.stickers = (state.stickers || []).filter((x) => x.id !== s.id);
    commit();
  },

  // The lab log. The real app's onLabLog function makes #lab-log's day post;
  // the demo does it here.
  subscribeLabLogs(sinceDay, cb) {
    return listen(() => cb((state.labLogs || []).filter((l) => l.day >= sinceDay), !isOnline()));
  },
  // Older logs, a window at a time (the Lab log page pages them in, like the real store).
  async loadLabLogs(from, to) {
    const logs = (state.labLogs || []).filter((l) => l.day >= from && l.day < to).map((l) => ({ ...l }));
    return isOnline() ? logs : Object.assign(logs, { partial: true });
  },
  async saveLabLog(id, log, actor) {
    const prev = (state.labLogs || []).find((l) => l.id === id) || {};
    const merged = mergeInto(prev, { ...log, id, updatedAt: Date.now(), updatedBy: actor.name });
    state.labLogs = [...(state.labLogs || []).filter((l) => l.id !== id), merged];
    const msgId = `labday-${merged.day}`;
    const list = (state.chat || {})['lab-log'] || [];
    const people = [...new Set(state.labLogs.filter((l) => l.day === merged.day).map((l) => l.person))];
    const day = list.find((m) => m.id === msgId);
    const post = {
      id: msgId,
      text: `🧪 Lab log: ${people.join(', ')}`,
      by: 'Trotbot',
      byUid: 'trotbot',
      bot: true,
      at: day?.at || Date.now(),
      cmd: { name: 'labday', day: merged.day, people },
      mentions: [],
      taskIds: [],
      replyTo: null,
      reactions: day?.reactions || {},
    };
    state.chat = { ...(state.chat || {}), 'lab-log': day ? list.map((m) => (m.id === msgId ? { ...m, ...post } : m)) : [...list, post] };
    commit();
  },
  async uploadLabPhoto(prepared) {
    const toUrl = (blob) =>
      new Promise((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.readAsDataURL(blob);
      });
    // Just the small one: the demo lives in this browser's storage, which is small.
    const thumb = await toUrl(prepared.thumb);
    return { url: thumb, thumbUrl: thumb, path: '', width: prepared.width, height: prepared.height };
  },
  // Voice notes are kept as data URLs (30 s of speech is small).
  async uploadLabVoice(blob, ms) {
    const url = await dataUrl(blob);
    return { url, path: '', type: (blob.type || 'audio/mp4').split(';')[0], ms: Math.round(ms) };
  },
  async deleteLabVoice() {},
  subscribeLabChips(cb) {
    return listen(() => cb({ ...(state.labChips || {}) }));
  },
  async bumpLabChips(ids) {
    if (!ids.length) return;
    const counts = { ...(state.labChips || {}) };
    for (const id of ids) counts[id] = (counts[id] || 0) + 1;
    state.labChips = counts;
    commit();
  },
  async getLabTouches(day, name) {
    return (state.labTouches || {})[`${day}_${personId(name)}`] || [];
  },
  async addLabTouch(day, name, taskId) {
    const key = `${day}_${personId(name)}`;
    const all = state.labTouches || {};
    if ((all[key] || []).includes(taskId)) return;
    // Only today's are useful; drop older days.
    state.labTouches = Object.fromEntries([...Object.entries(all).filter(([k]) => k.startsWith(day)), [key, [...(all[key] || []), taskId]]]);
    commit();
  },
  async addCityVisit(day, name) {
    const key = `${day}_${personId(name)}`;
    if ((state.cityVisits || {})[key]) return;
    state.cityVisits = { ...(state.cityVisits || {}), [key]: { day, person: name, at: Date.now() } };
    commit();
  },
  subscribeShifts(cb) {
    demoAutoShifts();
    return listen(() => cb([...(state.shifts || [])]));
  },
  async labLocation(req, actor) {
    return demoLabLocation(req || {}, actor);
  },
  subscribeShiftLoc(shiftId, cb) {
    return listen(() => cb((state.shiftLocs || {})[shiftId] || null));
  },
  subscribeShiftLocs(cb) {
    return listen(() => cb(Object.values(state.shiftLocs || {})));
  },
  async startShifts(people, start, extra, actor) {
    const add = people.map((person) => ({
      id: uid(),
      person,
      start,
      end: null,
      note: '',
      subteam: '',
      taskIds: [],
      ...extra,
      createdBy: actor.name,
    }));
    state.shifts = [...(state.shifts || []), ...add];
    commit();
  },
  async updateShift(id, patch, actor) {
    const was = (state.shifts || []).find((s) => s.id === id);
    state.shifts = (state.shifts || []).map((s) => (s.id === id ? { ...s, ...patch, updatedBy: actor.name } : s));
    if (was && was.end == null && patch.end != null) life.shiftEnded(was.person);
    commit();
  },
  async deleteShift(id) {
    state.shifts = (state.shifts || []).filter((s) => s.id !== id);
    commit();
  },
  // Changes to finished shifts, written down like the real store does
  // (firebaseStore.js): who, when, the times before and after.
  subscribeShiftEdits(cb) {
    return listen(() => cb([...(state.shiftEdits || [])].sort((a, b) => b.at - a.at)));
  },
  async editShift(shift, patch, kind, actor, requestId) {
    const n = (shift.editCount || 0) + 1;
    const at = Date.now();
    state.shifts = (state.shifts || []).map((s) =>
      s.id === shift.id ? { ...s, ...patch, editCount: n, editedAt: at, editedBy: actor.name, updatedBy: actor.name } : s,
    );
    addShiftEdit(shift, kind, { start: patch.start ?? shift.start, end: patch.end ?? shift.end }, actor, at, requestId);
    commit();
  },
  async removeShift(shift, actor) {
    state.shifts = (state.shifts || []).filter((s) => s.id !== shift.id);
    addShiftEdit(shift, 'delete', null, actor, Date.now());
    commit();
  },
  async addShift(data, actor) {
    const id = uid();
    const at = Date.now();
    state.shifts = [...(state.shifts || []), { id, note: '', subteam: '', taskIds: [], ...data, createdBy: actor.name, at }];
    addShiftEdit({ id, person: data.person }, 'add', { start: data.start, end: data.end }, actor, at);
    commit();
  },
  subscribeShiftRequests(cb) {
    return listen(() => cb([...(state.shiftRequests || [])]));
  },
  async requestShift(req, actor) {
    state.shiftRequests = [...(state.shiftRequests || []), { id: uid(), ...req, status: 'pending', by: actor.name, at: Date.now() }];
    commit();
  },
  async cancelShiftRequest(id) {
    state.shiftRequests = (state.shiftRequests || []).filter((r) => r.id !== id);
    commit();
  },
  async decideShiftRequest(req, approve, shift, actor) {
    const at = Date.now();
    state.shiftRequests = (state.shiftRequests || []).map((r) =>
      r.id === req.id ? { ...r, status: approve ? 'approved' : 'declined', decidedBy: actor.name, decidedAt: at } : r,
    );
    if (approve) {
      const span = { start: req.start, end: req.end };
      if (req.kind === 'extend' && shift) {
        state.shifts = (state.shifts || []).map((s) =>
          s.id === shift.id
            ? { ...s, ...span, editCount: (s.editCount || 0) + 1, editedAt: at, editedBy: actor.name, updatedBy: actor.name }
            : s,
        );
        addShiftEdit(shift, 'approve', span, actor, at, req.id);
      } else {
        const id = uid();
        const details = { note: req.note || '', subteam: req.subteam || '', taskIds: req.taskIds || [] };
        state.shifts = [...(state.shifts || []), { id, person: req.person, ...span, ...details, createdBy: actor.name, at }];
        addShiftEdit({ id, person: req.person }, 'approve', span, actor, at, req.id);
      }
    }
    commit();
  },
  subscribeCheckins(cb) {
    demoScheduledCheckin();
    return listen(() => cb([...(state.checkins || [])]));
  },
  // Undo for "Not today": the check-in put back as it was.
  async restoreCheckin(c) {
    state.checkins = [...(state.checkins || []).filter((x) => x.id !== c.id), c];
    commit();
  },
  async addCheckin(data, actor) {
    state.checkins = [...(state.checkins || []), { id: uid(), ...data, answers: {}, by: actor.name, at: Date.now() }];
    commit();
  },
  async answerCheckin(id, name, answer) {
    state.checkins = (state.checkins || []).map((c) =>
      c.id === id ? { ...c, answers: { ...c.answers, [name]: { ...answer, at: Date.now() } } } : c,
    );
    commit();
    demoAutoShifts();
  },
  async deleteCheckin(id) {
    state.checkins = (state.checkins || []).filter((c) => c.id !== id);
    commit();
  },
  async setCheckinOff(id, slot, reason) {
    state.checkins = (state.checkins || []).map((c) => {
      if (c.id !== id) return c;
      const { [slot]: _gone, ...off } = c.off || {};
      return { ...c, off: reason == null ? off : { ...off, [slot]: reason } };
    });
    commit();
  },
  subscribeShiftPlans(cb) {
    return listen(() => cb([...(state.shiftPlans || [])]));
  },
  async addShiftPlans(plans, actor) {
    state.shiftPlans = [...(state.shiftPlans || []), ...plans.map((p) => ({ id: uid(), ...p, people: {}, createdBy: actor.name }))];
    commit();
  },
  async updateShiftPlan(id, patch) {
    state.shiftPlans = (state.shiftPlans || []).map((p) => (p.id === id ? { ...p, ...patch } : p));
    commit();
  },
  async rsvpShiftPlan(id, name, answer, oldKeys = []) {
    state.shiftPlans = (state.shiftPlans || []).map((p) => {
      if (p.id !== id) return p;
      const people = { ...p.people };
      for (const k of oldKeys) delete people[k];
      if (answer) people[name] = answer;
      else delete people[name];
      return { ...p, people };
    });
    commit();
  },
  async deleteShiftPlans(ids) {
    state.shiftPlans = (state.shiftPlans || []).filter((p) => !ids.includes(p.id));
    commit();
  },

  subscribeRequests(cb) {
    return listen(() => cb([...(state.requests || [])].sort((a, b) => b.at - a.at)));
  },
  async addRequest(text, actor, kind = '', extra = null) {
    const r = { id: uid(), text, by: actor.name, at: Date.now(), status: 'new', votes: {}, ...(kind ? { kind } : {}), ...(extra || {}) };
    state.requests = [r, ...(state.requests || [])];
    // What the Cloud Function does: let REQUESTS_TO know (not about their own).
    if (actor.name !== REQUESTS_TO)
      state.inbox = [
        {
          id: uid(),
          type: 'request',
          title: newRequestTitle(actor.name.split(' ')[0], r, demoV4For(REQUESTS_TO)),
          body: text,
          open: `requests:${r.id}`,
          at: r.at,
          read: false,
        },
        ...(state.inbox || []),
      ];
    commit();
    // The new id, like the real store (/request's card links to it).
    return r.id;
  },
  async updateRequest(id, patch, actor) {
    state.requests = (state.requests || []).map((r) =>
      r.id === id ? { ...r, ...patch, updatedBy: actor.name, updatedAt: Date.now() } : r,
    );
    commit();
  },
  async voteRequest(id, name, vote) {
    state.requests = (state.requests || []).map((r) => {
      if (r.id !== id) return r;
      const votes = { ...r.votes };
      const downvotes = { ...r.downvotes };
      delete votes[name];
      delete downvotes[name];
      if (vote === 'up') votes[name] = true;
      if (vote === 'down') downvotes[name] = true;
      return { ...r, votes, downvotes };
    });
    commit();
  },
  async deleteRequest(id) {
    state.requests = (state.requests || []).filter((r) => r.id !== id);
    commit();
  },

  subscribeEmoji(cb) {
    return listen(() => cb([...(state.emoji || [])]));
  },
  async addEmoji(name, file, actor) {
    if (file.size > 300000) throw new Error('Demo mode only keeps emoji under 300 KB.');
    state.emoji = [
      ...(state.emoji || []).filter((e) => e.id !== name),
      { id: name, name, url: await dataUrl(file), path: '', by: actor.name, at: Date.now() },
    ];
    commit();
  },
  async deleteEmoji(e) {
    state.emoji = (state.emoji || []).filter((x) => x.id !== e.id);
    commit();
  },

  // Robot: uploaded files stay in memory only (they disappear on reload).
  subscribeRobot(cb) {
    return listen(() => {
      const r = state.robot || { versions: [], pins: [], layouts: [] };
      cb({
        versions: r.versions.filter((v) => v.sample || v.url || demoFiles.has(v.id)).map((v) => ({ ...v, url: demoFiles.get(v.id) || v.url })),
        pins: [...r.pins],
        layouts: [...r.layouts],
      });
    });
  },
  async uploadRobotVersion(file, meta, actor, onProgress, signal) {
    const id = uid();
    const lag = Number(localStorage.getItem('demo-upload-lag')) || 0;
    if (lag) await new Promise((r) => setTimeout(r, lag));
    if (signal?.aborted) throw new Error('stopped');
    demoFiles.set(id, URL.createObjectURL(file));
    onProgress?.(1);
    state.robot.versions = [...state.robot.versions, { id, ...meta, size: file.size, by: actor.name, byUid: actor.uid, at: Date.now() }];
    commit();
  },
  async deleteRobotVersion(version) {
    state.robot.versions = state.robot.versions.filter((v) => v.id !== version.id);
    state.robot.pins = state.robot.pins.filter((p) => p.versionId !== version.id);
    state.robot.layouts = state.robot.layouts.filter((l) => l.versionId !== version.id);
    commit();
  },
  async createRobotPin(data, actor, id = '') {
    state.robot.pins = [
      ...state.robot.pins,
      { id: id || uid(), resolved: false, taskId: '', partId: '', ...data, by: actor.name, byUid: actor.uid, at: Date.now() },
    ];
    commit();
  },
  async updateRobotPin(id, patch) {
    if (!state.robot.pins.some((p) => p.id === id)) throw Object.assign(new Error('No document to update'), { code: 'not-found' });
    state.robot.pins = state.robot.pins.map((p) => (p.id === id ? { ...p, ...patch } : p));
    commit();
  },
  async deleteRobotPin(id) {
    state.robot.pins = state.robot.pins.filter((p) => p.id !== id);
    commit();
  },
  async putBackRobotPin(pin) {
    state.robot.pins = [...state.robot.pins.filter((p) => p.id !== pin.id), pin];
    commit();
  },
  async putBackRobotLayout(layout) {
    state.robot.layouts = [...state.robot.layouts.filter((l) => l.id !== layout.id), layout];
    commit();
  },
  async saveRobotLayout(data, actor) {
    state.robot.layouts = [...state.robot.layouts, { id: uid(), ...data, by: actor.name, byUid: actor.uid, at: Date.now() }];
    commit();
  },
  async deleteRobotLayout(id) {
    state.robot.layouts = state.robot.layouts.filter((l) => l.id !== id);
    commit();
  },
};
