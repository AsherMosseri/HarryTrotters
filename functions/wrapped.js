// Season Wrapped (4.0, shared/wrapped.js has the math and the words): team
// management opens it at the end of the season; then everyone can watch
// their own story and the team's, and share a card of it.
//
//   wrapped({ action: 'mine' })                → { ok, win, me, team, watched } | { note }
//   wrapped({ action: 'watched' })             → { ok } (the Today card goes away)
//   wrapped({ action: 'share', conv })         → { ok, id, conv } | { ok, already } | { note }
//   wrapped({ action: 'time', dev, days })     → { ok } (minutes with the app open, shared/appTime.js)
//   team management only:
//   wrapped({ action: 'preview', start? })     → { ok, win, start, people: { name: stats }, team, open }
//   wrapped({ action: 'open', start })         → { ok, win } | { ok, already } | { note }
//   wrapped({ action: 'close' })               → { ok } | { ok, already }
//
// Where things live (all the server's: no rules, so the app can't read or
// write them, and reads its own numbers through here):
//   settings/wrapped                  { open, sid, from, to, openedAt, openedBy, closedAt, lock, lockAt }
//                                     (read by everyone, so the app knows it's open; the
//                                     rules keep the app from writing it)
//   wrapped/{sid}                     { team, from, to, at, by, told }
//                                     (team: the team's numbers, plus for the team's
//                                     slides: everyone's name and title only (no
//                                     numbers), the team's emoji from channels
//                                     everyone can see, and the season's lab log
//                                     photo links, newest first)
//   wrapped/{sid}/people/{personId}   { ...stats, watchedAt }
//
// - The numbers are worked out here, once, when it opens (and fresh for each
//   preview): every shift, task, lab log, team channel message, scouting entry
//   and run of the season. Never a DM. Stored, so each person's Wrapped loads
//   at once and stays the same afterward.
// - Open is safe against double taps and two managers at once: a lock in
//   settings/wrapped, taken in a transaction; only the call that holds it
//   works the numbers out and opens it, and only the call that writes the
//   #general post (created only if it isn't there) tells everyone.
// - A season that starts today, or holds nothing, isn't opened (openProblem).
// - Opened before and closed: opening again shows the same numbers.
// - Moves no coins. Off without 4.0 ("Coming soon.").

import { randomBytes } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { memberOk, isOwner } from './shared/team.js';
import { SOON } from './shared/v4.js';
import { loadTeamDays } from './teamDays.js';
import { DEFAULT_CHANNEL_IDS } from './shared/channels.js';
import { managersFrom, signInList } from './shared/roster.js';
import { coinSettings, coinTasks, coinsByName, earnedItems, ledgerItems, teamDay, teamMidnight } from './shared/coins.js';
import { cleanCompetition } from './shared/competitions.js';
import { resultOf, sharePlace, ARCADE_CONV } from './shared/arcadeHome.js';
import {
  OPEN_LOCK_MS,
  WRAPPED_CONV,
  WRAPPED_POST,
  coinsEarned,
  computeWrapped,
  defaultStart,
  emptySeason,
  newsCard,
  seasonFloor,
  openNote,
  onlyMyTime,
  openProblem,
  petGameHighlight,
  petHighlight,
  seasonWindow,
  shareCard,
  shareKey,
  shareMsgId,
} from './shared/wrapped.js';
import { DEVICE_RE, cleanDays, mergeDays } from './shared/appTime.js';

const note = (title, body = '') => ({ note: { title, body } });
const DOC = 'settings/wrapped';

