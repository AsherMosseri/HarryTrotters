// Static checks for the app's shared look (fix batch B), no browser needed:
//   node scripts/test-shared-look.mjs
// The browser half (buttons centered, tabs equal, nothing under the tab bar
// or the scroll bar) is scripts/check-look.mjs.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let passes = 0;
let fails = 0;
const check = (ok, msg) => {
  if (ok) passes++;
  else fails++;
  console.log(ok ? 'PASS' : 'FAIL', msg);
};
// Every .css and .jsx/.js file under src (not the update log).
const walk = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((d) => {
    const f = `${dir}/${d.name}`;
    return d.isDirectory() ? walk(f) : /\.(css|jsx?|mjs)$/.test(d.name) ? [f] : [];
  });
const files = walk('src').filter((f) => !/src\/(changelog|updateNow)\.js$/.test(f));
const css = files.filter((f) => f.endsWith('.css')).map((f) => [f, read(f)]);
const code = files.filter((f) => !f.endsWith('.css')).map((f) => [f, read(f)]);

// ---------- 1. The header and status bar: the page's own top color ----------
const allCss = css.map(([, s]) => s).join('\n');
check(!/--band-live:\s*color-mix\([^;]*--sb1/.test(allCss), 'the top band is not a wash of the sidebar navy (it read as a muddy gray)');
const html = read('index.html');
const band = read('src/statusBand.js');
const key = /localStorage\.getItem\('(status-band\d*):/.exec(html)?.[1];
check(!!key && band.includes(`\`${key}:\${`), `index.html and statusBand.js read and save the same strip color (${key})`);
check(key !== 'status-band', 'the strip colors saved before (the gray) are not read again');
// A first visit (nothing saved): the color before the theme loads isn't pinned
// on the header, and the strip follows the theme where that's safe.
check(/if \(saved \|\| home\) root\.style\.setProperty\('--band'/.test(html) && /if \(!saved\) band\.setAttribute\('data-first', ''\)/.test(html), 'a first visit pins nothing on the header (its color is from before the theme), except a first Home Screen launch, which matches the strip');
check(/const first = !!band\?\.hasAttribute\('data-first'\)/.test(band) && /!homeScreen\) band\.style\.backgroundColor/.test(band), 'a first visit: the strip follows the theme, except in a Home Screen app');
check(/meta\?\.setAttribute\('content'/.test(band), 'the theme-color tag follows the header when the theme settles or light/dark changes');

// The room under an iPad's clock is for iPadOS 26's blur, so an older iPad doesn't leave it empty.
const topCss = read('src/styles.css').slice(0, 1800);
check(/display-mode: standalone\)[^{]*pointer: coarse\) \{\s*@supports \(anchor-name: --a\) \{\s*:root \{ --sat: calc\(env\(safe-area-inset-top\) \+ var\(--blur-room\)\); \}/.test(topCss) && /--blur-room: 32px;/.test(topCss), 'installed iPad: the clock and 32px for the blur, only where iPadOS blurs (26 and later)');

// ---------- 4. 4.0: no clock in the top bar; Cancel shift on the Shifts card ----------
// Without 4.0 (the team until launch) the clock and its pop-up stay as they were.
const ws = read('src/components/Workspace.jsx');
const shifts = read('src/components/Shifts.jsx');
check(/const shiftButton = four \? null : \(\n\s*<ShiftButton/.test(ws), 'the top bar\'s shift clock is only for people without 4.0');
check(/export function ShiftButton/.test(shifts) && /Cancel shift/.test(/export function ShiftButton[\s\S]*?\n\}\n/.exec(shifts)?.[0] || ''), 'the clock\'s pop-up still has Cancel shift (without 4.0)');
check(/if \(liveMyShift\.current\) return four \? setView\('shifts'\) : setShiftPanel\(true\);/.test(ws), 'starting while on a shift: 4.0 opens the card, otherwise the pop-up');
check(/endShift: \(\) => \(four \? endMyShift\(\) : \(setShiftPanel\(true\), 'panel'\)\)/.test(ws) && /how === 'panel'/.test(read('src/commands.js')), '/shift: 4.0 the lab log, otherwise the pop-up (as before)');
check(/if \(!liveLab\.current\.four && liveMyShift\.current\) setShiftPanel\(true\);/.test(ws), 'a shift notification: the pop-up without 4.0, the Shifts tab with it');
check(/onOpenShift=\{\(\) => \(four \? setView\('shifts'\) : setShiftPanel\(true\)\)\}/.test(ws), "Today's shift button: the pop-up without 4.0");
const help = read('src/components/Help.jsx');
check(/\[\/\^Clock in with Start shift at the top of the Shifts tab\/, 'Tap the clock next to the bell/.test(help) && /\/\^An auto shift \\\(from the lab check-in\\\) shows when it ends\//.test(help), "Help: the Shifts tab's card lines are 4.0's; without it they read as before");
check(/export const CANCEL_END = 2 \* MIN;/.test(shifts), 'End reads Cancel shift for the first 2 minutes');
const cancelFn = /const cancelMyShift = async \(\) => \{([\s\S]*?)\n  \};/.exec(ws)?.[1] || '';
const deleteFn = /const deleteMine = \(s\) =>([\s\S]*?)\n  const cancelMyShift/.exec(ws)?.[1] || '';
check(/deleteMine\(s\)/.test(cancelFn) && /store\.deleteShift\(s\.id\)/.test(deleteFn) && !/updateShift|setLabLog|endQuickVisit/.test(cancelFn), 'Cancel shift is the same delete the pop-up made: no log, no hours, no Quick visit');
// The rules can refuse it (a device clock far behind): no "Shift canceled" then.
check(/if \(!\(await deleteMine\(s\)\)\) return false;\n    setToast\(\{ text: 'Shift canceled' \}\);/.test(cancelFn), 'Shift canceled shows only once the delete went through');
const notGoingFn = /const notGoingMyShift = async \(\) => \{([\s\S]*?)\n  \};/.exec(ws)?.[1] || '';
check(/if \(!\(await deleteMine\(s\)\)\) return false;/.test(notGoingFn), 'Not going after all: only once the delete went through');
check(/onCancelMine=\{cancelMyShift\}/.test(ws) && /onNotGoingMine=\{notGoingMyShift\}/.test(ws), 'the Shifts card gets Cancel shift and Not going after all');
check(/<StayLater shift=\{mine\}/.test(shifts), 'an auto shift keeps Stay later (on the card now)');
check(/live=\{myShift \? \{ shifts: true \}/.test(ws), 'a running shift shows on the Shifts tab (a green dot)');

// ---------- 5. One button style: words and icon centered ----------
const styles = read('src/styles.css');
const btnRule = /\n\.btn \{([^}]*)\}/.exec(styles)?.[1] || '';
check(/justify-content: center/.test(btnRule) && /text-align: center/.test(btnRule), '.btn centers its words and icon (a stretched button kept them at the left)');
check(/\n\.chip \{[^}]*justify-content: center/.test(styles), '.chip centers its words too');

// ---------- 6. One tab style: full width, equal parts ----------
const shell = read('src/shell.css');
check(/:root :is\(\.seg, \.segmented\)\[role='tablist'\], :root \.seg-tabs \{[^}]*grid-auto-columns: minmax\(max-content, 1fr\)[^}]*width: 100%/.test(shell), 'every tab row shares one style: full width, equal parts');
// Each tab row is a .seg or .segmented with role=tablist, or a .seg-tabs toggle
// (so the shared style reaches it). Not tab rows: the Board's colored status
// chips on a phone (a scrolling filter, one per status) and the pet games'
// grid of game cards.
const NOT_TABS = /phone-status-chips|pg-game-groups/;
const looseTabs = code.flatMap(([f, s]) => [...s.matchAll(/<div className=\{?[`"']([^`"']*)[`"']\}? role="tablist"/g)].filter((m) => !/\b(seg|segmented)\b/.test(m[1]) && !NOT_TABS.test(m[1])).map((m) => `${f}: ${m[1]}`));
check(!looseTabs.length, `every role=tablist row is a .seg or .segmented${looseTabs.length ? ` (not: ${looseTabs.join(', ')})` : ''}`);
const wish = read('src/components/WishlistView.jsx');
check(/className="wish-search-row"/.test(wish) && /className="seg-tabs wish-layout"/.test(wish), 'Wishlist: Filter sits beside search; By category / List are shared-style tabs');
check(/tk-search-room/.test(ws), 'Tasks: the tab row keeps its width on Milestones (no search there)');

// ---------- 7. One coin picture: the gold J ----------
const icons = read('src/components/shell/icons.jsx');
check(!/M12\.3 7\.6c-\.4-\.7/.test(icons) && /if \(name === 'coin'\) return <Coin/.test(icons), 'Icon name="coin" is the gold J coin (the $ line icon is gone)');
check(!/cz-gold\)" \/>\s*<path\s+d="M11\.9 5\.6/.test(read('src/components/chat/casinoArt.jsx')) && /<Coin size=\{size\} className=\{`cz-coin-mark/.test(read('src/components/chat/casinoArt.jsx')), "the casino's coin after amounts is the gold J (it showed as a flat brown disc)");
// No gray coin emoji drawn as a coin in the app's own screens. Left: game
// icons (Coin flip), confetti, plain-text notes and history icons (text
// can't hold a picture), and the demo's copies of the server's messages.
const EMOJI_OK = /CatParty|demoStore\.js|coinStats\.js|CommandsPage\.jsx:.*coinflip|loanCommand\.js|requestCommand\.js|demoLoans\.js|\/\//;
const emoji = code.flatMap(([f, s]) => s.split('\n').map((l, i) => [`${f}:${i + 1}`, l])).filter(([where, l]) => l.includes('\u{1FA99}') && !EMOJI_OK.test(`${where}:${l}`));
check(!emoji.length, `no gray coin emoji left where a coin is drawn${emoji.length ? `: ${emoji.map(([w]) => w).join(', ')}` : ''}`);
check(/\.jcoin::before \{ content: 'J';/.test(styles), "the coin's J is drawn by CSS (not copied with a number)");
check(/vertical-align: calc\(0\.36em - var\(--jc\) \/ 2\)/.test(styles) && !/\.cz-coin-mark \{[^}]*vertical-align/.test(read('src/shell.css')), 'a coin in a line of words sits at the middle of its capitals, every size');

// ---------- 2. Frost: grown around the page's words (test-frost.mjs) ----------
const winter = read('src/components/winter/winter.css');
check(!/--ws-fern/.test(winter + read('src/components/winter/winter-assets.css')) && /html\.kb-open \.ws-frost \{ display: none; \}/.test(winter) && /\.ws-frost \{[^}]*pointer-events: none/.test(winter), 'the fern in the margin is gone; the frost takes no tap and steps aside while typing');
check(!/--ws-frost-(tr|bl)-(light|dark):/.test(read('src/components/winter/winter-assets.css')), 'the old corner frost images are gone');

// ---------- 3. The bottom bar ----------
check(!/--ws-drift-mask/.test(winter) && /\.bar-snow \{[^}]*top: -17px;[^}]*pointer-events: none/.test(winter), 'the snow on the bar takes no tap and reaches 16px over the page at most (test-bar-snow.mjs)');
check(/\.app\.arcade-mode \.bottom-nav \{[^}]*--nav-bg: #120f24/.test(read('src/components/arcade/arcade.css')), "the bar under the Arcade is the Arcade's dark");
check(/padding: 2px 4px max\(6px, calc\(env\(safe-area-inset-bottom\) - 10px\)\)/.test(shell), 'less empty room under the tab labels, still clear of the home indicator');

// ---------- 8. Labels in normal case ----------
const mfRule = /\.mf-field > span, \.mf-label \{([^}]*)\}/.exec(shell)?.[1] || '';
check(mfRule && !/uppercase/.test(mfRule), 'form labels (Add a battery, Pit scouting, Scout) are in normal case');
check(/\n\.t4-tile \.tt-label \{/.test(shell) && !/\n\.tt-label \{[^}]*uppercase/.test(shell), "Today's caps tile label no longer reaches the Appearance theme names");

// Review fixes: a toolbar's tab row is sized to its words (Robot, Lab log);
// Tasks' words keep room in their parts on a phone; the live dot's ring is
// the tab bar's color (dark on the Arcade's bar).
check(/:is\(\.robot-toolbar, \.llp-toolbar\) > :is\(\.seg, \.segmented\)\[role='tablist'\] \{ width: auto; grid-auto-columns: max-content; \}/.test(shell), "a toolbar's tab row is sized to its words (Robot's Delete version keeps its line)");
check(/\.tk-seg\.seg\[role='tablist'\] > :is\(button, \[role='tab'\]\) \{ padding: 0 6px;/.test(shell), "Tasks' tab words keep 6px inside their parts on a phone");
check(/\.bn-live \{[^}]*var\(--nav-ring, var\(--surface\)\)/.test(shell) && /--nav-ring: #120f24/.test(read('src/components/arcade/arcade.css')), "the shift dot's ring is the tab bar's own color");
check(/const mainBtn = useRef\(null\);/.test(shifts) && (shifts.match(/ref=\{mainBtn\}/g) || []).length === 3, "focus follows the shift card's button (Start shift, Cancel shift, End)");

// ---------- 9. Room for the scroll bar ----------
check(/\.coins-body, \.ads-body \{ scrollbar-gutter: stable; padding-right: 12px;/.test(styles), 'the coins and Commands lists leave the scroll bar room at the right');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
