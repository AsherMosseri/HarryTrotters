// Demo mode's Lab log page (4.0): weeks of logs from the made-up team (with
// photos, a voice note, blockers), comments and reactions, shifts nobody
// logged (missing logs), and the page's server calls the way
// functions/labLogTools.js does them. Made-up people and pictures only.
import { personId } from './diff.js';
import { dayOf, logFields, taskArea } from '../labLog.js';
import { teamDay } from '../../functions/shared/coins.js';
import { addDay } from '../../functions/shared/streaks.js';
import { LAB_CONV, LAB_LOG_START, MIN_SHIFT, MISSING_DAYS, entryMsgId, isDay, logLink, nudgeLine, validLogId } from '../../functions/shared/labPage.js';
import { SOON } from '../../functions/shared/v4.js';

const H = 3600000;
const DAY = 86400000;

// A simple drawn "photo" (no real pictures in the demo).
function photo(hue, kind) {
  const shapes = {
    robot: `<rect x="190" y="170" width="260" height="150" rx="18" fill="hsl(${hue} 30% 32%)"/><rect x="220" y="120" width="200" height="70" rx="12" fill="hsl(${hue} 40% 55%)"/><circle cx="240" cy="330" r="34" fill="#222"/><circle cx="400" cy="330" r="34" fill="#222"/><rect x="430" y="150" width="120" height="22" rx="8" fill="hsl(${(hue + 40) % 360} 60% 55%)"/>`,
    cad: `<g fill="none" stroke="hsl(${hue} 70% 70%)" stroke-width="6"><rect x="170" y="120" width="300" height="220" rx="10"/><circle cx="320" cy="230" r="70"/><path d="M170 230h300M320 120v220"/></g>`,
    wires: `<g fill="none" stroke-width="10" stroke-linecap="round"><path d="M120 300C220 120 300 380 420 180" stroke="hsl(${hue} 80% 60%)"/><path d="M140 340C260 200 340 400 500 220" stroke="hsl(${(hue + 120) % 360} 70% 60%)"/><path d="M160 380C280 260 360 420 520 280" stroke="#e5e7eb"/></g><rect x="420" y="140" width="120" height="90" rx="10" fill="hsl(${hue} 20% 25%)"/>`,
    team: `<g fill="hsl(${hue} 45% 60%)"><circle cx="220" cy="190" r="44"/><circle cx="320" cy="170" r="48"/><circle cx="420" cy="190" r="44"/><rect x="170" y="240" width="300" height="140" rx="60"/></g>`,
  }[kind];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 35% 22%)"/><stop offset="1" stop-color="hsl(${(hue + 30) % 360} 40% 12%)"/></linearGradient></defs><rect width="640" height="480" fill="url(#g)"/>${shapes}</svg>`;
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  return { url, thumbUrl: url, path: '', width: 640, height: 480 };
}

// A one-second quiet voice note (a tiny WAV), so the player has something to play.
function quietVoice() {
  const rate = 8000;
  const n = rate;
  const buf = new Uint8Array(44 + n);
  const dv = new DataView(buf.buffer);
  const str = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  dv.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true);
  dv.setUint32(28, rate, true);
  dv.setUint16(32, 1, true);
  dv.setUint16(34, 8, true);
  str(36, 'data');
  dv.setUint32(40, n, true);
  buf.fill(128, 44);
  let bin = '';
  for (const b of buf) bin += String.fromCharCode(b);
  return { url: `data:audio/wav;base64,${btoa(bin)}`, path: '', type: 'audio/wav', ms: 12000 };
}

