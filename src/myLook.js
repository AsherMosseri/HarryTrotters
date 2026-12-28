// The look has one owner: the person who picked it. The colors on screen
// (theme, palette, season-look, custom-theme) belong to the device and have
// no name on them, so on a shared iPad they can't say whose they are. This
// record can: it's kept under the person's own key (personalKeys.js), and it's
// the only thing that goes to their account (seen.js):
//   { picks }           the look, in three parts: the colors, the season's
//                       look, and light or dark; each with how sure it is
//                       that it's theirs (functions/shared/seen.js)
//   { first, season }   Pick your look was answered (pickerDone)
// and, only on this device:
//   here     the look on this device the last time this person set it
//   fresh    nobody has used this device yet: it takes the account's look
//   later    the season's look from the account, still to be shown: it needs 4.0
//   before   how everything was when Pick your look opened, until it's answered
//
// What was on a device before this record is theirs if only they have used
// it. If anyone else may have, it's only a guess: it's saved as one, anything
// real replaces it, and it never replaces anything. So a phone that looks
// shared but isn't (a teammate signed in once, someone opened the demo) loses
// nothing, and on a real shared iPad nobody's own look is lost to a
// teammate's. From then on only what this person changes themselves counts as
// their pick, part by part, on any device.
// No React in here, so the test (scripts/test-my-look.mjs) runs it in node;
// useMyLook.js wires it up. A look: { palette, season, theme, custom }.
import { CARRIED, GUESS, LOOK_PARTS, STARTING, cleanLook, isMap, lookValues, readValue } from '../functions/shared/seen.js';
import { personId } from './data/diff.js';

export const LOOK_KEY = 'my-look';
export const NAVY = { palette: '', season: null, theme: 'system', custom: null };
const START = lookValues(NAVY);
const A_TIME = 1e9; // an `at` over this is when it was picked

// A whole look as text, to tell whether anything about it changed.
export const lookText = (look) => JSON.stringify(lookValues(look));
const lookOf = (v) => {
  const [colors, season, theme] = LOOK_PARTS.map((p) => readValue(v[p]));
  const custom = isMap(colors?.custom) ? colors.custom : null;
  return { palette: custom ? 'custom' : typeof colors === 'string' ? colors : '', season: isMap(season) ? season : null, theme: ['light', 'dark'].includes(theme) ? theme : 'system', custom };
};
const picksOf = (rec) => cleanLook(rec).picks || {};
// The parts that aren't the same in both.
const changedParts = (was, now) => LOOK_PARTS.filter((p) => lookValues(was)[p] !== lookValues(now)[p]);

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
// May anyone but this person have used the app on this device? Their own keys
// say so, but not for sure: opening the demo leaves some too, under names that
// can be real ones. That's fine: a yes only makes what's here a guess.
// ids: this person's (their name now, and any before a rename). previews:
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
    return true; // can't tell
  }
  return false;
}
// This person's ids: the name they have now first, then the ones they had.
export const idsOf = (name, renames = {}, rename = (n) => n) => [...new Set([name, ...Object.keys(renames || {}).filter((n) => rename(n) === name)].map((n) => personId(String(n || ''))).filter(Boolean))];

// ---------- the record ----------
// The first time this person opens the app here with this in it (null: leave
// it for now). used: they've used the app on this device before. blank: nobody
// has. The look that's here comes along: theirs, or a guess (a guess that's
// only what everyone starts with says nothing, so it isn't kept).
export function startRecord({ alone, used, blank, look, answered = null }) {
  if (!alone && !used) return null;
  const here = lookText(look);
  if (!used) return blank && here === lookText(NAVY) ? { here, fresh: true } : { here };
  const v = lookValues(look);
  const sure = (p) => (alone ? (v[p] === START[p] ? STARTING : CARRIED) : GUESS);
  const picks = Object.fromEntries(LOOK_PARTS.filter((p) => alone || v[p] !== START[p]).map((p) => [p, { v: v[p], at: sure(p) }]));
  return { here, ...(alone && answered?.first && { first: true, ...(answered.season && { season: answered.season }) }), ...(Object.keys(picks).length && { picks }) };
}
// The device turned out to be only theirs (the other name on it was their own,
// before a rename): what was a guess is theirs.
function owned(rec, alone) {
  const picks = picksOf(rec);
  const guesses = LOOK_PARTS.filter((p) => picks[p]?.at === GUESS);
  if (!alone || rec.fresh || !guesses.length) return null;
  return { ...rec, picks: { ...picks, ...Object.fromEntries(guesses.map((p) => [p, { v: picks[p].v, at: CARRIED }])) } };
}

// These parts of `look` are this person's pick now. best: what their account
// and this device know. Always newer than the ones they replace, even with a
// clock that's off.
function pickParts(rec, look, parts, { best, time }) {
  const v = lookValues(look);
  const had = [...Object.values(picksOf(rec)), ...Object.values(best?.picks || {})].map((x) => x.at + 1);
  const at = Math.max(time, ...had);
  return { ...picksOf(rec), ...Object.fromEntries(parts.map((p) => [p, { v: v[p], at }])) };
}

// This person changed the look on this device from `was` to `now`: what they
// changed is their pick. The rest stays as it was in the record: on a shared
// iPad it's someone else's.
export function changed(rec, { was, now, best = null, time = Date.now() }) {
  const parts = changedParts(was, now);
  if (!parts.length) return rec;
  const { pick: _p, at: _a, later, ...keep } = isMap(rec) ? rec : {};
  // Picking colors is picking them over a season's look, one picked elsewhere too.
  const season = readValue((picksOf(rec).season || best?.picks?.season)?.v);
  const over = parts.includes('palette') && !parts.includes('season') && season && season.look !== 'off';
  const picks = over ? pickParts(rec, { ...now, season: null }, [...parts, 'season'], { best, time }) : pickParts(rec, now, parts, { best, time });
  const waits = later && !parts.includes('palette') && !parts.includes('season');
  return { ...keep, ...(waits && { later }), here: lookText(now), picks };
}

