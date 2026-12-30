import { useEffect, useRef, useState } from 'react';
import { FlowStep } from '../FirstOpen.jsx';
import { Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { PALETTES } from '../../nitro.js';
import { LEVELS, LOOKS, inSeason, pickerSteps, seasonYear } from '../../../functions/shared/winter.js';
import SeasonScene from './Scenes.jsx';
import Snowfall from './Snowfall.jsx';

// "Pick your look" (4.0): a short full-screen picker the first time someone
// opens the app with 4.0, and once at the start of each winter (src/winter.js
// has when). Three steps, each applied live behind it as you tap: the look
// (in the season Winter and the holiday looks first, then the color themes;
// yours marked Current), how much decoration (skipped for a color theme), and
// Light / Dark / Auto. "Keep my current look" puts everything back as it was;
// it's there only once you've picked something else. While what you have now is
// selected (Winter, on by default in the season), the main button keeps it and
// "More choices" goes on, so no two buttons do the same thing. One pop-up at a
// time (gateQueue.js 'look').
//
// current: { look, palette, level, theme } as it was when the picker opened.
// apply({ look, palette, level, theme }): show that now. onDone(picked): the
// parts of the look they tapped, even if it was the one already on (on a
// shared iPad only those are theirs; src/myLook.js). onKeep().

// A tiny Today: the band (with its scene for a look) over a tinted page with
// two cards. t: the color theme (nitro.js shape).
export function LookPreview({ look, t, level = 'medium', year, moving = false, nav = false }) {
  const deep = (c) => `color-mix(in srgb, ${c} 55%, #0b1020)`;
  const [s1, s2] = t?.sidebar || [deep(t?.colors?.[0] || '#14284b'), deep(t?.colors?.at?.(-1) || '#14284b')];
  const def = LOOKS.find((l) => l.id === look);
  const page = t?.tint ? `linear-gradient(160deg, ${t.colors.map((c) => `color-mix(in srgb, ${c} ${t.tint}%, var(--bg))`).join(', ')})` : 'var(--bg)';
  const small = level === 'subtle';
  return (
    <span className={`lp-prev${def ? ` lp-${level} lp-look-${look}` : ''}`} style={{ background: page }} aria-hidden="true">
      <span
        className={`lp-band${def ? ' scene' : ''}${small ? ' small' : ''}`}
        style={def ? { background: `linear-gradient(180deg, ${def.art.sky[0]}, ${def.art.sky[1]} 60%, ${def.sidebar[0]} 60%)` } : { background: `linear-gradient(160deg, ${s1}, ${s2})` }}
      >
        {def && <SeasonScene look={look} year={year} />}
        {def && moving && level !== 'subtle' && <Snowfall className="lp-snow" tone={look === 'newyear' ? 'glitter' : 'dark'} density={3} count={14} speed={0.7} />}
        <i className="lp-num" />
        <i className="lp-txt" />
      </span>
      <span className="lp-card">
        <i style={{ background: t?.accent || '#14284b' }} />
        <i />
      </span>
      <span className="lp-card short">
        <i />
      </span>
      {nav && (
        <span className={`lp-nav${def && level === 'full' ? ' drift' : ''}`}>
          {[0, 1, 2, 3].map((i) => (
            <i key={i} className={i === 0 ? 'on' : ''} style={i === 0 ? { background: t?.accent } : undefined} />
          ))}
        </span>
      )}
    </span>
  );
}

const MODES = [
  ['light', 'Light', 'light'],
  ['dark', 'Dark', 'dark'],
  ['system', 'Auto', 'auto'],
];
function ModeArt({ id }) {
  return (
    <span className={`lp-mode-art m-${id}`} aria-hidden="true">
      <span className="lp-mode-half light">
        <i />
        <i className="short" />
      </span>
      <span className="lp-mode-half dark">
        <i />
        <i className="short" />
      </span>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {id === 'dark' ? (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        ) : id === 'light' ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
          </>
        )}
      </svg>
    </span>
  );
}

