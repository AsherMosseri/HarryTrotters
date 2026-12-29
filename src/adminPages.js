// The logic behind the owner's admin pages (CommandsPage, Shutdown): pure, so
// scripts/test-admin-fixes.mjs can check it.

// ---------- Commands ----------
// The groups with the commands that match what's typed: by name, words in the
// description, or the group's name. Nothing typed: every group.
export function findCommands(groups, commands, typed = '') {
  const q = typed.trim().toLowerCase().replace(/^\//, '');
  return groups
    .map(([id, label]) => {
      const list = commands.filter((c) => c.group === id);
      const hit = !q || label.toLowerCase().includes(q) ? list : list.filter((c) => c.name.toLowerCase().includes(q) || String(c.desc || '').toLowerCase().includes(q));
      return { id, label, list: hit };
    })
    .filter((g) => g.list.length);
}

// Everyone's casino numbers added up (bank docs: stats and stats.games).
// nameOf(id, doc): the person a bank doc belongs to. The docs are kept under
// an id made from the name, which is what the lists used to show; someone with
// two docs (a new name) is one person here.
export function houseNumbers(bank, nameOf = (id) => id) {
  const by = new Map();
  let net = 0;
  const games = {};
  for (const [id, b] of Object.entries(bank || {})) {
    const name = nameOf(id, b) || id;
    const p = by.get(name) || { name, played: 0, won: 0, lost: 0 };
    p.played += b.stats?.played || 0;
    p.won += b.stats?.won || 0;
    p.lost += b.stats?.lost || 0;
    by.set(name, p);
    net += b.net || 0;
    for (const [g, s] of Object.entries(b.stats?.games || {})) {
      const t = (games[g] ||= { played: 0, won: 0, lost: 0 });
      t.played += s.played || 0;
      t.won += s.won || 0;
      t.lost += s.lost || 0;
    }
  }
  const people = [...by.values()];
  const sum = (k) => people.reduce((t, p) => t + p[k], 0);
  const won = sum('won');
  const lost = sum('lost');
  const ranked = people.filter((p) => p.played).map((p) => ({ name: p.name, result: p.won - p.lost, played: p.played }));
  return {
    played: sum('played'),
    won,
    lost,
    house: lost - won,
    // Everything else banks hold: /work, /beg (and /daily and free-game prizes
    // from before they were paid as awards).
    economy: net - (won - lost),
    games: Object.entries(games)
      .map(([g, t]) => ({ g, ...t, house: t.lost - t.won }))
      .sort((a, b) => b.played - a.played),
    winners: [...ranked].sort((a, b) => b.result - a.result).slice(0, 5),
    losers: [...ranked].sort((a, b) => a.result - b.result).slice(0, 5),
  };
}

// ---------- Shutdown ----------
export const SHUT_MESSAGE = 'Massive bug. The app is shut down while I fix it.';
export const SHUT_QUESTION = 'How long do you want this to be shut down?';
// What the form starts with. While the app is shut down: what people see now.
// Otherwise the standard words, for everyone: the last shutdown's message and
// the people picked for it used to wait here, one tap from being used again.
export function shutdownForm(shutdown) {
  if (!shutdown?.on) return { message: SHUT_MESSAGE, question: SHUT_QUESTION, people: [], pick: false };
  return { message: shutdown.message || SHUT_MESSAGE, question: shutdown.question ?? SHUT_QUESTION, people: shutdown.people || [], pick: !!shutdown.people?.length };
}

// ---------- Coin settings ----------
// What's typed is kept apart from what's saved (only the fields touched), so
// saving sends just those: { prices: { hour: 12 } }.
export const setIn = (draft, [key, ...rest], value) => ({ ...draft, [key]: rest.length ? setIn(draft?.[key] || {}, rest, value) : value });
const isMap = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function coinPatch(cfg, draft) {
  const out = {};
  for (const [k, v] of Object.entries(draft || {})) {
    if (!isMap(v)) {
      if (v !== cfg?.[k]) out[k] = v;
      continue;
    }
    // An empty group must not be sent: in a merge save it clears what's there.
    const inner = coinPatch(cfg?.[k] || {}, v);
    if (Object.keys(inner).length) out[k] = inner;
  }
  return out;
}
