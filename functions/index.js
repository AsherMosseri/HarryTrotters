// Notifications for the task board. Each one is written to the person's
// inbox (the 🔔 on the site) and pushed to every device they turned
// notifications on for.
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { fetchPage, firstLink, readPreview } from './preview.js';
import {
  AWARD_CAPS,
  betTooBig,
  stakeOf,
  bigWinLine,
  capWin,
  cappedText,
  earnBalance,
  scaledPay,
  coinSettings,
  coinsByName,
  coinTasks,
  freshWallet,
  giftEntry,
  groupGiftEntries,
  oldBankIds,
  prizeEntry,
  adPrizeOff,
  teamDay,
} from './shared/coins.js';
import { GROUP_MAX, groupLabel, groupsIn, resolveTargets } from './shared/groups.js';
import { groupTeam } from './groups.js';
import * as casino from './shared/casino.js';
import * as arcade from './shared/arcade.js';
import * as tourney from './shared/tournament.js';
import * as empire from './shared/empire.js';
import { ARCADE, ARCADE_NOTE, blocked, isOff, serverGroup } from './shared/commandRules.js';
import { awardCoins, prepareAward, setAwardAliases, setEarnBalance } from './award.js';
import { earnFunctions } from './earn.js';
import { bankStore } from './bankStore.js';
import { CODE_BANKS } from './banks/data.js';
import * as fun from './shared/funGames.js';
import * as mines from './shared/minesweeper.js';
import { newSeed, secureRandom } from './shared/rng.js';
import { OWNER, PASSWORD_MIN, SUBTEAMS, cleanName, isManagerName, isOwner, knownName, memberOk, nameKey, onTeam, sameName } from './shared/team.js';
import { managersFrom, signInList } from './shared/roster.js';
import { signInFunctions } from './signin.js';
import { PW_LOCK_MS, PW_TRIES, nameTry, rosterMatch } from './shared/signin.js';
import { managerFunctions } from './managers.js';
import {
  TEAM_NUMBER,
  alreadyAlerted,
  competitionOnFor,
  fromSchedule,
  eventMatchOf,
  zonedMs as eventMs,
  queueAlertText,
  queueAlertsDue,
  rankOf,
  scoreOf,
  endgameOf,
  withEndgame,
  officialOurs,
  seasonOf,
} from './shared/matches.js';
import { rankingFromApi, teamFromApi } from './shared/scout.js';
import { asksOn, scheduledCheckinFields } from './shared/checkin.js';
import { dueReminderDays } from './shared/tasks.js';
import { loadTeamDays } from './teamDays.js';
import { inactiveSet, teamActivity } from './shared/activity.js';
import { marketFunctions } from './market.js';
import { coinCheckFunctions } from './coincheck.js';
import { disputeFunctions } from './disputes.js';
import * as challenge from './shared/challenge.js';
import * as battles from './shared/battles.js';
import { levelOf, totalXp, petsIn } from './shared/pets.js';
import { withXp } from './shared/petxp.js';
import { petEventFunctions } from './petevents.js';
import { petDeathFunctions } from './petdeath.js';
import { lifeFunctions } from './life.js';
import { learnFunctions } from './learn.js';
import { channelFunctions } from './channels.js';
import { loanFunctions } from './loans.js';
import { coinRequestFunctions } from './coinRequests.js';
import { buddyFunctions } from './buddy.js';
import { nameFunctions } from './names.js';
import { buddyBlocks, lockNote } from './shared/buddy.js';
import { moveArcadeFunctions } from './moveArcade.js';
import { arcadeShareFunctions } from './arcadeShare.js';
import { labLogFunctions } from './labLogTools.js';
import { wrappedFunctions } from './wrapped.js';
import { LAB_CONV, commentNotes, validLogId } from './shared/labPage.js';
import { apiFunction } from './api.js';
import { checklistFunctions } from './checklists.js';
import { wishlistFunctions } from './wishlist.js';
import { kudosFunctions } from './kudos.js';
import { refreshTeams, teamStatsFunctions } from './teamStats.js';
import { coinsText } from './shared/coinText.js';
import { autoShiftFunctions } from './autoshift.js';
import { checkinFunctions } from './checkin.js';
import { coinSeasonFunctions } from './coinSeason.js';
import { usageFunctions } from './usage.js';
import { goalFunctions } from './goals.js';
import { weeklyFunctions } from './weekly.js';
import { v4Functions } from './v4.js';
import { newRequestTitle, requestNews } from './shared/feedback.js';
import { renameFunctions } from './renames.js';
import { jackpotFunctions } from './jackpot.js';
import { ftcFunctions } from './ftc.js';
import { donePostFunctions } from './doneposts.js';
import { scoutFeedFunctions } from './scoutFeed.js';
import * as jackpot from './shared/jackpot.js';
import { SOON, V4_GAMES } from './shared/v4.js';

// Functions run next to the database. The deploy workflow writes location.json
// from the database's location; nam5 (the US multi-region) pairs with us-central1.
function region() {
  try {
    const { firestore } = JSON.parse(readFileSync(new URL('./location.json', import.meta.url)));
    return { nam5: 'us-central1', nam7: 'us-central1', eur3: 'europe-west1' }[firestore] || firestore;
  } catch {
    return 'us-central1';
  }
}
setGlobalOptions({ region: region(), maxInstances: 5 });

initializeApp();
const db = getFirestore();

const TIME_ZONE = 'America/New_York';
// The question banks (Learn, the daily question, /trivia, /hangman): from
// Firestore's quizBanks, with the code's copy as the fallback until step 2
// (functions/banks/data.js). One cache per instance.
const quizBanks = bankStore(db, { fallback: CODE_BANKS, log: (msg, info) => logger.info(msg, info) });

// Same as personId in src/data/diff.js: the inbox doc id for a name.
const personId = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function renamer() {
  const snap = await db.doc('settings/names').get();
  const all = { ...(snap.get('renames') || {}) };
  const rename = (name) => {
    let n = name;
    for (let i = 0; i < 10 && all[n] && all[n] !== n; i++) n = all[n];
    return n;
  };
  // Every name someone has gone by (their current one first).
  rename.aliases = (name) => [name, ...Object.keys(all).filter((k) => k !== name && rename(k) === name)];
  return rename;
}

// Team management (shared/roster.js): the owner and settings/managers' names
// (only the owner if that doc doesn't exist). Read again after 30 seconds;
// fresh: read it now (sign-in, where a stale list would hand out or keep
// team management's powers after the owner changed it).
let managersCache = { at: 0, list: null };
async function teamManagers(fresh = false) {
  if (!fresh && managersCache.list && Date.now() - managersCache.at < 30000) return managersCache.list;
  const snap = await db.doc('settings/managers').get();
  managersCache = { at: Date.now(), list: managersFrom(snap.exists ? snap.data() : null) };
  return managersCache.list;
}

// Same as REQUESTS_TO in src/config.js: who feature requests go to (the
// owner; shared/team.js isOwner is the one check of who he is).
const REQUESTS_TO = OWNER;

// 4.0 (functions/v4.js): on for the owner, and for everyone once he launches
// it (settings/controls.v4Live). v4For gates everything from 3.13–3.15;
// rulesFor(name) is the coin rules every check of that person's coins uses.
const v4 = v4Functions({ db, owner: REQUESTS_TO, renamer });
const { v4For, rulesFor } = v4;
// Each of these people's coin rules: { name: rules }.
async function rulesBy(names) {
  const list = [...new Set(names.filter(Boolean))];
  return Object.fromEntries(await Promise.all(list.map(async (n) => [n, await rulesFor(n)])));
}

const first = (name) => (name || 'Someone').split(' ')[0];
const clip = (text, n = 180) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

// Message text without formatting marks, for notifications.
function plainText(text) {
  return text
    .replace(/\|\|[\s\S]*?\|\|/g, '(spoiler)')
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/^(#{1,3}|-#|>)\s+/gm, '')
    .replace(/(\*\*\*|\*\*|__|~~|\*|_|`)(\S(?:[\s\S]*?\S)?)\1/g, '$2')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function messagePreview(m) {
  if (m.cmd?.line) return clip(m.cmd.line);
  if (m.poll) return `📊 ${clip(m.poll.question)}`;
  if (m.sticker) return `sent a sticker: ${m.sticker.name}`;
  if (m.files?.length && !m.text) return `📎 ${m.files[0].name}`;
  if (m.text) return clip(plainText(m.text));
  if (m.gif) return 'sent a GIF';
  if (m.photo) return 'sent a photo';
  return '';
}

// Writes inbox items and sends pushes. notes: [{ to, type, title, body, open, by, icon?, quiet? }]
async function notify(notes) {
  if (!notes.length) return;
  const rename = await renamer();
  const batch = db.batch();
  const at = Date.now();
  for (const n of notes) {
    const { to, quiet, actions: _actions, ...item } = n; // quiet and actions only matter for the push below
    batch.set(
      db
        .collection('inbox')
        .doc(personId(rename(to)))
        .collection('items')
        .doc(),
      { ...item, at, read: false },
    );
  }
  await batch.commit();

  // Whose phone is it? Trust the device's member record (the name it joined
  // with, mapped to the current spelling), not the name the device sent.
  const tokens = await db.collection('pushTokens').get();
  const uids = [...new Set(tokens.docs.map((t) => t.get('uid')).filter(Boolean))];
  const members = uids.length ? await db.getAll(...uids.map((uid) => db.doc(`members/${uid}`))) : [];
  const nameByUid = new Map(members.filter((m) => m.exists).map((m) => [m.id, m.get('name')]));
  const byPerson = new Map();
  const stale = [];
  for (const t of tokens.docs) {
    const name = nameByUid.get(t.get('uid'));
    // The device left the team (Switch): stop sending to it.
    if (!name) {
      stale.push(t.id);
      continue;
    }
    const person = rename(name);
    byPerson.set(person, [...(byPerson.get(person) || []), t.id]);
  }
  // How many unread notifications each person has now, for the number on the
  // app's Home Screen icon (the service worker sets it when the push arrives).
  const unreadOf = new Map();
  const unreadFor = async (person) => {
    if (!unreadOf.has(person))
      unreadOf.set(
        person,
        // Same window the app shows (the newest 40), so the icon number matches the bell.
        await db
          .collection('inbox')
          .doc(personId(person))
          .collection('items')
          .orderBy('at', 'desc')
          .limit(40)
          .get()
          .then((snap) => snap.docs.filter((d) => d.get('read') === false).length)
          .catch(() => 0),
      );
    return unreadOf.get(person);
  };
  for (const n of notes) {
    if (n.quiet) continue; // inbox only (no buzz at night)
    const list = byPerson.get(rename(n.to)) || [];
    if (!list.length) continue;
    const badge = String(await unreadFor(rename(n.to)));
    // Data-only, so the site's service worker decides how to show it.
    const res = await getMessaging().sendEachForMulticast({
      tokens: list,
      // actions: buttons where the phone shows them (public/sw.js): [{ id, title, open? , post? }].
      data: { title: n.title, body: n.body || '', open: n.open || '', tag: n.tag || n.open || n.type, badge, ...(n.actions?.length && { actions: JSON.stringify(n.actions) }) },
      webpush: { headers: { Urgency: 'high', TTL: String(24 * 3600) } },
    });
    res.responses.forEach((r, i) => {
      const code = r.error?.code || '';
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') stale.push(list[i]);
      else if (r.error) logger.warn('push failed', code, r.error.message);
    });
  }
  await Promise.all(stale.map((t) => db.collection('pushTokens').doc(t).delete()));
}

// Each person's notification setting for a conversation: 'all', 'mentions',
// or 'none' (from their profile; announcements and DMs default to 'all').
async function notifyLevels(rename) {
  const snap = await db.collection('profiles').get();
  const latest = new Map();
  for (const d of snap.docs) {
    const name = rename(d.get('name') || '');
    const prev = latest.get(name);
    if (name && (!prev || (d.get('updatedAt') || 0) > (prev.get('updatedAt') || 0))) latest.set(name, d);
  }
  return (name, conv, fallback) => latest.get(name)?.get('notify')?.[conv] || fallback;
}

// Announcements go to everyone; @mentions (people, @subteam, @everyone) to the
// people mentioned; "All messages" channels to everyone who chose that.
export const onChatMessage = onDocumentCreated('channels/{channelId}/messages/{messageId}', async (event) => {
  const m = event.data?.data();
  // A card moved into #arcade (moveToArcade) is old news: nobody is told again.
  if (!m || m.deleted || m.moved) return;
  const { channelId } = event.params;
  // The Lab log page (4.0): a log's reactions message tells nobody, and a
  // comment on a log tells its author and the people it names (labLogComment).
  if (channelId === LAB_CONV && m.labEntry === true) return;
  if (channelId === LAB_CONV && m.four === true && !m.bot && validLogId(m.labLog) && (await labLogComment(m))) return;
  const rename = await renamer();
  const level = await notifyLevels(rename);
  const sender = rename(m.by || '');
  const open = `chat:${channelId}`;
  // A private channel (privateChannels) only tells its own members.
  const priv = await db.doc(`privateChannels/${channelId}`).get();
  const members = priv.exists ? new Set((priv.get('members') || []).map(rename)) : null;
  const channel = (priv.exists ? priv : await db.doc(`channels/${channelId}`).get()).get('name') || channelId;
  const announce = channelId === 'announcements';
  const mentioned = new Set((m.mentions || []).map(rename));
  const how = m.everyone ? '@everyone' : m.roles?.length ? `@${m.roles[0]}` : 'you';
  const body = messagePreview(m);

  const people = new Set([...mentioned]);
  const peopleDocs = (await db.collection('people').get()).docs;
  for (const p of peopleDocs) people.add(rename(p.get('name') || ''));
  // A required poll asks everyone but inactive members (shared/activity.js),
  // so they aren't nagged about it either.
  const skip = announce && m.poll?.required && !m.poll.closed ? await inactiveNames(rename, [...people], peopleDocs) : new Set();
  const notes = [];
  for (const to of people) {
    if (!to || to === sender || (members && !members.has(to)) || skip.has(to)) continue;
    const wants = level(to, channelId, announce ? 'all' : 'mentions');
    if (wants === 'none') continue;
    // A post that came with 4.0 (Trotbot's Done today, a milestone shout-out)
    // is hidden from people without it, so they aren't told about it either.
    if (m.four === true && !(await v4For(to))) continue;
    if (announce) notes.push({ to, type: 'announcement', title: `Announcement from ${first(sender)}`, body, open, by: sender });
    else if (mentioned.has(to))
      notes.push({ to, type: 'mention', title: `${first(sender)} mentioned ${how} in #${channel}`, body, open, by: sender });
    else if (wants === 'all')
      notes.push({ to, type: 'message', title: `${first(sender)} in #${channel}`, body, open, by: sender, tag: open });
  }
  await notify(notes);
});

// A comment on a lab log (4.0, shared/labPage.js commentNotes): its author
// hears about it (unless #lab-log is set to Nothing), the people it names
// hear they were, and anyone on All messages for #lab-log hears it too. The
// link opens that log on the Lab log page. Nobody without 4.0 is told (they
// don't see comments). false when the log isn't there (then it's told like
// any message).
async function labLogComment(m) {
  const log = await db.doc(`labLogs/${m.labLog}`).get();
  if (!log.exists) return false;
  const rename = await renamer();
  const level = await notifyLevels(rename);
  const people = (await db.collection('people').get()).docs.map((p) => rename(p.get('name') || '')).filter(Boolean);
  const notes = commentNotes({
    m: { ...m, mentions: (m.mentions || []).map(rename) },
    logId: m.labLog,
    author: rename(log.get('person') || ''),
    sender: rename(m.by || ''),
    people,
    level: (name) => level(name, LAB_CONV, 'mentions'),
  });
  const told = [];
  for (const n of notes) if (await v4For(n.to)) told.push(n);
  await notify(told);
  return true;
}

// DMs go to the other people in the DM (unless they turned that DM off).
export const onDmMessage = onDocumentCreated('dms/{dmId}/messages/{messageId}', async (event) => {
  const m = event.data?.data();
  if (!m || m.deleted) return;
  const { dmId } = event.params;
  const dm = (await db.doc(`dms/${dmId}`).get()).data();
  if (!dm) return;
  const rename = await renamer();
  const level = await notifyLevels(rename);
  const sender = rename(m.by || '');
  const conv = `dm:${dmId}`;
  const group = dm.people.length > 2;
  const title = group
    ? `${first(sender)} in ${dm.name || dm.people.map(rename).map(first).join(', ')}`
    : `${first(sender)} sent you a message`;
  const to = [...new Set(dm.people.map(rename))].filter((n) => n && n !== sender && level(n, conv, 'all') !== 'none');
  // A post that came with 4.0 (an Arcade share card) isn't shown without it, so nobody is told about it.
  const told = m.four === true ? (await Promise.all(to.map(async (n) => ((await v4For(n)) ? n : '')))).filter(Boolean) : to;
  await notify(told.map((n) => ({ to: n, type: 'dm', title, body: messagePreview(m), open: `chat:${conv}`, by: sender, tag: conv })));
});

// Feature requests go to REQUESTS_TO. The person who asked hears back when
// the status changes or someone replies.
// With 4.0 they're "Feedback" (shared/feedback.js has the words).
export const onFeatureRequest = onDocumentWritten('requests/{id}', async (event) => {
  const after = event.data?.after?.data();
  if (!after) return;
  const before = event.data?.before?.data();
  const rename = await renamer();
  const by = rename(after.by || '');
  const open = `requests:${event.params.id}`;
  if (!before) {
    const to = rename(REQUESTS_TO);
    if (to !== by) await notify([{ to, type: 'request', title: newRequestTitle(first(by), after, await v4For(to)), body: clip(after.text), open, by }]);
    return;
  }
  const actor = rename(after.updatedBy || '');
  const replied = after.reply && after.reply !== before.reply;
  const moved = after.status !== before.status && requestNews(after.status);
  if ((!replied && !moved) || !by || actor === by) return;
  await notify([
    {
      to: by,
      type: 'request',
      title: moved ? requestNews(after.status, await v4For(by)) : `${first(actor)} replied to your ${(await v4For(by)) ? 'feedback' : 'idea'}`,
      body: clip(replied ? `${first(actor)}: ${plainText(after.reply)}` : after.text),
      open,
      by: actor,
    },
  ]);
});

// Link previews: the server fetches the first link's title, description, and
// image (see preview.js).
async function previewFor(event) {
  const after = event.data?.after?.data();
  if (!after || after.deleted || after.preview === false) return;
  const before = event.data?.before?.data();
  if (after.moved && !before) return;
  if (before && before.text === after.text) return;
  const url = firstLink(after.text);
  if (!url) {
    if (after.preview) await event.data.after.ref.update({ preview: null });
    return;
  }
  if (after.preview?.url === url) return;
  let preview = null;
  try {
    const page = await fetchPage(url);
    preview = readPreview(page.html, url);
  } catch (e) {
    logger.info('no preview', url, e.message);
  }
  await event.data.after.ref.update({ preview });
}
// The shutdown chats: a teammate's message goes to Asher, and Asher's reply
// goes to that teammate (it opens to the shutdown screen, where the chat is).
export const onShutdownReply = onDocumentCreated('shutdownReplies/{id}', async (event) => {
  const r = event.data?.data();
  if (!r?.text) return;
  const rename = await renamer();
  const by = rename(r.name || '');
  const person = rename(r.person || r.name || '');
  const owner = rename(REQUESTS_TO);
  if (by === owner) {
    if (person && person !== owner)
      await notify([{ to: person, type: 'shutdown', title: `${first(by)} replied`, body: clip(r.text), open: 'shutdown', by }]);
    return;
  }
  await notify([{ to: owner, type: 'shutdown', title: `${first(by)} replied to the shutdown`, body: clip(r.text), open: 'shutdown', by }]);
});

export const channelLinkPreview = onDocumentWritten('channels/{channelId}/messages/{messageId}', previewFor);
export const dmLinkPreview = onDocumentWritten('dms/{dmId}/messages/{messageId}', previewFor);

// Someone new on a task's assignee list (not the person who added them).
export const onTaskAssigned = onDocumentWritten('tasks/{taskId}', async (event) => {
  const after = event.data?.after?.data();
  if (!after || after.deletedAt || after.status === 'done') return;
  const before = event.data?.before?.data();
  const rename = await renamer();
  // Renames rewrite assignee lists; mapping both sides keeps those quiet.
  const had = new Set((before?.assignees || []).map(rename));
  const actor = rename((before ? after.updatedBy : after.createdBy) || '');
  const added = [...new Set((after.assignees || []).map(rename))].filter((n) => n && !had.has(n) && n !== actor);
  const due = after.dueDate ? ` · due ${formatDate(after.dueDate)}` : '';
  await notify(
    added.map((to) => ({
      to,
      type: 'assigned',
      title: `${first(actor)} gave you a task`,
      body: `${after.title || 'Untitled task'}${due}`,
      open: `task:${event.params.taskId}`,
      by: actor,
    })),
  );
});

// Inactive members (shared/activity.js, the same rule as the app): 3 weeks
// with no lab time, or marked inactive on the Roster. Lab check-ins and
// required polls don't ask them, so they aren't notified about those. Only
// those nags: everything else (and their coins) stays the same.
// names: current names; peopleDocs: the people collection if already read.
async function inactiveNames(rename, names, peopleDocs = null) {
  const [shifts, people, roles, team] = await Promise.all([
    db.collection('shifts').get(),
    peopleDocs || db.collection('people').get().then((q) => q.docs),
    db.collection('roles').get(),
    db.doc('settings/team').get(),
  ]);
  const activity = teamActivity(names, {
    managers: await teamManagers(),
    shifts: shifts.docs.map((d) => d.data()),
    people: people.map((d) => d.data()),
    roles: roles.docs.map((d) => d.data()),
    overrides: team.get('inactive') || null,
    rename,
  });
  return inactiveSet(activity);
}

// The check-in's notification and its one-tap buttons (functions/checkin.js):
// with 4.0 it says your usual answer and opens Today's card.
const checkinActUrl = () => {
  let project = process.env.GCLOUD_PROJECT || '';
  try {
    project = project || JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId || '';
  } catch {
    /* no config: no buttons */
  }
  return project ? `https://${region()}-${project}.cloudfunctions.net/checkinAct` : '';
};
const checkin = checkinFunctions({ db, renamer, v4For, actUrl: checkinActUrl });
export const { checkinAct } = checkin;

// A new lab check-in: everyone gets a notification to answer it (the app
// also asks when it opens), but inactive members (above), who aren't asked.
export const onCheckin = onDocumentCreated('checkins/{id}', async (event) => {
  const c = event.data?.data();
  if (!c) return;
  const rename = await renamer();
  const by = rename(c.by || '');
  const peopleDocs = (await db.collection('people').get()).docs;
  const people = new Set(peopleDocs.map((p) => rename(p.get('name') || '')));
  const away = await inactiveNames(rename, [...people], peopleDocs);
  const to = [...people].filter((n) => n && n !== by && !away.has(n));
  await notify(await checkin.notesFor(c, event.params.id, to, by, rename));
});

// Asking to add a missed shift or make one longer (Shifts): team management
// hears about it, and the person hears back when it's approved or declined.
export const onShiftRequest = onDocumentWritten('shiftRequests/{id}', async (event) => {
  const before = event.data?.before?.data();
  const r = event.data?.after?.data();
  if (!r) return;
  const rename = await renamer();
  const person = rename(r.person || '');
  const when = `${formatDate(nyDay(r.start))} · ${clock(r.start)}–${clock(r.end)}`;
  if (!before) {
    const managers = new Set((await teamManagers()).map(rename));
    managers.delete(person);
    await notify(
      [...managers].map((to) => ({
        to,
        type: 'shift',
        title: r.kind === 'add' ? `${first(person)} asks to add a shift` : `${first(person)} asks to make a shift longer`,
        body: `${when}. Approve or decline it in Shifts.`,
        open: 'view:shifts',
        by: person,
      })),
    );
  } else if (before.status === 'pending' && (r.status === 'approved' || r.status === 'declined')) {
    const by = rename(r.decidedBy || '');
    if (by === person) return;
    await notify([
      {
        to: person,
        type: 'shift',
        title: `${first(by)} ${r.status} your ${r.kind === 'add' ? 'missed shift' : 'longer shift'}`,
        body: when,
        open: 'view:shifts',
        by,
      },
    ]);
  }
});

// Shifts, every 15 minutes:
// - clocked in 4+ hours: "Still at the lab?" (once per shift)
// - still running from before today (New York time): ended at the person's
//   last activity in the app, marked autoEnded, and they're told
// - a planned shift starting within the hour: reminds everyone who said "I'm in"
const HOUR = 3600000;
const zoneParts = (ms) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(ms)
      .map((p) => [p.type, p.value]),
  );
