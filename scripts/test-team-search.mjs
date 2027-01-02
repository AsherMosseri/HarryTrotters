// Finding a team from what was typed or read off a sign
// (functions/shared/teamSearch.js): an exact number always wins, misspelled
// and half-typed names and numbers still find their team first, and nothing
// silly sits above a good match. Made-up teams, plus thousands of made-up
// slips (a fixed sequence, so every run is the same).
import { checks } from './assert.mjs';
import { digitScore, numberOnSign, parseQuery, plainName, searchTeams, slips, soundOf, teamsFromSign, typedNumber } from '../functions/shared/teamSearch.js';

const { eq, ok, done } = checks();
const T = [
  [24601, 'Les Mécaniques'], [16236, 'Gear Goblins'], [9794, 'Cardboard Dynamics'], [32313, 'Harry Trotters'], [7244, 'Byte Force'],
  [19055, 'Wrench Wizards'], [11115, 'The Bolt Bunch'], [5961, 'Servo Squad'], [9773, 'Torque Titans'], [14270, 'Red Hot Cobalt'],
  [20409, 'Loose Screws'], [3491, 'Open Circuit'], [404, 'Team Not Found'], [8081, 'Port Authority'], [16326, 'Gearheads'],
  [23122, 'Night Shift'], [6022, 'To Infinity & Beyond'], [12345, 'Rookie’s Revenge'], [18223, 'Quantum Quokkas'], [7654, 'Iron Phoenix'],
  [10101, 'Binary Bandits'], [22222, 'Double Trouble'], [4444, 'Four by Four'], [15151, 'Mechanical Mayhem'], [13579, 'Odd Ones Out'],
  [21987, 'Static Shock'], [6161, 'Pixel Pushers'], [17001, 'Duct Tape Dreams'], [9001, 'Over Nine Thousand'], [25, 'Founders'],
  [11511, 'Bolt Brigade'], [26700, 'Kraken Robotics'], [8765, 'Blue Screen'], [19919, 'Solder On'], [2468, 'Even Keel'],
  [5050, 'Half Full'], [30303, 'Turtle Power'], [27182, 'Natural Log'], [3141, 'Slice of Pi'], [14142, 'Square Roots'],
].map(([number, name]) => ({ number, name }));
const first = (q) => searchTeams(q, T)[0]?.team.number ?? 0;
const nums = (q, limit) => searchTeams(q, T, { limit }).map((r) => r.team.number);

/* ---------- typed by hand, as people really do ---------- */
for (const [q, want] of [
  // numbers
  ['16236', 16236], ['#16236', 16236], ['team 16236', 16236], ['ftc 16236', 16236], ['16 236', 16236], ['16,236', 16236], ['016236', 16236], ['l6236', 16236], ['1623G', 16236],
  ['1623', 16236], ['162', 16236], ['61236', 16236], ['16263', 16236], ['16286', 16236], ['1626', 16236], ['162336', 16236], ['6236', 16236], ['9749', 9794], ['979', 9794], ['25', 25], ['404', 404],
  // names
  ['gear goblins', 16236], ['GEAR GOBLINS', 16236], ['geargoblins', 16236], ['gear gobblins', 16236], ['geer goblins', 16236], ['goblins', 16236], ['gobins', 16236], ['gobl', 16236], ['gaer goblins', 16236], ['gear golbins', 16236], ['grea gobins', 16236], ['goblins gear', 16236],
  ['les mecaniques', 24601], ['mecaniques', 24601], ['mechaniques', 24601], ['mecanics', 24601], ['mécaniques', 24601],
  ['bolt bunch', 11115], ['the bolt bunch', 11115], ['boltbunch', 11115], ['the bolt', 11115], ['bolt bucnh', 11115], ['bolt brig', 11511],
  ['red hot kobalt', 14270], ['redhot cobalt', 14270], ['cobalt', 14270], ['kobolt', 14270], ['rhc', 14270], ['red hot', 14270],
  ['rookies revenge', 12345], ['rookie', 12345], ['rooky revenge', 12345], ['revenge', 12345],
  ['infinity and beyond', 6022], ['infinity', 6022], ['infinty', 6022], ['to infinity & beyond', 6022],
  ['quantum quakas', 18223], ['kwantum', 18223], ['quokas', 18223], ['nite shift', 23122], ['nightshift', 23122],
  ['iron fenix', 7654], ['phenix', 7654], ['pheonix', 7654], ['wrench wizzards', 19055], ['rench wizards', 19055], ['wizards', 19055],
  ['cardbord dinamics', 9794], ['dynamic', 9794], ['torqe titans', 9773], ['tork titans', 9773], ['titens', 9773], ['harry troters', 32313], ['hary trotters', 32313],
  ['loose screw', 20409], ['lose screws', 20409], ['open curcuit', 3491], ['servo sqaud', 5961], ['byteforce', 7244], ['bite force', 7244], ['kraken', 26700], ['craken', 26700], ['not found', 404],
  // both
  ['16236 gear', 16236], ['gear 16236', 16236], ['16236 gear goblins', 16236], ['gear goblins 16235', 16236], ['9794 cardboard', 9794],
])
  eq(first(q), want, `“${q}”`);

