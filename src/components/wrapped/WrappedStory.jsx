// Season Wrapped's story (4.0): full-screen slides, one stat each, each with
// its own colors, layout and way in (functions/shared/wrapped.js slidesFor
// picks them; slides.jsx draws them). Tap the right side (or swipe left) to go
// on, the left side to go back, hold to pause, X to close. Sounds are off
// until you turn them on. With Reduce Motion (or Animations off) the slides
// just fade, and nothing bursts or rains.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { animOn } from '../../motion.js';
import { useEscape } from '../../util.js';
import { GROUPS, slidesFor, topStats } from '../../../functions/shared/wrapped.js';
import { Floaters, SLIDES, SummaryCard } from './slides.jsx';
import { makeFx, play, setSoundOn, soundOn } from './fx.js';
import { canvasBlob, drawWrappedImage, saveImage } from './wrappedImage.js';
import './wrapped.css';

// How long each kind stays before moving on by itself (ms).
const STAY = { intro: 6500, count: 8000, heat: 8500, donut: 8000, bars: 8000, title: 9000, grid: 8500, scoreboard: 8000, pet: 8000, emoji: 8000 };
const stayOf = (s) => STAY[s.kind] || 7000;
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
  const [sound, setSound] = useState(soundOn);
  const [lap, setLap] = useState(0);
  const calm = !animOn('move');
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const [fx, setFx] = useState(null);
  const s = slides[Math.min(at, slides.length - 1)];
  const Slide = SLIDES[s.kind];

  // Seen once (the Today card goes away); never for a manager's preview.
  const seen = useRef(false);
  useEffect(() => {
    if (!preview && !seen.current) {
      seen.current = true;
      onSeen?.();
    }
  }, [preview, onSeen]);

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
    if (e.target.closest('button, a, input, .wr-sheet')) return;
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
    const K = SLIDES[slide.kind];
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
          <K s={slide} me={me} team={team} win={win} name={name} fx={out ? null : fx} calm={calm} play={play} onDone={next} onWait={out ? undefined : onWait} />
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
              aria-label={sound ? 'Sounds on' : 'Sounds off'}
              title={sound ? 'Sounds on' : 'Sounds off'}
              onClick={(e) => {
                e.stopPropagation();
                const on = !sound;
                setSoundOn(on);
                setSound(on);
                if (on) play('pop');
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
