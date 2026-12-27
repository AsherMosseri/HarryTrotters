// Scout 2.0's big taps: a yes/no row, a counter with − and +, a row of
// one-of answers, and a 1 to 5 rating row. Every button is at least 52px
// tall, so the whole form works with one thumb in the stands.

export function YesNo({ label, value, onChange, hint = '', id }) {
  const set = (v) => onChange(value === v ? undefined : v);
  return (
    <div className="s2-row" role="group" aria-label={label} data-field={id}>
      <span className="s2-row-l">
        {label}
        {hint && <span className="s2-pts">{hint}</span>}
      </span>
      <div className="s2-opts two">
        {[
          [false, 'No'],
          [true, 'Yes'],
        ].map(([v, text]) => (
          <button key={text} type="button" className={`s2-opt${value === v ? ' on' : ''}${v ? ' yes' : ' no'}`} aria-pressed={value === v} onClick={() => set(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Counter({ label, value, onChange, max, hint = '', id }) {
  // Not answered yet: shows a dash, not 0, so a skipped question doesn't look
  // like "scored none". The minus button answers 0.
  const unknown = value == null;
  const n = Number(value) || 0;
  return (
    <div className="s2-row s2-count" role="group" aria-label={label} data-field={id}>
      <span className="s2-row-l">
        {label}
        {hint && <span className="s2-pts">{hint}</span>}
      </span>
      <div className="s2-counter">
        <button type="button" className="s2-minus" onClick={() => onChange(Math.max(0, n - 1))} disabled={!unknown && n <= 0} aria-label={unknown ? `${label}: none` : `${label}: one less`}>
          −
        </button>
        <output className={`s2-n mono${unknown ? ' unknown' : ''}`} aria-live="polite" aria-label={`${label}: ${unknown ? 'not answered' : n}`}>
          {unknown ? '–' : n}
        </output>
        <button type="button" className="s2-plus" onClick={() => onChange(Math.min(max, n + 1))} disabled={n >= max} aria-label={`${label}: one more`}>
          +
        </button>
      </div>
    </div>
  );
}

export function Choice({ label, value, options, onChange, id }) {
  return (
    <div className="s2-row" role="group" aria-label={label} data-field={id}>
      <span className="s2-row-l">{label}</span>
      <div className={`s2-opts n${options.length}`}>
        {options.map((o) => (
          <button key={o} type="button" className={`s2-opt${value === o ? ' on' : ''}`} aria-pressed={value === o} onClick={() => onChange(value === o ? undefined : o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

// Several at once (pit scouting). `only`: an option that stands alone (None).
export function Multi({ label, value = [], options, onChange, only = '' }) {
  const toggle = (o) => {
    if (value.includes(o)) return onChange(value.filter((x) => x !== o));
    if (o === only) return onChange([o]);
    onChange([...value.filter((x) => x !== only), o]);
  };
  return (
    <div className="s2-row" role="group" aria-label={label}>
      <span className="s2-row-l">
        {label} <span className="s2-pts">pick all that fit</span>
      </span>
      <div className={`s2-opts n${options.length} multi`}>
        {options.map((o) => (
          <button key={o} type="button" className={`s2-opt${value.includes(o) ? ' on' : ''}`} aria-pressed={value.includes(o)} onClick={() => toggle(o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Rate({ label, value, onChange }) {
  return (
    <div className="s2-row s2-rate" role="group" aria-label={`${label}, 1 to 5`}>
      <span className="s2-row-l">
        {label} <span className="s2-pts">1 to 5</span>
      </span>
      <div className="s2-opts n5">
        {[1, 2, 3, 4, 5].map((v) => (
          <button key={v} type="button" className={`s2-opt mono${value === v ? ' on' : ''}`} aria-pressed={value === v} aria-label={`${label} ${v}`} onClick={() => onChange(value === v ? undefined : v)}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}
