// Who did what in a run or match: the drive team's roles. The pit screen's
// drive team (settings.driveTeam: drivers[0], drivers[1], coach, human) fills
// them in for a new run; each run keeps its own (run.roles).
export const RUN_ROLES = [
  ['driver', 'Driver', 'D'],
  ['operator', 'Operator', 'O'],
  ['coach', 'Coach', 'C'],
  ['human', 'Human player', 'H'],
];
const EMPTY = { driver: '', operator: '', coach: '', human: '' };

// The pit screen's drive team, as run roles.
// No drive team set yet (null or missing): every role starts empty.
export const rolesFromTeam = (team) => {
  const t = team && typeof team === 'object' ? team : {};
  const drivers = Array.isArray(t.drivers) ? t.drivers : [];
  return { driver: drivers[0] || '', operator: drivers[1] || '', coach: t.coach || '', human: t.human || '' };
};

// A run's roles, or null for an older run that only listed its drivers.
export const rolesOf = (run) =>
  run?.roles && typeof run.roles === 'object' && Object.values(run.roles).some(Boolean) ? { ...EMPTY, ...run.roles } : null;

// Who starts out filled in on a new run: the last run's drive team, or the
// pit screen's when no run has one yet.
export function lastRoles(runs, driveTeam) {
  const last = [...(runs || [])]
    .filter((r) => rolesOf(r))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.createdAt || 0) - (a.createdAt || 0))[0];
  return last ? rolesOf(last) : rolesFromTeam(driveTeam);
}

// The drivers list older screens and stats read: whoever drove and operated.
export const driversOf = (roles) => [...new Set([roles?.driver, roles?.operator].filter(Boolean))];

// Per person: how many runs, how many in each role, and the average total of the runs
// they drove. runs: [{ roles, total }].
export function roleCounts(runs) {
  const by = new Map();
  for (const r of runs) {
    const roles = rolesOf(r.run);
    if (!roles) continue;
    const seen = new Set();
    for (const [key] of RUN_ROLES) {
      const n = roles[key];
      if (!n) continue;
      const p = by.get(n) || { name: n, driver: 0, operator: 0, coach: 0, human: 0, runs: 0, driven: [] };
      p[key] += 1;
      if (!seen.has(n)) p.runs += 1;
      seen.add(n);
      // A run with no points entered (total null) isn't in their average.
      if (key === 'driver' && r.total != null) p.driven.push(r.total);
      by.set(n, p);
    }
  }
  return [...by.values()]
    .map((p) => ({ ...p, avgDriven: p.driven.length ? Math.round(p.driven.reduce((s, x) => s + x, 0) / p.driven.length) : null }))
    .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name));
}
