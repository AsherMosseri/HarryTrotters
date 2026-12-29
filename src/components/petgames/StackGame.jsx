import { useCallback, useEffect, useRef, useState } from 'react';
import * as St from '../../petgames/stack.js';
import { STACK_INF_STEP } from '../../../functions/shared/petStack.js';
import { DIFFS, modeName } from '../../../functions/shared/petModes.js';
import { play, wake } from '../../petgames/sfx.js';
import { ModeChip } from './ModePicker.jsx';
import { GamePet, PausePanel, SoundButton, soundOf } from './ArcadeParts.jsx';
import { Icon } from '../shell/icons.jsx';
import { movingOn, useFitCanvas, useFrames, useHoldXp, useNoScroll, useOnHide, useSaveOnLeave } from './kit.js';
import { isTouch } from '../../util.js';

// Pet Stack (3.6): a part hangs from the lab's gantry and slides back and
// forth over the tower; tap (or Space) to drop it. What hangs over the edge
// is cut off and tumbles away; a perfect drop keeps it whole, and a few in a
// row grow it back. Your pet rides on top, hopping up as the tower grows,
// from the lab floor past the ceiling, into the sky and out to space.
// The rules are in src/petgames/stack.js; this draws them on a canvas and
// moves your pet (its drawing or photo) over it.

const PET = 12; // the pet's size in world units
const HOVER = 15; // how high over the tower the sliding part hangs
const HOP_T = 0.28; // seconds for the pet's hop up

