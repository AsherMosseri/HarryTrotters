// Which Market tabs a person gets. In 4.0 a teammate doesn't get Candy or Perks
// while there's nothing for them there (nothing for sale, no order of their
// own): both opened on an empty page. Team management always has them, to fill.
//   perks, purchases   the store's lists (candy is a perk with `candy`)
//   sure               the perks have come from the server, so "none" is true
//   last               the tabs they had last time, used until then (so the row
//                      doesn't change a moment after the page opens)
//   open               the tab they're on: it never closes under them
export const SHELF_IDS = ['pets', 'candy', 'perks', 'extras', 'games'];
export function shelvesFor({ four, manager, sure, me, perks = [], purchases = [], open = '', last = null }) {
  if (!four) return SHELF_IDS.filter((id) => id !== 'candy');
  const has = (candy) =>
    perks.some((p) => !!p.candy === candy && p.active !== false) || purchases.some((p) => p.kind === 'perk' && !!p.candy === candy && p.person === me);
  const keep = (id) => manager || open === id || has(id === 'candy') || (!sure && (!Array.isArray(last) || last.includes(id)));
  return SHELF_IDS.filter((id) => (id !== 'candy' && id !== 'perks') || keep(id));
}