export function wrappedFunctions({ db, renamer, personId, v4For, notify, clock = () => Date.now(), token = () => randomBytes(9).toString('hex') }) {
  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    const me = rename(member.get('name') || '');
    return { uid, me, rename, admin: member.get('admin') === true, owner: isOwner(member.data(), rename) };
  }

  // Everything the season's numbers come from, under current names.
  async function gather(win, rename) {
    const { fromMs, toMs, from } = win;
    // Longest streaks follow team management's meet and off days (shared/school.js).
    await loadTeamDays(db);
    const fix = (n) => (typeof n === 'string' && n ? rename(n) : n);
    const [roles, people, managers, team, shifts, tasks, logs, scout, runs, pets, petGames, coins, chans, privs, times] = await Promise.all([
      db.collection('roles').get(),
      db.collection('people').get(),
      db.doc('settings/managers').get(),
      db.doc('settings/team').get(),
      db.collection('shifts').get(),
      db.collection('tasks').get(),
      db.collection('labLogs').where('day', '>=', from).get(),
      db.collection('scoutEntries').get(),
      db.collection('runs').get(),
      db.collection('pets').get(),
      db.collection('petGames').get(),
      db.collection('coins').get(),
      db.collection('channels').get(),
      db.collection('privateChannels').get(),
      db.collection('appTime').get(),
    ]);
    const names = signInList({
      people: people.docs.map((d) => d.data()),
      roles: roles.docs.map((d) => d.data()),
      rename,
      managers: managersFrom(managers.exists ? managers.data() : null),
    });
    const shiftList = coinsByName({ shifts: shifts.docs.map((d) => ({ id: d.id, ...d.data() })) }, rename).shifts;
    const taskList = coinTasks(
      tasks.docs.map((d) => ({ id: d.id, ...d.data() })),
      rename,
    );
    // Team channels only (never DMs): the defaults, the made ones and the
    // private ones (whose messages count only as their authors' own).
    const privIds = new Set(privs.docs.filter((d) => !d.get('deleted')).map((d) => d.id));
    const convIds = [...new Set([...DEFAULT_CHANNEL_IDS, ...chans.docs.filter((d) => !d.get('deleted')).map((d) => d.id), ...privIds])];
    const messages = [];
    const arcade = [];
    for (const conv of convIds) {
      const q = db.collection(`channels/${conv}/messages`).where('at', '>=', fromMs).where('at', '<', toMs);
      const snap = conv === ARCADE_CONV ? await q.get() : await q.select('by', 'at', 'text', 'deleted', 'bot', 'cmd.name', 'photo', 'reactions', 'labEntry').get();
      for (const d of snap.docs) {
        const m = d.data();
        if (m.deleted) continue;
        const reactions = {};
        for (const [e, who] of Object.entries(m.reactions || {})) if (who && typeof who === 'object') reactions[e] = Object.fromEntries(Object.entries(who).map(([k, v]) => [k, fix(v)]));
        messages.push({ conv, priv: privIds.has(conv), by: fix(m.by), at: m.at, text: typeof m.text === 'string' ? m.text : '', bot: !!m.bot || !!m.labEntry, cmd: m.cmd ? { name: m.cmd.name } : null, photo: !!m.photo, reactions });
        if (conv === ARCADE_CONV && m.cmd) arcade.push(fixCard({ id: d.id, ...m }, fix));
      }
    }
    // Coins earned (read only): the earned lines of each person's history.
    const cfg = coinSettings(team.get('coins') || {}, null);
    const ledger = coinsByName({ ledger: coins.docs.map((d) => d.data()) }, rename).ledger;
    const coinBy = {};
    for (const n of names) coinBy[n] = coinsEarned([...earnedItems(n, { tasks: taskList, shifts: shiftList, cfg, now: toMs }), ...ledgerItems(n, ledger)], fromMs, toMs);
    // Each person's top pet and favorite pet game, under any name they've had.
    const petsBy = {};
    const gamesBy = {};
    // And the hours with the app open, under every name they've had.
    const timeBy = {};
    const timeDocs = new Map(times.docs.map((d) => [d.id, d.get('days')]));
    const petDocs = new Map(pets.docs.map((d) => [d.id, d.data()]));
    const gameDocs = new Map(petGames.docs.map((d) => [d.id, d.data()]));
    for (const n of names) {
      const mine = shiftList.filter((s) => s.person === n);
      for (const a of rename.aliases ? rename.aliases(n) : [n]) {
        const id = personId(a);
        for (const [day, devs] of Object.entries(timeDocs.get(id) || {})) timeBy[n] = { ...timeBy[n], [day]: { ...timeBy[n]?.[day], [id]: Object.values(devs || {}).reduce((t, m) => t + (Number(m) || 0), 0) } };
        if (!petsBy[n] && petDocs.has(id)) petsBy[n] = petHighlight(n, petDocs.get(id), mine, toMs);
        if (!gamesBy[n] && gameDocs.has(id)) gamesBy[n] = petGameHighlight(gameDocs.get(id));
      }
    }
    const comps = (Array.isArray(team.get('competitions')) ? team.get('competitions') : []).map(cleanCompetition).filter(Boolean);
    return {
      window: win,
      people: names,
      shifts: shiftList,
      tasks: taskList,
      logs: logs.docs.map((d) => d.data()).map((l) => ({ ...l, person: fix(l.person), workedWith: (l.workedWith || []).map(fix) })),
      messages,
      arcade,
      resultOf,
      scout: scout.docs.map((d) => d.data()).map((e) => ({ createdBy: fix(e.createdBy), createdAt: e.createdAt, team: e.team })),
      runs: runs.docs.map((d) => d.data()).map((r) => ({ ...r, createdBy: fix(r.createdBy), drivers: (r.drivers || []).map(fix) })),
      competitions: comps,
      // Our finish at each past event (Competitions' Pull results), by code.
      results: team.get('pastResults') && typeof team.get('pastResults') === 'object' ? team.get('pastResults') : {},
      pets: petsBy,
      petGames: gamesBy,
      coins: coinBy,
      appTime: timeBy,
    };
  }

  async function firstShift(from) {
    const snap = await db.collection('shifts').where('start', '>=', from).orderBy('start').limit(1).get();
    return snap.empty ? 0 : Number(snap.docs[0].get('start')) || 0;
  }

  // The stats doc of a person (any name they've had).
  async function personDoc(sid, who) {
    for (const n of who.rename.aliases ? who.rename.aliases(who.me).slice(0, 10) : [who.me]) {
      const ref = db.doc(`wrapped/${sid}/people/${personId(n)}`);
      const snap = await ref.get();
      if (snap.exists) return { ref, data: snap.data() };
    }
    return { ref: db.doc(`wrapped/${sid}/people/${personId(who.me)}`), data: null };
  }

  async function openState() {
    return (await db.doc(DOC).get()).data() || {};
  }
  const winOf = (s) => ({ sid: s.sid, from: s.from, to: s.to });

  async function mine(who) {
    const s = await openState();
    if (s.open !== true || !s.sid) return note('Not yet.', 'Season Wrapped opens at the end of the season.');
    const [{ data }, season] = await Promise.all([personDoc(s.sid, who), db.doc(`wrapped/${s.sid}`).get()]);
    const { watchedAt, ...me } = data || {};
    return { ok: true, win: winOf(s), me: data ? me : null, team: season.get('team') || null, watched: !!watchedAt };
  }

  async function watched(who) {
    const s = await openState();
    if (s.open !== true || !s.sid) return note('Not yet.');
    const { ref, data } = await personDoc(s.sid, who);
    if (!data) return { ok: true };
    await db.runTransaction(async (tx) => {
      const had = await tx.get(ref);
      if (had.exists && !had.get('watchedAt')) tx.update(ref, { watchedAt: clock() });
    });
    return { ok: true };
  }

  // A device's minutes with the app open, for your own Wrapped.
  async function time(body, who) {
    const sent = cleanDays(body.days, teamDay(clock()));
    if (!DEVICE_RE.test(String(body.dev || '')) || !who.me) return { ok: false };
    const ref = db.doc(`appTime/${personId(who.me)}`);
    await db.runTransaction(async (tx) => {
      const days = mergeDays((await tx.get(ref)).get('days'), body.dev, sent);
      if (days) tx.set(ref, { name: who.me, days });
    });
    return { ok: true };
  }

  async function preview(body, who) {
    if (!who.admin) return note('Only team management can do that.');
    const now = clock();
    const s = await openState();
    const start = body.start ? String(body.start) : s.open && s.from ? s.from : defaultStart(now, await firstShift(teamMidnight(seasonFloor(now))));
    const win = seasonWindow(start, now);
    if (win.error) return note(win.error);
    const r = computeWrapped(await gather(win, who.rename));
    return { ok: true, win: { sid: win.sid, from: win.from, to: win.to }, start, people: onlyMyTime(r.people, who.me), team: r.team, open: s.open === true };
  }

  // The #general post and everyone's notification, once per season (also
  // when a tap finds it already open but a first try stopped before this).
  async function tellAll(w, who, now) {
    const seasonRef = db.doc(`wrapped/${w.sid}`);
    const post = db.doc(`channels/${WRAPPED_CONV}/messages/${WRAPPED_POST(w.sid)}`);
    const tell = await db.runTransaction(async (tx) => {
      const [p, season] = await Promise.all([tx.get(post), tx.get(seasonRef)]);
      if (!season.exists || season.get('told') === true) return false;
      // Made if it isn't there, or put back if something else took its id.
      const ours = p.exists && p.get('bot') === true && p.get('cmd')?.key === shareKey(w.sid);
      if (!ours)
        tx.set(post, {
          text: 'The season Wrapped is here! 🎁 Your season, slide by slide.',
          by: 'Trotbot',
          byUid: 'trotbot',
          bot: true,
          at: now,
          four: true,
          cmd: { name: 'share', key: shareKey(w.sid), ...newsCard(w) },
          mentions: [],
          taskIds: [],
          replyTo: null,
          photo: null,
          reactions: {},
        });
      tx.update(seasonRef, { told: true });
      return true;
    });
    if (tell) {
      const people = [...new Set((await db.collection(`wrapped/${w.sid}/people`).select('name').get()).docs.map((d) => d.get('name')))];
      const notes = [];
      for (const to of people) if (to && (await v4For(to))) notes.push({ to, ...openNote(w), by: who.me });
      await notify(notes);
    }
  }

  async function open(body, who) {
    if (!who.admin) return note('Only team management can do that.');
    const now = clock();
    const win = seasonWindow(String(body.start || ''), now);
    if (win.error) return note(win.error);
    const tooShort = openProblem(win);
    if (tooShort) return note(tooShort);
    const lock = token();
    const ref = db.doc(DOC);
    // Take the lock (or find it open already, or someone else opening it).
    const took = await db.runTransaction(async (tx) => {
      const s = (await tx.get(ref)).data() || {};
      if (s.open === true) return { already: true, win: winOf(s) };
      if (s.lock && now - (Number(s.lockAt) || 0) < OPEN_LOCK_MS) return { busy: true };
      tx.set(ref, { ...s, lock, lockAt: now, lockBy: who.me }, { merge: false });
      return { took: true };
    });
    if (took.already) {
      await tellAll(took.win, who, now);
      return { ok: true, already: true, win: took.win };
    }
    if (took.busy) return { ok: true, already: true, busy: true, ...note('Opening now.', 'Someone on team management is opening it right now.') };
    // Opened before (then closed): the same numbers as then.
    const seasonRef = db.doc(`wrapped/${win.sid}`);
    let w = { sid: win.sid, from: win.from, to: win.to };
    const letGo = () =>
      db.runTransaction(async (tx) => {
        const s = (await tx.get(ref)).data() || {};
        if (s.lock === lock) tx.update(ref, { lock: '', lockAt: 0 });
      });
    try {
      const had = await seasonRef.get();
      // (unless there was nothing in them: then they're worked out again)
      if (had.exists && !emptySeason(had.get('team'))) w = { sid: win.sid, from: had.get('from'), to: had.get('to') };
      else {
        const r = computeWrapped(await gather(win, who.rename));
        const nothing = openProblem(win, r.team);
        if (nothing) {
          await letGo();
          return note(nothing);
        }
        const writes = Object.entries(r.people).map(([name, stats]) => [db.doc(`wrapped/${win.sid}/people/${personId(name)}`), stats]);
        for (let i = 0; i < writes.length; i += 400) {
          const batch = db.batch();
          for (const [d, stats] of writes.slice(i, i + 400)) batch.set(d, stats);
          await batch.commit();
        }
        // Last, so a half-finished try is worked out again next time. Not told
        // yet: news of an empty one wasn't news of this.
        await seasonRef.set({ team: r.team, from: win.from, to: win.to, at: now, by: who.me, told: false });
      }
    } catch (e) {
      // Let go of the lock, so the next tap can try again.
      await letGo();
      throw e;
    }
    // Open it, if the lock is still ours.
    const opened = await db.runTransaction(async (tx) => {
      const s = (await tx.get(ref)).data() || {};
      if (s.open === true) return false;
      if (s.lock !== lock) return false;
      tx.set(ref, { open: true, sid: w.sid, from: w.from, to: w.to, openedAt: now, openedBy: who.me, closedAt: 0, lock: '', lockAt: 0 });
      return true;
    });
    if (!opened) {
      const s = await openState();
      if (s.open === true) await tellAll(winOf(s), who, now);
      return { ok: true, already: true, win: winOf(s) };
    }
    await tellAll(w, who, now);
    return { ok: true, win: w };
  }

  async function close(who) {
    if (!who.admin) return note('Only team management can do that.');
    const ref = db.doc(DOC);
    return db.runTransaction(async (tx) => {
      const s = (await tx.get(ref)).data() || {};
      if (s.open !== true) return { ok: true, already: true };
      tx.update(ref, { open: false, closedAt: clock(), closedBy: who.me });
      return { ok: true };
    });
  }

  // A card of your season in #general or a DM: built here from the stored
  // numbers, one per place per person.
  async function share(body, who) {
    const s = await openState();
    if (s.open !== true || !s.sid) return note('Not yet.');
    const conv = String(body.conv || WRAPPED_CONV);
    const place = sharePlace(conv);
    if (!place || (place.channel && place.channel !== WRAPPED_CONV)) throw new HttpsError('invalid-argument', 'Where?');
    const controls = (await db.doc('settings/controls').get()).data() || {};
    if (place.dm) {
      if (!who.owner && (controls.off || []).includes('dms')) return note('Not here.', 'Direct messages are off right now.');
      const people = ((await db.doc(`dms/${place.dm}`).get()).get('people') || []).map(who.rename);
      if (!people.includes(who.me)) return note('Not here.');
    } else if (!who.owner && (controls.channelsOff || []).includes(conv)) return note('Not here.', 'This channel is off right now.');
    const { data } = await personDoc(s.sid, who);
    if (!data || data.empty) return note('Nothing to share yet.', 'Your Wrapped has no numbers in it.');
    const win = winOf(s);
    const card = shareCard(data, win);
    const id = shareMsgId(s.sid, personId(who.me));
    const ref = db.doc(`${place.col}/${id}`);
    const dmRef = place.dm ? db.doc(`dms/${place.dm}`) : null;
    return db.runTransaction(async (tx) => {
      const had = await tx.get(ref);
      // Already shared here (a message someone else put under its id is replaced).
      if (had.exists && had.get('cmd')?.key === shareKey(s.sid) && had.get('by') === who.me) return { ok: true, already: true, id, conv };
      const at = clock();
      const text = `${card.line} 🎁`;
      tx.set(ref, { text, by: who.me, byUid: who.uid, at, cmd: { name: 'share', key: shareKey(s.sid), ...card }, mentions: [], taskIds: [], replyTo: null, reactions: {}, photo: null, four: true });
      if (dmRef) tx.update(dmRef, { lastAt: at, lastBy: who.me, lastText: text.slice(0, 120) });
      return { ok: true, id, conv };
    });
  }

  const wrapped = onCall({ maxInstances: 5, invoker: 'public', timeoutSeconds: 300, memory: '1GiB' }, async (req) => {
    const who = await caller(req);
    const body = req.data || {};
    if (!(await v4For(who.me))) return note(SOON);
    const a = body.action;
    if (a === 'mine') return mine(who);
    if (a === 'watched') return watched(who);
    if (a === 'share') return share(body, who);
    if (a === 'time') return time(body, who);
    if (a === 'preview') return preview(body, who);
    if (a === 'open') return open(body, who);
    if (a === 'close') return close(who);
    throw new HttpsError('invalid-argument', 'What do you want to do?');
  });

  return { wrapped };
}

// A game card's names as the people's names now (shared/arcadeHome.js resultOf reads them).
function fixCard(m, fix) {
  const g = m.cmd?.game;
  const game =
    g && typeof g === 'object'
      ? {
          ...g,
          a: fix(g.a),
          b: fix(g.b),
          winner: fix(g.winner),
          solver: fix(g.solver),
          ...(Array.isArray(g.crew) && { crew: g.crew.map(fix) }),
          ...(Array.isArray(g.seats) && { seats: g.seats.map((x) => ({ ...x, name: fix(x?.name) })) }),
          ...(Array.isArray(g.results) && { results: g.results.map((x) => ({ ...x, name: fix(x?.name) })) }),
        }
      : g;
  return { ...m, by: fix(m.by), cmd: { ...m.cmd, ...(game && { game }), ...(m.cmd.to && { to: fix(m.cmd.to) }) } };
}