// ms for a wall-clock date ('YYYY-MM-DD') and time ('HH:MM') in TIME_ZONE.
function zonedMs(date, time) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = zoneParts(guess);
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return guess - (shown - guess);
}
const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });
const span = (ms) => `${Math.floor(ms / HOUR)}h ${String(Math.floor((ms % HOUR) / 60000)).padStart(2, '0')}m`;

// The lab log (src/labLog.js): #lab-log has one Trotbot post per day, made
// with the day's first log. It shows everyone's logs live; this keeps the
// list of who logged (for the preview and notifications) up to date.
export const onLabLog = onDocumentWritten('labLogs/{id}', async (event) => {
  const log = event.data?.after?.data() || event.data?.before?.data();
  const day = log?.day;
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  const logs = await db.collection('labLogs').where('day', '==', day).get();
  const people = [...new Set(logs.docs.map((d) => d.get('person')).filter(Boolean))];
  const ref = db.doc(`channels/lab-log/messages/labday-${day}`);
  await db.runTransaction(async (tx) => {
    const post = await tx.get(ref);
    const text = `🧪 Lab log: ${people.join(', ')}`.slice(0, 400);
    if (post.exists) tx.update(ref, { text, 'cmd.people': people });
    else if (people.length)
      tx.set(ref, {
        text,
        by: 'Trotbot',
        byUid: 'trotbot',
        bot: true,
        at: Date.now(),
        cmd: { name: 'labday', day, people },
        mentions: [],
        taskIds: [],
        replyTo: null,
        reactions: {},
        photo: null,
      });
  });
});

export const shiftChecks = onSchedule({ schedule: 'every 15 minutes', timeZone: TIME_ZONE }, async () => {
  const now = Date.now();
  const rename = await renamer();
  const notes = [];
  const today = localDate(0);
  const midnight = zonedMs(today, '00:00');

  const open = await db.collection('shifts').where('end', '==', null).get();
  let lastActive = null;
  for (const s of open.docs) {
    const shift = s.data();
    const to = rename(shift.person || '');
    if (!to) continue;
    if (shift.start < midnight) {
      if (!lastActive) {
        lastActive = new Map();
        // Whose device it is comes from its members doc (presence docs are the
        // device's own writing, name included).
        const seen = (await db.collection('presence').get()).docs;
        const devices = seen.length ? await db.getAll(...seen.map((p) => db.doc(`members/${p.id}`))) : [];
        const nameOf = new Map(devices.filter((m) => m.exists).map((m) => [m.id, m.get('name') || '']));
        for (const p of seen) {
          const name = rename(nameOf.get(p.id) || '');
          if (!name) continue;
          lastActive.set(name, Math.max(lastActive.get(name) || 0, p.get('at') || 0, p.get('typingAt') || 0));
        }
      }
      const seen = lastActive.get(to) || 0;
      // Last seen in the app during the shift, else a 4-hour shift (never past midnight).
      const end = seen > shift.start && seen < midnight ? seen : Math.min(shift.start + 4 * HOUR, midnight);
      await s.ref.update({ end, autoEnded: true });
      notes.push({
        to,
        type: 'shift',
        title: 'Your shift was ended automatically',
        body: `Ended at ${clock(end)} (${span(end - shift.start)}). Tap to fix it if that's wrong. The app will ask what you did when you open it.`,
        open: 'view:shifts',
      });
    } else if (now - shift.start >= 4 * HOUR && !shift.reminded) {
      await s.ref.update({ reminded: true });
      notes.push({
        to,
        type: 'shift',
        title: 'Still at the lab?',
        body: `You've been clocked in for ${span(now - shift.start)}. Tap to end your shift.`,
        open: 'shift:end',
        tag: `shift-${s.id}`,
      });
    }
  }

  const plans = await db
    .collection('shiftPlans')
    .where('date', 'in', [today, localDate(1)])
    .get();
  for (const p of plans.docs) {
    const plan = p.data();
    if (plan.reminded || !plan.start) continue;
    const at = zonedMs(plan.date, plan.start);
    if (at - now > HOUR || at < now) continue;
    await p.ref.update({ reminded: true });
    const going = Object.entries(plan.people || {})
      .filter(([, v]) => v === 'in')
      .map(([n]) => rename(n));
    for (const to of new Set(going))
      notes.push({
        to,
        type: 'shift',
        title: `${plan.title || 'Shift'} starts at ${clock(at)}`,
        body: `${plan.subteam ? `${plan.subteam} · ` : ''}Until ${clock(zonedMs(plan.date, plan.end || plan.start))}`,
        open: 'view:shifts',
      });
  }
  await notify(notes);
});

// Lab check-ins on a schedule (Shifts → Lab check-in → Repeat): on the chosen
// days or every school day (shared/checkin.js, shared/school.js), at the
// chosen time (New York time), once a day, except days team management
// skipped (or marked every time of as not available, shared/checkin.js).
// Skipped when the day already has a check-in, and if it's more than 6
// hours past the time (so a late deploy doesn't ask at night). onCheckin
// then notifies everyone.
export const scheduledCheckin = onSchedule({ schedule: 'every 15 minutes', timeZone: TIME_ZONE }, async () => {
  const s = (await db.doc('settings/team').get()).get('checkinSchedule');
  if (!s?.on || !(s.slots || []).length || !/^\d\d:\d\d$/.test(s.time || '')) return;
  // "Every school day" follows team management's meet and off days too.
  await loadTeamDays(db);
  const today = localDate(0);
  if (!asksOn(s, today)) return;
  const at = zonedMs(today, s.time);
  const now = Date.now();
  if (now < at || now > at + 6 * HOUR) return;
  const existing = await db.collection('checkins').where('date', '==', today).limit(1).get();
  if (!existing.empty) return;
  try {
    await db
      .collection('checkins')
      .doc(`auto-${today}`)
      .create({
        date: today,
        question: s.question || 'Who’s going to the lab today?',
        // Its times, and any team management marked not available that day.
        ...scheduledCheckinFields(s, today),
        answers: {},
        by: s.by || 'Team management',
        byUid: '',
        auto: true,
        at: now,
      });
  } catch (e) {
    if (e.code !== 6) throw e; // 6 = already exists (another run got there first)
  }
});