// [person, days ago, hours, areas, tasks [[title, outcome, blocker?]], note, chips, photos [[hue, kind]], with, voice]
const LOGS = [
  ['Emma Novak', 4, 2, ['coding'], [['Fix drivetrain drift in TeleOp', 'progress']], 'Added a heading lock to TeleOp. Drift is about half what it was.', ['coding-teleop'], [], ['Asher Mosseri']],
  ['Lucas Hart', 4, 2.5, ['cad'], [['Finish intake roller CAD', 'progress']], 'Modeled a part. The roller hub fits the new shaft now.', ['cad-part'], [[205, 'cad']], []],
  ['Grace Molina', 6, 3, ['mechanical', 'assembly'], [['Replace left drivetrain bearings', 'done']], 'Fixed something broken. Swapped both left bearings and it rolls freely.', ['mech-fixed'], [[25, 'robot']], ['Leonard Brandt']],
  ['Owen Parker', 6, 2, ['electrical'], [['Rewire control hub with labeled cables', 'progress']], 'Cable managed. Half the ports are labeled.', ['elec-cables'], [[140, 'wires']], []],
  ['Arjun Mehta', 7, 2, ['cad'], [['Write portfolio page on drivetrain design', 'started']], 'Exported for printing. Started the drivetrain drawings for the portfolio.', ['cad-print'], [], []],
  ['Nicholas Fischer', 7, 3, ['coding', 'cad'], [['Tune autonomous path for left start', 'stuck', 'The odometry pods slip on the new tiles']], 'Tested on the robot. The pods need more spring.', ['coding-test'], [], ['Emma Novak'], true],
  ['Daniel Reyes', 9, 2, ['general', 'assembly'], [['Order 2 more GoBILDA 312 RPM motors', 'done']], 'Meeting. Ordered the motors and planned next week.', ['gen-meeting'], [], []],
  ['Leonard Brandt', 10, 3, ['assembly'], [['Mount the new shooter on the robot', 'progress']], 'Mounted parts on the robot. The shooter plate is on.', ['asm-mounted'], [[40, 'robot']], ['Grace Molina']],
  ['Priya Mehta', 11, 2, ['assembly'], [['Mount the new shooter on the robot', 'started']], 'Fit check. Two bolts were too short.', ['asm-fit'], [], ['Leonard Brandt']],
  ['Emma Novak', 13, 2.5, ['coding'], [['Driver practice: 10 full matches', 'progress']], 'Practiced driving. 6 of 10 matches done.', ['gen-driving'], [[260, 'team']], ['Owen Parker', 'Asher Mosseri']],
  ['Lucas Hart', 15, 2, ['outreach'], [['Library outreach demo signup', 'done']], 'Demo for visitors. Signed us up for the library demo.', ['out-demo'], [[320, 'team']], []],
  ['Grace Molina', 16, 3, ['mechanical'], [['Finish intake roller CAD', 'progress']], 'Measured / tested. The roller needs 2 mm more clearance.', ['mech-tested'], [], ['Lucas Hart']],
  ['Owen Parker', 17, 2, ['electrical'], [['Cable-manage the shooter wiring', 'stuck', 'Need longer servo extension cables']], 'Wired the shooter motors.', ['elec-wired'], [[150, 'wires']], []],
  ['Nicholas Fischer', 18, 2, ['coding'], [['Tune autonomous path for left start', 'progress']], 'Tuned auto. The left start parks every time now.', ['coding-auto'], [], []],
  ['Arjun Mehta', 20, 2.5, ['cad'], [['Finish intake roller CAD', 'progress']], 'Updated the assembly with the new roller.', ['cad-assembly'], [[200, 'cad']], ['Lucas Hart']],
  ['Daniel Reyes', 22, 1.5, ['general'], [], 'Cleaned up the parts shelf and threw out broken zip ties.', ['gen-cleanup'], [], []],
  ['Leonard Brandt', 24, 3, ['assembly', 'mechanical'], [['Replace left drivetrain bearings', 'stuck', 'Waiting on bearings to arrive']], 'Took apart / rebuilt the left side.', ['mech-rebuilt'], [[30, 'robot']], []],
  ['Emma Novak', 27, 2, ['coding'], [['Fix drivetrain drift in TeleOp', 'started']], 'Fixed a bug in the field-centric drive.', ['coding-bug'], [], []],
  ['Priya Mehta', 29, 2, ['assembly'], [], 'Swapped a part: new wheel on the front right.', ['asm-swap'], [], ['Grace Molina']],
  ['Grace Molina', 31, 2.5, ['electrical', 'assembly'], [['Rewire control hub with labeled cables', 'started']], 'Tested motors / sensors before the rewire.', ['elec-tested'], [], []],
];
// Shifts with no log (missing logs): [person, days ago, hours].
const MISSING = [
  ['Emma Novak', 2, 2],
  ['Lucas Hart', 5, 1.5],
  ['Priya Mehta', 8, 2],
  ['Arjun Mehta', 12, 2.5],
];

