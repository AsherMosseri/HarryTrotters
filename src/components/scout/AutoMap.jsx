// Scout 2.0 (4.0): mapping a robot's auto on the BIOBUZZ field, and every
// auto a team ran on its page. Tap the start spot, then drag the path with a
// finger (smoothed as you lift it), or tap a spot to drive straight there.
// "Scored here" and "Parked here" drop a mark where the robot is. Undo takes
// back the last step; Flip side turns it around for the other alliance.
// Paths are saved from the red side (functions/shared/scout2.js), so all of
// a team's autos line up on its page, whichever alliance they ran on.
import { useEffect, useRef, useState } from 'react';
import { WhenSure } from '../Waiting.jsx';
import { Icon } from '../shell/icons.jsx';
import { Overlay } from '../common.jsx';
import { useEscape } from '../../util.js';
import { animOn } from '../../motion.js';
import { useBack } from './backSteps.js';
import { Field } from '../learn/Field.jsx';
import { cleanScoutPath, mirrorPath, mirrorPoint, pairPts, pointAlong, startCounts, startsFor, tidyStroke } from '../../../functions/shared/scout2.js';

const F = 144;
const ptsAttr = (pts) => pts.map((p) => p.join(',')).join(' ');
// A saved path (red side, flat) as drawn on the alliance's side.
function onSide(path, alliance) {
  if (!path) return { points: [], marks: [], start: '' };
  const pts = pairPts(path.pts);
  const blue = alliance === 'blue';
  return {
    points: blue ? mirrorPath(pts) : pts,
    marks: (path.marks || []).map((m) => {
      const [x, y] = blue ? mirrorPoint([m.x, m.y]) : [m.x, m.y];
      return { ...m, x, y };
    }),
    start: path.start || '',
  };
}

