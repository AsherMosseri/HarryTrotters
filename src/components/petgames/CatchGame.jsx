import { useCallback, useEffect, useRef, useState } from 'react';
import * as Ca from '../../petgames/catch.js';
import { CATCH_WAVES, HEARTS, multOf } from '../../../functions/shared/petCatch.js';
import { DIFFS, modeName } from '../../../functions/shared/petModes.js';
import { play, wake } from '../../petgames/sfx.js';
import { ModeChip } from './ModePicker.jsx';
import { GamePet, PausePanel, SoundButton, soundOf } from './ArcadeParts.jsx';
import { Icon } from '../shell/icons.jsx';
import { movingOn, sceneColors, useFitCanvas, useFrames, useHoldXp, useNoScroll, useOnHide, useSaveOnLeave } from './kit.js';
import { isTouch } from '../../util.js';

// Pet Catch (3.6): your pet runs along the pit floor with a parts bin and
// catches what falls from the parts shelf, and dodges the wrenches, oil and
// sparks. Drag a finger anywhere (the pet runs to it), hold the ◀ ▶ buttons,
// or use the arrow keys. The rules are in src/petgames/catch.js; this draws
// them on a canvas and moves your pet (its drawing or photo) over it.

const PET = 15; // the pet's size in world units

const newSeed = () => (((Date.now() ^ (Math.random() * 4294967296)) >>> 0) % 4294967295) + 1;