function formatDate(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// YYYY-MM-DD in the team's time zone, `days` from now.
function localDate(days) {
  return new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}

// Every morning at 7:30 (New York time): what's due soon, one notification
// per person. On a school day (a team day, shared/school.js) that's
// tomorrow, and on the last team day before a weekend, a day off or a break,
// everything due up to the next team day (shared/tasks.js dueReminderDays).
// On days the team doesn't meet nobody is reminded. Due dates never move.
// Also clears inbox items older than 30 days (every day).
export const dueTomorrow = onSchedule({ schedule: '30 7 * * *', timeZone: TIME_ZONE }, async () => {
  const rename = await renamer();
  await loadTeamDays(db);
  const today = localDate(0);
  const tomorrow = localDate(1);
  const days = dueReminderDays(today);
  const tasks = days.length ? await db.collection('tasks').where('dueDate', 'in', days).get() : { docs: [] };
  const perPerson = new Map();
  for (const t of tasks.docs) {
    const task = t.data();
    if (task.deletedAt || task.status === 'done') continue;
    for (const name of new Set((task.assignees || []).map(rename)))
      perPerson.set(name, [...(perPerson.get(name) || []), { id: t.id, ...task }]);
  }
  const when = (day) => (day === tomorrow ? 'tomorrow' : formatDate(day));
  await notify(
    [...perPerson].map(([to, list]) => {
      const last = list.map((t) => t.dueDate).sort().pop();
      const one = list.length === 1;
      return {
        to,
        type: 'due',
        title: one ? `Due ${when(last)}` : last === tomorrow ? `${list.length} tasks due tomorrow` : `${list.length} tasks due by ${formatDate(last)}`,
        body: clip(list.map((t) => (days.length > 1 && t.dueDate !== tomorrow ? `${t.title || 'Untitled task'} (${formatDate(t.dueDate)})` : t.title || 'Untitled task')).join(' · ')),
        open: one ? `task:${list[0].id}` : 'view:board',
        tag: `due-${tomorrow}`,
      };
    }),
  );

  const cutoff = Date.now() - 30 * 86400000;
  for (const inbox of await db.collection('inbox').listDocuments()) {
    const old = await inbox.collection('items').where('at', '<', cutoff).get();
    await Promise.all(old.docs.map((d) => d.ref.delete()));
  }
});

// After you book / order / submit / subscribe from an ad (src/adOrders.js
// plans the timeline): every 5 minutes, send the notifications that are due.
// Only the newest due one goes out, so a backlog doesn't buzz five times, and
// between 10 PM and 7 AM (New York) they go to the inbox without a buzz.
export const adDeliveries = onSchedule({ schedule: 'every 5 minutes', timeZone: TIME_ZONE }, async () => {
  const now = Date.now();
  const due = await db.collection('adOrders').where('due', '<=', now).limit(200).get();
  if (due.empty) return;
  const hour = +zoneParts(now).hour % 24;
  const quiet = hour >= 22 || hour < 7;
  const notes = [];
  const batch = db.batch();
  for (const d of due.docs) {
    const o = d.data();
    const events = Array.isArray(o.events) ? o.events : [];
    let sent = Number(o.sent) || 0;
    let latest = null;
    while (sent < events.length && events[sent].at <= now) {
      if (events[sent].push) latest = events[sent];
      sent++;
    }
    const next = events.slice(sent).find((e) => e.push);
    batch.update(d.ref, { sent, due: next ? next.at : null });
    if (latest && o.by)
      notes.push({
        to: o.by,
        type: 'ad',
        icon: String(latest.icon || '📦').slice(0, 16),
        title: String(latest.title || '').slice(0, 120),
        body: String(latest.body || '').slice(0, 200),
        open: `adorder:${d.id}`,
        tag: `adorder-${d.id}`,
        quiet,
      });
  }
  await batch.commit();
  await notify(notes);
});

// /remind in chat: every minute, send the reminders that are due to their
// person's inbox (and phone), then delete them.
export const reminders = onSchedule({ schedule: 'every 1 minutes', timeZone: TIME_ZONE }, async () => {
  const due = await db.collection('reminders').where('at', '<=', Date.now()).limit(200).get();
  if (due.empty) return;
  const notes = due.docs
    .map((d) => d.data())
    .filter((r) => r.by && r.text)
    .map((r) => ({
      to: r.by,
      type: 'reminder',
      icon: '⏰',
      title: 'Reminder',
      body: String(r.text).slice(0, 200),
      open: r.conv ? `chat:${r.conv}` : '',
    }));
  await notify(notes);
  const batch = db.batch();
  for (const d of due.docs) batch.delete(d.ref);
  await batch.commit();
});

// Competition day (D4): every minute, tell the drive team it's time to queue
// for our next match (match time minus "Queue lead" in Competition setup;
// shared/matches.js has the rules). The drive team is the people picked in
// Competition setup, or team management when nobody is. One alert per match
// per person (queueAlerts/{match}_{person}); a match that moves 5+ minutes
// after its alert gets a new one. It is an event day, so there are no quiet
// hours: the push always buzzes on devices that turned notifications on, and
// everyone also gets it in the inbox.
export const queueAlert = onSchedule({ schedule: 'every 1 minutes', timeZone: TIME_ZONE }, async () => {
  const now = Date.now();
  const settings = (await db.doc('settings/team').get()).data() || {};
  // Cheap exit: competition mode off, so no need to read the schedule.
  if (!competitionOnFor(settings, teamDay(now), now)) return;
  const matches = (await db.collection('matches').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const due = queueAlertsDue({ matches, settings, now, today: teamDay(now) });
  if (!due.length) return;

  const rename = await renamer();
  const team = settings.driveTeam || {};
  let people = [team.coach, ...(team.drivers || []), team.human, team.media].filter(Boolean).map(rename);
  if (!people.length) {
    const admins = await db.collection('members').where('admin', '==', true).get();
    people = admins.docs.map((d) => rename(d.get('name') || '')).filter(Boolean);
  }
  people = [...new Map(people.map((p) => [nameKey(p), p])).values()];

  const notes = [];
  const claimed = [];
  for (const { match, minutes } of due) {
    for (const to of people) {
      const ref = db.doc(`queueAlerts/${match.id}_${personId(to)}`);
      // Claim first so two runs (or a retry) can't both send it.
      const mine = await db.runTransaction(async (tx) => {
        if (alreadyAlerted((await tx.get(ref)).data(), match.time)) return false;
        tx.set(ref, { match: match.id, person: to, time: match.time, at: now });
        return true;
      });
      if (!mine) continue;
      claimed.push(ref);
      notes.push({ to, type: 'queue', ...queueAlertText(match, minutes), open: 'view:today', tag: `queue-${match.id}` });
    }
  }
  try {
    await notify(notes);
  } catch (e) {
    // Not sent: let the next minute try again.
    await Promise.all(claimed.map((r) => r.delete()));
    throw e;
  }
});

// A rename on the Roster (settings/names): move what's stored under the old
// name's id to the new one right away (notifications, password, a reset
// request), so the person keeps them. Everything shown by name already
// follows the rename in the app.
export const onRename = onDocumentWritten('settings/names', async (event) => {
  const before = event.data?.before?.get('renames') || {};
  const after = event.data?.after?.get('renames') || {};
  const moved = Object.entries(after).filter(([from, to]) => to && before[from] !== to && personId(from) !== personId(to));
  if (!moved.length) return;
  const rename = await renamer();
  for (const [from] of moved) {
    const to = rename(from);
    const oldId = personId(from);
    const newId = personId(to);
    if (!oldId || oldId === newId) continue;
    const items = await db.collection(`inbox/${oldId}/items`).get();
    for (let i = 0; i < items.docs.length; i += 200) {
      const batch = db.batch();
      for (const d of items.docs.slice(i, i + 200)) {
        batch.set(db.doc(`inbox/${newId}/items/${d.id}`), d.data());
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    const acc = await db.doc(`accounts/${oldId}`).get();
    if (acc.exists && acc.get('hash') && !(await db.doc(`accounts/${newId}`).get()).get('hash')) {
      await db.doc(`accounts/${newId}`).set({ ...acc.data(), name: to });
      await acc.ref.delete();
    }
    const ask = await db.doc(`resetRequests/${oldId}`).get();
    if (ask.exists) {
      await db.doc(`resetRequests/${newId}`).set({ ...ask.data(), name: to });
      await ask.ref.delete();
    }
    // Private notes and how far they've read each chat (the rules read both
    // under the name now): merged into the new name's, then the old one goes.
    for (const col of ['notes', 'chatReads']) {
      const [old, cur] = await Promise.all([db.doc(`${col}/${oldId}`).get(), db.doc(`${col}/${newId}`).get()]);
      if (!old.exists) continue;
      const key = col === 'notes' ? 'notes' : 'reads';
      await db.doc(`${col}/${newId}`).set({ ...old.data(), ...(cur.data() || {}), owner: to, [key]: { ...(old.get(key) || {}), ...(cur.get(key) || {}) } });
      await old.ref.delete();
    }
    logger.info('moved to new name', from, '→', to, items.size, 'notifications');
  }
});

// Renaming someone on the Roster (functions/renames.js): team management
// only, never onto a manager's name or anyone else's; onRename above follows.
export const { renamePerson } = renameFunctions({ db, renamer, personId, managers: teamManagers });

// The owner makes someone team management or not, and statuses on the Roster
// (functions/managers.js).
export const { setManager, activeMode } = managerFunctions({
  db,
  renamer,
  personId,
  managers: teamManagers,
  forget: () => (managersCache = { at: 0, list: null }),
});

// ---------- accounts: everyone signs in with their own password ----------
// accounts/{personId}: { name, salt, hash, setAt, lastSignIn, fails, lockedUntil }
// (phones can't read or write it). A device counts as signed in once this
// writes its members/{uid} doc with via: 'password'; the rules only let
// those devices in, and only this sets who's team management (teamManagers).
// A name new to the team (shared/team.js onTeam) signs in as pending: it
// can't read or do anything until team management lets it in (approve), and
// joinRequests/{personId} { name, at } lists it for them.
const accountRef = (name) => db.doc(`accounts/${personId(name)}`);
const hashOf = (password, salt) => scryptSync(String(password), salt, 64).toString('hex');
const LOCK_AFTER = PW_TRIES;
const LOCK_MS = PW_LOCK_MS;
// A stand-in account for names with no password (or not on the team), so
// signing in by name always does the same hashing (made on first use).
let standIn = null;
const standInAccount = () => {
  if (!standIn) {
    const salt = randomBytes(16).toString('hex');
    standIn = { salt, hash: hashOf(randomBytes(32).toString('hex'), salt) };
  }
  return standIn;
};
const sameHash = (password, acc) => {
  const given = Buffer.from(hashOf(password, acc.salt), 'hex');
  const right = Buffer.from(acc.hash, 'hex');
  return given.length === right.length && timingSafeEqual(given, right);
};
// Wrong passwords lock the device that typed them, not the name: an outsider
// (anyone can sign in anonymously, and names are public) can only lock
// themselves out. signInTries/{uid} (server only: no rule) counts them.
const triesRef = (uid) => db.doc(`signInTries/${uid}`);
const requestRef = (name) => db.doc(`joinRequests/${personId(name)}`);

// Devices still waiting under this name.
async function pendingDevices(name, rename) {
  const snap = await db.collection('members').where('pending', '==', true).get();
  return snap.docs.filter((d) => rename(d.get('name') || '') === name);
}

// A name nobody waits under any more: no request, and (as it never got onto
// the team) no password either, so the name is free again.
async function dropRequestIfDone(name, rename, team) {
  if (!name || (await pendingDevices(name, rename)).length) return;
  await requestRef(name).delete();
  if (onTeam(name, team)) return;
  const signedIn = await db.collection('members').get();
  if (signedIn.docs.some((d) => rename(d.get('name') || '') === name)) return;
  await accountRef(name).delete();
  await db.doc(`resetRequests/${personId(name)}`).delete();
}

// Taken off the Roster by team management (and not put back).
const isRemoved = (name, team) => !onTeam(name, team) && team.roles.some((r) => r?.removed && sameName(team.rename(r.name || ''), name));

async function signDeviceIn(uid, name, team, before) {
  // This device already signed in as this name and was let in (say, with
  // the team code before passwords): still them.
  // Removed on the Roster: waits for team management like a new name, even
  // on a device that was signed in before (they let them back in).
  const pending = !onTeam(name, team) && (isRemoved(name, team) || !(before && !before.pending && sameName(before.name, name)));
  const batch = db.batch();
  batch.delete(db.doc(`signedOut/${uid}`));
  const admin = isManagerName(name, team.managers);
  batch.set(db.doc(`members/${uid}`), { name, admin, via: 'password', joinedAt: Date.now(), ...(pending && { pending: true }) });
  if (!pending) batch.set(db.doc(`people/${uid}`), { name, joinedAt: Date.now() }, { merge: true });
  const asked = pending && !(await requestRef(name).get()).exists;
  if (asked) batch.set(requestRef(name), { name, at: Date.now() });
  await batch.commit();
  // This device was waiting under another name before.
  if (before?.pending && before.name !== name) await dropRequestIfDone(before.name, team.rename, team);
  if (asked)
    await notify(
      team.managers.map((to) => ({
        to,
        type: 'join',
        title: `${name} wants to join`,
        body: 'They’re new to the team. Let them in or turn them away on the Roster.',
        open: 'view:team',
      })),
    );
  return { name, admin, via: 'password', ...(pending && { pending: true }) };
}

// Removed on the Roster: the person's sign-in is deleted, so every device
// signed in as them goes back to the Sign in page (the app watches its own
// members doc), and their password is gone. Nothing they made is touched:
// messages, tasks, shifts, lab logs, coins, chat, profile and the Roster entry
// stay. If they sign in again (team code and a new password) the name counts
// as new, so team management sees them under Waiting to join.
//
// Deleted: accounts (password), resetRequests, joinRequests, members (every
// device under that name or an old spelling of it), their people docs, push
// tokens, presence, setup tickets and live race boards of those devices. Each
// kicked device gets a signedOut/{uid} note so it can say why.
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

// Deletes whichever of these docs exist (so running twice is harmless) and
// says how many there were.
async function dropDocs(refs) {
  let dropped = 0;
  for (const part of chunks([...new Map(refs.map((r) => [r.path, r])).values()], 300)) {
    const found = (await db.getAll(...part)).filter((d) => d.exists);
    const batch = db.batch();
    for (const d of found) batch.delete(d.ref);
    if (found.length) await batch.commit();
    dropped += found.length;
  }
  return dropped;
}

// since: ms when the removal was saved. A device that signed in again after
// that (waiting for approval) is not part of the removal, so a late or
// repeated run of this can't sign out someone who already came back.
async function removeSignIn(name, rename, since = 0) {
  const [memberSnap, peopleSnap] = await Promise.all([db.collection('members').get(), db.collection('people').get()]);
  const mine = (d) => sameName(rename(d.get('name') || ''), name);
  const cameBack = (d) => d.get('pending') === true && Number(d.get('joinedAt')) > since;
  const devices = memberSnap.docs.filter((d) => mine(d) && !cameBack(d));
  // Devices signed in as somebody else now: never theirs, whatever else says.
  const others = new Set(memberSnap.docs.filter((d) => !mine(d)).map((d) => d.id));
  const waiting = new Set(memberSnap.docs.filter((d) => mine(d) && cameBack(d)).map((d) => d.id));
  const people = peopleSnap.docs.filter((d) => sameName(rename(d.get('name') || ''), name) && !others.has(d.id) && !waiting.has(d.id));
  const uids = [...new Set([...devices.map((d) => d.id), ...people.map((d) => d.id)])];

  const tokens = new Map();
  for (const part of chunks(uids, 30)) for (const t of (await db.collection('pushTokens').where('uid', 'in', part).get()).docs) tokens.set(t.id, t.ref);
  // Tokens saved under their name whose device has since left (no members doc).
  const spellings = rename.aliases(name).slice(0, 30);
  for (const t of (await db.collection('pushTokens').where('person', 'in', spellings).get()).docs)
    if (!others.has(t.get('uid')) && !waiting.has(t.get('uid'))) tokens.set(t.id, t.ref);
  const boards = [];
  for (const part of chunks(uids, 30)) for (const b of (await db.collection('raceLive').where('uid', 'in', part).get()).docs) boards.push(b.ref);

  const ids = [...new Set([name, ...spellings].map(personId))];
  const counts = {
    members: await dropDocs(devices.map((d) => d.ref)),
    people: await dropDocs(people.map((d) => d.ref)),
    pushTokens: await dropDocs([...tokens.values()]),
    presence: await dropDocs(uids.map((u) => db.doc(`presence/${u}`))),
    setupTickets: await dropDocs(uids.map((u) => db.doc(`setupTickets/${u}`))),
    raceLive: await dropDocs(boards),
    resetRequests: await dropDocs(ids.map((id) => db.doc(`resetRequests/${id}`))),
    // Someone who already signed in again (waiting to be let in) keeps the new
    // password and request they just made.
    accounts: waiting.size ? 0 : await dropDocs(ids.map((id) => db.doc(`accounts/${id}`))),
    joinRequests: waiting.size ? 0 : await dropDocs(ids.map((id) => db.doc(`joinRequests/${id}`))),
  };
  // Why each device lost its sign-in (the account function's status reads it).
  const batch = db.batch();
  for (const d of devices) batch.set(db.doc(`signedOut/${d.id}`), { reason: 'removed', name, at: Date.now() });
  if (devices.length) await batch.commit();
  return counts;
}

export const onRoleChange = onDocumentWritten('roles/{id}', async (event) => {
  const was = event.data?.before?.data()?.removed === true;
  const after = event.data?.after?.data();
  const is = after?.removed === true;
  if (was === is || !after?.name) return;
  const rename = await renamer();
  const name = rename(after.name);
  if (isManagerName(name, await teamManagers())) return;
  if (is) {
    // Still removed now? (Put back since this was queued: leave them be.)
    if ((await event.data.after.ref.get()).get('removed') !== true) return;
    const counts = await removeSignIn(name, rename, event.data.after.updateTime?.toMillis?.() || 0);
    logger.info('removed: sign-in deleted', name, JSON.stringify(counts));
    return;
  }
  // Back on the Roster (or added): anyone waiting under this name is in.
  const waiting = await pendingDevices(name, rename);
  const batch = db.batch();
  for (const d of waiting) {
    batch.update(d.ref, { pending: FieldValue.delete() });
    batch.set(db.doc(`people/${d.id}`), { name, joinedAt: Date.now() }, { merge: true });
  }
  batch.delete(requestRef(name));
  await batch.commit();
  logger.info('back on the team', name, waiting.length);
});

export const account = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const rename = await renamer();
  const { action } = req.data || {};
  // Everyone already on the team, so a typed name that matches one (any
  // capitals, spaces, dots) is that person, never a second copy.
  const typed = cleanName(req.data?.name).slice(0, 60);
  let name = '';
  // Who's on the team (onTeam), read with the names below.
  const team = { rename, roles: [], people: [], managers: await teamManagers(true) };
  // A typed name (or a setup ticket's) as the person it is, under their current name.
  let resolve = (n) => rename(cleanName(n));
  if (typed) {
    const [people, roles, accounts] = await Promise.all([
      db.collection('people').get(),
      db.collection('roles').get(),
      db.collection('accounts').get(),
    ]);
    team.people = people.docs.map((d) => d.data());
    team.roles = roles.docs.map((d) => d.data());
    // The spellings the team already uses come first (a device that joined as
    // "emma novak" keeps the name its data is saved under). Old names count
    // too, in any capitals ("sam ortiz" is Sammy Ortiz after a rename).
    const names = [
      ...team.managers,
      ...accounts.docs.map((d) => d.get('name')),
      ...people.docs.map((d) => d.get('name')),
      ...roles.docs.map((d) => d.get('name')),
    ]
      .filter(Boolean)
      .map(rename);
    const spellings = [...new Set(names)].flatMap((n) => rename.aliases(n));
    resolve = (n) => rename(knownName(rename(cleanName(n)), spellings));
    name = resolve(typed);
  }
  const password = String(req.data?.password || '');
  const now = Date.now();
  // Renamed on the Roster: a password (and a pending reset request) saved
  // under an old name moves to the new one.
  const follow = async (n) => {
    if (!n || (await accountRef(n).get()).get('hash')) return;
    for (const alias of rename.aliases(n)) {
      if (alias === n) continue;
      const old = await accountRef(alias).get();
      if (!old.get('hash')) continue;
      await accountRef(n).set({ ...old.data(), name: n });
      await old.ref.delete();
      const ask = await db.doc(`resetRequests/${personId(alias)}`).get();
      if (ask.exists) {
        await db.doc(`resetRequests/${personId(n)}`).set({ ...ask.data(), name: n });
        await ask.ref.delete();
      }
      return;
    }
  };
  await follow(name);
  const memberSnap = await db.doc(`members/${uid}`).get();
  const me = memberSnap.exists ? rename(memberSnap.get('name') || '') : '';
  if (me !== name) await follow(me);
  // Signed in and let in (a device waiting for team management isn't).
  const signedIn = memberOk(memberSnap.data());
  const before = memberSnap.exists ? { name: me, pending: memberSnap.get('pending') === true } : null;
  const fail = (message) => ({ error: message });
  // This device entered the right team code (signInNames left codeOk), so it
  // has the team's names already.
  const hasCode = async () => (await db.doc(`codeOk/${uid}`).get()).exists;

  // Does this name have a password yet? (The sign-in screen asks.)
  if (action === 'status') {
    if (!name) {
      if (signedIn) return { member: { name: me, admin: isManagerName(me, team.managers) } };
      if (before?.pending) return { member: { name: me, admin: false, pending: true } };
      // Signed out by the server: say why (a device that was removed).
      const gone = await db.doc(`signedOut/${uid}`).get();
      return { member: null, ...(gone.get('reason') === 'removed' && { removed: true }) };
    }
    // Only for a device with the team code, or one signed in as that name:
    // anyone else would learn who's on the team (and who has a password).
    // They get the same answer for every name, and the screen asks for the
    // password (signIn then answers like signInName below).
    if (!sameName(me, name) && !(await hasCode())) return { hasPassword: true, thisDevice: false, hidden: true };
    const acc = await accountRef(name).get();
    // A removed name isn't "this device" even on a device still signed in as
    // them from before: it needs the team code, and then waits to be let back in.
    const removed = isRemoved(name, team);
    return { hasPassword: !!acc.get('hash'), thisDevice: !removed && sameName(me, name), ...(removed && { removed: true }) };
  }

  // A first password for a name that has none: from a device already signed
  // in as that person (before passwords), or with the team code (a setup
  // ticket the rules only accept with the right code).
  if (action === 'create') {
    if (!name) return fail('Pick your name.');
    if (password.length < PASSWORD_MIN) return fail(`Use at least ${PASSWORD_MIN} characters.`);
    const ticketRef = db.doc(`setupTickets/${uid}`);
    const ticket = await ticketRef.get();
    // Names compare as the same person (any capitals, spaces, old names): the
    // ticket has the name as typed, and a 2.75 device the name it joined with.
    const viaTicket = ticket.exists && sameName(resolve(ticket.get('name') || ''), name) && now - (ticket.get('at') || 0) < 10 * 60000;
    // Without the team code: the same answer for every name (who was removed
    // is only for this person's own device to hear).
    if (!sameName(me, name) && !viaTicket) return fail('Enter the team code to set up this name on a new device.');
    // Taken off the Roster: no password from an old signed-in device; with the
    // team code they ask to join again and wait for team management.
    if (!viaTicket && isRemoved(name, team)) return fail('Team management has to let you back in before you can use the app.');
    return db.runTransaction(async (tx) => {
      const acc = await tx.get(accountRef(name));
      if (acc.get('hash')) return fail('That name already has a password. Sign in with it.');
      const salt = randomBytes(16).toString('hex');
      tx.set(accountRef(name), { name, salt, hash: hashOf(password, salt), setAt: now, lastSignIn: now, fails: 0, lockedUntil: 0 });
      if (ticket.exists) tx.delete(ticketRef);
      return { ok: true };
    }).then(async (r) => (r.ok ? { ok: true, member: await signDeviceIn(uid, name, team, before) } : r));
  }

  // Signing in with name and password, no team code (shared/signin.js): for
  // someone on the team who already has a password. It never says whether a
  // name is on the team or has a password: every failure is NAME_FAIL, the
  // password is always hashed, and every failure counts against this device
  // and against everyone's hourly limit for this way in. Never makes a
  // password, never gives names, never leaves codeOk. signIn from a device
  // without the team code (one that remembers a name) comes here too, so
  // typing names there tells nothing either.
  const byName =
    action === 'signInName' || (action === 'signIn' && !!name && !sameName(me, name) && !(await hasCode()));
  if (byName) {
    if (!typed) return fail('Type your name.');
    if (!password) return fail('Type your password.');
    // Only people on the team now (not removed, not waiting to be let in).
    const onRoster = rosterMatch(typed, signInList({ people: team.people, roles: team.roles, rename, managers: team.managers }), rename.aliases);
    const who = onRoster && sameName(onRoster, name) ? name : '';
    const ref = accountRef(who || (nameKey(typed) ? typed : 'no-one'));
    const acc = await ref.get();
    const real = who && acc.get('hash') && acc.get('salt') ? { salt: acc.get('salt'), hash: acc.get('hash') } : null;
    const right = sameHash(password, real || standInAccount()) && !!real;
    const gateRef = db.doc('signInGate/nameTries');
    // The limits, the count and the answer in one transaction, so tries sent
    // all at once can't get past the limits.
    const out = await db.runTransaction(async (tx) => {
      const [d, g] = await tx.getAll(triesRef(uid), gateRef);
      const r = nameTry({ device: d.data(), gate: g.data(), right }, now);
      if (r.device) {
        tx.set(triesRef(uid), r.device);
        tx.set(gateRef, r.gate);
        // The name's own count (Asher's account list): never locks it.
        if (real) tx.update(ref, { fails: FieldValue.increment(1), lastFailAt: now });
      }
      if (r.ok && d.exists) tx.delete(triesRef(uid));
      return r;
    });
    if (out.paused && out.gate) logger.warn('signInName: paused for everyone for an hour (too many wrong tries)');
    if (!out.ok) return fail(out.error);
    await ref.update({ fails: 0, lockedUntil: 0, lastSignIn: now });
    return { ok: true, member: await signDeviceIn(uid, who, team, before) };
  }

  if (action === 'signIn') {
    if (!name) return fail('Pick your name.');
    const ref = accountRef(name);
    const [acc, tries] = await Promise.all([ref.get(), triesRef(uid).get()]);
    if (!acc.get('hash')) return fail('That name has no password yet. Create one.');
    // This device's wrong tries (any name): locked for 10 minutes after 6.
    if ((tries.get('lockedUntil') || 0) > now)
      return fail(`Too many tries. Try again in ${Math.ceil((tries.get('lockedUntil') - now) / 60000)} min, or ask Asher to reset it.`);
    const given = Buffer.from(hashOf(password, acc.get('salt')), 'hex');
    const right = Buffer.from(acc.get('hash'), 'hex');
    if (given.length !== right.length || !timingSafeEqual(given, right)) {
      const fails = (tries.get('fails') || 0) + 1;
      const lock = fails >= LOCK_AFTER;
      await triesRef(uid).set({ fails: lock ? 0 : fails, lockedUntil: lock ? now + LOCK_MS : 0, name, at: now });
      // The name's own count (Asher's account list shows it): never locks it.
      await ref.update({ fails: FieldValue.increment(1), lastFailAt: now });
      return fail(lock ? 'Too many tries. Try again in 10 min.' : 'That password isn’t right.');
    }
    await ref.update({ fails: 0, lockedUntil: 0, lastSignIn: now });
    if (tries.exists) await triesRef(uid).delete();
    return { ok: true, member: await signDeviceIn(uid, name, team, before) };
  }

  // Change your own password (signed in, knowing the old one).
  if (action === 'change') {
    if (!signedIn) return fail('Sign in first.');
    const ref = accountRef(me);
    const acc = await ref.get();
    const old = Buffer.from(hashOf(String(req.data?.old || ''), acc.get('salt') || ''), 'hex');
    const right = Buffer.from(acc.get('hash') || '', 'hex');
    if (!acc.get('hash') || old.length !== right.length || !timingSafeEqual(old, right)) return fail('Your current password isn’t right.');
    if (password.length < PASSWORD_MIN) return fail(`Use at least ${PASSWORD_MIN} characters.`);
    const salt = randomBytes(16).toString('hex');
    await ref.update({ salt, hash: hashOf(password, salt), setAt: now });
    return { ok: true };
  }

  // Answering Asher's reset request (resetRequests/{personId}), on your own
  // signed-in device: a new password (signs you out everywhere else), or no.
  if (action === 'answerReset') {
    if (!signedIn) return fail('Sign in first.');
    const reqRef = db.doc(`resetRequests/${personId(me)}`);
    if (!(await reqRef.get()).exists) return fail('There’s no reset request.');
    if (!req.data?.accept) {
      await reqRef.delete();
      await accountRef(me).set({ resetAnswer: { no: true, at: now } }, { merge: true });
      return { ok: true };
    }
    if (password.length < PASSWORD_MIN) return fail(`Use at least ${PASSWORD_MIN} characters.`);
    const salt = randomBytes(16).toString('hex');
    await accountRef(me).set(
      { name: me, salt, hash: hashOf(password, salt), setAt: now, fails: 0, lockedUntil: 0, resetAnswer: { yes: true, at: now } },
      { merge: true },
    );
    await reqRef.delete();
    const devices = await db.collection('members').get();
    const batch = db.batch();
    for (const d of devices.docs) if (rename(d.get('name') || '') === me && d.id !== uid) batch.delete(d.ref);
    await batch.commit();
    return { ok: true };
  }

  // A device waiting to be let in gives up on that name (to pick another).
  if (action === 'withdraw') {
    if (!before?.pending) return { ok: true };
    await memberSnap.ref.delete();
    if (!typed) {
      const [people, roles] = await Promise.all([db.collection('people').get(), db.collection('roles').get()]);
      team.people = people.docs.map((d) => d.data());
      team.roles = roles.docs.map((d) => d.data());
    }
    await dropRequestIfDone(me, rename, team);
    return { ok: true };
  }

  // Team management: let a new name in (it joins the team, on the Roster),
  // or turn it away (its waiting devices are signed out, and the name is
  // free again).
  if (action === 'approve' || action === 'turnAway') {
    if (!signedIn || memberSnap.get('admin') !== true) throw new HttpsError('permission-denied', 'Only team management can do that.');
    if (!name) return fail('Who?');
    const [ask, devices] = await Promise.all([requestRef(name).get(), pendingDevices(name, rename)]);
    if (!ask.exists && !devices.length) return fail(`${first(name)} isn’t waiting any more.`);
    const batch = db.batch();
    if (action === 'approve') {
      for (const d of devices) {
        batch.update(d.ref, { pending: FieldValue.delete(), approvedBy: me, approvedAt: now });
        batch.set(db.doc(`people/${d.id}`), { name, joinedAt: now }, { merge: true });
      }
      // On the Roster (and back on it if team management removed them before).
      batch.set(db.doc(`roles/${personId(name)}`), { name, removed: false, updatedAt: FieldValue.serverTimestamp(), updatedBy: me }, { merge: true });
      batch.delete(requestRef(name));
      await batch.commit();
      await notify([{ to: name, type: 'join', title: 'You’re in', body: `${first(me)} let you in. Welcome to the team!`, open: 'view:today', by: me }]);
      return { ok: true };
    }
    for (const d of devices) batch.delete(d.ref);
    batch.delete(requestRef(name));
    await batch.commit();
    await dropRequestIfDone(name, rename, team);
    return { ok: true };
  }

  // Asher only: everyone's account (no passwords), and resetting one. A reset
  // asks the person first, on every device they're signed in on (they make a
  // new password there, or say no). Only someone signed in nowhere (who can't
  // be asked) can be reset straight away; then they make a new password the
  // next time they sign in.
  if (action === 'list' || action === 'reset' || action === 'cancelReset') {
    if (!signedIn || !isOwner(memberSnap.data(), rename)) throw new HttpsError('permission-denied', 'Only Asher can do that.');
    const [all, devices, asks] = await Promise.all([
      db.collection('accounts').get(),
      db.collection('members').where('via', '==', 'password').get(),
      db.collection('resetRequests').get(),
    ]);
    const devicesOf = (n) => devices.docs.filter((d) => rename(d.get('name') || '') === n).length;
    if (action === 'list')
      return {
        accounts: all.docs.map((d) => ({
          name: d.get('name'),
          hasPassword: !!d.get('hash'),
          setAt: d.get('setAt') || 0,
          lastSignIn: d.get('lastSignIn') || 0,
          // Wrong passwords lock only the device that typed them now (signInTries).
          locked: (d.get('lockedUntil') || 0) > now,
          fails: Number(d.get('fails')) || 0,
          devices: devicesOf(d.get('name')),
          asked: asks.docs.some((a) => a.id === d.id),
          answer: d.get('resetAnswer') || null,
        })),
      };
    if (!name) return fail('Who?');
    if (action === 'cancelReset') {
      await db.doc(`resetRequests/${personId(name)}`).delete();
      return { ok: true };
    }
    if (devicesOf(name) > 0 && !req.data?.force) {
      await db.doc(`resetRequests/${personId(name)}`).set({ name, by: me, at: now });
      await accountRef(name).set({ resetAnswer: null }, { merge: true });
      await notify([
        { to: name, type: 'account', title: `${first(me)} wants to reset your password`, body: 'Open the app to make a new one, or keep yours.', open: 'view:today', by: me },
      ]);
      return { ok: true, asked: true };
    }
    if (devicesOf(name) > 0) return fail(`${first(name)} is signed in somewhere, so they have to confirm it.`);
    // Cleared straight away, a name's password could be made by anyone with
    // the team code, and a manager's name signs in as team management: never
    // for those (they change it on a signed-in device, or it's fixed in Firebase).
    if (isManagerName(name, team.managers)) return fail(`Team management’s passwords can’t be cleared here. ${first(name)} changes it on a device that’s signed in.`);
    await accountRef(name).set({ name, salt: '', hash: '', fails: 0, lockedUntil: 0, resetAt: now }, { merge: true });
    return { ok: true };
  }
  throw new HttpsError('invalid-argument', 'Unknown action.');
});

// Signing in on a new device (functions/signin.js): the team code, then the
// team's names to pick from.
export const { signInNames } = signInFunctions({ db, renamer, managers: teamManagers });

// ---------- Jackson coins casino and economy (slash commands) ----------
// The house: every roll, card, and coin change for /slots, /blackjack,
// /daily, /rob… happens here, so nobody can fake a win. Each person's
// winnings and losses live in bank/{personId}, which only this writes; the
// app adds it to what they earned (functions/shared/coins.js). The rules
// and odds are in functions/shared/casino.js (demo mode runs the same file).

// Tasks and shifts change slowly (and only ever add coins); keep
// them for 20 seconds so a run of bets doesn't reread the whole database every
// time. Spending and gifts are read fresh for each balance (balanceOf).
let coinCache = { at: 0, data: null };
// The coin season (settings/coinSeason, functions/coinSeason.js) is read fresh
// every time: right after a reset (or its undo) every balance has to count
// from the new start, on every instance, not 20 seconds later.
async function coinData() {
  const season = (await db.doc('settings/coinSeason').get()).data() || null;
  const base = await coinBase();
  return { ...base, cfg: coinSettings(base.rawCoins, season) };
}
async function coinBase() {
  if (coinCache.data && Date.now() - coinCache.at < 20000) return coinCache.data;
  const rename = await renamer();
  const [tasks, shifts, team] = await Promise.all([
    db.collection('tasks').get(),
    db.collection('shifts').get(),
    db.doc('settings/team').get(),
  ]);
  // Same as the app: assignees by their current names, deleted tasks left out.
  const taskList = tasks.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((t) => !t.deletedAt)
    .map((t) => ({
      ...t,
      ...(t.assignees && { assignees: [...new Set(t.assignees.map(rename))] }),
      ...(t.createdBy && { createdBy: rename(t.createdBy) }),
    }));
  const data = {
    rename,
    tasks: taskList,
    shifts: coinsByName({ shifts: shifts.docs.map((d) => d.data()) }, rename).shifts,
    rawCoins: team.get('coins') || {},
    gameCap: team.get('ads')?.games?.cap ?? 10,
  };
  coinCache = { at: Date.now(), data };
  return data;
}
const bankRef = (name) => db.doc(`bank/${personId(name)}`);
// What someone has right now, the same sum the app shows. Their ledger entries
// (spending, gifts, prizes, bonuses) and any bank doc under an old name are
// read fresh, so a gift or a purchase from a second ago counts.
async function balanceOf(name, bank, data) {
  return (await freshCoins(name, bank, data)).balance;
}
async function freshCoins(name, bank, data) {
  const aliases = data.rename.aliases(name).slice(0, 30);
  // Old names' bank docs, each once (a rename that only changes capitals or
  // spacing is the same doc as the current one, which must not count twice).
  const oldIds = oldBankIds(name, aliases);
  const [found, old, theirShifts, theirTasks] = await Promise.all([
    Promise.all(['person', 'from', 'to'].map((f) => db.collection('coins').where(f, 'in', aliases).get())),
    oldIds.length ? db.getAll(...oldIds.map((id) => db.doc(`bank/${id}`))) : [],
    // Their own shifts and tasks fresh too, so a task moved out of Done or a
    // shift that just ended counts right away (the cache is 20 seconds old).
    db.collection('shifts').where('person', 'in', aliases).get(),
    db.collection('tasks').where('assignees', 'array-contains-any', aliases).get(),
  ]);
  const ledger = new Map();
  for (const q of found) for (const d of q.docs) ledger.set(d.id, d.data());
  const banks = [{ ...bank, id: personId(name), name }, ...old.filter((d) => d.exists).map((d) => ({ ...d.data(), id: d.id }))];
  const mine = {
    ...data,
    tasks: coinTasks(theirTasks.docs.map((d) => ({ id: d.id, ...d.data() })), data.rename),
    shifts: coinsByName({ shifts: theirShifts.docs.map((d) => d.data()) }, data.rename).shifts,
  };
  return freshWallet(name, mine, { ledger: [...ledger.values()], banks });
}
const nyDay = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
// What each of these people has now ({ name: balance }), for the ceiling
// (MAX_BALANCE) on coins sent to them. Their bank docs are read in the
// transaction (tx) when there is one, so a bet of theirs at the same moment
// takes turns with this.
async function balancesOf(names, data, tx = null) {
  const list = [...new Set(names.filter(Boolean))];
  if (!list.length) return {};
  const refs = list.map((n) => bankRef(n));
  const snaps = tx ? await tx.getAll(...refs) : await db.getAll(...refs);
  const out = await Promise.all(list.map((n, i) => freshCoins(n, snaps[i].data() || {}, data).then((w) => w.balance)));
  return Object.fromEntries(list.map((n, i) => [n, out[i]]));
}

// The server's balance after a coin command, sent back with the answer so the
// app can check its own number against it (and say so if they differ). Never
// gets in the way: a failure just leaves it out.
function withBalance(handler) {
  return async (req) => {
    const res = await handler(req);
    const uid = req.auth?.uid;
    // Nothing to check when no coins moved: a peek, a warm-up, or a move in a
    // game that goes on (its bet was taken at the start).
    if (!uid || !res || typeof res !== 'object' || ['peek', 'mine', 'warm', 'sync'].includes(req.data?.move) || req.data?.action === 'warm') return res;
    if (res.still) {
      const { still, ...rest } = res;
      return rest;
    }
    try {
      const data = await coinData();
      const me = data.rename((await db.doc(`members/${uid}`).get()).get('name'));
      return { ...res, balance: (await freshCoins(me, (await bankRef(me).get()).data() || {}, data)).balance };
    } catch (e) {
      logger.warn('withBalance', e.message);
      return res;
    }
  };
}

// Loans (functions/loans.js): from the bank or a teammate. loans.lockOf(name)
// is the overdue lock that play and the market check.
const loans = loanFunctions({ db, coinData, freshCoins, bankRef, notify, owner: REQUESTS_TO, timeZone: TIME_ZONE, rulesFor });
export const { loanRequest, loanRespond, loanRepay, loanManage, loanTick, loanRenames } = loans;

// Gambling buddy (functions/buddy.js): a teammate's password locks someone's
// casino games. buddies.lockOf(name) is the lock play checks.
const buddies = buddyFunctions({ db, coinData, notify, owner: REQUESTS_TO });
export const { buddy } = buddies;

// Display names (functions/names.js, 3.12): "Display (Real Name)"; written only here.
export const { displayName } = nameFunctions({ db, renamer, personId, notify });

// Pets can die (functions/petdeath.js, 3.3): petCare checks every pet a
// few times a day; its callable actions ride on `pet` below.
const petDeath = petDeathFunctions({ db, notify, personId, renamer, coinData, inactiveNames, owner: REQUESTS_TO, timeZone: TIME_ZONE, petGone: (n) => battlesGone(n) });
export const { petCare } = petDeath;

// The market and pets (functions/market.js): buying, tournaments, pet care.
export const { buy, joinTournament, marketManage, pet, payTournaments } = marketFunctions({
  db,
  coinData,
  freshCoins,
  notify,
  bankRef,
  personId,
  owner: REQUESTS_TO,
  timeZone: TIME_ZONE,
  loanLock: (name) => loans.lockOf(name),
  petDeath: petDeath.run,
  v4For,
  rulesFor,
});

// Earnings that grow with the balance, and hidden coins (functions/earn.js, 3.2).
// Daily and weekly goals (functions/goals.js), told about tasks and shifts by earn.js.
const goals = goalFunctions({ db, owner: REQUESTS_TO, v4For });
const earn = earnFunctions({ db, coinData, freshCoins, bankRef, renamer, owner: REQUESTS_TO, goals, rulesFor });
setEarnBalance(earn.balanceFor);
setAwardAliases(async (person) => {
  const rename = await renamer();
  return rename.aliases(rename(person));
});
export const { onTaskEarn, onShiftEarn, hiddenCoin } = earn;

// The coin reset and its undo (functions/coinSeason.js): the owner only.
const seasons = coinSeasonFunctions({
  db,
  coinData,
  freshCoins,
  owner: REQUESTS_TO,
  personId,
  clearCache: () => {
    coinCache = { at: 0, data: null };
  },
});
export const { coinSeason } = seasons;

// The owner's Usage page (functions/usage.js).
export const { usage } = usageFunctions({ db, coinData, owner: REQUESTS_TO });

// The weekly casino board's Monday post (functions/weekly.js).
const weekly = weeklyFunctions({ db, coinData, freshCoins, bankRef, timeZone: TIME_ZONE, v4State: () => v4.state() });
export const { weeklyCasino } = weekly;
// 4.0 never launches by itself: only the owner's Launch 4.0 in Controls
// turns it on (Asher, Dec 23: "Yes, wait for me").

// Compare my balance with the server's (Coins screen).
export const { coinCheck } = coinCheckFunctions({ db, coinData, freshCoins, bankRef, cacheAge: () => Date.now() - coinCache.at });
// Casino reports (functions/disputes.js): a teammate reports a result, team
// management refunds by hand or dismisses it.
// The owner's Refund / Take back on a game card in chat (ownerRefund) shares their refund key.
export const { dispute, disputeDecide, disputeRefundAll, ownerRefund } = disputeFunctions({ db, coinData, freshCoins, notify, bankRef, owner: REQUESTS_TO, personId, rulesFor });

// Team events: the team's lab time fills a meter, tiers give pet gear.
export const { petEvent, petEventTick } = petEventFunctions({
  db,
  coinData,
  notify,
  personId,
  owner: REQUESTS_TO,
  timeZone: TIME_ZONE,
  v4For,
});

const ICON = {
  slots: '🎰',
  dice: '🎲',
  coinflip: '🪙',
  roulette: '🎡',
  blackjack: '🃏',
  crash: '🚀',
  mines: '💣',
  highlow: '🔼',
  lottery: '🎟️',
};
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
const note = (title, body = '') => ({ note: { title, body } });

// A big casino win (coins.js bigWinLine): Trotbot says so in #arcade, in the
// same transaction as the payout, unless Big win posts is off in Controls.
// Gives back the bank fields to save with it ({ bigWinAt }), or {}.
async function bigWin(tx, { who, game, bet, net, bank, now, id }) {
  const line = bigWinLine(who, LABEL[game] || game, bet, net, bank.bigWinAt, now);
  if (!line) return {};
  // Big win posts came with 4.0: only for whoever has it.
  if (!(await v4For(who))) return {};
  if ((((await db.doc('settings/controls').get()).data() || {}).off || []).includes('bigWins')) return {};
  tx.set(db.doc(`channels/${ARCADE}/messages/bigwin-${id}`), {
    text: line,
    by: 'Trotbot',
    byUid: 'trotbot',
    bot: true,
    at: now + 1,
    mentions: [],
    taskIds: [],
    replyTo: null,
    reactions: {},
    photo: null,
  });
  return { bigWinAt: now };
}

// /work: is this person clocked in right now (read fresh, not cached), and
// what are their open tasks?
async function workContext(me, data) {
  const open = await db.collection('shifts').where('end', '==', null).get();
  return {
    onShift: open.docs.some((d) => data.rename(d.get('person') || '') === me),
    tasks: data.tasks.filter((t) => t.status !== 'done' && (t.assignees || []).includes(me)).map((t) => t.title || 'a task'),
  };
}

// Multiplayer games pay several people at once: read every bank first (a
// transaction reads before it writes), then apply each change in order.
// (Prizes from the free games are awards instead: payAwards.)
// card: { game, id }, so a bet held for the game and its result share one
// line in each person's history (arcade.moneyLine).
// A win that would put someone over their ceiling (1,000,000, or a googol
// before 4.0: rulesFor) is cut so they end there (arcade.capMoney, from their balance read fresh); the rest
// of the pot isn't paid. Returns { name: net paid } for the wins it cut, for
// the card (pub.capped).
async function payOut(tx, money0, banks, now, card, data) {
  // Money for an old name (renamed mid-game, or a ticket bought before) goes
  // to the person's bank doc now, checked against their balance now.
  const money = money0.map((x) => ({ ...x, name: data.rename(x.name) }));
  const names = [...new Set(money.map((x) => x.name))];
  for (const n of names) if (!banks[n]) banks[n] = (await tx.get(bankRef(n))).data() || {};
  // A bet held under an old name's bank doc is closed there (read now: reads come first).
  const olds = card.id ? await oldBanksIn(tx, names, data) : [];
  const winners = [...new Set(money.filter((x) => x.delta > 0 && x.entry?.shown > 0).map((x) => x.name))];
  const balances = Object.fromEntries(await Promise.all(winners.map(async (n) => [n, (await freshCoins(n, banks[n], data)).balance])));
  // Each winner's own ceiling (their coin rules: a googol before 4.0).
  const rules = await rulesBy(winners);
  const { money: paid, capped } = arcade.capMoney(money, balances, (n) => rules[n]);
  for (const x of paid)
    banks[x.name] = casino.bankAfter(banks[x.name], x.name, x.delta, arcade.moneyLine(x, card.game, card.id, card.conv), x.extra || {}, now);
  for (const n of names) tx.set(bankRef(n), banks[n]);
  closeOldHolds(tx, olds, card.id);
  return capped;
}
// Bank docs under these people's old names that exist, read in the
// transaction (before any write).
async function oldBanksIn(tx, names, data) {
  const ids = [...new Set(names.filter(Boolean).flatMap((n) => oldBankIds(n, data.rename.aliases(n).slice(0, 30))))];
  return ids.length ? (await tx.getAll(...ids.map((id) => db.doc(`bank/${id}`)))).filter((d) => d.exists) : [];
}
// A bet held under an old name whose game was settled under the name now.
function closeOldHolds(tx, olds, id) {
  for (const d of olds) if ((d.get('recent') || []).some((x) => x.hold === id)) tx.set(d.ref, casino.holdMoved(d.data(), id));
}
// The card keeps the wins the ceiling cut (pub.capped: { name: net paid }).
const withCapped = (pub, capped) => (Object.keys(capped).length ? { ...pub, capped: { ...(pub.capped || {}), ...capped } } : pub);

// The daily jackpot (4.0, functions/jackpot.js): 6 PM every day, team time.
export const { drawJackpot } = jackpotFunctions({ db, coinData, payOut, rulesFor, timeZone: TIME_ZONE });

// The Friday lottery: one doc, drawn by drawLottery.
const lotteryRef = db.doc('lottery/current');
function nextFriday(now = Date.now()) {
  for (let i = 0; i < 8; i++) {
    const day = new Date(now + i * 86400000).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
    const at = zonedMs(day, '18:00');
    if (new Date(`${day}T12:00:00Z`).getUTCDay() === 5 && at > now) return at;
  }
  return now + 7 * 86400000;
}

// Where a live game's card is, kept with its secret so settleGames can find
// it, and who has a bet in it (so a deleted card's held bets can be closed).
const secretWith = (secret, conv, now, players = []) => ({
  ...secret,
  where: { conv, at: now, players: [...new Set(players)].filter((n) => n && n !== arcade.BOT) },
});
const playersOf = (pub) => [pub.a, pub.b, ...(pub.crew || [])];

// A move in a running game: a player's, or the house settling a game nobody
// finished (house: true, from settleGames). verified: a race result funGame
// replayed (never from the app).
async function runMove({ conv, msgId, me, move, data, now, house = false, verified = null }) {
  const msgRef = db.doc(`channels/${conv}/messages/${msgId}`);
  const secretRef = db.doc(`gameSecrets/${msgId}`);
  // A board game's card as it is now, for an app whose copy may be behind (it
  // was in the background): only what's on the card already, no transaction.
  if (move === 'sync') {
    const c = (await msgRef.get()).get('cmd');
    return c && arcade.MULTI.includes(c.name) ? { ok: true, serverNow: now, card: { game: c.game, status: c.status } } : { ok: true, serverNow: now };
  }
  const res = await db.runTransaction(async (tx) => {
    const [msg, secret] = await Promise.all([tx.get(msgRef), tx.get(secretRef)]);
    const c = msg.get('cmd');
    if (!msg.exists || !c || !secret.exists) {
      if (house && secret.exists) {
        // The card was deleted mid-game: its bets stay lost (as before), and
        // the players' "Bet held" lines say so.
        const players = (secret.get('where')?.players || []).map((n) => data.rename(n));
        const banks = await Promise.all(players.map((n) => tx.get(bankRef(n))));
        const olds = await oldBanksIn(tx, players, data);
        tx.delete(secretRef);
        [...banks, ...olds].forEach((b) => {
          if (b.exists && (b.get('recent') || []).some((x) => x.hold === msgId)) tx.set(b.ref, casino.closeHold(b.data(), msgId));
        });
      }
      return note('That game is gone.');
    }
    // Multiplayer: the game decides who may move (arcade.js).
    if (arcade.MULTI.includes(c.name)) {
      // A game started before someone was renamed still has their old name
      // on it (a player, a heist's crew, an Empire invite): they play as that.
      const onCard = [c.game?.a, c.game?.b, ...(Array.isArray(c.game?.crew) ? c.game.crew : []), ...(Array.isArray(c.game?.invited) ? c.game.invited : [])];
      const as = me && !onCard.includes(me) ? onCard.find((n) => n && data.rename(String(n)) === me) || me : me;
      // Battleship: your own ships, for your screen only.
      if (move === 'mine') return { ok: true, mine: arcade.myFleet(c.name, secret.data(), as) };
      if (!arcade.isLive(c.status)) return { ok: true };
      const myBank = house ? null : (await tx.get(bankRef(me))).data() || {};
      // A pet battle: are both pets still with their owners, and their
      // records (read now: a transaction reads everything before it writes).
      const fight = c.name === 'battle' ? await battleReads(tx, c.game, data) : null;
      // Accepting or joining an open game puts its bet in: check the limit on
      // the bet itself, before anything is rolled. (Checked only on the result,
      // a refused loss could be tapped again until it came out a win.)
      const bet = Number(c.game?.bet) || 0;
      const inAlready = as === c.game?.a || (Array.isArray(c.game?.crew) && c.game.crew.includes(as));
      if (!house && bet > 0 && c.status === 'open' && !inAlready && !['peek', 'cancel', 'decline'].includes(move)) {
        const big = betTooBig(bet, await balanceOf(me, myBank, data), data.cfg, await rulesFor(me));
        if (big) return note(...big);
      }
      const r = arcade.move(c.name, {
        pub: { ...c.game, status: c.status },
        secret: secret.data(),
        me: as,
        move,
        balance: house ? 0 : await balanceOf(me, myBank, data),
        now,
        verified,
        ...(fight && { alive: fight.alive }),
      });
      if (r.error) return note(r.error);
      if (!r.write) return { ok: true, serverNow: now };
      // Money for an old name is the person's now.
      const money = r.money.map((x) => ({ ...x, name: data.rename(x.name) }));
      // Accepting or joining puts in a bet: the same limit as starting one.
      if (!house) {
        const big = betTooBig(stakeOf(money, me), await balanceOf(me, myBank, data), data.cfg, await rulesFor(me));
        if (big) return note(...big);
      }
      const capped = await payOut(tx, money, house ? {} : { [me]: myBank }, now, { game: c.name, id: msgId, conv }, data);
      if (fight) writeBattleRecords(tx, fight, { ...r.pub }, now);
      const { status, ...game } = withCapped(r.pub, capped);
      if (arcade.isLive(status)) tx.set(secretRef, secretWith(r.secret, conv, now, playersOf(r.pub)));
      else tx.delete(secretRef);
      tx.update(msgRef, { 'cmd.game': game, 'cmd.status': status });
      // The card as written goes back too, so the player sees the move even
      // if their copy of the chat is behind. still: no coins of theirs moved
      // (withBalance skips its reads).
      const mineMoved = money.some((x) => x.name === me) || (r.awards || []).some((x) => data.rename(x.person || '') === me);
      return { ok: true, serverNow: now, awards: r.awards || [], card: { game, status }, ...(!mineMoved && { still: true }) };
    }
    const player = data.rename(msg.get('by'));
    if (!house && move !== 'peek' && player !== me) return note('That’s not your game.');
    if (c.status !== 'playing') return { ok: true };
    const bank = (await tx.get(bankRef(player))).data() || {};
    // The bet may be held under an old name (renamed mid-game): closed there at the end.
    const olds = await oldBanksIn(tx, [player], data);
    // Doubling down puts in the bet again, so it has to be there.
    if (move === 'double' && (await balanceOf(player, bank, data)) < c.bet) return note('Not enough coins to double.');
    // Doubling makes it one bet of twice the size: never past the most a bet
    // can be (with the 4.0 rules; before them, only the balance limits it).
    const playerRules = await rulesFor(player);
    // (The same limit as any bet, against what they had before this game:
    // now plus the bet held.)
    if (move === 'double') {
      const big = betTooBig(2 * c.bet, (await balanceOf(player, bank, data)) + c.bet, data.cfg, playerRules);
      if (big) return note(big[0], 'Doubling would put this bet over it.');
    }
    const r = casino.moveGame(c.name, { ...c.game, status: c.status }, secret.data(), move, c.bet, now);
    if (r.error) return note(r.error);
    // Still flying: nothing to write.
    if (move === 'peek' && !r.done) return { ok: true, serverNow: now };
    const bet = c.bet + (r.extraBet || 0);
    const { status, ...game } = r.pub;
    const update = { 'cmd.game': game, 'cmd.status': status, 'cmd.bet': bet };
    if (r.done) {
      // The bet was taken when the game started (and again when doubling):
      // pay back what it won; the history shows the overall result. A win
      // that would put them over their ceiling pays up to it (capWin): their
      // balance before the game is what they have now plus the bet held.
      const won = r.payout - bet;
      const net = won > 0 ? capWin(won, (await balanceOf(player, bank, data)) + c.bet, playerRules) : won;
      const capped = net < won;
      const payout = bet + net;
      const entry = {
        game: c.name,
        icon: ICON[c.name],
        label: `${LABEL[c.name]}: ${net > 0 ? `won ${net}` : net < 0 ? `lost ${-net}` : 'bet back'}${capped ? cappedText(playerRules) : ''}`,
        shown: net,
        settles: msgId,
        card: `${conv}/${msgId}`,
      };
      const loud = await bigWin(tx, { who: player, game: c.name, bet, net, bank, now, id: msgId });
      tx.set(bankRef(player), casino.bankAfter(bank, player, payout - (r.extraBet || 0), entry, loud, now));
      closeOldHolds(tx, olds, msgId);
      Object.assign(update, { 'cmd.payout': payout, 'cmd.net': net, ...(capped && { 'cmd.capped': true }) });
      tx.delete(secretRef);
    } else tx.set(secretRef, secretWith(r.secret, conv, now, [player]));
    tx.update(msgRef, update);
    // still: the game goes on and no coins moved (withBalance skips its reads).
    // The card as written goes back too: on a slow connection the player's
    // copy of the chat can be seconds behind (a Mines tile tapped again there
    // was "Pick a closed tile").
    const card = { game, status, bet, ...(r.done && { payout: update['cmd.payout'], net: update['cmd.net'], ...(update['cmd.capped'] && { capped: true }) }) };
    return { ok: true, serverNow: now, card, ...(!r.done && { still: true }) };
  });
  const { awards, ...rest } = res || {};
  // A tournament game that just ended: the winner moves on (its own transaction).
  const tg = rest.card?.game?.tourney;
  if (tg?.id && !arcade.isLive(rest.card.status)) await tourneyTick(String(tg.id), now).catch((e) => logger.warn('tourney', tg.id, e.message));
  const cut = await payAwards(awards, msgId, now);
  // A prize the daily game limit cut short: the card shows what it paid.
  if (Object.keys(cut).length) await msgRef.update({ 'cmd.game.paid': cut }).catch(() => {});
  return rest;
}

// Coins a game's end pays (arcade.js awards: beating someone at Battleship,
// a trivia answer, a hangman word…): through awardCoins, once per game and
// person, within the 'game' daily limit. Returns { name: paid } for the
// prizes the limit cut short.
async function payAwards(awards, msgId, now) {
  const cut = {};
  for (const a of awards || []) {
    const paid = await awardCoins(
      db,
      { person: a.person, amount: a.amount, source: 'game', label: a.label, key: `game-${msgId}-${personId(a.person)}` },
      now,
    );
    if (paid < a.amount) cut[a.person] = paid;
  }
  return cut;
}

// What /challenge needs to know that the person's own data doesn't say: is
// the person they asked on the team (signed in, not waiting to be let in),
// what do they have, and is there already a challenge of yours waiting. All
// read fresh, inside the transaction that takes the bet.
async function challengeContext(tx, { me, words, roster, myBank, now, data }) {
  const { them, known } = challenge.parseWords(words, roster);
  let peer = null;
  if (known && them !== me && them !== arcade.BOT) {
    const aliases = data.rename.aliases(them).slice(0, 30);
    const devices = await db.collection('members').where('name', 'in', aliases).get();
    const theirBank = (await tx.get(bankRef(them))).data() || {};
    peer = { name: them, active: devices.docs.some((d) => memberOk(d.data())), balance: await balanceOf(them, theirBank, data) };
  }
  let hasOpen = false;
  if (myBank.chOpen?.conv && myBank.chOpen?.id) {
    const old = await tx.get(db.doc(`channels/${myBank.chOpen.conv}/messages/${myBank.chOpen.id}`));
    const c = old.get('cmd');
    hasOpen = c?.name === 'challenge' && c.status === 'open' && (c.game?.expiresAt || 0) > now && data.rename(c.game?.a) === me;
  }
  return { peer, hasOpen };
}

// ---- Pet battles (shared/battles.js) ----
// A person's pets doc, under any name they've gone by (read in the transaction).
async function petsDocOf(tx, name, data) {
  for (const n of data.rename.aliases(name).slice(0, 30)) {
    const snap = await tx.get(db.doc(`pets/${personId(n)}`));
    if (snap.exists) return snap.data();
  }
  return null;
}
// Each of a person's pets, alive and with them now, with its level (from
// its XP: lab time plus games and feeding, the same as their pet cards). Pets that died are no longer
// in the doc (petdeath.js moves them to petMemorials), so they can't battle.
const petsWithLevels = (doc, owner, data, now) =>
  petsIn(doc).map((pet) => ({ pet, level: levelOf(totalXp(owner, pet, data.shifts, now)).level }));

// What /battle needs that the person's own data doesn't say: the person they
// asked (on the team, their coins, their pets), your pets, and whether a
// battle of yours is already waiting. All read fresh in the transaction.
async function battleContext(tx, { me, words, roster, myBank, now, data }) {
  const { them, known } = battles.parseWords(words, roster);
  const myPets = petsWithLevels(await petsDocOf(tx, me, data), me, data, now);
  let peer = null;
  if (known && them !== me && them !== arcade.BOT) {
    const aliases = data.rename.aliases(them).slice(0, 30);
    const devices = await db.collection('members').where('name', 'in', aliases).get();
    const theirBank = (await tx.get(bankRef(them))).data() || {};
    const theirPets = petsWithLevels(await petsDocOf(tx, them, data), them, data, now);
    peer = { name: them, active: devices.docs.some((d) => memberOk(d.data())), balance: await balanceOf(them, theirBank, data), pets: theirPets };
  }
  let hasOpen = false;
  if (myBank.btOpen?.conv && myBank.btOpen?.id) {
    const old = await tx.get(db.doc(`channels/${myBank.btOpen.conv}/messages/${myBank.btOpen.id}`));
    const c = old.get('cmd');
    hasOpen = c?.name === 'battle' && c.status === 'open' && (c.game?.expiresAt || 0) > now && data.rename(c.game?.a) === me;
  }
  return { peer, myPets, hasOpen };
}

// Inside a battle's move: whether each pet is still with its owner (died,
// given away or released: the battle is off), and both records.
async function battleReads(tx, g, data) {
  const owners = [data.rename(g?.a || ''), data.rename(g?.b || '')];
  const docs = await Promise.all(owners.map((n) => (n ? petsDocOf(tx, n, data) : null)));
  const has = (doc, side) => petsIn(doc).some((p) => Number(p.adoptedAt) === Number(side?.born));
  const refs = owners.map((n) => db.doc(`petBattles/${personId(n || 'nobody')}`));
  const recs = await Promise.all(refs.map((ref) => tx.get(ref)));
  return { owners, refs, recs: recs.map((x) => (x.exists ? x.data() : null)), alive: { a: has(docs[0], g?.pa), b: has(docs[1], g?.pb) } };
}
// When a battle ends for real (a knockout, 12 rounds, someone gave up), each
// pet's win, loss or draw goes on its owner's record (petBattles), once: the
// card's status is read in the same transaction, so a finished battle never
// counts twice. Nothing about the pets themselves changes.
function writeBattleRecords(tx, fight, pub, now) {
  const rec = battles.recordOf(pub);
  if (!rec) return;
  [
    [0, pub.pa, rec.a],
    [1, pub.pb, rec.b],
  ].forEach(([k, side, result]) => {
    const person = fight.owners[k];
    if (person) tx.set(fight.refs[k], battles.recordAfter(fight.recs[k], { person, side, result, now }));
  });
}
// A pet died (petdeath.js): every live battle of its owner's gets a look
// from the house, which ends the ones whose pet is gone (bets back).
async function battlesGone(person) {
  const data = await coinData();
  const live = await db.collection('gameSecrets').where('where.players', 'array-contains-any', data.rename.aliases(person).slice(0, 10)).get();
  for (const d of live.docs) {
    const where = d.get('where');
    const msg = await db.doc(`channels/${where.conv}/messages/${d.id}`).get();
    if (msg.get('cmd.name') !== 'battle') continue;
    await runMove({ conv: where.conv, msgId: d.id, me: '', move: 'peek', data, now: Date.now(), house: true }).catch((e) => logger.warn('battle gone', d.id, e.message));
  }
}

// /give to a group (/give @Programming 10, /give @everyone 1), and any /give
// that comes with a key (the app sends one with every /give now).
// - Who it goes to comes from the server's own team (functions/groups.js):
//   the group's people now, plus anyone named, each checked against the
//   roster. The app only says which groups and names were typed.
// - All or nothing: one transaction writes every gift or none, after
//   checking the whole total against the balance read fresh inside it. The
//   bank doc is read and touched, so two at once take turns and the second
//   sees the first (the same as one /give, bets and buys).
// - The key makes it safe to send twice (a double tap, a retry after a lost
//   answer): each gift's id is made from the giver, the key and the person, so
//   it can only be written once, and a second try just says it's done.
// The overdue-loan lock and Controls (coins off) were checked before this.
async function giveMany(me, body, data, now) {
  const key = String(body.key || '');
  if (!/^[\w-]{8,40}$/.test(key)) throw new HttpsError('invalid-argument', 'Missing key.');
  const team = await groupTeam(db, data.rename);
  const g = body.group && typeof body.group === 'object' ? body.group : null;
  const groups = g ? (Array.isArray(g.groups) ? g.groups : []).map(String) : [];
  if (groups.some((x) => !SUBTEAMS.includes(x)) || groups.length > SUBTEAMS.length)
    return note('Which group?', `Groups: @everyone, ${SUBTEAMS.map((x) => `@${x}`).join(', ')}.`);
  const everyone = !!g?.everyone;
  // Everyone named by hand, each one checked against the server's roster.
  // As many as the team has (no group cap since 3.1.5); each one checked.
  const named = (g ? (Array.isArray(g.people) ? g.people : []) : [body.to])
    .slice(0, Math.max(GROUP_MAX, team.roster.length + 1))
    .map((n) => data.rename(cleanName(String(n || ''))));
  for (const n of named) {
    if (n === me && !g) return note('That’s you.', 'Your coins are already yours.');
    if (n !== me && !team.roster.includes(n)) return note(`Who’s ${n || 'that'}?`, g ? 'They aren’t on the team. Nothing was sent.' : '');
  }
  if (g && !groups.length && !everyone) return note('Which group?', 'Try: /give @Programming 10');
  const people = g ? resolveTargets({ groups, everyone, people: named }, { ...team, me }) : named;
  const label = g ? groupLabel({ groups, everyone }) : '';
  if (!people.length) return note(`Nobody in ${label} to give to.`, `${label} has nobody in it besides you.`);
  const batch = `${nameKey(me)}-${key}`;
  const refs = people.map((to) => db.doc(`coins/gift-${batch}-${nameKey(to)}`));
  return db.runTransaction(async (tx) => {
    // Sent before (a double tap or a retry): say what was sent, write nothing.
    const before = (await tx.getAll(...refs)).filter((d) => d.exists).map((d) => d.data());
    const myBank = (await tx.get(bankRef(me))).data() || {};
    if (before.length) {
      const sent = before.filter((x) => data.rename(x.from || '') === me);
      const total = sent.reduce((t, x) => t + x.amount, 0);
      return { ok: true, repeat: true, people: sent.map((x) => x.to), amount: sent[0]?.amount || 0, total, group: label, batch };
    }
    const mine = await freshCoins(me, myBank, data);
    // Everyone it goes to, for the ceiling: one who'd go over a googol
    // stops the whole gift (all or nothing, like the balance check).
    const balances = await balancesOf(
      people.filter((n) => n !== me),
      data,
      tx,
    );
    // Each one's own ceiling (their coin rules).
    const rules = await rulesBy(people);
    const made = g
      ? groupGiftEntries(
          me,
          { people, amount: body.amount, note: body.note, batch, group: label },
          { roster: team.roster, balance: mine.balance, balances, rulesOf: (n) => rules[n], now },
        )
      : (() => {
          const e = giftEntry(
            me,
            { to: people[0], amount: body.amount, note: body.note },
            { roster: team.roster, balance: mine.balance, toBalance: balances[people[0]], toRules: rules[people[0]], now },
          );
          return e.error ? e : { entries: [e], total: e.amount };
        })();
    if (made.error) return note(made.error, made.body);
    made.entries.forEach((e, i) => tx.set(refs[i], e));
    tx.set(bankRef(me), { ...myBank, name: me, touched: now });
    return { ok: true, entry: made.entries[0], people, amount: made.entries[0].amount, total: made.total, group: label, batch };
  });
}

export const play = onCall({ maxInstances: 5, invoker: 'public' }, withBalance(async (req) => {
  // The server's clock when the request arrived: it decides when a crash was
  // cashed out (never a time the app sends), before any reads slow it down.
  const now = Date.now();
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const member = await db.doc(`members/${uid}`).get();
  if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
  const data = await coinData();
  const me = data.rename(member.get('name'));
  // Asher (shared/team.js isOwner): Controls switches don't apply to him.
  const owner = isOwner(member.data(), data.rename);
  const { action, game, conv = '', args = [], msgId, move, replyTo = null } = req.data || {};
  // A warm-up when a live game starts: this instance is up and its caches
  // are filled, so the next tap doesn't wait for them. Nothing else happens.
  if (action === 'warm' || move === 'warm') return { ok: true, serverNow: now };
  const words = (Array.isArray(args) ? args : []).map(String).slice(0, 6);

  // Loans (functions/loans.js): an overdue loan locks gifts, bets and moves
  // that put coins in, until it's paid. Free games and earning still work.
  // The card someone is accepting or joining, read once: what it is decides
  // the checks below (a pet battle with no bet puts no coins in).
  const ids = /^[\w-]{1,40}$/.test(conv) && /^[\w-]{1,40}$/.test(msgId || '');
  const joining = action === 'move' && ['accept', 'join'].includes(String(move)) && ids ? (await db.doc(`channels/${conv}/messages/${msgId}`).get()).get('cmd') || null : null;
  const battleBet = (c) => c?.name === 'battle' && c.game?.bet > 0;
  const freeBattle = joining?.name === 'battle' && !battleBet(joining);
  // A pet battle puts coins in only with a bet.
  const betting =
    action === 'gift' ||
    (action === 'move'
      ? ['accept', 'join', 'double', 'rock', 'paper', 'scissors'].includes(String(move)) && !freeBattle
      : action !== 'prize' &&
        (game === 'battle'
          ? battles.hasBet(words)
          : casino.CASINO.includes(game) || (arcade.MULTI.includes(game) && !['trivia', 'hangman', 'typerace'].includes(game))));
  const lock = betting ? await loans.lockOf(me) : null;
  if (lock) return note(lock.title, lock.body);
  // Gambling buddy (functions/buddy.js): a lock that's on refuses every new
  // casino bet (casino games, lottery tickets, doubling down). Games already
  // going can be finished; arcade games, gifts and prizes aren't touched.
  if (buddyBlocks({ action, game, move, args: words })) {
    const b = await buddies.lockOf(me);
    if (b) return note(lockNote(b).title, lockNote(b).body);
  }

  // Tournaments (3.15): make one, sign up, leave, start now, call off, or a look.
  if (action === 'tourney') return tourneyAction({ me, member, owner, body: req.data || {}, data, now });

  // A gift to a teammate, or a prize from an ad game or the prize wheel. The
  // bank doc is read and touched so two at once (or one during a bet) take
  // turns, and the second one sees the first.
  if (action === 'gift' || action === 'prize') {
    if (!owner) {
      const controls = (await db.doc('settings/controls').get()).data() || {};
      if ((controls.off || []).includes('coins')) return note('🪙 Jackson coins are off right now.');
      // /give switched off in Commands: the Coins screen's Send is too.
      if (action === 'gift' && isOff('give', (await db.doc('settings/team').get()).get('commands')))
        return note('/give is turned off', 'Sending coins is off for now.');
    }
    const body = req.data || {};
    // Ad prizes only while those ads are on for them.
    if (action === 'prize') {
      const off = adPrizeOff((await db.doc('settings/team').get()).get('ads'), body.what, me, { admin: member.get('admin') === true, rename: data.rename });
      if (off) return note(...off);
    }
    if (action === 'gift' && (body.group || body.key)) return giveMany(me, body, data, now);
    const roster =
      action === 'gift' ? (await db.collection('people').get()).docs.map((d) => data.rename(d.get('name') || '')).filter(Boolean) : [];
    const to = action === 'gift' ? data.rename(String(body.to || '')) : '';
    return db.runTransaction(async (tx) => {
      const myBank = (await tx.get(bankRef(me))).data() || {};
      const mine = await freshCoins(me, myBank, data);
      // The person it goes to, for the ceiling (MAX_BALANCE).
      const toBalance = to && to !== me && roster.includes(to) ? (await balancesOf([to], data, tx))[to] : undefined;
      const toRules = to ? await rulesFor(to) : undefined;
      const entry =
        action === 'gift'
          ? giftEntry(me, { ...body, to }, { roster, balance: mine.balance, toBalance, toRules, now })
          : prizeEntry(me, body, { ledger: mine.ledger, gameCap: data.gameCap, now, balance: mine.balance, rules: await rulesFor(me) });
      if (entry.error) return note(entry.error, entry.body);
      tx.set(db.collection('coins').doc(), entry);
      tx.set(bankRef(me), { ...myBank, name: me, touched: now });
      return { ok: true, entry };
    });
  }

  // A move in a running game (or a peek at a crash).
  if (action === 'move') {
    if (!/^[\w-]{1,40}$/.test(conv) || !/^[\w-]{1,40}$/.test(msgId || '')) throw new HttpsError('invalid-argument', 'Which game?');
    // The board games and Parts Empire came with 4.0: nobody else accepts or
    // joins one (moves in a game already going still work, so it can finish).
    if ((String(move) === 'accept' || String(move) === 'join') && V4_GAMES.includes(joining?.name) && !(await v4For(me))) return note(SOON);
    // Accepting a challenge puts coins in: not while coins are off (Controls).
    // Accepting or joining any game: not on shift when Casino and games during shifts is off.
    // Pet battles switched off (Controls): no accepting (one already going can finish).
    if ((String(move) === 'accept' || String(move) === 'join') && !owner) {
      const name = joining?.name;
      if (name === 'challenge' || name === 'battle' || casino.shiftLocked(name)) {
        const controls = (await db.doc('settings/controls').get()).data() || {};
        const coinsOff = (controls.off || []).includes('coins');
        if (name === 'challenge' && String(move) === 'accept' && coinsOff) return note('🪙 Jackson coins are off right now.');
        if (name === 'battle' && (controls.off || []).includes('petBattles')) return note(...battles.OFF_NOTE);
        if (battleBet(joining) && coinsOff) return note('🪙 Jackson coins are off right now.', 'A pet battle with a bet can’t start while they’re off.');
        // 3.11: a chess game with a bet, made before coins went off, can't start while they're off.
        if (name === 'chess' && String(move) === 'accept' && joining.game?.bet > 0 && coinsOff) return note('🪙 Jackson coins are off right now.', 'A chess game with a bet can’t start while they’re off.');
        // 3.15: the same for the other board games.
        if (arcade.BOARD_GAMES.includes(name) && String(move) === 'accept' && joining.game?.bet > 0 && coinsOff)
          return note('🪙 Jackson coins are off right now.', 'A game with a bet can’t start while they’re off.');
        if (name === 'empire' && String(move) === 'join' && joining.game?.bet > 0 && coinsOff)
          return note('🪙 Jackson coins are off right now.', 'A game with a bet can’t take players while they’re off.');
        if (casino.shiftLocked(name) && (controls.off || []).includes('casinoOnShift') && (await workContext(me, data)).onShift)
          return note(...casino.SHIFT_NOTE);
      }
    }
    // Gambling buddy: accepting a challenge, or a pet battle with a bet, is a
    // bet too (starting one is refused above, as a locked game).
    if (String(move) === 'accept' && (joining?.name === 'challenge' || battleBet(joining))) {
      const b = await buddies.lockOf(me);
      if (b) return note(lockNote(b).title, lockNote(b).body);
    }
    return runMove({ conv, msgId, me, move: String(move), data, now });
  }

  // A new command.
  // Coins and games only in #arcade (3.2): not another channel, not a DM.
  if (conv !== ARCADE) return { note: { ...ARCADE_NOTE } };
  const isCasino = casino.CASINO.includes(game);
  const isArcade = arcade.MULTI.includes(game);
  if (!isCasino && !isArcade && !casino.ECONOMY.includes(game)) throw new HttpsError('invalid-argument', 'Unknown command.');
  // The board games, Parts Empire and the daily jackpot came with 4.0: only for whoever has it.
  if ((V4_GAMES.includes(game) || game === jackpot.GAME) && !(await v4For(me))) return note(SOON);
  // Asher's switches: off, or not allowed in this channel (read fresh, not cached).
  const stop = blocked(game, serverGroup(game), conv, (await db.doc('settings/team').get()).get('commands'));
  if (stop) return { note: stop };
  // A group (@Programming, @everyone) in a bet, a game or /rob: say so,
  // never pick one person out of it (shared/groups.js).
  if (groupsIn(words.join(' ')).any)
    return note(`/${game} is one person at a time.`, 'Groups like @Programming or @everyone don’t work with it. Name one person.');
  // Bets are read with shared/amount.js (2k, 1.5k, 1,000); one that isn't a
  // whole number of coins says the nearest one instead of rounding it.
  const whole = casino.wholeCoinsNote(words);
  if (whole) return note(...whole);
  // Asher's Controls (src/controls.js): coins or this channel switched off for everyone but him.
  // A pet battle works with coins off (just for fun, no bet: battles.start
  // says so), unless battles themselves are off.
  let coinsOff = false;
  if (!owner) {
    const controls = (await db.doc('settings/controls').get()).data() || {};
    if ((controls.channelsOff || []).includes(conv)) return note('Not here.', 'This channel is off right now.');
    coinsOff = (controls.off || []).includes('coins');
    if (game === 'battle' && (controls.off || []).includes('petBattles')) return note(...battles.OFF_NOTE);
    if (coinsOff && game !== 'battle') return note('🪙 Jackson coins are off right now.');
    // The daily jackpot switched off (Controls): no tickets (a day already bought into is still drawn).
    if (game === jackpot.GAME && (controls.off || []).includes(jackpot.FEATURE)) return note(...jackpot.OFF_NOTE);
    if (casino.shiftLocked(game) && (controls.off || []).includes('casinoOnShift') && (await workContext(me, data)).onShift)
      return note(...casino.SHIFT_NOTE);
  }
  const roster = isArcade ? (await db.collection('people').get()).docs.map((d) => data.rename(d.get('name') || '')).filter(Boolean) : [];
  // The /trivia questions and /hangman words (bankStore.js), loaded before the transaction.
  const arcadeContent = isArcade ? (await quizBanks()).arcade : null;
  const msgRef = db.collection(`channels/${conv}/messages`).doc();
  const text = `/${game}${words.length ? ` ${words.join(' ')}` : ''}`.slice(0, 200);
  const post = (tx, cmd, mentions = []) =>
    tx.set(msgRef, {
      text,
      by: me,
      byUid: uid,
      at: now,
      cmd: { ...cmd, name: game },
      mentions,
      taskIds: [],
      replyTo,
      reactions: {},
      photo: null,
    });

  // My coin rules (the bet limit, my ceiling): the 4.0 rules, or the ones from before.
  const myRules = await rulesFor(me);
  return db.runTransaction(async (tx) => {
    const myBank = (await tx.get(bankRef(me))).data() || {};
    const balance = await balanceOf(me, myBank, data);

    if (game === 'lottery') {
      const lot = (await tx.get(lotteryRef)).data() || {};
      // One lottery card is open at a time: the round's first /lottery posts
      // it, and later tickets (typed, or its Buy buttons) go on that card.
      const openRef = lot.open ? db.doc(`channels/${lot.open.conv}/messages/${lot.open.id}`) : null;
      const open = openRef && (await tx.get(openRef)).exists ? lot.open : null;
      const drawAt = lot.drawAt && lot.drawAt > now ? lot.drawAt : nextFriday(now);
      const n = words[0] ? casino.parseBet(words[0], Math.floor(balance / casino.TICKET)) : 0;
      if (words[0] && (!n || n < 1)) return note('How many tickets?', `Tickets are ${casino.TICKET} coins. Try: /lottery 3`);
      const cost = (n || 0) * casino.TICKET;
      if (cost > balance) return note(`That’s ${coinsText(cost)} coins. You have ${coinsText(balance)}.`);
      const big = betTooBig(cost, balance, data.cfg, myRules);
      if (big) return note(...big);
      const tickets = { ...(lot.tickets || {}) };
      if (n) tickets[me] = (tickets[me] || 0) + n;
      const pot = (lot.pot || 0) + cost;
      const people = Object.keys(tickets).length;
      tx.set(lotteryRef, { pot, tickets, drawAt, round: lot.round || 1, last: lot.last || null, open: open || { conv, id: msgRef.id } });
      if (n)
        tx.set(bankRef(me), casino.bankAfter(myBank, me, -cost, { icon: '🎟️', label: `Lottery: ${n} ticket${n > 1 ? 's' : ''}` }, {}, now));
      if (!open) {
        post(tx, { bought: n || 0, mine: tickets[me] || 0, pot, drawAt, people, last: lot.last || null });
        return { ok: true };
      }
      tx.update(openRef, { 'cmd.pot': pot, 'cmd.people': people });
      return { ok: true, note: casino.lotteryNote(n, tickets[me] || 0, pot, open.conv, conv) };
    }

    if (game === jackpot.GAME) {
      // The day these tickets are for (today's until 6 PM, then tomorrow's),
      // and whether that day was just drawn (a draw that ran first).
      const day = jackpot.jackpotDay(now);
      const potRef = db.doc(`jackpot/${day}`);
      const [potSnap, drawSnap] = await Promise.all([tx.get(potRef), tx.get(db.doc(`jackpotDraws/${day}`))]);
      if (drawSnap.exists || potSnap.get('drawn')) return note('Today’s jackpot was just drawn.', 'Try again in a minute for tomorrow’s.');
      const pot = potSnap.exists ? jackpot.renamePot(potSnap.data(), data.rename) : jackpot.emptyPot(day);
      // A bare /jackpot is a look: nothing is bought or posted.
      if (!words[0]) return { note: jackpot.lookNote(pot, me, data.cfg.jackpot) };
      // One card a day: the day's first ticket posts it, later ones go on it.
      const openRef = pot.open?.conv && pot.open?.id ? db.doc(`channels/${pot.open.conv}/messages/${pot.open.id}`) : null;
      const open = openRef && (await tx.get(openRef)).exists ? pot.open : null;
      const r = jackpot.buy(pot, { me, word: words[0], cfg: data.cfg.jackpot, balance, now });
      if (r.error) return note(...r.error);
      // A ticket is a bet: the bet limit (4.0's coin rules) applies to each purchase.
      const big = betTooBig(r.cost, balance, data.cfg, myRules);
      if (big) return note(...big);
      tx.set(potRef, { ...r.pot, open: open || { conv, id: msgRef.id } });
      // Held until the draw settles it (the history says "Bet held: Jackpot 10 (playing)").
      tx.set(bankRef(me), casino.bankAfter(myBank, me, -r.cost, casino.holdEntry(jackpot.ICON, jackpot.LABEL, r.cost, jackpot.holdId(day)), {}, now));
      const mine = r.pot.tickets[me];
      const people = jackpot.peopleIn(r.pot);
      if (!open) {
        post(tx, { day, bought: r.n, mine, pot: r.pot.pot, drawAt: r.pot.drawAt, people });
        return { ok: true };
      }
      tx.update(openRef, { 'cmd.pot': r.pot.pot, 'cmd.people': people });
      return { ok: true, note: jackpot.boughtNote(r.n, mine, r.pot.pot, open.conv, conv) };
    }

    if (isArcade) {
      const content = { trivia: arcadeContent.trivia, words: arcadeContent.words };
      // Parts Empire: the board's names now (team management's, or the default); the game keeps them.
      if (game === 'empire') content.empire = (await tx.get(db.doc('settings/partsEmpire'))).data() || null;
      const more =
        game === 'challenge'
          ? await challengeContext(tx, { me, words, roster, myBank, now, data })
          : game === 'battle'
            ? { ...(await battleContext(tx, { me, words, roster, myBank, now, data })), coinsOff }
            : {};
      const r = arcade.start(game, { me, words, roster, balance, bank: myBank, now, content, ...more });
      if (r.error) return note(r.error);
      // The bet limit, on whatever the game takes from you to start.
      const big = betTooBig(stakeOf(r.money, me), balance, data.cfg, myRules);
      if (big) return note(...big);
      // A board game or Parts Empire (4.0) only with people who have 4.0 too.
      if (V4_GAMES.includes(game)) {
        const others = [r.pub.b, ...(r.pub.invited || [])].filter((n) => n && n !== me && n !== arcade.BOT && !String(n).startsWith('Trotbot'));
        for (const n of others) if (!(await v4For(n))) return note(`${n.split(' ')[0]} can’t play this one yet.`, 'Play Trotbot for now.');
      }
      // Where this card is, so "one challenge (or battle) waiting at a time" can be checked later.
      if (r.open) r.money[0].extra = { ...r.money[0].extra, [game === 'battle' ? 'btOpen' : 'chOpen']: { conv, id: msgRef.id } };
      const capped = await payOut(tx, r.money, { [me]: myBank }, now, { game, id: msgRef.id, conv }, data);
      tx.set(db.doc(`gameSecrets/${msgRef.id}`), secretWith(r.secret, conv, now, [me, ...playersOf(r.pub)]));
      const { status, ...g } = withCapped(r.pub, capped);
      post(tx, { game: g, status, bet: g.bet || 0 }, r.mentions);
      return { ok: true, serverNow: now, id: msgRef.id };
    }

    if (isCasino) {
      const bet = casino.parseBet(words[0], balance);
      if (!bet || bet < 1) return note(`/${game} needs a bet`, `Try: /${game} 20 (or 1k, all, half, 25%). You have ${coinsText(balance)} coins.`);
      if (bet > balance) return note(`You only have ${coinsText(balance)} coins.`, 'Try /daily, /work, or /beg.');
      // The bet limit (coins.js maxBet: half your coins, 1,000 at most, by default).
      const big = betTooBig(bet, balance, data.cfg, myRules);
      if (big) return note(...big);
      const r = casino.startGame(game, bet, words.slice(1), secureRandom, now);
      if (r.error) return note(r.error);
      const { status = 'done', ...game2 } = r.pub;
      if (r.done) {
        // A win that would put them over their ceiling pays up to it (capWin).
        const net = capWin(r.payout - bet, balance, myRules);
        const capped = net < r.payout - bet;
        const loud = await bigWin(tx, { who: me, game, bet, net, bank: myBank, now, id: msgRef.id });
        tx.set(
          bankRef(me),
          casino.bankAfter(
            myBank,
            me,
            net,
            { game, icon: ICON[game], label: `${LABEL[game]}: ${net >= 0 ? `won ${net}` : `lost ${-net}`}${capped ? cappedText(myRules) : ''}`, card: `${conv}/${msgRef.id}` },
            loud,
            now,
          ),
        );
        post(tx, { game: game2, status, bet, payout: bet + net, net, ...(capped && { capped: true }) });
      } else {
        // Take the bet now; the end of the game pays back what it won. The
        // history shows it as held until then.
        tx.set(bankRef(me), casino.bankAfter(myBank, me, -bet, casino.holdEntry(ICON[game], LABEL[game], bet, msgRef.id), {}, now));
        tx.set(db.doc(`gameSecrets/${msgRef.id}`), secretWith(r.secret, conv, now, [me]));
        post(tx, { game: game2, status, bet });
      }
      return { ok: true, serverNow: now, id: msgRef.id };
    }

    // Economy. The cooldowns and /daily count the old names' bank docs too.
    const cool = ['rob', 'daily', 'work', 'beg'].includes(game) ? casino.withOldCooldowns(myBank, (await oldBanksIn(tx, [me], data)).map((d) => d.data())) : myBank;
    if (game === 'rob') {
      const target = words.join(' ').replace(/^@/, '');
      const people = (await db.collection('people').get()).docs.map((d) => data.rename(d.get('name') || '')).filter(Boolean);
      const lower = target.toLowerCase();
      const them =
        people.find((n) => lower.includes(n.toLowerCase())) || people.find((n) => n.toLowerCase().split(' ')[0] === lower.split(' ')[0]);
      if (!them) return note('Rob who?', 'Try: /rob @name');
      if (them === me) return note('You can’t rob yourself.', 'You’d just be moving coins between pockets.');
      const theirBank = (await tx.get(bankRef(them))).data() || {};
      const theirBalance = await balanceOf(them, theirBank, data);
      // Near the ceiling, whoever gets the coins takes in only up to it (capRob).
      const r = casino.capRob(casino.rob(cool, balance, theirBalance, now), balance, theirBalance, myRules, await rulesFor(them));
      if (r.error) return note(r.error);
      tx.set(
        bankRef(me),
        casino.bankAfter(
          myBank,
          me,
          r.amount,
          { icon: r.card.ok ? '🦹' : '🚓', label: r.card.ok ? `Robbed ${them}` : `Caught robbing ${them}` },
          r.bank,
          now,
        ),
      );
      tx.set(
        bankRef(them),
        casino.bankAfter(
          theirBank,
          them,
          r.theirs,
          { icon: r.card.ok ? '😱' : '🚓', label: r.card.ok ? `Robbed by ${me}` : `${me} paid you a fine` },
          {},
          now,
        ),
      );
      post(
        tx,
        {
          ...r.card,
          to: them,
          line: r.card.ok ? `robbed you and got away with ${coinsText(r.amount)} coins` : `tried to rob you and paid you a ${coinsText(r.amount)} coin fine`,
        },
        [them],
      );
      return { ok: true, id: msgRef.id };
    }
    const r =
      game === 'daily'
        ? casino.daily(cool, nyDay(now), nyDay(now - 86400000))
        : game === 'work'
          ? casino.work(cool, now, secureRandom, await workContext(me, data))
          : casino.beg(cool, now);
    if (r.error) return note(r.error);
    // /work grows with the balance (3.2, EARN_SCALE.work: its lowest in the
    // last day), only with the rules from before 4.0 (myRules.scale).
    if (game === 'work' && r.amount > 0 && myRules.scale) {
      const scaled = scaledPay('work', r.amount, earnBalance((await freshCoins(me, myBank, data)).history, now), myRules);
      if (scaled > r.amount) {
        r.amount = scaled;
        r.card = { ...r.card, amount: scaled, scaled: true };
      }
    }
    // /work and /beg pay up to the ceiling at most.
    if (game !== 'daily' && capWin(r.amount, balance, myRules) < r.amount) {
      r.amount = capWin(r.amount, balance, myRules);
      r.card = { ...r.card, amount: r.amount, capped: true };
    }
    const label = { daily: `Daily coins (streak ${r.card.streak})`, work: `Work: ${r.card.job}`, beg: 'Begging' }[game];
    if (game === 'daily') {
      // /daily is an award (source 'game'): it shares the 20-a-day limit
      // with the games. The bank keeps the streak.
      const a = await prepareAward(
        tx,
        db,
        { person: me, amount: r.amount, source: 'game', label, key: `cmd-daily-${personId(me)}-${nyDay(now)}` },
        now,
      );
      a.write(tx);
      tx.set(bankRef(me), casino.bankAfter(myBank, me, 0, null, r.bank, now));
      post(tx, { ...r.card, amount: a.pay, ...(a.pay < r.amount && { limit: AWARD_CAPS.game }) });
      return { ok: true, id: msgRef.id };
    }
    tx.set(
      bankRef(me),
      casino.bankAfter(myBank, me, r.amount, r.amount ? { icon: { daily: '📅', work: '🛠️', beg: '🥺' }[game], label } : null, r.bank, now),
    );
    post(tx, r.card);
    return { ok: true, id: msgRef.id };
  });
}));

// ---------- Tetris and Minesweeper (functions/shared/funGames.js) ----------
// A game starts here (the server picks the seed) and ends here: the moves are
// replayed, so the coins it pays (awardCoins, 'game'), a race card's result
// and a tournament score are whatever the moves really did. funGames/{id}
// (one per game played) and funSecrets are server-only.

const funRef = (id) => db.doc(`funGames/${id}`);
const validId = (id) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id);

async function caller(req) {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const member = await db.doc(`members/${uid}`).get();
  if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
  const rename = await renamer();
  return { uid, me: rename(member.get('name')), rename, owner: isOwner(member.data(), rename) };
}

// Tournament boards are made from the tournament's seed and this, so nobody
// can work out a board from the tournament doc before they start a game.
async function tournamentPepper() {
  const ref = db.doc('funSecrets/pepper');
  return db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (d.exists) return d.get('value');
    const value = randomBytes(16).toString('hex');
    tx.set(ref, { value });
    return value;
  });
}

