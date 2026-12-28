// How the version log is laid out (components/VersionLog.jsx): the big version
// on top with its biggest changes, small ones since then under it, and the
// older ones by first number (3.x, 2.x, 1.x). No React here, so the test
// (scripts/test-version-log.mjs) runs it in node.
import { START_IDS } from './tour/chapters.js';

const BIG_MAX = 5;
const major = (v) => String(v?.version || '').split('.')[0];

// log: newest first, only the versions this person can see. The top one is the
// newest with a tour (a big release) in the newest first number, so a small
// fix after 4.0 doesn't push 4.0 off the top.
export function logLayout(log) {
  const newest = (log || []).filter((v) => major(v) === major(log[0]));
  const top = newest.find((v) => v.tour?.length) || newest[0];
  const groups = [];
  for (const v of (log || []).slice(newest.length)) {
    const id = `${major(v)}.x`;
    let g = groups.find((x) => x.id === id);
    if (!g) groups.push((g = { id, versions: [] }));
    g.versions.push(v);
  }
  return { top, rest: newest.filter((v) => v !== top), groups };
}

// Up to five { icon, title, text }. The log can name them (`big`: tour stop
// ids, or written out); 4.0's are its start tour's until it does, and any other
// version's are its first stops. None: the plain list shows instead.
export function bigChanges(v) {
  const stops = v?.tour || [];
  const named = v?.big?.length ? v.big : v?.version === '4.0.0' ? START_IDS : stops.map((s) => s.id);
  return named
    .map((x) => (typeof x === 'string' ? stops.find((s) => s.id === x) : x))
    .filter((x) => x?.title)
    .slice(0, BIG_MAX)
    .map(({ icon, title, text }) => ({ icon, title, text }));
}
