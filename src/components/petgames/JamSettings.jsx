import { useEffect, useRef, useState } from 'react';
import { JamAudio, SilentClock, audioSupported } from '../../petgames/jamAudio.js';
import { drawPreview } from '../../petgames/jamDraw.js';
import { COLOR_PRESETS, DEFAULTS, DEFAULT_KEYS, RANGES, SKINS, bindKey, cleanSettings, conflictsOf, keyLabel } from '../../petgames/jamSettings.js';
import { CloseIcon } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useSay } from './kit.js';

// Pet Jam's settings (3.4): the same panel from the song list and from the
// pause menu. Everything saves on this device right away (setSettings).

const Switch = ({ checked, onChange, label }) => (
  <label className="switch" title={label}>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    <span />
  </label>
);

function Row({ label, hint, children }) {
  return (
    <div className="pj-row">
      <span className="pj-row-text">
        <span>{label}</span>
        {hint && <span className="muted tiny">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

function Slider({ label, hint, value, min, max, step, onChange, show }) {
  return (
    <label className="pj-slider">
      <span className="pj-row-text">
        <span>{label}</span>
        {hint && <span className="muted tiny">{hint}</span>}
      </span>
      <span className="pj-slider-in">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
        <b className="mono">{show(value)}</b>
      </span>
    </label>
  );
}

export function NotePreview({ skin, color, lane, size = 34 }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) drawPreview(ref.current, skin, color, lane, Math.min(3, window.devicePixelRatio || 1));
  }, [skin, color, lane]);
  return <canvas ref={ref} className="pj-preview" style={{ width: size, height: size }} aria-hidden="true" />;
}

