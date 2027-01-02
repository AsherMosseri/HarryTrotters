// The pick list's words and its second way to sort (Picks2.jsx): why a team is
// where it is, in one plain line, and an order from what the scouts counted.
// The first way, by our 1 to 5 ratings, is suggestOrder in
// functions/shared/scout.js, unchanged. No page here (tests:
// scripts/test-scout-page.mjs). Rows are the Scout page's: { number, rank,
// score, info: { stats } }.
import { TEAM_NUMBER } from '../../../functions/shared/matches.js';

export const one = (x) => {
  const r = Math.round(x * 10) / 10;
  return r % 1 ? r.toFixed(1) : String(r);
};
const times = (yes, of) => (yes === of ? (of === 1 ? 'the one time we saw the end' : 'every time') : `${yes} of ${of} times`);

// "Tips the Hive 2 times a match, parked every time. 2 scouts want them."
export function whyText(row) {
  const s = row.info?.stats;
  const place = Number(row.rank?.rank) || 0;
  const wants = s?.want?.Yes || 0;
  const want = wants ? ` ${wants} ${wants === 1 ? 'scout wants' : 'scouts want'} them.` : '';
  if (!s?.n) return `${row.sum?.n ? 'No counts yet, only ratings.' : 'Nobody has watched them yet.'}${place ? ` Officially #${place}.` : ''}${want}`;
  const parts = [];
  if (s.broke.yes) parts.push(s.broke.of === 1 ? 'broke down in the one match we saw' : `broke down in ${s.broke.yes} of ${s.broke.of} matches`);
  if (s.avg.tips != null) {
    const x = one(s.avg.tips);
    parts.push(s.avg.tips > 0 ? `tips the Hive ${x === '1' ? 'once' : `${x} times`} a match` : 'hasn’t tipped the Hive');
  } else if (s.avg.pollen != null) parts.push(`scores ${one(s.avg.pollen)} Pollen a match`);
  if (!s.broke.yes && s.parked.of) parts.push(s.parked.yes ? `parked ${times(s.parked.yes, s.parked.of)}` : 'never parked');
  if (!parts.length) parts.push(s.usual.scoringRating ? `scoring looks ${s.usual.scoringRating === 'OK' ? 'OK' : s.usual.scoringRating.toLowerCase()}` : `watched in ${s.n} ${s.n === 1 ? 'match' : 'matches'}`);
  const text = parts.join(', ');
  return `${text[0].toUpperCase()}${text.slice(1)}.${want}`;
}

// By what the scouts counted: about how many points a match, a little for the
// Pollen (it has no fixed value), a lot for a scout who wants them, and a lot
// less for breaking down. Teams nobody counted go last, by official ranking.
export function countedScore(row) {
  const s = row.info?.stats;
  const place = Number(row.rank?.rank) || 99;
  if (!s?.n) return -1000 - place;
  const wanting = (s.want?.Yes || 0) - (s.want?.No || 0);
  return (s.est.total || 0) + (s.avg.pollen || 0) + 8 * wanting - (s.broke.of ? 25 * (s.broke.yes / s.broke.of) : 0);
}
export const countedOrder = (rows, skip = [TEAM_NUMBER]) =>
  rows
    .filter((r) => !skip.includes(r.number))
    .map((r) => ({ n: r.number, v: countedScore(r) }))
    .sort((a, b) => b.v - a.v || a.n - b.n)
    .map((r) => r.n);

// The order as it reads at the table: teams still there first, in order, then
// the ones that are gone.
export function tableOrder(order, { dont = [], taken = [] }) {
  const open = order.filter((n) => !dont.includes(n) && !taken.includes(n));
  return { open, gone: order.filter((n) => !open.includes(n)) };
}
// Moving a team up or down among the ones still there, over any that are gone
// in between: the whole saved order with just that changed.
export function moveOpen(order, n, by, marks) {
  const { open } = tableOrder(order, marks);
  const i = open.indexOf(n);
  const j = Math.max(0, Math.min(open.length - 1, i + by));
  if (i < 0 || i === j) return order;
  const next = open.slice();
  next.splice(j, 0, next.splice(i, 1)[0]);
  return putOpen(order, next, marks);
}
// The saved order with its open teams in this new order, the gone ones where
// they were.
export function putOpen(order, nextOpen, marks) {
  const gone = new Set(tableOrder(order, marks).gone);
  const q = nextOpen.slice();
  return order.map((n) => (gone.has(n) ? n : q.shift()));
}

// The event's own standing in words: "Ranked 2nd, won 3, lost 1".
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
export function officially(rank) {
  if (!rank?.rank) return '';
  const wlt = rank.wins == null ? '' : `, won ${rank.wins}, lost ${rank.losses || 0}${rank.ties ? `, tied ${rank.ties}` : ''}`;
  return `Ranked ${nth(rank.rank)}${wlt}`;
}