// Undo, after picking a color theme or a season's look: they're back to what
// was theirs before it. before: what their account and this device knew then;
// look: what's showing now. On a shared iPad that can be a teammate's look, so
// with nothing of their own before it, it's the look everyone starts with.
export function undone(rec, before, { look, best = null, time = Date.now() }) {
  const had = picksOf(before);
  const now = picksOf(rec);
  const parts = ['palette', 'season'].filter((p) => now[p] && !(had[p]?.at >= now[p].at));
  const mine = lookOf(Object.fromEntries(LOOK_PARTS.map((p) => [p, had[p]?.at > GUESS ? had[p].v : START[p]])));
  return { ...rec, here: lookText(look), picks: pickParts(rec, mine, parts, { best, time }) };
}

// It was changed here without being noted (an older version of the app in a
// tab left open, or two tabs at once): on a device only they use, that's
// theirs too. Nobody knows when, so it's newer than a look with no time, and
// never than one with a time.
function missed(rec, { look, alone, best }) {
  const here = lookText(look);
  if (!alone || !rec.here || rec.here === here) return null;
  const v = lookValues(look);
  const picks = { ...picksOf(rec) };
  const parts = changedParts(lookOf(readValue(rec.here) || {}), look);
  for (const p of parts) {
    const had = Math.max(CARRIED, picks[p]?.at || 0, best?.picks?.[p]?.at || 0);
    if (had < A_TIME) picks[p] = { v: v[p], at: had + 1 };
  }
  const { later, ...keep } = rec;
  return { ...keep, ...(later && !parts.includes('palette') && !parts.includes('season') && { later }), here, picks };
}

// A device nobody has used takes the look on the account: { rec, look }, or
// null. Once per part: a guess (and a part nobody knows yet) makes room when
// the real one gets there. The season's look needs 4.0, so it waits in `later`.
function restored(rec, { alone, best, look }) {
  if (!rec.fresh || !alone || rec.here !== lookText(look)) return null;
  const picks = picksOf(rec);
  const take = LOOK_PARTS.filter((p) => best?.picks?.[p] && (!picks[p] || (picks[p].at === GUESS && best.picks[p].at > GUESS)));
  if (!take.length) return null;
  const next = { ...picks, ...Object.fromEntries(take.map((p) => [p, best.picks[p]])) };
  const got = lookOf(Object.fromEntries(LOOK_PARTS.map((p) => [p, next[p]?.v ?? START[p]])));
  const show = { ...look };
  if (take.includes('palette')) Object.assign(show, { palette: got.palette === 'custom' && !got.custom ? '' : got.palette, custom: got.custom ? { ...look.custom, ...got.custom } : look.custom });
  if (take.includes('theme')) show.theme = got.theme;
  if (take.includes('season') && !got.season) show.season = null;
  const { later, ...keep } = rec;
  const waits = take.includes('season') ? got.season : later;
  return { look: show, rec: { ...keep, picks: next, here: lookText(show), ...(waits && { later: waits }) } };
}
// 4.0 is on: the season's look that was waiting. Not if the look on this
// device was changed since.
function laterNow(rec, { four, themesOn, look }) {
  if (!rec.later || !four || !themesOn) return null;
  const { later, ...keep } = rec;
  if (rec.here !== lookText(look)) return { rec: keep };
  const show = { ...look, season: later };
  return { look: show, rec: { ...keep, here: lookText(show) } };
}

// What to do next: { rec, look? } (keep that record, and show that look), or
// null when all is as it should be. was: the look the last time this looked.
// known: what the account knows is in. start(look): the record to begin with.
export function settle(rec, { was, look, alone, best = null, known, four, themesOn, start }) {
  const r = isMap(rec) ? rec : start(was);
  if (r?.before) {
    const next = trying(r, look);
    return next === r ? null : { rec: next };
  }
  if (changedParts(was, look).length) return { rec: changed(r, { was, now: look, best }) };
  if (!r) return null;
  const sure = missed(r, { look, alone, best }) || owned(r, alone);
  if (sure) return { rec: sure };
  return (known && restored(r, { alone, best, look })) || laterNow(r, { four, themesOn, look }) || (r === rec ? null : { rec: r });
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
// Answered. done: pickerDone(day). picked: the parts they tapped, even if it
// was the one already showing (null: Keep my current look). Their pick is what
// they changed or tapped, and on a device only they use, also the rest of the
// look if it's theirs: they looked at it and kept it. On a shared one the rest
// is left as it was.
export function answeredWith(rec, { look, done, alone = false, picked = null, best = null, time = Date.now() }) {
  const { before, later: _l, pick: _p, at: _a, ...keep } = isMap(rec) ? rec : {};
  const mine = picksOf(rec);
  const did = picked ? [...changedParts({ ...look, ...before }, look), ...picked] : [];
  const parts = LOOK_PARTS.filter((p) => did.includes(p) || (alone && mine[p]?.at > GUESS));
  const picks = pickParts(rec, look, parts, { best, time });
  // The season's look a teammate had on, kept without a tap: a guess, if nothing's known.
  if (picked && !picks.season && look.season) picks.season = { v: lookValues(look).season, at: GUESS };
  return { ...keep, first: true, ...(done.season && { season: done.season }), here: lookText(look), ...(Object.keys(picks).length && { picks }) };
}
