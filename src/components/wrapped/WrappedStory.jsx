// Season Wrapped's story (4.0): full-screen slides, one stat each, each with
// its own colors, layout and way in (functions/shared/wrapped.js slidesFor
// picks them; slides.jsx and teamSlides.jsx draw them). Every slide has
// something to do with your finger (hold, swipe, drag, tap); if you don't, a
// hint shows and the slide finishes by itself. Tap the right side (or swipe
// left) to go on, the left side to go back, hold to pause, X to close. Drags
// on a slide's own interactive parts never move the story (only the very
// edges always do). Original music plays throughout (music.js: on by
// default, the speaker button mutes it, remembered on this device), changing
// with each part; it pauses while held or in the background and stops when
// the story closes. With Reduce Motion (or Animations off) the slides just
// fade, nothing bursts, rains or pulses, and the music still plays.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { animOn } from '../../motion.js';
import { useEscape } from '../../util.js';
import { GROUPS, slidesFor, topStats } from '../../../functions/shared/wrapped.js';
import { Floaters, SLIDES, SummaryCard } from './slides.jsx';
import { TEAM_SLIDES } from './teamSlides.jsx';
import { makeFx, play } from './fx.js';
import { music } from './music.js';
import { canvasBlob, drawWrappedImage, saveImage } from './wrappedImage.js';
import './wrapped.css';
import './wrappedPlay.css';

// How long each kind stays before moving on by itself (ms), counted from
// when its reveal is done (an interactive slide waits for that first).
const STAY = { intro: 6500, count: 6500, heat: 6500, donut: 6500, bars: 6500, title: 7500, scoreboard: 6500, pet: 6500, emoji: 6500, drive: 4500, build: 5500, trivia: 4500, crew: 6500, mosaic: 9000 };
const stayOf = (s) => STAY[s.kind] || 6000;
const ALL = { ...SLIDES, ...TEAM_SLIDES };
// The music for each part of the story (music.js), and the team part's build-up.
const PART = { intro: 'intro', lab: 'lab', work: 'work', comp: 'comp', fun: 'fun', team: 'team', end: 'end' };
const ENERGY = { drive: 1, build: 2, trivia: 1, crew: 2, mosaic: 2 };
const TEAM_KINDS = new Set(Object.keys(TEAM_SLIDES));
const noop = () => {};
// The edges of the screen always move the story, even over a slide's own
// interactive parts (draggable things never do).
const EDGE = 0.09;
// The ways a slide comes in, in turn.
const WAYS = ['zoom', 'slide', 'wipe', 'flip', 'drop', 'spin', 'rise', 'circle'];
const GROUP_LABEL = Object.fromEntries(GROUPS);

