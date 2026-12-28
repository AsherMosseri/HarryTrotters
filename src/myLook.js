// The look has one owner: the person who picked it. The colors on screen
// (theme, palette, season-look, custom-theme) belong to the device and have
// no name on them, so on a shared iPad they can't say whose they are. This
// record can: it's kept under the person's own key (personalKeys.js), and it's
// the only thing that goes to their account (seen.js):
//   { at, pick }        the look they last picked, and when
//   { first, season }   Pick your look was answered (pickerDone)
// and, only on this device:
//   here     the look on this device the last time this person set it
//   fresh    nobody has used this device yet: it takes the account's look
//   later    the season's look from the account, still to be shown: it needs 4.0
//   before   how everything was when Pick your look opened, until it's answered
// No React in here, so the test (scripts/test-my-look.mjs) runs it in node;
// useMyLook.js wires it up. A look: { palette, season, theme, custom }.
import { personId } from './data/diff.js';
import { readPick } from './seen.js';

export const LOOK_KEY = 'my-look';
export const NAVY = { palette: '', season: null, theme: 'system', custom: null };
const isMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// A look as text (always whole, so saving a new one replaces the old one).
// Going back to the colors everyone starts with is a pick too. A custom theme
// too long to save goes without its colors: a new device shows Team navy.
const MAX = 2000;
export function lookText({ palette = '', season = null, theme = 'system', custom = null } = {}) {
  const look = { palette: palette || '', season: season || null, theme: theme || 'system' };
  const text = JSON.stringify({ ...look, ...(palette === 'custom' && custom && { custom }) });
  return text.length <= MAX ? text : JSON.stringify(look);
}
const colorsOf = (l) => JSON.stringify([l.palette || '', l.season || null, l.palette === 'custom' ? l.custom || null : null]);
const modeOf = (l) => l.theme || 'system';
const isNavy = (l) => lookText(l) === lookText(NAVY);

// ---------- whose device is it ----------
const read = (s, key) => {
  try {
    return JSON.parse(s.getItem(key));
  } catch {
    return null;
  }
};
const said = (v) => (isMap(v) ? Object.keys(v).length > 0 : !!v);
const PERSONAL = ['seen-version', 'first-open-v4', 'coin-season-seen', 'page-tips', 'chat-drafts', LOOK_KEY, 'chat-read'];
// Has anyone but this person used the app on this device? Their own keys say
// so. ids: this person's (their name now, and any before a rename). previews:
// Asher's look at the app as someone else marks that person's chats read here,
// so on Asher's devices that key alone doesn't count.
export function othersHere(storage, ids, { previews = false } = {}) {
  const bases = previews ? PERSONAL.filter((k) => k !== 'chat-read') : PERSONAL;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i) || '';
      const at = key.indexOf(':');
      if (at < 1 || !bases.includes(key.slice(0, at)) || ids.includes(key.slice(at + 1))) continue;
      if (said(read(storage, key))) return true;
    }
  } catch {
    return true; // can't tell: nothing is claimed
  }
  return false;
}
// This person's ids: the name they have now first, then the ones they had.
export const idsOf = (name, renames = {}, rename = (n) => n) => [...new Set([name, ...Object.keys(renames || {}).filter((n) => rename(n) === name)].map((n) => personId(String(n || ''))).filter(Boolean))];

// ---------- the record ----------
// The first time this person opens the app here with this in it (null: leave
// it for now). used: they've used the app on this device before. blank: nobody
// has. An older look with no name on it is theirs only when nobody else has
// used the device.
export function startRecord({ alone, used, blank, look, answered = null }) {
  if (!alone) return null;
  const here = lookText(look);
  if (used) return { here, ...(answered?.first && { first: true, ...(answered.season && { season: answered.season }) }), ...(!isNavy(look) && { pick: here }) };
  return blank && isNavy(look) ? { here, fresh: true } : { here };
}