// A tournament's seed, from tournamentSecrets/{id} (server only). One made
// before the seed moved there still has it on the doc the team reads: move it.
async function tournamentSeed(id) {
  const ref = db.doc(`tournamentSecrets/${id}`);
  const tref = db.doc(`tournaments/${id}`);
  return db.runTransaction(async (tx) => {
    const [d, t] = await Promise.all([tx.get(ref), tx.get(tref)]);
    const onDoc = t.exists && t.get('seed') != null;
    const seed = d.exists && d.get('seed') ? d.get('seed') : String(t.get('seed') || randomBytes(6).toString('hex'));
    if (!d.exists || !d.get('seed')) tx.set(ref, { seed });
    if (onDoc) tx.update(tref, { seed: FieldValue.delete() });
    return seed;
  });
}

// The seed one game is played from: a keyed hash, so knowing it (a Tetris
// game hands it to the phone, since the pieces are shown) says nothing about
// the key, the tournament's seed or any other attempt's pieces.
const gameSeed = (pepper, ...parts) => createHmac('sha256', pepper).update(parts.join('#')).digest('hex').slice(0, 24);

// The key a person has in a tournament's players map (they may have joined under an old name).
const playerKey = (t, me, rename) => rename.aliases(me).find((n) => t.players?.[n]) || null;

