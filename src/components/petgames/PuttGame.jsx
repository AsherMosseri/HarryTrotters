import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Pu from '../../petgames/putt.js';
import { BALL_R, PUTT_COUNT, PUTT_H, PUTT_INF_SPARE, PUTT_W, buildPuttInf, puttHole, puttRules, spareAfter } from '../../../functions/shared/petPutt.js';
import { DIFFS, modeName } from '../../../functions/shared/petModes.js';
import { play, wake } from '../../petgames/sfx.js';
import { ModeChip } from './ModePicker.jsx';
import { GamePet, PausePanel, SoundButton, soundOf } from './ArcadeParts.jsx';
import { Icon } from '../shell/icons.jsx';
import { movingOn, useFitCanvas, useFrames, useHoldXp, useNoScroll, useOnHide, useSay } from './kit.js';
import { isTouch } from '../../util.js';

// Pet Putt (3.6): mini golf with your pet, top down. Pull back anywhere on
// the screen to aim (the shot goes the other way), the further the harder,
// and let go to putt; the dotted guide shows where the ball starts to roll
// (shorter on the harder difficulties). Keys: Left and Right aim, Up and
// Down set the power, Space putts. The physics is src/petgames/putt.js.
//
// A difficulty plays one hole at a time (the parent keys this by hole and
// mode, like Rally's levels); Infinite plays new holes, one after another,
// until the spare strokes run out.

const PET = 10; // the pet's size in world units
const PULL = 40; // world units of pull for full power
const newSeed = () => (((Date.now() ^ (Math.random() * 4294967296)) >>> 0) % 4294967295) + 1;

// What a hole's score is called.
export function scoreName(strokes, par) {
  if (strokes === 1) return 'Hole in one!';
  const d = strokes - par;
  return d <= -3 ? 'Albatross!' : d === -2 ? 'Eagle!' : d === -1 ? 'Birdie!' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : `${d} over par`;
}

