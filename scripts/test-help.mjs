// 4.0's Help (src/help/topics.js, src/help/search.js): short topics, who sees
// which, and that searching finds what a teammate would type. Also that
// nothing in it names the owner's own tools. Run: node scripts/test-help.mjs
import { GROUPS, TOPICS, topicsFor } from '../src/help/topics.js';
import { enoughTyped, searchTopics } from '../src/help/search.js';
import { readFileSync } from 'node:fs';

let failures = 0;
let passes = 0;
const ok = (cond, msg) => {
  if (cond) passes++;
  else failures++;
  if (!cond) console.log('FAIL', msg);
};
const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---------- every topic is short and drawn ----------
const PAGES = ['today', 'tasks', 'chat', 'arcade', 'shifts', 'lablog', 'milestones', 'parts', 'wishlist', 'checklists', 'runs', 'robot', 'resources', 'team', 'market', 'learn', 'scout', 'judging', 'outreach'];
const icons = readFileSync(new URL('../src/components/shell/icons.jsx', import.meta.url), 'utf8');
const previews = readFileSync(new URL('../src/tour/TourPreviews.jsx', import.meta.url), 'utf8');
const hasIcon = (n) => new RegExp(`^  '?${n}'?:`, 'm').test(icons) || n === 'coin';
const hasPic = (id) => new RegExp(`^  '?${id}'?: \\(\\) =>`, 'm').test(previews);
eq(new Set(TOPICS.map((t) => t.id)).size, TOPICS.length, 'no two topics share an id');
eq(new Set(TOPICS.map((t) => t.title)).size, TOPICS.length, 'or a title');
for (const t of TOPICS) {
  ok(GROUPS.some(([id]) => id === t.group), `${t.id}: its group exists`);
  ok(t.title.length <= 40, `${t.id}: a short title (${t.title.length})`);
  ok(t.text.length <= 190, `${t.id}: a line or two (${t.text.length})`);
  ok(hasIcon(t.icon), `${t.id}: icon ${t.icon}`);
  ok(!t.page || PAGES.includes(t.page), `${t.id}: page ${t.page}`);
  const chips = Array.isArray(t.pic) ? t.pic : t.pic?.row;
  ok(typeof t.pic === 'string' ? hasPic(t.pic) : chips ? chips.length > 0 && chips.length <= 4 && chips.every((p) => typeof p === 'string' || hasIcon(p[0])) : !!t.pic?.odds || hasIcon(t.pic?.icon), `${t.id}: a small picture`);
}
// No emoji anywhere in Help (Asher): the app's own icons and plain words.
const EMOJI = /[\p{Emoji_Presentation}\u{fe0f}\u{1f000}-\u{1faff}\u2600-\u27bf]/u;
for (const f of ['src/help/topics.js', 'src/help/Help4.jsx', 'src/help/pages.jsx', 'src/components/Help.jsx', 'src/tour/TourPreviews.jsx'])
  readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').split('\n').forEach((l, i) => EMOJI.test(l.replace(/★|☆/g, '')) && ok(false, `${f}:${i + 1} has an emoji: ${l.match(EMOJI)[0]}`));
