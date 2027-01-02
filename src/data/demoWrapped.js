// Demo mode's Season Wrapped (4.0): a whole made-up season for the demo
// team (lab time, tasks, logs, chat, the Arcade, scouting, matches, pets),
// worked out with the same math as the server (functions/shared/wrapped.js),
// and the wrapped calls the way functions/wrapped.js answers them: the
// preview, opening (Trotbot's post in #general and everyone told), your own
// Wrapped, watched once, sharing a card, and closing. Made-up people only.
import { personId } from './diff.js';
import { HOUR } from '../../functions/shared/hours.js';
import { addDay } from '../../functions/shared/streaks.js';
import { teamMidnight } from '../../functions/shared/coins.js';
import { resultOf, sharePlace } from '../../functions/shared/arcadeHome.js';
import { SOON } from '../../functions/shared/v4.js';
import { WRAPPED_CONV, WRAPPED_POST, computeWrapped, defaultStart, newsCard, onlyMyTime, openNote, openProblem, seasonFloor, seasonWindow, shareCard, shareKey, shareMsgId } from '../../functions/shared/wrapped.js';

// A small seeded random (the same season every time).
function rng(seedText) {
  let a = 0;
  for (const ch of String(seedText)) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 1) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Who each made-up teammate is this season: how often they come, when, what
