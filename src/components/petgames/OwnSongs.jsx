import { useEffect, useMemo, useRef, useState } from 'react';
import { clockText, gradeOf, starsOf } from '../../../functions/shared/petjam.js';
import { beatChartFor } from '../../../functions/shared/beatGames.js';
import { BPM_MAX, BPM_MIN, gridAt, tapTempo } from '../../petgames/ownSong/analyze.js';
import { ownSong } from '../../petgames/ownSong/chart.js';
import { CANT_OPEN, currentSong, forgetCurrent, keep, openFile } from '../../petgames/ownSong/load.js';
import { deleteSong, listSongs, putSong, saveBest } from '../../petgames/ownSong/store.js';
import { JamAudio, audioSupported } from '../../petgames/jamAudio.js';
import { Icon } from '../shell/icons.jsx';
import { Stars } from './JamMenu.jsx';

// Play your own song (3.8), in Pet Jam's and the beat games' song lists:
// choose a song file on this device, and it's played and charted right
// here. Nothing is uploaded and there's no team board for it; this device
// keeps the analysis, your beat fixes and your bests (ownSong/store.js).
// The beat check plays the song with a click on each beat, to fix the
// tempo (×2, ÷2, tap along) and the timing (earlier or later).

const STAGES = { reading: 'Opening the song…', decoding: 'Opening the song…', analyzing: 'Finding the beat' };
const OFFSET_MAX = 250;

function newClock(settings) {
  if (!audioSupported()) return null;
  try {
    const a = new JamAudio({ music: settings.musicVolume, hits: 0, light: true });
    a.unlock();
    return a;
  } catch {
    return null;
  }
}

