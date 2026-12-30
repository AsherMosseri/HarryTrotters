import { useCallback, useEffect, useRef, useState } from 'react';
import * as D from '../../petgames/defense.js';
import { COLS, DEF_COUNT, PET as PET_RULES, ROWS, TOWERS, TOWER_KINDS, defRules, doorOf } from '../../../functions/shared/petDefense.js';
import { DIFFS, modeName } from '../../../functions/shared/petModes.js';
import { play as sfx, wake } from '../../petgames/sfx.js';
import { ModeChip } from './ModePicker.jsx';
import { GamePet, PausePanel, SoundButton, soundOf } from './ArcadeParts.jsx';
import { Icon } from '../shell/icons.jsx';
import { movingOn, useFitCanvas, useFrames, useHoldXp, useNoScroll, useOnHide, useSay } from './kit.js';
import { isTouch } from '../../util.js';

// Pet Defense (3.11): junk, bugs and rogue parts come along the path to the
// lab door. Tap a bolted pad to build a tower there (with scrap from the
// game: never coins), tap a tower to upgrade or sell it, and tap your pet,
// then a free pad, to move it: it nips at junk close by and every few
// seconds barks, which stops everything near it for a moment. Start sends
// the first wave; the next ones follow on their own (Next wave sends one
// early, for a little scrap). The game itself is src/petgames/defense.js.
//
// A difficulty plays one map (the parent keys this by map and mode, like
// Putt's holes); Infinite plays the Practice Field's waves with no end.

const TOP = 66; // room for the top bar
const STARS = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

function viewOf(w, h, bot) {
  const room = Math.max(60, h - TOP - bot - 8);
  const s = Math.max(8, Math.min((w - 12) / COLS, room / ROWS));
  const ox = (w - COLS * s) / 2;
  const oy = TOP + (room - ROWS * s) / 2 + 4;
  return { s, ox, oy, sx: (x) => ox + x * s, sy: (y) => oy + y * s };
}
const canNext = (g) => g.status === 'go' && g.current && g.current.next >= g.current.spawns.length && g.waveT >= g.current.dur && !(g.waves && g.wave >= g.waves);
const hudOf = (g) => ({ status: g.status, wave: g.wave, lives: g.lives, scrap: g.scrap, cleared: g.cleared, next: canNext(g), score: g.score, stars: g.stars });
const sameHud = (a, b) => a.status === b.status && a.wave === b.wave && a.lives === b.lives && a.scrap === b.scrap && a.cleared === b.cleared && a.next === b.next;