// they work on, and what they're into. Anyone else on the demo roster gets a
// middle-of-the-road season.
const KINDS = {
  'Asher Mosseri': { p: 0.72, start: 16, len: 3, sub: 'Programming', tasks: 0.5, logs: 0.6, chat: 4, emoji: ['🔥', '🤖', '💯', '🎉'], scout: 0.3, arcade: 0.4, pet: ['Pixel', 'cat'], game: 'hop' },
  'Daniel Reyes': { p: 0.65, start: 15.5, len: 3, sub: 'Assembly', tasks: 0.45, logs: 0.5, chat: 3, emoji: ['👍', '📣', '✅'], scout: 0.2, arcade: 0.15, drive: true },
  'Owen Parker': { p: 0.6, start: 16, len: 2.5, sub: 'Electrical', tasks: 0.35, logs: 0.45, chat: 2, emoji: ['⚡', '🔋', '😅'], scout: 0.3, arcade: 0.3, drive: true, pet: ['Sparky', 'dog'] },
  'Leonard Brandt': { p: 0.5, start: 16.5, len: 2, sub: 'Assembly', tasks: 0.3, logs: 0.4, chat: 2, emoji: ['😂', '🛠️', '🙌'], scout: 0.5, arcade: 0.6, pet: ['Biscuit', 'bunny'], game: 'stack' },
  'Nicholas Fischer': { p: 0.55, start: 19.5, len: 3.5, sub: 'Programming', tasks: 0.3, logs: 0.35, chat: 2, emoji: ['🦉', '💻', '🌙'], scout: 0.1, arcade: 0.2 },
  'Lucas Hart': { p: 0.5, start: 15.5, len: 2.5, sub: 'CAD', tasks: 0.35, logs: 0.6, chat: 1, emoji: ['📐', '👀'], scout: 0.2, arcade: 0.1, pet: ['Gears', 'fox'] },
  'Emma Novak': { p: 0.45, start: 16, len: 2, sub: 'Programming', tasks: 0.25, logs: 0.3, chat: 6, emoji: ['💖', '✨', '😂', '🥳'], scout: 0.3, arcade: 0.35, pet: ['Mochi', 'cat'], game: 'catch' },
  'Grace Molina': { p: 0.6, start: 15, len: 3, sub: 'Mechanical', tasks: 0.8, logs: 0.4, chat: 2, emoji: ['🔧', '💪', '✅'], scout: 0.15, arcade: 0.1 },
  'Arjun Mehta': { p: 0.4, start: 16, len: 2, sub: 'CAD', tasks: 0.2, logs: 0.3, chat: 1, emoji: ['🔭', '📊'], scout: 0.9, arcade: 0.15 },
  'Priya Mehta': { p: 0.55, start: 16, len: 2, sub: 'Assembly', tasks: 0.3, logs: 0.4, chat: 2, emoji: ['🌟', '😊'], scout: 0.2, arcade: 0.2, late: 0.6 },
};
const CHAT_LINES = ['on my way to the lab', 'who has the hex keys', 'robot is driving again', 'nice work today', 'pushed the new auto', 'cad is updated', 'pizza after?', 'we need more zip ties', 'battery 3 is charged', 'great match'];
// Made-up lab log photos: little generated pictures (a robot, a gear, a
// wheel or a wrench on a bright background), as image links demo mode can show.
const TILE_BG = [['#f97316', '#be185d'], ['#0ea5e9', '#6d28d9'], ['#22c55e', '#0f766e'], ['#facc15', '#ea580c'], ['#ec4899', '#7c3aed'], ['#14b8a6', '#1d4ed8'], ['#f43f5e', '#9a3412'], ['#a3e635', '#15803d']];
const TILE_ART = [
  // a little robot
  '<rect x="30" y="34" width="40" height="32" rx="6" fill="#fff"/><circle cx="42" cy="48" r="5" fill="#1e293b"/><circle cx="58" cy="48" r="5" fill="#1e293b"/><rect x="47" y="22" width="6" height="12" fill="#fff"/><circle cx="50" cy="20" r="5" fill="#fde047"/><circle cx="36" cy="72" r="7" fill="#1e293b"/><circle cx="64" cy="72" r="7" fill="#1e293b"/>',
  // a gear
  '<g fill="#fff" transform="translate(50 50)"><circle r="20"/><rect x="-5" y="-30" width="10" height="60" rx="2"/><rect x="-30" y="-5" width="60" height="10" rx="2"/><rect x="-5" y="-30" width="10" height="60" rx="2" transform="rotate(45)"/><rect x="-5" y="-30" width="10" height="60" rx="2" transform="rotate(-45)"/><circle r="8" fill="#1e293b"/></g>',
  // a wheel
  '<circle cx="50" cy="50" r="28" fill="#1e293b"/><circle cx="50" cy="50" r="14" fill="#fff"/><circle cx="50" cy="50" r="5" fill="#1e293b"/>',
  // a wrench
  '<g transform="rotate(-40 50 50)" fill="#fff"><rect x="44" y="30" width="12" height="46" rx="5"/><circle cx="50" cy="28" r="14"/><rect x="45" y="12" width="10" height="16" fill="#1e293b"/></g>',
  // a laptop
  '<rect x="26" y="30" width="48" height="32" rx="4" fill="#fff"/><rect x="31" y="35" width="38" height="22" fill="#1e293b"/><rect x="20" y="64" width="60" height="6" rx="3" fill="#fff"/>',
];
export function demoPhoto(i) {
  const [a, b] = TILE_BG[i % TILE_BG.length];
  const art = TILE_ART[Math.floor(i / TILE_BG.length) % TILE_ART.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/>${art}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
const SUB_AREA = { Programming: 'coding', Assembly: 'assembly', Electrical: 'electrical', CAD: 'cad', Mechanical: 'mechanical' };
const SATURDAY = 6;

// The made-up season's first day: the first Saturday on or after September 6.
export function kickoffOf(day) {
  const y = Number(day.slice(0, 4)) - (day.slice(5, 7) < '08' ? 1 : 0);
  let d = `${y}-09-06`;
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== SATURDAY) d = addDay(d, 1);
  return d;
}

// The season's raw data, shaped like what the server reads (current names).
export function seasonData(roster, win) {
  const R = rng(`wrapped-${win.sid}`);
  const shifts = [];
  const tasks = [];
  const logs = [];
  const messages = [];
  const arcade = [];
  const scout = [];
  const runs = [];
  const kinds = Object.fromEntries(roster.map((n) => [n, KINDS[n] || { p: 0.4, start: 16, len: 2, sub: 'Assembly', tasks: 0.25, logs: 0.3, chat: 1, emoji: ['👍', '😄'], scout: 0.2, arcade: 0.2 }]));
  // From the made-up kickoff, whatever start the window has, so changing
  // the start in the preview only cuts the season, never changes it.
  const days = [];
  for (let d = kickoffOf(win.to), i = 0; d <= win.to && i < 400; d = addDay(d, 1), i++) days.push(d);
  // Two events: Saturdays a little past halfway and near the end.
  const sats = days.filter((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === SATURDAY && d < win.to);
  const competitions = [sats[Math.floor(sats.length * 0.55)], sats[Math.floor(sats.length * 0.85)]]
    .filter(Boolean)
    .filter((d, i, l) => l.indexOf(d) === i)
    .map((start, i) => ({ id: `c-${start}`, name: i === 0 ? 'League Meet' : 'Regional Qualifier', start, code: i === 0 ? 'DEMOLM' : 'DEMORQ' }));
  // Our made-up finish at each (like Competitions' Pull results).
  const results = { DEMOLM: { rank: { rank: 9, of: 22, wins: 3, losses: 2, ties: 0 } }, DEMORQ: { rank: { rank: 5, of: 28, wins: 4, losses: 1, ties: 0 } } };
  const compDays = new Set(competitions.map((c) => c.start));
  const teams = [4251, 5893, 7244, 8565, 9794, 11115, 12454, 14270, 16236, 18421, 19055, 20409, 21229, 23122, 24601];
  let n = 0;
  const id = () => `w${(n++).toString(36)}`;
  let shots = 0;
  const photo = () => {
    const url = demoPhoto(shots++);
    return { url, thumbUrl: url };
  };
  days.forEach((day, i) => {
    const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
    const mid = teamMidnight(day);
    const comp = compDays.has(day);
    // Busier toward events; Saturdays are long build days; Sundays mostly off.
    const push = 0.7 + 0.5 * (i / days.length);
    const here = [];
    for (const name of roster) {
      const k = kinds[name];
      if (k.late && i < days.length * k.late) continue;
      let p = k.p * push;
      if (wd === 0) p *= 0.15;
      if (wd === SATURDAY) p *= 0.9;
      if (comp) p = 0.95;
      if (R() > Math.min(0.97, p)) continue;
      const startH = comp ? 7.5 : wd === SATURDAY ? 9 + R() * 2 : k.start + (R() - 0.5);
      const len = comp ? 10 : wd === SATURDAY ? 4 + R() * 3 : k.len * (0.6 + R() * 0.8);
      const start = Math.round(mid + startH * HOUR);
      const end = Math.round(start + len * HOUR);
      if (end > win.toMs) continue;
      shifts.push({ id: id(), person: name, start, end, subteam: k.sub });
      here.push(name);
      if (R() < k.tasks) tasks.push({ id: id(), status: 'done', completedAt: end - 20 * 60000, assignees: [name] });
      if (!comp && R() < k.logs) {
        const others = here.filter((o) => o !== name);
        logs.push({
          person: name,
          day,
          areas: R() < 0.25 ? [SUB_AREA[k.sub] || 'general', 'general'] : [SUB_AREA[k.sub] || 'general'],
          photos: R() < 0.35 ? (R() < 0.4 ? [photo(), photo()] : [photo()]) : [],
          workedWith: others.length && R() < 0.5 ? [others[Math.floor(R() * others.length)]] : [],
        });
      }
      if (comp && R() < k.scout)
        for (let s = 0; s < 2 + Math.floor(R() * 6); s++) scout.push({ createdBy: name, createdAt: start + s * 40 * 60000, team: teams[Math.floor(R() * teams.length)] });
    }
    // Chat, on most days.
    for (const name of roster) {
      const k = kinds[name];
      if (k.late && i < days.length * k.late) continue;
      const count = Math.floor(R() * k.chat * (wd === 0 ? 0.5 : 1));
      for (let c = 0; c < count; c++) {
        const e = R() < 0.55 ? ` ${k.emoji[Math.floor(R() * k.emoji.length)]}` : '';
        const at = mid + (12 + R() * 10) * HOUR;
        if (at > win.toMs) continue;
        const other = roster[Math.floor(R() * roster.length)];
        const fav = kinds[other].emoji[0];
        messages.push({
          conv: 'general',
          by: name,
          at,
          text: `${CHAT_LINES[Math.floor(R() * CHAT_LINES.length)]}${e}`,
          photo: R() < 0.03,
          reactions: R() < 0.3 && other !== name ? { [fav]: { [personId(other)]: other } } : {},
        });
      }
      // The Arcade: a game now and then.
      if (R() < k.arcade * 0.4) {
        const at = mid + (20 + R() * 2) * HOUR;
        if (at < win.toMs) {
          const casino = R() < 0.6;
          const other = roster[Math.floor(R() * roster.length)];
          arcade.push(
            casino
              ? { id: id(), at, by: name, cmd: { name: ['slots', 'crash', 'dice', 'blackjack'][Math.floor(R() * 4)], net: R() < 0.55 ? Math.round(10 + R() * 80) : -Math.round(5 + R() * 30), game: {} } }
              : { id: id(), at, by: name, cmd: { name: ['rps', 'connect4', 'chess', 'checkers'][Math.floor(R() * 4)], status: 'done', game: { a: name, b: other === name ? 'Trotbot' : other, winner: R() < 0.55 ? name : other === name ? 'Trotbot' : other, bet: 10 } } },
          );
        }
      }
    }
    // Practice runs on build days, and our matches at events.
    if (!comp && here.length >= 3 && R() < 0.35) runs.push({ createdBy: here[0], date: day, type: 'practice', drivers: ['Daniel Reyes', 'Owen Parker'], auto: Math.round(10 + R() * 30), teleop: Math.round(30 + R() * 50), endgame: Math.round(R() * 25) });
    if (comp) {
      const growth = i / days.length;
      for (let q = 1; q <= 5; q++) {
        const logger = here[Math.floor(R() * here.length)] || roster[0];
        runs.push({ createdBy: logger, date: day, type: 'match', matchNumber: `Q${q + Math.floor(R() * 4) * 5}`, drivers: ['Daniel Reyes', 'Owen Parker'], auto: Math.round(15 + growth * 25 + R() * 10), teleop: Math.round(40 + growth * 45 + R() * 20), endgame: Math.round(10 + R() * 15) });
      }
    }
  });
  const pets = {};
  const petGames = {};
  const coins = {};
  const appTime = {};
  for (const name of roster) {
    const k = kinds[name];
    const mine = shifts.filter((s) => s.person === name);
    const hours = mine.reduce((t, s) => t + (s.end - s.start), 0) / HOUR;
    if (k.pet) pets[name] = { name: k.pet[0], species: k.pet[1], level: Math.max(2, Math.min(40, Math.round(hours / 6))), stage: hours > 30 ? 'grown' : 'young' };
    if (k.game) petGames[name] = { game: k.game, name: { hop: 'Pet Hop', stack: 'Pet Stack', catch: 'Pet Catch' }[k.game], value: 18 + (Math.round(hours) % 40), text: String(18 + (Math.round(hours) % 40)), mode: 'normal' };
    const done = tasks.filter((t) => t.assignees.includes(name)).length;
    coins[name] = Math.round(hours * 8 + done * 10);
    // Time with the app open, from about half an hour to a couple hundred hours.
    const day = [26, 9, 2, 45, 90, 1, 130, 14, 5, 0.3][roster.indexOf(name) % 10];
    appTime[name] = Object.fromEntries(days.map((d) => [d, { demo0000: day }]));
  }
  return { window: win, people: roster, shifts, tasks, logs, messages, arcade, resultOf, scout, runs, competitions, results, pets, petGames, coins, appTime };
}

// The wrapped calls, like functions/wrapped.js. get(): the demo state;
// commit(): save and tell listeners; v4For(name); roster(): the demo team's
// names; now(): the clock.
export function demoWrapped({ get, commit, uid, v4For, roster, listen = null, now = () => Date.now() }) {
  const note = (title, body = '') => ({ note: { title, body } });
  // The first shift of the season (the server asks the shifts the same way).
  const firstShift = (t) => {
    const d = seasonData(roster(), seasonWindow(seasonFloor(t), t));
    return d.shifts.length ? Math.min(...d.shifts.map((x) => x.start)) : 0;
  };
  const compute = (win) => computeWrapped(seasonData(roster(), win));
  const winOf = (s) => ({ sid: s.sid, from: s.from, to: s.to });
  const docOf = (state, sid, name) => state.wrappedData?.[sid]?.people?.[name] || null;
  return {
    subscribeWrapped(cb) {
      if (!listen) return () => {};
      return listen(() => cb({ ...(get().wrapped || {}) }));
    },
    async wrapped(req, actor) {
      const state = get();
      const body = req || {};
      const me = actor.name;
      if (!v4For(me)) return note(SOON);
      const t = now();
      const s = state.wrapped || {};
      const a = body.action;
      if (a === 'mine') {
        if (s.open !== true || !s.sid) return note('Not yet.', 'Season Wrapped opens at the end of the season.');
        const d = state.wrappedData?.[s.sid];
        return { ok: true, win: winOf(s), me: docOf(state, s.sid, me), team: d?.team || null, watched: !!d?.watched?.[me] };
      }
      if (a === 'watched') {
        if (s.open !== true || !s.sid) return note('Not yet.');
        const d = state.wrappedData?.[s.sid];
        if (d && d.people?.[me] && !d.watched?.[me]) {
          d.watched = { ...(d.watched || {}), [me]: t };
          commit();
        }
        return { ok: true };
      }
      if (a === 'share') {
        if (s.open !== true || !s.sid) return note('Not yet.');
        const conv = String(body.conv || WRAPPED_CONV);
        const place = sharePlace(conv);
        if (!place || (place.channel && place.channel !== WRAPPED_CONV)) return note('Not here.', 'Share it in #general or a message.');
        if (place.dm) {
          const dm = (state.dms || []).find((x) => x.id === place.dm);
          if (!dm?.people?.includes(me)) return note('Not here.');
        }
        const stats = docOf(state, s.sid, me);
        if (!stats || stats.empty) return note('Nothing to share yet.', 'Your Wrapped has no numbers in it.');
        const card = shareCard(stats, winOf(s));
        const id = shareMsgId(s.sid, personId(me));
        const list = (state.chat || {})[conv] || [];
        if (list.some((x) => x.id === id)) return { ok: true, already: true, id, conv };
        const text = `${card.line} 🎁`;
        const msg = { id, text, by: me, byUid: actor.uid || me, at: t, cmd: { name: 'share', key: shareKey(s.sid), ...card }, mentions: [], taskIds: [], replyTo: null, reactions: {}, photo: null, four: true };
        state.chat = { ...(state.chat || {}), [conv]: [...list, msg] };
        if (place.dm) state.dms = (state.dms || []).map((d) => (d.id === place.dm ? { ...d, lastAt: t, lastBy: me, lastText: text.slice(0, 120) } : d));
        commit();
        return { ok: true, id, conv };
      }
      // Minutes with the app open: the demo season has its own.
      if (a === 'time') return { ok: true };
      if (!actor.admin) return note('Only team management can do that.');
      if (a === 'preview') {
        const start = body.start ? String(body.start) : s.open && s.from ? s.from : defaultStart(t, firstShift(t));
        const win = seasonWindow(start, t);
        if (win.error) return note(win.error);
        const r = compute(win);
        return { ok: true, win: winOf(win), start, people: onlyMyTime(r.people, me), team: r.team, open: s.open === true };
      }
      if (a === 'open') {
        const win = seasonWindow(String(body.start || ''), t);
        if (win.error) return note(win.error);
        const tooShort = openProblem(win);
        if (tooShort) return note(tooShort);
        if (s.open === true) return { ok: true, already: true, win: winOf(s) };
        const had = state.wrappedData?.[win.sid];
        let w = winOf(win);
        if (had?.team) w = { sid: win.sid, from: had.from, to: had.to };
        else {
          const r = compute(win);
          const nothing = openProblem(win, r.team);
          if (nothing) return note(nothing);
          state.wrappedData = { ...(state.wrappedData || {}), [win.sid]: { team: r.team, people: r.people, from: win.from, to: win.to, at: t, by: me, told: false, watched: {} } };
        }
        state.wrapped = { open: true, sid: w.sid, from: w.from, to: w.to, openedAt: t, openedBy: me, closedAt: 0 };
        const d = state.wrappedData[w.sid];
        if (!d.told) {
          d.told = true;
          const list = (state.chat || {})[WRAPPED_CONV] || [];
          const pid = WRAPPED_POST(w.sid);
          if (!list.some((x) => x.id === pid))
            state.chat = {
              ...(state.chat || {}),
              [WRAPPED_CONV]: [
                ...list,
                { id: pid, text: 'The season Wrapped is here! 🎁 Your season, slide by slide.', by: 'Trotbot', byUid: 'trotbot', bot: true, at: t, four: true, cmd: { name: 'share', key: shareKey(w.sid), ...newsCard(w) }, mentions: [], taskIds: [], replyTo: null, photo: null, reactions: {} },
              ],
            };
          const n = openNote(w);
          state.inbox = [...Object.keys(d.people).filter((p) => v4For(p)).map((to) => ({ id: uid(), ...n, at: t, read: false, to, by: me })), ...(state.inbox || [])];
        }
        commit();
        return { ok: true, win: w };
      }
      if (a === 'close') {
        if (s.open !== true) return { ok: true, already: true };
        state.wrapped = { ...s, open: false, closedAt: t, closedBy: me };
        commit();
        return { ok: true };
      }
      return note('What do you want to do?');
    },
  };
}
