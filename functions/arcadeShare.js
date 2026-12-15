// Sharing from the Arcade (4.0): a win or a result, an open invite, a
// tournament, a Tetris or Minesweeper game, a pet game's best, or your place
// on this week's casino board, as a card in the Lounge (#arcade), another
// channel or a DM. The card has a button that opens the right place in the
// Arcade (shared/arcadeHome.js arcadeRoute).
//
//   arcadeShare({ kind, id, conv = 'arcade', note?, game?, mode? })
//     → { ok, id, conv } | { ok, already: true, id, conv } | { note }
//
// - The server reads the thing itself (the game card, the funGames session,
//   the petGames doc, the bank docs) and checks it's really the sharer's
//   (shared/arcadeHome.js shareFrom). Nothing the app says about a result is
//   taken as it is.
// - One share per thing per place: the card's id is made from the thing and
//   the sharer, and it's written in a transaction only if it isn't there, so
//   a double tap, a retry or two phones at once post it once.
// - It moves no coins and changes no game: it only posts a card. The card's
//   name ('share') is a server-only card in the rules (serverCommand), so
//   nobody can post or change one from the app.
// - Where: a channel the person can post in (not #announcements, #lab-log,
//   or one switched off; a private one only for its members) or a DM they're
//   in. Off without 4.0 ("Coming soon.").

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { memberOk, isOwner } from './shared/team.js';
import { SOON } from './shared/v4.js';
import { DEFAULT_CHANNEL_IDS } from './shared/channels.js';
import { ARCADE_CONV, petBestOf, shareFrom, shareMessage, shareMsgId, sharePlace, SHARE } from './shared/arcadeHome.js';
import { resultLine } from './shared/funGames.js';
import { teamWeek, weeklyFromDocs } from './shared/coins.js';

const note = (title, body = '') => ({ note: { title, body } });
const validId = (id) => typeof id === 'string' && /^[\w-]{1,60}$/.test(id);

export function arcadeShareFunctions({ db, renamer, personId, v4For, clock = () => Date.now() }) {
  async function caller(req) {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const member = await db.doc(`members/${uid}`).get();
    if (!memberOk(member.data())) throw new HttpsError('permission-denied', 'Sign in first.');
    const rename = await renamer();
    const me = rename(member.get('name') || '');
    return { uid, me, rename, admin: member.get('admin') === true, owner: isOwner(member.data(), rename) };
  }

  // Can this person post a card here? null when they can, or a note.
  async function placeCheck(place, conv, who) {
    const controls = (await db.doc('settings/controls').get()).data() || {};
    if (place.dm) {
      if (!who.owner && (controls.off || []).includes('dms')) return note('Not here.', 'Direct messages are off right now.');
      const people = ((await db.doc(`dms/${place.dm}`).get()).get('people') || []).map(who.rename);
      return people.includes(who.me) ? null : note('Not here.');
    }
    if (!who.owner && (controls.channelsOff || []).includes(conv)) return note('Not here.', 'This channel is off right now.');
    const priv = await db.doc(`privateChannels/${conv}`).get();
    if (priv.exists) return (priv.get('members') || []).map(who.rename).includes(who.me) ? null : note('Not here.');
    if (conv === 'team-management' && !who.admin) return note('Not here.');
    if (DEFAULT_CHANNEL_IDS.includes(conv)) return null;
    const ch = await db.doc(`channels/${conv}`).get();
    return ch.exists && !ch.get('deleted') ? null : note('Not here.', 'That channel isn’t there.');
  }

  // What the share is about, read here: { src } or { note }.
  async function readSource(kind, body, who) {
    if (kind === 'result' || kind === 'invite' || kind === 'tourney') {
      if (!validId(body.id)) throw new HttpsError('invalid-argument', 'Which game?');
      const snap = await db.doc(`channels/${ARCADE_CONV}/messages/${body.id}`).get();
      if (!snap.exists) return note('That game is gone.');
      const m = { id: snap.id, ...snap.data() };
      // Names on an old card are the people's names now.
      const g = m.cmd?.game;
      const fix = (n) => (typeof n === 'string' && n ? who.rename(n) : n);
      const game =
        g && typeof g === 'object'
          ? {
              ...g,
              a: fix(g.a),
              b: fix(g.b),
              winner: fix(g.winner),
              ...(Array.isArray(g.crew) && { crew: g.crew.map(fix) }),
              ...(Array.isArray(g.seats) && { seats: g.seats.map((s) => ({ ...s, name: fix(s?.name) })) }),
              ...(Array.isArray(g.results) && { results: g.results.map((r) => ({ ...r, name: fix(r?.name) })) }),
            }
          : g;
      return { src: { m: { ...m, by: fix(m.by), cmd: m.cmd ? { ...m.cmd, ...(game && { game }) } : m.cmd } } };
    }
    if (kind === 'fun') {
      if (!validId(body.id)) throw new HttpsError('invalid-argument', 'Which game?');
      const s = (await db.doc(`funGames/${body.id}`).get()).data();
      if (!s) return note('That game is gone.');
      const person = who.rename(s.person || '');
      return { src: { id: body.id, s: { ...s, person }, line: s.result ? resultLine(s.game, s.mode, s.result) : '' } };
    }
    if (kind === 'pet') {
      for (const n of who.rename.aliases(who.me).slice(0, 30)) {
        const doc = (await db.doc(`petGames/${personId(n)}`).get()).data();
        const best = petBestOf(doc, String(body.game || ''), String(body.mode || 'normal'));
        if (best) return { src: { best } };
      }
      return { src: { best: null } };
    }
    if (kind === 'week') {
      const mon = teamWeek(clock());
      const docs = (await db.collection('bank').get()).docs.map((d) => d.data());
      return { src: { week: { mon, rows: weeklyFromDocs(docs, mon, who.rename) } } };
    }
    throw new HttpsError('invalid-argument', 'What do you want to share?');
  }

  const arcadeShare = onCall({ maxInstances: 5, invoker: 'public' }, async (req) => {
    const who = await caller(req);
    const body = req.data || {};
    if (!(await v4For(who.me))) return note(SOON);
    const conv = body.conv == null || body.conv === '' ? ARCADE_CONV : body.conv;
    const place = sharePlace(conv);
    if (!place) throw new HttpsError('invalid-argument', 'Where?');
    const kind = String(body.kind || '');
    const read = await readSource(kind, body, who);
    if (read.note) return read;
    const r = shareFrom(kind, read.src, who.me);
    if (r.error) return note(r.error);
    const stop = await placeCheck(place, conv, who);
    if (stop) return stop;
    const id = shareMsgId(r.key, personId(who.me));
    const ref = db.doc(`${place.col}/${id}`);
    const dmRef = place.dm ? db.doc(`dms/${place.dm}`) : null;
    return db.runTransaction(async (tx) => {
      const had = await tx.get(ref);
      if (had.exists) {
        const c = had.get('cmd');
        if (c?.name === SHARE && c.key === r.key) return { ok: true, already: true, id, conv };
        return note('That didn’t go through.', 'Try again in a moment.');
      }
      const at = clock();
      const msg = shareMessage({ card: r.card, key: r.key, me: who.me, uid: who.uid, at, note: body.note });
      tx.set(ref, msg);
      // A DM's list line, the same as a message sent from the app.
      if (dmRef) tx.update(dmRef, { lastAt: at, lastBy: who.me, lastText: msg.text.slice(0, 120) });
      return { ok: true, id, conv };
    });
  });

  return { arcadeShare };
}
