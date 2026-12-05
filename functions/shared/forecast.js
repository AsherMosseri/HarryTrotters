// Match predictions from FTCScout's OPR (shared/teamStats.js): each
// alliance's expected score (auto, teleop, endgame), our chance to win, and
// plain strategy tips (offense or defense, auto, endgame, partners). Used on
// the pit screen; the numbers come from teamStatsIndex/{season}.teams (one
// summaryOf line per team), so no extra reads are needed.
//
// OPR ("offensive power rating") is about how many points a team adds to an
// alliance, worked out from every alliance score it was part of. It leaves
// penalties out, so predictions do too.

import { TEAM_NUMBER } from './matches.js';

// A team's OPR at this event once it has played this many matches here;
// before that its season OPR (a few matches don't say much yet).
export const EVENT_MIN = 4;
// The spread of real results around the prediction is measured from this
// many played matches at the event; before that it's a share of the score.
const SPREAD_MIN = 8;
const round = (v) => Math.round(v);
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);

// What one team adds to an alliance: { tot, auto, dc, eg, from, n }, or null
// when FTCScout has nothing for it. `line` is its summaryOf entry.
export function powerOf(line, event = '') {
  if (!line) return null;
  const here = event && line.ev?.[event];
  if (here && num(here.tot) != null && (here.n || 0) >= EVENT_MIN) {
    const auto = num(here.auto);
    const dc = num(here.dc);
    // The event OPR has no endgame part; it's what's left of the total.
    const eg = auto != null && dc != null ? Math.max(0, here.tot - auto - dc) : null;
    return { tot: here.tot, auto, dc, eg, from: 'event', n: here.n };
  }
  if (num(line.opr) == null) return null;
  return { tot: num(line.opr), auto: num(line.auto), dc: num(line.dc), eg: num(line.eg), from: 'season', n: null };
}

// The standard normal curve's share below z (for the win chance).
export function normalCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

const sum = (list, k) => {
  const v = list.map((t) => t.power?.[k]);
  return v.some((x) => x == null) ? null : v.reduce((s, x) => s + x, 0);
};

// One alliance: each team's power (a team FTCScout doesn't know counts as
// the event's typical team, and makes the prediction rough).
function allianceOf(teams, index, event, typical) {
  const list = (teams || []).map((n) => {
    const power = powerOf(index?.[n], event);
    return { n, power: power || typical, guessed: !power };
  });
  return {
    teams: list,
    tot: list.reduce((s, t) => s + (t.power?.tot || 0), 0),
    auto: sum(list, 'auto'),
    dc: sum(list, 'dc'),
    eg: sum(list, 'eg'),
  };
}

// The middle team at the event (for teams with no stats yet).
function typicalOf(index, event, teams) {
  const all = teams.map((n) => powerOf(index?.[n], event)).filter(Boolean);
  if (!all.length) return null;
  const mid = (k) => {
    const v = all.map((p) => p[k]).filter((x) => x != null).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  };
  return { tot: mid('tot'), auto: mid('auto'), dc: mid('dc'), eg: mid('eg'), from: 'typical', n: null };
}

// How far real results land from the prediction: the root mean square of
// (real margin - predicted margin) over the event's played matches, without
// penalty points when the score says what they were. Rough before then.
export function spreadOf(list, index, event) {
  const teams = [...new Set((list || []).flatMap((m) => [...(m.red || []), ...(m.blue || [])]))];
  const typical = typicalOf(index, event, teams);
  const diffs = [];
  for (const m of list || []) {
    if (!m.score || !(m.red?.length && m.blue?.length)) continue;
    if ([...m.red, ...m.blue].some((n) => !powerOf(index?.[n], event))) continue;
    const red = allianceOf(m.red, index, event, typical);
    const blue = allianceOf(m.blue, index, event, typical);
    const np = (c) => m.score[c] - (m.score.parts?.[c]?.foul || 0);
    diffs.push(np('red') - np('blue') - (red.tot - blue.tot));
  }
  if (diffs.length < SPREAD_MIN) return null;
  return Math.min(150, Math.max(10, Math.sqrt(diffs.reduce((s, d) => s + d * d, 0) / diffs.length)));
}