{
  const more = [...T, { number: 18421, name: 'Paper Airplanes' }, { number: 21229, name: 'Rookies Return' }];
  const top = (q) => searchTeams(q, more).map((r) => r.team.name);
  for (const q of ['papr plane', 'paper plane', 'papper planes', 'airplane', 'planes', 'plane']) eq(top(q)[0], 'Paper Airplanes', `“${q}”`);
  eq(top('robotics'), ['Kraken Robotics'], '“robotics”: only who has it in their name');
  eq(top('robtics')[0], 'Kraken Robotics', 'also misspelled');
  eq(searchTeams('robotics', more.filter((t) => t.number !== 26700)), [], 'and nobody by chance');
}

/* ---------- an exact number always wins ---------- */
for (const t of T) eq(first(String(t.number)), t.number, `${t.number} finds ${t.name}`);
const odd = [{ number: 404, name: 'Plain' }, { number: 7, name: '404' }, { number: 4041, name: '404 Crew' }];
eq(searchTeams('404', odd).map((r) => r.team.number)[0], 404, 'the number 404 beats a team called 404');
ok(searchTeams('404', odd).some((r) => r.team.number === 7), 'and the team called 404 is still there');

/* ---------- best first, and nothing silly ---------- */
eq(nums('gear').slice(0, 2).sort(), [16236, 16326], 'gear: both teams that start with it');
ok(!nums('gear').includes(8765), 'gear: not Blue Screen');
eq(nums('bolt').slice(0, 2).sort(), [11115, 11511], 'bolt: both Bolt teams');
ok(nums('16236')[1] !== 9794, '16236: the next one is a near number, if any');
eq(nums('zzzz'), [], 'nonsense finds nobody');
eq(nums('pineapple pizza'), [], 'a name nobody has finds nobody');
eq(nums('99999'), [], 'a number far from every team finds nobody');
eq(nums(''), [], 'nothing typed, nothing shown');
eq(nums('   '), [], 'only spaces, nothing shown');
eq(nums('the').length <= 8, true, '“the” doesn’t break anything');
ok(nums('a').every((n) => plainName(T.find((t) => t.number === n).name).split(' ').some((w) => w.startsWith('a')) ), 'one letter: only names with a word that starts with it');
eq(nums('1', 3).every((n) => String(n).startsWith('1')), true, 'one digit: only numbers that start with it');
ok(nums('bat').every((n) => n !== 25), 'short words aren’t guessed at');
{
  const r = searchTeams('16326', T);
  eq(r[0].team.number, 16326, 'a number one swap from another team’s is still that exact team');
  eq(r[1].team.number, 16236, 'with the swapped one second');
}
ok(searchTeams('16236', T, { limit: 3 }).length <= 3, 'never more than asked for');
eq(searchTeams('goblins', [{ number: 5, name: '' }, { number: 6 }, { number: 7, name: 'Goblins' }]).map((r) => r.team.number), [7], 'teams with no name don’t break it');

/* ---------- parts ---------- */
eq(slips('goblins', 'golbins'), 1, 'two swapped letters are one slip');
eq(slips('abc', 'abcd'), 1, 'one missing');
eq(slips('kitten', 'sitting'), 3, 'three');
ok(slips('abcdefgh', 'zzzzzzzz', 2) > 2, 'stops counting when it’s too far');
eq(soundOf('kobalt'), soundOf('cobalt'), 'kobalt sounds like cobalt');
eq(soundOf('fenix'), soundOf('phoenix'), 'fenix sounds like phoenix');
ok(digitScore('1623', 16236) > digitScore('16263', 16236), 'the start of a number beats a slip');
ok(digitScore('16263', 16236) > digitScore('16286', 16236), 'two swapped beats one wrong');
eq(typedNumber('12345'), 12345, 'a whole number');
eq(typedNumber('team 12345'), 12345, 'with “team”');
eq(typedNumber('123456'), 0, 'six digits isn’t a team');
eq(typedNumber('gear 12'), 0, 'a name with a number isn’t a team number');
eq(typedNumber('0'), 0, 'zero isn’t a team');
eq(parseQuery('16236 gear'), { digits: '16236', text: 'gear' }, 'number and name apart');

