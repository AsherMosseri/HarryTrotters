import { useState } from 'react';
import { Icon } from './shell/icons.jsx';
import { pctOf } from '../../functions/shared/forecast.js';

// Match predictions and how to read the numbers (functions/shared/forecast.js
// has the math): the win-chance bar, the score by period, strategy tips, a
// W-L-T record that says what it is, and "How to read this" panels.

const r = (v) => (v == null ? '–' : String(Math.round(v)));

// A record with its legend right next to it: "4-1-0 W-L-T".
export function Record({ w = 0, l = 0, t = 0, className = '' }) {
  const words = `${w} ${w === 1 ? 'win' : 'wins'}, ${l} ${l === 1 ? 'loss' : 'losses'}, ${t} ${t === 1 ? 'tie' : 'ties'}`;
  return (
    <span className={`rec ${className}`} title={words} aria-label={words}>
      <span className="mono" aria-hidden="true">
        {w}-{l}-{t}
      </span>
      <span className="rec-k" aria-hidden="true">
        W-L-T
      </span>
    </span>
  );
}

// Who's likely to win: a red/blue bar split by the chances, and the
// predicted score. `side`: our alliance in one of our matches.
export function WinBar({ pred, side = '', compact = false }) {
  if (!pred) return null;
  const red = pctOf(pred.redWin);
  const blue = 100 - red;
  const ours = side === 'red' ? red : side === 'blue' ? blue : null;
  const lead = red >= blue ? 'red' : 'blue';
  return (
    <div className={`wb${compact ? ' compact' : ''}`}>
      {!compact && (
        <p className="wb-head">
          {ours != null ? (
            <>
              <b className="mono">{ours}%</b> chance we win
            </>
          ) : (
            <>
              {lead === 'red' ? 'Red' : 'Blue'} <b className="mono">{lead === 'red' ? red : blue}%</b> to win
            </>
          )}
          <span className="wb-score mono">
            ≈ <span className="red">{r(pred.red.tot)}</span>–<span className="blue">{r(pred.blue.tot)}</span>
          </span>
        </p>
      )}
      <div className="wb-bar" role="img" aria-label={`Red ${red}% to win, blue ${blue}%. Predicted score ${r(pred.red.tot)} to ${r(pred.blue.tot)}.`}>
        <span className="wb-red" style={{ width: `${red}%` }}>
          {!compact && red >= 12 ? `${red}%` : ''}
        </span>
        <span className="wb-blue" style={{ width: `${blue}%` }}>
          {!compact && blue >= 12 ? `${blue}%` : ''}
        </span>
      </div>
      {!compact && (
        <p className="wb-note muted small">
          {pred.sure === 'rough'
            ? 'Rough guess: some teams have no stats yet.'
            : pred.measured
              ? 'From OPR, with how much this event’s matches swing.'
              : 'From OPR. Gets sharper once 8 matches are played here.'}
        </p>
      )}
    </div>
  );
}

