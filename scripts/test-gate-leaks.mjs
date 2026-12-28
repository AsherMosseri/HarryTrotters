// 4.0 leaks the audit found (G1, G3, G4), through the shared pieces the app uses:
// - chat cards and posts that came with 4.0 are hidden without it (shared/v4.js v4Message),
//   but a jackpot card about the viewer still shows
// - typing a 4.0 command without 4.0 says "Coming soon." like the server (commandRules blocked, cfg.soon)
// - What's new: a seen version past everything visible counts as the newest visible (versionGate seenFor)
// Run: node scripts/test-gate-leaks.mjs
import { SOON, V4_COMMANDS, v4Message } from '../functions/shared/v4.js';
import { blocked } from '../functions/shared/commandRules.js';
import { commandCfgFor, makeControls } from '../src/controls.js';
import { CHANGELOG } from '../src/changelog.js';
import { newSince, seenFor, topVersion } from '../src/versionGate.js';
import { feedbackFields, feedbackWords, newRequestTitle, requestNews } from '../functions/shared/feedback.js';
import { coinPillOn } from '../src/v4ui.js';
import { activeLook, pickerDue, seasonClaim, seasonReactions } from '../functions/shared/winter.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ME = 'Mia Chen';
const OWNER = 'Asher Mosseri';

// Chat.
eq(v4Message({ id: 'a', cmd: { name: 'checkers', status: 'open' }, by: OWNER }, ME), true, 'a board game card the owner started: hidden');
eq(v4Message({ id: 'a', cmd: { name: 'empire', status: 'open' }, by: OWNER }, ME), true, 'a Parts Empire card: hidden');
eq(v4Message({ id: 'a', cmd: { name: 'tourney', status: 'signup' }, by: OWNER }, ME), true, 'a tournament card: hidden');
eq(v4Message({ id: 'x', text: '🏆 Asher won Snake!', four: true, by: 'Trotbot' }, ME), true, 'a tournament result post: hidden');
eq(v4Message({ id: 'bigwin-m1', text: '💰 Asher just won big', by: 'Trotbot' }, ME), true, 'a big-win post: hidden');
eq(v4Message({ id: 'j1', cmd: { name: 'jackpot' }, by: OWNER, mentions: [] }, ME), true, 'someone else’s jackpot card: hidden');
eq(v4Message({ id: 'j2', cmd: { name: 'jackpot' }, by: ME, mentions: [] }, ME), false, 'my own jackpot tickets’ card: shows');
eq(v4Message({ id: 'j3', cmd: { name: 'jackpot', draw: {} }, by: 'Trotbot', mentions: [ME] }, ME), false, 'a jackpot draw I won: shows');
eq(v4Message({ id: 'c', cmd: { name: 'chess', status: 'open' }, by: OWNER }, ME), false, 'chess (from before 4.0): shows');
eq(v4Message({ id: 'r', cmd: { name: 'rps' }, by: ME }, ME), false, 'other games: show');
eq(v4Message({ id: 't', text: 'hi', by: ME }, ME), false, 'a plain message: shows');

// Commands.
const member = makeControls({}, false, [], false);
const owner = makeControls({}, false, [], true);
const cfgM = commandCfgFor({}, member);
for (const n of ['checkers', 'empire', 'tournament', 'jackpot']) eq(blocked(n, 'arcade', 'arcade', cfgM)?.title, SOON, `/${n} without 4.0: “Coming soon.”`);
eq(V4_COMMANDS.every((n) => (cfgM.off || []).includes(n)), true, 'still hidden from the / menu');
eq(blocked('slots', 'casino', 'arcade', cfgM), null, '/slots works as before');
const cfgO = commandCfgFor({ off: ['checkers'] }, owner);
eq(blocked('checkers', 'arcade', 'arcade', cfgO)?.title, '/checkers is turned off', 'with 4.0, a command turned off still says so');
eq(blocked('reversi', 'arcade', 'arcade', cfgO), null, 'with 4.0, the others work');

