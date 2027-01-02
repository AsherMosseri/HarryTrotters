// 4.0's More on a phone: which group each page is in, and the order it's
// listed (Asher picked both). About the robot is Build, about the people is Team. Edit tabs decides which four pages are in the
// bar; the rest keep this order here, so a page is always in the same spot.
// Pages that are usually in the bar are listed too, for when they've been moved out of it.
const MORE_GROUPS = [
  ['build', 'Build', ['board', 'table', 'milestones', 'robot', 'parts', 'wishlist', 'checklists']],
  ['team', 'Team', ['today', 'chat', 'shifts', 'team', 'lablog', 'resources']],
  ['compete', 'Compete', ['runs', 'scout', 'judging', 'outreach']],
  ['fun', 'Fun', ['arcade', 'market', 'learn']],
];
const KNOWN = new Set(MORE_GROUPS.flatMap((g) => g[2]));

// ids: the pages under More. [[key, title, ids]], without empty groups. A page
// nobody put in a group goes last in Fun, so a new one is never missing.
// keepFun: Fun shows even with no pages (Season Wrapped's row goes there).
export const moreGroups = (ids, keepFun = false) =>
  MORE_GROUPS.map(([key, title, list]) => {
    const mine = list.filter((id) => ids.includes(id));
    return [key, title, key === 'fun' ? [...mine, ...ids.filter((id) => !KNOWN.has(id))] : mine];
  }).filter(([key, , list]) => list.length || (keepFun && key === 'fun'));