// The score by period: predicted (≈) and, once played, the real one from
// FTC Events. When FTC Events doesn't split endgame out, it's shown inside
// teleop for both.
export function PartsTable({ pred, score }) {
  const parts = score?.parts || null;
  const joined = parts && (parts.red?.endgame == null || parts.blue?.endgame == null);
  const p = (c, k) => {
    const a = pred?.[c];
    if (!a) return null;
    if (k === 'tot') return a.tot;
    if (k === 'dc' && joined) return a.dc != null && a.eg != null ? a.dc + a.eg : null;
    return a[k];
  };
  const real = (c, k) => {
    if (!score) return null;
    if (k === 'tot') return score[c];
    const x = parts?.[c];
    if (!x) return null;
    return { auto: x.auto, dc: x.teleop, eg: x.endgame, foul: x.foul }[k] ?? null;
  };
  const rows = [
    ['auto', 'Auto'],
    ['dc', joined ? 'Teleop + endgame' : 'Teleop'],
    ...(joined ? [] : [['eg', 'Endgame']]),
    ...(score ? [['foul', 'Penalty points']] : []),
    ['tot', 'Total'],
  ];
  const any = rows.some(([k]) => ['red', 'blue'].some((c) => p(c, k) != null || real(c, k) != null));
  if (!any) return null;
  return (
    <table className="pt">
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">Part</span>
          </th>
          <th scope="col" className="red">
            Red
          </th>
          <th scope="col" className="blue">
            Blue
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, label]) => (
          <tr key={k} className={k === 'tot' ? 'tot' : ''}>
            <th scope="row">{label}</th>
            {['red', 'blue'].map((c) => {
              const v = real(c, k);
              const e = k === 'foul' ? null : p(c, k);
              return (
                <td key={c} className="mono">
                  {v != null ? <b>{v}</b> : e != null ? <span>≈{r(e)}</span> : '–'}
                  {v != null && e != null && <span className="pt-was">≈{r(e)}</span>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const TIP_ICON = { plan: 'target', defense: 'shield', offense: 'flame', auto: 'robot', endgame: 'clock', partner: 'team', data: 'info' };
export function Tips({ tips }) {
  if (!tips?.length) return null;
  return (
    <ul className="tips">
      {tips.map((t) => (
        <li key={t.kind} className={`tip ${t.kind}`}>
          <Icon name={TIP_ICON[t.kind] || 'sparkle'} size={18} />
          <span>
            <b>{t.title}.</b> {t.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------- How to read this ----------
const HELP = {
  record: [
    'Record (W-L-T)',
    'Wins, losses and ties, in that order. 4-1-0 means 4 wins, 1 loss and no ties. Alliances change every match, so a record says as much about a team’s partners as about the team.',
  ],
  rank: [
    'Place and RP',
    '#3 is the team’s place at this event, from FTC Events. Places are sorted by ranking points (RP, shown per match), which come from wins plus the game’s bonus goals, so a team with fewer wins can still be ahead.',
  ],
  won: [
    'Won (%)',
    'The share of this season’s matches the team’s alliance won. A tie counts as half. Useful, but it depends on partners: OPR says more about the robot itself.',
  ],
  opr: [
    'OPR',
    'Offensive power rating: about how many points a team adds to its alliance in a match, worked out from every alliance score it was part of. Penalty points are left out. Higher is better; “#120 in the world” compares it with every team this season. Auto, Teleop and Endgame are the same thing for each part of the match.',
  ],
  predict: [
    'Predicted score and win chance',
    'An alliance’s predicted score is its teams’ OPRs added up: this event’s OPR once a team has played 4 matches here, before that its season OPR. When FTCScout is behind or not answering, the app works out this event’s OPR itself from the official scores. The win chance is how often an alliance that far ahead on paper wins, given how much matches swing (measured from this event once 8 matches are played). 70% still loses 3 times in 10, so it’s a guide, not a promise.',
  ],
  parts: [
    'The score by part',
    'Real scores come from FTC Events: Auto, Teleop and Endgame (when FTC Events splits endgame out; otherwise it’s counted in Teleop). Penalty points are what the other alliance gave them by fouling. ≈ numbers are the prediction, so you can see where a match beat or missed it.',
  ],
  strategy: [
    'Strategy tips',
    'Tips come only from the numbers: who’s stronger in auto, teleop and endgame, and whether slowing their best scorer would save more points than our defender would score (good defense is counted as taking about 40% of a robot’s teleop points). They don’t know the game’s rules or how a robot is doing today. Check the game manual’s defense rules, and the drive coach decides.',
  ],
  updates: [
    'Where it comes from and when it updates',
    'Schedules, scores and places come from FTC Events; season stats and OPR from FTCScout, and this event’s OPR also from the official scores (so predictions work even when FTCScout is slow). In competition mode they update by themselves: FTC Events every 3 minutes, FTCScout every 15 to 30 minutes. Our official scores go into the match log on their own; a score typed in by hand always wins.',
  ],
};

// An "i" button that opens the explanation of the numbers right there.
export function Explain({ topics = Object.keys(HELP), label = 'How to read this' }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`explain${open ? ' open' : ''}`}>
      <button className="text-btn explain-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name="info" size={16} /> {open ? 'Hide' : label}
      </button>
      {open && (
        <dl className="explain-list">
          {topics
            .filter((k) => HELP[k])
            .map((k) => (
              <div key={k}>
                <dt>{HELP[k][0]}</dt>
                <dd>{HELP[k][1]}</dd>
              </div>
            ))}
        </dl>
      )}
    </div>
  );
}
