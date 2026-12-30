import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COUNT_IN_BEATS, DIFF_NAMES, chartFor, clockText, songOf } from '../../../functions/shared/petjam.js';
import { BEAT_NAMES, PAD_R, beatChartOf } from '../../../functions/shared/beatGames.js';
import * as Beat from '../../petgames/beat.js';
import { JamAudio, SilentClock, audioSupported } from '../../petgames/jamAudio.js';
import { drawStage, makeStage, mix, rgba } from '../../petgames/jamDraw.js';
import { PAUSE_KEYS, keyLabel, laneOfKey } from '../../petgames/jamSettings.js';
import { PetWithGear } from '../PetGear.jsx';
import { PhotoPet } from '../PetPhoto.jsx';
import { Icon } from '../shell/icons.jsx';
import { movingOn, useFitCanvas, useFrames, useHoldXp, useNoScroll, useOnHide, useSay, useVisitPractice } from './kit.js';
import JamSettings from './JamSettings.jsx';

// Beat Run, Beat Pads and Pit Drums (3.8): Pet Jam's songs, clock, settings
// (keys, offset, practice, note speed) and judging, played three more ways.
// The rules are in src/petgames/beat.js and the charts in
// functions/shared/beatGames.js; the band is Pet Jam's (jamAudio.js), and
// the stage behind is the song's own (jamDraw.js). Your pet is a page
// element over the canvas, moved with transforms.
// - Beat Run: your pet runs on its own. Jump (right side, or J K ↑ → Space)
//   over what's on the ground on each sung note, hold it to glide over a
//   gap, duck (left side, or D F ← ↓) under a drone on a snare hit.
// - Beat Pads: tap each target as its ring closes on it (or press any of
//   your keys); hold along a slide.
// - Pit Drums: the low drum (left side, or D F ← ↓) and the high drum
//   (right side, or J K ↑ →); both at once for a big hit, and mash for a
//   drumroll.
//
// own (3.8, a song of your own): { song, chart, buffer, name } in place of
// songId: the music is your file, played from this device.