export default function OwnSongs({ game, mode, settings, onPlay }) {
  const [state, setState] = useState(() => {
    const c = currentSong();
    return c ? { phase: 'ready', ...c } : { phase: 'idle' };
  });
  const [saved, setSaved] = useState([]);
  const [checking, setChecking] = useState(false);
  const [taps, setTaps] = useState([]);
  const check = useRef(null);
  const refresh = () => listSongs().then(setSaved, () => {});
  useEffect(() => {
    refresh();
    return () => check.current?.close();
  }, []);

  const rec = state.phase === 'ready' ? state.rec : null;
  const bpm = rec?.bpm;
  const beat0 = rec ? rec.beat0 + (rec.offset || 0) / 1000 : 0;
  const made = useMemo(() => (rec && state.feats ? ownSong(state.feats, { name: rec.name, hash: rec.hash, bpm, beat0 }) : null), [rec?.hash, state.feats, bpm, beat0]); // eslint-disable-line react-hooks/exhaustive-deps
  const chart = made ? (game === 'jam' ? made.chart(mode) : beatChartFor(game, made.song, mode, { jamOf: made.chart })) : null;
  const best = rec?.bests?.[game]?.[mode] || 0;

  function stopCheck() {
    check.current?.close();
    check.current = null;
    setChecking(false);
  }
  // The beat check: the song from where it is (or a quarter in), with clicks.
  function playCheck(from = null) {
    const prev = check.current;
    const at = prev && prev.startAt != null ? prev.songTime() + prev.lead : null;
    prev?.close();
    const a = newClock(settings);
    if (!a || !made) return setChecking(false);
    const dur = state.buffer.duration;
    const start = from ?? at ?? Math.min(dur * 0.25, Math.max(0, dur - 30));
    a.startBuffer(state.buffer, { bpm: made.song.bpm, lead: made.song.own.lead, clicks: true, from: Math.max(0, Math.min(dur - 1, start)) });
    a.lead = made.song.own.lead;
    check.current = a;
    setChecking(true);
  }
  // A change to the beat while it plays: hear it straight away.
  useEffect(() => {
    if (check.current) playCheck();
  }, [made]); // eslint-disable-line react-hooks/exhaustive-deps

  async function choose(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopCheck();
    setTaps([]);
    setState({ phase: 'loading', stage: 'reading', progress: 0 });
    try {
      const got = await openFile(file, (stage, progress) => setState((s) => (s.phase === 'loading' ? { ...s, stage, progress } : s)));
      setState({ phase: 'ready', ...got });
    } catch (err) {
      setState({ phase: 'error', error: err?.kind ? err.message : CANT_OPEN });
    }
    refresh();
  }
  function update(patch) {
    const next = { ...rec, ...patch };
    setState((s) => ({ ...s, rec: next }));
    keep(next);
    putSong({ ...next, feats: state.feats });
  }
  const setTempo = (b) => {
    if (!(b >= BPM_MIN / 2 && b <= BPM_MAX * 1.4)) return;
    const g = gridAt(state.feats, b);
    update({ bpm: g.bpm, beat0: g.beat0 });
  };
  function tap() {
    const now = performance.now() / 1000;
    const next = [...taps.filter((t) => now - t < 3), now].slice(-12);
    setTaps(next);
    const b = tapTempo(next);
    if (b && Math.abs(b / bpm - 1) > 0.01) setTempo(b);
  }
  async function remove(hash) {
    await deleteSong(hash);
    if (rec?.hash === hash) {
      stopCheck();
      forgetCurrent();
      setState({ phase: 'idle' });
    }
    refresh();
  }
  function play() {
    stopCheck();
    const hash = rec.hash;
    onPlay({
      own: {
        song: made.song,
        chart,
        buffer: state.buffer,
        name: rec.name,
        best,
        onBest: (score) =>
          saveBest(hash, game, mode, score).then((r) => {
            if (!r) return;
            const { feats, ...plain } = r; // eslint-disable-line no-unused-vars
            keep(plain);
          }),
      },
    });
  }

  const others = saved.filter((s) => s.hash !== rec?.hash);
  return (
    <div className="own-songs">
      <div className="own-head">
        <span className="pj-song-art own-art" aria-hidden="true">
          <Icon name="sound" size={20} />
        </span>
        <span className="pj-song-text">
          <b>Play your own song</b>
          <span className="muted tiny">This song stays on your device. Nothing is uploaded, and there’s no team board for it.</span>
        </span>
      </div>
      {state.phase === 'loading' && (
        <div className="own-progress" role="status">
          <span className="small">
            {STAGES[state.stage]}
            {state.stage === 'analyzing' ? ` · ${Math.round((state.progress || 0) * 100)}%` : ''}
          </span>
          <span className="own-bar">
            <span style={{ transform: `scaleX(${state.stage === 'analyzing' ? Math.max(0.04, state.progress || 0) : 0.04})` }} />
          </span>
        </div>
      )}
      {state.phase === 'error' && <p className="own-note small">{state.error}</p>}
      {state.phase === 'ready' && made && chart && (
        <div className="own-card">
          <div className="own-title">
            <b className="own-name">{rec.name}</b>
            <span className="muted tiny">
              {Math.round(made.song.bpm)} BPM · {clockText(state.buffer.duration)}
            </span>
            <Stars n={starsOf(chart)} />
            <span className={`pj-best-grade${best ? '' : ' none'}`} title={best ? `Best ${best.toLocaleString()}` : 'Not played yet'}>
              {best ? gradeOf(best, chart.max) : 'New'}
            </span>
          </div>
          {state.long && <p className="own-note small">This song is longer than 8 minutes, so you’ll play the first 8.</p>}
          {made.song.own.weak && <p className="own-note small">There’s not much beat to follow in this song, so the notes may feel loose. Songs with a steady drum beat work best.</p>}
          <div className="own-check">
            <span className="fun-cap">Check the beat</span>
            <p className="muted tiny">Listen with a click on each beat. If the clicks don’t match, fix the speed or move them.</p>
            <div className="own-row">
              <button className="btn" onClick={() => (checking ? stopCheck() : playCheck())} aria-pressed={checking}>
                <Icon name={checking ? 'pause' : 'play'} size={16} /> {checking ? 'Stop' : 'Listen'}
              </button>
              <button className="btn" onClick={() => setTempo(bpm / 2)} aria-label="Half as fast">
                ÷2
              </button>
              <button className="btn" onClick={() => setTempo(bpm * 2)} aria-label="Twice as fast">
                ×2
              </button>
              <button className="btn own-tap" onClick={tap}>
                Tap
              </button>
            </div>
            <p className="muted tiny">Tap along to the beat four times or more to set the speed.</p>
            <label className="own-offset small">
              <span>
                Clicks {rec.offset ? `${Math.abs(rec.offset)} ms ${rec.offset < 0 ? 'earlier' : 'later'}` : 'right on time'}
              </span>
              <input type="range" min={-OFFSET_MAX} max={OFFSET_MAX} step={5} value={rec.offset || 0} onChange={(e) => update({ offset: Number(e.target.value) })} aria-label="Move the clicks earlier or later" />
            </label>
            {(Math.abs(rec.bpm - state.feats.grid.bpm) > 0.01 || Math.abs(rec.beat0 - state.feats.grid.beat0) > 1e-4 || !!rec.offset) && (
              <button className="link-btn small" onClick={() => update({ bpm: state.feats.grid.bpm, beat0: state.feats.grid.beat0, offset: 0 })}>
                Back to the beat it found
              </button>
            )}
          </div>
          <button className="btn primary pg-go own-play" onClick={play}>
            <Icon name="play" size={18} /> Play {rec.name.length > 24 ? 'your song' : rec.name}
          </button>
        </div>
      )}
      <label className="btn own-pick">
        <Icon name="plus" size={16} /> {state.phase === 'ready' ? 'Choose another song' : 'Choose a song file'}
        <input type="file" accept="audio/*" onChange={choose} className="own-file" disabled={state.phase === 'loading'} />
      </label>
      {others.length > 0 && (
        <div className="own-saved">
          <span className="muted tiny">On this device (choose its file again to play it; your bests and beat fixes come back):</span>
          <ul>
            {others.map((s) => (
              <li key={s.hash}>
                <span className="own-saved-name small">{s.name}</span>
                <span className="muted tiny mono">{Math.round(s.bpm)} BPM</span>
                <button className="icon-btn" onClick={() => remove(s.hash)} aria-label={`Remove ${s.name} from this device`}>
                  <Icon name="trash" size={16} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {rec && (
        <button className="link-btn small own-forget" onClick={() => remove(rec.hash)}>
          Remove this song from this device
        </button>
      )}
    </div>
  );
}