export default function JamSettings({ settings, setSettings, onClose, inGame = false }) {
  const s = settings;
  const set = (patch) => setSettings(cleanSettings({ ...s, ...patch }));
  const [listen, setListen] = useState(null); // [lane, slot] waiting for a key
  const [note, setNote] = useState('');
  const [check, setCheck] = useState(false);
  const conflicts = conflictsOf(s.keys);
  const listenRef = useRef(listen);
  listenRef.current = listen;
  const sRef = useRef(s);
  sRef.current = s;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const checkRef = useRef(check);
  checkRef.current = check;

  // Keys: the next key pressed goes to the box that's waiting; Escape cancels
  // (or closes the panel). Before the game or the dialog sees it.
  useEffect(() => {
    const down = (e) => {
      const l = listenRef.current;
      if (l) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') return setListen(null);
        const r = bindKey(sRef.current.keys, l[0], l[1], e.code);
        setNote(r.note);
        if (r.keys !== sRef.current.keys) setSettings(cleanSettings({ ...sRef.current, keys: r.keys }));
        if (!r.note || r.keys !== sRef.current.keys) setListen(null);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (checkRef.current) setCheck(false);
        else closeRef.current();
      }
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [setSettings]);

  // Pet Jam, Beat Run, Beat Pads and Pit Drums all play by these.
  const title = useSay()('Music game settings', 'Pet Jam settings');
  const pct = (v) => `${Math.round(v * 100)}%`;
  return (
    <div
      className={`pj-sheet${inGame ? ' in-game' : ''}`}
      role="dialog"
      aria-label={title}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="panel-head">
        <h2>{check ? 'Check my timing' : title}</h2>
        <span className="spacer" />
        <button className="icon-btn" onClick={() => (check ? setCheck(false) : onClose())} aria-label={check ? 'Back to settings' : 'Close settings'}>
          {check ? <Icon name="left" size={20} /> : <CloseIcon />}
        </button>
      </div>
      {check ? (
        <TimingCheck
          offset={s.offsetMs}
          onUse={(ms) => {
            set({ offsetMs: ms });
            setCheck(false);
          }}
        />
      ) : (
        <div className="pj-sheet-body">
          <section className="pj-sec">
            <h3 className="fun-cap">Keys</h3>
            <div className="pj-keys">
              {s.keys.map((pair, lane) => (
                <div key={lane} className="pj-key-row">
                  <NotePreview skin={s.skin} color={s.colors[lane]} lane={lane} size={30} />
                  <span className="pj-key-lane">Lane {lane + 1}</span>
                  {pair.map((code, slot) => {
                    const waiting = listen && listen[0] === lane && listen[1] === slot;
                    const clash = code && conflicts.has(code);
                    return (
                      <button
                        key={slot}
                        className={`pj-key${waiting ? ' waiting' : ''}${clash ? ' clash' : ''}`}
                        onClick={() => {
                          setNote('');
                          setListen(waiting ? null : [lane, slot]);
                        }}
                        aria-label={`Lane ${lane + 1}, ${slot ? 'second' : 'first'} key: ${waiting ? 'press a key' : keyLabel(code)}${clash ? ', also used on another lane' : ''}`}
                      >
                        {waiting ? 'Press a key' : keyLabel(code)}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className={`small ${conflicts.size ? 'pj-warn' : 'muted'}`} aria-live="polite">
              {note ||
                (conflicts.size
                  ? `${[...conflicts].map(keyLabel).join(', ')} ${conflicts.size === 1 ? 'is' : 'are'} on two lanes. Pick another key for one of them.`
                  : 'Tap a box, then press the key you want. Esc or Enter pauses a song. A keyboard on an iPad works too.')}
            </p>
            <div className="pj-btn-row">
              <button
                className="btn small"
                onClick={() => {
                  setListen(null);
                  setNote('');
                  set({ keys: DEFAULT_KEYS });
                }}
              >
                Reset keys (D F J K and arrows)
              </button>
            </div>
          </section>

          <section className="pj-sec">
            <h3 className="fun-cap">Touch</h3>
            <Row label="Bigger tap zones" hint="Split the whole screen into four lanes for your fingers.">
              <Switch checked={s.bigZones} onChange={(v) => set({ bigZones: v })} label="Bigger tap zones" />
            </Row>
          </section>

          <section className="pj-sec">
            <h3 className="fun-cap">Notes</h3>
            <Slider label="Scroll speed" value={s.speed} min={RANGES.speed[0]} max={RANGES.speed[1]} step={0.1} onChange={(v) => set({ speed: v })} show={(v) => v.toFixed(1)} />
            <Row label="Downscroll" hint="Notes fall down to targets at the bottom.">
              <Switch checked={s.downscroll} onChange={(v) => set({ downscroll: v })} label="Downscroll" />
            </Row>
            <Row label="Middlescroll" hint="Your lanes in the middle; the rival’s are hidden.">
              <Switch checked={s.middlescroll} onChange={(v) => set({ middlescroll: v })} label="Middlescroll" />
            </Row>
            <div className="pj-field">
              <span>Note look</span>
              <div className="pj-skins" role="radiogroup" aria-label="Note look">
                {SKINS.map(([id, name]) => (
                  <button key={id} role="radio" aria-checked={s.skin === id} className={`pj-skin${s.skin === id ? ' on' : ''}`} onClick={() => set({ skin: id })}>
                    <span className="pj-skin-pics">
                      {[0, 1, 2, 3].map((l) => (
                        <NotePreview key={l} skin={id} color={s.colors[l]} lane={l} size={22} />
                      ))}
                    </span>
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="pj-field">
              <span>Lane colors</span>
              <div className="pj-presets" role="radiogroup" aria-label="Lane colors">
                {COLOR_PRESETS.map(([id, name, cols]) => (
                  <button
                    key={id}
                    role="radio"
                    aria-checked={s.colorPreset === id}
                    className={`pj-preset${s.colorPreset === id ? ' on' : ''}`}
                    onClick={() => set({ colorPreset: id })}
                  >
                    <span className="pj-swatches">
                      {cols.map((c, i) => (
                        <i key={i} style={{ background: c }} />
                      ))}
                    </span>
                    {name}
                  </button>
                ))}
                <button
                  role="radio"
                  aria-checked={s.colorPreset === 'custom'}
                  className={`pj-preset${s.colorPreset === 'custom' ? ' on' : ''}`}
                  onClick={() => set({ colorPreset: 'custom', colors: s.colors })}
                >
                  <span className="pj-swatches">
                    {s.colors.map((c, i) => (
                      <i key={i} style={{ background: c }} />
                    ))}
                  </span>
                  My own
                </button>
              </div>
              {s.colorPreset === 'custom' && (
                <div className="pj-custom">
                  {s.colors.map((c, i) => (
                    <label key={i} className="pj-color">
                      <input
                        type="color"
                        value={c}
                        onChange={(e) => {
                          const next = [...s.colors];
                          next[i] = e.target.value;
                          set({ colorPreset: 'custom', colors: next });
                        }}
                        aria-label={`Lane ${i + 1} color`}
                      />
                      <span>Lane {i + 1}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <Slider label="Note size" value={s.noteSize} min={RANGES.noteSize[0]} max={RANGES.noteSize[1]} step={0.05} onChange={(v) => set({ noteSize: v })} show={pct} />
            <Slider
              label="Lane background"
              hint="Darker lanes are easier to read."
              value={s.laneOpacity}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => set({ laneOpacity: v })}
              show={pct}
            />
          </section>

          <section className="pj-sec">
            <h3 className="fun-cap">Sound</h3>
            <Slider label="Music" value={s.musicVolume} min={0} max={1} step={0.05} onChange={(v) => set({ musicVolume: v })} show={pct} />
            <Row label="Hit sound" hint="A soft tick when you hit a note.">
              <Switch checked={s.hitSound} onChange={(v) => set({ hitSound: v })} label="Hit sound" />
            </Row>
            {s.hitSound && <Slider label="Hit sound volume" value={s.hitVolume} min={0} max={1} step={0.05} onChange={(v) => set({ hitVolume: v })} show={pct} />}
          </section>

          <section className="pj-sec">
            <h3 className="fun-cap">Timing</h3>
            <Row label="Ghost tapping" hint="On: pressing when there’s no note is fine. Off: it breaks your combo.">
              <Switch checked={s.ghostTap} onChange={(v) => set({ ghostTap: v })} label="Ghost tapping" />
            </Row>
            <Slider
              label="Timing offset"
              hint="If notes feel early or late with your headphones or speaker."
              value={s.offsetMs}
              min={RANGES.offsetMs[0]}
              max={RANGES.offsetMs[1]}
              step={5}
              onChange={(v) => set({ offsetMs: v })}
              show={(v) => `${v > 0 ? '+' : ''}${v} ms`}
            />
            <div className="pj-btn-row">
              <button className="btn small" onClick={() => setCheck(true)}>
                <Icon name="clock" size={16} /> Check my timing
              </button>
            </div>
            <Row label="Show accuracy">
              <Switch checked={s.showAccuracy} onChange={(v) => set({ showAccuracy: v })} label="Show accuracy" />
            </Row>
            <Row label="Show Perfect / Great / Good / Miss counts">
              <Switch checked={s.showCounters} onChange={(v) => set({ showCounters: v })} label="Show judgment counts" />
            </Row>
          </section>

          <section className="pj-sec">
            <h3 className="fun-cap">Practice</h3>
            <Row label="Practice mode" hint="You can’t run out of breath, and you can slow the song down. Practice isn’t on the board.">
              <Switch checked={s.practice} onChange={(v) => set({ practice: v })} label="Practice mode" />
            </Row>
            {s.practice && <Slider label="Song speed" value={s.practiceRate} min={0.5} max={1} step={0.05} onChange={(v) => set({ practiceRate: v })} show={pct} />}
            {inGame && <p className="muted tiny">Practice changes start when you restart the song.</p>}
          </section>

          <section className="pj-sec">
            <h3 className="fun-cap">Older phones</h3>
            <Row label="Fewer effects" hint="Fewer sparks and no glow, if the notes stutter.">
              <Switch checked={s.performance} onChange={(v) => set({ performance: v })} label="Fewer effects" />
            </Row>
          </section>

          <div className="pj-btn-row end">
            <button
              className="btn small"
              onClick={() => {
                setListen(null);
                setNote('');
                setSettings(cleanSettings(DEFAULTS));
              }}
            >
              Reset all settings
            </button>
            <button className="btn primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// The timing check: a steady beat; tap along (screen or any key) and it
// works out how early or late you hear it. offset = the middle of your taps.
const CHECK_BPM = 100;
const CHECK_TAPS = 12;
function TimingCheck({ offset, onUse }) {
  const clock = useRef(null);
  const spb = 60 / CHECK_BPM;
  const [taps, setTaps] = useState([]);
  const [on, setOn] = useState(false);
  const dot = useRef(null);

  const start = () => {
    clock.current?.close();
    let a = null;
    if (audioSupported()) {
      try {
        a = new JamAudio({ music: 0.9, hits: 0 });
        a.unlock();
      } catch {
        a = null;
      }
    }
    clock.current = a || new SilentClock();
    clock.current.metronome(CHECK_BPM, 200);
    setTaps([]);
    setOn(true);
  };
  useEffect(() => () => clock.current?.close(), []);

  const tap = (stamp) => {
    const c = clock.current;
    if (!c || !on || taps.length >= CHECK_TAPS + 2) return;
    const now = performance.now();
    const t = c.timeOf(stamp > 0 && Math.abs(stamp - now) < 1000 ? stamp : now);
    if (t < -spb / 2) return;
    const err = t - Math.round(t / spb) * spb;
    setTaps((x) => [...x, err]);
  };
  const tapRef = useRef(tap);
  tapRef.current = tap;
  useEffect(() => {
    const down = (e) => {
      if (e.key === 'Escape' || e.repeat) return;
      if (e.key === ' ' || /^(Key|Digit|Arrow)/.test(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        tapRef.current(e.timeStamp);
      }
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, []);
  // The dot flashes on each beat, from the audio clock.
  useEffect(() => {
    if (!on) return undefined;
    let raf = 0;
    const loop = () => {
      const c = clock.current;
      if (c && dot.current) {
        const t = c.songTime(performance.now());
        const ph = t >= 0 ? (t / spb) % 1 : 1;
        const k = Math.max(0, 1 - ph * 3);
        dot.current.style.transform = `scale(${(1 + k * 0.35).toFixed(3)})`;
        dot.current.style.opacity = (0.45 + k * 0.55).toFixed(3);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on, spb]);

  // The first two taps are a warm-up.
  const used = taps.slice(2);
  const sorted = [...used].sort((a, b) => a - b);
  const mid = sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)] * 1000) : 0;
  const ms = Math.max(-300, Math.min(300, Math.round(mid / 5) * 5));
  const done = used.length >= CHECK_TAPS;
  return (
    <div className="pj-check">
      <p className="muted small">
        Put on the headphones or speaker you play with. Tap along to the click (the screen, Space, or any letter key). Now: {offset > 0 ? '+' : ''}
        {offset} ms.
      </p>
      <button
        className={`pj-check-pad${on ? ' on' : ''}`}
        onPointerDown={(e) => {
          e.preventDefault();
          if (!on) start();
          else tap(e.timeStamp);
        }}
        aria-label={on ? 'Tap along to the beat' : 'Start the beat'}
      >
        <span ref={dot} className="pj-check-dot" />
        <b>{!on ? 'Tap to start' : done ? 'All done' : `Tap along · ${Math.min(used.length, CHECK_TAPS)}/${CHECK_TAPS}`}</b>
      </button>
      {used.length > 0 && (
        <p className="small" aria-live="polite">
          {Math.abs(mid) < 8 ? 'You’re right on the beat.' : mid > 0 ? `You tap about ${mid} ms late.` : `You tap about ${-mid} ms early.`}
        </p>
      )}
      <div className="pj-btn-row">
        <button className="btn small" onClick={start}>
          {on ? 'Start over' : 'Start'}
        </button>
        <button className="btn primary small" disabled={!done} onClick={() => onUse(ms)}>
          Use {ms > 0 ? '+' : ''}
          {ms} ms
        </button>
      </div>
    </div>
  );
}