// The small field in the Auto phase: the path so far, and the button to map it.
// small: one plain button (while counting, next to Undo). onOpen(true or
// false): the editor opened or closed.
export function AutoMapButton({ path, alliance, onChange, small = false, onOpen = null }) {
  const [open, setOpened] = useState(false);
  const setOpen = (on) => {
    setOpened(on);
    onOpen?.(on);
  };
  const shown = onSide(path, path?.alliance || alliance);
  return (
    <div className={`s2-automap${small ? ' small' : ''}`} data-tour="scout-automap">
      <button type="button" className={small ? 'btn s2-automap-small' : 's2-automap-btn'} onClick={() => setOpen(true)}>
        {small ? (
          <>
            <Icon name={path ? 'check' : 'route'} size={18} /> {path ? 'Auto drawn' : 'Draw the auto'}
          </>
        ) : path ? (
          <Field plain className="s2-mini" label="The auto you drew">
            <polyline points={ptsAttr(shown.points)} className="s2-path" />
            {shown.marks.map((m, i) => (
              <circle key={i} cx={m.x} cy={m.y} r={3.6} className={`s2-mark ${m.k}`} />
            ))}
          </Field>
        ) : (
          <span className="s2-automap-empty" aria-hidden="true">
            <Icon name="route" size={22} />
          </span>
        )}
        {!small && (
          <>
            <span className="s2-automap-text">
              <b>{path ? 'Auto drawn' : 'Draw the auto'}</b>
              <span className="muted small">{path ? 'Tap to change it' : 'Show where it drove, with one finger'}</span>
            </span>
            <Icon name="chevron" size={18} />
          </>
        )}
      </button>
      {open && (
        <AutoMapEditor
          initial={path}
          alliance={path?.alliance || alliance}
          onClose={() => setOpen(false)}
          onDone={(p) => {
            onChange(p);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

export function AutoMapEditor({ initial, alliance: startAlliance = 'red', onClose, onDone }) {
  useEscape(onClose);
  useBack(onClose);
  const first = onSide(initial, startAlliance);
  const [alliance, setAlliance] = useState(startAlliance === 'blue' ? 'blue' : 'red');
  const [start, setStart] = useState(first.start);
  const [points, setPoints] = useState(first.points);
  const [marks, setMarks] = useState(first.marks);
  const [steps, setSteps] = useState([]); // what each step added: { pts, marks }
  const [live, setLive] = useState([]); // the stroke under the finger
  const svgRef = useRef(null);
  const drag = useRef(null);

  const end = points[points.length - 1];
  const starts = startsFor(alliance);
  const toField = (e) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [Math.max(0, Math.min(F, p.x)), Math.max(0, Math.min(F, p.y))];
  };
  const pickStart = (s) => {
    setStart(s.id);
    setPoints([[s.x, s.y]]);
    setMarks([]);
    setSteps([]);
  };
  const down = (e) => {
    if (!end) return;
    const p = toField(e);
    drag.current = { from: p, at: performance.now(), pts: [end, p], moved: 0, near: Math.hypot(p[0] - end[0], p[1] - end[1]) < 22 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  };
  const move = (e) => {
    const g = drag.current;
    if (!g) return;
    const p = toField(e);
    const last = g.pts[g.pts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5) return;
    g.moved += Math.hypot(p[0] - last[0], p[1] - last[1]);
    if (g.near) {
      g.pts.push(p);
      if (g.pts.length > 600) g.pts.shift();
      setLive([...g.pts]);
    }
  };
  const up = (e) => {
    const g = drag.current;
    drag.current = null;
    setLive([]);
    if (!g) return;
    let add;
    if (g.near && g.moved > 4) add = tidyStroke(g.pts).slice(1);
    else if (g.moved <= 4) {
      // A tap: drive straight there.
      const p = e ? toField(e) : g.from;
      if (Math.hypot(p[0] - end[0], p[1] - end[1]) < 3) return;
      add = [[Math.round(p[0]), Math.round(p[1])]];
    } else return;
    if (!add.length) return;
    const room = 80 - points.length;
    add = add.slice(0, Math.max(0, room));
    if (!add.length) return;
    setPoints((p) => [...p, ...add]);
    setSteps((s) => [...s, { pts: add.length, marks: 0 }]);
  };
  const mark = (k) => {
    if (!end || marks.length >= 12) return;
    setMarks((m) => [...m, { x: Math.round(end[0]), y: Math.round(end[1]), k }]);
    setSteps((s) => [...s, { pts: 0, marks: 1 }]);
  };
  const undo = () => {
    const last = steps[steps.length - 1];
    if (!last) return;
    setSteps((s) => s.slice(0, -1));
    if (last.pts) setPoints((p) => p.slice(0, p.length - last.pts));
    if (last.marks) setMarks((m) => m.slice(0, m.length - last.marks));
  };
  const clear = () => {
    setPoints((p) => p.slice(0, 1));
    setMarks([]);
    setSteps([]);
  };
  const flip = () => {
    setAlliance((a) => (a === 'blue' ? 'red' : 'blue'));
    setPoints((p) => mirrorPath(p));
    setMarks((m) => m.map((x) => ({ ...x, ...Object.fromEntries([['x', F - x.x], ['y', F - x.y]]) })));
  };
  const done = () => onDone(points.length > 1 || marks.length ? cleanScoutPath({ alliance, start, points, marks }) : null);

  return (
    <Overlay>
      <div className="s2-sheet" role="dialog" aria-modal="true" aria-label="Draw the auto">
        <div className="s2-sheet-top">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <h2>
            Draw the auto <span className={`s2-al-tag ${alliance}`}>{alliance === 'blue' ? 'Blue' : 'Red'}</span>
          </h2>
          <button className="btn primary" onClick={done}>
            Done
          </button>
        </div>
        <p className="s2-sheet-help">
          {!end ? (
            <>
              <b>Tap where it started</b> on the {alliance === 'blue' ? 'blue (right)' : 'red (left)'} side.
            </>
          ) : (
            <>Drag from the robot to draw. Tap a spot to drive straight there.</>
          )}
        </p>
        <div className="s2-sheet-field">
          <Field plain svgRef={svgRef} onDown={down} onMove={move} onUp={up} label="Draw the robot’s auto on the field">
            {points.length > 1 && <polyline points={ptsAttr(points)} className="s2-path big" />}
            {live.length > 1 && <polyline points={ptsAttr(live)} className="s2-path live" />}
            {!end &&
              starts.map((s) => (
                <g key={s.id} className={`lq-f-start s2-start ${alliance}`} onPointerDown={(e) => (e.stopPropagation(), pickStart(s))}>
                  <rect x={s.x - 9} y={s.y - 9} width={18} height={18} rx={2.5} />
                  <text x={s.x} y={s.y + 1.4} textAnchor="middle">
                    START
                  </text>
                </g>
              ))}
            {end && (
              <g transform={`translate(${end[0]} ${end[1]})`} className={`lq-f-robot s2-robot ${alliance}`}>
                <rect x={-9} y={-9} width={18} height={18} rx={2.5} />
                <path d="M-4 0h8M0 -4v8" />
              </g>
            )}
            {/* Marks on top of the robot, so "Parked here" shows where it stopped. */}
            {marks.map((m, i) => (
              <g key={i} transform={`translate(${m.x} ${m.y})`} className={`s2-mark-g ${m.k}`}>
                <circle r={4.6} className={`s2-mark ${m.k}`} />
                <text y={1.6} textAnchor="middle">
                  {m.k === 'park' ? 'P' : '★'}
                </text>
              </g>
            ))}
          </Field>
        </div>
        <div className="s2-sheet-tools">
          <button className="btn s2-tool" onClick={() => mark('score')} disabled={!end}>
            ★ Scored here
          </button>
          <button className="btn s2-tool" onClick={() => mark('park')} disabled={!end}>
            P Parked here
          </button>
          <button className="btn s2-tool" onClick={undo} disabled={!steps.length}>
            <Icon name="rotateCcw" size={16} /> Undo
          </button>
          <button className="btn s2-tool" onClick={clear} disabled={points.length < 2 && !marks.length}>
            Clear
          </button>
          <button className="btn s2-tool" onClick={flip}>
            <Icon name="repeat" size={16} /> Flip side
          </button>
          {end && (
            <button className="btn s2-tool" onClick={() => (setPoints([]), setMarks([]), setSteps([]), setStart(''))}>
              New start
            </button>
          )}
        </div>
      </div>
    </Overlay>
  );
}

// Every auto a team ran, laid over each other (from the red side), with a
// replay that drives them all at once, and the start spot it used most.
export function PathsView({ paths, compact = false }) {
  const [t, setT] = useState(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const list = paths.map((p) => ({ ...p, pts: pairPts(p.path.pts) })).filter((p) => p.pts.length);
  const replay = () => {
    cancelAnimationFrame(raf.current);
    if (!animOn('move')) return setT(1);
    const t0 = performance.now();
    const tick = (now) => {
      const f = Math.min(1, (now - t0) / 3200);
      setT(f);
      if (f < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  const starts = startCounts(list.map((p) => p.path));
  if (!list.length) return compact ? null : <p className="sc-empty"><WhenSure of={['?ScoutEntries', '?ScoutData']}>No autos drawn yet. Draw one while you count a match, or after.</WhenSure></p>;
  return (
    <div className={`s2-paths${compact ? ' compact' : ''}`}>
      <Field plain label={`${list.length} ${list.length === 1 ? 'auto' : 'autos'} drawn, from the red side`}>
        {list.map((p, i) => (
          <g key={p.id || i} className={`s2-pathset ${p.src}`}>
            <polyline points={ptsAttr(p.pts)} className="s2-path over" />
            {(p.path.marks || []).map((m, k) => (
              <circle key={k} cx={m.x} cy={m.y} r={3.2} className={`s2-mark ${m.k}`} />
            ))}
            <circle cx={p.pts[0][0]} cy={p.pts[0][1]} r={3} className="s2-start-dot" />
            {t != null && (() => {
              const at = pointAlong(p.pts, t);
              return at ? <rect x={at[0] - 6} y={at[1] - 6} width={12} height={12} rx={2} className="s2-ghost" /> : null;
            })()}
          </g>
        ))}
      </Field>
      {!compact && (
        <div className="s2-paths-side">
          <button className="btn" onClick={replay}>
            <Icon name="play" size={16} /> Replay
          </button>
          {starts.length > 0 && (
            <p className="small">
              Starts most at <b>{starts[0].label}</b>
              <span className="muted">
                {' '}
                ({starts[0].n} of {list.length})
              </span>
            </p>
          )}
          <p className="muted tiny">Shown from the red side. ★ scored, P parked.</p>
        </div>
      )}
    </div>
  );
}
