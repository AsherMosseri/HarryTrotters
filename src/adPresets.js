// The ad settings as they start out, and the three amounts to pick from.
// Pure, so scripts/test-ad-presets.mjs can check it.

export const AD_DEFAULTS = {
  paused: false,
  everyone: false,
  people: [],
  except: [],
  banner: { on: true, position: 'bottom', size: 'normal' },
  board: { perColumn: 1, columns: ['todo', 'in_progress'] },
  chatEvery: 10,
  pages: { all: 1 },
  popups: 1,
  full: { everyTabs: 4, minGap: 2, onOpen: false, skip: 5, style: 'mix', double: false },
  games: { on: true, cap: 10 },
  wheel: { on: true },
  adblock: 'rare',
  // One sponsor takes over the app for the day (colors, a strip, loading screens).
  takeover: { on: false, ad: 'random', splash: true },
  bots: true,
  // A pretend notification every N hours (0 = never); some are coupons.
  notes: { every: 3, coupons: true },
  weights: {},
  off: [],
  rotate: 25,
  level: 'normal',
  remove: { on: true, price: '$4.99', hours: 'today' },
  close: 'normal',
  dodges: 1,
  flySpeed: 'medium',
  schedule: { on: false, days: [0, 1, 2, 3, 4, 5, 6], from: '15:00', to: '21:00', notOnShift: false },
  custom: [],
  spots: true,
  packs: { classic: 'on', halloween: 'auto', competition: 'auto', winter: 'auto' },
  targeted: 'some',
  // Per ad: { people: [], subteams: [], slots: [] } (empty means everyone / everywhere).
  targets: {},
};

// Settings with every field filled in (one level of nesting).
export function adSettings(raw) {
  const out = { ...AD_DEFAULTS, ...(raw || {}) };
  for (const k of [
    'banner',
    'board',
    'pages',
    'full',
    'remove',
    'schedule',
    'weights',
    'packs',
    'targets',
    'games',
    'wheel',
    'takeover',
    'notes',
  ])
    out[k] = { ...AD_DEFAULTS[k], ...(raw?.[k] || {}) };
  return out;
}

// How many ads: Few, Normal (what it starts with) or Chaos. Only how many
// there are, how big and how loud. Never who sees them or which ads run, and
// never anything with coins in it: the game ads and the prize wheel pay coins,
// the notifications bring coupons, and the ad blocker wall and Remove ads take
// coins, so those stay as the owner set them.
const amounts = (c) => ({
  banner: { on: c.banner.on, size: c.banner.size },
  board: { perColumn: c.board.perColumn },
  chatEvery: c.chatEvery,
  popups: c.popups,
  full: { everyTabs: c.full.everyTabs, minGap: c.full.minGap, onOpen: c.full.onOpen, skip: c.full.skip, double: c.full.double },
  rotate: c.rotate,
  level: c.level,
  close: c.close,
  // How often the ✕ runs away only counts while it does.
  dodges: c.close === 'sneaky' ? c.dodges : 0,
});
export const AD_PRESETS = [
  {
    id: 'few',
    label: 'Few',
    note: 'A small banner, and an ad in chat now and then.',
    pages: 0,
    set: {
      banner: { on: true, size: 'small' },
      board: { perColumn: 0 },
      chatEvery: 50,
      popups: 0,
      full: { everyTabs: 0, minGap: 15, onOpen: false, skip: 0, double: false },
      rotate: 60,
      level: 'calm',
      close: 'normal',
      dodges: 0,
    },
  },
  {
    id: 'normal',
    label: 'Normal',
    note: 'One on each tab and board column, and a full-screen one sometimes.',
    pages: AD_DEFAULTS.pages.all,
    set: amounts(AD_DEFAULTS),
  },
  {
    id: 'chaos',
    label: 'Chaos',
    note: 'Big, loud, everywhere, and the ✕ runs away.',
    pages: 3,
    set: {
      banner: { on: true, size: 'big' },
      board: { perColumn: 3 },
      chatEvery: 5,
      popups: 2,
      full: { everyTabs: 2, minGap: 1, onOpen: true, skip: 10, double: true },
      rotate: 10,
      level: 'chaos',
      close: 'sneaky',
      dodges: 3,
    },
  },
];
const isMap = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function applyPreset(cfg, id) {
  const p = AD_PRESETS.find((x) => x.id === id);
  if (!p) return cfg;
  // One amount for every tab: a tab's own amount goes.
  const out = { ...cfg, pages: { all: p.pages } };
  for (const [k, v] of Object.entries(p.set)) out[k] = isMap(v) ? { ...cfg[k], ...v } : v;
  // 0 isn't one of the choices for it.
  if (!out.dodges) out.dodges = cfg.dodges || AD_DEFAULTS.dodges;
  return out;
}
// Which of the three the settings are now, or null when they're the owner's own mix.
export function presetOf(cfg) {
  const now = JSON.stringify(amounts(cfg));
  const own = Object.entries(cfg.pages).some(([k, v]) => k !== 'all' && v !== undefined && v !== cfg.pages.all);
  return AD_PRESETS.find((p) => !own && p.pages === cfg.pages.all && JSON.stringify(p.set) === now)?.id || null;
}

// Undo for a change that replaced a lot at once. was and set are the settings
// before and after it; now is what they are when Undo is tapped. Only what the
// change set, and nobody has changed again since, goes back. In a list, what
// it added goes and what it took out comes back.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function takeBack(now, was, set) {
  const out = { ...now };
  for (const k of new Set([...Object.keys(was), ...Object.keys(set)])) {
    if (same(was[k], set[k])) continue;
    if (isMap(was[k]) && isMap(set[k]) && isMap(now[k])) out[k] = takeBack(now[k], was[k], set[k]);
    else if (Array.isArray(was[k]) && Array.isArray(set[k]) && Array.isArray(now[k])) {
      const has = (list, v) => list.some((x) => same(x, v));
      const kept = now[k].filter((v) => has(was[k], v) || !has(set[k], v));
      out[k] = [...kept, ...was[k].filter((v) => !has(set[k], v) && !has(kept, v))];
    } else if (same(now[k], set[k])) {
      if (was[k] === undefined) delete out[k];
      else out[k] = was[k];
    }
  }
  return out;
}

// Reset to defaults. Whether ads are on, who sees them and the owner's own ads
// stay: every change saves right away, so a reset must not turn ads back on.
export const resetAds = ({ paused, custom, everyone, people, except }) => adSettings({ ...AD_DEFAULTS, paused, custom, everyone, people, except });
