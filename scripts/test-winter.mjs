// Winter (4.0, functions/shared/winter.js): the season's dates, which look is
// on, the three decoration levels, "Pick your look" (when it shows, and that it
// never repeats), the looks' colors (readable, AA), the New Year countdown, the
// season's chat reactions, and the free winter gear (no coins, once, 4.0 only,
// kept after the season, never an event's reward).
// Run: node scripts/test-winter.mjs
import * as W from '../functions/shared/winter.js';
import { SEASON_GEAR, EVENT_GEAR, cleanGear, eventGearItem, gearCheck, seasonGearItem } from '../functions/shared/pets.js';
import { cleanEvent, earnedIds, unseenIds } from '../functions/shared/events.js';
import { SOON } from '../functions/shared/v4.js';
import { PALETTES } from '../src/nitro.js';
import { contrast, parseColor, pageColors, themeLook, SCHEMES } from '../src/themeMath.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else {
    fail++;
    console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

// ---------- the season ----------
eq(W.inSeason('2026-11-30'), false, 'Nov 30: not yet');
eq(W.inSeason('2026-12-01'), true, 'Dec 1: the season starts');
eq(W.inSeason('2026-12-31'), true, 'Dec 31');
eq(W.inSeason('2027-01-01'), true, 'Jan 1');
eq(W.inSeason('2027-02-28'), true, 'Feb 28');
eq(W.inSeason('2028-02-29'), true, 'Feb 29 in a leap year');
eq(W.inSeason('2027-03-01'), false, 'Mar 1: over');
eq(W.inSeason('2027-07-04'), false, 'summer');
eq(W.inSeason('nonsense'), false, 'not a day');
eq(W.inSeason(undefined), false, 'no day');
eq(W.seasonKey('2026-12-01'), '2026', 'December belongs to its own year’s winter');
eq(W.seasonKey('2027-02-10'), '2026', 'February belongs to the winter before');
eq(W.seasonKey('2027-12-05'), '2027', 'next winter is another season');
eq(W.seasonKey('2027-06-01'), null, 'no season in June');
eq(W.seasonYear('2026-12-14'), 2027, 'the 2026 winter leads to 2027');
eq(W.dayOf(new Date(2026, 11, 1, 0, 0, 1)), '2026-12-01', 'dayOf: the device’s own calendar day');
eq(W.dayOf(new Date(2027, 1, 28, 23, 59, 59)), '2027-02-28', 'dayOf: the last second of February');
eq([W.claimOpen('2026-11-29'), W.claimOpen('2026-11-30'), W.claimOpen('2026-12-15'), W.claimOpen('2027-03-01'), W.claimOpen('2027-03-02')], [false, true, true, true, false], 'the server’s claim window: a day to spare either side');

// ---------- which look is on ----------
const DEC = '2026-12-14';
const MAR = '2027-03-01';
eq(W.activeLook({ four: true, day: DEC, palette: '' }), { look: 'winter', level: 'medium' }, 'team navy in the season: Winter (Medium) by default');
eq(W.activeLook({ four: true, day: DEC, palette: 'ocean' }), null, 'another theme in the season: kept');
eq(W.activeLook({ four: false, day: DEC, palette: '' }), null, 'without 4.0: nothing');
eq(W.activeLook({ four: true, themesOn: false, day: DEC, palette: '' }), null, 'themes switched off (Controls): nothing');
eq(W.activeLook({ four: true, day: MAR, palette: '' }), null, 'Mar 1: back to the normal theme by itself');
eq(W.activeLook({ four: true, day: '2026-11-30', palette: '' }), null, 'Nov 30: nothing yet');
const pick = W.lookChoice('hanukkah', 'full', DEC);
eq(pick, { look: 'hanukkah', level: 'full', season: '2026' }, 'a pick for this season');
eq(W.activeLook({ four: true, day: DEC, palette: 'ocean', choice: pick }), { look: 'hanukkah', level: 'full' }, 'a holiday look someone picked');
eq(W.activeLook({ four: true, day: MAR, palette: 'ocean', choice: pick }), null, 'a pick ends with the season');
eq(W.activeLook({ four: true, day: '2027-12-03', palette: '', choice: pick }), { look: 'winter', level: 'medium' }, 'last season’s pick doesn’t carry over: the default again');
eq(W.activeLook({ four: true, day: DEC, palette: '', choice: W.lookChoice('off', 'medium', DEC) }), null, '“my own theme” turns Winter off for the team navy');
eq(W.lookChoice('santa', 'huge', DEC), { look: 'off', level: 'medium', season: '2026' }, 'unknown looks and levels are cleaned');
eq(W.activeLook({ four: true, day: DEC, choice: { look: 'winter', level: 'loud', season: '2026' } }).level, 'medium', 'an unknown level reads as Medium');
eq(W.LOOK_IDS, ['winter', 'christmas', 'hanukkah', 'kwanzaa', 'newyear'], 'five looks, Winter first');
eq(W.lookById('kwanzaa').label, 'Kwanzaa', 'lookById');
eq(W.lookById('nope'), null, 'lookById: unknown');
eq(PALETTES.some((p) => W.LOOK_IDS.includes(p.id)), false, 'no look id clashes with a color theme');