/* ---------- thousands of slips ---------- */
let seed = 7;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
const slip = (s) => {
  const i = rnd(s.length);
  const k = rnd(4);
  if (k === 0) return s.slice(0, i) + s.slice(i + 1);
  if (k === 1 && i + 1 < s.length) return s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2);
  if (k === 2) return s.slice(0, i) + 'abcdefghijklmnopqrstuvwxyz'[rnd(26)] + s.slice(i + 1);
  return s.slice(0, i) + s[i] + s.slice(i);
};
const score = { one: [0, 0, 0], two: [0, 0, 0], digit: [0, 0, 0] };
const mark = (b, q, n) => {
  const list = nums(q);
  b[0]++;
  if (list[0] === n) b[1]++;
  if (list.slice(0, 3).includes(n)) b[2]++;
};
for (const t of T) {
  const name = plainName(t.name);
  for (let k = 0; k < 40; k++) {
    mark(score.one, slip(name), t.number);
    mark(score.two, slip(slip(name)), t.number);
    const n = String(t.number);
    if (n.length === 5) {
      let s = n;
      const i = rnd(5);
      if (k % 2 && i < 4) s = n.slice(0, i) + n[i + 1] + n[i] + n.slice(i + 2);
      else s = n.slice(0, i) + rnd(10) + n.slice(i + 1);
      if (!T.some((x) => String(x.number) === s)) mark(score.digit, s, t.number);
    }
  }
}
const pct = ([n, a]) => (100 * a) / n;
const pct3 = ([n, , b]) => (100 * b) / n;
console.log(`slips: one letter ${pct(score.one).toFixed(1)}% first; two letters ${pct(score.two).toFixed(1)}% first, ${pct3(score.two).toFixed(1)}% in the first three; one digit ${pct(score.digit).toFixed(1)}% first, ${pct3(score.digit).toFixed(1)}% in the first three`);
ok(pct(score.one) >= 98.5, 'one letter wrong anywhere in a name: the right team is first nearly always');
ok(pct(score.two) >= 95, 'two letters wrong: still first');
ok(pct3(score.digit) >= 99, 'one digit wrong or swapped: in the first three');
// Typing a name letter by letter never loses the team once four letters are in.
let lost = 0;
for (const t of T) for (let i = 4; i <= plainName(t.name).length; i++) if (!nums(plainName(t.name).slice(0, i)).includes(t.number)) lost++;
eq(lost, 0, 'typing a name one letter at a time keeps the team in the list');
// Quick enough to run on every key: 80 teams, 200 searches.
const many = Array.from({ length: 80 }, (_, i) => ({ number: 1000 + i * 311, name: T[i % T.length].name }));
const t0 = performance.now();
for (let i = 0; i < 200; i++) searchTeams('gear gobblins', many);
const each = (performance.now() - t0) / 200;
ok(each < 15, `a search takes ${each.toFixed(2)} ms with 80 teams`);

/* ---------- read off a sign ---------- */
const sign = (...texts) => teamsFromSign(texts.map((t) => (typeof t === 'string' ? { text: t, sure: 0.8 } : t)), T).map((r) => r.team.number);
eq(sign('16236\nGEAR GOBLINS')[0], 16236, 'a clean sign');
eq(sign('16236')[0], 16236, 'the number alone');
eq(sign('GEAR G0BLINS')[0], 16236, 'the name alone, with a slip');
eq(sign('FTC TEAM\n1623G\nGEAR')[0], 16236, 'a 6 read as a G');
eq(sign('I6236')[0], 16236, 'a 1 read as an I');
eq(sign('162 36')[0], 16236, 'a gap in the number');
eq(sign('16286\nGear Gobl ns')[0], 16236, 'a digit wrong but the name helps');
eq(sign('Red Hot\nCobalt')[0], 14270, 'a name on two lines');
eq(sign('FIRST TECH CHALLENGE\n9794\nCardboard Dynamics\nSPONSORED BY')[0], 9794, 'other words around it');
eq(sign('~~ |\n.,-'), [], 'scribbles aren’t a team');
eq(sign('FIRST TECH CHALLENGE 2026'), [], 'a sign with no team on it isn’t a team');
eq(sign(''), [], 'nothing read');
ok(sign('16326').length >= 1 && sign('16326')[0] === 16326, 'a number close to another team’s is the exact one');
eq(teamsFromSign([{ text: '16236', sure: 0.9 }], []), [], 'no teams to match');

/* ---------- a number on the sign that isn't on the list ---------- */
const read = (...a) => a.map(([text, sure = 0.9]) => ({ text, sure }));
eq(numberOnSign(read(['19784\nThe New Ones']), T), 19784, 'a clear number that is nobody’s here');
eq(numberOnSign(read(['19784', 0.65], ['FTC 19784', 0.7]), T), 19784, 'read twice, less sure');
eq(numberOnSign(read(['19784', 0.62]), T), 0, 'read once and not so sure: not offered');
eq(numberOnSign(read(['16236\nGear Goblins']), T), 0, 'not one that is on the list');
eq(numberOnSign(read(['16238']), T), 0, 'nor one digit off: that team was offered');
eq(numberOnSign(read(['2026 2027']), T), 0, 'nor a year');
eq(numberOnSign(read(['555-19784', 0.9], ['A19784B', 0.9], ['$1,984.50', 0.9]), T), 0, 'nor a piece of something else');
eq(numberOnSign(read(['19784 55512']), T), 0, 'two of them: no guessing');
done();
