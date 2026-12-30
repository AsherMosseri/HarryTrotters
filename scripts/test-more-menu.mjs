// 4.0's More on a phone (src/moreGroups.js), and the top strip darkening with a
// pop-up on an iPhone (src/topDim.js).
// Run: node scripts/test-more-menu.mjs
import { readFileSync } from 'node:fs';
import { checks } from './assert.mjs';
import { moreGroups } from '../src/moreGroups.js';
import { dimmedTop, isIPhone } from '../src/topDim.js';
import { readColor } from '../src/statusBand.js';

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