// ---------- the levels ----------
const still = { moving: false };
eq(W.decoFor('subtle'), { level: 'subtle', scene: 'small', accents: true, frost: false, snowHeader: false, snowAll: false, edges: false, air: false, near: false, caps: false, drifts: false }, 'Subtle: a small scene and accents, nothing moving');
eq(W.decoFor('medium'), { level: 'medium', scene: 'full', accents: true, frost: true, snowHeader: true, snowAll: false, edges: true, air: true, near: false, caps: false, drifts: false }, 'Medium: the scene, frost, snow on things and falling behind them');
eq(W.decoFor('full'), { level: 'full', scene: 'full', accents: true, frost: true, snowHeader: true, snowAll: true, edges: true, air: true, near: true, caps: true, drifts: true }, 'Full: snow everywhere, capped icons, drifts');
eq([W.decoFor('medium', still).snowHeader, W.decoFor('full', still).snowAll], [false, false], 'Reduce Motion or Calm chat: no snow falls');
eq([W.decoFor('full', still).air, W.decoFor('full', still).near, W.decoFor('full', still).edges], [false, false, true], 'still: the snow lies there, none falls');
eq(W.decoFor('full', still).caps, true, 'still Full: the art stays, only the motion stops');
eq(W.decoFor('???').level, 'medium', 'unknown level: Medium');

// ---------- Pick your look ----------
eq(W.pickerDue({ four: true, day: DEC }), true, 'first open with 4.0: shown');
eq(W.pickerDue({ four: true, day: '2026-07-01' }), true, 'first open with 4.0 out of season: shown too');
eq(W.pickerDue({ four: false, day: DEC }), false, 'without 4.0: never');
eq(W.pickerDue({ four: true, themesOn: false, day: DEC }), false, 'themes switched off: never');
eq(W.pickerDue({ four: true, preview: true, day: DEC }), false, 'previewing as someone: never');
const doneDec = W.pickerDone(DEC);
eq(doneDec, { first: true, season: '2026' }, 'Done or Keep in December: this season');
eq(W.pickerDue({ four: true, day: DEC, record: doneDec }), false, 'never again that season');
eq(W.pickerDue({ four: true, day: '2027-02-27', record: doneDec }), false, 'still not in February');
eq(W.pickerDue({ four: true, day: '2027-06-01', record: doneDec }), false, 'not in the summer');
eq(W.pickerDue({ four: true, day: '2027-12-01', record: doneDec }), true, 'Dec 1 the next year: once more');
const doneJuly = W.pickerDone('2027-07-01');
eq(doneJuly, { first: true, season: null }, 'Done out of season');
eq(W.pickerDue({ four: true, day: '2027-11-30', record: doneJuly }), false, 'Nov 30: not yet');
eq(W.pickerDue({ four: true, day: '2027-12-01', record: doneJuly }), true, 'Dec 1: at the start of the season');
eq(W.pickerDue({ four: true, day: DEC, record: { season: '2026' } }), true, 'a record without first: shown (damaged storage)');
eq(W.pickerSteps('winter'), ['look', 'level', 'mode'], 'a look with decoration: 3 steps');
eq(W.pickerSteps('ocean'), ['look', 'mode'], 'a color theme: no decoration step');
eq(W.pickerSteps(''), ['look', 'mode'], 'the team navy: no decoration step');