// What's new.
const top = topVersion(CHANGELOG, false);
eq(seenFor('3.15.0', '3.12.0'), '3.12.0', 'seen 3.15 while public, newest visible 3.12: counts as 3.12');
eq(seenFor('3.10.0', '3.12.0'), '3.10.0', 'seen something older: as it was');
eq(seenFor(null, '3.12.0'), null, 'nothing seen: as it was');
eq(seenFor('4.0.0', '4.0.0'), '4.0.0', 'with 4.0: as it was');
eq(newSince([{ version: '3.16.0' }, { version: '3.12.0' }], seenFor('3.15.0', '3.16.0')).map((v) => v.version), ['3.16.0'], 'a later public release shows for someone who saw 3.15');
eq(newSince(CHANGELOG, seenFor('3.15.0', top), false), [], 'nothing new when the newest visible was seen');

// Help never names owner-only tools (Controls, the "(Asher only)" tips), for anyone.
{
  const { readFileSync } = await import('node:fs');
  const help = readFileSync(new URL('../src/components/Help.jsx', import.meta.url), 'utf8');
  // Only the text people read: string and template literals.
  const text = [...help.matchAll(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g)].map((m) => m[0]).join('\n');
  eq(/\bControls\b/.test(text), false, 'Help: no mention of Controls');
  eq(/\bonly\)/.test(text), false, 'Help: no "(Asher only)" tips');
  eq(/Shutdown|Usage page|Barely used|Launch 4\.0/.test(text), false, 'Help: no other owner pages');
}

// UI batch 2 stays behind 4.0: without it, the words, the coin pill and the
// screens are the 3.12 ones.
eq(feedbackWords(false), { ...feedbackWords(false), title: 'Feature requests', menu: 'Request a feature', open: 'Open in Feature requests', sent: 'Your idea' }, 'Feedback without 4.0: still Feature requests');
eq(feedbackWords(false).sentBy('Mia'), 'Mia requested a feature', 'the owner’s note without 4.0: as before');
eq(
  ['planned', 'working', 'done', 'declined'].map((x) => requestNews(x, false)),
  ['Your idea is planned', 'Your idea is being worked on', 'Your idea was added', 'Your idea is on hold for now'],
  'status notes without 4.0: as before',
);
eq(newRequestTitle('Mia', { type: 'bug' }, false), 'Mia requested a feature', 'a new request without 4.0: no Bug wording');
eq(feedbackWords(true).title, 'Feedback', 'with 4.0: Feedback');
eq(feedbackFields({ type: 'idea', tags: [] }).shot, undefined, 'an idea never keeps a screenshot');
for (const view of ['today', 'tasks', 'shifts', 'chat', 'market', 'you'])
  eq(coinPillOn({ four: false, view }), true, `coin pill without 4.0 on ${view}: shows as before`);
