import * as D from '../../../../functions/shared/dots.js';
import { firstName } from './common.js';

// Dots and boxes: tap the gap between two dots to draw a line there. Drawn
// lines and closed boxes take the color of who drew or closed them.
const GAP = 22;
const PAD = 6;
const SIZE = PAD * 2 + GAP * D.N;
const dot = (r, c) => [PAD + c * GAP, PAD + r * GAP];
function lineEnds(l) {
  if (l < 20) {
    const r = Math.floor(l / D.N);
    const c = l % D.N;
    return [dot(r, c), dot(r, c + 1)];
  }
  const k = l - 20;
  const r = Math.floor(k / 5);
  const c = k % 5;
  return [dot(r, c), dot(r + 1, c)];
}
export function DotsBoard({ st, play, pending, small }) {
  const pend = pending != null ? +pending : -1;
  const lines = [];
  const hits = [];
  for (let l = 0; l < D.LINES; l++) {
    const [[x1, y1], [x2, y2]] = lineEnds(l);
    const by = l === pend ? String(st.turn) : st.lines[l];
    if (by !== '.') lines.push(<line key={l} x1={x1} y1={y1} x2={x2} y2={y2} className={`dt-line s${by}${st.last === l ? ' last' : ''}${l === pend ? ' pending' : ''}`} />);
    else if (play)
      hits.push(
        <g key={l} className="dt-hit" role="button" tabIndex={0} aria-label={`Draw line ${l}`} data-line={l} onClick={() => play(String(l))} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && play(String(l))}>
          <rect x={Math.min(x1, x2) - (x1 === x2 ? 6 : -3)} y={Math.min(y1, y2) - (y1 === y2 ? 6 : -3)} width={x1 === x2 ? 12 : GAP - 6} height={y1 === y2 ? 12 : GAP - 6} />
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
        </g>,
      );
  }
  const boxes = [];
  for (let k = 0; k < D.N * D.N; k++) {
    const by = st.boxes[k];
    if (by === '.') continue;
    const [x, y] = dot(Math.floor(k / D.N), k % D.N);
    boxes.push(<rect key={k} x={x + 2} y={y + 2} width={GAP - 4} height={GAP - 4} rx="2" className={`dt-box s${by}${(st.made || []).includes(k) ? ' new' : ''}`} />);
  }
  const dots = [];
  for (let r = 0; r <= D.N; r++) for (let c = 0; c <= D.N; c++) dots.push(<circle key={`${r}-${c}`} cx={dot(r, c)[0]} cy={dot(r, c)[1]} r="2.2" className="dt-dot" />);
  return (
    <svg className={`dt-board${small ? ' small' : ''}${play ? ' live' : ''}`} viewBox={`0 0 ${SIZE} ${SIZE}`} role={play ? 'group' : 'img'} aria-label="Dots and boxes">
      {boxes}
      {lines}
      {hits}
      {dots}
    </svg>
  );
}
const nameOf = (g, side) => (side === 0 ? g.first : g.first === g.a ? g.b : g.a);
export const dots = {
  Board: DotsBoard,
  score: (g) => {
    const [a, b] = D.count(g.st.boxes);
    return `Blue ${a} · Orange ${b} (of 16)`;
  },
  status: (g) => ((g.st.made || []).length && g.status === 'playing' ? 'A box! Go again' : ''),
  urgent: (g) => (g.st.made || []).length > 0,
  note: (g) => ((g.st.made || []).length && g.status === 'playing' ? `${firstName(nameOf(g, g.st.turn))} closed a box and goes again.` : ''),
  rules: 'Draw a line between two dots. Close a box to keep it and go again.',
};