// ---------- the looks' colors (AA on their own pages, light and dark) ----------
for (const l of W.LOOKS) {
  eq(l.link?.length === 2 && l.danger?.length === 2 && [...l.link, ...l.danger, l.accent, ...l.colors, ...l.sidebar].every((c) => parseColor(c)), true, `${l.label}: every color reads`);
  for (const scheme of ['light', 'dark']) {
    const look = themeLook(l, scheme);
    const s = SCHEMES[scheme];
    const bg = parseColor(s.bg);
    const under = [...pageColors(l.colors.map(parseColor), look.tint, bg), parseColor(s.surface), parseColor(s.surface2), bg];
    const worst = (c) => Math.min(...under.map((u) => contrast(parseColor(c), u)));
    const i = scheme === 'light' ? 0 : 1;
    eq(worst(l.link[i]) >= 4.5, true, `${l.label} ${scheme}: links are AA (${worst(l.link[i]).toFixed(2)})`);
    eq(worst(l.danger[i]) >= 4.5, true, `${l.label} ${scheme}: red text is AA (${worst(l.danger[i]).toFixed(2)})`);
    eq(worst(s.text) >= 7, true, `${l.label} ${scheme}: body text keeps 7:1`);
    eq(worst(look.muted) >= 4.5, true, `${l.label} ${scheme}: gray text is AA`);
    const btn = scheme === 'light' ? look.accent : look.button;
    eq(contrast(parseColor(btn), [255, 255, 255]) >= 4.5, true, `${l.label} ${scheme}: white on its buttons is AA`);
  }
  // The header band is dark in both modes: white text on its sky.
  eq(Math.min(...l.art.sky.map((c) => contrast(parseColor(c), [255, 255, 255]))) >= 7, true, `${l.label}: white on the header sky is 7:1`);
  eq(Math.min(...l.sidebar.map((c) => contrast(parseColor(c), [255, 255, 255]))) >= 7, true, `${l.label}: white on the sidebar is 7:1`);
  eq(W.lookTheme(l).link, l.link, `${l.label}: its theme carries link and red text`);
}

// ---------- New Year ----------
const at = (mo, d, h, mi, s = 0) => new Date(2026, mo, d, h, mi, s);
eq(W.newYearCountdown(at(11, 30, 23, 0)), null, 'Dec 30: no countdown');
eq(W.newYearCountdown(at(11, 31, 0, 0)).text, '24 h 0 min', 'Dec 31 just after midnight: 24 h');
eq(W.newYearCountdown(at(11, 31, 18, 47)).text, '5 h 13 min', 'Dec 31 evening');
eq(W.newYearCountdown(at(11, 31, 23, 15)).text, '45 min', 'the last hour: minutes');
const last = W.newYearCountdown(at(11, 31, 23, 59, 50));
eq([last.text, last.final, last.year], ['0:10', true, 2027], 'the last minute: seconds');
eq(W.newYearCountdown(new Date(2027, 0, 1, 0, 0, 1)), null, 'Jan 1: no countdown');
eq(W.newYearDay(new Date(2027, 0, 1, 0, 0, 1)), 2027, 'Jan 1: Happy New Year 2027');
eq(W.newYearDay(new Date(2027, 0, 2)), null, 'Jan 2: over');
eq(W.midnightPassed(at(11, 31, 23, 59, 59), new Date(2027, 0, 1, 0, 0, 0)), true, 'midnight passed while open: confetti');
eq(W.midnightPassed(at(11, 31, 22, 0), at(11, 31, 22, 1)), false, 'not midnight yet');
eq(W.midnightPassed(null, new Date(2027, 0, 1, 0, 0, 5)), false, 'opened after midnight: no confetti');
eq(W.midnightPassed(new Date(2027, 0, 1, 0, 0, 5), new Date(2027, 0, 1, 0, 0, 6)), false, 'already the new year: once only');

// ---------- chat ----------
eq(W.seasonReactions({ four: true, day: DEC }), ['❄️', '🎁', ':dreidel:', '🕯️', '🎆'], 'the season’s reactions: snowflake, gift, dreidel, candle, fireworks');
eq(W.seasonReactions({ four: false, day: DEC }), [], 'without 4.0: none');
eq(W.seasonReactions({ four: true, day: MAR }), [], 'out of season: none');
eq(W.LOOKS.every((l) => W.SEASON_REACTIONS.includes(l.reaction)), true, 'each look’s own reaction is one of them');