export default function StackGame({ pet, photo, stage, chubby, mode = 'normal', best, settings, setSettings, onEnd, onQuit }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const sprite = useRef(null);
  const [size, live] = useFitCanvas(wrap, canvas);
  const game = useRef(null);
  const tap = useRef(false);
  const acc = useRef(0);
  const cam = useRef({ y: 0 });
  const fx = useRef({ hop: null, pop: [], shake: 0 });
  const [hud, setHud] = useState({ score: 0, status: 'ready', combo: 0 });
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const overAt = useRef(0);
  const ended = useRef(false);
  const before = useRef(best || 0);
  const sound = useRef(soundOf(settings));
  sound.current = soundOf(settings);
  useNoScroll(wrap);

  const save = useSaveOnLeave(game, ended, onEnd);
  const fresh = useCallback(() => {
    save(); // starting over keeps what this run had
    before.current = Math.max(before.current, game.current?.score || 0, best || 0);
    game.current = St.newStack({ seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, mode });
    acc.current = 0;
    ended.current = false;
    cam.current = { y: 0 };
    fx.current = { hop: null, pop: [], shake: 0 };
    setPaused(false);
    pausedRef.current = false;
    setHud({ score: 0, status: 'ready', combo: 0 });
  }, [best, mode, save]);
  if (!game.current) game.current = St.newStack({ seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, mode });

  const pause = useCallback((on) => {
    pausedRef.current = on;
    setPaused(on);
  }, []);
  useOnHide(() => {
    if (game.current?.status === 'go') pause(true);
  });

  const press = useCallback(() => {
    wake();
    if (pausedRef.current || game.current.status === 'over') return;
    tap.current = true;
  }, []);

  // Keys: Space, Down, Enter or S to drop; P or Escape to pause.
  useEffect(() => {
    const down = (e) => {
      if (e.repeat) return;
      if ([' ', 'ArrowDown', 'Enter', 's', 'S'].includes(e.key)) {
        e.preventDefault();
        if (pausedRef.current) return pause(false);
        if (game.current.status === 'over') {
          if (Date.now() - overAt.current > 700) fresh();
          return;
        }
        press();
      } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (game.current.status === 'go') {
          e.preventDefault();
          e.stopPropagation();
          pause(!pausedRef.current);
        }
      }
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [press, pause, fresh]);

  useFrames((dt) => {
    const g = game.current;
    const { w, h, dpr } = live.current;
    if (!h || !canvas.current) return;
    wrap.current.pgState = g; // read by the Playwright check (scripts) only
    const calm = !movingOn();
    if (!pausedRef.current) {
      acc.current += dt;
      let n = 0;
      while (acc.current >= St.DT && n < 24) {
        const auto = wrap.current.pgAuto?.(g);
        const was = g.status;
        const drops = g.drops;
        St.step(g, tap.current || !!auto);
        tap.current = false;
        acc.current -= St.DT;
        n++;
        if (g.drops !== drops) {
          const L = g.last;
          if (L.miss) play('fall', sound.current);
          else if (L.perfect) {
            play('perfect', sound.current, L.combo);
            if (L.grew) play('grow', sound.current);
          } else {
            play('drop', sound.current);
            play('cut', sound.current);
          }
          if (!L.miss) {
            fx.current.hop = { from: L.level * St.BH, to: (L.level + 1) * St.BH, at: performance.now() };
            fx.current.pop.push({ level: L.level, perfect: L.perfect, grew: L.grew, combo: L.combo, at: performance.now() });
            if (fx.current.pop.length > 6) fx.current.pop.shift();
            if (!L.perfect && !calm) fx.current.shake = Math.min(1, 0.25 + L.cut / 20);
          }
          setHud({ score: g.score, status: g.status, combo: g.combo });
        }
        if (g.status === 'over' && was !== 'over') {
          overAt.current = Date.now();
          if (!ended.current) {
            ended.current = true;
            onEnd?.(g.score, { ms: Math.max(1000, Math.round(g.t * 1000)), mode });
          }
          setHud({ score: g.score, status: 'over', combo: 0 });
        }
      }
    }
    draw(canvas.current.getContext('2d'), g, w, h, dpr, cam.current, fx.current, dt, calm, wrap.current);
    // The pet on top of the tower (one transform a frame).
    const el = sprite.current;
    if (el) {
      const v = viewOf(w, h, cam.current);
      const t = St.topOf(g);
      let y = (t.at + 1) * St.BH;
      const hop = fx.current.hop;
      if (hop) {
        const k = (performance.now() - hop.at) / 1000 / HOP_T;
        if (k >= 1 || calm) fx.current.hop = null;
        else y = hop.from + (hop.to - hop.from) * k + Math.sin(k * Math.PI) * 7;
      }
      if (g.status === 'over') y = (t.at + 1) * St.BH;
      const px = PET * v.s;
      el.style.transform = `translate3d(${(v.sx(t.x) - px / 2).toFixed(1)}px, ${(v.sy(y) - px * 0.96).toFixed(1)}px, 0)`;
    }
  });

  const v = viewOf(size.w || 1, size.h || 1, cam.current);
  const px = Math.round(PET * v.s) || 40;
  const over = hud.status === 'over';
  useHoldXp(!over);
  const isBest = over && hud.score > before.current;
  const tier = Math.min(DIFFS.length - 1, Math.floor(hud.score / STACK_INF_STEP));
  return (
    <div className="pg-play pg-stack">
      <div
        ref={wrap}
        className="pg-stage"
        onPointerDown={(e) => {
          if (e.target.closest('button')) return;
          e.preventDefault();
          press();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvas} className="pg-canvas" aria-label="Pet Stack" role="img" />
        <div ref={sprite} className="pg-sprite" style={{ width: px, height: px }} aria-hidden="true">
          <GamePet pet={pet} photo={photo} stage={stage} chubby={chubby} mood={over ? 'sad' : 'happy'} size={px} />
        </div>
        <div className="pg-hud">
          <button className="pg-hud-btn" onClick={() => (hud.status === 'over' ? onQuit() : pause(true))} aria-label={hud.status === 'over' ? 'Back to the games' : 'Pause'}>
            <Icon name={hud.status === 'over' ? 'left' : 'pause'} size={20} />
          </button>
          <div className="pg-score" aria-live="polite">
            <b>{hud.score}</b>
            <span className="mono">Best {Math.max(best || 0, hud.score)}</span>
            <span className="pg-score-mode">
              <ModeChip mode={mode} />
              {mode === 'infinite' && <span className="pg-score-now">now {modeName(DIFFS[tier]).toLowerCase()}</span>}
              {hud.combo >= 2 && <span className="pg-score-now ps-combo">Perfect ×{hud.combo}</span>}
            </span>
          </div>
          <SoundButton settings={settings} setSettings={setSettings} />
        </div>
        {hud.status === 'ready' && !paused && (
          <div className="pg-hint">
            <b>Tap to drop</b>
            <span>Stack each part right on the last one. Space works too.</span>
            {mode === 'impossible' && <span className="pr-hint-sub">Impossible: brutal, but it can be beaten.</span>}
            {mode === 'nightmare' && <span className="pr-hint-sub">Nightmare: parts speed up and slow down as they slide. Almost nobody will finish this.</span>}
            {mode === 'infinite' && <span className="pr-hint-sub">It starts easy and speeds up as you climb.</span>}
          </div>
        )}
        {paused && <PausePanel onResume={() => pause(false)} onRestart={fresh} onQuit={onQuit} />}
        {over && (
          <div className="pg-panel" role="dialog" aria-label="Tower down">
            <b className="pg-panel-title">{isBest ? 'New best!' : 'Tower down!'}</b>
            <span className="pg-panel-big mono">{hud.score}</span>
            <span className="muted">
              {hud.score === 1 ? '1 part high' : `${hud.score} parts high`} · {modeName(mode)} · best <span className="mono">{Math.max(best || 0, hud.score)}</span>
            </span>
            <span className="muted small">
              {game.current.perfects} perfect {game.current.perfects === 1 ? 'drop' : 'drops'}
              {game.current.best >= 2 ? `, ${game.current.best} in a row` : ''} · {heightName(game.current.tower.length * St.BH)}
            </span>
            <div className="pg-panel-btns">
              <button className="btn primary" onClick={fresh} autoFocus={!isTouch}>
                Play again
              </button>
              <button className="btn" onClick={onQuit}>
                Back
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Where the tower got to.
const heightName = (y) => (y < CEIL ? 'still in the lab' : y < SKY ? 'up past the ceiling' : y < SPACE ? 'up in the sky' : 'out in space!');

// ---------- the view ----------
// World units to the screen: 100 units across a phone; on a wide screen,
// enough height for about 110 units. The camera keeps the top of the tower
// a little under the middle.
function viewOf(w, h, cam) {
  const s = Math.min(w / St.W, h / 112);
  const ox = (w - St.W * s) / 2;
  return { s, ox, sx: (x) => ox + x * s, sy: (y) => h - (y - cam.y) * s, H: h / s, W: w / s };
}

// The heights where the scene changes (world units).
const CEIL = 120; // the lab's ceiling
const SKY = 150; // the roof: sky above
const SPACE = 520; // where the sky turns to space

const LIGHT = {
  wall: '#ece6db',
  wall2: '#e2dbcd',
  peg: 'rgba(120,104,84,0.22)',
  shelf: '#b98a5a',
  slab: '#cfd5dd',
  slab2: '#b8c0ca',
  lamp: '#fff7d6',
  sky0: '#9fd8ff',
  sky1: '#5fb3ef',
  sky2: '#2b5aa8',
  space: '#0a1026',
  cloud: 'rgba(255,255,255,0.9)',
  bench: '#9c6b3f',
  bench2: '#7a5230',
  rail: '#5b6475',
};
const DARK = {
  wall: '#2b303c',
  wall2: '#262a35',
  peg: 'rgba(200,210,230,0.1)',
  shelf: '#6e5236',
  slab: '#3b4351',
  slab2: '#2f3642',
  lamp: '#ffe9a8',
  sky0: '#1f3560',
  sky1: '#142546',
  sky2: '#0b1530',
  space: '#04060f',
  cloud: 'rgba(205,220,255,0.18)',
  bench: '#6b4a2c',
  bench2: '#4f361f',
  rail: '#8c96a3',
};
const isDark = (el) => getComputedStyle(el).getPropertyValue('--pg-night').trim() === '1';

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const mix = (a, b, t) => {
  const A = hex(a);
  const B = hex(b);
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`;
};
// The sky's color at a height.
function skyAt(C, y) {
  if (y < 260) return mix(C.sky0, C.sky1, (y - SKY) / 110);
  if (y < SPACE) return mix(C.sky1, C.sky2, (y - 260) / (SPACE - 260));
  return mix(C.sky2, C.space, (y - SPACE) / 160);
}

function draw(ctx, g, w, h, dpr, cam, fx, dt, calm, el) {
  const C = (el.pgDark ??= isDark(el)) ? DARK : LIGHT;
  // The camera: the top of the tower a bit under the middle.
  const topY = (g.tower.length) * St.BH;
  const vis = h / Math.min(w / St.W, h / 112);
  const want = Math.max(-18, topY - vis * 0.42);
  cam.y = calm ? want : cam.y + (want - cam.y) * Math.min(1, dt * 6);
  const v = viewOf(w, h, cam);
  const { s } = v;
  let shake = 0;
  if (fx.shake > 0) {
    shake = fx.shake * 2.2 * Math.sin(performance.now() / 18);
    fx.shake = Math.max(0, fx.shake - dt * 4);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const y0 = cam.y;
  const y1 = cam.y + h / s;
  // The background, band by band.
  ctx.fillStyle = C.wall;
  ctx.fillRect(0, 0, w, h);
  if (y1 > SKY) {
    const top = v.sy(Math.max(SKY, y0));
    const g2 = ctx.createLinearGradient(0, v.sy(y1), 0, top);
    g2.addColorStop(0, skyAt(C, y1));
    g2.addColorStop(1, skyAt(C, Math.max(SKY, y0)));
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, top + 1);
  }
  ctx.save();
  ctx.translate(v.ox + shake, 0);
  const X = (x) => x * s;
  const Y = v.sy;
  const L = -v.ox / s; // the world's left edge on screen
  const R = (w - v.ox) / s;
  // Stars, out where the sky gets dark.
  if (y1 > SPACE - 140) {
    const a = Math.max(0, Math.min(1, (y1 - (SPACE - 140)) / 200));
    ctx.fillStyle = `rgba(255,255,255,${(0.85 * a).toFixed(2)})`;
    const first = Math.floor(Math.max(SPACE - 140, y0) / 40);
    for (let i = first; i * 40 < y1; i++)
      for (let j = 0; j < 5; j++) {
        const hsh = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
        const fr = hsh - Math.floor(hsh);
        const sx = L + fr * (R - L);
        const sy = i * 40 + ((fr * 997) % 40);
        const r = 0.25 + ((fr * 31) % 1) * 0.45;
        ctx.beginPath();
        ctx.arc(X(sx), Y(sy), r * s, 0, Math.PI * 2);
        ctx.fill();
      }
    // A moon to aim for.
    if (y1 > SPACE + 60 && y0 < SPACE + 400) {
      ctx.fillStyle = 'rgba(236,232,220,0.95)';
      ctx.beginPath();
      ctx.arc(X(82), Y(SPACE + 230), 11 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(180,176,166,0.7)';
      for (const [cx, cy, r] of [
        [78, SPACE + 233, 2.2],
        [86, SPACE + 226, 1.6],
        [84, SPACE + 236, 1.1],
      ]) {
        ctx.beginPath();
        ctx.arc(X(cx), Y(cy), r * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Clouds in the sky.
  if (y1 > SKY && y0 < SPACE + 40) {
    ctx.fillStyle = C.cloud;
    const first = Math.floor(Math.max(SKY, y0 - 20) / 34);
    for (let i = first; i * 34 < Math.min(y1 + 20, SPACE + 40); i++) {
      const hsh = Math.sin(i * 91.7) * 10000;
      const fr = hsh - Math.floor(hsh);
      const cx = L + fr * (R - L);
      const cy = i * 34 + 10;
      const r = 5 + fr * 4;
      for (const [dx, dy, k] of [
        [0, 0, 1],
        [r * 0.9, -r * 0.2, 0.75],
        [-r * 0.9, -r * 0.25, 0.65],
      ]) {
        ctx.beginPath();
        ctx.arc(X(cx + dx), Y(cy + dy), r * k * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // The lab: pegboard wall, a shelf, the ceiling.
  if (y0 < SKY) {
    ctx.fillStyle = C.peg;
    const top = Math.min(CEIL, y1);
    for (let yy = Math.ceil(Math.max(-20, y0) / 5) * 5; yy < top; yy += 5)
      for (let xx = Math.ceil(L / 5) * 5; xx < R; xx += 5) {
        if (xx > 26 && xx < 74 && yy < 100) continue;
        ctx.fillRect(X(xx) - 0.6 * s * 0.5, Y(yy) - 0.6 * s * 0.5, 0.6 * s, 0.6 * s);
      }
    // Shelves at the sides with boxes and a spool.
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? Math.min(2, L + 2) : 78;
      const x1 = sx < 0 ? 22 : Math.max(98, R - 2);
      ctx.fillStyle = C.shelf;
      ctx.fillRect(X(x0), Y(62), X(x1) - X(x0), 1.6 * s);
      ctx.fillStyle = sx < 0 ? '#3b82f6' : '#ff8a1f';
      ctx.fillRect(X(x0 + 3), Y(70), 7 * s, 8 * s);
      ctx.fillStyle = sx < 0 ? '#f2b82e' : '#16a34a';
      ctx.fillRect(X(x0 + 11), Y(67), 5 * s, 5 * s);
    }
    // A team banner.
    ctx.fillStyle = '#ff8a1f';
    ctx.beginPath();
    ctx.moveTo(X(36), Y(108));
    ctx.lineTo(X(64), Y(108));
    ctx.lineTo(X(64), Y(97));
    ctx.lineTo(X(50), Y(94));
    ctx.lineTo(X(36), Y(97));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${Math.max(8, 5.2 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('32313', X(50), Y(102.5));
    // The ceiling slab, with lights.
    if (y1 > CEIL - 2) {
      ctx.fillStyle = C.slab;
      ctx.fillRect(X(L), Y(SKY - 16), X(R) - X(L), 16 * s + 1);
      ctx.fillStyle = C.slab2;
      ctx.fillRect(X(L), Y(CEIL + 1.5), X(R) - X(L), 1.5 * s);
      for (let xx = Math.floor(L / 30) * 30 + 8; xx < R; xx += 30) {
        ctx.fillStyle = C.lamp;
        ctx.fillRect(X(xx), Y(CEIL), 14 * s, 1.4 * s);
      }
      ctx.fillStyle = C.slab2;
      ctx.fillRect(X(L), Y(SKY), X(R) - X(L), 2 * s);
    }
    // The bench the tower stands on.
    ctx.fillStyle = C.bench;
    ctx.fillRect(X(Math.min(4, L)), Y(0), X(Math.max(96, R)) - X(Math.min(4, L)), 3 * s);
    ctx.fillStyle = C.bench2;
    ctx.fillRect(X(Math.min(4, L)), Y(-3), X(Math.max(96, R)) - X(Math.min(4, L)), 1.2 * s);
    ctx.fillRect(X(12), Y(-3), 3 * s, 40 * s);
    ctx.fillRect(X(85), Y(-3), 3 * s, 40 * s);
  }
  // The gantry rail the next part hangs from.
  const p = g.piece;
  const lv = g.tower.length;
  const hang = lv * St.BH + HOVER;
  if (g.status !== 'over') {
    ctx.fillStyle = C.rail;
    ctx.fillRect(X(St.W / 2 - St.RANGE - 6), Y(hang + St.BH + 6), (St.RANGE * 2 + 12) * s, 1.4 * s);
  }
  // The tower: only the parts on screen.
  const from = Math.max(0, Math.floor((y0 - St.BH) / St.BH));
  const to = Math.min(g.tower.length - 1, Math.ceil(y1 / St.BH));
  const now = performance.now();
  for (let i = from; i <= to; i++) {
    const b = g.tower[i];
    let yy = i * St.BH;
    // The part just dropped falls the last bit into place.
    const pop = fx.pop[fx.pop.length - 1];
    if (!calm && pop && pop.level === i) {
      const k = Math.min(1, (now - pop.at) / 110);
      yy += HOVER * (1 - k) * (1 - k);
    }
    part(ctx, X(b.x - b.w / 2), Y(yy + St.BH), b.w * s, St.BH * s, b.kind, s);
  }
  // Pops: a ring on a perfect drop.
  for (const q of fx.pop) {
    const k = (now - q.at) / 600;
    if (k > 1 || !q.perfect) continue;
    const b = g.tower[q.level];
    if (!b) continue;
    ctx.strokeStyle = `rgba(255,230,120,${(1 - k).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.5, 0.7 * s);
    const grow = calm ? 0 : k * 3;
    ctx.strokeRect(X(b.x - b.w / 2 - grow), Y(q.level * St.BH + St.BH + grow), (b.w + grow * 2) * s, (St.BH + grow * 2) * s);
    ctx.fillStyle = `rgba(255,255,255,${(1 - k).toFixed(2)})`;
    ctx.font = `800 ${Math.max(11, 4.2 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ty = q.level * St.BH + St.BH + 8 + (calm ? 0 : k * 6);
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(0,0,0,${(0.35 * (1 - k)).toFixed(2)})`;
    const label = q.grew ? 'Perfect! Wider' : q.combo >= 2 ? `Perfect ×${q.combo}` : 'Perfect!';
    const tx = Math.max(16 / s, Math.min(St.W - 16 / s, b.x + b.w / 2 + 12));
    ctx.strokeText(label, X(tx), Y(ty));
    ctx.fillText(label, X(tx), Y(ty));
  }
  // The sliding part, on its claw.
  if (p && g.status !== 'over') {
    const px0 = p.x - p.w / 2;
    ctx.fillStyle = C.rail;
    ctx.fillRect(X(p.x - 0.6), Y(hang + St.BH + 6), 1.2 * s, 6 * s);
    ctx.fillRect(X(p.x - 3), Y(hang + St.BH + 0.8), 6 * s, 0.8 * s);
    part(ctx, X(px0), Y(hang + St.BH), p.w * s, St.BH * s, p.kind, s);
  }
  // Cut-off pieces tumbling down.
  for (const c of g.chunks) {
    ctx.save();
    ctx.translate(X(c.x), Y(c.y));
    if (!calm) ctx.rotate(-c.a);
    part(ctx, (-c.w / 2) * s, (-c.h / 2) * s, c.w * s, c.h * s, c.kind, s);
    ctx.restore();
  }
  ctx.restore();
}

// One part: x, y is its top left on screen, w × h in pixels; s: pixels a unit.
const PART = {
  crate: ['#c98b4f', '#a86c36', '#e3ad73'],
  channel: ['#c3cbd6', '#8e99a8', '#e6ebf1'],
  battery: ['#30343c', '#1d2026', '#f2b82e'],
  gearbox: ['#3b74d8', '#2a55a6', '#9cc0ff'],
  plate: ['#ff8a1f', '#d76a08', '#ffc48a'],
  motor: ['#2e3440', '#1c2028', '#b9c2ce'],
  base: ['#5d6878', '#434c5a', '#8c96a3'],
};
function part(ctx, x, y, w, h, kind, s) {
  const [fill, dark, light] = PART[kind] || PART.crate;
  const r = Math.min(h * 0.18, w * 0.25, 0.9 * s);
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.fillRect(x, y + h * 0.82, w, h * 0.18);
  ctx.fillStyle = light;
  ctx.fillRect(x + r * 0.5, y + h * 0.06, Math.max(0, w - r), h * 0.12);
  if (w < 3 * s) return;
  if (kind === 'crate') {
    ctx.fillStyle = dark;
    for (let xx = x + 4 * s; xx < x + w - 2 * s; xx += 6 * s) ctx.fillRect(xx, y + h * 0.2, 0.5 * s, h * 0.6);
  } else if (kind === 'channel') {
    ctx.fillStyle = dark;
    for (let xx = x + 2.5 * s; xx < x + w - 1.5 * s; xx += 4 * s) {
      ctx.beginPath();
      ctx.arc(xx, y + h * 0.5, 0.75 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'battery') {
    ctx.fillStyle = light;
    ctx.fillRect(x + w * 0.1, y + h * 0.38, w * 0.8, h * 0.22);
    ctx.fillStyle = '#e0475b';
    if (w > 8 * s) ctx.fillRect(x + w - 4 * s, y + h * 0.3, 1.6 * s, h * 0.38);
  } else if (kind === 'gearbox') {
    ctx.fillStyle = light;
    for (let xx = x + 3.5 * s; xx < x + w - 2.5 * s; xx += 9 * s) {
      ctx.beginPath();
      ctx.arc(xx, y + h * 0.48, 1.7 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'plate') {
    ctx.fillStyle = dark;
    ctx.fillRect(x + 1.2 * s, y + h * 0.45, Math.max(0, w - 2.4 * s), 0.5 * s);
  } else if (kind === 'motor') {
    ctx.fillStyle = light;
    ctx.fillRect(x + w * 0.04, y + h * 0.2, Math.min(w * 0.2, 4 * s), h * 0.6);
    ctx.fillRect(x + w * 0.76, y + h * 0.2, Math.min(w * 0.2, 4 * s), h * 0.6);
  }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