// Marks a session finished, once. Returns false if it already was.
async function closeSession(ref, patch) {
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (!cur.exists || cur.get('done')) return false;
    tx.update(ref, { done: true, ...patch });
    return true;
  });
}

export const funGame = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
  const { uid, me, rename, owner } = await caller(req);
  const body = req.data || {};
  const now = Date.now();

  if (body.action === 'start') {
    const game = body.game;
    const mode = String(body.mode || '');
    if (!fun.GAMES.includes(game) || !fun.MODES[game][mode]) throw new HttpsError('invalid-argument', 'Which game?');
    if (isOff(game, (await db.doc('settings/team').get()).get('commands')))
      return note(`/${game} is turned off`, 'It’s off for now. Type / to see what’s on.');
    // Controls: Casino and games during shifts off (Asher is exempt).
    if (!owner && ((await db.doc('settings/controls').get()).get('off') || []).includes('casinoOnShift')) {
      const open = await db.collection('shifts').where('end', '==', null).get();
      if (open.docs.some((d) => rename(d.get('person') || '') === me)) return note(...casino.SHIFT_NOTE);
    }
    const s = { person: me, uid, game, mode, startedAt: now, done: false, level: 1, speed: '', race: null, tournament: null };
    if (mode === 'race') {
      const { conv, msgId } = body.race || {};
      if (!validId(conv) || !validId(msgId)) throw new HttpsError('invalid-argument', 'Which race?');
      const c = (await db.doc(`channels/${conv}/messages/${msgId}`).get()).get('cmd');
      if (!c || c.name !== game || c.status !== 'playing') return note('That race isn’t on.');
      const g = c.game || {};
      if (me !== g.a && me !== g.b) return note('You’re not in this race.');
      if (g.results?.[me]) return note('You already finished this race.');
      if (now > g.endsAt) return note('That race is over.');
      Object.assign(s, { seed: g.seed, level: g.level || 'beginner', race: { conv, msgId } });
    } else if (mode === 'tournament') {
      const id = body.tournament;
      if (!validId(id)) throw new HttpsError('invalid-argument', 'Which tournament?');
      const t = (await db.doc(`tournaments/${id}`).get()).data();
      if (!t || t.game !== fun.tourGame(game)) return note('That tournament is gone.');
      if (t.status === 'done' || now >= t.endsAt) return note('That tournament is over.');
      if (t.opensAt && now < t.opensAt) return note('That tournament hasn’t started yet.');
      const key = playerKey(t, me, rename);
      if (!key) return note('Join it first.', 'Tournament entries are in the market.');
      if (t.players[key].voided) return note('Your result in this tournament was voided.', 'Team management voided it, so new games don’t count.');
      const tries = await db.collection('funGames').where('tournament', '==', id).where('person', '==', me).count().get();
      const attempt = tries.data().count + 1;
      const [base, pepper] = await Promise.all([tournamentSeed(id), tournamentPepper()]);
      Object.assign(s, {
        tournament: id,
        attempt,
        // Tetris: everyone's 1st game has the same pieces, everyone's 2nd the
        // next… Minesweeper: a board of your own each time (it's played on the
        // server, and someone who cleared a board can't hand it to a teammate).
        seed: game === 'minesweep' ? gameSeed(pepper, base, uid, attempt) : gameSeed(pepper, base, attempt),
        level: game === 'minesweep' ? (mines.LEVELS[t.level] ? t.level : fun.TOURNAMENT_LEVEL) : 1,
      });
    } else {
      s.seed = newSeed();
      if (game === 'tetris') s.level = Math.max(1, Math.min(15, Math.floor(Number(body.level)) || 1));
      else s.level = mines.LEVELS[body.level] ? body.level : 'beginner';
      // Trotbot's level (checked against fun.BOT_LEVELS) is set here, once:
      // 'finish' plays and pays the session's level, never the app's word.
      if (mode === 'bot') Object.assign(s, fun.botPick(body));
    }
    const ref = db.collection('funGames').doc();
    await ref.set(s);
    // A server-run game's seed stays here (see 'sweep').
    const server = fun.serverRun(s);
    return { ok: true, id: ref.id, seed: server ? null : s.seed, server, mode, level: s.level, speed: s.speed, botLevel: s.botLevel || '', attempt: s.attempt || 0, serverNow: now };
  }

  // A Minesweeper tournament game (fun.serverRun): the phone sends its taps
  // ([[action, cell], …], a few at once if they piled up) and the server
  // plays them on the board only it has, answering with the cells they
  // opened. The clock is the server's, from the first reveal. from: how many
  // taps the phone sent before these, so a resend after a lost answer skips
  // the ones already played (and gets every open cell back).
  if (body.action === 'sweep') {
    if (!validId(body.id)) throw new HttpsError('invalid-argument', 'Which game?');
    const { acts, from } = body;
    const cells = mines.LEVELS.expert.w * mines.LEVELS.expert.h;
    const okAct = (a) => Array.isArray(a) && a.length === 2 && [0, 1, 2].includes(a[0]) && Number.isInteger(a[1]) && a[1] >= 0 && a[1] < cells;
    if (!Array.isArray(acts) || acts.length > 100 || !acts.every(okAct) || !Number.isInteger(from) || from < 0)
      throw new HttpsError('invalid-argument', 'Those taps don’t look right.');
    const ref = funRef(body.id);
    let held = null;
    const out = await db.runTransaction(async (tx) => {
      const s = (await tx.get(ref)).data();
      if (!s || s.person !== me || !fun.serverRun(s)) return note('That game is gone.');
      if (s.done) return note('That game is already over.');
      const tref = db.doc(`tournaments/${s.tournament}`);
      const td = (await tx.get(tref)).data();
      const received = s.received || 0;
      if (from > received) return note('That game got out of step.', 'Start a new one.');
      const fresh = acts.slice(received - from);
      const log = s.log || [];
      const tooLong = now > s.startedAt + fun.tournamentGrace(s.game);
      const firstAt = s.firstAt || (fresh.some(([k]) => k !== mines.ACT.flag) ? now : 0);
      const ms = firstAt ? Math.max(log.length ? log[log.length - 3] : 0, now - firstAt) : 0;
      const opts = fun.gameOpts(s);
      const turn = mines.serverTurn(opts, log, tooLong ? [] : fresh, ms);
      const patch = { log: turn.log, received: from + acts.length, firstAt };
      const view = {
        open: received > from ? mines.openCells(turn.game) : turn.open,
        done: turn.done || turn.full || tooLong,
        won: turn.won,
        lost: turn.lost,
        boom: turn.boom,
        ms: turn.game.ms,
      };
      if (!view.done) {
        tx.update(ref, patch);
        return { ok: true, ...view };
      }
      // Over: the whole game is replayed and checked like any other.
      const r = mines.replay(opts, turn.log);
      const problem = tooLong ? 'That game took too long to count.' : turn.full ? 'That game had too many taps.' : r.error || '';
      const result = r.error ? mines.summary(turn.game) : r;
      const score = problem ? null : fun.tournamentScore(s.game, result);
      const rec = recordTournamentRun(tx, { sref: ref, tref, td, me, rename, s, r: result, score, problem, now, patch });
      held = rec.held ? td : null;
      const where = (turn.game.mines || []).flatMap((m, i) => (m ? [i] : []));
      return { ...rec, ...view, mines: where, result };
    });
    if (held) await heldForReview(me, held);
    return out;
  }

  if (body.action === 'finish') {
    if (!validId(body.id)) throw new HttpsError('invalid-argument', 'Which game?');
    const ref = funRef(body.id);
    const s = (await ref.get()).data();
    if (!s || s.person !== me) return note('That game is gone.');
    if (s.done) return note('That game is already in.');
    if (s.mode === 'tournament') return note('Tournament games go in with submitTournamentScore.');
    const r = fun.replayGame(s, body.moves);
    if (r.error) return note(r.error);
    const problem = fun.timingProblem(s, r, now - s.startedAt);
    if (s.mode === 'race') {
      if (!(await closeSession(ref, { finishedAt: now, result: r, problem }))) return note('That game is already in.');
      const data = await coinData();
      // A game that didn't pass the clock check counts as giving up.
      const out = await runMove({ ...s.race, me, move: problem ? 'resign' : 'finish', data, now, verified: problem ? null : r });
      if (problem) return note(problem);
      return out.note ? out : { ok: true, result: r };
    }
    const bot = s.mode === 'bot' ? fun.botResult(s) : null;
    const won = bot ? fun.beatBot(s.game, r, bot) : false;
    const controls = (await db.doc('settings/controls').get()).data() || {};
    const coinsOff = !owner && (controls.off || []).includes('coins');
    const coins = problem || coinsOff ? 0 : fun.coinsFor(s, r, won);
    if (!(await closeSession(ref, { finishedAt: now, result: r, bot, won, coins, problem }))) return note('That game is already in.');
    const label = `${fun.GAME_LABEL[s.game]}: ${bot ? (won ? 'beat Trotbot' : 'lost to Trotbot') : fun.resultLine(s.game, s.mode, r)}`;
    const paid = coins ? await awardCoins(db, { person: me, amount: coins, source: 'game', label, key: `game-${body.id}` }, now) : 0;
    if (problem) return note(problem, 'It doesn’t count, and pays nothing.');
    if (paid) await ref.update({ paid });
    return { ok: true, result: r, bot, won, coins, paid };
  }

  // Post a finished game to chat (the card shows what the server checked).
  if (body.action === 'share') {
    if (!validId(body.id) || !validId(body.conv) || body.conv === 'announcements') throw new HttpsError('invalid-argument', 'Where?');
    // Game cards go in #arcade (3.2), like every coins-and-games card.
    if (body.conv !== ARCADE) return { note: { ...ARCADE_NOTE } };
    const ref = funRef(body.id);
    const s = (await ref.get()).data();
    if (!s || s.person !== me || !s.done || s.problem) return note('That game can’t be shared.');
    if (s.shared) return note('Already posted.');
    if (s.mode === 'race' || s.mode === 'tournament') return note('That one’s already on its card.');
    if (!owner) {
      const controls = (await db.doc('settings/controls').get()).data() || {};
      if ((controls.channelsOff || []).includes(body.conv)) return note('Not here.', 'This channel is off right now.');
    }
    const line = fun.resultLine(s.game, s.mode, s.result);
    await ref.update({ shared: true });
    await db.collection(`channels/${body.conv}/messages`).add({
      text: `/${s.game} · ${line}`,
      by: me,
      byUid: uid,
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
      photo: null,
    });
    return { ok: true };
  }
  throw new HttpsError('invalid-argument', 'Unknown action.');
});