export default function WrappedStory({ data, name, preview = false, places = [], onShare, onClose, onSeen }) {
  const { me, team, win } = data;
  const slides = useMemo(() => slidesFor(me, team, win), [me, team, win]);
  const [at, setAt] = useState(0);
  const [prev, setPrev] = useState(null); // { i, dir } the slide going out
  const [dir, setDir] = useState(1);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [sound, setSound] = useState(() => !music.muted());
  const [lap, setLap] = useState(0);
  const calm = !animOn('move');
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const [fx, setFx] = useState(null);
  const s = slides[Math.min(at, slides.length - 1)];
  const Slide = ALL[s.kind];

  // Seen once (the Today card goes away); never for a manager's preview.
  const seen = useRef(false);
  useEffect(() => {
    if (!preview && !seen.current) {
      seen.current = true;
      onSeen?.();
    }
  }, [preview, onSeen]);

  // The music: plays while the story is open, never after.
  useEffect(() => {
    music.start();
    return () => music.stop();
  }, []);
  useEffect(() => {
    music.setPart(PART[s.group] || 'intro');
    if (ENERGY[s.kind] != null) music.setEnergy(ENERGY[s.kind]);
  }, [s.group, s.kind]);
  // Paused while held or in the background.
  useEffect(() => {
    if (held || hidden) music.pause();
    else music.resume();
  }, [held, hidden]);
  // Things pulse on the beat (not when calm).
  useEffect(() => {
    if (calm) return undefined;
    let flip = false;
    return music.onBeat((b) => {
      const el = rootRef.current;
      if (!el) return;
      flip = !flip;
      el.dataset.beat = flip ? 'a' : 'b';
      if (b.down) el.dataset.bar = el.dataset.bar === 'a' ? 'b' : 'a';
    });
  }, [calm]);

  // The effects canvas (not when calm).
  useEffect(() => {
    if (calm || !canvasRef.current) return undefined;
    const f = makeFx(canvasRef.current);
    setFx(f);
    return () => f.stop();
  }, [calm]);
  useEffect(() => fx?.clear(), [at, fx]);

  const go = useCallback(
    (d) => {
      setAt((i) => {
        const n = i + d;
        if (n < 0 || n >= slides.length) return i;
        setPrev({ i, dir: d });
        setDir(d);
        play(d > 0 ? 'tick' : 'back');
        return n;
      });
      setWaiting(false);
    },
    [slides.length],
  );
  const next = useCallback(() => go(1), [go]);
  const back = useCallback(() => go(-1), [go]);
  // The Next button shows a moment after a slide comes in (so a quick second
  // tap can't skip a slide before it starts waiting for you).
  const [nextAt, setNextAt] = useState(-1);
  useEffect(() => {
    const t = setTimeout(() => setNextAt(at), 700);
    return () => clearTimeout(t);
  }, [at]);
  // The slide going out stays under the new one while it comes in.
  useEffect(() => {
    if (!prev) return undefined;
    const t = setTimeout(() => setPrev(null), calm ? 250 : 750);
    return () => clearTimeout(t);
  }, [prev, calm]);
  // Paused while the app is in the background.
  useEffect(() => {
    const vis = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, []);

  useEscape(onClose);
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    const key = (e) => {
      music.unlock();
      if (e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
      else if (e.key === ' ' && !e.target.closest?.('button')) {
        e.preventDefault();
        setHeld((h) => !h);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [next, back]);

  // Tap, hold and swipe.
  const press = useRef(null);
  const onDown = (e) => {
    // Any tap in the story can start the audio (browsers need a tap first).
    music.unlock();
    if (e.target.closest('button, a, input, .wr-sheet, .wr-grab')) return;
    const w0 = rootRef.current?.clientWidth || window.innerWidth;
    const edge = e.clientX < w0 * EDGE || e.clientX > w0 * (1 - EDGE);
    if (e.target.closest('.wr-touch') && !edge) return;
    const timer = setTimeout(() => setHeld(true), 220);
    press.current = { x: e.clientX, y: e.clientY, timer, at: Date.now() };
  };
  const onUp = (e) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    if (held) {
      setHeld(false);
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? next() : back();
    if (Math.abs(dy) > 90 && dy > 0) return onClose();
    const w = rootRef.current?.clientWidth || window.innerWidth;
    if (e.clientX < w * 0.3) back();
    else next();
  };
  const onCancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
    setHeld(false);
  };
  // Your finger moves the background shapes a little.
  const onMove = (e) => {
    if (calm || !rootRef.current) return;
    const r = rootRef.current.getBoundingClientRect();
    rootRef.current.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    rootRef.current.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };

  const last = s.kind === 'summary';
  const stop = held || hidden || waiting || last;
  const way = calm ? 'fade' : WAYS[at % WAYS.length];
  const onWait = useCallback((w) => setWaiting(w), []);
  const render = (slide, i, out) => {
    const K = ALL[slide.kind];
    return (
      <section
        key={`${slide.id}-${out ? 'out' : lap}`}
        className={`wr-slide wr-k-${slide.kind} wr-s-${slide.id}${out ? ' wr-out' : ` wr-in wr-in-${way}${dir < 0 ? ' wr-back' : ''}`}`}
        aria-hidden={out || undefined}
        role={out ? undefined : 'group'}
        aria-roledescription="slide"
        aria-label={out ? undefined : `${i + 1} of ${slides.length}: ${GROUP_LABEL[slide.group] || ''}`}
      >
        <Floaters id={slide.id} />
        {slide.kind === 'summary' ? (
          <Summary me={me} win={win} name={name} preview={preview} places={places} onShare={onShare} onAgain={() => {
            setPrev(null);
            setAt(0);
            setLap((l) => l + 1);
          }} />
        ) : K ? (
          <K s={slide} me={me} team={team} win={win} name={name} fx={out ? null : fx} calm={calm} play={out ? noop : play} music={music} out={out} onDone={out ? noop : next} onWait={out ? undefined : onWait} />
        ) : null}
      </section>
    );
  };

  return (
    <Overlay>
      <div
        ref={rootRef}
        className={`wr-root${calm ? ' wr-calm' : ''}${stop ? ' wr-paused' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Season Wrapped"
        tabIndex={-1}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onPointerLeave={(e) => e.pointerType === 'mouse' && onCancel()}
        onPointerMove={onMove}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="wr-stage">
          {prev && prev.i !== at && slides[prev.i] && render(slides[prev.i], prev.i, true)}
          {Slide || s.kind === 'summary' ? render(s, at, false) : null}
        </div>
        {TEAM_KINDS.has(s.kind) && nextAt === at && !waiting && !held && (
          <button type="button" className="wr-next" onClick={next}>
            Next <span aria-hidden="true">›</span>
          </button>
        )}
        <canvas ref={canvasRef} className="wr-fx" aria-hidden="true" />
        <div className="wr-top">
          <div className="wr-progress" aria-hidden="true">
            {slides.map((x, i) => (
              <span key={x.id} className={`wr-seg-bar${i < at ? ' done' : ''}${i === at ? ' now' : ''}`}>
                {i === at && !last && (
                  <i key={`${at}-${lap}`} style={{ '--dur': `${stayOf(x)}ms` }} onAnimationEnd={() => !waiting && next()} />
                )}
                {i === at && last && <i className="full" />}
              </span>
            ))}
          </div>
          <div className="wr-top-row">
            <span className="wr-group">
              {preview ? 'Preview · ' : ''}
              {GROUP_LABEL[s.group] || ''}
            </span>
            {held && <span className="wr-pause-tag">Paused</span>}
            <button
              type="button"
              className="wr-icon-btn"
              aria-pressed={sound}
              aria-label={sound ? 'Music on' : 'Music off'}
              title={sound ? 'Music on' : 'Music off'}
              onClick={(e) => {
                e.stopPropagation();
                const on = !sound;
                music.setMuted(!on);
                setSound(on);
                if (on) music.unlock();
              }}
            >
              <span aria-hidden="true">{sound ? '🔊' : '🔇'}</span>
            </button>
            <button type="button" className="wr-icon-btn" aria-label="Close" title="Close" onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
        </div>
        <p className="wr-sr" aria-live="polite">
          {`Slide ${at + 1} of ${slides.length}`}
        </p>
      </div>
    </Overlay>
  );
}

// The last slide: your card, Share in chat and Save as image.
function Summary({ me, win, name, preview, places, onShare, onAgain }) {
  const stats = topStats(me);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState('');
  const share = async (conv, label) => {
    setBusy('share');
    try {
      const r = await onShare(conv);
      setSaid(r?.note ? `${r.note.title}${r.note.body ? ` ${r.note.body}` : ''}` : r?.already ? `Already shared in ${label}.` : `Shared in ${label}! 🎉`);
      setPicking(false);
    } catch {
      setSaid('That didn’t go through. Try again in a moment.');
    }
    setBusy('');
  };
  const save = async () => {
    setBusy('save');
    try {
      const c = await drawWrappedImage({ me, win, name });
      const blob = await canvasBlob(c);
      const how = await saveImage(blob, `season-wrapped-${win?.sid || ''}.png`);
      setSaid(how === 'shared' ? 'Shared! 📸' : how === 'saved' ? 'Saved your picture. 📸' : '');
    } catch {
      setSaid('Couldn’t make the picture. Try again.');
    }
    setBusy('');
  };
  return (
    <div className="wr-body wr-summary">
      <p className="wr-kicker wr-line">That’s a wrap, {String(name).split(' ')[0]}!</p>
      <div className="wr-line" style={{ '--i': 1 }}>
        <SummaryCard me={me} win={win} name={name} stats={stats} />
      </div>
      <div className="wr-actions wr-line" style={{ '--i': 3 }}>
        {!preview && stats.length > 0 && onShare && (
          <button type="button" className="wr-btn" onClick={() => setPicking(true)} disabled={!!busy}>
            <Icon name="share" size={18} /> Share in chat
          </button>
        )}
        <button type="button" className="wr-btn" onClick={save} disabled={!!busy}>
          <Icon name="down" size={18} /> {busy === 'save' ? 'Making it…' : 'Save as image'}
        </button>
        <button type="button" className="wr-btn ghost" onClick={onAgain}>
          ↺ Watch again
        </button>
      </div>
      {preview && <p className="wr-note">Preview: sharing turns on once it’s open for everyone.</p>}
      <p className="wr-note" aria-live="polite">
        {said}
      </p>
      {picking && (
        <div className="wr-sheet" role="dialog" aria-label="Share in chat">
          <div className="wr-sheet-head">
            <b>Share your card</b>
            <button type="button" className="wr-icon-btn dark" aria-label="Close" onClick={() => setPicking(false)}>
              <CloseIcon />
            </button>
          </div>
          <ul>
            {places.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={() => share(p.key, p.label)} disabled={!!busy}>
                  <Icon name={p.icon} size={18} /> {p.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
