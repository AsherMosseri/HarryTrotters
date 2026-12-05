// Team stats from FTCScout (ftcscout.org, a free, open FTC stats site):
// a team's season (OPR and its world rank), every event it went to (place,
// record, OPR) and every match it played (partners, opponents, score,
// result). The teamStats function asks FTCScout's GraphQL API and saves one
// teamStats/{number} doc per team with what this file makes of the answer;
// the app shows it on the pit screen and the Scout page.

export const FTCSCOUT_API = 'https://api.ftcscout.org/graphql';
export const ftcScoutTeamUrl = (n) => `https://ftcscout.org/teams/${n}`;

// The stats and score types change every season; only the fields every
// season has are asked for, for this season and last.
const statsOn = (y) => `... on TeamEventStats${y} { rank rp wins losses ties qualMatchesPlayed opr { totalPointsNp autoPoints dcPoints } avg { totalPointsNp autoPoints dcPoints } }`;
const scoresOn = (y) => `... on MatchScores${y} { red { totalPoints totalPointsNp } blue { totalPoints totalPointsNp } }`;
const MATCH_FIELDS = (kinds) => `
      matches {
        alliance matchId
        match {
          matchNum series tournamentLevel scheduledStartTime actualStartTime
          scores { __typename ${kinds.map(scoresOn).join(' ')} }
          teams { alliance teamNumber }
        }
      }`;
const TEAM_FIELDS = (season, kinds, withMatches = true) => `
    number name rookieYear location { city state country }
    quickStats(season: ${season}) { tot { value rank } auto { value rank } dc { value rank } eg { value rank } count }
    events(season: ${season}) {
      eventCode
      event { name start end }
      stats { __typename ${kinds.map(statsOn).join(' ')} }${withMatches ? MATCH_FIELDS(kinds) : ''}
    }`;

// One request for a few teams at once (aliases t1234: teamByNumber(...)).
// `kinds`: the seasons whose stats and score types to ask for (FTCScout
// adds a season's types when its game comes out; asking for one it doesn't
// have yet is an error, so the function tries again without it).
// `withMatches: false` leaves every match out (a lighter ask, when the full one fails).
export function teamsQuery(numbers, season, kinds = [season, season - 1], { withMatches = true } = {}) {
  const list = [...new Set(numbers.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 100000))];
  return `query { ${list.map((n) => `t${n}: teamByNumber(number: ${n}) { ${TEAM_FIELDS(season, kinds, withMatches)} }`).join('\n')} }`;
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const levelOf = (s) => (/qual/i.test(s || '') ? 'qual' : /play|final|semi|elim|dbl/i.test(s || '') ? 'playoff' : 'other');