// Inside a transaction, after its reads: saves a finished tournament game on
// its session and, when it's the player's new best, on the tournament. A run
// held for review (fun.reviewReason) goes on the tournament's review list
// instead, for team management to clear or void.
function recordTournamentRun(tx, { sref, tref, td, me, rename, s, r, score, problem, review = '', now, patch = {} }) {
  const key = td && playerKey(td, me, rename);
  tx.update(sref, { ...patch, done: true, finishedAt: now, result: r, score, problem, review: review || null });
  if (!key) return note('You’re not in that tournament.');
  if (problem) return note(problem);
  if (td.status === 'done') return note('That tournament is over.');
  if (td.players[key].voided) return note('Your result in this tournament was voided.', 'Team management voided it, so new games don’t count.');
  // Only a better result counts (td.better: high points or low seconds);
  // `at` is when the best was set, which breaks ties.
  const before = td.players[key].best ?? null;
  const text = fun.tournamentText(s.game, score);
  if (review) {
    // Capped, so a script sending run after run can't fill the doc.
    if (score != null && Object.keys(td.review || {}).length < 30)
      tx.update(tref, new FieldPath('review', sref.id), { name: key, score, at: now, why: review });
    return { ok: true, score, best: before, improved: false, held: true, why: review, text, bestText: fun.tournamentText(s.game, before) };
  }
  const improved = fun.beats(fun.betterOf(td), score, before);
  const best = improved ? score : before;
  if (improved) tx.update(tref, new FieldPath('players', key, 'best'), best, new FieldPath('players', key, 'at'), now);
  return { ok: true, score, best, improved, text, bestText: fun.tournamentText(s.game, best) };
}