export function seedLabPage(state, uid, now = Date.now()) {
  const start = (n, hour = 15) => {
    const d = new Date(now - n * DAY);
    d.setHours(hour, 0, 0, 0);
    return d.getTime();
  };
  const tasks = state.tasks || [];
  const shifts = [];
  const logs = [];
  for (const [person, ago, hours, areas, picks, note, chips, pics, withWho = [], voice = false] of LOGS) {
    const s = { id: uid(), person, start: start(ago), end: start(ago) + hours * H, note: '', subteam: '', taskIds: [], createdBy: person };
    shifts.push(s);
    const day = dayOf(s.start);
    const id = `${day}_${personId(person)}`;
    if ((state.labLogs || []).some((l) => l.id === id)) continue;
    const list = picks.map(([title, outcome, blocker = '']) => {
      const t = tasks.find((x) => x.title === title);
      return { id: t?.id || null, title, area: t ? taskArea(t) : areas[0], outcome, blocker };
    });
    logs.push({
      id,
      day,
      person,
      uid: 'demo',
      ...logFields({ areas, picks: list, note, chips, photos: pics.map(([hue, kind]) => photo(hue, kind)), voice: voice ? quietVoice() : null, workedWith: withWho }),
      shiftIds: [s.id],
      at: s.end,
    });
  }
  for (const [person, ago, hours] of MISSING) shifts.push({ id: uid(), person, start: start(ago, 16), end: start(ago, 16) + hours * H, note: '', subteam: '', taskIds: [], createdBy: person });
  state.shifts = [...(state.shifts || []), ...shifts];
  state.labLogs = [...(state.labLogs || []), ...logs];

  // #lab-log's day posts for the new days (the onLabLog function's), so
  // #lab-log reads the same for people without 4.0.
  const chat = [...((state.chat || {})[LAB_CONV] || [])];
  for (const day of [...new Set(logs.map((l) => l.day))]) {
    const people = [...new Set(state.labLogs.filter((l) => l.day === day).map((l) => l.person))];
    const at = Math.min(...state.labLogs.filter((l) => l.day === day).map((l) => l.at || now));
    const i = chat.findIndex((m) => m.id === `labday-${day}`);
    const post = { id: `labday-${day}`, text: `🧪 Lab log: ${people.join(', ')}`, by: 'Trotbot', byUid: 'trotbot', bot: true, at, cmd: { name: 'labday', day, people }, mentions: [], taskIds: [], replyTo: null, reactions: {} };
    if (i >= 0) chat[i] = { ...chat[i], text: post.text, cmd: post.cmd };
    else chat.push(post);
  }

  // Comments and reactions (shared/labPage.js threadsOf reads them).
  const newest = (person, n = 0) =>
    state.labLogs
      .filter((l) => l.person === person)
      .sort((a, b) => b.day.localeCompare(a.day))[n];
  const entry = (log, reactions) =>
    log && {
      id: entryMsgId(log.id),
      text: '',
      by: 'Trotbot',
      byUid: 'trotbot',
      bot: true,
      at: log.at || now,
      four: true,
      labEntry: true,
      labLog: log.id,
      mentions: [],
      taskIds: [],
      replyTo: null,
      photo: null,
      reactions: Object.fromEntries(Object.entries(reactions).map(([e, names]) => [e, Object.fromEntries(names.map((n) => [n, n]))])),
    };
  const comment = (log, by, minsAgo, text, mentions = []) =>
    log && { id: uid(), text, by, byUid: by, at: now - minsAgo * 60000, four: true, labLog: log.id, mentions, taskIds: [], replyTo: null, photo: null, reactions: {} };
  const owen = newest('Owen Parker');
  const asher = newest('Asher Mosseri');
  const grace = newest('Grace Molina');
  const lucas = newest('Lucas Hart');
  const nick = newest('Nicholas Fischer');
  const add = [
    entry(owen, { '👀': ['Daniel Reyes', 'Grace Molina'], '👏': ['Leonard Brandt'] }),
    comment(owen, 'Daniel Reyes', 50, '@Owen Parker the connectors ship Thursday. I’ll bring them.', ['Owen Parker']),
    comment(owen, 'Grace Molina', 35, 'I have two spare ones in my bin if you need them sooner'),
    entry(asher, { '🔥': ['Grace Molina', 'Emma Novak', 'Owen Parker'], '👏': ['Daniel Reyes'] }),
    comment(asher, 'Grace Molina', 20 * 60, '4 out of 5 is huge 🔥'),
    comment(asher, 'Emma Novak', 18 * 60, 'Can you show me the path code tomorrow? I want to try it for the right start.'),
    entry(grace, { '💡': ['Lucas Hart'], '✅': ['Asher Mosseri', 'Daniel Reyes'] }),
    comment(grace, 'Lucas Hart', 2 * 24 * 60, 'The plates look great. I’ll cut them Monday.'),
    entry(lucas, { '👏': ['Arjun Mehta', 'Grace Molina'] }),
    comment(lucas, 'Arjun Mehta', 3 * 24 * 60, 'Clean!'),
    entry(nick, { '👀': ['Emma Novak', 'Asher Mosseri'] }),
    comment(nick, 'Emma Novak', 6 * 24 * 60, 'Try the stiffer springs in the blue box'),
  ].filter(Boolean);
  state.chat = { ...(state.chat || {}), [LAB_CONV]: [...chat, ...add].sort((a, b) => a.at - b.at) };
  // Asher hears about the comments on his log, like the server tells the author.
  if (asher)
    state.inbox = [
      { id: uid(), type: 'mention', title: 'Emma commented on your lab log', body: 'Can you show me the path code tomorrow? I want to try it for the right start.', open: logLink(asher.id), at: now - 18 * 60 * 60000, read: false, to: 'Asher Mosseri' },
      ...(state.inbox || []),
    ];
  state.labPageSeeded = 1;
}