eq(['today', 'tasks', 'shifts', 'market'].map((view) => coinPillOn({ four: true, view })), [true, false, false, true], 'with 4.0: only on Today and Market (and You)');
{
  const { readFileSync } = await import('node:fs');
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const req = src('components/Requests.jsx');
  eq(/export function RequestsDialog\(props\) \{\s*const four = useV4\(\);\s*return four \? <FeedbackDialog/.test(req), true, 'Requests: Feedback only with 4.0, the old dialog otherwise');
  const shifts = src('components/Shifts.jsx');
  eq(/if \(four\)\s*return \(\s*<ShiftsFour/.test(shifts), true, 'Shifts: the new layout only with 4.0');
  eq(/const four = useV4\(\);/.test(shifts.slice(shifts.indexOf('export default function ShiftsView'))), true, 'Shifts: four comes from the 4.0 gate');
  const today = src('components/shell/Today.jsx');
  eq(/if \(four\)[\s\S]{0,80}<TodayV4/.test(today), true, 'Today: the tiles (TodayV4) only with 4.0');
  const ws = src('components/Workspace.jsx');
  eq(/four && \(\s*<div className="tk-qa-bar">/.test(ws), true, 'Tasks: the quick add bar only with 4.0');
  eq(/const headCoins = coinPillOn\(\{ four, view \}\)/.test(ws), true, 'the header coin pill goes through coinPillOn');
  eq(/\{four \? feedbackWords\(four\)|feedbackWords\(four\)\.menu/.test(ws), true, 'the Me menu says Feedback only with 4.0');
  const ci = src('components/Checkin.jsx');
  eq((shifts.match(/<CheckinCard[\s\S]*?\/>/g) || []).filter((m) => /\bcompact\b/.test(m)).length, 1, 'the compact check-in line is only in the 4.0 Shifts');
  eq(/compact = false/.test(ci), true, 'the check-in card is full size by default');
}

// Winter (4.0): nothing of it without 4.0, and nothing outside the season.
{
  const dec = '2026-12-14';
  eq(activeLook({ four: false, themesOn: true, day: dec, palette: '', choice: null }), null, 'winter: no look without 4.0 (default theme, in season)');
  eq(activeLook({ four: false, themesOn: true, day: dec, palette: '', choice: { look: 'hanukkah', level: 'full', season: '2026' } }), null, 'winter: a saved pick does nothing without 4.0');
  eq(activeLook({ four: true, themesOn: true, day: '2027-03-01', palette: '', choice: { look: 'hanukkah', level: 'full', season: '2026' } }), null, 'winter: March 1, back to the normal theme');
  eq(activeLook({ four: true, themesOn: false, day: dec, palette: '', choice: null }), null, 'winter: themes off (Controls), no look');
  eq(pickerDue({ four: false, themesOn: true, day: dec, record: null }), false, 'Pick your look: never without 4.0');
  eq(seasonReactions({ four: false, day: dec }), [], 'winter reactions: none without 4.0');
  eq(seasonReactions({ four: true, day: '2027-03-01' }), [], 'winter reactions: none after the season');
  eq(!!seasonClaim({ four: false, teamDay: dec, gear: 'knit-hat', doc: null, person: 'p', now: 1 }).error, true, 'winter gear: no claim without 4.0');
  const { readFileSync } = await import('node:fs');
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const ws = src('components/Workspace.jsx');
  eq(/useWinterState\(\{ four, /.test(ws), true, 'winter: the look comes from the 4.0 gate (useWinterState four)');
  eq(/return four \? meList4\(/.test(ws), true, 'You: the new sheet only with 4.0');
  eq(/<MoreSheet[\s\S]{0,240}four=\{four\}/.test(ws), true, 'More: the grouped list only with 4.0');
  eq(/if \(four\) return <MoreList4/.test(src('components/PhoneChrome.jsx')), true, 'More: MoreSheet draws the grouped list only for four');
  eq(/const winterOpen = winter\.four && winter\.season;/.test(src('components/PetFamily.jsx')), true, 'Style: winter gear you don’t have shows only with 4.0 in season');
  eq(/if \(!winter\.four \|\| !winter\.season\) return null;/.test(src('components/PetFamily.jsx')), true, 'Market: the winter gear shelf only with 4.0 in season');
  eq(/const snowy = winter\.on;/.test(src('components/city/PetCity.jsx')), true, 'Pet City: snow only with a seasonal look on (4.0)');
  eq(/seasonReactions\(\{ four, day: winter\.day \}\)/.test(src('components/chat/Message.jsx')), true, 'chat: winter reactions through the 4.0 gate');
  const nonFour = src('components/shell/Today.jsx');
  eq(/useWinter|SeasonScene/.test(nonFour), false, 'Today without 4.0: no winter scene');
}

// Cat gear (4.0): no shelf, no locked tiles in Style and no sale without it.
{
  const { readFileSync } = await import('node:fs');
  const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const pf = src('src/components/PetFamily.jsx');
  eq(/function CatGearSection[\s\S]{0,200}const four = useV4\(\);[\s\S]{0,80}if \(!four\) return null;/.test(pf), true, 'Market: the cat gear shelf only with 4.0');
  eq(/const shopOpen = useV4\(\);/.test(pf) && /SHOP_GEAR\.filter\(\(g\) => g\.slot === slot\.id && \(earned\.has\(g\.id\) \|\| shopOpen\)\)/.test(pf), true, 'Style: cat gear you don’t have shows only with 4.0');
  const { buyCheck } = await import('../functions/shared/market.js');
  eq(buyCheck('gear:bell-collar', { me: ME, balance: 1000, now: 1, v4: false }).error, SOON, 'cat gear: “Coming soon.” without 4.0');
  eq(/const v4 = await v4For\(me\);[\s\S]{0,3000}v4,\n\s+unlocks: unlocks\?\.data \|\| null,/.test(src('functions/market.js')), true, 'server: the cat gear sale is told the buyer’s 4.0');
}

// The Cat Cup (4.0): its card, its match cards and its result are hidden
// without 4.0; no Cat Cup in the form, no sign-up on the server.
{
  const { readFileSync } = await import('node:fs');
  const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  eq(v4Message({ id: 'c', cmd: { name: 'tourney', status: 'signup', game: { game: 'battle', cats: true } }, by: OWNER }, ME), true, 'a Cat Cup card: hidden');
  eq(v4Message({ id: 'm', cmd: { name: 'battle', status: 'playing', game: { tourney: { id: 'c' } } }, by: 'Trotbot', four: true }, ME), true, 'a Cat Cup match card: hidden');
  eq(v4Message({ id: 'r', text: '🏆 Ava’s Mochi won Cat Cup! +40 XP.', by: 'Trotbot', four: true }, ME), true, 'the Cat Cup result line: hidden');
  const tj = src('src/components/chat/Tourney.jsx');
  eq(/const cupOk = four && isOn\(BATTLES\);/.test(tj) && /\{cupOk && <option value=\{CAT_CUP\}>/.test(tj), true, 'form: the Cat Cup choice only with 4.0 (and battles on)');
  eq(/if \(cup && !four\)\s*return \(/.test(tj), true, 'card: a Cat Cup card says Coming soon without 4.0');
  const msg = src('src/components/chat/Message.jsx');
  eq(/export function messageShows[^{]*\{[\s\S]{0,160}if \(!four && v4Message\(m, me\)\) return false;\s*if \(m\.cmd\?\.name === 'battle'\)/.test(msg), true, 'chat: the 4.0 check comes before the pet battle one (a Cat Cup match is a battle card)');
  const cv = src('src/components/ChatView.jsx');
  eq(/const pins = useMemo\(\(\) => allPins\.filter\(\(m\) => messageShows\(m, feat, four, actor\.name\)\)/.test(cv) && /shows=\{\(m\) => messageShows\(m, feat, four, actor\.name\)\}/.test(cv), true, 'chat: the pinned bar and Pinned panel hide 4.0 cards too');
  const ix = src('functions/index.js');
  eq(/\(op === 'create' \|\| op === 'join'\) && !\(await v4For\(me\)\)\) return note\(SOON\)/.test(ix), true, 'server: no making or joining a tournament (the Cat Cup too) without 4.0');
  eq(/tourney\.isCup\(t\) \? tourney\.matchCard[\s\S]{0,2500}four: true,/.test(ix), true, 'server: Cat Cup match cards are 4.0 only');
}

// 4.0's first-open flow: without 4.0 none of its cards come up, and Welcome
// is the old card (with its own notifications button).
{
  const { readFileSync } = await import('node:fs');
  const ws = readFileSync(new URL('../src/components/Workspace.jsx', import.meta.url), 'utf8');
  const F = await import('../src/firstOpen.js');
  eq(F.inFlow({ four: false, rec: null, newHere: true, upgrading: true }), false, 'first-open flow: not without 4.0');
  eq(Object.values(F.flowDue({ flow: false, rec: {}, newHere: true, upgrading: true, lookDue: true, push: 'off', locOn: true, locPerm: 'prompt', offer: true })).some(Boolean), false, 'first-open flow: no step wants to show without it');
  eq(/const flow = inFlow\(\{ four, /.test(ws), true, 'Workspace: the flow is tied to 4.0');
  eq(/hello: due\.hello && /.test(ws) && /notify: due\.notify && /.test(ws) && /locate: due\.locate && /.test(ws), true, 'Workspace: 4.0 is here, notifications and location cards only from the flow');
  eq(/const flowId = !flow \? null/.test(ws), true, 'Workspace: no "Step N of M" outside the flow');
}

// The Arcade (4.0): without it #arcade stays exactly as it is.
{
  const { readFileSync } = await import('node:fs');
  const A = await import('../functions/shared/arcadeHome.js');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const ws = read('src/components/Workspace.jsx');
  const card = A.shareMessage({ card: { kind: 'result', game: 'slots', line: 'Asher won 240 on Slots' }, key: 'result-x', me: OWNER, at: 1 });
  eq(v4Message({ id: 'share-result-x-u1', ...card }, ME), true, 'a shared win: hidden without 4.0');
  eq(v4Message({ id: 'share-result-x-u1', ...card, four: false }, ME), true, 'hidden by its card too, whatever four says');
  eq(['games', 'chat:arcade', 'view:games', 'arcade:lounge', 'arcade:play/chess'].map((t) => A.arcadeRoute(t, false)), [null, null, null, null, null], 'old links go where they always went without 4.0');
  eq(/const arcadeOn = four && /.test(ws), true, 'Workspace: the Arcade is on only with 4.0');
  eq(/const V4_TABS = \[[^\]]*'arcade'/.test(ws), true, 'Workspace: the Arcade tab is a 4.0 tab');
  eq(/const r = arcadeOn \? arcadeRoute\(target, true\) : null;/.test(ws), true, 'Workspace: links (notifications, games, #arcade) go to the Arcade only when it’s on');
  eq(/arcadeOn\s*\?\s*onOpenGames\(/.test(ws), true, 'Workspace: /games opens the Arcade only when it’s on');
  eq(/onArcade=\{arcadeOn \? openArcade : null\}/.test(ws), true, 'Workspace: chat hands commands to the Arcade only when it’s on');
  eq((ws.match(/arcade=\{arcadeOn \? \{/g) || []).length >= 2, true, 'Workspace: the Arcade row and sidebar entry only when it’s on');
  const composer = read('src/components/chat/Composer.jsx');
  eq(/const toArc = parsed && onArcade \? arcadeCommand\(/.test(composer), true, 'Composer: game commands post as before without the Arcade');
  const share = read('functions/arcadeShare.js');
  eq(/if \(!\(await v4For\(who\.me\)\)\) return note\(SOON\)/.test(share), true, 'server: sharing says Coming soon without 4.0');
}

// The Lab log page (4.0): without it #lab-log stays exactly as it is, and
// with the lab log off nobody but the owner sees the page.
{
  const { readFileSync } = await import('node:fs');
  const L = await import('../functions/shared/labPage.js');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const ws = read('src/components/Workspace.jsx');
  const logId = '2026-12-15_asher-mosseri';
  const comment = L.commentData({ logId, text: 'Nice work' }).data;
  eq(v4Message({ id: 'c1', by: OWNER, ...comment }, ME), true, 'a comment on a log: hidden without 4.0');
  const entry = { id: L.entryMsgId(logId), bot: true, labEntry: true, four: true, labLog: logId, text: '', reactions: {} };
  eq(v4Message(entry, ME), true, 'a log’s reactions message: hidden without 4.0');
  eq(['chat:lab-log', 'view:lablog', 'labpage:team', `labpage:log/${logId}`].map((t) => L.labRoute(t, false)), [null, null, null, null], 'old links go where they always went without the page');
  eq(/const labOn = four && /.test(ws), true, 'Workspace: the Lab log page is on only with 4.0');
  eq(/const V4_TABS = \[[^\]]*'lablog'/.test(ws), true, 'Workspace: Lab log is a 4.0 tab');
  eq(/\(id !== 'lablog' \|\| controls\.labLog !== 'off'\)/.test(ws), true, 'Workspace: lab log off: no Lab log tab (the owner’s controls are all on)');
  eq(/const r = labOn \? labRoute\(target, true\) : null;/.test(ws), true, 'Workspace: links go to the page only when it’s on');
  // The phone's list of chats, and the one beside a chat (ChatView): no #lab-log row only while its page is on.
  eq([/pages=\{\[arcadeOn && 'arcade', labOn && 'lab-log'\]/.test(ws), /labLog=\{labOn \? \{/.test(ws)], [true, true], 'Workspace: #lab-log leaves the list of chats only when its page is on');
  eq(/view === 'lablog' && labOn \?/.test(ws), true, 'Workspace: the page shows only when it’s on');
  eq(/const hiddenConv = \(key\) => [^;]*\(labOn && key === 'lab-log'\)/.test(ws), true, 'Workspace: #lab-log hides only when the page is on');
  const tools = read('functions/labLogTools.js');
  eq(/if \(!\(await v4For\(who\.me\)\)\) return note\(SOON\)/.test(tools), true, 'server: Lab log calls say Coming soon without 4.0');
  eq(/if \(!who\.owner && controls\.labLog === 'off'\) return note\(/.test(tools), true, 'server: lab log off: no Lab log calls (but the owner)');
  const idx = read('functions/index.js');
  eq(/for \(const n of notes\) if \(await v4For\(n\.to\)\) told\.push\(n\)/.test(idx), true, 'server: comment notifications only go to people with 4.0');
  const help = read('src/components/Help.jsx');
  eq(/\/\^Lab log page\/,/.test(help), true, 'Help: the Lab log page lines are 4.0 lines');
  eq(/controls\.labLog === 'off' && \/\^Lab log page\//.test(help), true, 'Help: lab log off: no Lab log page lines');
}

// Season Wrapped (4.0): nothing of it without 4.0, and nothing before it opens.
{
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const W = await import('../functions/shared/wrapped.js');
  const win = { sid: '2026', from: '2026-09-12', to: '2027-04-20' };
  eq(v4Message({ id: W.WRAPPED_POST('2026'), by: 'Trotbot', bot: true, four: true, cmd: { name: 'share', key: W.shareKey('2026'), ...W.newsCard(win) } }, ME), true, 'Wrapped: Trotbot’s post is hidden without 4.0');
  eq(v4Message({ id: W.shareMsgId('2026', 'asher-mosseri'), by: OWNER, four: true, cmd: { name: 'share', key: W.shareKey('2026'), kind: 'wrapped' } }, ME), true, 'Wrapped: someone’s card is hidden without 4.0');
  const hub = read('src/components/wrapped/WrappedHub.jsx');
  eq(/const can = four && !!store\.subscribeWrapped;/.test(hub), true, 'Wrapped: not even read without 4.0');
  eq(/const card = on && !watched \?/.test(hub), true, 'Wrapped: the Today card only while open, until watched');
  const ws = read('src/components/Workspace.jsx');
  eq(/wrapped=\{wrapped\.on \? \{ onOpen: wrapped\.show \} : null\}/.test(ws), true, 'Wrapped: the sidebar row only while open');
  eq(/extra=\{wrapped\.on \? \[\{ id: 'wrapped'/.test(ws), true, 'Wrapped: the More tile only while open');
  eq(/needs=\{\s*four\s*\?\s*\{\s*wrapped: wrapped\.card,/.test(ws), true, 'Wrapped: the Today card is one of 4.0’s Today cards');
  eq(/if \(target === 'wrapped'\) return wrappedShow\.current\(\);/.test(ws), true, 'Wrapped: a notification’s link opens the story (and says it isn’t open when it isn’t)');
  eq(/if \(!on\) return onToast\?\.\(/.test(hub), true, 'Wrapped: show() does nothing but a note when it isn’t open');
  const help = read('src/components/Help.jsx');
  eq(/Wrapped/.test(help), false, 'Wrapped: not in Help (the update log is the lead’s)');
  const fn = read('functions/wrapped.js');
  eq(/dms\/\$\{[^}]+\}\/messages/.test(fn.replace(/place\.col/g, '')), false, 'Wrapped: the server never reads DM messages for the numbers');
}

// Kudos (4.0): nothing of it without 4.0: not read, no button, no section, no Help line.
{
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const ws = read('src/components/Workspace.jsx');
  eq(/four && store\.subscribeKudos \?/.test(ws), true, 'Kudos: not even read without 4.0');
  eq(/const kudos = useMemo\(\s*\(\) =>\s*four\s*\?/.test(ws), true, 'Kudos: the profile’s button and section get nothing without 4.0');
  eq(/\{kudosTo && kudos && \(/.test(ws), true, 'Kudos: the dialog only with 4.0');
  eq(/kudosOpen\.current = \(\) => \{\s*if \(!four\) return;/.test(ws), true, 'Kudos: a kudos link does nothing without 4.0');
  const ui = read('src/components/Kudos.jsx');
  eq(/if \(!kudos\) return null;/.test(ui), true, 'Kudos: no section without it');
  eq(/if \(!kudos\?\.give \|\| name === actor\.name\) return null;/.test(ui), true, 'Kudos: no button without it (or on your own profile)');
  const help = read('src/components/Help.jsx');
  eq(/\/\^Kudos:\/,/.test(help), true, 'Kudos: the Help line is a 4.0 line');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