// ---------- the free winter gear ----------
eq(SEASON_GEAR.map((g) => g.id), ['knit-hat', 'earmuffs', 'winter-scarf', 'holiday-hat', 'dreidel-charm', 'kwanzaa-scarf', 'ny-glasses'], 'scarves, knit hats and earmuffs, and one piece per holiday look');
eq(['christmas', 'hanukkah', 'kwanzaa', 'newyear'].every((id) => SEASON_GEAR.some((g) => g.look === id)), true, 'every holiday look has its piece');
eq(SEASON_GEAR.every((g) => !EVENT_GEAR.includes(g) && eventGearItem(g.id) === g && seasonGearItem(g.id) === g), true, 'kept in petUnlocks like event gear, listed apart');
eq(SEASON_GEAR.every((g) => g.price === undefined && g.level === undefined), true, 'no price, no level');
const claim = (o) => W.seasonClaim({ four: true, teamDay: DEC, gear: 'knit-hat', person: 'Mia Chen', now: 5, ...o });
const c1 = claim();
eq(c1.ok, true, 'a member with 4.0 takes the knit hat');
eq(c1.doc, { person: 'Mia Chen', gear: { 'knit-hat': { event: 'winter-2026', title: 'Winter', tier: 0, at: 5 } }, seen: { 'knit-hat': 5 } }, 'the whole unlocks doc: the hat, already “seen” (no earned toast)');
eq(JSON.stringify(c1).match(/coin|balance|price|amount/i), null, 'nothing about coins anywhere in a claim');
eq(claim({ doc: c1.doc }).error, 'The Knit hat is already yours.', 'can’t take it twice');
eq(claim({ four: false }).error, SOON, 'without 4.0: Coming soon.');
eq(claim({ gear: 'crown' }).error, 'Which one?', 'level gear can’t be taken free');
eq(claim({ gear: 'medal-nov14' }).error, 'Which one?', 'event gear can’t be taken free');
eq(claim({ gear: { toString: () => 'knit-hat' } }).ok, true, 'odd input is read as text');
eq(claim({ gear: '__proto__' }).error, 'Which one?', 'no tricks with the id');
eq(claim({ teamDay: '2027-03-02' }).error, 'Winter gear is back on December 1.', 'after the season: closed');
eq(claim({ teamDay: '2026-11-30' }).doc.gear['knit-hat'].event, 'winter-2026', 'Nov 30 counts toward the coming winter');
eq(claim({ teamDay: '2027-03-01' }).doc.gear['knit-hat'].event, 'winter-2026', 'Mar 1 counts toward the winter just ended');
const both = claim({ gear: 'earmuffs', doc: { person: 'Mia Chen', gear: { 'medal-nov14': { event: 'e1', tier: 1, at: 1 } }, seen: {} } });
eq(Object.keys(both.doc.gear), ['medal-nov14', 'earmuffs'], 'event gear already earned stays');
eq(earnedIds(both.doc), ['medal-nov14', 'earmuffs'], 'earned: both');
eq(unseenIds(both.doc), ['medal-nov14'], 'a taken piece never asks for a celebration');
// Wearing it: needs it taken, at any level, and long after the season.
eq(gearCheck({ head: 'knit-hat' }, 1, ['knit-hat']).gear.head, 'knit-hat', 'a level 1 pet can wear it once taken');
eq(gearCheck({ head: 'knit-hat' }, 1, []).error, 'Take the Knit hat in the Market first.', 'not taken: can’t wear it');
eq(gearCheck({ neck: 'knit-hat' }, 40, ['knit-hat']).error, 'That doesn’t go there.', 'the right slot only');
eq(gearCheck({ extra: 'dreidel-charm', face: 'ny-glasses', neck: 'kwanzaa-scarf' }, 3, ['dreidel-charm', 'ny-glasses', 'kwanzaa-scarf']).gear, { head: '', face: 'ny-glasses', neck: 'kwanzaa-scarf', body: '', extra: 'dreidel-charm', palette: '' }, 'three holiday pieces at once');
eq(cleanGear({ head: 'holiday-hat' }).head, 'holiday-hat', 'what a pet wears keeps it after the season');
// Never an event's reward (it's free).
const ev = (gear) => cleanEvent({ title: 'Snow week', startDay: '2026-12-20', endDay: '2026-12-22', goalHours: 10, tiers: [{ hours: 5, label: 'Half', gear }] }, { me: 'Asher', now: Date.UTC(2026, 11, 14) });
eq(ev('knit-hat').error, 'That reward isn’t one the app has.', 'an event can’t give winter gear');
eq(ev('medal-nov14').error, undefined, 'event gear still can');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
