// How pages behave on every screen (the Dec 23 iPhone list): nothing drags
// sideways, every page and tab opens at the top, the keyboard waits for a tap,
// no contact AutoFill on the team's own fields, the offline label, no frost
// while typing, and no text selection on game buttons. What can run without a
// browser is here; the rest is in scripts/check-pages.mjs and
// scripts/check-keyboard.mjs (browser checks, run by hand: see their headers).
// Run: node scripts/test-page-behavior.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checks } from './assert.mjs';

const { eq, ok, done } = checks();
const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const walk = (dir) =>
  readdirSync(join(root, dir)).flatMap((f) => {
    const p = `${dir}/${f}`;
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
const jsx = walk('src').filter((p) => /\.(jsx|js)$/.test(p));
const css = walk('src').filter((p) => p.endsWith('.css'));

// ---------- 1. nothing drags sideways ----------
const styles = read('src/styles.css');
// Rules (selector → body) from a CSS file.
const rules = (text) => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const dateRule = rules(styles).find((r) => /input\[type='date'\]/.test(r.sel) && /input\[type='time'\]/.test(r.sel) && /input\[type='datetime-local'\]/.test(r.sel));
ok(!!dateRule, 'styles.css: one rule for every date and time box');
for (const decl of ['min-width: 0', 'max-width: 100%', '-webkit-appearance: none', 'appearance: none'])
  ok(!!dateRule && dateRule.body.includes(decl), `date and time boxes: ${decl} (iOS sizes them to their own text and won't shrink them)`);
const lock = rules(styles).find((r) => /overflow-x: hidden/.test(r.body) && /\.app-scroll\b/.test(r.sel));
ok(!!lock, 'styles.css: pages and pop-ups scroll up and down only (overflow-x: hidden)');
for (const box of ['.app-scroll', '.panel-backdrop.center > .dialog', '.sheet', '.panel-scroll', '.arc-sheet', '.dg-side'])
  ok(!!lock && lock.sel.split(',').map((x) => x.trim()).some((x) => x === box || x.startsWith(`${box}:not(`)), `locked to up and down: ${box}`);
ok(/export function installNoSideways\(/.test(read('src/keyboard.js')) && /installNoSideways\(\)/.test(read('src/main.jsx')), 'keyboard.js puts back a page iOS slid sideways to show a box (installNoSideways)');

// ---------- 2. every page and tab opens at the top ----------
const { tabScrollTarget } = await import('../src/openAtTop.js');
// A tab row at the top of the page (most of them): back to the very top.
eq(tabScrollTarget({ scrollTop: 900, natural: 60, viewHeight: 700 }), 0, 'a tab row near the top: the new tab opens at the top');
// A pinned (sticky) tab row partway down (Scout's phases): the row lands at
// the top with the new tab right under it, not the page's top.
eq(tabScrollTarget({ scrollTop: 900, natural: 508, viewHeight: 487, sticky: true }), 508, 'a pinned tab row scrolled past: it lands at the top, its tab right under it');
eq(tabScrollTarget({ scrollTop: 300, natural: 508, viewHeight: 487, sticky: true }), 300, 'a pinned tab row not reached yet: nothing moves');
eq(tabScrollTarget({ scrollTop: 900, natural: 40, viewHeight: 700, sticky: true }), 0, 'a pinned tab row near the page top: the page top, heading and all');
// A tab row further down a long page, scrolled past it: the row comes up to the top, not the page's top.
eq(tabScrollTarget({ scrollTop: 1500, natural: 1200, viewHeight: 700 }), 1192, 'a tab row lower on the page, scrolled past: it comes to the top');
// …and when the row and what's under it are already on screen, nothing moves.
eq(tabScrollTarget({ scrollTop: 300, natural: 1200, viewHeight: 700 }), 300, 'a tab row lower on the page, on screen: nothing moves');
eq(tabScrollTarget({ scrollTop: 0, natural: 60, viewHeight: 700 }), 0, 'already at the top: stays');

const ws = read('src/components/Workspace.jsx');
ok(/shownView\.current = view;\s*\n\s*\/\/[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*if \(scrollRef\.current\) scrollRef\.current\.scrollTop = 0;/.test(ws), 'Workspace: a new page starts at the top of the shared scroll box');
const main = read('src/main.jsx');
ok(/installOpenAtTop\(\)/.test(main), 'main.jsx installs the tab rule (openAtTop.js)');
const dg = read('src/components/ElectricalEditor.jsx');
ok(/sideRef\.current\.scrollTop = 0/.test(dg) && /<aside className="dg-side" ref=\{sideRef\}/.test(dg), 'Electrical diagram: the panel under the drawing opens at its top');

// ---------- 4. no contact AutoFill on the team's own fields ----------
// Every box gets autocomplete="off" unless it says what it's for (a
// person's own sign-in: username, current-password, new-password, name).
// Safari's contact AutoFill also goes by the words around a box ("name"),
// and ignores "off" there, so boxes for things (a battery, a tournament, a
// channel) don't say "name" in their label, placeholder or id.
const { quietAutofill } = await import('../src/autofill.js');
const fake = (tag, attrs = {}) => ({ tagName: tag, attrs: { ...attrs }, hasAttribute(k) { return k in this.attrs; }, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = String(v); } });
const plain = fake('INPUT', { type: 'text' });
quietAutofill(plain);
eq(plain.attrs.autocomplete, 'off', 'a box that says nothing: autocomplete off');
const pw = fake('INPUT', { type: 'password', autocomplete: 'current-password' });
quietAutofill(pw);
eq(pw.attrs.autocomplete, 'current-password', 'signing in: the password keeps current-password');
const user = fake('INPUT', { autocomplete: 'username' });
quietAutofill(user);
eq(user.attrs.autocomplete, 'username', 'signing in: the name keeps username');
const ta = fake('TEXTAREA');
quietAutofill(ta);
eq(ta.attrs.autocomplete, 'off', 'a text area: autocomplete off');
const num = fake('INPUT', { type: 'number' });
quietAutofill(num);
eq(num.attrs.autocomplete, 'off', 'a number box (interview minutes): autocomplete off');
ok(/installNoAutofill\(\)/.test(main), 'main.jsx turns AutoFill off on every box as it appears (autofill.js)');
// Only ids and labels changed for AutoFill: the classes the styles use stay.
const shellCss = read('src/shell.css');
for (const [f, cls] of [['ChannelRequests.jsx', 'cr-name'], ['Competitions.jsx', 'cm-name']])
  ok(read(`src/components/${f}`).includes(`className="${cls}"`) && shellCss.includes(`.${cls}`), `${f}: still uses its styled class .${cls}`);
// Each box has its own id, so each label points to its own box.
{
  const team = read('src/components/TeamView.jsx');
  // (Field4's id is which box its label points to, not an id of its own.)
  const ids = [...team.replace(/<Field4 [^>]*>/g, '').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const fields = [...team.matchAll(/<Field4 [^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  eq(fields.filter((x) => !ids.includes(x)), [], 'the person dialog (4.0): each label points to a box that’s there');
  eq(ids.filter((x, i) => ids.indexOf(x) !== i), [], 'the person dialog: no two boxes share an id');
  ok(/htmlFor="p-role"[\s\S]{0,80}Role/.test(team) && !/p-role[^"]*name|name[^"]*p-role/.test(team), 'the person dialog: Role has its own label and id (no "name" in it)');
}
const WORDS = [
  ['src/components/Batteries.jsx', '<span>Number or name</span>', 'Add a battery'],
  ['src/components/Market.jsx', '<label className="field-label">Name</label>', 'Market: New tournament, a perk'],
  ['src/components/chat/Tourney.jsx', '<span className="small">Name</span>', 'Start a tournament'],
  ['src/components/ResourcesView.jsx', 'aria-label="Name"', 'Add a link'],
  ['src/components/ElectricalEditor.jsx', 'placeholder="Name"', 'a part on the diagram'],
  ['src/components/WishlistView.jsx', 'aria-label="Name"', 'Add a wish'],
  ['src/components/PetPark.jsx', 'placeholder="Name"', 'a pet event tier'],
  ['src/components/PetPark.jsx', 'name`}', 'a pet event tier'],
];
for (const [file, text, where] of WORDS) ok(!read(file).includes(text), `${where}: the box doesn't say "name" (Safari offers contacts for it)`);
const nameIds = jsx.flatMap((f) => [...read(f).matchAll(/\bid="([\w-]*name[\w-]*)"/g)].map((m) => `${f}: ${m[1]}`));
eq(nameIds, [], 'no box id has "name" in it');

// ---------- 6. Offline: a small label beside the page title ----------
// No floating pills (the phone's covered the Lab log's Export button). The
// label waits a few seconds (connection.js, tested in test-offline.mjs),
// and tapping it says what's waiting to save.
ok(!/ConnectionPill\b(?! from)/.test(read('src/components/Workspace.jsx').replace(/import[^\n]*\n/g, '')) && !/<ConnectionPill/.test(read('src/components/shell/Sidebar.jsx')), 'no floating Offline / Back online pill (phone header, sidebar)');
const ws2 = read('src/components/Workspace.jsx');
ok(/<\/h1>\s*<OfflineTag \/>/.test(ws2), 'phone: the Offline label sits right after the page title');
ok(/<OfflineTitleTag\b/.test(read('src/components/shell/Sidebar.jsx')), 'iPad and computer: the label goes beside the page title (or stays in the sidebar on a page without one)');
// It's drawn by React as part of each page's title (PageTitle). Put inside a
// title from outside (a portal), it was wiped out when the title's words
// changed (Roster to Robot), and going back online then took the app down.
ok(!/createPortal/.test(read('src/components/shell/ConnectionPill.jsx')), 'the label is never put inside a title from outside (a portal)');
for (const f of ['Workspace.jsx', 'PartsView.jsx', 'ChecklistsView.jsx', 'MilestonesView.jsx', 'lablog/LabLogPage.jsx', 'Market.jsx', 'scout/Scout2.jsx', 'arcade/ArcadePage.jsx', 'Judging.jsx', 'Outreach.jsx', 'WishlistView.jsx', 'RunsView.jsx', 'ResourcesView.jsx', 'Shifts.jsx', 'learn/Learn.jsx'])
  ok(/<PageTitle[ >]/.test(read(`src/components/${f}`)) && !/<h1>[^<{]+<\/h1>/.test(read(`src/components/${f}`).replace(/<h1 id=[^\n]*/g, '')), `${f}: its page title is a PageTitle (with the label)`);
const tagSrc = read('src/components/shell/ConnectionPill.jsx');
ok(/aria-expanded/.test(tagSrc) && /syncParts\(/.test(tagSrc) && /status !== 'offline'/.test(tagSrc), 'the label: only while offline, and a tap shows what is waiting');

// ---------- 7. no frost while typing ----------
ok(/html\.kb-open:is\(\[data-deco='medium'\], \[data-deco='full'\]\) \.app-scroll \{ background-image: none; \}/.test(read('src/components/winter/winter.css')), 'winter: the page\u2019s frost hides while the keyboard is up');

// ---------- 8. no text selection in games ----------
// Holding a game button (Rally's Gas, Tetris's arrows) brought up iOS's
// magnifier, and Tetris's screen highlighted "Marathon". Whole game screens
// don't select text or show the long-press menu (boxes to type in still
// do), and a hold button's touch can't start iOS's long-press at all.
const allCss = css.map(read).join('\n');
const SCREENS = ['.fun-dialog', '.fun-backdrop', '.pg-dialog', '.arc-game'];
const noSel = rules(allCss).find((r) => SCREENS.every((x) => r.sel.includes(x)) && /-webkit-user-select: none/.test(r.body) && /-webkit-touch-callout: none/.test(r.body));
ok(!!noSel, 'game screens (Tetris and Minesweeper, the pet games, the Arcade game screen): no text selection, no long-press menu');
const typeBack = rules(allCss).find((r) => SCREENS.every((x) => r.sel.includes(x)) && /:is\(input, textarea/.test(r.sel) && /user-select: text/.test(r.body));
ok(!!typeBack, 'boxes to type in on those screens still select text');
const { holdTouch } = await import('../src/gameHold.js');
const touch = (hold) => {
  let stopped = false;
  holdTouch({ target: { closest: (sel) => (hold && sel === '[data-hold]' ? {} : null) }, preventDefault: () => (stopped = true) });
  return stopped;
};
eq(touch(true), true, 'a hold button: its touch starts no long-press (magnifier, menu)');
eq(touch(false), false, 'anything else: touches as usual (taps, scrolling)');
ok(!/installGameHold|addEventListener\('touchstart'/.test(main) && !/document\.addEventListener/.test(read('src/gameHold.js')), 'no page-wide touch listener (it made every scroll wait on it)');
const holds = [['src/components/petgames/RallyGame.jsx', 'Rally: Gas and Brake'], ['src/components/games/TetrisPlay.jsx', 'Tetris: the arrows, turn and drop']];
for (const [f, what] of holds) ok(/'data-hold': '',[^\n]*\n\s*ref: holdButton,/.test(read(f)), `${what} are hold buttons (data-hold, with the touch guard on each)`);
const { holdButton } = await import('../src/gameHold.js');
{
  const added = [];
  const el = { addEventListener: (t, f, o) => added.push([t, f, o]), removeEventListener: (t, f) => added.splice(added.findIndex((a) => a[0] === t && a[1] === f), 1) };
  const undo = holdButton(el);
  eq(added.length === 1 && added[0][0] === 'touchstart' && added[0][1] === holdTouch && added[0][2]?.passive === false, true, 'a hold button gets its own non-passive touch guard');
  undo();
  eq(added.length, 0, 'and loses it when it goes');
}

// Pages don't drag sideways, so nothing may be wider than the screen: card
// grids shrink their columns to fit a 320 px phone (Checklists' menu button
// was cut off).
{
  const all = ['src/styles.css', 'src/shell.css'].map(read).join('\n');
  const wide = [...all.matchAll(/repeat\(auto-fi(?:ll|t), minmax\((\d+)px, 1fr\)\)/g)].filter((m) => +m[1] > 250).map((m) => m[0]);
  eq(wide, [], 'card grids: no column wider than a 320 px phone’s page');
}

// ---------- 3. the keyboard waits for a tap ----------
// A box takes focus on its own (and on a phone or iPad brings the keyboard
// up) only where the tap that showed it was a tap to type. Everywhere else
// it's autoFocus={!isTouch}: a computer still gets the cursor in the box.
// Each kept one, and why (a marker from the lines just before it):
const KEEP = [
  ['src/components/Requests.jsx', 'placeholder="Reply…"', 'Reply was tapped: a box to type the reply'],
  ['src/components/QuickLog.jsx', 'placeholder="Find a task"', 'Pick a task was tapped: a search box'],
  ['src/components/lablog/LabLogPage.jsx', 'label="Save"', 'Edit on a comment was tapped: the comment to change'],
  ['src/components/LabLog.jsx', 'What was it? (a few words)', '"Something else" was tapped: a few words to say what'],
  ['src/components/Workspace.jsx', 'The person tapped search to type', 'Search was tapped'],
  ['src/components/chat/Panels.jsx', 'placeholder="Search for words"', 'Search was tapped'],
  ['src/components/Gate.jsx', 'placeholder="Your full name"', 'Signing in: the screen is just this one box'],
  ['src/components/Gate.jsx', 'placeholder="Team code"', 'Signing in: the screen is just this one box'],
  ['src/components/Gate.jsx', "placeholder={creating ? 'New password' : 'Password'}", 'Signing in: the password after the name'],
];
const autoFocusBad = [];
const kept = new Set();
for (const file of jsx) {
  const lines = read(file).split('\n');
  lines.forEach((line, i) => {
    // The attribute in JSX (not a prop being read or passed on: autoFocus={autoFocus}).
    const m = /(?:^|\s)autoFocus(=\{((?:[^{}]|\{[^}]*\})*)\})?(?=\s|\/?>|$)/.exec(line);
    if (!m || /^\s*\/\//.test(line) || /\bfunction\b/.test(line) || /autoFocus = /.test(line) || m[2] === 'autoFocus') return;
    if (m[2] && /!isTouch\b/.test(m[2]) && !/\|\|/.test(m[2])) return;
    const near = lines.slice(Math.max(0, i - 12), i + 1).join('\n');
    const k = KEEP.find(([f, marker]) => f === file && near.includes(marker));
    if (k) return kept.add(k);
    // A button (no keyboard) is fine, and so are the two boxes that already
    // keep the keyboard down on touch screens themselves.
    const tag = lines.slice(Math.max(0, i - 40), i + 1).reverse().map((l) => /<(\w+)/.exec(l)?.[1]).find(Boolean);
    if (tag === 'button' || tag === 'NameInput' || tag === 'Composer') return;
    autoFocusBad.push(`${file}:${i + 1}`);
  });
}
eq(autoFocusBad, [], 'no box takes focus on open on a phone or iPad (autoFocus={!isTouch}), except the kept ones');
eq(kept.size, KEEP.length, 'every kept one is still there (else take it off the list)');
// Focus set from code on open: the same rule.
ok(/if \(!match && !isTouch\) num\.current\?\.focus\(\)/.test(read('src/components/shell/PitScreen.jsx')), 'Pit screen: a new match form leaves the keyboard down on a phone');
ok(/if \(!isTouch\) setTimeout\(\(\) => teamBox\.current\?\.focus/.test(read('src/components/scout/EntryForm.jsx')), 'Scouting: after Save, the keyboard stays down on a phone');
// The Arcade's Type race and Hangman: the game screen takes focus once when
// it opens. It ran again on every redraw (the Arcade hands it a new onBack
// each time), pulling focus out of the typing box and closing the keyboard mid-word.
const ag = read('src/components/arcade/ArcadeGame.jsx');
ok(!/\}, \[onBack\]\);/.test(ag) && /const backRef = useRef\(onBack\);/.test(ag), 'Arcade game screen: takes focus once, not again on every redraw');

done();