// This person changed the look on this device from `was` to `now`. On a
// device only they use, all of it is theirs. On a shared one only what they
// changed is (light or dark, or the colors): the rest is someone else's, so it
// stays as they last picked it. best: what their account and this device know.
export function changed(rec, { was = null, now, alone, best = null, time = Date.now() }) {
  const r = isMap(rec) ? rec : {};
  const colors = !was || colorsOf(was) !== colorsOf(now);
  const mode = !was || modeOf(was) !== modeOf(now);
  if (!colors && !mode) return rec;
  const { fresh: _f, later, ...keep } = r;
  const stays = !colors && later ? later : null;
  const mine = alone ? { ...now, season: stays || now.season } : (best?.pick && readPick(best.pick)) || NAVY;
  const next = { ...(colors || alone ? { palette: now.palette, season: colors ? now.season : mine.season, custom: now.custom } : mine), theme: mode || alone ? now.theme : mine.theme };
  // Always newer than the one it replaces, even with a clock that's off.
  return { ...keep, ...(stays && { later: stays }), here: lookText(now), at: Math.max(time, (best?.at || 0) + 1, (r.at || 0) + 1), pick: lookText(next) };
}
// It was changed here by an older version of the app that didn't note it (a
// tab left open): on a device only they use, that's theirs too.
export const missed = (rec, { look, alone }) => !!(alone && isMap(rec) && rec.here && !rec.before && rec.here !== lookText(look));

// A device nobody has used takes the look on the account: { rec, look }, or
// null. The season's look needs 4.0, so it waits in `later`.
export function restored(rec, { alone, best, look }) {
  if (!isMap(rec) || !rec.fresh || !alone || rec.here !== lookText(look)) return null;
  const p = best?.pick && readPick(best.pick);
  if (!p) return null;
  const show = { palette: p.palette === 'custom' && !p.custom ? '' : p.palette, season: look.season, theme: p.theme, custom: p.custom ? { ...look.custom, ...p.custom } : look.custom };
  const { fresh: _f, ...keep } = rec;
  return { look: show, rec: { ...keep, ...(best.at && { at: best.at }), pick: best.pick, here: lookText(show), ...(p.season && { later: p.season }) } };
}
// 4.0 is on: the season's look that was waiting. Not if the look on this
// device was changed since.
export function laterNow(rec, { four, themesOn, look }) {
  if (!isMap(rec) || !rec.later || !four || !themesOn) return null;
  const { later, ...keep } = rec;
  if (rec.here !== lookText(look)) return { rec: keep, look: null };
  const show = { ...look, season: later };
  return { look: show, rec: { ...keep, here: lookText(show) } };
}

// ---------- Pick your look ----------
// Open: how it was, kept on the device until it's answered. now: what the
// picker is showing, so closing the app in the middle can be put right.
export const opened = (rec, look) => ({ ...(isMap(rec) ? rec : {}), before: { palette: look.palette, season: look.season || null, theme: look.theme, now: lookText(look) } });
export const trying = (rec, look) => (rec?.before && rec.before.now !== lookText(look) ? { ...rec, before: { ...rec.before, now: lookText(look) } } : rec);
// The app was closed in the middle: everything goes back as it was (the
// picker then opens again). Not if someone else changed the look since.
export function interrupted(rec, look) {
  if (!isMap(rec) || !rec.before) return null;
  const { before, ...keep } = rec;
  return { rec: keep, look: before.now === lookText(look) ? { ...look, palette: before.palette, season: before.season, theme: before.theme } : null };
}
// Answered. done: pickerDone(day).
export function answeredWith(rec, { look, done, best = null, time = Date.now() }) {
  const { before: _b, fresh: _f, later: _l, ...keep } = isMap(rec) ? rec : {};
  const text = lookText(look);
  return { ...keep, first: true, ...(done.season && { season: done.season }), here: text, at: Math.max(time, (best?.at || 0) + 1, (keep.at || 0) + 1), pick: text };
}