// A run held for review: tell team management (after the transaction).
async function heldForReview(me, t) {
  const admins = await db.collection('members').where('admin', '==', true).get();
  const rename = await renamer();
  const to = [...new Set(admins.docs.map((d) => rename(d.get('name') || '')).filter(Boolean))];
  await notify(
    to.map((n) => ({
      to: n,
      type: 'market',
      icon: '🏆',
      title: `A ${t?.title || 'tournament'} run needs a look`,
      body: `${me.split(' ')[0]}’s game was faster than a person can play. Clear it or void it in the Market.`,
      open: 'view:market',
      by: me,
    })),
  ).catch((e) => logger.warn('review notify', e.message));
}

// A tournament game (tournaments/{id}, see the market): the moves are
// replayed on the tournament's pieces and the player's best is kept. The pot
// is paid out when the tournament ends (not here). session: the funGame
// 'start' that handed out the seed, so the clock can be checked. Minesweeper
// tournament games don't come here: they're played on the server ('sweep').
export const submitTournamentScore = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
  const { me, rename } = await caller(req);
  const { id, moves, session } = req.data || {};
  const now = Date.now();
  if (!validId(id) || !validId(session)) throw new HttpsError('invalid-argument', 'Which tournament?');
  const sref = funRef(session);
  const s = (await sref.get()).data();
  if (!s || s.person !== me || s.tournament !== id) return note('That game is gone.');
  if (s.done) return note('That game is already in.');
  if (fun.serverRun(s)) return note('That game is played on the server.');
  const tref = db.doc(`tournaments/${id}`);
  const t = (await tref.get()).data();
  if (!t || t.game !== fun.tourGame(s.game)) return note('That tournament is gone.');
  if (t.status === 'done' || s.startedAt >= t.endsAt) return note('That tournament is over.');
  if (now > s.startedAt + fun.tournamentGrace(s.game)) return note('That game took too long to count.');
  const r = fun.replayGame(s, moves);
  if (r.error) return note(r.error);
  const problem = fun.timingProblem(s, r, now - s.startedAt);
  const review = problem ? '' : fun.reviewReason(s, moves);
  const score = fun.tournamentScore(s.game, r);
  const res = await db.runTransaction(async (tx) => {
    const [cur, tdoc] = await Promise.all([tx.get(sref), tx.get(tref)]);
    if (cur.get('done')) return note('That game is already in.');
    return recordTournamentRun(tx, { sref, tref, td: tdoc.data(), me, rename, s, r, score, problem, review, now });
  });
  if (res.held) await heldForReview(me, t);
  return res;
});

// Every 10 minutes: finish games nobody finished, so no one's bet stays stuck
// on a card nobody has open. Multiplayer games settle by their own timers
// (an expired challenge, a type race that ended, a board game left alone);
// casino games left alone for casino.ABANDONED are played out for the player.
// ---------- The Parts Empire board (3.15, shared/empire.js) ----------
// settings/partsEmpire: team management's names for the spaces and groups,
// and the card texts. Only this writes it (the rules keep the app out), after
// cleanBoard checks every name. get: the board now (and the default, for the
// editor); save; reset (back to the default). Games already going keep the
// names they started with.
export const empireBoard = onCall({ maxInstances: 2, invoker: 'public' }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const member = await db.doc(`members/${uid}`).get();
  if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
  const action = String(req.data?.action || 'get');
  const ref = db.doc('settings/partsEmpire');
  if (action === 'get') return { ok: true, board: empire.boardOf((await ref.get()).data()), base: empire.DEFAULT_BOARD };
  if (member.get('admin') !== true) return note('Only team management can change the board.');
  // Parts Empire came with 4.0: its board editor too.
  if (!(await v4For((await renamer())(member.get('name') || '')))) return note(SOON);
  if (action === 'reset') {
    await ref.delete();
    return { ok: true, board: empire.DEFAULT_BOARD };
  }
  if (action !== 'save') throw new HttpsError('invalid-argument', 'Save or reset?');
  const c = empire.cleanBoard(req.data?.board);
  if (c.error) return note(c.error);
  const rename = await renamer();
  await ref.set({ ...c.board, by: rename(member.get('name') || ''), at: Date.now() });
  return { ok: true, board: c.board };
});

// ---------- Tournaments (3.15, shared/tournament.js) ----------
// A tournament is its pinned card in #arcade (cmd.name 'tourney', the whole
// tournament in cmd.game), plus a gameSecrets doc (tourney: true) so
// settleGames looks at it every 10 minutes. Only the server writes either.
// Entry fees are held like a bet (the bet limit applies) and the pot is paid
// through payOut, so the results count on the weekly casino board. Every
// match is a normal game card made here, with no bet; when one ends, runMove
// calls tourneyTick, which moves the winner on, makes the next cards and,
// at the end, pays the pot, all in one transaction. Doing it twice changes
// nothing (shared/tournament.js step).
const tourneyRef = (id) => db.doc(`channels/${ARCADE}/messages/${id}`);
const tourneySecret = (t) => ({ tourney: true, fee: t.fee, entrants: t.entrants, where: { conv: ARCADE, at: t.at, players: [] } });
const tourneyCard = (t) => ({ game: 'tourney', id: t.id, conv: ARCADE });
const renamed = (money, data) => money.map((x) => ({ ...x, name: data.rename(x.name) }));

async function tourneyAction({ me, member, owner, body, data, now }) {
  const op = String(body.op || '');
  const admin = member.get('admin') === true;
  const controls = (await db.doc('settings/controls').get()).data() || {};
  const coinsOff = !owner && (controls.off || []).includes('coins');
  if ((controls.channelsOff || []).includes(ARCADE) && !owner) return note('Not here.', '#arcade is off right now.');
  // Tournaments came with 4.0: nobody else starts one or signs up.
  if ((op === 'create' || op === 'join') && !(await v4For(me))) return note(SOON);
  // The Cat Cup is pet battles: not while they're switched off (Controls).
  const battlesOff = !owner && (controls.off || []).includes(battles.FEATURE);
  if (op === 'create') {
    if (!admin) return note('Only team management can start a tournament.');
    if (body.t?.game === tourney.CAT_CUP && battlesOff) return note(...battles.OFF_NOTE);
    const ref = db.collection(`channels/${ARCADE}/messages`).doc();
    const t = tourney.create(body.t || {}, { by: me, now, id: ref.id });
    if (t.error) return note(t.error, t.body);
    if (t.fee && coinsOff) return note('🪙 Jackson coins are off right now.', 'Make it with no entry fee, or wait until they’re back.');
    // The most anyone could put in for a fee: the team's bet limit (coins.js maxBet).
    if (t.fee > data.cfg.bets.max) return note(`The entry fee can be ${coinsText(data.cfg.bets.max)} coins at most.`, 'That’s the most a bet can be.');
    const batch = db.batch();
    batch.set(ref, {
      text: tourney.isCup(t) ? `🏆 ${t.name}: a pet battle tournament for cats` : `🏆 ${t.name}: a ${tourney.GAME_NAMES[t.game]} tournament`,
      by: 'Trotbot',
      byUid: 'trotbot',
      bot: true,
      at: now,
      cmd: { name: 'tourney', game: t, status: t.status },
      mentions: [],
      taskIds: [],
      replyTo: null,
      reactions: {},
      photo: null,
      pinned: true,
      pinnedAt: now,
      pinnedBy: me,
    });
    batch.set(db.doc(`gameSecrets/${ref.id}`), tourneySecret(t));
    await batch.commit();
    return { ok: true, id: ref.id };
  }
  const id = String(body.id || '');
  if (!/^[\w-]{1,40}$/.test(id)) throw new HttpsError('invalid-argument', 'Which tournament?');
  if (op === 'peek') {
    await tourneyTick(id, now);
    return { ok: true };
  }
  if (op === 'start') {
    if (!admin) return note('Only team management can start it early.');
    await tourneyTick(id, now, { startNow: true });
    return { ok: true };
  }
  if (op !== 'join' && op !== 'leave' && op !== 'cancel') throw new HttpsError('invalid-argument', 'Unknown tournament action.');
  if (op === 'cancel' && !admin) return note('Only team management can call it off.');
  // Signing up puts coins in: not with an overdue loan, not while coins are off.
  if (op === 'join') {
    const t0 = (await tourneyRef(id).get()).get('cmd.game');
    if (tourney.isCup(t0) && battlesOff) return note(...battles.OFF_NOTE);
    if (t0?.fee) {
      if (coinsOff) return note('🪙 Jackson coins are off right now.', 'A tournament with an entry fee can’t take sign-ups while they’re off.');
      const lock = await loans.lockOf(me);
      if (lock) return note(lock.title, lock.body);
    }
  }
  return db.runTransaction(async (tx) => {
    const [card, myBankSnap] = await Promise.all([tx.get(tourneyRef(id)), tx.get(bankRef(me))]);
    const c = card.get('cmd');
    if (!card.exists || c?.name !== 'tourney') return note('That tournament is gone.');
    const t = c.game;
    const myBank = myBankSnap.data() || {};
    const balance = await balanceOf(me, myBank, data);
    // The Cat Cup: the cat they sign up (body.born, else their first cat), read now.
    const cat = op === 'join' && tourney.isCup(t) ? catToEnter(petsIn(await petsDocOf(tx, me, data)), body.born) : null;
    let r;
    if (op === 'join') {
      if (t.fee) {
        const big = betTooBig(t.fee, balance, data.cfg, await rulesFor(me));
        if (big) return note(...big);
      }
      r = tourney.join(t, me, { balance, now, rename: data.rename, cat });
    } else if (op === 'leave') r = tourney.leave(t, t.entrants.find((n) => data.rename(n) === me) || me);
    else r = tourney.cancel(t);
    if (r.error) return note(r.error);
    const money = renamed(r.money, data);
    if (money.length) await payOut(tx, money, { [me]: myBank }, now, tourneyCard(t), data);
    const gone = r.t.status === 'cancelled';
    tx.update(tourneyRef(id), { 'cmd.game': r.t, 'cmd.status': r.t.status, ...(gone && { pinned: false }) });
    if (gone) tx.delete(db.doc(`gameSecrets/${id}`));
    else tx.set(db.doc(`gameSecrets/${id}`), tourneySecret(r.t));
    return { ok: true, card: { game: r.t, status: r.t.status } };
  });
}

// The Cat Cup: which of someone's pets they sign up. born: the one they
// picked (its adoptedAt), else their first cat; null if it isn't a cat of theirs.
function catToEnter(list, born) {
  const pick = born == null || born === '' ? list.find((p) => p.species === tourney.CUP_SPECIES) : list.find((p) => Number(p.adoptedAt) === Number(born));
  return pick || null;
}
// A person's pets doc and where it is, under any name they've gone by.
async function petsRefOf(tx, name, data) {
  for (const n of data.rename.aliases(name).slice(0, 30)) {
    const ref = db.doc(`pets/${personId(n)}`);
    const snap = await tx.get(ref);
    if (snap.exists) return { ref, data: snap.data() };
  }
  return null;
}

// Everything due for one tournament, in one transaction: sign-up over (or
// team management's Start now) → seeded and the first cards made; games
// that ended → winners move on, draws played again, the next cards made;
// the end → the pot paid and a note in #arcade. Safe to run any time.
async function tourneyTick(id, now = Date.now(), { startNow = false } = {}) {
  const data = await coinData();
  const ref = tourneyRef(id);
  const secretRef = db.doc(`gameSecrets/${id}`);
  await db.runTransaction(async (tx) => {
    const [card, secret] = await Promise.all([tx.get(ref), tx.get(secretRef)]);
    const c = card.get('cmd');
    if (!card.exists || c?.name !== 'tourney') {
      // The card was deleted: fees back (once: the secret goes with it).
      if (secret.exists) {
        const fee = secret.get('fee') || 0;
        const money = fee
          ? (secret.get('entrants') || []).map((n) => ({ name: data.rename(n), delta: fee, entry: { icon: tourney.ICON, label: 'Tournament: card deleted, fee back', shown: 0 } }))
          : [];
        if (money.length) await payOut(tx, money, {}, now, { game: 'tourney', id, conv: ARCADE }, data);
        tx.delete(secretRef);
      }
      return;
    }
    let t = c.game;
    if (t.status === 'done' || t.status === 'cancelled') {
      if (secret.exists) tx.delete(secretRef);
      return;
    }
    if (startNow && t.status === 'signup') t = { ...t, signupEnds: Math.min(t.signupEnds, now) };
    // The games being played now, read fresh.
    const flying = t.status === 'playing' ? t.matches.map((m, i) => (m.card && !m.winner ? i : -1)).filter((i) => i >= 0) : [];
    const snaps = await Promise.all(flying.map((i) => tx.get(db.doc(`channels/${ARCADE}/messages/${t.matches[i].card}`))));
    const ended = {};
    let lost = false;
    flying.forEach((i, k) => {
      const mc = snaps[k].get('cmd');
      // A match card someone deleted: it's made again.
      if (!snaps[k].exists || !mc) {
        t = tourney.setCard(t, i, '');
        lost = true;
      } else ended[i] = { status: mc.status, winner: mc.game?.winner || '' };
    });
    const s = tourney.step(t, ended, now, secureRandom);
    t = s.t;
    // The Cat Cup's XP, when this step (or a walkover below) ends it.
    let xp = s.xp || [];
    // The Cat Cup: each player's cat as it is now (with its level), or null
    // when it isn't with them anymore. Read once per person.
    const petDocs = new Map();
    const docOfPlayer = async (name) => {
      if (!petDocs.has(name)) petDocs.set(name, await petsRefOf(tx, data.rename(name), data));
      return petDocs.get(name);
    };
    const catNow = async (name) => {
      const born = t.pets?.[name]?.born;
      const pet = petsIn((await docOfPlayer(name))?.data || null).find((p) => Number(p.adoptedAt) === Number(born) && p.species === tourney.CUP_SPECIES);
      return pet ? { pet, level: levelOf(totalXp(data.rename(name), pet, data.shifts, now)).level } : null;
    };
    const cards = [];
    const tried = new Set();
    let walked = false;
    // A walkover can make the next match ready, so go round until nothing new.
    for (let pass = 0; pass < 8; pass++) {
      const ready = tourney.readyOf(t).filter((i) => !tried.has(i));
      if (!ready.length) break;
      for (const i of ready) {
        tried.add(i);
        const m = t.matches[i];
        const mc = tourney.isCup(t) ? tourney.matchCard(t, i, now, secureRandom, { [m.a]: await catNow(m.a), [m.b]: await catNow(m.b) }) : tourney.matchCard(t, i, now, secureRandom);
        if (mc.walkover) {
          const w = tourney.walkover(t, i, mc.walkover);
          if (!w.same) {
            t = w.t;
            xp = xp.concat(w.xp);
            walked = true;
          }
          continue;
        }
        if (mc.error) {
          logger.warn('tourney card', id, i, mc.error);
          continue;
        }
        const mref = db.collection(`channels/${ARCADE}/messages`).doc();
        cards.push({ ref: mref, mc, i });
        t = tourney.setCard(t, i, mref.id);
      }
    }
    if (!s.changed && !cards.length && !lost && !startNow && !walked) return;
    // The Cat Cup's prize: XP on the cats themselves (the same xpEarned that
    // games and feeding pay, shared/petxp.js withXp), never coins. Once: this
    // runs only on the step that marks it paid, in the same transaction.
    const xpWrites = [];
    for (const x of xp) {
      const found = await docOfPlayer(x.name);
      const list = petsIn(found?.data || null);
      const k = list.findIndex((p) => Number(p.adoptedAt) === Number(x.born));
      if (k >= 0) xpWrites.push({ ref: found.ref, doc: withXp({ ...found.data }, k, x.xp), x });
    }
    if (xp.length) t = { ...t, xpPaid: xp.map((x) => ({ name: x.name, pet: x.pet, xp: xpWrites.some((w) => w.x === x) ? x.xp : 0 })) };
    // Reads are done (payOut reads the banks it needs first); now the writes.
    const money = renamed(s.money, data);
    if (money.length) {
      const capped = await payOut(tx, money, {}, now, { game: 'tourney', id, conv: ARCADE }, data);
      if (Object.keys(capped).length) t = { ...t, capped };
    }
    for (const w of xpWrites) tx.set(w.ref, w.doc);
    for (const { ref: mref, mc, i } of cards) {
      const { status, ...game } = mc.pub;
      const m = t.matches[i];
      tx.set(mref, {
        text: `🏆 ${game.tourney.label}: ${m.a} vs ${m.b}`,
        by: 'Trotbot',
        byUid: 'trotbot',
        bot: true,
        at: now,
        cmd: { name: t.game, game, status, bet: 0 },
        mentions: mc.mentions,
        taskIds: [],
        replyTo: null,
        reactions: {},
        photo: null,
        // Tournaments came with 4.0: the app hides a match card without it.
        four: true,
      });
      tx.set(db.doc(`gameSecrets/${mref.id}`), secretWith(mc.secret, ARCADE, now, mc.mentions));
    }
    const over = t.status === 'done' || t.status === 'cancelled';
    tx.update(ref, { 'cmd.game': t, 'cmd.status': t.status, ...(over && { pinned: false }) });
    if (over) tx.delete(secretRef);
    else tx.set(secretRef, tourneySecret(t));
    if (t.status === 'done')
      tx.set(db.collection(`channels/${ARCADE}/messages`).doc(), {
        text: tourney.isCup(t) ? tourney.cupResult(t) : `🏆 ${t.winner} won ${t.name}!${t.second ? ` ${t.second} came second.` : ''}${t.prize ? ` Prize: ${t.prize}` : ''}`,
        // Tournaments came with 4.0: the app hides this without it.
        four: true,
        by: 'Trotbot',
        byUid: 'trotbot',
        bot: true,
        at: now + 1,
        mentions: [t.winner, t.second].filter(Boolean),
        taskIds: [],
        replyTo: null,
        reactions: {},
        photo: null,
      });
  });
}

export const settleGames = onSchedule({ schedule: 'every 10 minutes', timeZone: TIME_ZONE }, async () => {
  const now = Date.now();
  const live = await db.collection('gameSecrets').get();
  if (live.empty) return;
  const data = await coinData();
  for (const d of live.docs) {
    const where = d.get('where');
    if (!where?.conv) continue; // games from before this was kept
    // A tournament: sign-up over, games ended, the pot (tourneyTick).
    if (d.get('tourney')) {
      await tourneyTick(d.id, now).catch((e) => logger.warn('tourney', d.id, e.message));
      continue;
    }
    const msg = await db.doc(`channels/${where.conv}/messages/${d.id}`).get();
    const c = msg.get('cmd');
    let move = 'peek';
    if (c && !arcade.MULTI.includes(c.name)) {
      if (now - (where.at || 0) < casino.ABANDONED) continue;
      move = casino.abandonMove(c.name, c.game || {});
      if (!move) continue;
    }
    await runMove({ conv: where.conv, msgId: d.id, me: '', move, data, now, house: true }).catch((e) =>
      logger.warn('settle', d.id, e.message),
    );
  }
});

// Fridays at 6 PM (New York): draw the lottery. One ticket wins the whole pot.
export const drawLottery = onSchedule({ schedule: '0 18 * * 5', timeZone: TIME_ZONE }, async () => {
  const now = Date.now();
  await db.runTransaction(async (tx) => {
    const lot = (await tx.get(lotteryRef)).data();
    // The round's open card closes (unless someone deleted it).
    const openRef = lot?.open ? db.doc(`channels/${lot.open.conv}/messages/${lot.open.id}`) : null;
    const openCard = openRef && (await tx.get(openRef)).exists;
    if (!lot || !lot.pot || !Object.keys(lot.tickets || {}).length) {
      if (openCard) tx.update(openRef, { 'cmd.closed': true, 'cmd.pot': 0, 'cmd.people': 0, 'cmd.winner': null });
      tx.set(lotteryRef, { pot: 0, tickets: {}, drawAt: nextFriday(now + 60000), round: (lot?.round || 0) + 1, last: lot?.last || null });
      return;
    }
    const entries = Object.entries(lot.tickets);
    const total = entries.reduce((t, [, n]) => t + n, 0);
    let r = Math.floor(secureRandom() * total);
    const [winner, theirs] = entries.find(([, n]) => (r -= n) < 0) || entries[0];
    const bank = (await tx.get(bankRef(winner))).data() || {};
    // The pot pays up to the ceiling (MAX_BALANCE) at most; the rest isn't
    // paid to anyone. pot: what was in it; won: what the winner got.
    const winRules = await rulesFor(winner);
    const won = capWin(lot.pot, await balanceOf(winner, bank, await coinData()), winRules);
    const capped = won < lot.pot;
    if (openCard)
      tx.update(openRef, { 'cmd.closed': true, 'cmd.pot': lot.pot, 'cmd.people': entries.length, 'cmd.winner': winner, ...(capped && { 'cmd.won': won }) });
    tx.set(
      bankRef(winner),
      casino.bankAfter(bank, winner, won, { icon: '🎟️', label: `Won the lottery (${won} coins)${capped ? cappedText(winRules) : ''}` }, {}, now),
    );
    const last = { winner, pot: lot.pot, tickets: theirs, of: total, people: entries.length, at: now, ...(capped && { won }) };
    tx.set(lotteryRef, { pot: 0, tickets: {}, drawAt: nextFriday(now + 60000), round: (lot.round || 1) + 1, last });
    tx.set(db.collection('channels/arcade/messages').doc(), {
      text: `🎟️ ${winner} won the lottery: ${coinsText(won)} coins!${capped ? cappedText(winRules) : ''}`,
      by: 'Trotbot',
      byUid: 'trotbot',
      bot: true,
      at: now,
      cmd: { name: 'lottery', draw: last, line: `won the lottery: ${coinsText(won)} coins${capped ? cappedText(winRules) : ''}` },
      mentions: [winner],
      taskIds: [],
      replyTo: null,
      reactions: {},
      photo: null,
    });
  });
});

