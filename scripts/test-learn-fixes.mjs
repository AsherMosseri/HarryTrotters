// Learn, what was broken (batch E6):
// - "Who did this?" only ever offers people on the team (the Roster and team
//   management), never a test name or a spare account that signed in once;
// - a parts question whose size is in only one of its answers isn't asked
//   ("5 x 17 hole plate"), but one that's already open still opens and grades;
// - after an answer, a parts question says what the part does and shows its
//   photo, not only its name again. Neither is ever sent before answering;
// - the daily card says when the next question comes during a break;
// - on the hub picture, a tap picks the ports nearest to it.
// Run: node scripts/test-learn-fixes.mjs
import { checks } from './assert.mjs';
import { whoItems, whoQuestion } from '../functions/shared/teamQuiz.js';
import { usageTeam } from '../functions/shared/usage.js';
import { givesAway, makeBanks, publicView } from '../functions/banks/index.js';
import { nextDaily } from '../src/dailyNext.js';
import { nearestPort, portArea } from '../src/hubPorts.js';

const { eq, ok, done } = checks();

// ---------- Who did this? ----------
const NOW = Date.UTC(2026, 11, 10, 17);
const rename = (n) => (n === 'Sammy Lee' ? 'Sam Lee' : n);
const { team } = usageTeam({
  people: ['Hello', 'Ana Ruiz', 'Ana Two', 'Sammy Lee', 'Gone Person'].map((name) => ({ name })),
  roles: [{ name: 'Ana Ruiz' }, { name: 'Sam Lee' }, { name: 'Ben Ota' }, { name: 'Gone Person', removed: true }],
  managers: ['Maya Cohen'],
  rename,
});
const logs = ['Hello', 'Ana Ruiz', 'Sammy Lee', 'Gone Person', 'Ana Two', 'Ben Ota'].map((person, i) => ({
  id: `l${i}`, person, day: '2026-12-08', at: NOW - i * 3600000, note: `Rebuilt gearbox number ${i} and tested it`,
}));
const items = whoItems({ logs, rename, now: NOW });
eq(items.length, 6, 'six logs to read');
const seen = [];
const names = new Set();
const authors = new Set();
for (let i = 0; i < 20; i++) {
  const made = whoQuestion(items, { me: 'Maya Cohen', seen, roster: team, seed: 'x' });
  if (!made) break;
  seen.push(made.id);
  made.question.choices.forEach((c) => names.add(c));
  authors.add(made.question.choices[made.answer]);
}
eq([...authors].sort(), ['Ana Ruiz', 'Ben Ota', 'Sam Lee'], 'only teammates’ logs are asked about');
eq([...names].sort(), ['Ana Ruiz', 'Ben Ota', 'Sam Lee'], 'only teammates are offered, under their name now');

// ---------- the parts bank ----------
const part = (id, extra) => ({ id, bank: 'parts', kind: 'choice', difficulty: 1, answer: 0, partId: id.replace(/-[a-z]+$/, ''), partNumber: '11', url: 'https://example.com', ...extra });
const parts = [
  part('p-plate-what', { prompt: 'Which part is this? "Long, narrow 5 x 17 hole plate."', choices: ['Grid Plate (5 x 17 Hole, 40 x 136mm)', 'U-Channel (7 Hole, 192mm Length)', 'U-Beam (1 Hole, 8mm Length)', 'Bracket'], explain: 'That’s the Grid Plate (5 x 17 Hole, 40 x 136mm) (11).' }),
  part('p-plate-pn', { prompt: 'Which part is part number 1116-0040-0136?', choices: ['Grid Plate (5 x 17 Hole, 40 x 136mm)', 'Grid Plate (3 x 5 Hole, 24 x 40mm)', 'Grid Plate (5 x 9 Hole, 40 x 72mm)'], explain: '1116-0040-0136 is the Grid Plate (5 x 17 Hole, 40 x 136mm).', difficulty: 3 }),
  part('p-plate-photo', { prompt: 'Name this part.', image: 'parts/plate.webp', choices: ['Grid Plate (5 x 17 Hole, 40 x 136mm)', 'Bracket', 'Hub'], explain: 'That’s the Grid Plate (5 x 17 Hole, 40 x 136mm) (11). Long, narrow 5 x 17 hole plate.' }),
  part('p-plate-for', { prompt: 'What is the Grid Plate (5 x 17 Hole, 40 x 136mm) for?', choices: ['Long, narrow 5 x 17 hole plate.', 'Holds a bearing.', 'A tall tower.'], explain: 'Grid Plate (5 x 17 Hole, 40 x 136mm) (11): Long, narrow 5 x 17 hole plate.' }),
  part('p-collar-what', { prompt: 'Which part is this? "Stops wheels sliding along a shaft."', choices: ['Shaft Collar', 'Hex Hub', 'Gear'], explain: 'That’s the Shaft Collar (11).' }),
  part('p-both-what', { prompt: 'Which part is this? "A 5mm hex shaft."', choices: ['5mm x 90mm Hex Shaft', '5mm Bearing', 'Gear'], explain: 'That’s the 5mm x 90mm Hex Shaft (11).' }),
];
ok(givesAway(parts[0]), 'the size is only in the right answer: gives it away');
ok(givesAway(parts[3]), 'and the same the other way around');
ok(!givesAway(parts[1]), 'a part number that none of the answers show doesn’t');
ok(!givesAway(parts[2]) && !givesAway(parts[4]), 'nor does a question with no size in it');
ok(!givesAway(parts[5]), 'nor a size two answers share');