export default function LookPicker({ day, current, apply, onDone, onKeep, moving, extra = null, flow = null }) {
  const season = inSeason(day);
  const year = seasonYear(day);
  const looks = season ? LOOKS : [];
  // What's selected: a look id, or a color theme ('palette:<id>').
  const [sel, setSel] = useState(() => (season ? 'winter' : `palette:${current.palette}`));
  const [level, setLevel] = useState(current.level || 'medium');
  const [mode, setMode] = useState(current.theme || 'system');
  const [step, setStep] = useState(0);
  const tapped = useRef({});
  const isLook = !sel.startsWith('palette:');
  const steps = pickerSteps(isLook ? sel : '');
  const at = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;
  const box = useRef(null);
  // Everything shows live behind the picker as you tap.
  useEffect(() => {
    apply(isLook ? { look: sel, level, theme: mode } : { look: null, palette: sel.slice(8), theme: mode });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, level, mode]);
  useEffect(() => {
    box.current?.scrollTo?.({ top: 0 });
    box.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [at]);
  const currentId = current.look || `palette:${current.palette}`;
  // Is what's showing the look they came in with?
  const same = sel === currentId && (!isLook || level === (current.level || 'medium')) && mode === (current.theme || 'system');
  const keepNow = same && step === 0;
  const pick = (what, set) => {
    tapped.current[what] = true;
    set();
  };
  const done = () => onDone([...(!tapped.current.look ? [] : isLook ? ['season'] : season ? ['palette', 'season'] : ['palette']), ...(tapped.current.mode ? ['theme'] : [])]);
  const tile = (id, label, sub, preview) => (
    <button key={id} type="button" role="radio" aria-checked={sel === id} className={`lp-tile${sel === id ? ' on' : ''}`} onClick={() => pick('look', () => setSel(id))}>
      {preview}
      <span className="lp-tile-label">
        <b>{label}</b>
        {currentId === id ? <span className="lp-current">Current</span> : sub ? <small>{sub}</small> : null}
      </span>
      {sel === id && (
        <span className="lp-check" aria-hidden="true">
          <Icon name="check" size={14} />
        </span>
      )}
    </button>
  );
  // The color themes: the presets, and a custom or profile theme if that's yours.
  const palettes = PALETTES.map((p) => ({ id: `palette:${p.id}`, label: p.label, t: p }));
  if (current.palette && !PALETTES.some((p) => p.id === current.palette) && extra) palettes.push({ id: `palette:${current.palette}`, label: extra.label, t: extra.t });
  const currentLabel = LOOKS.find((l) => l.id === current.look)?.label || palettes.find((p) => p.id === currentId)?.label || 'this look';
  const titles = {
    look: season ? 'Pick your look for winter' : 'Pick your look',
    level: 'How much decoration?',
    mode: 'Light or dark?',
  };
  const subs = {
    look: season ? 'Winter is on for the season. Try a holiday look, or keep your colors. You can change it later in Appearance.' : 'Pick the colors for the app. You can change it later in Appearance.',
    level: 'Pick how much of the season you want to see.',
    mode: 'Auto follows your device.',
  };
  return (
    <Overlay>
      <div className="lp-gate" role="dialog" aria-modal="true" aria-labelledby="lp-title">
        <div className="lp-card-wrap" ref={box}>
          <div className={`lp-top${flow ? ' fo-top' : ''}`}>
            {/* One set of dots: where this is in 4.0's first-open flow ("Step
                2 of 5"), or, opened by itself, the picker's own steps. */}
            {flow ? (
              <FlowStep step={flow} />
            ) : (
              <span className="lp-steps" aria-label={`Step ${step + 1} of ${steps.length}`}>
                {steps.map((s, i) => (
                  <i key={s} className={i === step ? 'on' : i < step ? 'done' : ''} />
                ))}
              </span>
            )}
          </div>
          <h1 id="lp-title" tabIndex={-1}>
            {titles[at]}
          </h1>
          <p className="muted lp-sub">{subs[at]}</p>
          {at === 'look' && (
            <>
              {looks.length > 0 && (
                <>
                  <h2 className="lp-head">Winter and holidays</h2>
                  <div className="lp-tiles" role="radiogroup" aria-label="Winter and holidays">
                    {looks.map((l) => tile(l.id, l.label, l.blurb, <LookPreview look={l.id} t={l} year={year} />))}
                  </div>
                  <h2 className="lp-head">Colors</h2>
                </>
              )}
              <div className="lp-tiles small" role="radiogroup" aria-label="Colors">
                {palettes.map((p) => tile(p.id, p.label, '', <LookPreview t={p.t} />))}
              </div>
            </>
          )}
          {at === 'level' && (
            <div className="lp-levels" role="radiogroup" aria-label="How much decoration">
              {LEVELS.map((lv) => (
                <button key={lv.id} type="button" role="radio" aria-checked={level === lv.id} className={`lp-level${level === lv.id ? ' on' : ''}`} onClick={() => pick('look', () => setLevel(lv.id))}>
                  <LookPreview look={sel} t={LOOKS.find((l) => l.id === sel)} level={lv.id} year={year} moving={moving} nav />
                  <span className="lp-tile-label">
                    <b>{lv.label}</b>
                    <small>{(sel === 'winter' && lv.winter) || lv.blurb}</small>
                  </span>
                  {level === lv.id && (
                    <span className="lp-check" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {at === 'mode' && (
            <div className="lp-modes" role="radiogroup" aria-label="Light or dark">
              {MODES.map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={mode === id} className={`lp-mode${mode === id ? ' on' : ''}`} onClick={() => pick('mode', () => setMode(id))}>
                  <ModeArt id={id} />
                  <b>{label}</b>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="lp-foot">
          {keepNow ? (
            <button type="button" className="btn lp-keep" onClick={() => setStep(1)}>
              More choices
            </button>
          ) : (
            !same && (
              <button type="button" className="btn lp-keep" onClick={onKeep}>
                Keep my current look
              </button>
            )
          )}
          <span className="lp-foot-main">
            {step > 0 && (
              <button type="button" className="btn lp-back" onClick={() => setStep(step - 1)} aria-label="Back">
                <Icon name="left" size={18} />
              </button>
            )}
            <button type="button" className="btn primary lp-next" onClick={() => (keepNow || last ? done() : setStep(step + 1))}>
              {keepNow ? `Keep ${currentLabel}` : last ? 'Done' : 'Next'}
            </button>
          </span>
        </div>
      </div>
    </Overlay>
  );
}
