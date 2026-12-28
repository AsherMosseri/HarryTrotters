// How often someone opens each page on this device, for the four they open
// most at the top of More (4.0). Only counts, kept in localStorage under the
// person's own key; nothing is sent anywhere. When the counts add up to a lot
// they're all halved, so a new habit can pass an old one.
export const TOP_PAGES = 4;
const FADE_AT = 200;

export function bumpOpens(counts, page) {
  const next = { ...(counts && typeof counts === 'object' ? counts : {}) };
  next[page] = (Number(next[page]) || 0) + 1;
  const total = Object.values(next).reduce((n, v) => n + (Number(v) || 0), 0);
  if (total < FADE_AT) return next;
  return Object.fromEntries(Object.entries(next).map(([k, v]) => [k, Math.floor(v / 2)]).filter(([, v]) => v > 0));
}

// The most opened of these pages, most first (ties and never-opened ones keep
// the tabs' order). With only a few pages there's nothing to pick out: [].
export function topPages(counts, ids = [], n = TOP_PAGES) {
  if (ids.length <= n) return [];
  const of = (id) => Number(counts?.[id]) || 0;
  return ids
    .map((id, i) => ({ id, i }))
    .sort((a, b) => of(b.id) - of(a.id) || a.i - b.i)
    .slice(0, n)
    .map((x) => x.id);
}
