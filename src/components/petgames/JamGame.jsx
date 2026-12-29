import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COUNT_IN_BEATS, DIFF_NAMES, STEPS_PER_BEAT, chartOf, clockText, layoutOf as songLayout, songOf } from '../../../functions/shared/petjam.js';
import { infTrack } from '../../../functions/shared/petjamInf.js';
import * as Jam from '../../petgames/jam.js';
import { JamAudio, SilentClock, audioSupported } from '../../petgames/jamAudio.js';
import { drawStage, layoutOf, makeSprites, makeStage, mix, rgba } from '../../petgames/jamDraw.js';
import { PAUSE_KEYS, keyLabel, laneOfKey } from '../../petgames/jamSettings.js';
import { PetWithGear } from '../PetGear.jsx';
import { PhotoPet } from '../PetPhoto.jsx';
import { Icon } from '../shell/icons.jsx';
import { movingOn, useFitCanvas, useFrames, useHoldXp, useNoScroll, useOnHide, useSay, useVisitPractice } from './kit.js';
import JamSettings from './JamSettings.jsx';

// Pet Jam (3.4): a four-lane sing-off. The rival sings a phrase, then it's
// your turn: hit your notes as they reach the targets, on the beat. The
// rules are in src/petgames/jam.js, the music in jamAudio.js (made right
// here, timed by the audio clock), the pictures in jamDraw.js. The two
// singers are page elements over the stage canvas, moved with transforms.
// 3.5: six difficulties (each with its own timing, health and slowest note
// speed, Jam.PLAY_RULES) and Infinite: one endless song (petjamInf.js),
// made a part at a time and played until you run out of breath.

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
// A new endless song each time (1 to 2^32 − 1, like the server checks).
const newSeed = () => 1 + Math.floor(Math.random() * (2 ** 32 - 2));
const frac = (x) => x - Math.floor(x);