// Both alliances' expected scores and the chance red wins.
// sides: { red: [n], blue: [n] }; index: teamStatsIndex teams; list: the
// event's matches (for the typical team and the measured spread).
// null when FTCScout knows nobody in the match.
export function predictMatch(sides, index, { event = '', list = [], spread = null } = {}) {
  const red0 = sides?.red || [];
  const blue0 = sides?.blue || [];
  if (!red0.length || !blue0.length) return null;
  const everyone = [...new Set([...(list || []).flatMap((m) => [...(m.red || []), ...(m.blue || [])]), ...red0, ...blue0])];
  const typical = typicalOf(index, event, everyone);
  if (!typical) return null;
  const red = allianceOf(red0, index, event, typical);
  const blue = allianceOf(blue0, index, event, typical);
  const known = [...red.teams, ...blue.teams].filter((t) => !t.guessed).length;
  if (known === 0) return null;
  const measured = spread ?? spreadOf(list, index, event);
  // Before enough matches are played: about a third of a typical alliance
  // score (matches swing a lot), and never under 15 points.
  const sigma = measured || Math.max(15, 0.3 * ((red.tot + blue.tot) / 2));
  const margin = red.tot - blue.tot;
  const redWin = normalCdf(margin / sigma);
  const guessed = [...red.teams, ...blue.teams].filter((t) => t.guessed).map((t) => t.n);
  const fromEvent = [...red.teams, ...blue.teams].every((t) => t.power?.from === 'event');
  return {
    red,
    blue,
    margin,
    sigma,
    measured: !!measured,
    redWin,
    blueWin: 1 - redWin,
    guessed,
    // 'good': everyone has stats and the spread was measured here.
    sure: guessed.length ? 'rough' : measured || fromEvent ? 'good' : 'fair',
  };
}

// Our side's win chance, as a whole percent (1..99: never "certain").
export const pctOf = (p) => Math.min(99, Math.max(1, Math.round(p * 100)));

