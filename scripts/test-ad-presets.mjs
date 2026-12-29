// The Ads page: Few, Normal and Chaos set how many ads there are and nothing
// else (never who sees them, never anything with coins in it), and the coin
// settings save only what was changed.
import { checks } from './assert.mjs';
import { AD_DEFAULTS, AD_PRESETS, adSettings, applyPreset, presetOf } from '../src/adPresets.js';
import { coinPatch, setIn } from '../src/adminPages.js';
import { mergeInto } from '../src/data/merge.js';

const { eq, ok, done } = checks();

const start = adSettings(undefined);
eq(AD_PRESETS.map((p) => p.id), ['few', 'normal', 'chaos'], 'three of them, in order');
eq(presetOf(start), 'normal', 'the settings it starts with are Normal');
for (const p of AD_PRESETS) {
  const next = applyPreset(start, p.id);
  eq(presetOf(next), p.id, `${p.id}: picking it shows it as picked`);
  eq(presetOf(adSettings(JSON.parse(JSON.stringify(next)))), p.id, `${p.id}: and still after a save`);
}

// ---------- what a preset leaves alone ----------
const mine = adSettings({
  everyone: true,
  except: ['Ada Park'],
  custom: [{ id: 'c-1', brand: 'Mine' }],
  off: ['x'],
  games: { on: false, cap: 5 },
  wheel: { on: false },
  notes: { every: 6, coupons: false },
  adblock: 'off',
  remove: { on: false },
  schedule: { on: true, from: '16:00' },
  banner: { on: false, position: 'top' },
  full: { style: 'video' },
  pages: { all: 0, team: 3 },
});
const loud = applyPreset(mine, 'chaos');
for (const k of ['paused', 'everyone', 'people', 'except', 'custom', 'off', 'schedule', 'takeover', 'bots', 'packs', 'targets', 'weights', 'spots']) eq(loud[k], mine[k], `${k} stays`);
// Games and the wheel pay coins, notifications bring coupons, the wall and
// Remove ads take coins: a preset never touches those.
for (const k of ['games', 'wheel', 'notes', 'adblock', 'remove']) eq(loud[k], mine[k], `${k} has coins in it, so it stays`);
eq([loud.banner.position, loud.full.style], ['top', 'video'], 'where the banner sits and how full-screen ads look stay');
eq(loud.pages, { all: 3 }, 'one tab’s own amount goes: the preset is for all of them');
eq(presetOf({ ...loud, chatEvery: 50 }), null, 'one thing changed: none of the three');
eq(presetOf({ ...loud, pages: { all: 3, team: 0 } }), null, 'a tab with its own amount: none of the three');
eq(applyPreset(mine, 'nope'), mine, 'an unknown one changes nothing');
ok(JSON.stringify(AD_DEFAULTS) === JSON.stringify(adSettings(undefined)), 'the settings it starts with aren’t changed by any of this');

// ---------- coin settings: only what changed ----------
const cfg = { perTask: 15, prices: { hour: 10, week: 120 }, weekly: { prize: 'Music', coins: 50 } };
let d = setIn({}, ['perTask'], 20);
d = setIn(d, ['prices', 'hour'], 12);
eq(d, { perTask: 20, prices: { hour: 12 } }, 'what was typed');
eq(mergeInto(cfg, coinPatch(cfg, d)), { perTask: 20, prices: { hour: 12, week: 120 }, weekly: { prize: 'Music', coins: 50 } }, 'saved: the rest stays');
eq(coinPatch(cfg, setIn({}, ['perTask'], 15)), {}, 'typed back to what it was: nothing to save');
eq(coinPatch(cfg, setIn({}, ['weekly', 'coins'], 0)), { weekly: { coins: 0 } }, '0 is saved');
eq(coinPatch(cfg, setIn({}, ['weekly', 'prize'], '')), { weekly: { prize: '' } }, 'and an emptied prize');
eq(coinPatch(cfg, setIn(d, ['prices', 'hour'], 10)), { perTask: 20 }, 'a group with nothing changed isn’t sent (an empty one would clear it)');
done();
