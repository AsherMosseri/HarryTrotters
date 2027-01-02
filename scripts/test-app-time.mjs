// Hours with the app open (functions/shared/appTime.js, src/appTime.js):
// what counts, what's sent, and that it's only ever your own.
// node scripts/test-app-time.mjs
import { readFileSync } from 'node:fs';
import { appLine, appMs, appTimeLabel, cleanDays, mergeDays } from '../functions/shared/appTime.js';
import { TICK, addTime, markSent, readTime, unsent } from '../src/appTime.js';
import { computeWrapped, onlyMyTime, seasonWindow, shareCard, slidesFor, topStats } from '../functions/shared/wrapped.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log('FAIL', msg, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
};
const at = (d, h) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00-05:00`);

// On the device.
const none = { getItem: () => null };
const x0 = readTime(none);
eq(/^[a-z0-9]{8}$/.test(x0.dev), true, 'a new device gets an id');
eq(readTime({ getItem: () => '{oops' }).by, {}, 'a broken note starts over');
const T = at('2027-01-06', 16);
let x = x0;
for (let i = 1; i <= 8; i++) x = addTime(x, 'Mia Chen', T + (i - 1) * TICK, T + i * TICK);
eq(x.by['Mia Chen']['2027-01-06'].ms, 120000, 'two minutes of looks are two minutes');
eq(addTime(x, 'Mia Chen', T, T + 8 * TICK).by, x.by, 'a second window doesn’t count the same time again');
eq(addTime(x, 'Mia Chen', T + 8 * TICK, T + 8 * TICK + 3600000).by, x.by, 'a device that was asleep wasn’t in the app');
const two = addTime(x, 'Leo Park', T + 8 * TICK, T + 9 * TICK);
eq([two.by['Mia Chen']['2027-01-06'].ms, two.by['Leo Park']['2027-01-06'].ms], [120000, TICK], 'a shared iPad keeps two people apart');
eq(Object.keys(addTime(x, 'Mia Chen', at('2027-02-01', 9), at('2027-02-01', 9) + TICK).by['Mia Chen']), ['2027-02-01'], 'old days are let go');
const late = addTime(x0, 'Mia Chen', Date.parse('2027-01-07T04:59:50Z'), Date.parse('2027-01-07T04:59:59Z'));
eq(Object.keys(late.by['Mia Chen']), ['2027-01-06'], 'the team’s day, not London’s');
eq(unsent(x, 'Mia Chen'), { '2027-01-06': 2 }, 'whole minutes to send');
eq(unsent(x, 'Nobody'), {}, 'nothing for someone who wasn’t here');
const sent = markSent(x, 'Mia Chen', { '2027-01-06': 2 });
eq(unsent(sent, 'Mia Chen'), {}, 'not sent again');
const more = [1, 2, 3, 4].reduce((a, i) => addTime(a, 'Mia Chen', T + (7 + i) * TICK, T + (8 + i) * TICK), sent);
eq(unsent(more, 'Mia Chen'), { '2027-01-06': 3 }, 'then the day’s new total');

// On the server.
eq(cleanDays({ '2027-01-06': 12.7, '2026-12-01': 5, '2027-01-09': 5, nope: 3, '2027-01-05': -4, '2027-01-04': 99999, '2027-01-07': 1 }, '2027-01-06'), { '2027-01-06': 12, '2027-01-04': 1440, '2027-01-07': 1 }, 'only real recent days, never over a day');
eq(cleanDays(null, '2027-01-06'), {}, 'nothing sent');
const d1 = mergeDays(undefined, 'aaaaaaaa', { '2027-01-06': 12 });
eq(d1, { '2027-01-06': { aaaaaaaa: 12 } }, 'the first save');
eq(mergeDays(d1, 'aaaaaaaa', { '2027-01-06': 12 }), null, 'sending twice changes nothing');
eq(mergeDays(d1, 'aaaaaaaa', { '2027-01-06': 3 }), null, 'never goes down');
const d2 = mergeDays(d1, 'bbbbbbbb', { '2027-01-06': 30, '2027-01-07': 1 });
eq(appMs(d2, '2027-01-06', '2027-01-06'), 42 * 60000, 'two devices add up');
eq(appMs(d2, '2027-01-07', '2027-06-01'), 60000, 'only the season’s days');
eq(appMs({ '2027-01-06': { a: 1400, b: 1400 } }, '2027-01-01', '2027-02-01'), 1440 * 60000, 'a day is at most a day');
eq(appMs(undefined, '2027-01-01', '2027-02-01'), 0, 'nobody counted');

// The words.
const H = 3600000;
eq([0.5, 1, 9.9, 10, 40, 100, 300].map((h) => appLine(h * H)[0]), ['D', 'J', 'J', 'T', 'T', 'Y', 'D'], 'a line for every number');
eq(appLine(300 * H) !== appLine(0.5 * H), true, 'the first and last lines differ');
eq([appTimeLabel('2026'), appTimeLabel('2027')], ['Semester 2', 'This season'], 'this season only counted its second half');

// In Season Wrapped.
const win = seasonWindow('2026-09-01', at('2027-04-20', 20));
const shift = (person) => ({ person, start: at('2027-01-06', 15), end: at('2027-01-06', 17) });
const r = computeWrapped({ window: win, people: ['Mia Chen', 'Leo Park'], shifts: [shift('Mia Chen'), shift('Leo Park')], appTime: { 'Mia Chen': { '2027-01-06': { a: 700 } } } });
const mia = r.people['Mia Chen'];
const slide = slidesFor(mia, r.team, win).find((s) => s.id === 'fun-app');
eq([slide?.ms, slide?.when, slide?.line], [700 * 60000, 'Semester 2', appLine(700 * 60000)], 'your slide');
eq(slidesFor(r.people['Leo Park'], r.team, win).some((s) => s.id === 'fun-app'), false, 'no slide with nothing counted');
const seen = onlyMyTime(r.people, 'Leo Park');
eq(['app' in seen['Mia Chen'], 'app' in seen['Leo Park']], [false, true], 'the preview leaves out everyone else’s');
eq(mia.app.ms, 700 * 60000, 'without touching the numbers that get saved');
eq(/"app"|with this app/.test(JSON.stringify([r.team, shareCard(mia, win), topStats(mia)])), false, 'not in the team’s numbers or a shared card');

const fn = readFileSync(new URL('../functions/wrapped.js', import.meta.url), 'utf8');
eq(/people: onlyMyTime\(r\.people, who\.me\)/.test(fn), true, 'server: the preview uses it');
eq(/match \/appTime/.test(readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')), false, 'rules: nothing in the app can read the hours');
const ws = readFileSync(new URL('../src/components/Workspace.jsx', import.meta.url), 'utf8');
eq(/useAppTime\(\{ store, actor, on: controls\.v4 === true && !actor\.preview \}\)/.test(ws), true, 'app: only with 4.0, never while viewing as someone else');
eq(/sendTime\.current\?\.current\(\)\]\)/.test(ws) && /useSwitchUser\(\{ store, actor, saveNow: saveAll \}\)/.test(ws), true, 'Switch user sends the last minutes first');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