const other = (bank) => [{ id: `${bank}1`, bank, kind: 'choice', difficulty: 1, prompt: 'Is 30 seconds right?', choices: ['30 seconds', 'No'], answer: 0, explain: 'It is.' }];
const B = makeBanks({ parts, rules: other('rules'), strategy: other('strategy'), code: other('code'), spot: other('spot'), wiring: other('wiring') });
let st = {};
const asked = [];
for (let i = 0; i < 4; i++) {
  const r = B.nextQuestion('parts', st, 'someone');
  st = r.state;
  asked.push(r.question.id);
}
eq([...asked].sort(), ['p-both-what', 'p-collar-what', 'p-plate-photo', 'p-plate-pn'], 'four of the six are asked, each once');
eq(st.round, 1, 'in one round');
eq(B.nextQuestion('parts', st, 'someone').state.round, 2, 'then a new round, without waiting for the two that aren’t asked');
eq(B.sizeOf('parts'), 4, 'the tile counts the ones that are asked');
eq(B.seenIn('parts', ['p-plate-what', 'p-collar-what', 'gone']), 1, '"seen" counts only those too');
eq(B.sizeOf('rules'), 1, 'other games keep all of theirs');
ok(B.getQuestion('p-plate-what') && B.checkAnswer('p-plate-what', 0).correct, 'one that’s already open still opens and grades');
const daily = new Set();
for (let d = new Date('2026-09-01T12:00:00Z'); d < new Date('2027-08-31T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) daily.add(B.dailyQuestion(d.toISOString().slice(0, 10)).id);
ok(!daily.has('p-plate-what') && !daily.has('p-plate-for') && daily.has('p-collar-what'), 'the daily question skips them too');

const pn = B.checkAnswer('p-plate-pn', 1);
eq(pn.explain, '1116-0040-0136 is the Grid Plate (5 x 17 Hole, 40 x 136mm). Long, narrow 5 x 17 hole plate.', 'a part number answer says what the part is');
eq(pn.photo, 'parts/plate.webp', 'and brings its photo');
eq(B.checkAnswer('p-plate-photo', 0).photo, undefined, 'a photo question already shows it');
eq(B.checkAnswer('p-plate-photo', 0).explain, parts[2].explain, 'nothing is said twice');
eq(B.checkAnswer('p-plate-what', 0).explain, parts[0].explain, 'nor what the question itself just said');
eq(B.checkAnswer('p-collar-what', 1).photo, undefined, 'a part with no photo has none');
for (const q of parts) {
  const pub = JSON.stringify(publicView(q));
  ok(!pub.includes('partId') && !pub.includes('explain') && (!!q.image || !pub.includes('plate.webp')), `nothing extra before answering: ${q.id}`);
}

// All of them give it away: better a poor question than none.
const only = makeBanks({ parts: [parts[0]], rules: other('rules'), strategy: other('strategy'), code: other('code'), spot: other('spot'), wiring: other('wiring') });
eq(only.nextQuestion('parts', {}, 'x').question.id, 'p-plate-what', 'a bank with nothing else still works');

// ---------- when the next daily question comes ----------
const at = (day, h) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00-05:00`);
eq(nextDaily(at('2026-12-10', 5)).day, '2026-12-10', 'before 7 AM on a school day: today');
eq(nextDaily(at('2026-12-10', 9)).day, '2026-12-11', 'later that day: tomorrow');
eq(nextDaily(at('2026-12-11', 9)).day, '2026-12-14', 'Friday: Monday');
eq(nextDaily(at('2026-12-28', 9)).day, '2027-01-04', 'winter break: the first day back');
ok(nextDaily(at('2026-12-28', 9)).away, 'more than a weekend off counts as a break');
ok(!nextDaily(at('2026-12-11', 9)).away, 'a weekend doesn’t');

// ---------- the hub picture ----------
const hub = {
  w: 400, h: 288,
  ports: [
    { id: 'pwr0', kind: 'power', x: 22, y: 48 }, { id: 'pwr1', kind: 'power', x: 40, y: 48 },
    ...[0, 1, 2, 3].flatMap((i) => [{ id: `m${i}`, kind: 'motor', x: 8, y: 97 + i * 39 }, { id: `e${i}`, kind: 'encoder', x: 25, y: 115 + i * 38 }]),
    ...['d01', 'd23', 'd45', 'd67'].map((id, i) => ({ id, kind: 'digital', x: 362, y: 206 - i * 14 })),
  ],
};
eq(nearestPort(hub.ports, 362, 193).id, 'd23', 'a tap right on a port picks it');
eq(nearestPort(hub.ports, 330, 206).id, 'd01', 'a tap beside one picks the nearest');
eq(nearestPort(hub.ports, 200, 150, 60), null, 'a tap on the empty middle picks nothing');
eq(nearestPort([], 1, 1), null, 'no ports, nothing');
eq(portArea(hub.ports, 'd23').map((p) => p.id), ['d01', 'd23', 'd45', 'd67'], 'its row of buttons: the ports of its kind');
eq(portArea(hub.ports, 'e2').map((p) => p.id), ['m0', 'm1', 'm2', 'm3', 'e0', 'e1', 'e2', 'e3'], 'motors and encoders touch on the hub, so they come together');
eq(portArea(hub.ports, 'gone'), [], 'an unknown port has no row');

done();