const JUDGE = {
  perfect: ['Perfect!', '#ffd34d'],
  great: ['Great', '#5ee0b0'],
  good: ['Good', '#7cc0ff'],
  miss: ['Miss', '#ff7a8a'],
  ghost: ['Oops', '#ff9aa6'],
  drop: ['Hold it!', '#c3c8d4'],
};
const GRADE_COLORS = { 'S+': '#f2b82e', S: '#f2b82e', A: '#16a34a', B: '#3b82f6', C: '#8b5cf6', D: '#9aa4b1' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frac = (x) => x - Math.floor(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Which action a key is in each game (from Pet Jam's four lanes: the left
// two and the right two). Run: lane 0 jump, 1 duck. Drums: 0 low, 1 high.
// Pads: -1, any target.
function actionOfKey(game, keys, code) {
  const lane = laneOfKey(keys, code);
  if (game === 'pads') return lane >= 0 || code === 'Space' ? -1 : null;
  if (game === 'run') {
    if (code === 'Space') return 0;
    return lane < 0 ? null : lane >= 2 ? 0 : 1;
  }
  return lane < 0 ? null : lane >= 2 ? 1 : 0;
}

// Where things go for each game, from the play area's size.
function layoutFor(game, w, h, speed) {
  // Note speed (1 slow to 4 fast): how long a note is on its way.
  const lead = clamp(3.6 / speed, 0.7, 3);
  const top = 86;
  const bottom = 64;
  if (game === 'run') {
    const groundY = Math.round(clamp(h * 0.76, top + 160, h - bottom - 56));
    const cs = Math.round(clamp(h * 0.14, 58, 118));
    const petX = Math.round(clamp(w * 0.22, cs * 0.8, 240));
    return { game, w, h, lead, groundY, cs, petX, pps: (w - petX + 40) / lead, floorY: groundY };
  }
  if (game === 'pads') {
    const availW = w - 24;
    const availH = h - top - bottom - 8;
    const aw = Math.min(availW, availH, 720);
    // Taller than wide is fine (never wider than tall: the targets are spaced for a square).
    const ah = Math.min(availH, Math.max(aw, Math.min(availH, aw * 1.35)));
    const area = { x: Math.round((w - aw) / 2), y: Math.round(top + (availH - ah) / 2), w: aw, h: ah };
    const cs = Math.round(clamp(Math.min(w, h) * 0.13, 48, 96));
    return { game, w, h, lead, area, r: PAD_R * aw, cs, floorY: h - bottom + 6 };
  }
  const laneW = Math.round(clamp(w * 0.3, 84, 150));
  const gap = 12;
  const hitY = Math.round(clamp(h * 0.74, top + 200, h - bottom - 96));
  const cx = w / 2;
  const x = [cx - laneW / 2 - gap / 2, cx + laneW / 2 + gap / 2];
  const cs = Math.round(clamp(Math.min(w, h) * 0.13, 48, 96));
  const pps = (hitY - top + 10) / lead;
  // A note is a flat gem, thin enough that the closest two on a drum never touch.
  const gem = Math.round(clamp(pps * 0.06, 8, 18));
  return { game, w, h, lead, laneW, x, hitY, cs, pps, gem, floorY: h - bottom + 6 };
}

export default function BeatGame({ game, pet, photo, stage, chubby = 0, songId, own = null, mode: diff = 'normal', settings: saved, setSettings: saveSettings, audio: givenAudio, best, onEnd, onQuit }) {
  // Practice from the "Out of steam" panel is for this visit, not a setting.
  const { settings, setSettings, startPractice } = useVisitPractice(saved, saveSettings);
  const say = useSay();
  const [{ song, chart, voice }] = useState(() => (own ? { song: own.song, chart: own.chart, voice: null } : builtIn(game, songId, diff)));
  const label = DIFF_NAMES[diff];
  const name = own ? own.name : song.name;
  const wrap = useRef(null);
  const bgCv = useRef(null);
  const fgCv = useRef(null);
  const petEl = useRef(null);
  const hud = useRef({});
  const [size, live] = useFitCanvas(wrap, fgCv);
  useNoScroll(wrap);
  const S = useRef(settings);
  S.current = settings;
  const [phase, setPhaseState] = useState('loading');
  useHoldXp(phase !== 'done' && phase !== 'failed');
  const phaseRef = useRef('loading');
  const setPhase = useCallback((p) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);
  const [result, setResult] = useState(null);
  const [panel, setPanel] = useState(false);
  const panelRef = useRef(false);
  panelRef.current = panel;
  const [quiet, setQuiet] = useState(false);
  const before = useRef(best || 0);
  const G = useRef(null);
  if (!G.current) G.current = { clock: null, run: null, down: [new Set(), new Set()], flash: [-1e9, -1e9], parts: [], pop: null, act: null, fps: [], still: !movingOn(), first: 0 };
  const L = useMemo(() => (size.w ? layoutFor(game, size.w, size.h, Beat.speedFor(diff, settings.speed)) : null), [game, size, settings.speed, diff]);
  const Lref = useRef(L);
  Lref.current = L;
  const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  // The song's stage, drawn once for this size.
  useEffect(() => {
    if (!L) return;
    const g = G.current;
    const dpr = Math.min(1.5, live.current.dpr);
    const cv = bgCv.current;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    cv.style.width = `${size.w}px`;
    cv.style.height = `${size.h}px`;
    const dark =
      document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    g.stage = makeStage(song.stage || 'night', size.w, size.h, dpr, { dark, floorY: L.floorY, clear: [[0, 80]] });
    g.still = !movingOn();
    g.font = getComputedStyle(wrap.current).fontFamily || 'system-ui, sans-serif';
  }, [L, size, song.stage, live]);
  useEffect(() => {
    G.current.clock?.setVolumes?.(settings.musicVolume, settings.hitSound ? settings.hitVolume : 0);
  }, [settings.musicVolume, settings.hitVolume, settings.hitSound]);

  // ---------- starting, pausing, ending ----------
  const begin = useCallback(() => {
    const g = G.current;
    const st = S.current;
    const practice = st.practice;
    const rate = practice ? st.practiceRate : 1;
    g.rate = rate;
    g.practice = practice;
    g.spb = 60 / (song.bpm * rate);
    g.length = chart.seconds / rate;
    if (own) g.clock.startBuffer(own.buffer, { rate, bpm: song.bpm, lead: song.own.lead });
    else g.clock.start(song, { rate, voices: { you: 'pet', rival: 'bot' }, voice });
    g.run = Beat.newBeatRun(chart, { rate, ghostTap: st.ghostTap, noFail: practice, diff });
    g.first = 0;
    g.parts = [];
    g.pop = null;
    g.act = null;
    g.flash = [-1e9, -1e9];
    g.hud = {};
    g.ended = false;
    before.current = Math.max(before.current, best || 0);
    setResult(null);
    setPhase('play');
  }, [song, chart, voice, own, diff, best, setPhase]);

  useEffect(() => {
    let gone = false;
    (async () => {
      const st = S.current;
      let a = givenAudio || null;
      if (!a && audioSupported()) {
        try {
          a = new JamAudio({ music: st.musicVolume, hits: st.hitSound ? st.hitVolume : 0, light: st.performance });
        } catch {
          a = null;
        }
      }
      if (a) {
        a.setVolumes(st.musicVolume, st.hitSound ? st.hitVolume : 0);
        await Promise.race([a.unlock(), wait(800)]);
        if (!a.running) {
          a.close();
          a = null;
        }
      }
      if (gone) return a?.close();
      G.current.clock = a || new SilentClock();
      setQuiet(!a);
      begin();
    })();
    return () => {
      gone = true;
      G.current.clock?.close();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = useCallback(() => {
    if (phaseRef.current !== 'play') return;
    G.current.clock.pause();
    setPhase('paused');
  }, [setPhase]);
  const resume = useCallback(() => {
    if (phaseRef.current !== 'paused') return;
    G.current.clock.unlock?.();
    G.current.resumeAt = performance.now() + 1500;
    setPhase('resuming');
  }, [setPhase]);
  useOnHide(() => {
    if (phaseRef.current === 'play' || phaseRef.current === 'resuming') {
      if (phaseRef.current === 'play') G.current.clock.pause();
      setPhase('paused');
    }
  });
  const restart = useCallback(() => {
    G.current.clock?.unlock?.();
    if (G.current.clock) begin();
  }, [begin]);
  const finish = useCallback(
    (failed) => {
      const g = G.current;
      if (g.ended) return;
      g.ended = true;
      const r = Beat.resultOf(g.run);
      const out = { ...r, practice: g.practice, rate: g.rate, newBest: !failed && !g.practice && r.score > before.current };
      setResult(out);
      setPhase(failed ? 'failed' : 'done');
      if (failed) g.clock.stopMusic();
      else setTimeout(() => phaseRef.current === 'done' && g.clock.stopMusic(), 2200);
      if (!failed && !g.practice) onEnd?.(r);
    },
    [onEnd, setPhase],
  );

  // ---------- input ----------
  const show = useCallback(
    (res, now, t) => {
      if (!res) return;
      const g = G.current;
      const st = S.current;
      if (res.kind === 'perfect' || res.kind === 'great' || res.kind === 'good') {
        g.pop = { kind: res.kind, at: now, err: res.err };
        res.note.hitAt = now;
        if (st.hitSound) g.clock.hit(res.kind);
        if (game === 'run' && res.note.hold > 0) g.act = { ...(g.act || {}), until: now + Math.max(0, res.note.end - t) * 1000 + 60 };
        sparks(g, res.note, res.kind === 'perfect' ? 1 : 0.6);
      } else if (res.kind === 'roll') {
        if (st.hitSound) g.clock.hit('good');
      } else if (res.kind === 'ghost') {
        if (res.hurt) g.pop = { kind: 'ghost', at: now };
      } else if (res.kind === 'drop') {
        g.pop = { kind: 'drop', at: now };
        g.missAt = now;
      }
    },
    [game],
  );
  const stampTime = (stamp) => {
    const now = performance.now();
    return stamp > 0 && Math.abs(stamp - now) < 1000 ? stamp : now;
  };
  const songT = (stamp) => G.current.clock.timeOf(stampTime(stamp)) - S.current.offsetMs / 1000;
  // A press: lane (Run 0 jump, 1 duck; Drums 0 low, 1 high; Pads -1), and for Pads where.
  const pressAt = useCallback(
    (lane, stamp, src, spot = null) => {
      const g = G.current;
      const now = performance.now();
      if (lane >= 0) g.down[lane].add(src);
      if (lane >= 0) g.flash[lane] = now;
      if (game === 'run') g.act = { kind: lane === 0 ? 'jump' : 'duck', at: now, until: now + (lane === 0 ? 400 : 320), src };
      if (game === 'drums') g.hitSide = { lane, at: now };
      if (phaseRef.current !== 'play' || !g.run) return;
      const t = songT(stamp);
      if (t < -0.4) return;
      const input = { lane, src };
      if (spot) Object.assign(input, spot);
      show(Beat.press(g.run, t, input), now, t);
      if (g.run.status === 'failed') finish(true);
    },
    [game, show, finish], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const releaseAt = useCallback(
    (lane, stamp, src) => {
      const g = G.current;
      if (lane >= 0) g.down[lane].delete(src);
      if (game === 'run' && g.act?.src === src && g.act.kind === 'duck') g.act.until = Math.min(g.act.until, performance.now() + 60);
      if (!g.run) return;
      if (phaseRef.current !== 'play' && phaseRef.current !== 'paused') return;
      const t = songT(stamp);
      show(Beat.release(g.run, t, src), performance.now(), t);
      if (g.run.status === 'failed') finish(true);
    },
    [game, show, finish], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    const down = (e) => {
      if (panelRef.current) return;
      const ph = phaseRef.current;
      if (PAUSE_KEYS.includes(e.code) || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        if (ph === 'play') pause();
        else if (ph === 'paused') resume();
        else if ((ph === 'done' || ph === 'failed') && e.key === 'Enter') restart();
        else if ((ph === 'done' || ph === 'failed') && e.key === 'Escape') onQuit();
        return;
      }
      const lane = actionOfKey(game, S.current.keys, e.code);
      if (lane == null || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      if (e.repeat) return;
      G.current.clock?.unlock?.();
      pressAt(lane, e.timeStamp, `k${e.code}`);
    };
    const up = (e) => {
      const lane = actionOfKey(game, S.current.keys, e.code);
      if (lane == null) return;
      releaseAt(lane, e.timeStamp, `k${e.code}`);
    };
    const blur = () => {
      for (let l = 0; l < 2; l++) for (const src of [...G.current.down[l]]) releaseAt(l, performance.now(), src);
      for (const src of [...(G.current.run?.held.keys() || [])]) releaseAt(-1, performance.now(), src);
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
    };
  }, [game, pause, resume, restart, onQuit, pressAt, releaseAt]);

  // Touch (and a mouse): Run and Pit Drums split the screen in two; Beat Pads takes the spot.
  const laneOfPoint = (e) => {
    const r = wrap.current.getBoundingClientRect();
    const x = (e.clientX - r.left) * (live.current.w / r.width);
    const y = (e.clientY - r.top) * (live.current.h / r.height);
    if (game === 'pads') {
      const a = Lref.current.area;
      return { lane: -1, spot: { x: (x - a.x) / a.w, y: (y - a.y) / a.h, r: PAD_R * 1.75 } };
    }
    const right = x >= live.current.w / 2;
    if (game === 'run') return { lane: right ? 0 : 1 };
    return { lane: right ? 1 : 0 };
  };
  const pointer = {
    onPointerDown: (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        /* a pointer the browser no longer knows */
      }
      G.current.clock?.unlock?.();
      const { lane, spot } = laneOfPoint(e);
      e.currentTarget.dataset[`p${e.pointerId}`] = String(lane);
      pressAt(lane, e.timeStamp, `p${e.pointerId}`, spot);
    },
    onPointerUp: (e) => up(e),
    onPointerCancel: (e) => up(e),
    onLostPointerCapture: (e) => up(e),
    onContextMenu: (e) => e.preventDefault(),
  };
  function up(e) {
    const k = `p${e.pointerId}`;
    const lane = e.currentTarget.dataset[k];
    if (lane == null) return;
    delete e.currentTarget.dataset[k];
    releaseAt(Number(lane), e.timeStamp, k);
  }

  // ---------- every frame ----------
  useFrames((dt) => {
    const g = G.current;
    const { w, h, dpr } = live.current;
    const Lv = Lref.current;
    if (!h || !Lv || !g.run || !g.stage || !fgCv.current) return;
    const now = performance.now();
    g.fps.push(now);
    if (g.fps.length > 120) g.fps.shift();
    if (wrap.current) wrap.current.pgBeat = { g, L: Lv, game, phase: phaseRef.current, offset: S.current.offsetMs / 1000 }; // read by the Playwright check only
    const ph = phaseRef.current;
    if (ph === 'resuming' && now >= g.resumeAt) {
      g.clock.resume();
      setPhase('play');
    }
    const st = S.current;
    const t = g.clock.songTime(now) - st.offsetMs / 1000;
    if (ph === 'play') {
      for (const e of Beat.advance(g.run, t)) {
        if (e.kind === 'miss') {
          g.pop = { kind: 'miss', at: now };
          g.missAt = now;
          e.note.missAt = now;
          g.clock.miss();
        } else if (e.kind === 'rollEnd') {
          g.pop = { kind: e.judged, at: now, err: 0 };
          e.note.hitAt = now;
        } else if (e.kind === 'tail') {
          e.note.hitAt = now;
          sparks(g, e.note, 0.5);
        }
      }
      if (g.run.status === 'failed') finish(true);
      else if (g.run.status === 'done') finish(false);
    }
    g.t = t;
    const beat = t / g.spb;
    const pulse = t >= 0 && ph !== 'failed' ? Math.exp(-frac(beat) * 5) : 0;
    drawStage(bgCv.current.getContext('2d'), g.stage, w, h, g.stage.dpr, { camX: 0, pulse, beat: Math.max(0, beat), still: g.still });
    const ctx = fgCv.current.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (game === 'run') drawRun(ctx, g, Lv, st, t, now);
    else if (game === 'pads') drawPads(ctx, g, Lv, st, t, now);
    else drawDrums(ctx, g, Lv, st, t, now);
    drawSparks(ctx, g, dt);
    drawPop(ctx, g, Lv, now);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    posePet(petEl.current, g, Lv, now, beat, t);
    updateHud(hud.current, g, t, now, ph);
  });

  // ---------- the screen ----------
  const cs = L?.cs || 90;
  const petPos = L ? petSpot(L) : { x: 0, y: 0 };
  const drawn = <PetWithGear species={pet.species} gear={pet.gear} stage={stage} mood="happy" size={cs} chubby={chubby} still />;
  const sad = <PetWithGear species={pet.species} gear={pet.gear} stage={stage} mood="sad" size={cs} chubby={chubby} still />;
  const grade = result?.grade;
  const keysLine = keyHint(game, settings.keys);
  return (
    <div className="pg-play pj-play pb-play">
      <div ref={wrap} className={`pg-stage pj-stage pb-stage pb-${game}`} onContextMenu={(e) => e.preventDefault()} {...pointer}>
        <canvas ref={bgCv} className="pg-canvas" aria-hidden="true" />
        <div ref={petEl} className="pj-char you pb-pet" style={{ width: cs, height: cs, left: petPos.x - cs / 2, top: petPos.y - cs }} aria-hidden="true">
          <div className="pj-char-in">
            <span className="pj-mood ok">{photo ? <PhotoPet photo={photo} size={cs} fit fallback={drawn} className="pg-photo" /> : drawn}</span>
            {!photo && <span className="pj-mood sad">{sad}</span>}
          </div>
        </div>
        <canvas ref={fgCv} className="pg-canvas pj-fg" role="img" aria-label={`${BEAT_NAMES[game]}: ${name}`} />
        {(game === 'run' || game === 'drums') && phase === 'play' && isTouch && (
          <div className="pb-sides" aria-hidden="true">
            <span>{game === 'run' ? 'Duck' : 'Low'}</span>
            <span>{game === 'run' ? 'Jump' : 'High'}</span>
          </div>
        )}
        <div className="pj-health pb-health" aria-hidden="true">
          {settings.showCounters && (
            <div className="pj-counts">
              {['perfect', 'great', 'good', 'miss'].map((k) => (
                <span key={k} className={`pj-count ${k}`}>
                  {JUDGE[k][0].replace('!', '')} <b ref={(el) => (hud.current[`n_${k}`] = el)}>0</b>
                </span>
              ))}
            </div>
          )}
          <div className="pj-health-row">
            <span className="pj-health-name you">{pet.name}</span>
            <div className="pj-health-bar pb-health-bar">
              <span className="pj-health-you pb-health-you" ref={(el) => (hud.current.health = el)} />
            </div>
          </div>
        </div>
        <div className="pg-hud pj-hud" onPointerDown={(e) => e.stopPropagation()}>
          <button className="pg-hud-btn" onClick={() => (phase === 'play' ? pause() : phase === 'paused' ? resume() : onQuit())} aria-label={phase === 'play' ? 'Pause' : 'Back'}>
            <Icon name={phase === 'play' || phase === 'resuming' ? 'pause' : 'left'} size={20} />
          </button>
          <div className="pj-top">
            <div className="pj-top-line">
              <b className="pj-song">{name}</b>
              <span className={`pj-diff${diff === 'impossible' || diff === 'nightmare' ? ' brutal' : ''}`}>
                {label}
                {result?.practice || settings.practice ? ' · Practice' : ''}
              </span>
            </div>
            <div className="pj-prog">
              <span ref={(el) => (hud.current.prog = el)} />
            </div>
            <div className="pj-top-line mono">
              <span ref={(el) => (hud.current.score = el)}>0</span>
              {settings.showAccuracy && <span ref={(el) => (hud.current.acc = el)}>100%</span>}
            </div>
          </div>
          <span className="pg-hud-gap" />
        </div>
        <div className="pj-count-in" ref={(el) => (hud.current.countIn = el)} aria-live="polite" />
        {!isTouch && keysLine && <div className="pb-keys" ref={(el) => (hud.current.keys = el)}>{keysLine}</div>}
        {quiet && phase === 'play' && <div className="pj-quiet">No sound on this device right now. The notes still keep the beat.</div>}
        {phase === 'paused' && !panel && (
          <div className="pg-panel pj-menu" role="dialog" aria-label="Paused" onPointerDown={(e) => e.stopPropagation()}>
            <b className="pg-panel-title">Paused</b>
            <span className="muted small">
              {name} · {label}
            </span>
            <div className="pj-menu-btns">
              <button className="btn primary" onClick={resume} autoFocus={!isTouch}>
                <Icon name="play" size={18} /> {say('Keep going', 'Resume')}
              </button>
              <button className="btn" onClick={restart}>
                <Icon name="repeat" size={18} /> {say('Start over', 'Restart')}
              </button>
              <button className="btn" onClick={() => setPanel(true)}>
                <Icon name="sliders" size={18} /> Settings
              </button>
              <button className="btn" onClick={onQuit}>
                <Icon name="left" size={18} /> Quit
              </button>
            </div>
            <span className="muted tiny">Esc or Enter resumes too.</span>
          </div>
        )}
        {panel && (
          <div className="pj-sheet-wrap" onPointerDown={(e) => e.stopPropagation()}>
            <JamSettings settings={settings} setSettings={setSettings} onClose={() => setPanel(false)} inGame />
          </div>
        )}
        {phase === 'done' && result && (
          <div className="pg-panel pj-result" role="dialog" aria-label="Song finished" onPointerDown={(e) => e.stopPropagation()}>
            <span className="pj-grade" style={{ '--g': GRADE_COLORS[grade] || '#9aa4b1' }}>
              {grade}
            </span>
            <b className="pg-panel-title">{result.newBest ? 'New best!' : result.fullCombo ? 'Full combo!' : resultLine(result.accuracy)}</b>
            {result.fullCombo && result.newBest && <span className="pj-chip">Full combo</span>}
            <span className="pg-panel-big mono">{result.score.toLocaleString()}</span>
            <div className="pj-stats">
              <span>
                Accuracy <b className="mono">{result.accuracy.toFixed(2)}%</b>
              </span>
              <span>
                Best combo <b className="mono">{result.maxCombo}</b>
              </span>
              {['perfect', 'great', 'good', 'miss'].map((k) => (
                <span key={k} className={`pj-stat-${k}`}>
                  {JUDGE[k][0].replace('!', '')} <b className="mono">{result.counts[k]}</b>
                </span>
              ))}
              {result.drops > 0 && (
                <span>
                  Let go early <b className="mono">{result.drops}</b>
                </span>
              )}
            </div>
            {result.practice ? (
              <span className="muted small">Practice at {Math.round(result.rate * 100)}% speed: {own ? 'not kept as a best.' : 'not on the board.'}</span>
            ) : (
              <span className="muted small">
                Best <span className="mono">{Math.max(before.current, result.score).toLocaleString()}</span>
                {own ? ' · kept on this device' : ''}
              </span>
            )}
            <div className="pg-panel-btns">
              <button className="btn primary" onClick={restart} autoFocus={!isTouch}>
                Play again
              </button>
              <button className="btn" onClick={onQuit}>
                {say('Back', 'Songs')}
              </button>
            </div>
          </div>
        )}
        {phase === 'failed' && result && (
          <div className="pg-panel pj-result" role="dialog" aria-label="Out of steam" onPointerDown={(e) => e.stopPropagation()}>
            <b className="pg-panel-title">Out of steam!</b>
            <span className="muted">
              {pet.name} ran out of steam at {clockText(Math.max(0, G.current.t || 0) * (G.current.rate || 1))} of {clockText(chart.seconds)}.
            </span>
            <span className="muted small">Practice mode can’t run out, and you can slow the song down.</span>
            <div className="pg-panel-btns">
              <button className="btn primary" onClick={restart} autoFocus={!isTouch}>
                {say('Play again', 'Try again')}
              </button>
              <button
                className="btn"
                onClick={() => {
                  S.current = startPractice();
                  restart();
                }}
              >
                Practice
              </button>
              <button className="btn" onClick={onQuit}>
                {say('Back', 'Songs')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// A built-in song's chart and what the singers sing (the Pet Jam tune it follows).
function builtIn(game, songId, diff) {
  const song = songOf(songId);
  const chart = beatChartOf(game, songId, diff);
  return { song, chart, voice: chartFor(song, chart.jamDiff || diff).voice };
}

function resultLine(acc) {
  if (acc >= 95) return 'Amazing!';
  if (acc >= 85) return 'Great playing!';
  if (acc >= 70) return 'Nice run!';
  return 'Song cleared!';
}

function keyHint(game, keys) {
  const k = (lanes) => lanes.flatMap((l) => keys[l].filter(Boolean).map(keyLabel)).join(' ');
  if (game === 'run') return `Jump ${k([2, 3])} Space · Duck ${k([0, 1])}`;
  if (game === 'drums') return `Low drum ${k([0, 1])} · High drum ${k([2, 3])}`;
  return `Tap the targets, or press ${k([0, 1, 2, 3])}`;
}

// Where your pet stands (its feet).
function petSpot(L) {
  if (L.game === 'run') return { x: L.petX, y: L.groundY };
  if (L.game === 'pads') return { x: L.area.x + L.cs * 0.55, y: L.floorY };
  return Beat.drumsPet(L);
}

function posePet(el, g, L, now, beat, t) {
  if (!el) return;
  const inner = el.firstChild;
  let x = 0;
  let y = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;
  const still = g.still;
  if (!still && beat >= 0) {
    const b = 1 - frac(beat);
    y -= b * b * b * (L.game === 'run' ? 3 : 5);
    sy += b * b * 0.02;
  }
  const a = g.act;
  if (L.game === 'run' && a && now < a.until + 200) {
    if (a.kind === 'jump') {
      const H = L.cs * 0.9;
      const up = (now - a.at) / 1000;
      const left = (a.until - now) / 1000;
      // Up quickly, float while held, down at the end.
      const k = Math.min(1, up / 0.14) * Math.min(1, Math.max(0, (left + 0.2) / 0.2));
      y -= H * Math.sin((k * Math.PI) / 2);
      rot -= 8 * k;
    } else if (now < a.until) {
      sy *= 0.6;
      sx *= 1.18;
    }
  } else if (L.game === 'drums' && g.hitSide && now - g.hitSide.at < 140) {
    const k = 1 - (now - g.hitSide.at) / 140;
    rot += (g.hitSide.lane === 0 ? -10 : g.hitSide.lane === 1 ? 10 : 0) * k;
    y += 4 * k;
  } else if (L.game === 'pads' && g.pop && now - g.pop.at < 200 && g.pop.kind !== 'miss') {
    const k = 1 - (now - g.pop.at) / 200;
    y -= 10 * k;
  }
  const missing = now - (g.missAt || -1e9) < 380;
  if (missing && !still) x += Math.sin(now / 22) * 4;
  if (el.dataset.miss !== String(missing)) {
    el.dataset.miss = String(missing);
    el.classList.toggle('miss', missing);
  }
  void t;
  inner.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
}

function updateHud(h, g, t, now, ph) {
  const run = g.run;
  if (h.score && g.hud.score !== run.score) {
    g.hud.score = run.score;
    h.score.textContent = run.score.toLocaleString();
  }
  if (h.acc) {
    const a = Beat.liveAccuracy(run);
    if (g.hud.acc !== a) {
      g.hud.acc = a;
      h.acc.textContent = `${a.toFixed(a === 100 ? 0 : 2)}%`;
    }
  }
  for (const k of ['perfect', 'great', 'good', 'miss']) {
    const el = h[`n_${k}`];
    if (el && g.hud[k] !== run.counts[k]) {
      g.hud[k] = run.counts[k];
      el.textContent = run.counts[k];
    }
  }
  if (h.health) {
    const v = Math.round(run.health * 400) / 400;
    if (g.hud.health !== v) {
      g.hud.health = v;
      h.health.style.transform = `scaleX(${v.toFixed(4)})`;
      h.health.classList.toggle('low', v < 0.2);
    }
  }
  if (h.prog) h.prog.style.transform = `scaleX(${clamp(t / g.length, 0, 1).toFixed(4)})`;
  if (h.keys) {
    const on = ph === 'play' && t < 0.5;
    if (g.hud.keys !== on) {
      g.hud.keys = on;
      h.keys.style.opacity = on ? '1' : '0';
    }
  }
  if (h.countIn) {
    let text = '';
    if (ph === 'resuming') text = String(Math.max(1, Math.ceil((g.resumeAt - now) / 500)));
    else if (ph === 'play' && t < 0) {
      const b = Math.floor(t / g.spb) + COUNT_IN_BEATS;
      text = ['3', '2', '1', 'Go!'][b] || '';
    }
    if (g.hud.countIn !== text) {
      g.hud.countIn = text;
      h.countIn.textContent = text;
      h.countIn.classList.remove('go');
      if (text) {
        void h.countIn.offsetWidth;
        h.countIn.classList.add('go');
      }
    }
  }
}

// ---------- effects ----------
function sparks(g, note, power) {
  if (g.still) return;
  const n = Math.round((g.perfLight ? 3 : 9) * power);
  const at = note.fx || { x: 0, y: 0 };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (note.i % 7);
    g.parts.push({ x: at.x, y: at.y, a, sp: 110 + ((i * 37) % 7) * 26 * power, life: 0, max: 0.3 + ((i * 13) % 5) * 0.04, r: 2 + (i % 3), c: at.c || '#ffd34d' });
  }
  if (g.parts.length > 140) g.parts.splice(0, g.parts.length - 140);
}
function drawSparks(ctx, g, dt) {
  if (!g.parts.length) return;
  ctx.globalCompositeOperation = 'lighter';
  const keep = [];
  for (const p of g.parts) {
    p.life += dt;
    if (p.life >= p.max) continue;
    keep.push(p);
    const k = p.life / p.max;
    const d = p.sp * p.life * (1 - k * 0.5);
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = mix(p.c, '#ffffff', 0.4);
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(p.a) * d, p.y + Math.sin(p.a) * d, p.r * (1 - k * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  g.parts = keep;
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
// The last judgment and the combo.
function drawPop(ctx, g, L, now) {
  const cx = L.game === 'run' ? L.w * 0.58 : L.w / 2;
  const py = L.game === 'run' ? L.groundY - L.cs * 2.1 : L.game === 'pads' ? L.area.y + 24 : L.hitY + L.laneW * 0.2 + 26;
  const pop = g.pop;
  if (pop && JUDGE[pop.kind]) {
    const age = (now - pop.at) / 1000;
    if (age < 0.7) {
      const [text, color] = JUDGE[pop.kind];
      const fs = Math.round(clamp(L.w * 0.07, 20, 36));
      ctx.globalAlpha = age > 0.45 ? 1 - (age - 0.45) / 0.25 : 1;
      ctx.font = `800 ${fs}px ${g.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(10,12,22,0.7)';
      const y = py - (g.still ? 0 : age * 12);
      ctx.strokeText(text, cx, y);
      ctx.fillStyle = color;
      ctx.fillText(text, cx, y);
      if ((pop.kind === 'great' || pop.kind === 'good') && Math.abs(pop.err) > Beat.WINDOWS.perfect) {
        ctx.font = `700 ${Math.round(fs * 0.42)}px ${g.font}`;
        const tag = pop.err < 0 ? 'early' : 'late';
        ctx.strokeText(tag, cx, y + fs * 0.62);
        ctx.fillStyle = '#e8ecf4';
        ctx.fillText(tag, cx, y + fs * 0.62);
      }
      ctx.globalAlpha = 1;
    }
  }
  if (g.run.combo >= 4) {
    const fs = Math.round(clamp(L.w * 0.05, 15, 26));
    ctx.font = `800 ${fs}px ${g.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,12,22,0.65)';
    const text = `${g.run.combo} combo`;
    const y = py + fs * 1.6;
    ctx.strokeText(text, cx, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, cx, y);
  }
}

// ---------- Beat Run ----------
function drawRun(ctx, g, L, st, t, now) {
  const { w, h, groundY, petX, pps } = L;
  const notes = g.run.notes;
  const xOf = (tt) => petX + (tt - t) * pps;
  // Gaps in the ground (held notes: glide across).
  const holes = [];
  while (g.first < notes.length && xOf(notes[g.first].end) < -120) g.first++;
  for (let i = g.first; i < notes.length; i++) {
    const n = notes[i];
    if (xOf(n.t) > w + 120) break;
    if (n.lane === 0 && n.hold > 0) holes.push([xOf(n.t) - 10, xOf(n.end) + 10, n]);
  }
  // The ground, scrolling by.
  ctx.fillStyle = 'rgba(12,14,26,0.82)';
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = rgba(st.colors[0], 0.9);
  ctx.fillRect(0, groundY, w, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  const off = ((t * pps) % 48 + 48) % 48;
  for (let x = -off; x < w; x += 48) ctx.fillRect(x, groundY + 14, 22, 3);
  for (const [x0, x1, n] of holes) {
    ctx.fillStyle = '#05060c';
    ctx.fillRect(x0, groundY - 1, x1 - x0, h - groundY + 1);
    const c = n.state === 'miss' || n.state === 'drop' ? '#8a90a0' : st.colors[2];
    ctx.fillStyle = rgba(c, 0.85);
    ctx.fillRect(x0 - 3, groundY - 2, 4, 26);
    ctx.fillRect(x1 - 1, groundY - 2, 4, 26);
    // A dotted line to glide along.
    ctx.fillStyle = rgba(c, n.state === 'held' || n.state === 'done' ? 0.95 : 0.55);
    const ly = groundY - L.cs * 0.95;
    for (let x = Math.max(x0, -10); x < Math.min(x1, w + 10); x += 14) ctx.fillRect(x, ly, 7, 3);
  }
  // Obstacles: a crate on the ground to jump, a drone at head height to duck
  // (small enough that the closest two never touch).
  if (!g.crate || g.crate.run !== g.run) {
    let gap = Infinity;
    for (let i = 1; i < notes.length; i++) gap = Math.min(gap, notes[i].t - (notes[i - 1].t + notes[i - 1].hold));
    g.crate = { run: g.run, size: Math.round(clamp(Math.min(L.cs * 0.42, gap * pps * 0.7), 16, 46)) };
  }
  const size = g.crate.size;
  for (let i = g.first; i < notes.length; i++) {
    const n = notes[i];
    const x = xOf(n.t);
    if (x > w + 80) break;
    if (x < -80 && !(n.hold > 0)) continue;
    const missed = n.state === 'miss';
    if (n.lane === 0) {
      n.fx = { x, y: groundY - size, c: st.colors[2] };
      if (n.hold > 0) continue;
      ctx.save();
      ctx.translate(x, groundY);
      if (missed && !g.still) ctx.rotate(Math.min(0.5, (now - (n.missAt || now)) / 600));
      ctx.globalAlpha = missed ? 0.45 : 1;
      ctx.fillStyle = missed ? '#7d8494' : '#e0913a';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-size / 2, -size, size, size, 5) : ctx.rect(-size / 2, -size, size, size);
      ctx.fill();
      ctx.strokeStyle = missed ? '#5b6170' : '#8c4f16';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-size / 2 + 5, -size + 5);
      ctx.lineTo(size / 2 - 5, -5);
      ctx.moveTo(size / 2 - 5, -size + 5);
      ctx.lineTo(-size / 2 + 5, -5);
      ctx.stroke();
      ctx.restore();
    } else {
      const y = groundY - L.cs * 0.78;
      n.fx = { x, y, c: st.colors[0] };
      const hover = g.still ? 0 : Math.sin(now / 120 + n.i) * 2;
      ctx.globalAlpha = missed ? 0.45 : 1;
      ctx.fillStyle = missed ? '#7d8494' : '#3b4a6b';
      ctx.beginPath();
      ctx.ellipse(x, y + hover, size * 0.62, size * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = missed ? '#9aa0ad' : '#c9d3e6';
      ctx.fillRect(x - size * 0.75, y + hover - size * 0.42, size * 0.5, 3);
      ctx.fillRect(x + size * 0.25, y + hover - size * 0.42, size * 0.5, 3);
      ctx.fillStyle = missed ? '#ff7a8a' : st.colors[0];
      ctx.beginPath();
      ctx.arc(x - size * 0.2, y + hover, size * 0.11, 0, Math.PI * 2);
      ctx.fill();
      // A line down to the ground, so you can see when it's over you.
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x - 1, y + hover + size * 0.3, 2, groundY - y - size * 0.3);
      ctx.globalAlpha = 1;
    }
  }
  // Where your pet is: a soft line on the ground.
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(petX - 1, groundY - 6, 2, 12);
}

// ---------- Beat Pads ----------
const PAD_COLORS = (st) => [st.colors[0], st.colors[1], st.colors[2], st.colors[3]];
function drawPads(ctx, g, L, st, t, now) {
  const { area, r } = L;
  const approach = g.run.chart.rules.approach / g.rate;
  ctx.fillStyle = 'rgba(8,11,22,0.42)';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(area.x - 8, area.y - 8, area.w + 16, area.h + 16, 18) : ctx.rect(area.x - 8, area.y - 8, area.w + 16, area.h + 16);
  ctx.fill();
  const P = (x, y) => [area.x + x * area.w, area.y + y * area.h];
  const notes = g.run.notes;
  while (g.first < notes.length && notes[g.first].end < t - 0.6) g.first++;
  const cols = PAD_COLORS(st);
  const showing = [];
  for (let i = g.first; i < notes.length; i++) {
    const n = notes[i];
    if (n.t - t > approach) break;
    showing.push(n);
  }
  // The path from one target to the next, faint.
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 6]);
  for (let k = 1; k < showing.length; k++) {
    const a = showing[k - 1];
    const b = showing[k];
    if (b.src === 'harmony' || a.state !== 'wait' || Math.abs(a.t - b.t) < 1e-6) continue;
    const [ax, ay] = P(...(a.path ? a.path[a.path.length - 1] : [a.x, a.y]));
    const [bx, by] = P(b.x, b.y);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Later ones first, so the next one is on top.
  for (let k = showing.length - 1; k >= 0; k--) {
    const n = showing[k];
    const c = cols[n.i % 4];
    const [x, y] = P(n.x, n.y);
    n.fx = { x, y, c };
    const since = (now - (n.hitAt || 0)) / 1000;
    if ((n.state === 'hit' || n.state === 'done') && n.hitAt) {
      if (since > 0.25) continue;
      const [ex, ey] = n.path ? P(...n.path[n.path.length - 1]) : [x, y];
      ctx.globalAlpha = 1 - since / 0.25;
      ctx.strokeStyle = c;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(ex, ey, r * (1 + since * 2.2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    if (n.state === 'miss' || n.state === 'drop') {
      if (t - n.end > 0.3) continue;
      ctx.globalAlpha = 0.3;
    } else {
      const fadeIn = clamp((approach - (n.t - t)) / (approach * 0.3), 0, 1);
      ctx.globalAlpha = fadeIn;
    }
    // A slide: its track, and a ball along it while held.
    if (n.path) {
      const [ex, ey] = P(...n.path[n.path.length - 1]);
      ctx.strokeStyle = rgba(c, 0.5);
      ctx.lineCap = 'round';
      ctx.lineWidth = r * 1.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      if (n.state === 'held') {
        const f = clamp((t - n.t) / Math.max(0.01, n.end - n.t), 0, 1);
        const bx = x + (ex - x) * f;
        const by = y + (ey - y) * f;
        n.fx = { x: bx, y: by, c };
        ctx.fillStyle = mix(c, '#ffffff', 0.35);
        ctx.beginPath();
        ctx.arc(bx, by, r * 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bx, by, r * 1.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
    }
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    // The ring closing in: on the target right on the beat.
    if (n.state === 'wait' && n.t >= t) {
      const k = (n.t - t) / approach;
      ctx.strokeStyle = mix(c, '#ffffff', 0.5);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r * (1 + 2.2 * k), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

// ---------- Pit Drums ----------
function drawDrums(ctx, g, L, st, t, now) {
  const { x, laneW, hitY, pps } = L;
  const cols = [st.colors[1], st.colors[2]];
  // The two tracks.
  for (let l = 0; l < 2; l++) {
    ctx.fillStyle = `rgba(8,11,22,${(0.35 + st.laneOpacity * 0.4).toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x[l] - laneW / 2, -10, laneW, hitY + 10 + laneW * 0.3, 14) : ctx.rect(x[l] - laneW / 2, -10, laneW, hitY + 10);
    ctx.fill();
  }
  // The drums at the bottom (lit while pressed).
  for (let l = 0; l < 2; l++) {
    const lit = g.down[l].size > 0 || now - g.flash[l] < 110;
    ctx.fillStyle = lit ? mix(cols[l], '#ffffff', 0.35) : rgba(cols[l], 0.85);
    ctx.beginPath();
    ctx.ellipse(x[l], hitY, laneW * 0.44, laneW * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,24,40,0.7)';
    ctx.fillRect(x[l] - laneW * 0.4, hitY + laneW * 0.08, laneW * 0.8, laneW * 0.16);
  }
  const notes = g.run.notes;
  while (g.first < notes.length && notes[g.first].end < t - 0.5) g.first++;
  const yOf = (tt) => hitY - (tt - t) * pps;
  const rad = L.gem;
  for (let i = g.first; i < notes.length; i++) {
    const n = notes[i];
    const y = yOf(n.t);
    if (y < -rad * 2) break;
    if (n.kind === 'roll') {
      // A drumroll: across both drums, from its start to its end.
      const y1 = yOf(n.end);
      const left = x[0] - laneW / 2 + 6;
      const width = x[1] + laneW / 2 - 6 - left;
      const done = n.state === 'done' || n.state === 'miss';
      if (done && t - n.end > 0.4) continue;
      ctx.globalAlpha = done ? 0.3 : 0.78;
      ctx.fillStyle = '#f2b82e';
      ctx.beginPath();
      const top = Math.min(y, y1) - rad * 0.7;
      const hh = Math.abs(y - y1) + rad * 1.4;
      ctx.roundRect ? ctx.roundRect(left, top, width, hh, rad * 0.7) : ctx.rect(left, top, width, hh);
      ctx.fill();
      ctx.fillStyle = '#3a2a05';
      ctx.font = `800 ${Math.round(clamp(laneW * 0.16, 12, 20))}px ${g.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ty = clamp(Math.max(y1, Math.min(y, hitY)) - 18, top + 14, top + hh - 14);
      ctx.fillText(n.state === 'roll' ? `${Math.min(n.hits, n.need)} / ${n.need}` : 'Drumroll!', (x[0] + x[1]) / 2, ty);
      ctx.globalAlpha = 1;
      n.fx = { x: (x[0] + x[1]) / 2, y: hitY, c: '#f2b82e' };
      continue;
    }
    const cx = x[n.lane];
    n.fx = { x: cx, y: hitY, c: cols[n.lane] };
    if (n.state === 'hit') {
      const since = (now - (n.hitAt || now)) / 1000;
      if (since > 0.2) continue;
      ctx.globalAlpha = 1 - since / 0.2;
      ctx.strokeStyle = cols[n.lane];
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, hitY, laneW * 0.44 * (1 + since * 1.5), laneW * 0.18 * (1 + since * 1.5), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    const missed = n.state === 'miss';
    if (missed && t - n.t > 0.5) continue;
    ctx.globalAlpha = missed ? 0.3 : 1;
    // A flat gem across the drum (a big hit: one across both).
    const gh = L.gem;
    // (Drawn once, by the low half, unless that half was hit already.)
    const pair = notes[i - 1];
    if (n.big && n.lane === 1 && pair?.big && Math.abs(pair.t - n.t) < 1e-6 && (pair.state === 'wait' || pair.state === 'miss')) continue;
    const left = n.big ? x[0] - laneW * 0.42 : cx - laneW * 0.42;
    const width = n.big ? x[1] - x[0] + laneW * 0.84 : laneW * 0.84;
    ctx.fillStyle = n.big ? '#ffe28a' : cols[n.lane];
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(left, y - gh / 2, width, gh, gh / 2) : ctx.rect(left, y - gh / 2, width, gh);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (n.big) {
      ctx.fillStyle = cols[0];
      ctx.fillRect(x[0] - laneW * 0.2, y - gh * 0.18, laneW * 0.4, gh * 0.36);
      ctx.fillStyle = cols[1];
      ctx.fillRect(x[1] - laneW * 0.2, y - gh * 0.18, laneW * 0.4, gh * 0.36);
    }
    ctx.globalAlpha = 1;
  }
}