// FTCScout's answer for one team → the teamStats doc (without syncedAt).
export function statsFromScout(team, season) {
  if (!team || !num(team.number)) return null;
  const number = num(team.number);
  const q = team.quickStats || null;
  const part = (x) => (x && num(x.value) != null ? { value: round1(num(x.value)), rank: num(x.rank) } : null);
  const events = [];
  const matches = [];
  for (const ep of team.events || []) {
    const st = ep.stats && num(ep.stats.rank) != null ? ep.stats : null;
    const opr = st?.opr || {};
    const avg = st?.avg || {};
    events.push({
      code: String(ep.eventCode || '').slice(0, 20),
      name: String(ep.event?.name || ep.eventCode || '').slice(0, 120),
      start: String(ep.event?.start || '').slice(0, 10),
      ...(st
        ? {
            rank: num(st.rank),
            wins: num(st.wins) || 0,
            losses: num(st.losses) || 0,
            ties: num(st.ties) || 0,
            played: num(st.qualMatchesPlayed) || 0,
            rp: round1(num(st.rp)),
            opr: { tot: round1(num(opr.totalPointsNp)), auto: round1(num(opr.autoPoints)), dc: round1(num(opr.dcPoints)) },
            avg: { tot: round1(num(avg.totalPointsNp)), auto: round1(num(avg.autoPoints)), dc: round1(num(avg.dcPoints)) },
          }
        : {}),
    });
    for (const tm of ep.matches || []) {
      const m = tm.match;
      if (!m) continue;
      const side = /red/i.test(tm.alliance || '') ? 'red' : /blue/i.test(tm.alliance || '') ? 'blue' : '';
      if (!side) continue;
      const other = side === 'red' ? 'blue' : 'red';
      const on = (c) => (m.teams || []).filter((t) => String(t.alliance || '').toLowerCase() === c).map((t) => num(t.teamNumber)).filter(Boolean);
      const sc = m.scores?.red && m.scores?.blue ? m.scores : null;
      const ours = sc ? num(sc[side].totalPoints) : null;
      const theirs = sc ? num(sc[other].totalPoints) : null;
      const level = levelOf(m.tournamentLevel);
      const n = num(m.matchNum) || 0;
      matches.push({
        event: String(ep.eventCode || '').slice(0, 20),
        label: level === 'qual' ? `Q${n}` : level === 'playoff' ? `P${num(m.series) || n}${m.series && n > 1 ? `-${n}` : ''}` : `M${n}`,
        level,
        time: Date.parse(m.actualStartTime || m.scheduledStartTime || '') || null,
        alliance: side,
        partners: on(side).filter((t) => t !== number).slice(0, 3),
        opponents: on(other).slice(0, 4),
        ours,
        theirs,
        result: ours == null || theirs == null ? null : ours > theirs ? 'W' : ours < theirs ? 'L' : 'T',
      });
    }
  }
  events.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  matches.sort((a, b) => (a.time || 0) - (b.time || 0));
  return {
    number,
    name: String(team.name || '').slice(0, 80),
    city: [team.location?.city, team.location?.state].filter(Boolean).join(', ').slice(0, 60),
    rookieYear: num(team.rookieYear),
    season,
    quick: q ? { tot: part(q.tot), auto: part(q.auto), dc: part(q.dc), eg: part(q.eg), count: num(q.count) } : null,
    events: events.slice(0, 30),
    matches: matches.slice(-150),
  };
}

// The season's record over every played match: wins, losses, ties, and the
// share won (ties count as half, like FTC's own win rate). null with none.
export function recordOf(stats, { event = '' } = {}) {
  const played = (stats?.matches || []).filter((m) => m.result && (!event || m.event === event));
  if (!played.length) return null;
  const w = played.filter((m) => m.result === 'W').length;
  const l = played.filter((m) => m.result === 'L').length;
  const t = played.length - w - l;
  return { w, l, t, played: played.length, pct: Math.round(((w + t / 2) / played.length) * 100) };
}

// Average points our alliance scored and gave up in the matches played.
export function pointsOf(stats) {
  const played = (stats?.matches || []).filter((m) => m.ours != null && m.theirs != null);
  if (!played.length) return null;
  const avg = (k) => Math.round(played.reduce((s, m) => s + m[k], 0) / played.length);
  return { for: avg('ours'), against: avg('theirs'), high: Math.max(...played.map((m) => m.ours)) };
}

// The line about a team on teamStatsIndex/{season}: enough for the rankings
// list (OPR, its world rank, the season's record) without each team's doc.
// Also the OPR parts (season) and each played event's OPR, for match
// predictions (shared/predict.js).
export function summaryOf(stats) {
  const r = recordOf(stats);
  const q = stats.quick || {};
  const ev = {};
  for (const e of stats.events || []) if (e.code && e.rank != null && e.opr?.tot != null) ev[e.code] = { tot: e.opr.tot, auto: e.opr.auto ?? null, dc: e.opr.dc ?? null, n: e.played || 0 };
  return {
    name: stats.name || '',
    opr: q.tot?.value ?? null,
    oprRank: q.tot?.rank ?? null,
    auto: q.auto?.value ?? null,
    dc: q.dc?.value ?? null,
    eg: q.eg?.value ?? null,
    ev,
    ...(r ? { w: r.w, l: r.l, t: r.t, pct: r.pct } : {}),
  };
}