export default function PuttGame({ pet, photo, stage, chubby, mode = 'normal', level: n, best, settings, setSettings, onEnd, onQuit, onLevel }) {
  const infinite = mode === 'infinite';
  const wrap = useRef(null);
  const canvas = useRef(null);
  const sprite = useRef(null);
  const [size, live] = useFitCanvas(wrap, canvas);
  // Infinite's run: its course seed, which hole, the spare strokes, holes sunk, time.
  const run = useRef(null);
  if (!run.current) run.current = { seed: newSeed(), k: 0, spare: PUTT_INF_SPARE, cleared: 0, ms: 0 };
  const holeOf = useCallback(() => (infinite ? buildPuttInf(run.current.seed, run.current.k) : puttHole(n)), [infinite, n]);
  const game = useRef(null);
  if (!game.current) game.current = Pu.newPutt({ hole: holeOf(), mode, k: run.current.k, spare: run.current.spare });
  const acc = useRef(0);
  const aim = useRef({ on: false, angle: -Math.PI / 2, power: 0.5, from: null, keys: false });
  const [hud, setHud] = useState({ status: 'aim', strokes: 0, k: 0, spare: PUTT_INF_SPARE, cleared: 0 });
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const ended = useRef(false);
  const before = useRef(best);
  const fx = useRef({ sunkAt: 0, hop: 0 });
  const sound = useRef(soundOf(settings));
  sound.current = soundOf(settings);
  useNoScroll(wrap);

  const newHole = useCallback(() => {
    game.current = Pu.newPutt({ hole: holeOf(), mode, k: run.current.k, spare: run.current.spare });
    aim.current = { on: false, angle: -Math.PI / 2, power: 0.5, from: null, keys: false };
    acc.current = 0;
    fx.current = { sunkAt: 0, hop: 0 };
    const r = run.current;
    setHud({ status: 'aim', strokes: 0, k: r.k, spare: r.spare, cleared: r.cleared });
  }, [holeOf, mode]);
  const fresh = useCallback(() => {
    before.current = best;
    ended.current = false;
    if (infinite) run.current = { seed: newSeed(), k: 0, spare: PUTT_INF_SPARE, cleared: 0, ms: 0 };
    pausedRef.current = false;
    setPaused(false);
    newHole();
  }, [best, infinite, newHole]);

  const pause = useCallback((on) => {
    pausedRef.current = on;
    setPaused(on);
    aim.current.on = false;
  }, []);
  useOnHide(() => {
    if (game.current?.status === 'roll' || game.current?.status === 'aim') pause(true);
  });

  const shoot = useCallback(() => {
    const g = game.current;
    const a = aim.current;
    if (pausedRef.current || !Pu.canPutt(g) || a.power < 0.04) return false;
    wake();
    const ok = Pu.putt(g, a.angle, a.power);
    a.on = false;
    a.keys = false;
    return ok;
  }, []);

  // Keys: Left / Right aim (Shift: finer), Up / Down power, Space or Enter putts, P or Escape pauses.
  useEffect(() => {
    const down = (e) => {
      const g = game.current;
      const a = aim.current;
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (g.status === 'aim' || g.status === 'roll') {
          e.preventDefault();
          e.stopPropagation();
          pause(!pausedRef.current);
        }
        return;
      }
      if (pausedRef.current) {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          pause(false);
        }
        return;
      }
      const step = e.shiftKey ? 0.5 : 2;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') a.angle -= (step * Math.PI) / 180;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') a.angle += (step * Math.PI) / 180;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') a.power = Math.min(1, a.power + (e.shiftKey ? 0.01 : 0.03));
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') a.power = Math.max(0.05, a.power - (e.shiftKey ? 0.01 : 0.03));
      else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat && a.keys) shoot();
        else a.keys = true;
        return;
      } else return;
      e.preventDefault();
      a.keys = true;
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [pause, shoot]);

  useFrames((dt) => {
    const g = game.current;
    const { w, h, dpr } = live.current;
    if (!h || !canvas.current) return;
    wrap.current.pgState = g; // read by the Playwright check (scripts) only
    wrap.current.pgRun = run.current;
    const calm = !movingOn();
    if (!pausedRef.current) {
      // The scripted check can putt for itself.
      const auto = Pu.canPutt(g) && wrap.current.pgAuto?.(g);
      if (auto) {
        aim.current.angle = auto.angle;
        aim.current.power = auto.power;
        Pu.putt(g, auto.angle, auto.power);
      }
      acc.current += dt;
      let k = 0;
      const was = g.status;
      while (acc.current >= Pu.DT && k < 40) {
        Pu.step(g);
        acc.current -= Pu.DT;
        k++;
      }
      if (infinite && g.status !== 'sunk' && g.status !== 'out') run.current.ms += dt * 1000;
      for (const e of g.events.splice(0)) {
        if (e.type === 'putt') play('putt', sound.current, e.power);
        else if (e.type === 'bonk') play('wall', sound.current, Math.min(1, e.hard / 120));
        else if (e.type === 'sunk') play('sunk', sound.current);
        else if (e.type === 'pit') play('splash', sound.current);
        else if (e.type === 'out') play('over', sound.current);
      }
      if (g.status !== was || g.strokes !== hud.strokes) {
        if (g.status === 'sunk' && was !== 'sunk') {
          fx.current.sunkAt = performance.now();
          const r = run.current;
          if (infinite) {
            r.cleared++;
            r.spare = spareAfter(r.spare, g.hole.par, g.strokes);
          } else onEnd?.({ hole: n, strokes: g.strokes, mode });
        }
        if (g.status === 'out' && infinite && !ended.current) {
          ended.current = true;
          const r = run.current;
          onEnd?.({ infinite: true, holes: r.cleared, ms: Math.max(1000, Math.round(r.ms)), seed: r.seed });
        }
        const r = run.current;
        setHud({ status: g.status, strokes: g.strokes, k: r.k, spare: r.spare, cleared: r.cleared });
      }
    }
    draw(canvas.current.getContext('2d'), g, w, h, dpr, aim.current, fx.current, calm, wrap.current);
    // The pet stands beside the ball while you aim, and by the cup when it drops.
    const el = sprite.current;
    if (el) {
      const v = viewOf(w, h, g.hole);
      const a = aim.current;
      const b = g.ball;
      let x;
      let y;
      if (g.status === 'roll' || g.status === 'out') {
        x = g.from[0] - Math.cos(a.angle) * 6 + Math.sin(a.angle) * 5;
        y = g.from[1] - Math.sin(a.angle) * 6 - Math.cos(a.angle) * 5;
      } else {
        x = b.x - Math.cos(a.angle) * 5 + Math.sin(a.angle) * 5;
        y = b.y - Math.sin(a.angle) * 5 - Math.cos(a.angle) * 5;
      }
      x = Math.max(PET / 2, Math.min(PUTT_W - PET / 2, x));
      y = Math.max(PET / 2, Math.min(PUTT_H - 2, y));
      let lift = 0;
      if (g.status === 'sunk' && !calm) lift = Math.abs(Math.sin((performance.now() - fx.current.sunkAt) / 160)) * 3;
      const px = PET * v.s;
      el.style.transform = `translate3d(${(v.sx(x) - px / 2).toFixed(1)}px, ${(v.sy(y - lift) - px * 0.8).toFixed(1)}px, 0)`;
    }
  });

  const g = game.current;
  const v = viewOf(size.w || 1, size.h || 1, g.hole);
  const px = Math.round(PET * v.s) || 32;
  const hole = g.hole;
  const st = hud.status;
  const sunk = st === 'sunk';
  const out = st === 'out';
  // Between the holes of an Infinite run it's still on.
  useHoldXp(!out && !(sunk && !infinite));
  const say = useSay();
  const showIntro = g.t < g.lock + 0.4 && st === 'aim' && !hud.strokes;
  const R = useMemo(() => puttRules(mode, hud.k), [mode, hud.k]);
  const tier = Math.min(DIFFS.length - 1, Math.floor(R.tier));
  const newBest = !infinite && sunk && (!before.current || hud.strokes < before.current);
  const infBest = infinite && out && hud.cleared > 0 && hud.cleared > (before.current || 0);
  const next = () => {
    if (infinite) {
      run.current.k++;
      newHole();
    } else onLevel(n + 1);
  };
  return (
    <div className="pg-play pg-putt">
      <div
        ref={wrap}
        className="pg-stage"
        onPointerDown={(e) => {
          if (e.target.closest('button') || pausedRef.current) return;
          e.preventDefault();
          wake();
          if (!Pu.canPutt(game.current)) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          aim.current = { ...aim.current, on: true, from: [e.clientX, e.clientY], id: e.pointerId, power: 0, keys: false };
        }}
        onPointerMove={(e) => {
          const a = aim.current;
          if (!a.on || a.id !== e.pointerId) return;
          const s = viewOf(live.current.w, live.current.h, game.current.hole).s;
          const dx = (a.from[0] - e.clientX) / s;
          const dy = (a.from[1] - e.clientY) / s;
          const d = Math.hypot(dx, dy);
          a.power = Math.min(1, d / PULL);
          if (d > 1.2) a.angle = Math.atan2(dy, dx);
        }}
        onPointerUp={(e) => {
          const a = aim.current;
          if (!a.on || a.id !== e.pointerId) return;
          if (a.power >= 0.04) shoot();
          a.on = false;
        }}
        onPointerCancel={() => (aim.current.on = false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvas} className="pg-canvas" aria-label={infinite ? `Pet Putt, Infinite, hole ${hud.k + 1}` : `Pet Putt, hole ${n}`} role="img" />
        <div ref={sprite} className="pg-sprite" style={{ width: px, height: px }} aria-hidden="true">
          <GamePet pet={pet} photo={photo} stage={stage} chubby={chubby} mood={out ? 'sad' : 'happy'} size={px} />
        </div>
        <div className="pg-hud">
          <button className="pg-hud-btn" onClick={() => (sunk || out ? onQuit() : pause(true))} aria-label={sunk || out ? (infinite ? 'Back to the games' : 'Back to the holes') : 'Pause'}>
            <Icon name={sunk || out ? 'left' : 'pause'} size={20} />
          </button>
          <div className="pr-top pu-top">
            <span className="pr-level">
              <b>{infinite ? `Hole ${hud.k + 1}` : `Hole ${n}`}</b> {!infinite && <span className="pr-name">{hole.name}</span>} <ModeChip mode={mode} />
              {infinite && <span className="pg-score-now"> now {modeName(DIFFS[tier]).toLowerCase()}</span>}
            </span>
            <span className="pr-times mono">
              Par {hole.par} · Strokes {hud.strokes}/{g.limit}
              {infinite ? ` · Spare ${Math.max(0, hud.spare)}` : best ? ` · best ${best}` : ''}
            </span>
          </div>
          <SoundButton settings={settings} setSettings={setSettings} />
        </div>
        {showIntro && !paused && (
          <div className="pu-intro" aria-live="polite">
            <b>{infinite ? `Hole ${hud.k + 1}` : `Hole ${n}: ${hole.name}`}</b>
            <span>
              Par {hole.par}
              {hole.tip ? ` · ${hole.tip}` : ''}
            </span>
          </div>
        )}
        {st === 'aim' && !hud.strokes && !showIntro && !paused && (
          <div className="pg-hint pu-hint">
            <b>Pull back to aim</b>
            <span>Drag back from anywhere, then let go. The further you pull, the harder the putt.</span>
            {mode === 'impossible' && <span className="pr-hint-sub">Impossible: brutal, but it can be beaten.</span>}
            {mode === 'nightmare' && <span className="pr-hint-sub">Nightmare: almost nobody will finish this.</span>}
          </div>
        )}
        {paused && (
          <PausePanel onResume={() => pause(false)} onRestart={fresh} onQuit={onQuit}>
            {infinite ? <span className="muted">Sunk {hud.cleared} so far</span> : <span className="muted">{hole.name}</span>}
          </PausePanel>
        )}
        {sunk && !infinite && (
          <div className="pg-panel" role="dialog" aria-label="Sunk">
            <b className="pg-panel-title">{newBest && best ? 'New best!' : scoreName(hud.strokes, hole.par)}</b>
            <span className="pg-panel-big mono">
              {hud.strokes} {hud.strokes === 1 ? 'stroke' : 'strokes'}
            </span>
            <span className="muted">
              Hole {n}, {hole.name} · par {hole.par} · {modeName(mode)}
              {!newBest && best ? ` · best ${best}` : ''}
            </span>
            {newBest && best ? <span className="muted small">{scoreName(hud.strokes, hole.par)}</span> : null}
            <div className="pg-panel-btns">
              {n < PUTT_COUNT ? (
                <button className="btn primary" onClick={next} autoFocus={!isTouch}>
                  Next hole
                </button>
              ) : (
                <span className="pg-champ">All {PUTT_COUNT} holes done!</span>
              )}
              <button className="btn" onClick={fresh}>
                {say('Play again', 'Again')}
              </button>
              <button className="btn" onClick={onQuit}>
                {say('Back', 'Holes')}
              </button>
            </div>
          </div>
        )}
        {sunk && infinite && (
          <div className="pg-panel" role="dialog" aria-label="Sunk">
            <b className="pg-panel-title">{scoreName(hud.strokes, hole.par)}</b>
            <span className="muted">
              {hud.strokes} {hud.strokes === 1 ? 'stroke' : 'strokes'} on a par {hole.par} · {hud.cleared} sunk · spare strokes {hud.spare}
            </span>
            <div className="pg-panel-btns">
              <button className="btn primary" onClick={next} autoFocus={!isTouch}>
                Next hole
              </button>
            </div>
          </div>
        )}
        {out && (
          <div className="pg-panel" role="dialog" aria-label="Out of strokes">
            <b className="pg-panel-title">{infBest ? 'New best!' : 'Out of strokes'}</b>
            {infinite ? (
              <>
                <span className="pg-panel-big mono">{hud.cleared}</span>
                <span className="muted">
                  {hud.cleared === 1 ? 'hole sunk' : 'holes sunk'} · {before.current && !infBest ? `best ${before.current}` : 'Infinite'}
                </span>
              </>
            ) : (
              <span className="muted pg-panel-body">
                {g.limit} strokes is the most for this hole at {modeName(mode)}. Try another line: walls bounce, and a softer putt is easier to stop.
              </span>
            )}
            <div className="pg-panel-btns">
              <button className="btn primary" onClick={fresh} autoFocus={!isTouch}>
                {say('Play again', 'Try again')}
              </button>
              <button className="btn" onClick={onQuit}>
                {infinite ? 'Back' : say('Back', 'Holes')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- the view ----------
// The hole as big as fits under the top bar: its own outline (and a
// little room around it), not the whole 100 × 150 it's laid out in.
const TOP = 78;
const BOUNDS = new WeakMap();
function boundsOf(hole) {
  if (!hole) return [0, 0, PUTT_W, PUTT_H];
  if (BOUNDS.has(hole)) return BOUNDS.get(hole);
  const pts = hole.floor.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const b = [Math.min(...xs) - 6, Math.min(...ys) - 6, Math.max(...xs) + 6, Math.max(...ys) + 6];
  BOUNDS.set(hole, b);
  return b;
}
function viewOf(w, h, hole) {
  const [x0, y0, x1, y1] = boundsOf(hole);
  const s = Math.max(1, Math.min((w - 12) / (x1 - x0), (h - TOP - 12) / (y1 - y0)));
  const ox = (w - (x1 + x0) * s) / 2;
  const oy = TOP + (h - TOP - (y1 + y0) * s) / 2;
  return { s, ox, oy, sx: (x) => ox + x * s, sy: (y) => oy + y * s };
}

const LOOK = {
  light: {
    lab: { out: '#c99a68', out2: '#b98a5a', floor: '#45a85e', floor2: '#3d9955', wall: '#c3cbd6', wall2: '#7f8a99', block: '#d9483c', block2: '#9f2d24' },
    field: { out: '#5d6878', out2: '#4a5462', floor: '#a3acb8', floor2: '#949eab', wall: '#eef3f8', wall2: '#8c96a3', block: '#3a4250', block2: '#f2b82e' },
  },
  dark: {
    lab: { out: '#5a4330', out2: '#4c3727', floor: '#2f7444', floor2: '#2a663c', wall: '#8c96a3', wall2: '#4a5462', block: '#a3362d', block2: '#6d1f19' },
    field: { out: '#262b34', out2: '#20242c', floor: '#4a5462', floor2: '#424b58', wall: '#a8b3c2', wall2: '#5d6878', block: '#1d222b', block2: '#c9971f' },
  },
};
const isDark = (el) => getComputedStyle(el).getPropertyValue('--pg-night').trim() === '1';
const TAU = Math.PI * 2;

function draw(ctx, g, w, h, dpr, aim, fx, calm, el) {
  const dark = (el.pgDark ??= isDark(el));
  const hole = g.hole;
  const C = LOOK[dark ? 'dark' : 'light'][hole.where === 'field' ? 'field' : 'lab'];
  const v = viewOf(w, h, hole);
  const { s } = v;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Around the hole: the bench top (wood) or the field's edge.
  ctx.fillStyle = C.out;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(s, s);
  const W0 = -v.ox / s;
  const W1 = (w - v.ox) / s;
  const H0 = -v.oy / s;
  const H1 = (h - v.oy) / s;
  ctx.fillStyle = C.out2;
  if (hole.where === 'field') {
    for (let x = Math.floor(W0 / 12) * 12; x < W1; x += 12) ctx.fillRect(x, H0, 0.35, H1 - H0);
    for (let y = Math.floor(H0 / 12) * 12; y < H1; y += 12) ctx.fillRect(W0, y, W1 - W0, 0.35);
  } else for (let y = Math.floor(H0 / 9) * 9; y < H1; y += 9) ctx.fillRect(W0, y, W1 - W0, 0.5);
  // The floor (the green).
  ctx.fillStyle = C.floor;
  for (const poly of hole.floor) {
    path(ctx, poly);
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  for (const poly of hole.floor) {
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (const p of poly.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
  }
  ctx.clip();
  ctx.fillStyle = C.floor2;
  for (let y = 0; y < PUTT_H; y += 8) ctx.fillRect(0, y, PUTT_W, 4);
  // Zones.
  const t = g.t;
  for (const z of hole.zones) zone(ctx, z, t, calm, dark);
  ctx.restore();
  // The tee mat and the cup with its flag.
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(hole.tee[0] - 4, hole.tee[1] - 3, 8, 6);
  const [cx, cy] = hole.cup;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(cx, cy + 0.3, g.R.cupR + 0.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#16181f';
  ctx.beginPath();
  ctx.arc(cx, cy, g.R.cupR, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 0.35;
  ctx.stroke();
  // Blocks, walls, posts.
  for (const b of hole.blocks) {
    path(ctx, b);
    ctx.fillStyle = C.block;
    ctx.fill();
    ctx.strokeStyle = C.block2;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    if (hole.where === 'lab') {
      // A toolbox handle.
      const xs = b.map((p) => p[0]);
      const ys = b.map((p) => p[1]);
      const mx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const my = (Math.min(...ys) + Math.max(...ys)) / 2;
      ctx.fillStyle = C.block2;
      ctx.fillRect(mx - 3, my - 0.5, 6, 1);
    }
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = C.wall2;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (const wl of hole.walls) {
    ctx.moveTo(wl[0], wl[1]);
    ctx.lineTo(wl[2], wl[3]);
  }
  ctx.stroke();
  ctx.strokeStyle = C.wall;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  for (const p of hole.posts) bolt(ctx, p.x, p.y, p.r);
  // Moving parts.
  for (const c of hole.carts) cart(ctx, Pu.cartAt(c, t, g.R.move));
  for (const sp of hole.spinners) spinner(ctx, sp, Pu.spinAngle(sp, t, g.R.move));
  // The flag (it leans away when the ball's close).
  const near = Math.hypot(g.ball.x - cx, g.ball.y - cy) < 12 || g.status === 'sunk';
  ctx.strokeStyle = '#e8ecf2';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  const fx2 = cx + (near ? 5 : 1.5);
  const fy2 = cy - (near ? 4 : 9);
  ctx.lineTo(fx2, fy2);
  ctx.stroke();
  ctx.fillStyle = '#ff8a1f';
  ctx.beginPath();
  ctx.moveTo(fx2, fy2);
  ctx.lineTo(fx2 + 5, fy2 + 1.4);
  ctx.lineTo(fx2 + 0.4, fy2 + 3);
  ctx.closePath();
  ctx.fill();
  // The aiming guide and the pull.
  const b = g.ball;
  const aiming = Pu.canPutt(g) && (aim.on || aim.keys) && aim.power >= 0.04;
  if (aiming) {
    // (Nightmare has no guide at all: only the pull.)
    const P = g.R.guide > 0 ? Pu.pathOf(g, aim.angle, aim.power, g.R.guide, 5) : { pts: [] };
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    let run = 0;
    for (let i = 1; i < P.pts.length; i++) {
      run += Math.hypot(P.pts[i][0] - P.pts[i - 1][0], P.pts[i][1] - P.pts[i - 1][1]);
      const a = Math.max(0.15, 1 - run / g.R.guide);
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(P.pts[i][0], P.pts[i][1], 0.55, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // The pull-back: a band behind the ball, colored by power.
    const pw = aim.power;
    const back = 4 + pw * 14;
    const col = pw < 0.5 ? `rgb(${Math.round(80 + pw * 2 * 175)},210,90)` : `rgb(255,${Math.round(210 - (pw - 0.5) * 2 * 150)},60)`;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - Math.cos(aim.angle) * back, b.y - Math.sin(aim.angle) * back);
    ctx.stroke();
    // The putter head.
    ctx.save();
    ctx.translate(b.x - Math.cos(aim.angle) * (BALL_R + 1 + pw * 3), b.y - Math.sin(aim.angle) * (BALL_R + 1 + pw * 3));
    ctx.rotate(aim.angle + Math.PI / 2);
    ctx.fillStyle = '#d7dde6';
    ctx.fillRect(-2.2, -0.6, 4.4, 1.2);
    ctx.restore();
  }
  // The ball.
  if (g.status !== 'sunk') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(b.x + 0.4, b.y + 0.5, BALL_R, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(150,160,175,0.6)';
    ctx.beginPath();
    ctx.arc(b.x + 0.4, b.y + 0.4, BALL_R * 0.55, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(b.x - 0.2, b.y - 0.2, BALL_R * 0.6, 0, TAU);
    ctx.fill();
  } else if (!calm) {
    // A little burst at the cup.
    const k = (performance.now() - fx.sunkAt) / 700;
    if (k < 1) {
      ctx.strokeStyle = `rgba(255,214,80,${(1 - k).toFixed(2)})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(cx, cy, g.R.cupR + k * 8, 0, TAU);
      ctx.stroke();
    }
  }
  // The power, as a number, while pulling.
  ctx.restore();
  if (aiming) {
    ctx.font = `800 ${Math.round(Math.max(13, 3.4 * s))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = v.sx(b.x);
    const ty = v.sy(b.y) + (Math.sin(aim.angle) > 0.3 ? -1 : 1) * 7 * s;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.fillStyle = '#fff';
    const label = `${Math.round(aim.power * 100)}%`;
    ctx.strokeText(label, tx, ty);
    ctx.fillText(label, tx, ty);
  }
}

function path(ctx, poly) {
  ctx.beginPath();
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (const p of poly.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
}
function zone(ctx, z, t, calm, dark) {
  const [x0, y0, x1, y1] = z.r;
  const w = x1 - x0;
  const h = y1 - y0;
  if (z.kind === 'foam') {
    ctx.fillStyle = dark ? '#8a7a55' : '#e7cf96';
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = dark ? 'rgba(0,0,0,0.25)' : 'rgba(140,100,40,0.28)';
    for (let y = y0 + 1.5; y < y1; y += 3)
      for (let x = x0 + ((y * 7) % 3); x < x1; x += 3) ctx.fillRect(x, y, 0.5, 0.5);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.35)';
    for (let x = x0; x < x1; x += 12) ctx.fillRect(x, y0, 0.3, h);
  } else if (z.kind === 'slope') {
    const len = Math.hypot(z.ax, z.ay) || 1;
    const ux = z.ax / len;
    const uy = z.ay / len;
    // Light at the top of the slope, darker at the bottom.
    const mx = x0 + w / 2;
    const my = y0 + h / 2;
    const ext = Math.abs(ux) * w * 0.5 + Math.abs(uy) * h * 0.5;
    const gr = ctx.createLinearGradient(mx - ux * ext, my - uy * ext, mx + ux * ext, my + uy * ext);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)');
    gr.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = gr;
    ctx.fillRect(x0, y0, w, h);
    // Arrows down the slope.
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 0.8;
    for (let y = y0 + 6; y < y1 - 3; y += 10)
      for (let x = x0 + 8; x < x1 - 3; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x - uy * 2 - ux * 1.5, y + ux * 2 - uy * 1.5);
        ctx.lineTo(x + ux * 1.5, y + uy * 1.5);
        ctx.lineTo(x + uy * 2 - ux * 1.5, y - ux * 2 - uy * 1.5);
        ctx.stroke();
      }
  } else if (z.kind === 'belt') {
    ctx.fillStyle = dark ? '#1b1e25' : '#2c3038';
    ctx.fillRect(x0, y0, w, h);
    const len = Math.hypot(z.ax, z.ay) || 1;
    const ux = z.ax / len;
    const uy = z.ay / len;
    const off = calm ? 0 : (t * len * 0.5) % 8;
    ctx.strokeStyle = 'rgba(242,184,46,0.75)';
    ctx.lineWidth = 0.9;
    const horiz = Math.abs(ux) > Math.abs(uy);
    const span = horiz ? w : h;
    for (let d = -8 + off; d < span + 8; d += 8) {
      const along = horiz ? (ux > 0 ? d : span - d) : uy > 0 ? d : span - d;
      for (let c = 4; c < (horiz ? h : w); c += 8) {
        const px = horiz ? x0 + along : x0 + c;
        const py = horiz ? y0 + c : y0 + along;
        ctx.beginPath();
        ctx.moveTo(px - ux * 1.6 - uy * 2.2, py - uy * 1.6 + ux * 2.2);
        ctx.lineTo(px + ux * 0.8, py + uy * 0.8);
        ctx.lineTo(px - ux * 1.6 + uy * 2.2, py - uy * 1.6 - ux * 2.2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    if (horiz) {
      ctx.fillRect(x0, y0, w, 0.6);
      ctx.fillRect(x0, y1 - 0.6, w, 0.6);
    } else {
      ctx.fillRect(x0, y0, 0.6, h);
      ctx.fillRect(x1 - 0.6, y0, 0.6, h);
    }
  } else if (z.kind === 'pit') {
    ctx.fillStyle = '#0d0f14';
    ctx.fillRect(x0, y0, w, h);
    // Hazard stripes along its edge.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y1 - 1.4, w, 1.4);
    ctx.clip();
    for (let x = x0 - 4; x < x1 + 4; x += 3) {
      ctx.fillStyle = Math.round((x - x0) / 3) % 2 ? '#f2b82e' : '#16181f';
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x + 1.5, y1);
      ctx.lineTo(x + 3, y1 - 1.4);
      ctx.lineTo(x + 1.5, y1 - 1.4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
function bolt(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(x + 0.4, y + 0.6, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#b9c2ce';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) ctx.lineTo(x + Math.cos((i * TAU) / 6 + 0.5) * r, y + Math.sin((i * TAU) / 6 + 0.5) * r);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#6b7685';
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.fillStyle = '#5d6878';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) ctx.lineTo(x + Math.cos((i * TAU) / 6) * r * 0.42, y + Math.sin((i * TAU) / 6) * r * 0.42);
  ctx.closePath();
  ctx.fill();
}
function cart(ctx, q) {
  const w = q.x1 - q.x0;
  const h = q.y1 - q.y0;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(q.x0 + 0.6, q.y0 + 0.8, w, h);
  ctx.fillStyle = '#2b2b33';
  for (const [x, y] of [
    [q.x0 - 0.6, q.y0 + 0.6],
    [q.x1 - 1.6, q.y0 + 0.6],
    [q.x0 - 0.6, q.y1 - 2.8],
    [q.x1 - 1.6, q.y1 - 2.8],
  ])
    ctx.fillRect(x, y, 2.2, 2.2);
  ctx.fillStyle = '#3b74d8';
  ctx.fillRect(q.x0 + 0.6, q.y0, w - 1.2, h);
  ctx.fillStyle = '#ff8a1f';
  ctx.fillRect(q.x0 + 0.6, q.y0 + h * 0.4, w - 1.2, h * 0.2);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(q.x0 + 1.2, q.y0 + 0.6, w - 2.4, 0.7);
}
function spinner(ctx, sp, a) {
  for (let i = 0; i < sp.arms; i++) {
    const ang = a + (i * Math.PI) / sp.arms;
    const ex = Math.cos(ang) * sp.len;
    const ey = Math.sin(ang) * sp.len;
    ctx.strokeStyle = '#2a2f3a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sp.x - ex, sp.y - ey);
    ctx.lineTo(sp.x + ex, sp.y + ey);
    ctx.stroke();
    // Green rubber flaps at the ends.
    ctx.strokeStyle = '#2fd37a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sp.x - ex, sp.y - ey);
    ctx.lineTo(sp.x - ex * 0.7, sp.y - ey * 0.7);
    ctx.moveTo(sp.x + ex, sp.y + ey);
    ctx.lineTo(sp.x + ex * 0.7, sp.y + ey * 0.7);
    ctx.stroke();
  }
  ctx.fillStyle = '#b9c2ce';
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, 1.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#5d6878';
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, 0.6, 0, TAU);
  ctx.fill();
}