// The match schedule from FIRST's FTC Events API (Today's pit screen). Team
// management only. The key lives in two Firebase secrets, FTC_API_USER (the
// username it was issued to) and FTC_API_KEY (the authorization key). The
// deploy workflow fills them in from the GitHub secrets of the same names, or
// with "unset" until they're added; then this answers { notSetUp }.
const FTC_API_USER = defineSecret('FTC_API_USER');
const FTC_API_KEY = defineSecret('FTC_API_KEY');
const FTC_API = 'https://ftc-api.firstinspires.org/v2.0';

async function ftcGet(path, auth) {
  let res;
  try {
    res = await fetch(`${FTC_API}${path}`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    logger.warn('ftc events fetch', path, e?.message);
    throw new HttpsError('unavailable', 'Couldn’t reach FTC Events. Try again, or type the matches in.');
  }
  if (res.status === 401 || res.status === 403)
    throw new HttpsError('failed-precondition', 'FTC Events turned down the API key. Check FTC_API_USER and FTC_API_KEY.');
  // An event with no schedule (or no playoffs) yet answers 404 or nothing.
  if (res.status === 404 || res.status === 204) return null;
  if (!res.ok) {
    logger.warn('ftc events', path, res.status);
    throw new HttpsError('unavailable', `FTC Events answered ${res.status}. Try again in a minute, or type the matches in.`);
  }
  return res.json().catch(() => null);
}

export const ftcEvents = onCall(
  { maxInstances: 2, invoker: 'public', secrets: [FTC_API_USER, FTC_API_KEY], timeoutSeconds: 60 },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data()) || member.get('admin') !== true)
      throw new HttpsError('permission-denied', 'Only team management can pull the schedule.');
    const user = (FTC_API_USER.value() || '').trim();
    const key = (FTC_API_KEY.value() || '').trim();
    if (!user || !key || user === 'unset' || key === 'unset') return { notSetUp: true };
    const auth = Buffer.from(`${user}:${key}`).toString('base64');
    const { action } = req.data || {};
    const season = Number(req.data?.season) || seasonOf(Date.now());

    // The team's events this season, to pick from.
    if (action === 'events') {
      const data = await ftcGet(`/${season}/events?teamNumber=${TEAM_NUMBER}`, auth);
      const events = (data?.events || []).map((e) => ({
        code: String(e.code || ''),
        name: String(e.name || ''),
        start: String(e.dateStart || '').slice(0, 10),
        end: String(e.dateEnd || '').slice(0, 10),
        tz: String(e.timezone || ''),
        city: [e.city, e.stateprov].filter(Boolean).join(', '),
      }));
      return { events: events.sort((a, b) => a.start.localeCompare(b.start)) };
    }

    // Scouting (the Scout page): every team at the event and the rankings,
    // saved on scoutTeams. Notes and hand-typed names stay; only: 'rankings'
    // refreshes just the standings (one request).
    if (action === 'scout') {
      const code = String(req.data?.event || '')
        .trim()
        .toUpperCase();
      if (!/^[A-Z0-9]{2,20}$/.test(code)) throw new HttpsError('invalid-argument', 'Type the event code first (like USNYNYQ1).');
      const onlyRanks = req.data?.only === 'rankings';
      const teams = [];
      let pagesLeft = 8;
      for (let page = 1, total = 1; !onlyRanks && page <= total && pagesLeft-- > 0; page++) {
        const data = await ftcGet(`/${season}/teams?eventCode=${code}&page=${page}`, auth);
        total = Number(data?.pageTotal) || 1;
        for (const t of data?.teams || []) {
          const team = teamFromApi(t);
          if (team) teams.push(team);
        }
      }
      // Standings aren't out until the first qualification match is played;
      // a failure here shouldn't lose the team list.
      let ranks = [];
      let rankNote = '';
      try {
        ranks = ((await ftcGet(`/${season}/rankings/${code}`, auth))?.rankings || []).map((r) => ({ ...rankingFromApi(r), name: String(r.teamName || '').slice(0, 80) })).filter((r) => r.number);
      } catch (e) {
        if (onlyRanks) throw e;
        rankNote = 'Got the teams, but not the rankings.';
      }
      if (!teams.length && !ranks.length)
        return { error: `FTC Events has no teams for ${code} yet. Check the event code, or add teams by hand.` };
      const old = new Map((await db.collection('scoutTeams').get()).docs.map((d) => [d.id, d.data()]));
      const rankOfTeam = new Map(ranks.map((r) => [r.number, r.rank]));
      const all = new Map(ranks.map((r) => [r.number, { number: r.number, name: r.name, city: '' }]));
      for (const t of teams) all.set(t.number, { ...all.get(t.number), ...t });
      // A refresh of just the standings still clears the rank of a team that dropped off them.
      if (onlyRanks)
        for (const [id, was] of old) if (was.rank && !all.has(Number(id))) all.set(Number(id), { number: Number(id), name: '', city: '' });
      const now = Date.now();
      let batch = db.batch();
      let ops = 0;
      for (const t of all.values()) {
        const was = old.get(String(t.number));
        const doc = { number: t.number, event: code, syncedAt: now };
        // A name fixed by hand (or no name from FTC Events) stays.
        if (t.name && !was?.nameHand) doc.name = t.name;
        if (t.city) doc.city = t.city;
        if (!was) doc.source = 'api';
        if (rankOfTeam.has(t.number)) doc.rank = rankOfTeam.get(t.number);
        else if (!onlyRanks || was?.rank) doc.rank = FieldValue.delete();
        batch.set(db.doc(`scoutTeams/${t.number}`), doc, { merge: true });
        if (++ops >= 400) {
          await batch.commit();
          batch = db.batch();
          ops = 0;
        }
      }
      batch.set(db.doc('settings/team'), { scoutSyncedAt: now }, { merge: true });
      await batch.commit();
      return {
        ok: true,
        teams: onlyRanks ? Math.max(old.size, rankOfTeam.size) : all.size,
        ranked: rankOfTeam.size,
        added: [...all.keys()].filter((n) => !old.has(String(n))).length,
        note: rankNote,
      };
    }

    if (action !== 'sync' && action !== 'past') throw new HttpsError('invalid-argument', 'Unknown action.');
    const event = String(req.data?.event || '')
      .trim()
      .toUpperCase();
    if (!/^[A-Z0-9]{2,20}$/.test(event)) throw new HttpsError('invalid-argument', 'Type the event code first (like USNYNYQ1).');
    // A past event's results (4.0, Competitions): its matches, scores and our
    // match log, without touching competition mode or the Scout page.
    if (action === 'past') {
      if (!(await v4For((await renamer())(member.get('name') || '')))) return { error: SOON };
      return syncEvent(event, season, auth, { past: true });
    }
    return syncEvent(event, season, auth);
  },
);

// Pull one event from FTC Events (the Pull button, and compAutoSync every
// few minutes during competition mode): our matches, everyone's matches and
// scores (with auto, teleop, endgame and penalty points), and the rankings.
// past: an event that's over (Pull results on Competitions). Its matches,
// scores and our match log are saved the same way, but competition mode,
// the Scout page's places and today's drive team are left alone; our place
// is kept on settings/team.pastResults[event].
async function syncEvent(event, season, auth, { past = false } = {}) {
  const info = (await ftcGet(`/${season}/events?eventCode=${event}`, auth))?.events?.[0];
  if (!info) return { error: `FTC Events has no event ${event} in the ${season} season. Check the code.` };
  if (past && String(info.dateEnd || '').slice(0, 10) >= teamDay(Date.now()))
    return { error: `${String(info.name || event)} isn’t over yet. Use Pull from FTC Events on the pit screen during the event.` };
  const tz = String(info.timezone || '') || 'America/New_York';
  // Detailed scores split endgame out of teleop; they're optional (a
  // failure here never stops the rest).
  const optional = (path) => ftcGet(path, auth).catch(() => null);
  const [qual, playoff, qualScores, playoffScores, rankings, qualParts, playoffParts] = await Promise.all([
    // Every qualification match (not just ours): their times let "the
    // field is on match 14" work out how far behind it's running.
    ftcGet(`/${season}/schedule/${event}?tournamentLevel=qual`, auth),
    // Everyone's playoffs and scores too: the event's full schedule (all
    // matches, who's in them, the scores) is saved for the pit screen.
    ftcGet(`/${season}/schedule/${event}?tournamentLevel=playoff`, auth),
    ftcGet(`/${season}/matches/${event}?tournamentLevel=qual`, auth),
    ftcGet(`/${season}/matches/${event}?tournamentLevel=playoff`, auth),
    ftcGet(`/${season}/rankings/${event}`, auth),
    optional(`/${season}/scores/${event}/qual`),
    optional(`/${season}/scores/${event}/playoff`),
  ]);
  const endgames = new Map(
    [qualParts, playoffParts]
      .flatMap((d) => d?.MatchScores || d?.matchScores || [])
      .filter((e) => e && typeof e === 'object')
      .map(endgameOf)
      .filter(Boolean)
      .map((e) => [e.label, e]),
  );
  const found = [...(qual?.schedule || []), ...(playoff?.schedule || [])].map((e) => fromSchedule(e, event, tz)).filter(Boolean);
  const scores = new Map(
    [...(qualScores?.matches || []), ...(playoffScores?.matches || [])]
      .map(scoreOf)
      .filter(Boolean)
      .map((s) => [s.label, withEndgame(s.score, endgames.get(s.label))]),
  );
  // Merged, so what the team added (its own score, the checklist) stays.
  const had = new Map((await db.collection('matches').where('event', '==', event).get()).docs.map((d) => [d.id, d.data()]));
  const settingsNow = (await db.doc('settings/team').get()).data() || {};
  const now = Date.now();
  const batch = db.batch();
  let logged = 0;
  for (const { id, ...m } of found) {
    const score = scores.get(m.label);
    const was = had.get(id);
    const patch = { ...m, ...(score ? { score } : {}) };
    // Our score from the official one, into the match log, unless someone
    // typed it in (a typed score always wins; an official one is updated
    // if FTC Events corrects it).
    const official = score ? officialOurs(score, m.alliance || was?.alliance) : null;
    if (official && (!was?.ours || was.ours.official)) {
      const o = was?.ours;
      const same = o && o.auto === official.auto && o.teleop === official.teleop && o.endgame === official.endgame && was.result === official.result;
      if (!same) {
        const runRef = o?.runId ? db.doc(`runs/${o.runId}`) : db.collection('runs').doc();
        // Today's drive team isn't who drove at a past event.
        const crew = past ? {} : settingsNow.driveTeam || {};
        const drivers = (crew.drivers || []).filter(Boolean).slice(0, 4);
        const roles = { driver: crew.drivers?.[0] || '', operator: crew.drivers?.[1] || '', coach: crew.coach || '', human: crew.human || '' };
        const run = {
          date: teamDay(m.time || was?.time || now),
          type: 'match',
          matchNumber: m.label,
          result: official.result,
          auto: official.auto,
          teleop: official.teleop,
          endgame: official.endgame,
          matchId: id,
          event,
          source: 'official',
        };
        batch.set(
          runRef,
          o?.runId
            ? { ...run, updatedAt: FieldValue.serverTimestamp(), updatedBy: 'FTC Events' }
            : { ...run, drivers, roles, penalties: 0, issues: '', notes: '', createdAt: FieldValue.serverTimestamp(), createdBy: 'FTC Events', createdByUid: '' },
          { merge: true },
        );
        patch.ours = { auto: official.auto, teleop: official.teleop, endgame: official.endgame, total: official.total, foul: official.foul, joined: official.joined, runId: runRef.id, by: 'FTC Events', at: now, official: true };
        patch.result = official.result;
        logged++;
      }
    }
    // Only write what changed, so the automatic update doesn't stir every phone every few minutes.
    const changed = !was || Object.entries(patch).some(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k]));
    if (changed) batch.set(db.doc(`matches/${id}`), { ...patch, syncedAt: now }, { merge: true });
  }
  const rank = rankOf(rankings?.rankings);
  const name = String(info.name || event).slice(0, 120);
  const times = {};
  for (const e of (qual?.schedule || []).slice(0, 400)) {
    const n = Number(e.matchNumber) || 0;
    const t = eventMs(e.startTime, tz);
    if (n > 0 && t) times[n] = t;
  }
  if (past)
    batch.set(db.doc('settings/team'), { pastResults: { [event]: { name, rank: rank || null, matches: found.length, at: now } } }, { merge: true });
  else
    batch.set(
      db.doc('settings/team'),
      { compEvent: { code: event, name, tz }, compRank: rank, compSyncedAt: now, compSchedule: { event, times } },
      { mergeFields: ['compEvent', 'compRank', 'compSyncedAt', 'compSchedule'] },
    );
  // The whole event: every match (teams, time, score) on one doc...
  const all = [...(qual?.schedule || []), ...(playoff?.schedule || [])]
    .slice(0, 600)
    .map((e) => {
      const m = eventMatchOf(e, tz);
      return { ...m, score: scores.get(m.label) || null };
    })
    .filter((m) => m.number > 0);
  const evRef = db.doc(`eventMatches/${event}`);
  const evWas = (await evRef.get()).data();
  if (!evWas || JSON.stringify(evWas.matches) !== JSON.stringify(all)) batch.set(evRef, { event, matches: all, syncedAt: now });
  // ...and everyone's place, onto the Scout page's teams (as its own pull does).
  const ranked = (rankings?.rankings || []).map((r) => ({ ...rankingFromApi(r), name: String(r.teamName || '').slice(0, 80) })).filter((r) => r.number);
  if (ranked.length && !past) {
    const old = new Map((await db.collection('scoutTeams').get()).docs.map((d) => [d.id, d.data()]));
    for (const r of ranked.slice(0, 300)) {
      const was = old.get(String(r.number));
      if (was && was.rank === r.rank && was.event === event && (!r.name || was.nameHand || was.name === r.name)) continue;
      batch.set(
        db.doc(`scoutTeams/${r.number}`),
        { number: r.number, event, rank: r.rank, syncedAt: now, ...(r.name && !was?.nameHand ? { name: r.name } : {}), ...(was ? {} : { source: 'api' }) },
        { merge: true },
      );
    }
    batch.set(db.doc('settings/team'), { scoutSyncedAt: now }, { merge: true });
  }
  await batch.commit();
  return {
    ok: true,
    name,
    count: found.length,
    added: found.filter((m) => !had.has(m.id)).length,
    logged,
    scored: found.filter((m) => scores.has(m.label)).length,
    rank,
  };
}

// Competition day: every 3 minutes while competition mode is on, pull the
// event from FTC Events (so scores land in the match log by themselves and
// places stay current), then refresh FTCScout stats: the teams in our next
// two matches first, then anyone at the event, a few at a time. Team
// management can turn it off in Competition setup (compAuto: false).
export const compAutoSync = onSchedule(
  { schedule: 'every 3 minutes', timeZone: TIME_ZONE, secrets: [FTC_API_USER, FTC_API_KEY], timeoutSeconds: 300 },
  async () => {
    const now = Date.now();
    const settings = (await db.doc('settings/team').get()).data() || {};
    // Cheap exit: off, or not a competition day.
    if (settings.compAuto === false || !competitionOnFor(settings, teamDay(now), now)) return;
    const event = settings.compEvent?.code || '';
    if (!/^[A-Z0-9]{2,20}$/.test(event)) return;
    const season = seasonOf(now);
    const user = (FTC_API_USER.value() || '').trim();
    const key = (FTC_API_KEY.value() || '').trim();
    if (user && key && user !== 'unset' && key !== 'unset') {
      try {
        const r = await syncEvent(event, season, Buffer.from(`${user}:${key}`).toString('base64'));
        if (r?.error) logger.info('auto sync', r.error);
      } catch (e) {
        logger.warn('auto sync', e?.message);
      }
    }
    try {
      const list = (await db.doc(`eventMatches/${event}`).get()).data()?.matches || [];
      const teamsOf = (m) => [...(m.red || []), ...(m.blue || [])];
      const upcoming = list
        .filter((m) => !m.score && teamsOf(m).includes(TEAM_NUMBER))
        .sort((a, b) => (a.time || 0) - (b.time || 0))
        .slice(0, 2);
      const want = [...new Set([TEAM_NUMBER, ...upcoming.flatMap(teamsOf), ...list.flatMap(teamsOf)])].slice(0, 90);
      if (want.length > 1) await refreshTeams(db, want, season, { max: 24, fresh: 15 * 60000 });
    } catch (e) {
      logger.warn('auto stats', e?.message);
    }
  },
);

// Team life (life.js): the weekly recap, lab bingo, score predictions and
// coins for streak milestones.
export const { claimBingo, bingoSweep, predict, onRunLogged, lockPredictions, onShiftEnded, weeklyRecap, recap } = lifeFunctions({
  db,
  renamer,
});

// ---------- checklists 3.3 (functions/checklists.js) ----------
// Notes to people given an item, daily and per-match resets (each saving a
// run first), trimming old runs, and ticking an item when its task is done.
export const { onChecklist, onChecklistRun, checklistResets, onTaskChecklist } = checklistFunctions({ db, notify, renamer, personId });

// ---------- robot wishlist (functions/wishlist.js) ----------
// The person who added a wish hears when its status moves; a part made from
// a wish moves it along when it's ordered or arrives.
export const { onWish, onWishPart } = wishlistFunctions({ db, notify, renamer });

// Team stats from FTCScout (teamStats.js): season OPR, events, every match.
export const { teamStats } = teamStatsFunctions({ db });

// ---------- the educational games and the daily question (functions/learn.js) ----------
export const { quizNext, quizAnswer, quizProgress, quizReport, autoRun, dailyAnswer, postDailyQuestion } = learnFunctions({
  db,
  renamer,
  personId,
  banks: quizBanks,
  timeZone: TIME_ZONE,
});

// Channel requests (functions/channels.js): anyone asks, team management approves.
export const { channelRequest, channelRenames } = channelFunctions({ db, renamer, notify, owner: REQUESTS_TO });

// Coin requests (/request @person amount, functions/coinRequests.js): the
// person asked pays with one tap, through the same checks as a gift (and its
// overdue-loan lock). Groups (/request @Programming 5) too.
// 3.2, once: past coin and game cards from other channels into #arcade (the owner only).
export const { moveToArcade } = moveArcadeFunctions({ db, owner: REQUESTS_TO, renamer });

// The Arcade's Share (4.0, functions/arcadeShare.js): a checked card about a
// win, an invite, a tournament or a best, posted once per thing per place.
export const { arcadeShare } = arcadeShareFunctions({ db, renamer, personId, v4For });
// The Lab log page (4.0, functions/labLogTools.js): a log's reactions
// message, and team management's nudge for a missing log.
export const { labLogTools } = labLogFunctions({ db, renamer, personId, v4For, teamDay, notify });
// Season Wrapped (4.0, functions/wrapped.js): team management opens it at the
// end of the season; everyone watches their own and the team's, and shares a card.
export const { wrapped } = wrappedFunctions({ db, renamer, personId, v4For, notify });
// Kudos (4.0, functions/kudos.js): one line about what a teammate did, on
// their profile, with a notification. No coins. Only this writes kudos.
export const { kudos } = kudosFunctions({
  db,
  renamer,
  personId,
  v4For,
  teamDay,
  notify,
  managers: teamManagers,
  notifyOn: async (name, rename) => (await notifyLevels(rename))(name, 'kudos', 'all') !== 'none',
});

export const { coinRequest, expireCoinRequests } = coinRequestFunctions({
  db,
  coinData,
  freshCoins,
  bankRef,
  notify,
  owner: REQUESTS_TO,
  timeZone: TIME_ZONE,
  loanLock: (name) => loans.lockOf(name),
  rulesFor,
});

// Auto shifts from the lab check-in, and the lab location check
// (functions/autoshift.js): the 5-minute sweep and the labLocation callable.
export const { autoShiftSweep, labLocation } = autoShiftFunctions({ db, notify, renamer, personId, timeZone: TIME_ZONE, v4For });

// Judge interview practice and the outreach log (functions/ftc.js): came with 4.0, no coins.
export const { ftcTools } = ftcFunctions({ db, renamer, v4For });

// The partner API (4.0): another scouting site sends the entries its owner
// shares (scoutFeed, with a key), and the owner makes and revokes those keys
// (scoutPartners). docs/scout-api.md is what the other owner reads.
export const { scoutFeed, scoutPartners, scoutExport } = scoutFeedFunctions({ db, renamer });

// The one always-warm callable (functions/api.js): the app sends { fn, data }
// for the names in functions/shared/api.js and it runs the same handler as
// the function of that name. Every function above stays deployed as it is
// (older app versions call them by name); only this one is kept awake.
export const api = apiFunction({
  account,
  signInNames,
  setManager,
  activeMode,
  play,
  funGame,
  submitTournamentScore,
  quizNext,
  quizAnswer,
  quizProgress,
  quizReport,
  autoRun,
  dailyAnswer,
  loanRequest,
  loanRespond,
  loanRepay,
  loanManage,
  coinRequest,
  dispute,
  disputeDecide,
  disputeRefundAll,
  ownerRefund,
  coinCheck,
  buddy,
  buy,
  joinTournament,
  marketManage,
  pet,
  petEvent,
  claimBingo,
  predict,
  channelRequest,
  displayName,
  labLocation,
  ftcTools,
});

// Finished work, out loud (4.0's easier Tasks): Trotbot's "Done today" line in
// #general each evening, and a shout-out when a milestone is finished.
export const { doneToday, onMilestoneDone } = donePostFunctions({ db, renamer, timeZone: TIME_ZONE });