// The page's reads and the labLogTools calls, like firebaseStore.js and
// functions/labLogTools.js. get(): the demo state; commit(): save and tell
// listeners; v4For(name): has 4.0.
export function demoLabPage({ get, commit, uid, v4For, listen }) {
  const note = (title, body = '') => ({ note: { title, body } });
  return {
    async loadLabLogs(from, to) {
      return (get().labLogs || []).filter((l) => l.day >= from && l.day < to).map((l) => ({ ...l }));
    },
    subscribeLabThreads(logIds, cb) {
      const ids = new Set(logIds);
      return listen(() => cb(((get().chat || {})[LAB_CONV] || []).filter((m) => ids.has(m.labLog))));
    },
    async labLogTools(req, actor) {
      const state = get();
      const body = req || {};
      const me = actor.name;
      if (!v4For(me)) return note(SOON);
      const controls = state.controls || {};
      const owner = me === 'Asher Mosseri';
      if (!owner && controls.labLog === 'off') return note('The lab log is off right now.');
      if (body.action === 'thread') {
        if (!validLogId(body.id)) return note('Which log?');
        if (!owner && ((controls.channelsOff || []).includes(LAB_CONV) || (controls.off || []).includes('reactions'))) return note('Not right now.', 'Reactions are off right now.');
        const log = (state.labLogs || []).find((l) => l.id === body.id);
        if (!log) return note('That log is gone.');
        const list = (state.chat || {})[LAB_CONV] || [];
        const id = entryMsgId(body.id);
        const had = list.find((m) => m.id === id);
        if (had?.bot && had.labEntry && had.labLog === body.id) return { ok: true, already: true, id };
        const msg = { id, text: '', by: 'Trotbot', byUid: 'trotbot', bot: true, at: log.at || Date.now(), four: true, labEntry: true, labLog: body.id, mentions: [], taskIds: [], replyTo: null, photo: null, reactions: {} };
        state.chat = { ...(state.chat || {}), [LAB_CONV]: [...list.filter((m) => m.id !== id), msg].sort((a, b) => a.at - b.at) };
        commit();
        return { ok: true, id };
      }
      if (body.action === 'nudge') {
        if (!actor.admin) return note('Only team management can do that.');
        const day = String(body.day || '');
        const person = String(body.person || '').trim();
        if (!isDay(day) || !person) return note('Who, and which day?');
        const now = Date.now();
        const today = teamDay(now);
        if (day > today || day < addDay(today, -(MISSING_DAYS - 1))) return note('Too long ago.', 'Nudges are for the last two weeks.');
        if (person === me) return note('That’s you.', 'Log it from the top of the Lab log.');
        const logId = `${day}_${personId(person)}`;
        if ((state.labLogs || []).some((l) => l.id === logId)) return note('Already logged.', 'They logged that day.');
        const shifts = (state.shifts || [])
          .filter((s) => s.person === person && Number.isFinite(s.end) && s.end >= LAB_LOG_START && s.end - s.start >= MIN_SHIFT && dayOf(s.start) === day)
          .sort((a, b) => a.start - b.start);
        if (!shifts.length) return note('Nothing to log.', 'No shift that day needs a log.');
        const nudges = state.labNudges || {};
        if (nudges[logId]?.on === today) return { ok: true, already: true };
        state.labNudges = { ...nudges, [logId]: { person, day, on: today, at: now, by: me } };
        state.inbox = [{ id: uid(), type: 'shift', title: nudgeLine(day), body: 'Tap to add your lab log. It only takes a minute.', open: `lablog:${shifts.at(-1).id}`, at: now, read: false, to: person }, ...(state.inbox || [])];
        commit();
        return { ok: true };
      }
      return note('What do you want to do?');
    },
  };
}