// own (3.8, a song of your own): { song, chart, buffer, name } in place of
// songId: the music is your file, played from this device, and every
// note is yours (the rival just dances along).
export default function JamGame({ pet, photo, stage, chubby = 0, rival, songId, own = null, mode = 'normal', settings: saved, setSettings: saveSettings, audio: givenAudio, best, onEnd, onQuit }) {
  // Practice from the "Out of breath" panel is for this visit, not a setting.
  const { settings, setSettings, startPractice } = useVisitPractice(saved, saveSettings);
  const say = useSay();
  const inf = mode === 'infinite';
  // Infinite starts at Easy (each part then plays at its own difficulty).
  const diff = inf ? 'easy' : mode;
  const song = inf ? null : own ? own.song : songOf(songId);
  const chart = useMemo(() => (inf ? null : own ? own.chart : chartOf(songId, diff)), [inf, own, songId, diff]);
  const label = inf ? 'Infinite' : DIFF_NAMES[diff];
  const wrap = useRef(null);
  const bgCv = useRef(null);
  const fgCv = useRef(null);
  const world = useRef(null);
  const youEl = useRef(null);
  const rivalEl = useRef(null);
  const hud = useRef({});
  // The notes' canvas is as sharp as the screen; the stage behind is soft
  // anyway, so it's drawn at up to 1.5x (much less to fill each frame).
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
  const [insets, setInsets] = useState({ top: 0, bottom: 0 });
  const before = useRef(best || 0);
  const G = useRef(null);
  if (!G.current)
    G.current = {
      clock: null,
      run: null,
      down: [new Set(), new Set(), new Set(), new Set()],
      flash: new Array(8).fill(-1e9),
      parts: [],
      pop: null,
      poses: { p: { lane: -1, until: 0, miss: 0 }, r: { lane: -1, until: 0, miss: 0 } },
      cam: { x: 0, bump: 0, lastBar: -99 },
      first: 0,
      fps: [],
      still: !movingOn(),
      track: inf ? infTrack(newSeed()) : null,
      fed: 0,
    };
  // Harder and up: the notes never scroll slower than the difficulty's slowest.
  const L = useMemo(() => (size.w ? layoutOf(size.w, size.h, { ...settings, speed: Jam.speedFor(diff, settings.speed) }, insets) : null), [size, settings, insets, diff]);
  const Lref = useRef(L);
  Lref.current = L;
  const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  // The stage and note pictures, drawn once for this size and these settings
  // (in Infinite, again when a part in another song's style starts).
  const stageKind = inf ? 'inf' : song.stage;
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
      getComputedStyle(document.documentElement).colorScheme?.includes('dark') ||
      document.documentElement.dataset.theme === 'dark' ||
      (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    // The targets' row and the bars at the top, kept clear (Match Day's big
    // screen moves out of the way).
    // (Layout sizes, not getBoundingClientRect: the dialog's opening zoom would shrink them.)
    let bars = 0;
    for (const el of wrap.current.querySelectorAll('.pj-hud, .pj-health.top'))
      if (el.offsetParent === wrap.current) bars = Math.max(bars, el.offsetTop + el.offsetHeight);
    const clear = [
      [L.hitY - L.size * 0.8, L.hitY + L.size * 0.8],
      [0, bars],
    ];
    g.stageArgs = { w: size.w, h: size.h, dpr, opts: { dark, floorY: L.floorY, clear } };
    const kind = inf ? (g.part || g.track.at(0)).song.stage : song.stage;
    g.stage = makeStage(kind, size.w, size.h, dpr, g.stageArgs.opts);
    g.still = !movingOn();
    g.font = getComputedStyle(wrap.current).fontFamily || 'system-ui, sans-serif';
  }, [L && L.floorY, L && L.hitY, size, stageKind, settings.showCounters, settings.downscroll]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!L) return;
    G.current.sprites = makeSprites(settings.skin, settings.colors, L.size, live.current.dpr, settings.performance);
  }, [L, settings.skin, settings.colors, settings.performance, live]);
  // The safe areas (the notch, the home bar), for where the targets go.
  useEffect(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    setInsets({ top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 });
    probe.remove();
  }, [size.w, size.h]);
  useEffect(() => {
    G.current.clock?.setVolumes?.(settings.musicVolume, settings.hitSound ? settings.hitVolume : 0);
  }, [settings.musicVolume, settings.hitVolume, settings.hitSound]);

  // ---------- starting, pausing, ending ----------
  const begin = useCallback(() => {
    const g = G.current;
    const st = S.current;
    // Infinite is always at full speed, and you can run out of breath.
    const practice = !inf && st.practice;
    const rate = practice ? st.practiceRate : 1;
    g.rate = rate;
    g.practice = practice;
    const voices = { you: 'pet', rival: rival.kind === 'bot' ? 'bot' : 'rival' };
    if (inf) {
      // A new endless song for every run (the first one is already made).
      if (g.track.used) g.track = infTrack(newSeed());
      g.track.used = true;
      g.fed = 0;
      g.part = g.track.at(0);
      g.spb = 60 / g.part.song.bpm;
      g.sps = g.spb / STEPS_PER_BEAT;
      g.length = Infinity;
      g.clock.startEndless(g.track, { voices });
      g.run = Jam.newRun({ notes: [], seconds: Infinity }, { ghostTap: st.ghostTap, diff: 'easy' });
      feedRun(g, 0);
      if (g.stage && g.stage.kind !== g.part.song.stage) g.stage = makeStage(g.part.song.stage, g.stageArgs.w, g.stageArgs.h, g.stageArgs.dpr, g.stageArgs.opts);
    } else {
      g.spb = 60 / (song.bpm * rate);
      g.sps = g.spb / STEPS_PER_BEAT;
      g.length = chart.seconds / rate;
      if (own) g.clock.startBuffer(own.buffer, { rate, bpm: song.bpm, lead: song.own.lead });
      else g.clock.start(song, { rate, voices, voice: chart.voice });
      g.run = Jam.newRun(chart, { rate, ghostTap: st.ghostTap, noFail: practice, diff });
    }
    g.first = 0;
    g.parts = [];
    g.pop = null;
    g.flash.fill(-1e9);
    g.poses = { p: { lane: -1, until: 0, miss: 0 }, r: { lane: -1, until: 0, miss: 0 } };
    g.cam = { x: 0, bump: 0, lastBar: -99 };
    g.hud = {};
    g.ended = false;
    before.current = Math.max(before.current, best || 0);
    setResult(null);
    setPhase('play');
  }, [inf, own, chart, song, diff, rival.kind, best, setPhase]);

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
      const r = Jam.resultOf(g.run);
      if (inf) {
        // Infinite always ends here: your score and how long you lasted.
        const ms = Math.floor(r.t * 1000);
        const counts = r.score > 0 && ms >= 1000;
        setResult({ ...r, inf: true, ms, part: g.part, newBest: counts && r.score > before.current });
        setPhase('failed');
        g.clock.stopMusic();
        if (counts) onEnd?.({ score: r.score, ms, seed: g.track.seed });
        return;
      }
      const out = { ...r, practice: g.practice, rate: g.rate, newBest: !failed && !g.practice && r.score > before.current };
      setResult(out);
      setPhase(failed ? 'failed' : 'done');
      if (failed) g.clock.stopMusic();
      else setTimeout(() => phaseRef.current === 'done' && g.clock.stopMusic(), 2200);
      if (!failed && !g.practice) onEnd?.(r);
    },
    [inf, onEnd, setPhase],
  );
  // Leaving Infinite part way counts as the end of the run.
  const quit = useCallback(() => {
    const g = G.current;
    if (inf && g.run && !g.ended && (phaseRef.current === 'paused' || phaseRef.current === 'play' || phaseRef.current === 'resuming')) {
      g.ended = true;
      const r = Jam.resultOf(g.run);
      const ms = Math.floor(r.t * 1000);
      if (r.score > 0 && ms >= 1000) onEnd?.({ score: r.score, ms, seed: g.track.seed });
    }
    onQuit();
  }, [inf, onEnd, onQuit]);

  // ---------- input ----------
  const show = useCallback((res, now) => {
    if (!res) return;
    const g = G.current;
    const st = S.current;
    const lane = res.lane ?? res.note?.lane;
    if (res.kind === 'perfect' || res.kind === 'great' || res.kind === 'good') {
      g.flash[4 + lane] = now;
      g.pop = { kind: res.kind, at: now, err: res.err };
      g.poses.p = { ...g.poses.p, lane, until: now + Math.max(220, (res.note.hold || 0) * 1000) };
      if (st.hitSound) g.clock.hit(res.kind);
      sparks(g, lane, 'p', res.kind === 'perfect' ? 1 : 0.6, now);
    } else if (res.kind === 'ghost') {
      if (res.hurt) {
        g.pop = { kind: 'ghost', at: now };
        g.poses.p = { ...g.poses.p, miss: now + 300 };
      }
    } else if (res.kind === 'drop') {
      g.pop = { kind: 'drop', at: now };
      g.poses.p = { ...g.poses.p, miss: now + 300 };
    } else if (res.kind === 'tail') {
      g.flash[4 + lane] = now;
      sparks(g, lane, 'p', 0.5, now);
    }
  }, []);

  const stampTime = (stamp) => {
    const now = performance.now();
    return stamp > 0 && Math.abs(stamp - now) < 1000 ? stamp : now;
  };
  const pressLane = useCallback(
    (lane, stamp, src) => {
      const g = G.current;
      g.down[lane].add(src);
      if (phaseRef.current !== 'play' || !g.run) return;
      const t = g.clock.timeOf(stampTime(stamp)) - S.current.offsetMs / 1000;
      if (t < -0.4) return;
      show(Jam.press(g.run, lane, t), performance.now());
      if (g.run.status === 'failed') finish(true);
    },
    [show, finish],
  );
  const releaseLane = useCallback(
    (lane, stamp, src) => {
      const g = G.current;
      g.down[lane].delete(src);
      if (g.down[lane].size || !g.run) return;
      if (phaseRef.current !== 'play' && phaseRef.current !== 'paused') return;
      const t = g.clock.timeOf(stampTime(stamp)) - S.current.offsetMs / 1000;
      show(Jam.release(g.run, lane, t), performance.now());
      if (g.run.status === 'failed') finish(true);
    },
    [show, finish],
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
        else if ((ph === 'done' || ph === 'failed') && e.key === 'Escape') quit();
        return;
      }
      const lane = laneOfKey(S.current.keys, e.code);
      if (lane < 0 || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      if (e.repeat) return;
      G.current.clock?.unlock?.();
      pressLane(lane, e.timeStamp, `k${e.code}`);
    };
    const up = (e) => {
      const lane = laneOfKey(S.current.keys, e.code);
      if (lane < 0) return;
      releaseLane(lane, e.timeStamp, `k${e.code}`);
    };
    // A key held when the window loses focus never sends its "up".
    const blur = () => {
      for (let l = 0; l < 4; l++) for (const src of [...G.current.down[l]]) releaseLane(l, performance.now(), src);
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
    };
  }, [pause, resume, restart, quit, pressLane, releaseLane]);

  // Touch: each lane's zone takes any number of fingers.
  const zone = (lane) => ({
    onPointerDown: (e) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        /* a pointer the browser no longer knows */
      }
      G.current.clock?.unlock?.();
      pressLane(lane, e.timeStamp, `p${e.pointerId}`);
    },
    onPointerUp: (e) => releaseLane(lane, e.timeStamp, `p${e.pointerId}`),
    onPointerCancel: (e) => releaseLane(lane, e.timeStamp, `p${e.pointerId}`),
    onLostPointerCapture: (e) => releaseLane(lane, e.timeStamp, `p${e.pointerId}`),
    onContextMenu: (e) => e.preventDefault(),
  });

  // ---------- every frame ----------
  const blocks = useMemo(() => (song ? (song.own ? [{ start: 0, who: 'p' }] : songLayout(song).blocks) : null), [song]);
  useFrames((dt) => {
    const g = G.current;
    const { w, h, dpr } = live.current;
    const Lv = Lref.current;
    if (!h || !Lv || !g.run || !g.stage || !g.sprites || !fgCv.current) return;
    const now = performance.now();
    g.fps.push(now);
    if (g.fps.length > 120) g.fps.shift();
    if (wrap.current) wrap.current.pgJam = { g, phase: phaseRef.current, offset: S.current.offsetMs / 1000 }; // read by the Playwright check only
    const ph = phaseRef.current;
    if (ph === 'resuming' && now >= g.resumeAt) {
      g.clock.resume();
      setPhase('play');
    }
    const st = S.current;
    g.perfLight = st.performance;
    const t = g.clock.songTime(now) - st.offsetMs / 1000;
    // Infinite: the parts coming up are made a few seconds early.
    if (inf && ph === 'play') feedRun(g, t + Lv.lead + 3);
    if (ph === 'play') {
      for (const e of Jam.advance(g.run, t)) {
        if (e.kind === 'miss') {
          g.pop = { kind: 'miss', at: now };
          g.poses.p = { ...g.poses.p, miss: now + 380 };
          g.clock.miss();
        } else if (e.kind === 'rival') {
          g.flash[e.lane] = now;
          g.poses.r = { ...g.poses.r, lane: e.lane, until: now + Math.max(200, e.note.hold * 1000) };
          sparks(g, e.lane, 'r', 0.35, now);
        } else if (e.kind === 'tail') show(e, now);
      }
      if (g.run.status === 'failed') finish(true);
      else if (g.run.status === 'done') finish(false);
    }
    g.t = t;
    const still = g.still;
    // The beat, and who's singing (the camera leans that way). Infinite:
    // each part has its own tempo, and its own stage.
    let beat = t / g.spb;
    let step = Math.floor(t / g.sps);
    let parts = blocks;
    if (inf && t >= 0) {
      const p = g.track.at(t);
      const spb = 60 / p.song.bpm;
      beat = p.beat0 + (t - p.start) / spb;
      step = Math.floor(((t - p.start) / spb) * STEPS_PER_BEAT);
      parts = songLayout(p.song).blocks;
      g.progress = (t - p.start) / p.seconds;
      if (g.part !== p) {
        g.part = p;
        if (g.stage.kind !== p.song.stage) g.stage = makeStage(p.song.stage, g.stageArgs.w, g.stageArgs.h, g.stageArgs.dpr, g.stageArgs.opts);
      }
    } else if (inf) parts = g.track.parts[0] ? songLayout(g.track.parts[0].song).blocks : [];
    const pulse = t >= 0 && ph !== 'failed' ? Math.exp(-frac(beat) * 5) : 0;
    let who = g.who || 'r';
    for (const b of parts) if (b.start <= step && b.who !== 'n') who = b.who;
    g.who = who;
    const cam = g.cam;
    const target = still ? 0 : who === 'r' ? 16 : -16;
    cam.x += (target - cam.x) * Math.min(1, dt * 2.5);
    const bar = Math.floor(beat / 4);
    if (!still && t >= 0 && bar !== cam.lastBar && ph === 'play') {
      cam.lastBar = bar;
      cam.bump = 0.028;
    }
    cam.bump *= Math.exp(-dt * 7);
    // The stage.
    drawStage(bgCv.current.getContext('2d'), g.stage, w, h, g.stage.dpr, { camX: cam.x, pulse, beat: Math.max(0, beat), still });
    if (world.current) world.current.style.transform = `scale(${(1 + cam.bump).toFixed(4)})`;
    // The singers.
    poseChar(youEl.current, g.poses.p, now, beat, still, false);
    poseChar(rivalEl.current, g.poses.r, now, beat, still, true);
    // Lanes and notes.
    drawPlay(fgCv.current.getContext('2d'), g, Lv, st, t, now, dt, w, h, dpr, isTouch);
    updateHud(hud.current, g, t, now, ph, inf);
  });

  // ---------- the screen ----------
  const cs = L?.charSize || 120;
  const youX = L ? (settings.middlescroll ? size.w * 0.86 : size.w * 0.77) : 0;
  const rivalX = L ? (settings.middlescroll ? size.w * 0.14 : size.w * 0.23) : 0;
  const footY = L ? L.floorY : 0;
  const you = (mood) => {
    const drawn = <PetWithGear species={pet.species} gear={pet.gear} stage={stage} mood={mood} size={cs} chubby={chubby} still />;
    return photo ? <PhotoPet photo={photo} size={cs} fit fallback={drawn} className="pg-photo" /> : drawn;
  };
  const rivalArt = (mood) => {
    if (rival.kind === 'bot') return <TrotbotArt size={cs} />;
    const drawn = <PetWithGear species={rival.pet.species} gear={rival.pet.gear} stage={rival.st.stage} mood={mood} size={cs} chubby={rival.st.chubby} still />;
    return rival.photo ? <PhotoPet photo={rival.photo} size={cs} fit fallback={drawn} className="pg-photo" /> : drawn;
  };
  const rivalName = rival.kind === 'bot' ? 'Trotbot' : rival.pet.name;
  const zones = L ? zoneRects(L, size.w, settings.bigZones) : [];
  const grade = result?.grade;
  return (
    <div className="pg-play pj-play">
      <div ref={wrap} className="pg-stage pj-stage" onContextMenu={(e) => e.preventDefault()}>
        <div ref={world} className="pj-world">
          <canvas ref={bgCv} className="pg-canvas" aria-hidden="true" />
          <div ref={rivalEl} className="pj-char rival" style={{ width: cs, height: cs, left: rivalX - cs / 2, top: footY - cs }} aria-hidden="true">
            <div className="pj-char-in">
              <span className="pj-mood ok">{rivalArt('happy')}</span>
            </div>
          </div>
          <div ref={youEl} className="pj-char you" style={{ width: cs, height: cs, left: youX - cs / 2, top: footY - cs }} aria-hidden="true">
            <div className="pj-char-in">
              <span className="pj-mood ok">{you('happy')}</span>
              <span className="pj-mood sad">{you('sad')}</span>
            </div>
          </div>
        </div>
        <canvas ref={fgCv} className="pg-canvas pj-fg" role="img" aria-label={`Pet Jam: ${inf ? 'Infinite' : song.name}`} />
        <div className="pj-zones">
          {zones.map((z, i) => (
            <div key={i} className="pj-zone" style={{ left: z.x, width: z.w }} data-lane={i} {...zone(i)} />
          ))}
        </div>
        <div className={`pj-health${settings.downscroll ? ' top' : ''}`} aria-hidden="true">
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
            <span className="pj-health-name rival">{rivalName}</span>
            <div className="pj-health-bar">
              <span className="pj-health-you" ref={(el) => (hud.current.health = el)} />
              <span className="pj-health-knot" ref={(el) => (hud.current.knot = el)}>
                <Icon name="paw" size={14} />
              </span>
            </div>
            <span className="pj-health-name you">{pet.name}</span>
          </div>
        </div>
        <div className="pg-hud pj-hud">
          <button className="pg-hud-btn" onClick={() => (phase === 'play' ? pause() : phase === 'paused' ? resume() : quit())} aria-label={phase === 'play' ? 'Pause' : 'Back'}>
            <Icon name={phase === 'play' || phase === 'resuming' ? 'pause' : 'left'} size={20} />
          </button>
          <div className="pj-top">
            <div className="pj-top-line">
              {inf ? (
                <>
                  <b className="pj-song" ref={(el) => (hud.current.song = el)}>
                    Infinite
                  </b>
                  <span className="pj-diff" ref={(el) => (hud.current.diff = el)}>
                    Easy
                  </span>
                </>
              ) : (
                <>
                  <b className="pj-song">{song.name}</b>
                  <span className={`pj-diff${diff === 'impossible' || diff === 'nightmare' ? ' brutal' : ''}`}>
                    {label}
                    {result?.practice || settings.practice ? ' · Practice' : ''}
                  </span>
                </>
              )}
            </div>
            <div className="pj-prog">
              <span ref={(el) => (hud.current.prog = el)} />
            </div>
            <div className="pj-top-line mono">
              <span ref={(el) => (hud.current.score = el)}>0</span>
              {inf ? <span ref={(el) => (hud.current.clock = el)}>0:00</span> : settings.showAccuracy && <span ref={(el) => (hud.current.acc = el)}>100%</span>}
            </div>
          </div>
          <span className="pg-hud-gap" />
        </div>
        <div className="pj-count-in" ref={(el) => (hud.current.countIn = el)} aria-live="polite" />
        {quiet && phase === 'play' && <div className="pj-quiet">No sound on this device right now. The notes still keep the beat.</div>}
        {phase === 'paused' && !panel && (
          <div className="pg-panel pj-menu" role="dialog" aria-label="Paused">
            <b className="pg-panel-title">Paused</b>
            <span className="muted small">
              {inf ? `Infinite · ${clockText(Math.max(0, G.current.t || 0))} so far` : `${song.name} · ${label}`}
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
              <button className="btn" onClick={quit}>
                <Icon name="left" size={18} /> {inf ? 'End run' : 'Quit'}
              </button>
            </div>
            <span className="muted tiny">Esc or Enter resumes too.</span>
          </div>
        )}
        {panel && (
          <div className="pj-sheet-wrap">
            <JamSettings settings={settings} setSettings={setSettings} onClose={() => setPanel(false)} inGame />
          </div>
        )}
        {phase === 'done' && result && (
          <div className="pg-panel pj-result" role="dialog" aria-label="Song finished">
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
                Best <span className="mono">{Math.max(before.current, result.score).toLocaleString()}</span> · {own ? 'kept on this device' : `${pet.name} vs ${rivalName}`}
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
        {phase === 'failed' && result?.inf && (
          <div className="pg-panel pj-result" role="dialog" aria-label="Out of breath">
            <b className="pg-panel-title">{result.newBest ? 'New best!' : 'Out of breath!'}</b>
            <span className="pg-panel-big mono">{result.score.toLocaleString()}</span>
            <div className="pj-stats">
              <span>
                Lasted <b className="mono">{clockText(result.ms / 1000)}</b>
              </span>
              <span>
                Reached <b>{DIFF_NAMES[result.part?.plan.level] || 'Easy'}</b>
              </span>
              <span>
                Best combo <b className="mono">{result.maxCombo}</b>
              </span>
              {['perfect', 'great', 'good', 'miss'].map((k) => (
                <span key={k} className={`pj-stat-${k}`}>
                  {JUDGE[k][0].replace('!', '')} <b className="mono">{result.counts[k]}</b>
                </span>
              ))}
            </div>
            <span className="muted small">
              {pet.name} sang through {result.part ? result.part.k + 1 : 1} {result.part?.k ? 'parts' : 'part'} of the endless song, last in the style of {result.part?.song.name || 'Bench Warmup'}. Best{' '}
              <span className="mono">{Math.max(before.current, result.score).toLocaleString()}</span>
            </span>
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
        {phase === 'failed' && result && !result.inf && (
          <div className="pg-panel pj-result" role="dialog" aria-label="Out of breath">
            <b className="pg-panel-title">Out of breath!</b>
            <span className="muted">
              {pet.name} ran out of steam at {clockText(Math.max(0, G.current.t || 0) * (G.current.rate || 1))} of {clockText(chart.seconds)}. {rivalName} wins this one.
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

function resultLine(acc) {
  if (acc >= 95) return 'Amazing!';
  if (acc >= 85) return 'Great singing!';
  if (acc >= 70) return 'Nice jam!';
  return 'Song cleared!';
}

// Touch zones: under your lanes (or the whole width in four, for bigger zones).
function zoneRects(L, w, big) {
  if (big) return [0, 1, 2, 3].map((i) => ({ x: (w / 4) * i, w: w / 4 }));
  const lw = L.you.w;
  return L.you.x.map((cx, i) => {
    const left = i === 0 ? Math.max(0, cx - lw * 0.75) : cx - lw / 2;
    const right = i === 3 ? Math.min(w, cx + lw * 0.75) : cx + lw / 2;
    return { x: left, w: right - left };
  });
}

// ---------- effects ----------
function sparks(g, lane, who, power, now) {
  if (g.still) return;
  const st = g.perfLight;
  const n = Math.round((st ? 3 : 10) * power);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (now % 1000) / 160;
    const sp = 120 + ((i * 37) % 7) * 30 * power;
    g.parts.push({ lane, who, a, sp, x: 0, y: 0, life: 0, max: 0.32 + ((i * 13) % 5) * 0.04, r: 2 + (i % 3) });
  }
  if (g.parts.length > 160) g.parts.splice(0, g.parts.length - 160);
}

// A singer's pose this frame: a bob on the beat, a lean for each lane while
// singing it, a wobble on a miss.
function poseChar(el, p, now, beat, still, flip) {
  if (!el) return;
  const inner = el.firstChild;
  let x = 0;
  let y = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;
  if (!still && beat >= 0) {
    const b = 1 - frac(beat);
    y -= b * b * b * 5;
    sy += b * b * 0.025;
    sx -= b * b * 0.015;
  }
  if (now < p.until && p.lane >= 0) {
    const k = Math.min(1, (p.until - now) / 120);
    const lane = flip ? p.lane : p.lane;
    if (lane === 0) {
      rot -= 10 * k;
      x -= 8 * k;
    } else if (lane === 1) {
      sy -= 0.1 * k;
      sx += 0.07 * k;
      y += 5 * k;
    } else if (lane === 2) {
      sy += 0.09 * k;
      sx -= 0.05 * k;
      y -= 12 * k;
    } else {
      rot += 10 * k;
      x += 8 * k;
    }
  }
  const missing = now < p.miss;
  if (missing && !still) x += Math.sin(now / 22) * 4;
  if (el.dataset.miss !== String(missing)) {
    el.dataset.miss = String(missing);
    el.classList.toggle('miss', missing);
  }
  const singing = now < p.until;
  if (el.dataset.sing !== String(singing)) {
    el.dataset.sing = String(singing);
    el.classList.toggle('sing', singing);
  }
  inner.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
}

// Infinite: the parts to come, made and added to the run (and the band).
function feedRun(g, until) {
  g.track.upTo(until);
  while (g.fed < g.track.parts.length) {
    const p = g.track.parts[g.fed++];
    Jam.extendRun(g.run, p.chart.notes, { offset: p.start, diff: p.plan.level });
  }
}

function updateHud(h, g, t, now, ph, inf) {
  const run = g.run;
  if (inf) {
    // How long you've lasted (it stays put once the run is over).
    const c = clockText(Math.max(0, ph === 'play' || ph === 'resuming' ? t : g.run.t));
    if (h.clock && g.hud.clock !== c && Number.isFinite(t)) {
      g.hud.clock = c;
      h.clock.textContent = c;
    }
    const p = g.part;
    if (p && g.hud.part !== p && h.song && h.diff) {
      g.hud.part = p;
      h.song.textContent = `Infinite · ${p.song.name}`;
      h.diff.textContent = DIFF_NAMES[p.plan.level];
      h.diff.classList.toggle('brutal', p.plan.level === 'impossible' || p.plan.level === 'nightmare');
    }
  }
  if (h.score && g.hud.score !== run.score) {
    g.hud.score = run.score;
    h.score.textContent = run.score.toLocaleString();
  }
  if (h.acc) {
    const a = Jam.liveAccuracy(run);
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
      h.knot.style.left = `clamp(13px, ${((1 - v) * 100).toFixed(2)}%, calc(100% - 13px))`;
      h.knot.classList.toggle('low', v < 0.2);
    }
  }
  if (h.prog) h.prog.style.transform = `scaleX(${Math.max(0, Math.min(1, inf ? g.progress || 0 : t / g.length)).toFixed(4)})`;
  if (h.countIn) {
    let text = '';
    if (ph === 'resuming') text = String(Math.max(1, Math.ceil((g.resumeAt - now) / 500)));
    else if (ph === 'play' && t < 0) {
      const b = Math.floor(t / g.spb) + COUNT_IN_BEATS;
      text = ['3', '2', '1', 'Jam!'][b] || '';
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

// ---------- drawing the lanes ----------
function drawPlay(ctx, g, L, st, t, now, dt, w, h, dpr, touch) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const bump = g.cam.bump * 0.45;
  if (bump > 0.0005) {
    ctx.translate(w / 2, L.hitY);
    ctx.scale(1 + bump, 1 + bump);
    ctx.translate(-w / 2, -L.hitY);
  }
  const sprites = g.sprites;
  const groups = [
    ['r', L.rival],
    ['p', L.you],
  ];
  // Lane backgrounds.
  for (const [, G] of groups) {
    if (!G || st.laneOpacity <= 0) continue;
    const x0 = G.x[0] - G.w / 2 - 4;
    const gw = G.w * 4 + 8;
    ctx.fillStyle = `rgba(8,11,22,${(st.laneOpacity * 0.85).toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x0, -8, gw, h + 16, 14) : ctx.rect(x0, -8, gw, h + 16);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${(st.laneOpacity * 0.12).toFixed(3)})`;
    for (let i = 1; i < 4; i++) ctx.fillRect(G.x[0] - G.w / 2 + G.w * i - 0.5, 0, 1, h);
  }
  // Targets, lit while pressed, with a glow on a hit.
  const sz = L.size;
  for (const [who, G] of groups) {
    if (!G) continue;
    for (let lane = 0; lane < 4; lane++) {
      const sp = sprites[lane];
      const d = (sp.box / sp.px) * sz * G.scale;
      const x = G.x[lane];
      const y = L.hitY;
      const pressed = who === 'p' ? g.down[lane].size > 0 : now - g.flash[lane] < 120;
      ctx.drawImage(pressed ? sp.lit : sp.receptor, x - d / 2, y - d / 2, d, d);
      const since = now - g.flash[(who === 'p' ? 4 : 0) + lane];
      if (since < 260) {
        const k = 1 - since / 260;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k * (who === 'p' ? 0.9 : 0.55);
        const gd = d * (1.15 + (1 - k) * 0.35);
        ctx.drawImage(sp.glow, x - gd / 2, y - gd / 2, gd, gd);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
  // Your keys under the targets before the song starts.
  if (t < 0 && !touch) {
    ctx.font = `700 ${Math.round(Math.max(11, sz * 0.24))}px ${g.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let lane = 0; lane < 4; lane++) {
      const k = st.keys[lane].filter(Boolean).map(keyLabel).join(' ');
      const y = L.hitY + L.dir * (sz * 0.85);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillText(k, L.you.x[lane] + 1, y + 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(k, L.you.x[lane], y);
    }
  }
  // Notes, from the last ones still on screen to the newest coming in.
  const notes = g.run.notes;
  while (g.first < notes.length && notes[g.first].end < t - 1) g.first++;
  const pps = L.pxPerSec;
  for (let i = g.first; i < notes.length; i++) {
    const n = notes[i];
    if (n.t - t > L.lead) break;
    const G = n.who === 'p' ? L.you : L.rival;
    if (!G) continue;
    if (n.state === 'hit' || n.state === 'done') continue;
    if (n.who === 'r' && n.state !== 'wait' && n.hold <= 0) continue;
    const sp = sprites[n.lane];
    const x = G.x[n.lane];
    const d = (sp.box / sp.px) * sz * G.scale;
    const yHead = L.hitY + L.dir * (n.t - t) * pps;
    const faded = n.state === 'miss' || n.state === 'drop';
    if (n.hold > 0) {
      const held = n.state === 'held';
      const y0 = held ? L.hitY : yHead;
      const y1 = L.hitY + L.dir * (n.end - t) * pps;
      const tw = sz * G.scale * 0.34;
      const top = Math.min(y0, y1);
      const len = Math.abs(y1 - y0);
      if (len > 1) {
        const c = st.colors[n.lane];
        ctx.fillStyle = faded ? 'rgba(160,166,180,0.35)' : rgba(c, held ? 0.85 : 0.6);
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(x - tw / 2, top, tw, len, tw / 2) : ctx.rect(x - tw / 2, top, tw, len);
        ctx.fill();
        if (held && !st.performance) {
          ctx.fillStyle = rgba(mix(c, '#ffffff', 0.6), 0.8);
          ctx.fillRect(x - tw * 0.14, top, tw * 0.28, len);
        }
      }
      if (held) continue;
    }
    if (n.state !== 'wait' && !faded) continue;
    if (faded) ctx.globalAlpha = 0.32;
    ctx.drawImage(sp.note, x - d / 2, yHead - d / 2, d, d);
    if (faded) ctx.globalAlpha = 1;
  }
  // Sparks.
  if (g.parts.length) {
    ctx.globalCompositeOperation = 'lighter';
    const keep = [];
    for (const p of g.parts) {
      p.life += dt;
      if (p.life >= p.max) continue;
      keep.push(p);
      const G = p.who === 'p' ? L.you : L.rival;
      if (!G) continue;
      const k = p.life / p.max;
      const dist = p.sp * p.life * (1 - k * 0.5);
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = mix(st.colors[p.lane], '#ffffff', 0.45);
      ctx.beginPath();
      ctx.arc(G.x[p.lane] + Math.cos(p.a) * dist, L.hitY + Math.sin(p.a) * dist, p.r * (1 - k * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    g.parts = keep;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  // The last judgment and the combo.
  const pop = g.pop;
  const cx = (L.you.x[0] + L.you.x[3]) / 2;
  const py = L.hitY + L.dir * Math.max(sz * 1.9, 92);
  if (pop) {
    const age = (now - pop.at) / 1000;
    if (age < 0.7) {
      const [text, color] = JUDGE[pop.kind];
      const k = g.still ? 1 : age < 0.08 ? 0.75 + (age / 0.08) * 0.35 : 1.1 - Math.min(0.1, (age - 0.08) * 0.4);
      const fs = Math.round(Math.max(20, Math.min(40, L.you.w * 0.62)) * k);
      ctx.globalAlpha = age > 0.45 ? 1 - (age - 0.45) / 0.25 : 1;
      ctx.font = `800 ${fs}px ${g.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(10,12,22,0.7)';
      ctx.strokeText(text, cx, py - (g.still ? 0 : age * 14 * L.dir));
      ctx.fillStyle = color;
      ctx.fillText(text, cx, py - (g.still ? 0 : age * 14 * L.dir));
      if ((pop.kind === 'great' || pop.kind === 'good') && Math.abs(pop.err) > Jam.WINDOWS.perfect) {
        ctx.font = `700 ${Math.round(fs * 0.42)}px ${g.font}`;
        const tag = pop.err < 0 ? 'early' : 'late';
        ctx.strokeText(tag, cx, py + fs * 0.62);
        ctx.fillStyle = '#e8ecf4';
        ctx.fillText(tag, cx, py + fs * 0.62);
      }
      ctx.globalAlpha = 1;
    }
  }
  if (g.run.combo >= 4) {
    const fs = Math.round(Math.max(16, Math.min(30, L.you.w * 0.45)));
    ctx.font = `800 ${fs}px ${g.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,12,22,0.65)';
    const y = py + L.dir * fs * 1.7;
    const text = `${g.run.combo} combo`;
    ctx.strokeText(text, cx, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, cx, y);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// Trotbot, the team's robot: our own drawing.
export function TrotbotArt({ size = 96 }) {
  return (
    <svg className="pj-bot" viewBox="0 0 100 100" width={size} height={size}>
      <defs>
        <linearGradient id="pj-bot-shell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3d5a94" />
          <stop offset="1" stopColor="#1d3263" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="95" rx="26" ry="3.5" fill="rgba(0,0,0,0.25)" />
      <line x1="50" y1="15" x2="50" y2="6" stroke="#9aa4b1" strokeWidth="2.4" strokeLinecap="round" />
      <circle className="pj-bot-bulb" cx="50" cy="5" r="4.2" fill="#ffc23d" />
      <rect x="15" y="27" width="7" height="13" rx="2.5" fill="#ffc23d" />
      <rect x="78" y="27" width="7" height="13" rx="2.5" fill="#ffc23d" />
      <rect x="21" y="14" width="58" height="39" rx="13" fill="url(#pj-bot-shell)" stroke="#14284b" strokeWidth="2" />
      <rect x="28" y="20" width="44" height="26" rx="8" fill="#0b1428" />
      <g className="pj-bot-eyes" fill="#2fd3ff">
        <rect x="36" y="25.5" width="8" height="10" rx="3" />
        <rect x="56" y="25.5" width="8" height="10" rx="3" />
      </g>
      <path className="pj-bot-smile" d="M41 39.5 Q50 44.5 59 39.5" stroke="#2fd3ff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <ellipse className="pj-bot-mouth" cx="50" cy="40.5" rx="5" ry="3.4" fill="#2fd3ff" />
      <rect x="45" y="53" width="10" height="5" fill="#14284b" />
      <rect x="15" y="60" width="10" height="21" rx="5" fill="#2a4277" stroke="#14284b" strokeWidth="1.6" />
      <rect x="75" y="60" width="10" height="21" rx="5" fill="#2a4277" stroke="#14284b" strokeWidth="1.6" />
      <rect x="27" y="57" width="46" height="28" rx="9" fill="url(#pj-bot-shell)" stroke="#14284b" strokeWidth="2" />
      <circle cx="50" cy="69" r="5.5" fill="#ff7d3a" />
      <circle cx="50" cy="69" r="2.4" fill="#ffd6b8" />
      <rect x="33" y="62" width="8" height="3" rx="1.5" fill="#ffc23d" />
      <rect x="59" y="62" width="8" height="3" rx="1.5" fill="#2fd3a7" />
      <rect x="29" y="85" width="42" height="9" rx="4.5" fill="#1b2440" />
      <circle cx="36" cy="89.5" r="3" fill="#5d6878" />
      <circle cx="50" cy="89.5" r="3" fill="#5d6878" />
      <circle cx="64" cy="89.5" r="3" fill="#5d6878" />
    </svg>
  );
}