export default function CatchGame({ pet, photo, stage, chubby, mode = 'normal', best, settings, setSettings, onEnd, onQuit }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const sprite = useRef(null);
  const [size, live] = useFitCanvas(wrap, canvas);
  const game = useRef(null);
  const acc = useRef(0);
  const keys = useRef({ left: false, right: false });
  const pads = useRef({ left: new Set(), right: new Set() });
  const drag = useRef(null); // { id, x } a finger on the pit
  const [pressed, setPressed] = useState({ left: false, right: false });
  const [hud, setHud] = useState({ score: 0, status: 'ready', hearts: HEARTS, wave: 0, combo: 0, gap: 0 });
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const ended = useRef(false);
  const before = useRef(best || 0);
  const fx = useRef({ pops: [], flash: 0 });
  const colors = useRef(null);
  const sound = useRef(soundOf(settings));
  sound.current = soundOf(settings);
  useNoScroll(wrap);

  const save = useSaveOnLeave(game, ended, onEnd);
  const fresh = useCallback(() => {
    save(); // starting over keeps what this run had
    before.current = Math.max(before.current, game.current?.score || 0, best || 0);
    game.current = Ca.newCatch({ seed: newSeed(), mode });
    acc.current = 0;
    ended.current = false;
    fx.current = { pops: [], flash: 0 };
    drag.current = null;
    pausedRef.current = false;
    setPaused(false);
    setHud({ score: 0, status: 'ready', hearts: HEARTS, wave: 0, combo: 0, gap: 0 });
  }, [best, mode, save]);
  if (!game.current) game.current = Ca.newCatch({ seed: newSeed(), mode });

  useEffect(() => {
    if (size.h) colors.current = catchColors(wrap.current);
  }, [size]);

  const pause = useCallback((on) => {
    pausedRef.current = on;
    setPaused(on);
    keys.current = { left: false, right: false };
    pads.current = { left: new Set(), right: new Set() };
    drag.current = null;
    setPressed({ left: false, right: false });
  }, []);
  useOnHide(() => {
    if (game.current?.status === 'go') pause(true);
  });

  // Keys: Left / A and Right / D run; P or Escape pauses.
  useEffect(() => {
    const L = ['ArrowLeft', 'a', 'A'];
    const Rk = ['ArrowRight', 'd', 'D'];
    const set = (e, on) => {
      if (L.includes(e.key)) keys.current.left = on;
      else if (Rk.includes(e.key)) keys.current.right = on;
      else return false;
      e.preventDefault();
      if (on) {
        wake();
        if (pausedRef.current) pause(false);
      }
      return true;
    };
    const down = (e) => {
      if (set(e, true) || e.repeat) return;
      if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && game.current.status === 'go') {
        e.preventDefault();
        e.stopPropagation();
        pause(!pausedRef.current);
      } else if ((e.key === ' ' || e.key === 'Enter') && game.current.status === 'ready') {
        e.preventDefault();
        game.current.status = 'go';
      }
    };
    const up = (e) => set(e, false);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [pause]);

  const pad = (which) => ({
    onPointerDown: (e) => {
      e.preventDefault();
      e.stopPropagation();
      wake();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      pads.current[which].add(e.pointerId);
      setPressed((p) => ({ ...p, [which]: true }));
      if (pausedRef.current) pause(false);
    },
    onPointerUp: (e) => release(which, e.pointerId),
    onPointerCancel: (e) => release(which, e.pointerId),
    onLostPointerCapture: (e) => release(which, e.pointerId),
    onContextMenu: (e) => e.preventDefault(),
  });
  const release = (which, id) => {
    pads.current[which].delete(id);
    if (!pads.current[which].size) setPressed((p) => (p[which] ? { ...p, [which]: false } : p));
  };

  useFrames((dt) => {
    const g = game.current;
    const { w, h, dpr } = live.current;
    if (!h || !canvas.current) return;
    wrap.current.pgState = g; // read by the Playwright check (scripts) only
    const calm = !movingOn();
    const v = viewOf(w, h);
    if (!pausedRef.current) {
      acc.current += dt;
      let n = 0;
      const dir = (keys.current.right || pads.current.right.size > 0 ? 1 : 0) - (keys.current.left || pads.current.left.size > 0 ? 1 : 0);
      while (acc.current >= Ca.DT && n < 24) {
        const auto = wrap.current.pgAuto?.(g);
        const input = auto || (drag.current && !dir ? { target: (drag.current.x - v.ox) / v.s } : { dir });
        Ca.step(g, input);
        acc.current -= Ca.DT;
        n++;
      }
      // What just happened: sounds and little pops.
      for (const e of g.events.splice(0)) {
        const now = performance.now();
        if (e.type === 'catch') {
          play(e.kind === 'golden' ? 'golden' : 'catch', sound.current, g.combo);
          fx.current.pops.push({ x: e.x, text: `+${e.pts}`, at: now, gold: e.kind === 'golden' });
          if (e.up) fx.current.pops.push({ x: e.x, text: `×${multOf(g.combo)}`, at: now + 120, big: true });
        } else if (e.type === 'zap') {
          play('zap', sound.current);
          fx.current.flash = calm ? 0.5 : 1;
          fx.current.pops.push({ x: e.x, text: e.fake ? 'Fake gold!' : 'Zap!', at: now, bad: true });
        } else if (e.type === 'bonk') {
          play('bonk', sound.current);
          fx.current.pops.push({ x: e.x, text: 'Bonk!', at: now, bad: true });
        } else if (e.type === 'oil') {
          play('slip', sound.current);
          fx.current.pops.push({ x: e.x, text: 'Slippery!', at: now, bad: true });
        } else if (e.type === 'miss') {
          play('miss', sound.current);
          if (e.heart) fx.current.flash = calm ? 0.4 : 0.7;
          if (e.heart || e.broke) fx.current.pops.push({ x: e.x, text: e.heart ? 'Missed: −1 heart' : 'Missed', at: now, bad: true, floor: true });
        } else if (e.type === 'wave') play('wave', sound.current);
        else if (e.type === 'won') play('win', sound.current);
        else if (e.type === 'over') play('over', sound.current);
      }
      if (fx.current.pops.length > 12) fx.current.pops.splice(0, fx.current.pops.length - 12);
      if (hud.score !== g.score || hud.status !== g.status || hud.hearts !== g.hearts || hud.wave !== g.wave || hud.combo !== g.combo || hud.gap > 0 !== g.gap > 0) {
        setHud({ score: g.score, status: g.status, hearts: g.hearts, wave: g.wave, combo: g.combo, gap: g.gap });
      }
      if ((g.status === 'over' || g.status === 'won') && !ended.current) {
        ended.current = true;
        onEnd?.(g.score, { ms: Math.max(1000, Math.round(g.t * 1000)), mode, seed: g.seed, status: g.status });
      }
    }
    draw(canvas.current.getContext('2d'), g, w, h, dpr, v, fx.current, dt, calm, colors.current || catchColors(wrap.current));
    const el = sprite.current;
    if (el) {
      const px = PET * v.s;
      const tilt = g.slip > 0 && !calm ? Math.sin(g.t * 18) * 0.12 : 0;
      el.style.transform = `translate3d(${(v.sx(g.x) - px / 2).toFixed(1)}px, ${(v.sy(Ca.FLOOR) - px).toFixed(1)}px, 0) scaleX(${g.face < 0 ? -1 : 1}) rotate(${tilt.toFixed(3)}rad)`;
    }
  });

  const v = viewOf(size.w || 1, size.h || 1);
  const px = Math.round(PET * v.s) || 40;
  const st = hud.status;
  const done = st === 'over' || st === 'won';
  useHoldXp(!done);
  const isBest = done && hud.score > 0 && hud.score > before.current;
  const R = Ca.rulesOf(game.current);
  const tier = Math.min(DIFFS.length - 1, Math.floor(R.tier));
  return (
    <div className="pg-play pg-catch">
      <div
        ref={wrap}
        className="pg-stage"
        onPointerDown={(e) => {
          if (e.target.closest('button')) return;
          e.preventDefault();
          wake();
          drag.current = { id: e.pointerId, x: e.clientX - wrap.current.getBoundingClientRect().left };
          if (game.current.status === 'ready') game.current.status = 'go';
        }}
        onPointerMove={(e) => {
          if (drag.current?.id === e.pointerId) drag.current.x = e.clientX - wrap.current.getBoundingClientRect().left;
        }}
        onPointerUp={(e) => {
          if (drag.current?.id === e.pointerId) drag.current = null;
        }}
        onPointerCancel={() => (drag.current = null)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvas} className="pg-canvas" aria-label="Pet Catch" role="img" />
        <div ref={sprite} className="pg-sprite" style={{ width: px, height: px }} aria-hidden="true">
          <GamePet pet={pet} photo={photo} stage={stage} chubby={chubby} mood={st === 'over' ? 'sad' : 'happy'} size={px} />
        </div>
        <div className="pg-hud">
          <button className="pg-hud-btn" onClick={() => (done ? onQuit() : pause(true))} aria-label={done ? 'Back to the games' : 'Pause'}>
            <Icon name={done ? 'left' : 'pause'} size={20} />
          </button>
          <div className="pg-score" aria-live="polite">
            <b>{hud.score.toLocaleString()}</b>
            <span className="pc-line">
              <span className="pc-hearts" aria-label={`${hud.hearts} of ${HEARTS} hearts`}>
                {Array.from({ length: HEARTS }, (_, i) => (
                  <i key={i} className={i < hud.hearts ? 'on' : ''} aria-hidden="true">
                    ♥
                  </i>
                ))}
              </span>
              <span className="mono">{mode === 'infinite' ? `Wave ${hud.wave + 1}` : `Wave ${Math.min(hud.wave + 1, CATCH_WAVES)}/${CATCH_WAVES}`}</span>
              {multOf(hud.combo) > 1 && <span className="pc-mult mono">×{multOf(hud.combo)}</span>}
            </span>
            <span className="pg-score-mode">
              <ModeChip mode={mode} />
              {mode === 'infinite' && <span className="pg-score-now">now {modeName(DIFFS[tier]).toLowerCase()}</span>}
              <span className="pg-score-now mono">Best {Math.max(best || 0, hud.score).toLocaleString()}</span>
            </span>
          </div>
          <SoundButton settings={settings} setSettings={setSettings} />
        </div>
        {hud.gap > 0 && !done && !paused && (
          <div className="pc-wave" aria-live="polite">
            Wave {hud.wave + 1}
            {mode !== 'infinite' && hud.wave + 1 === CATCH_WAVES ? ': the last one!' : ''}
          </div>
        )}
        {st === 'ready' && !paused && (
          <div className="pg-hint pc-hint">
            <b>Drag to run</b>
            <span>Catch the parts in {pet.name}’s bin. Dodge wrenches, oil and sparks. The arrows work too.</span>
            {R.miss === 'none' && <span className="pr-hint-sub">A missed part costs nothing here.</span>}
            {R.miss === 'combo' && <span className="pr-hint-sub">A missed part breaks your streak.</span>}
            {R.miss === 'heart' && <span className="pr-hint-sub">A missed part costs a heart.</span>}
            {R.fake > 0 && <span className="pr-hint-sub">Watch out for fake gold gears: dull, with a crack. Catching one costs a heart.</span>}
            {mode === 'impossible' && <span className="pr-hint-sub">Impossible: brutal, but it can be beaten.</span>}
            {mode === 'nightmare' && <span className="pr-hint-sub">Nightmare: almost nobody will finish this.</span>}
          </div>
        )}
        <div className="pc-pads">
          <button className={`pc-pad${pressed.left ? ' on' : ''}`} {...pad('left')} aria-label="Run left (Left arrow)">
            <Icon name="left" size={26} />
          </button>
          <button className={`pc-pad${pressed.right ? ' on' : ''}`} {...pad('right')} aria-label="Run right (Right arrow)">
            <Icon name="right" size={26} />
          </button>
        </div>
        {paused && <PausePanel onResume={() => pause(false)} onRestart={fresh} onQuit={onQuit} />}
        {done && (
          <div className="pg-panel" role="dialog" aria-label={st === 'won' ? 'All waves done' : 'Out of hearts'}>
            <b className="pg-panel-title">{isBest ? 'New best!' : st === 'won' ? 'All waves done!' : 'Out of hearts'}</b>
            <span className="pg-panel-big mono">{hud.score.toLocaleString()}</span>
            <span className="muted">
              {st === 'won' ? `All ${CATCH_WAVES} waves` : `Wave ${hud.wave + 1}`} · {modeName(mode)} · best <span className="mono">{Math.max(best || 0, hud.score).toLocaleString()}</span>
            </span>
            <span className="muted small">
              {game.current.caught} caught · best streak {game.current.bestCombo}
              {game.current.missed ? ` · ${game.current.missed} missed` : ''}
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

// ---------- the view ----------
// The pit (W × H units) as big as fits between the score at the top and
// the buttons at the bottom, in the middle.
const TOP = 96;
const BOTTOM = 112;
function viewOf(w, h) {
  const wide = w > h * 1.1;
  const bottom = wide ? 16 : BOTTOM;
  const top = wide ? 74 : TOP;
  const s = Math.max(1, Math.min(w / Ca.W, (h - top - bottom) / Ca.H));
  const ox = (w - Ca.W * s) / 2;
  const oy = Math.max(top, h - bottom - Ca.H * s);
  return { s, ox, oy, sx: (x) => ox + x * s, sy: (y) => oy + y * s, wide };
}

// The scene's colors: the pet games' --pg-* tokens, and the lab's own for light or dark.
function catchColors(el) {
  const C = sceneColors(el);
  const dark = getComputedStyle(el).getPropertyValue('--pg-night').trim() === '1';
  return dark
    ? { ...C, labWall: '#2b303c', peg: 'rgba(200,210,230,0.1)', panel: 'rgba(120,150,190,0.14)', glint: 'rgba(255,255,255,0.05)' }
    : { ...C, labWall: '#ece6db', peg: 'rgba(120,104,84,0.22)', panel: 'rgba(200,225,250,0.45)', glint: 'rgba(255,255,255,0.45)' };
}

const TAU = Math.PI * 2;
function draw(ctx, g, w, h, dpr, v, fx, dt, calm, C) {
  const { s } = v;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // The lab around the pit: a pegboard wall.
  ctx.fillStyle = C.labWall;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(s, s);
  const L = -v.ox / s;
  const Rt = (w - v.ox) / s;
  ctx.fillStyle = C.peg;
  for (let y = -v.oy / s + 3; y < Ca.FLOOR; y += 5) for (let x = Math.ceil(L / 5) * 5; x < Rt; x += 5) ctx.fillRect(x - 0.3, y - 0.3, 0.6, 0.6);
  // Beyond the pit's sides (wide screens): the lab floor.
  ctx.fillStyle = C.tile;
  ctx.fillRect(L, Ca.FLOOR, Rt - L, (h - v.oy) / s - Ca.FLOOR + 2);
  // The pit: clear field panels on an aluminum frame, the wall showing through.
  ctx.fillStyle = C.panel;
  ctx.fillRect(0, 0, Ca.W, Ca.FLOOR);
  ctx.fillStyle = C.glint;
  for (let x = 4; x < Ca.W; x += 25) {
    ctx.beginPath();
    ctx.moveTo(x, 70);
    ctx.lineTo(x + 6, 70);
    ctx.lineTo(x + 14, 30);
    ctx.lineTo(x + 8, 30);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = C.frame;
  for (let x = 0; x <= Ca.W; x += 25) ctx.fillRect(x - 0.5, 0, 1, Ca.FLOOR);
  ctx.fillRect(0, 60, Ca.W, 0.8);
  // A team banner on the back panel.
  ctx.fillStyle = 'rgba(255,138,31,0.85)';
  ctx.fillRect(34, 16, 32, 8);
  ctx.fillStyle = '#fff';
  ctx.font = '800 5.4px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('32313', 50, 20.4);
  // The parts shelf up top, where things fall from.
  ctx.fillStyle = '#7f8a99';
  ctx.fillRect(-2, -2, Ca.W + 4, 5);
  ctx.fillStyle = '#ff8a1f';
  ctx.fillRect(-2, 2.6, Ca.W + 4, 1.4);
  for (let x = 6; x < Ca.W; x += 12) {
    ctx.fillStyle = '#5d6878';
    ctx.fillRect(x, 3.5, 4, 2.4);
  }
  // The floor: foam tiles with a tape line.
  ctx.fillStyle = C.tile;
  ctx.fillRect(0, Ca.FLOOR, Ca.W, Ca.H - Ca.FLOOR);
  ctx.fillStyle = C.seam;
  for (let x = 0; x <= Ca.W; x += 12.5) ctx.fillRect(x, Ca.FLOOR, 0.4, Ca.H - Ca.FLOOR);
  ctx.fillRect(0, Ca.FLOOR, Ca.W, 0.6);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillRect(0, Ca.FLOOR + 4, Ca.W, 0.7);
  // The pit's side walls.
  ctx.fillStyle = C.frame;
  ctx.fillRect(-2, -2, 2, Ca.FLOOR + 2);
  ctx.fillRect(Ca.W, -2, 2, Ca.FLOOR + 2);
  // Oil puddles.
  for (const p of g.puddles) {
    const a = Math.max(0, Math.min(1, (p.until - g.t) / 0.5));
    ctx.fillStyle = `rgba(20,18,30,${(0.75 * a).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, Ca.FLOOR + 1.2, Ca.PUDDLE.half, 1.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(160,120,255,${(0.35 * a).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(p.x - 1.5, Ca.FLOOR + 0.8, Ca.PUDDLE.half * 0.4, 0.5, 0, 0, TAU);
    ctx.fill();
  }
  // Falling things.
  for (const it of g.items) {
    const spin = calm ? 0 : it.spin + g.t * (it.kind === 'wrench' ? 5 : 2);
    item(ctx, it, spin, g.t, calm);
  }
  // The bin, over the pet's head.
  const R = Ca.rulesOf(g);
  const bw = R.bin * 2;
  const by = Ca.CATCH_Y;
  ctx.fillStyle = '#2f6fd6';
  ctx.beginPath();
  ctx.moveTo(g.x - bw / 2, by);
  ctx.lineTo(g.x + bw / 2, by);
  ctx.lineTo(g.x + bw / 2 - 1.2, by + 6);
  ctx.lineTo(g.x - bw / 2 + 1.2, by + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5b95f0';
  ctx.fillRect(g.x - bw / 2 - 0.6, by - 0.6, bw + 1.2, 1.6);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(g.x - bw / 2 + 2, by + 2.2, bw - 4, 0.7);
  // Dizzy stars when a wrench hit.
  if (g.stun > 0) {
    ctx.fillStyle = '#f2b82e';
    for (let i = 0; i < 3; i++) {
      const a = (calm ? 0 : g.t * 6) + (i * TAU) / 3;
      star(ctx, g.x + Math.cos(a) * 5, by - 3 + Math.sin(a) * 1.4, 1.4);
    }
  }
  ctx.restore();
  // Pops: points and words floating up.
  const now = performance.now();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of fx.pops) {
    const k = (now - p.at) / 900;
    if (k < 0 || k > 1) continue;
    const y = p.floor ? Ca.FLOOR - 6 : Ca.CATCH_Y - 6;
    ctx.font = `800 ${Math.round((p.big ? 22 : 15) * Math.min(1.4, s / 4))}px system-ui, sans-serif`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(0,0,0,${(0.4 * (1 - k)).toFixed(2)})`;
    ctx.fillStyle = p.bad ? `rgba(255,140,150,${(1 - k).toFixed(2)})` : p.gold ? `rgba(255,214,80,${(1 - k).toFixed(2)})` : `rgba(255,255,255,${(1 - k).toFixed(2)})`;
    const x = Math.max(24, Math.min(w - 24, v.sx(p.x)));
    const yy = v.sy(y) - (calm ? 0 : k * 24) - (p.big ? 22 : 0);
    ctx.strokeText(p.text, x, yy);
    ctx.fillText(p.text, x, yy);
  }
  fx.pops = fx.pops.filter((p) => now - p.at < 900);
  // A red flash when a heart goes.
  if (fx.flash > 0) {
    ctx.fillStyle = `rgba(220,38,38,${(0.22 * fx.flash).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    fx.flash = Math.max(0, fx.flash - dt * 2.5);
  }
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}
function gear(ctx, r, fill, line) {
  ctx.beginPath();
  const teeth = 8;
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * TAU;
    const rr = i % 2 ? r * 0.78 : r;
    const half = (TAU / (teeth * 2)) * 0.45;
    ctx.lineTo(Math.cos(a - half) * rr, Math.sin(a - half) * rr);
    ctx.lineTo(Math.cos(a + half) * rr, Math.sin(a + half) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.fillStyle = line;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, TAU);
  ctx.fill();
}
function item(ctx, it, spin, t, calm) {
  ctx.save();
  ctx.translate(it.x, it.y);
  const r = Ca.ITEM_R;
  switch (it.kind) {
    case 'bolt':
      ctx.rotate(spin * 0.5);
      ctx.fillStyle = '#9aa4b1';
      ctx.fillRect(-0.6, -0.4, 1.2, r * 1.5);
      ctx.fillStyle = '#c3cbd6';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos((i * TAU) / 6) * r * 0.75, -0.6 + Math.sin((i * TAU) / 6) * r * 0.45);
      ctx.closePath();
      ctx.fill();
      break;
    case 'gear':
      ctx.rotate(spin);
      gear(ctx, r, '#f2b82e', '#a8741a');
      break;
    case 'golden': {
      ctx.rotate(spin);
      const glow = calm ? 0.35 : 0.3 + 0.2 * Math.sin(t * 10);
      ctx.fillStyle = `rgba(255,220,90,${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.7, 0, TAU);
      ctx.fill();
      gear(ctx, r * 1.15, '#ffd34d', '#c58a00');
      break;
    }
    case 'fake': {
      // Nightmare's fake golden gear: nearly gold, but duller, with no
      // sparkle and a dark crack across it.
      ctx.rotate(spin);
      ctx.fillStyle = 'rgba(230,200,90,0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.5, 0, TAU);
      ctx.fill();
      gear(ctx, r * 1.15, '#d9b440', '#6f5a12');
      ctx.strokeStyle = '#3d3208';
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, -r * 0.5);
      ctx.lineTo(-r * 0.1, r * 0.05);
      ctx.lineTo(r * 0.2, -r * 0.25);
      ctx.lineTo(r * 0.95, r * 0.45);
      ctx.stroke();
      break;
    }
    case 'wheel':
      ctx.rotate(spin);
      ctx.fillStyle = '#2b2b33';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#b9c2ce';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2b2b33';
      for (let i = 0; i < 4; i++) ctx.fillRect(Math.cos((i * TAU) / 4) * r * 0.3 - 0.3, Math.sin((i * TAU) / 4) * r * 0.3 - 0.3, 0.6, 0.6);
      break;
    case 'battery':
      ctx.rotate(Math.sin(spin) * 0.3);
      ctx.fillStyle = '#30343c';
      ctx.fillRect(-r, -r * 0.65, r * 2, r * 1.3);
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(-r * 0.8, -r * 0.15, r * 1.6, r * 0.35);
      ctx.fillStyle = '#e0475b';
      ctx.fillRect(r * 0.4, -r * 0.9, r * 0.45, r * 0.3);
      break;
    case 'wrench':
      ctx.rotate(spin);
      ctx.fillStyle = '#6b7685';
      ctx.fillRect(-r * 1.2, -0.55, r * 2.4, 1.1);
      ctx.beginPath();
      ctx.arc(r * 1.2, 0, 1.3, 0, TAU);
      ctx.arc(-r * 1.2, 0, 1.3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e0475b';
      ctx.fillRect(-r * 0.6, -0.65, r * 1.2, 1.3);
      break;
    case 'oil':
      ctx.fillStyle = '#1b1a24';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.2);
      ctx.quadraticCurveTo(r * 0.95, r * 0.1, 0, r * 0.85);
      ctx.quadraticCurveTo(-r * 0.95, r * 0.1, 0, -r * 1.2);
      ctx.fill();
      // A light rim, so the drop shows on the dark pit too.
      ctx.strokeStyle = 'rgba(200,185,255,0.75)';
      ctx.lineWidth = 0.35;
      ctx.stroke();
      ctx.fillStyle = 'rgba(170,140,255,0.6)';
      ctx.beginPath();
      ctx.arc(-r * 0.25, r * 0.15, r * 0.22, 0, TAU);
      ctx.fill();
      break;
    case 'spark': {
      const k = calm ? 1 : 0.85 + 0.25 * Math.sin(t * 30 + it.id);
      ctx.fillStyle = 'rgba(255,200,60,0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.6 * k, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff3a8';
      ctx.rotate(calm ? 0 : t * 4);
      star(ctx, 0, 0, r * 1.15 * k);
      break;
    }
    default:
  }
  ctx.restore();
}
