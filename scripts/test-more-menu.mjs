// 4.0's More on a phone (src/moreGroups.js), and the top strip darkening with a
// pop-up on an iPhone (src/topDim.js).
// Run: node scripts/test-more-menu.mjs
import { readFileSync } from 'node:fs';
import { checks } from './assert.mjs';
import { moreGroups } from '../src/moreGroups.js';
import { dimmedTop, isIPhone } from '../src/topDim.js';
import { readColor, topColors } from '../src/statusBand.js';

const { eq, ok, done } = checks();
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

// ---------- the groups Asher picked ----------
const usual = ['outreach', 'learn', 'market', 'arcade', 'judging', 'scout', 'runs', 'wishlist', 'lablog', 'robot', 'team', 'resources', 'parts', 'checklists'];
const picked = [
  ['build', 'Build', ['checklists', 'parts', 'resources']],
  ['team', 'Team', ['team', 'robot', 'lablog', 'wishlist']],
  ['compete', 'Compete', ['runs', 'scout', 'judging', 'outreach']],
  ['fun', 'Fun', ['arcade', 'market', 'learn']],
];
eq(moreGroups(usual), picked, 'the groups and their order, whatever order your tabs are in');
eq(moreGroups(['parts', 'market']).map((g) => g[1]), ['Build', 'Fun'], 'no empty groups');
eq(moreGroups([...usual, 'brand-new']).at(-1)[2], ['arcade', 'market', 'learn', 'brand-new'], 'a page with no group still shows');
eq(moreGroups(['parts'], true).at(-1), ['fun', 'Fun', []], 'Season Wrapped has its group even with no Fun pages');
{
  // Every tab there is shows once when it's under More.
  const all = [...src('components/PhoneChrome.jsx').match(/TAB_ICONS = \{([\s\S]*?)\n\}/)[1].matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
  ok(all.length > 15, `read the tabs (${all.length})`);
  eq(moreGroups(all).flatMap((g) => g[2]).sort(), [...all].sort(), 'every tab is in exactly one group');
}

// ---------- the top strip ----------
// Light or dark switched while the app is open: the strip (and iPadOS's status bar) can't change
// until it's opened again, so the band under it, which has no words on an iPad, stays with it.
{
  const [dark, light, ink, paper] = [[26, 39, 56], [226, 234, 245], [14, 26, 46], [231, 237, 246]];
  eq(topColors({ pinned: dark, live: dark, ink: paper }), { header: dark, band: dark, old: false }, 'opened in dark: all one color');
  eq(topColors({ pinned: dark, live: light, ink }), { header: light, band: dark, old: true }, 'switched to light: the header turns light, the band stays with the strip (no white stripe), and Appearance says so');
  eq(topColors({ pinned: light, live: dark, ink: paper }), { header: dark, band: light, old: true }, 'switched to dark: the same the other way');
  eq(topColors({ pinned: light, live: [250, 232, 240], ink }), { header: light, band: light, old: true }, 'another light theme: the top keeps the old color, as before');
  eq(topColors({ pinned: dark, live: null, ink: null }), { header: dark, band: dark, old: false }, 'a color that cannot be read changes nothing');
}
const sheet = { color: [10, 12, 20, 0.4], image: false };
const page = { color: [0, 0, 0, 0], image: true };
const solid = { color: [255, 255, 255, 1], image: false };
eq(dimmedTop([255, 255, 255], []), { color: null, dims: [] }, 'nothing open: the strip’s own color');
eq(dimmedTop([255, 255, 255], [sheet]), { color: [157, 158, 161], dims: [0] }, 'a sheet: as dark as the page under it');
eq(dimmedTop([255, 255, 255], [page]).color, null, 'a full-screen pop-up isn’t dimmed');
eq(dimmedTop([255, 255, 255], [solid]).color, null, 'nor one with a plain solid background');
eq(dimmedTop([255, 255, 255], [page, sheet]), { color: [157, 158, 161], dims: [1] }, 'a sheet over a full-screen pop-up dims');
eq(dimmedTop([255, 255, 255], [sheet, page]).color, null, 'a full-screen pop-up over a sheet doesn’t');
ok(dimmedTop([255, 255, 255], [sheet, sheet]).color[0] < 157, 'two sheets: darker');
eq(dimmedTop([255, 255, 255], [{ color: null, image: false }]).color, null, 'a color that can’t be read changes nothing');
eq(readColor('rgba(10, 12, 20, 0.4)'), [10, 12, 20, 0.4], 'reads a see-through color');
eq(readColor('rgb(10 12 20 / 40%)'), [10, 12, 20, 0.4], 'and one written the new way');
eq(readColor('color(srgb 1 0.5 0)'), [255, 128, 0, 1], 'and a mixed one');
ok(isIPhone('Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)'), 'an iPhone');
ok(!isIPhone('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)') && !isIPhone('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'never an iPad, which blurs when the strip changes');
eq([...src('components/Workspace.jsx').matchAll(/useTopDim\((.*)\);/g)].map((m) => m[1]), ['four || !!newYear'], 'only with 4.0, or while New Year’s is up');
done();