const all = JSON.stringify(TOPICS);
eq(all.match(/\b(Shutdown|Controls|Launch|Usage|Ads settings|Reverse|reset(s)? (your |the )?coins|coin (reset|season)|new season)\b/gi), null, 'nothing about the owner’s own tools or the coin reset');
eq(all.match(/ — |#lab-log|\bhe\b|\bhis\b/g), null, 'plain words');

// ---------- who sees what ----------
const see = (o = {}) => topicsFor({ pages: PAGES, isOn: () => true, manager: false, loansOn: true, labLogOn: true, ...o }).map((t) => t.id);
const manage = TOPICS.filter((t) => t.group === 'manage').map((t) => t.id);
ok(manage.length >= 15, 'team management has its own part');
eq(see().filter((id) => manage.includes(id)), [], 'a teammate never sees it');
eq(see({ manager: true }).filter((id) => manage.includes(id)), manage, 'team management does');
ok(!see({ pages: PAGES.filter((p) => p !== 'arcade') }).some((id) => ['arcade', 'jackpot', 'board-games', 'casino'].includes(id)), 'no Arcade page: nothing about it');
ok(!see({ isOn: (f) => f !== 'coins' }).some((id) => /^(coins|earn|goals|candy|loans|casino|jackpot)$/.test(id)), 'coins off: nothing about coins');
ok(!see({ isOn: (f) => f !== 'jackpot' }).includes('jackpot') && see().includes('jackpot'), 'jackpot off');
ok(!see({ loansOn: false }).includes('loans') && see().includes('loans'), 'loans off');
ok(!see({ labLogOn: false, pages: PAGES.filter((p) => p !== 'lablog') }).some((id) => id.startsWith('lab-log') || id === 'lablog-page'), 'lab log off');

// ---------- search ----------
const mine = topicsFor({ pages: PAGES, isOn: () => true, manager: false, loansOn: true, labLogOn: true });
const top = (q, list = mine) => searchTopics(list, q)[0]?.id;
const finds = (q, id, list = mine) => ok(searchTopics(list, q).slice(0, 3).some((t) => t.id === id), `“${q}” finds ${id}: got ${searchTopics(list, q).slice(0, 4).map((t) => t.id)}`);
eq(searchTopics(mine, '  '), [], 'nothing typed: no results (the list shows)');
eq(top('goals'), 'goals', 'the exact title comes first');
for (const [q, id] of [
  ['how do i clock in', 'shift-start'],
  ['clock out', 'shift-start'],
  ['i forgot to clock in', 'fix-shift'],
  ['change my password', 'password'],
  ['forgot password', 'password'],
  ['profile picture', 'profile'],
  ['pfp', 'profile'],
  ['dark mode', 'look'],
  ['turn off snow', 'look'],
  ['christmas', 'look'],
  ['notifications', 'notify-on'],
  ['not getting notifications', 'notify-on'],
  ['mute chat', 'mute'],
  ['how to earn coins', 'earn'],
  ['get money', 'earn'],
  ['send coins to someone', 'give'],
  ['dm someone', 'dm'],
  ['private message', 'dm'],
  ['make a poll', 'poll'],
  ['pet died', 'pet-die'],
  ['feed my pet', 'pets'],
  ['deleted a task', 'undo'],
  ['report bug', 'feedback'],
  ['idea', 'feedback'],
  ['chess', 'board-games'],
  ['slots', 'casino'],
  ['blackjack', 'casino'],
  ['candy', 'candy'],
  ['location', 'location'],
  ['gps', 'location'],
  ['add a task', 'quick-add'],
  ['new task', 'quick-add'],
  ['scout a match', 'scout-match'],
  ['order parts', 'parts'],
  ['bold text', 'format'],
  ['wifi', 'offline'],
  ['no internet', 'offline'],
  ['update app', 'update'],
  ['install app iphone', 'install'],
  ['lab log', 'lab-log'],
  ['pit scouting', 'scout-pit'],
  ['volunteer hours', 'outreach'],
  ['cad', 'robot'],
  ['wiring', 'electrical'],
  ['delete message', 'chat-more'],
]) finds(q, id);
finds('notificatons', 'notify-on');
finds('pasword', 'password');
eq(searchTopics(mine, 'zzqx'), [], 'nothing like it: nothing');
eq(searchTopics(mine, 'approve new member').some((t) => manage.includes(t.id)), false, 'searching never shows a teammate the team management part');
finds('approve new member', 'm-join', topicsFor({ pages: PAGES, isOn: () => true, manager: true, loansOn: true, labLogOn: true }));

eq(['c', ' c ', '🤖', '((', ''].map(enoughTyped), [false, false, false, false, false], 'one letter or only symbols: still typing, so nothing says “No help for”');
eq(['zz', 'zzz', 'xp'].map(enoughTyped), [false, true, false], 'a letter or two is someone still typing: never "No help for…" yet');
// Asher's recording: "he" gave headings and spoilers, "what" gave Kudos and Loans.
for (const q of ['h', 'he', 'hel', 'help', 'what', 'wha', 'whe', 'how do i', 'the', 'not']) eq([searchTopics(mine, q).length, enoughTyped(q)], [0, false], `“${q}” says nothing yet: the list stays`);
for (const [q, id] of [['dm', 'dm'], ['xp', 'pet-xp'], ['3d', 'robot'], ['coin', 'coins'], ['clok', 'shift-start'], ['tour', 'tour'], ['log out', 'switch'], ['sign out', 'switch']]) eq(top(q), id, `“${q}” still finds ${id} first`);
// A short word that's one letter off isn't a typo: these opened "Show your real pet" and "Match timer".
for (const q of ['slow', 'lost', 'test', 'sick', 'size', 'math']) eq(searchTopics(mine, q).map((t) => t.id), [], `“${q}” doesn't find something random`);
ok(top('lablog') === top('lab log') && top('lablog'), 'lablog is lab log');
ok(searchTopics(mine, 'taks').length > 0, 'two letters swapped still finds something');
ok(!searchTopics(mine, 'chat').some((t) => t.id === 'offline' || t.id === 'kudos'), 'a topic that only mentions the word stays out when others are about it');

// ---------- the Help window itself ----------
const win = readFileSync(new URL('../src/components/Help.jsx', import.meta.url), 'utf8') + readFileSync(new URL('../src/help/Help4.jsx', import.meta.url), 'utf8') + readFileSync(new URL('../src/help/pages.jsx', import.meta.url), 'utf8');
ok(/type="search"/.test(win), 'a search bar');
ok(/No help for/.test(win), 'and it says so when nothing matches');
ok(!/<details open>/.test(readFileSync(new URL('../src/help/Help4.jsx', import.meta.url), 'utf8')), 'Team management starts folded');
ok(win.indexOf('<UpdateCheck />') < win.indexOf('<b>Request a feature</b>'), 'before 4.0: Check for updates is where it was');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