// Strategy for one of our matches: a headline and a few tips, from the
// prediction alone (no game-specific rules: those are in the game manual).
// Each tip: { kind, title, text }.
export function tipsFor(pred, side, { us = TEAM_NUMBER, names = new Map() } = {}) {
  if (!pred || (side !== 'red' && side !== 'blue')) return [];
  const other = side === 'red' ? 'blue' : 'red';
  const ours = pred[side];
  const theirs = pred[other];
  const p = side === 'red' ? pred.redWin : pred.blueWin;
  const margin = round(ours.tot - theirs.tot);
  const name = (n) => (n === us ? 'We' : `${n}${names.get(n) ? ` (${names.get(n)})` : ''}`);
  const tips = [];

  // The headline.
  if (p >= 0.75)
    tips.push({ kind: 'plan', title: 'We’re favored', text: `We should win by about ${margin} on paper. Play our normal game and stay clean: fouls hand them points, and they’re the easiest way to lose this one. No need for defense.` });
  else if (p >= 0.58)
    tips.push({ kind: 'plan', title: 'Slight edge to us', text: `We’re ahead by about ${margin} on paper, which isn’t much. A clean auto and finishing endgame keep the lead.` });
  else if (p > 0.42)
    tips.push({ kind: 'plan', title: 'Toss-up', text: 'Could go either way. Small things decide close matches: a clean auto, a full endgame, and no fouls.' });
  else if (p > 0.25)
    tips.push({ kind: 'plan', title: 'We’re the underdog', text: `They’re ahead by about ${-margin} on paper. We need a great match from both robots, or to slow down their best scorer.` });
  else tips.push({ kind: 'plan', title: 'Long shot', text: `They’re ahead by about ${-margin} on paper. Go for our best score, and any ranking point bonuses we can still reach.` });

  // Offense or defense: one of us could slow down their best scorer in
  // teleop. Good defense takes away about 40% of a robot's teleop points;
  // the defender gives up its own teleop points to do it.
  const carry = [...theirs.teams].sort((a, b) => (b.power?.tot || 0) - (a.power?.tot || 0))[0];
  const defender = [...ours.teams].sort((a, b) => (a.power?.dc ?? a.power?.tot ?? 0) - (b.power?.dc ?? b.power?.tot ?? 0))[0];
  const carryDc = carry?.power?.dc ?? (carry?.power?.tot != null ? carry.power.tot * 0.6 : null);
  const defDc = defender?.power?.dc ?? (defender?.power?.tot != null ? defender.power.tot * 0.6 : null);
  if (p < 0.58 && carry && defender && carryDc != null && defDc != null && ours.teams.length > 1) {
    const stops = round(carryDc * 0.4);
    const costs = round(defDc);
    const who = defender.n === us ? 'We' : name(defender.n);
    if (stops > costs + 3)
      tips.push({
        kind: 'defense',
        title: 'Think about defense',
        text: `${who} could defend ${name(carry.n)} in teleop. They score about ${round(carryDc)} in teleop; slowing them down saves about ${stops}, more than the ${costs} ${defender.n === us ? 'we' : 'they'}’d score. Stay inside the game manual’s defense rules: fouls give them points.`,
      });
    else
      tips.push({
        kind: 'offense',
        title: 'Play offense',
        text: `Scoring beats defense here: ${defender.n === us ? 'we' : name(defender.n)} score about ${costs} in teleop, and defending ${name(carry.n)} would only save about ${stops}.`,
      });
  }

  // Auto.
  if (ours.auto != null && theirs.auto != null) {
    const d = round(ours.auto - theirs.auto);
    if (d <= -8) tips.push({ kind: 'auto', title: 'Their auto is stronger', text: `About ${-d} more points in auto. Run our most reliable auto; we’ll need to make it up in teleop.` });
    else if (d >= 8) tips.push({ kind: 'auto', title: 'Our auto is stronger', text: `About ${d} more points in auto. A clean auto gives us an early lead, so don’t risk it.` });
  }

  // Endgame: when it's worth more than the expected margin, it decides the match.
  if (ours.eg != null && theirs.eg != null && ours.eg + theirs.eg > 0) {
    const top = Math.max(ours.eg, theirs.eg);
    if (Math.abs(margin) <= top)
      tips.push({ kind: 'endgame', title: 'Endgame could decide it', text: `It’s worth about ${round(ours.eg)} for us and ${round(theirs.eg)} for them, more than the expected gap. Leave enough time for it.` });
  }

  // A partner who scores much more than us.
  const partner = ours.teams.filter((t) => t.n !== us).sort((a, b) => (b.power?.tot || 0) - (a.power?.tot || 0))[0];
  const me = ours.teams.find((t) => t.n === us);
  if (partner && me?.power && partner.power && partner.power.tot > me.power.tot * 1.3)
    tips.push({ kind: 'partner', title: 'Our partner is the big scorer', text: `${name(partner.n)} scores about ${round(partner.power.tot)} a match. Give them room, and agree before queueing on who does what.` });
  else if (partner && me?.power && partner.power && me.power.tot > partner.power.tot * 1.3)
    tips.push({ kind: 'partner', title: 'We’re the big scorer', text: `We score about ${round(me.power.tot)} to ${name(partner.n)}’s ${round(partner.power.tot)}. Plan with them so they don’t get in our way.` });

  if (pred.guessed.length)
    tips.push({ kind: 'data', title: 'Rough guess', text: `FTCScout has no stats yet for ${pred.guessed.join(', ')}, so ${pred.guessed.length === 1 ? 'it counts' : 'they count'} as a typical team here.` });
  return tips;
}