export default function DefenseGame({ pet, photo, stage, chubby, mode = 'normal', level: n = 1, best, settings, setSettings, onEnd, onQuit, onLevel }) {
  const infinite = mode === 'infinite';
  const wrap = useRef(null);
  const canvas = useRef(null);
  const sprite = useRef(null);
  const bar = useRef(null);
  const [size, live] = useFitCanvas(wrap, canvas);
  const game = useRef(null);
  if (!game.current) game.current = D.newDefense({ map: n, mode });
  const acc = useRef(0);
  const [hud, setHud] = useState(() => hudOf(game.current));
  const [sel, setSel] = useState(null); // { type: 'pad' | 'tower' | 'pet', pad }
  const selRef = useRef(null);
  selRef.current = sel;
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  speedRef.current = speed;
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [say, setSay] = useState('');
  const ended = useRef(false);
  const before = useRef(best);
  const fx = useRef({ pops: [], leakAt: -9 });
  const sound = useRef(soundOf(settings));
  sound.current = soundOf(settings);
  useNoScroll(wrap);

  const fresh = useCallback(() => {
    before.current = best;
    ended.current = false;
    game.current = D.newDefense({ map: n, mode });
    acc.current = 0;
    fx.current = { pops: [], leakAt: -9 };
    pausedRef.current = false;
    setPaused(false);
    setSel(null);
    setSay('');
    setHud(hudOf(game.current));
  }, [best, mode, n]);

  const pause = useCallback((on) => {
    pausedRef.current = on;
    setPaused(on);
  }, []);
  useOnHide(() => {
    if (game.current?.status === 'go') pause(true);
  });

  // Something to do: plays its sound, or says why not for a moment.
  const sayTimer = useRef(0);
  const doIt = useCallback((a) => {
    wake();
    const g = game.current;
    const why = D.act(g, a);
    if (why) {
      setSay(why);
      clearTimeout(sayTimer.current);
      sayTimer.current = setTimeout(() => setSay(''), 1800);
      sfx('miss', sound.current);
      return false;
    }
    for (const e of g.events.splice(0)) {
      if (e.e === 'build') sfx('drop', sound.current);
      else if (e.e === 'upgrade') sfx('grow', sound.current);
      else if (e.e === 'sell') sfx('cut', sound.current);
      else if (e.e === 'pet') sfx('slip', sound.current);
      else if (e.e === 'wave') sfx('wave', sound.current);
    }
    setHud(hudOf(g));
    return true;
  }, []);
  useEffect(() => () => clearTimeout(sayTimer.current), []);

  // Keys: Space starts or sends the next wave, P or Escape pauses, 1–4 build on the picked pad, U upgrades, S sells.
  useEffect(() => {
    const down = (e) => {
      const g = game.current;
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (g.status === 'go' || g.status === 'ready') {
          e.preventDefault();
          e.stopPropagation();
          if (selRef.current && !pausedRef.current && e.key === 'Escape') setSel(null);
          else pause(!pausedRef.current);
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
      const s = selRef.current;
      if (e.key === ' ') {
        e.preventDefault();
        if (g.status === 'ready') doIt({ do: 'start' });
        else if (canNext(g)) doIt({ do: 'next' });
      } else if (s?.type === 'pad' && e.key >= '1' && e.key <= '4') {
        if (doIt({ do: 'build', pad: s.pad, kind: TOWER_KINDS[Number(e.key) - 1] })) setSel({ type: 'tower', pad: s.pad });
      } else if (s?.type === 'tower' && (e.key === 'u' || e.key === 'U')) doIt({ do: 'upgrade', pad: s.pad });
      else if (s?.type === 'tower' && (e.key === 's' || e.key === 'S')) {
        if (doIt({ do: 'sell', pad: s.pad })) setSel(null);
      }
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [doIt, pause]);

  useFrames((dt) => {
    const g = game.current;
    const { w, h, dpr } = live.current;
    if (!h || !canvas.current) return;
    const el = wrap.current;
    el.pgState = g; // read by the Playwright check (scripts) only
    el.pgDefense ??= { D, act: (a) => D.act(game.current, a) };
    const calm = !movingOn();
    const events = [];
    if (!pausedRef.current && (g.status === 'go' || g.status === 'ready')) {
      // The scripted check can play for itself (and fast).
      el.pgAuto?.(g);
      events.push(...g.events.splice(0));
      if (g.status === 'go') {
        const mult = speedRef.current * (el.pgFast || 1);
        acc.current += dt * mult;
        const max = 8 * mult;
        let k = 0;
        while (acc.current >= D.DT && k < max && g.status === 'go') {
          D.step(g);
          events.push(...g.events);
          acc.current -= D.DT;
          k++;
        }
        if (k >= max) acc.current = 0;
      }
    }
    // Sounds: one of each a frame at most.
    const heard = new Set();
    const now = performance.now();
    for (const e of events) {
      const name = { shot: 'wall', stop: 'catch', leak: 'miss', wave: 'wave', bark: 'bonk', boom: 'splash', won: 'win', lost: 'over', build: 'drop', upgrade: 'grow', sell: 'cut' }[e.e];
      if (e.e === 'stop' && !calm) fx.current.pops.push({ x: e.x, y: e.y, at: now, big: e.kind === 'golem' });
      if (e.e === 'leak') fx.current.leakAt = now;
      if (!name || heard.has(name)) continue;
      heard.add(name);
      if (e.e === 'shot' && Math.random() < 0.6) continue; // (a steady patter, not a roar)
      sfx(name, sound.current, e.e === 'shot' ? 0.25 : undefined);
    }
    fx.current.pops = fx.current.pops.filter((p) => now - p.at < 350);
    const next = hudOf(g);
    if (!sameHud(next, hud)) setHud(next);
    if ((g.status === 'won' || g.status === 'lost') && !ended.current) {
      ended.current = true;
      setSel(null);
      const r = D.resultOf(g);
      if (infinite) onEnd?.({ infinite: true, waves: r.value, ms: r.ms });
      else if (r) onEnd?.({ map: n, mode, value: r.value, stars: r.stars, ms: r.ms });
    }
    const bot = bar.current ? bar.current.offsetHeight + 10 : 96;
    const v = viewOf(w, h, bot);
    draw(canvas.current.getContext('2d'), g, w, h, dpr, v, selRef.current, calm, el, fx.current, now);
    // The pet stands on its pad (and hops to a new one).
    const sp = sprite.current;
    if (sp) {
      const p = D.petXY(g);
      const px = v.s * 0.95;
      const lift = !calm && p.hop ? p.hop * v.s * 0.5 : 0;
      sp.style.transform = `translate3d(${(v.sx(p.x) - px / 2).toFixed(1)}px, ${(v.sy(p.y) - px * 0.62 - lift).toFixed(1)}px, 0)`;
    }
  });

  // A tap on the board: a pad, a tower, or the pet.
  const tap = (e) => {
    if (e.target.closest('button') || pausedRef.current) return;
    wake();
    const g = game.current;
    if (g.status === 'won' || g.status === 'lost') return;
    const rect = wrap.current.getBoundingClientRect();
    const bot = bar.current ? bar.current.offsetHeight + 10 : 96;
    const v = viewOf(live.current.w, live.current.h, bot);
    const x = (e.clientX - rect.left - v.ox) / v.s;
    const y = (e.clientY - rect.top - v.oy) / v.s;
    let pad = -1;
    let near = 0.8;
    g.pads.forEach(([px, py], i) => {
      const d = Math.hypot(px + 0.5 - x, py + 0.5 - y);
      if (d < near) {
        near = d;
        pad = i;
      }
    });
    const s = selRef.current;
    if (pad < 0) return setSel(null);
    if (s?.type === 'pet' && pad !== g.pet.pad && !g.towers[pad]) {
      doIt({ do: 'pet', pad });
      return setSel(null);
    }
    if (pad === g.pet.pad) return setSel(s?.type === 'pet' ? null : { type: 'pet', pad });
    if (g.towers[pad]) return setSel(s?.type === 'tower' && s.pad === pad ? null : { type: 'tower', pad });
    setSel(s?.type === 'pad' && s.pad === pad ? null : { type: 'pad', pad });
  };

  const g = game.current;
  const map = g.map;
  const v = viewOf(size.w || 1, size.h || 1, 96);
  const px = Math.round(v.s * 0.95) || 32;
  const st = hud.status;
  const won = st === 'won';
  const lost = st === 'lost';
  const over = won || lost;
  useHoldXp(!over);
  const says = useSay();
  const R = defRules(mode, Math.max(1, hud.wave));
  const tier = Math.min(DIFFS.length - 1, Math.floor(R.tier || 0));
  const newBest = !infinite && won && (!before.current || hud.score > before.current.score);
  const infBest = infinite && lost && hud.cleared > 0 && hud.cleared > (before.current || 0);
  const tower = sel?.type === 'tower' ? g.towers[sel.pad] : null;
  return (
    <div className="pg-play pg-defense">
      <div ref={wrap} className="pg-stage pd-stage" onPointerDown={tap} onContextMenu={(e) => e.preventDefault()}>
        <canvas ref={canvas} className="pg-canvas" aria-label={infinite ? `Pet Defense, Infinite, wave ${hud.wave}` : `Pet Defense, ${map.name}`} role="img" />
        <div ref={sprite} className="pg-sprite pd-pet" style={{ width: px, height: px }} aria-hidden="true">
          <GamePet pet={pet} photo={photo} stage={stage} chubby={chubby} mood={lost ? 'sad' : 'happy'} size={px} />
        </div>
        <div className="pg-hud">
          <button className="pg-hud-btn" onClick={() => (over ? onQuit() : pause(true))} aria-label={over ? (infinite ? 'Back to the games' : 'Back to the maps') : 'Pause'}>
            <Icon name={over ? 'left' : 'pause'} size={20} />
          </button>
          <div className="pr-top pd-top">
            <span className="pr-level">
              <b>{map.name}</b> <ModeChip mode={mode} />
              {infinite && <span className="pg-score-now"> now {modeName(DIFFS[tier]).toLowerCase()}</span>}
            </span>
            <span className="pr-times pd-stats mono">
              <span className="pd-stat" title="Lives">
                <span aria-hidden="true">♥</span> {hud.lives}
                <span className="sr-only"> lives</span>
              </span>
              <span className="pd-stat" title="Scrap">
                <span aria-hidden="true">⚙</span> {hud.scrap}
                <span className="sr-only"> scrap</span>
              </span>
              <span className="pd-stat">
                Wave {hud.wave}
                {g.waves ? `/${g.waves}` : ''}
              </span>
            </span>
          </div>
          <SoundButton settings={settings} setSettings={setSettings} />
        </div>
        {say && (
          <div className="pd-say" role="status">
            {say}
          </div>
        )}
        {!over && (
          <div ref={bar} className="pd-bar" onPointerDown={(e) => e.stopPropagation()}>
            {sel?.type === 'pad' ? (
              <>
                <div className="pd-build" role="group" aria-label="Build a tower">
                  {TOWER_KINDS.map((k, i) => {
                    const c = TOWERS[k].levels[0].cost;
                    return (
                      <button
                        key={k}
                        className="pd-tower-btn"
                        disabled={hud.scrap < c}
                        aria-label={`Build a ${TOWERS[k].name}, ${c} scrap`}
                        title={`${TOWERS[k].name}: ${TOWERS[k].line} (${i + 1})`}
                        onClick={() => doIt({ do: 'build', pad: sel.pad, kind: k }) && setSel({ type: 'tower', pad: sel.pad })}
                      >
                        <TowerIcon kind={k} size={30} />
                        <span className="pd-tower-name">{TOWERS[k].name.split(' ')[1]}</span>
                        <span className="pd-cost mono">⚙ {c}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="pd-bar-side">
                  <button className="pd-tower-btn pd-petbtn" onClick={() => doIt({ do: 'pet', pad: sel.pad }) && setSel(null)} aria-label={`Move ${pet.name} here`}>
                    <Icon name="paw" size={24} />
                    <span className="pd-tower-name">Pet</span>
                    <span className="pd-cost">move</span>
                  </button>
                  <button className="pd-x" onClick={() => setSel(null)} aria-label="Close">
                    <Icon name="cross" size={18} />
                  </button>
                </div>
              </>
            ) : tower ? (
              <>
                <div className="pd-info">
                  <TowerIcon kind={tower.kind} size={34} />
                  <span className="pd-info-text">
                    <b>
                      {TOWERS[tower.kind].name} <span className="pd-lv">{'●'.repeat(tower.level)}{'○'.repeat(3 - tower.level)}</span>
                    </b>
                    <span className="muted tiny">{TOWERS[tower.kind].line}</span>
                  </span>
                </div>
                <div className="pd-bar-side">
                  {D.upgradeCost(tower) != null ? (
                    <button className="btn small primary" disabled={hud.scrap < D.upgradeCost(tower)} onClick={() => doIt({ do: 'upgrade', pad: sel.pad })}>
                      Upgrade ⚙ {D.upgradeCost(tower)}
                    </button>
                  ) : (
                    <span className="muted tiny">Top level</span>
                  )}
                  <button className="btn small" onClick={() => doIt({ do: 'sell', pad: sel.pad }) && setSel(null)}>
                    Sell +{D.sellValue(tower)}
                  </button>
                  <button className="pd-x" onClick={() => setSel(null)} aria-label="Close">
                    <Icon name="cross" size={18} />
                  </button>
                </div>
              </>
            ) : sel?.type === 'pet' ? (
              <>
                <div className="pd-info">
                  <span className="pd-info-text">
                    <b>Move {pet.name}</b>
                    <span className="muted tiny">Tap a free pad. {pet.name} nips at junk close by and barks to stop it for a moment.</span>
                  </span>
                </div>
                <div className="pd-bar-side">
                  <button className="pd-x" onClick={() => setSel(null)} aria-label="Close">
                    <Icon name="cross" size={18} />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="pd-info">
                  <span className="pd-info-text">
                    {st === 'ready' ? (
                      <>
                        <b>{infinite ? 'Infinite: waves with no end' : `Map ${n}: ${g.waves} waves, ${g.livesStart} lives`}</b>
                        <span className="muted tiny">
                          Tap a bolted pad to build a tower, then Start. Junk that reaches the door costs lives.
                          {mode === 'impossible' ? ' Brutal, but it can be beaten.' : mode === 'nightmare' ? ' Almost nobody will finish this.' : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <b>
                          Wave {hud.wave}
                          {g.waves ? ` of ${g.waves}` : ''}
                        </b>
                        <span className="muted tiny">{hud.next ? 'All out. Send the next one early for a little scrap.' : 'Tap a pad or a tower.'}</span>
                      </>
                    )}
                  </span>
                </div>
                <div className="pd-bar-side">
                  {st === 'ready' ? (
                    <button className="btn primary pd-go" onClick={() => doIt({ do: 'start' })}>
                      <Icon name="play" size={18} /> Start
                    </button>
                  ) : (
                    <>
                      <button className="btn small pd-speed" aria-pressed={speed === 2} onClick={() => setSpeed(speed === 2 ? 1 : 2)} aria-label={speed === 2 ? 'Normal speed' : 'Double speed'}>
                        {speed === 2 ? '2×' : '1×'}
                      </button>
                      <button className="btn small primary" disabled={!hud.next} onClick={() => doIt({ do: 'next' })}>
                        Next wave
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        {paused && (
          <PausePanel onResume={() => pause(false)} onRestart={fresh} onQuit={onQuit}>
            <span className="muted">{infinite ? `Cleared ${hud.cleared} so far` : `${map.name} · wave ${hud.wave} of ${g.waves}`}</span>
          </PausePanel>
        )}
        {won && (
          <div className="pg-panel" role="dialog" aria-label="Map cleared">
            <b className="pg-panel-title">{newBest && before.current ? 'New best!' : 'Lab saved!'}</b>
            <span className="pd-stars" aria-label={`${hud.stars} of 3 stars`}>
              {STARS(hud.stars)}
            </span>
            <span className="pg-panel-big mono">{hud.score.toLocaleString()}</span>
            <span className="muted">
              {map.name} · {modeName(mode)} · {hud.lives} of {g.livesStart} lives left
              {!newBest && before.current ? ` · best ${before.current.score.toLocaleString()}` : ''}
            </span>
            <div className="pg-panel-btns">
              {n < DEF_COUNT ? (
                <button className="btn primary" onClick={() => onLevel(n + 1)} autoFocus={!isTouch}>
                  Next map
                </button>
              ) : (
                <span className="pg-champ">All {DEF_COUNT} maps saved!</span>
              )}
              <button className="btn" onClick={fresh}>
                {says('Play again', 'Again')}
              </button>
              <button className="btn" onClick={onQuit}>
                {says('Back', 'Maps')}
              </button>
            </div>
          </div>
        )}
        {lost && (
          <div className="pg-panel" role="dialog" aria-label={infinite ? 'Run over' : 'The junk got in'}>
            <b className="pg-panel-title">{infBest ? 'New best!' : infinite ? 'Run over' : 'The junk got in'}</b>
            {infinite ? (
              <>
                <span className="pg-panel-big mono">{hud.cleared}</span>
                <span className="muted">
                  {hud.cleared === 1 ? 'wave cleared' : 'waves cleared'} · {before.current && !infBest ? `best ${before.current}` : 'Infinite'}
                </span>
              </>
            ) : (
              <span className="muted pg-panel-body">
                Wave {hud.wave} of {g.waves} on {map.name}. Try towers where the path bends (they reach more of it), and upgrade before the big waves.
              </span>
            )}
            <div className="pg-panel-btns">
              <button className="btn primary" onClick={fresh} autoFocus={!isTouch}>
                {says('Play again', 'Try again')}
              </button>
              <button className="btn" onClick={onQuit}>
                {infinite ? 'Back' : says('Back', 'Maps')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- the towers, as little pictures for the buttons ----------
const TOWER_COLOR = { bolt: '#3b74d8', coil: '#c27a2c', arc: '#d9a80f', lobber: '#2f9e5a' };
export function TowerIcon({ kind, size = 28 }) {
  const c = TOWER_COLOR[kind];
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="pd-ticon">
      <rect x="4" y="4" width="24" height="24" rx="6" fill={c} />
      {kind === 'bolt' && (
        <>
          <rect x="15" y="2" width="5" height="14" rx="1.5" fill="#1f3f7a" />
          <circle cx="16" cy="18" r="6" fill="#dbe7ff" stroke="#1f3f7a" strokeWidth="2" />
        </>
      )}
      {kind === 'coil' && (
        <>
          <circle cx="16" cy="16" r="9" fill="none" stroke="#ffd3a1" strokeWidth="2" />
          <circle cx="16" cy="16" r="5.5" fill="none" stroke="#ffd3a1" strokeWidth="2" />
          <circle cx="16" cy="16" r="2" fill="#ffd3a1" />
        </>
      )}
      {kind === 'arc' && (
        <>
          <path d="M11 26 L16 9 L21 26 Z" fill="#7a5d06" />
          <circle cx="16" cy="9" r="4.5" fill="#fff6b0" stroke="#7a5d06" strokeWidth="1.5" />
          <path d="M22 6 l3 -2 M23 11 l4 0 M10 6 l-3 -2" stroke="#fff6b0" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {kind === 'lobber' && (
        <>
          <circle cx="16" cy="18" r="8" fill="#1d5e37" />
          <rect x="12.5" y="4" width="7" height="12" rx="2" fill="#123f25" />
          <circle cx="16" cy="18" r="3" fill="#9fe0b6" />
        </>
      )}
    </svg>
  );
}

// ---------- the board ----------
const LOOK = {
  light: { out: '#b9c2cc', floor: '#dfe4ea', grid: '#cfd6de', path: '#5d6573', path2: '#717a89', edge: '#f2b82e', pad: '#9ba6b4', pad2: '#7d8896', bolt: '#5d6878', door: '#3b74d8', ink: '#2a2730', range: 'rgba(59,116,216,0.14)', rangeEdge: 'rgba(59,116,216,0.55)' },
  dark: { out: '#151a22', floor: '#232a35', grid: '#2b3341', path: '#3b4352', path2: '#4a5364', edge: '#c9971f', pad: '#4f5a6a', pad2: '#3b4552', bolt: '#a8b3c2', door: '#5b8fe8', ink: '#eef1f7', range: 'rgba(120,160,240,0.14)', rangeEdge: 'rgba(140,180,255,0.6)' },
};
const isDark = (el) => getComputedStyle(el).getPropertyValue('--pg-night').trim() === '1';
const TAU = Math.PI * 2;

function draw(ctx, g, w, h, dpr, v, sel, calm, el, fx, now) {
  const dark = (el.pgDark ??= isDark(el));
  const C = LOOK[dark ? 'dark' : 'light'];
  const { s } = v;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = C.out;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(s, s);
  // The lab floor.
  ctx.fillStyle = C.floor;
  ctx.fillRect(0, 0, COLS, ROWS);
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  for (let x = 1; x < COLS; x++) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ROWS);
  }
  for (let y = 1; y < ROWS; y++) {
    ctx.moveTo(0, y);
    ctx.lineTo(COLS, y);
  }
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, COLS, ROWS);
  ctx.clip();
  // The path: a belt with yellow edges.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  for (const [width, color] of [
    [0.9, C.edge],
    [0.78, C.path],
  ]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const l of g.map.lanes) {
      ctx.beginPath();
      ctx.moveTo(l[0][0], l[0][1]);
      for (const p of l.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    }
  }
  // Arrows along the path, so it's clear which way the junk goes.
  ctx.fillStyle = C.path2;
  for (const l of g.lanes) {
    for (let d = 0.8; d < l.total - 0.4; d += 1.6) {
      const a = D.posAt(l, d);
      const b = D.posAt(l, d + 0.1);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(0.16, 0);
      ctx.lineTo(-0.1, -0.17);
      ctx.lineTo(-0.1, 0.17);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
  // Everything else stays on the board.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, COLS, ROWS);
  ctx.clip();
  // The lab door.
  const [dx0, dy0] = doorOf(g.map);
  const dx = Math.max(0.5, Math.min(COLS - 0.5, dx0));
  const dy = Math.max(0.45, Math.min(ROWS - 0.45, dy0));
  const flash = now - fx.leakAt < 400;
  ctx.fillStyle = flash ? '#d9483c' : C.door;
  roundRect(ctx, dx - 0.42, dy - 0.42, 0.84, 0.84, 0.14);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 0.28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LAB', dx, dy + 0.02);
  // Pads (and what the pet could move to).
  const petPick = sel?.type === 'pet';
  g.pads.forEach(([px, py], i) => {
    if (i === g.pet.pad && !g.pet.moveLeft) return;
    const x = px + 0.5;
    const y = py + 0.5;
    ctx.fillStyle = C.pad;
    roundRect(ctx, x - 0.4, y - 0.4, 0.8, 0.8, 0.12);
    ctx.fill();
    ctx.strokeStyle = C.pad2;
    ctx.lineWidth = 0.05;
    ctx.stroke();
    ctx.fillStyle = C.bolt;
    for (const [bx, by] of [
      [-0.27, -0.27],
      [0.27, -0.27],
      [-0.27, 0.27],
      [0.27, 0.27],
    ]) {
      ctx.beginPath();
      ctx.arc(x + bx, y + by, 0.055, 0, TAU);
      ctx.fill();
    }
    if (petPick && !g.towers[i] && i !== g.pet.pad) {
      ctx.strokeStyle = '#2fd37a';
      ctx.lineWidth = 0.07;
      ctx.setLineDash(calm ? [] : [0.15, 0.1]);
      ctx.lineDashOffset = calm ? 0 : -(now / 400) % 0.5;
      roundRect(ctx, x - 0.45, y - 0.45, 0.9, 0.9, 0.14);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  });
  // The picked pad or tower: its reach.
  if (sel && (sel.type === 'pad' || sel.type === 'tower' || sel.type === 'pet')) {
    const [px, py] = g.pads[sel.pad];
    const t = g.towers[sel.pad];
    const r = t ? D.levelOf(t).range : sel.type === 'pet' ? PET_RULES.range : TOWERS.bolt.levels[0].range;
    ctx.fillStyle = C.range;
    ctx.strokeStyle = C.rangeEdge;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.arc(px + 0.5, py + 0.5, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.08;
    roundRect(ctx, px + 0.06, py + 0.06, 0.88, 0.88, 0.14);
    ctx.stroke();
  }
  // The pet's spot.
  {
    const p = D.petXY(g);
    ctx.fillStyle = 'rgba(47,211,122,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 0.28, 0.36, 0.14, 0, 0, TAU);
    ctx.fill();
  }
  // Towers.
  for (const [k, t] of Object.entries(g.towers)) {
    const [px, py] = g.pads[Number(k)];
    tower(ctx, t, px + 0.5, py + 0.5, calm);
  }
  // Junk (flyers on top).
  const order = [...g.junk].sort((a, b) => (a.air ? 1 : 0) - (b.air ? 1 : 0));
  for (const j of order) junk(ctx, j, g.t, calm);
  // Gears in the air.
  for (const l of g.lobs) {
    const f = 1 - l.left / 0.6;
    const x = l.x0 + (l.x - l.x0) * f;
    const y = l.y0 + (l.y - l.y0) * f - Math.sin(f * Math.PI) * 0.9;
    gear(ctx, x, y, 0.13, '#3a4250', g.t * 9);
  }
  // Shots.
  for (const sh of g.shots) {
    const a = Math.max(0, sh.life / sh.max);
    if (sh.kind === 'bolt' || sh.kind === 'nip') {
      ctx.strokeStyle = sh.kind === 'bolt' ? `rgba(127,178,255,${a})` : `rgba(255,138,31,${a})`;
      ctx.lineWidth = sh.kind === 'bolt' ? 0.08 : 0.1;
      ctx.beginPath();
      ctx.moveTo(sh.x0, sh.y0);
      ctx.lineTo(sh.x1, sh.y1);
      ctx.stroke();
    } else if (sh.kind === 'arc') {
      ctx.strokeStyle = `rgba(255,240,140,${a})`;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(sh.pts[0][0], sh.pts[0][1]);
      for (let i = 1; i < sh.pts.length; i++) {
        const [x0, y0] = sh.pts[i - 1];
        const [x1, y1] = sh.pts[i];
        if (!calm) {
          const mx = (x0 + x1) / 2 + Math.sin(now / 30 + i) * 0.12;
          const my = (y0 + y1) / 2 + Math.cos(now / 27 + i) * 0.12;
          ctx.lineTo(mx, my);
        }
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();
    } else if (sh.kind === 'coil' || sh.kind === 'bark') {
      const grow = calm ? 1 : 1 - a * 0.5;
      ctx.strokeStyle = sh.kind === 'coil' ? `rgba(227,154,74,${a * 0.8})` : `rgba(255,255,255,${a * 0.9})`;
      ctx.lineWidth = sh.kind === 'coil' ? 0.06 : 0.09;
      ctx.beginPath();
      ctx.arc(sh.x0, sh.y0, sh.r * grow, 0, TAU);
      ctx.stroke();
    } else if (sh.kind === 'boom') {
      ctx.fillStyle = `rgba(255,150,50,${a * 0.45})`;
      ctx.beginPath();
      ctx.arc(sh.x0, sh.y0, sh.r * (calm ? 1 : 1.1 - a * 0.3), 0, TAU);
      ctx.fill();
    }
  }
  // Little puffs where junk was stopped.
  for (const p of fx.pops) {
    const k = (now - p.at) / 350;
    ctx.strokeStyle = `rgba(255,214,80,${(1 - k).toFixed(2)})`;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (p.big ? 0.5 : 0.2) + k * 0.3, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function gear(ctx, x, y, r, color, turn = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = turn + (i * TAU) / 16;
    const rr = i % 2 ? r : r * 1.3;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function tower(ctx, t, x, y, calm) {
  const c = TOWER_COLOR[t.kind];
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  roundRect(ctx, x - 0.34, y - 0.3, 0.72, 0.72, 0.16);
  ctx.fill();
  ctx.fillStyle = c;
  roundRect(ctx, x - 0.36, y - 0.36, 0.72, 0.72, 0.16);
  ctx.fill();
  if (t.kind === 'bolt') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t.aim + Math.PI / 2);
    ctx.fillStyle = '#1f3f7a';
    roundRect(ctx, -0.08, -0.48, 0.16, 0.42, 0.05);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#dbe7ff';
    ctx.beginPath();
    ctx.arc(x, y, 0.17, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#1f3f7a';
    ctx.lineWidth = 0.05;
    ctx.stroke();
  } else if (t.kind === 'coil') {
    ctx.strokeStyle = '#ffd3a1';
    ctx.lineWidth = 0.055;
    for (const r of [0.26, 0.16]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd3a1';
    ctx.beginPath();
    ctx.arc(x, y, 0.06, 0, TAU);
    ctx.fill();
  } else if (t.kind === 'arc') {
    ctx.fillStyle = '#7a5d06';
    ctx.beginPath();
    ctx.moveTo(x - 0.17, y + 0.3);
    ctx.lineTo(x, y - 0.22);
    ctx.lineTo(x + 0.17, y + 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff6b0';
    ctx.beginPath();
    ctx.arc(x, y - 0.22, 0.13, 0, TAU);
    ctx.fill();
  } else if (t.kind === 'lobber') {
    ctx.fillStyle = '#1d5e37';
    ctx.beginPath();
    ctx.arc(x, y + 0.04, 0.25, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y + 0.04);
    ctx.rotate(t.aim + Math.PI / 2);
    ctx.fillStyle = '#123f25';
    roundRect(ctx, -0.11, -0.4, 0.22, 0.34, 0.06);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#9fe0b6';
    ctx.beginPath();
    ctx.arc(x, y + 0.04, 0.09, 0, TAU);
    ctx.fill();
  }
  // Its level: one to three dots along the bottom.
  ctx.fillStyle = '#fff';
  for (let i = 0; i < t.level; i++) {
    ctx.beginPath();
    ctx.arc(x - (t.level - 1) * 0.09 + i * 0.18, y + 0.42, 0.055, 0, TAU);
    ctx.fill();
  }
}

const JUNK_R = { screw: 0.16, bug: 0.2, wheel: 0.2, drone: 0.22, crate: 0.27, golem: 0.42 };
function junk(ctx, j, t, calm) {
  const r = JUNK_R[j.kind];
  const { x } = j;
  const y = j.air ? j.y - 0.18 : j.y;
  if (j.air) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(j.x, j.y + 0.1, r * 0.8, r * 0.35, 0, 0, TAU);
    ctx.fill();
  }
  const hit = j.hit > 0;
  if (j.kind === 'screw') {
    ctx.fillStyle = hit ? '#fff' : '#9aa4b1';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) ctx.lineTo(x + Math.cos((i * TAU) / 6) * r, y + Math.sin((i * TAU) / 6) * r);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4a5462';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.6, y);
    ctx.lineTo(x + r * 0.6, y);
    ctx.stroke();
  } else if (j.kind === 'bug') {
    ctx.strokeStyle = '#1d3b22';
    ctx.lineWidth = 0.035;
    const wig = calm ? 0 : Math.sin(t * 14) * 0.04;
    ctx.beginPath();
    for (const s of [-1, 1])
      for (const k of [-0.6, 0, 0.6]) {
        ctx.moveTo(x + k * r, y);
        ctx.lineTo(x + k * r + wig, y + s * r * 1.25);
      }
    ctx.stroke();
    ctx.fillStyle = hit ? '#fff' : '#3f8f4a';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.75, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#d6f5c9';
    ctx.beginPath();
    ctx.arc(x + r * 0.55, y - r * 0.2, 0.035, 0, TAU);
    ctx.arc(x + r * 0.55, y + r * 0.2, 0.035, 0, TAU);
    ctx.fill();
  } else if (j.kind === 'wheel') {
    ctx.fillStyle = hit ? '#fff' : '#2b2b33';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#b9c2ce';
    ctx.lineWidth = 0.035;
    const spin = calm ? 0 : j.d * 5;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * Math.PI) / 3;
      ctx.moveTo(x - Math.cos(a) * r * 0.7, y - Math.sin(a) * r * 0.7);
      ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7);
    }
    ctx.stroke();
  } else if (j.kind === 'drone') {
    ctx.fillStyle = hit ? '#fff' : '#6b4fc8';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.6, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#d7dde6';
    ctx.lineWidth = 0.05;
    const flick = calm ? 1 : 0.6 + Math.abs(Math.sin(t * 40)) * 0.4;
    ctx.beginPath();
    ctx.moveTo(x - r * 1.4 * flick, y - r * 0.7);
    ctx.lineTo(x - r * 0.4, y - r * 0.7);
    ctx.moveTo(x + r * 0.4, y - r * 0.7);
    ctx.lineTo(x + r * 1.4 * flick, y - r * 0.7);
    ctx.stroke();
    ctx.fillStyle = '#ff7d3a';
    ctx.beginPath();
    ctx.arc(x, y, 0.045, 0, TAU);
    ctx.fill();
  } else if (j.kind === 'crate') {
    ctx.fillStyle = hit ? '#fff' : '#b5793c';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.strokeStyle = '#6e4317';
    ctx.lineWidth = 0.05;
    ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    ctx.beginPath();
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x + r, y - r);
    ctx.lineTo(x - r, y + r);
    ctx.stroke();
  } else {
    // The junk golem: a stack of scrap with glowing eyes.
    ctx.fillStyle = hit ? '#fff' : '#6b7685';
    roundRect(ctx, x - r, y - r * 0.9, r * 2, r * 1.8, 0.08);
    ctx.fill();
    ctx.fillStyle = '#4a5462';
    ctx.fillRect(x - r * 0.8, y + r * 0.2, r * 1.6, r * 0.18);
    ctx.fillRect(x - r * 0.6, y - r * 0.2, r * 1.0, r * 0.14);
    ctx.fillStyle = '#ff8a1f';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.45, 0.06, 0, TAU);
    ctx.arc(x + r * 0.35, y - r * 0.45, 0.06, 0, TAU);
    ctx.fill();
  }
  if (j.slowLeft > 0 && j.slow > 0) {
    ctx.strokeStyle = 'rgba(80,170,255,0.8)';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(x, y, r + 0.06, 0, TAU);
    ctx.stroke();
  }
  if (j.stun > 0) {
    ctx.fillStyle = '#ffd84a';
    for (let i = 0; i < 3; i++) {
      const a = (calm ? 0 : t * 6) + (i * TAU) / 3;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.9, y - r - 0.06 + Math.sin(a) * 0.05, 0.04, 0, TAU);
      ctx.fill();
    }
  }
  if (j.hp < j.max) {
    const bw = Math.max(0.36, r * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x - bw / 2, y - r - 0.13, bw, 0.07);
    ctx.fillStyle = j.hp / j.max > 0.4 ? '#2fd37a' : '#ff6b5a';
    ctx.fillRect(x - bw / 2, y - r - 0.13, bw * Math.max(0, j.hp / j.max), 0.07);
  }
}
