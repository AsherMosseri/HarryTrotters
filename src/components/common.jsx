import { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { STATUSES, PRIORITIES, statusById, priorityById } from '../config.js';
import { colorFor, inkFor, initials, dueInfo } from '../util.js';
import { decorationById, nameProps } from '../nitro.js';
import { AnimatedDecoration, CustomDecoration, DecorationBehind } from './decoRender.jsx';
import { watchDeco } from '../decoMotion.js';
import { createPortal } from 'react-dom';
import { Icon } from './shell/icons.jsx';

// Profiles, who's online, and each person's subteams, for any component that
// shows people (set up in Workspace; empty on the join screen).
export const PeopleContext = createContext(null);
export const usePeople = () => useContext(PeopleContext);

// A profile picture (GIFs stay animated), or colored initials, with the
// person's avatar decoration. showOnline adds a green dot when the person has
// the app open.
// An animated (GIF) picture with a still first frame underneath. With Calm
// chat on, chat rows show the still frame until you hover or tap them.
function GifAvatar({ src, name, size }) {
  const still = useRef(null);
  return (
    <span className="avatar gif-av" title={name} style={{ width: size, height: size }}>
      <canvas ref={still} className="gif-still" width={size * 2} height={size * 2} aria-hidden="true" />
      <img
        className="gif-live"
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const c = still.current;
          if (!c) return;
          const g = c.getContext('2d');
          const img = e.currentTarget;
          // Cover-crop the first frame into the circle.
          const k = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
          const w = img.naturalWidth * k;
          const h = img.naturalHeight * k;
          g.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
        }}
      />
    </span>
  );
}

// The plain decorations that move (the others are still).
const MOVING = new Set(['rainbow', 'neon', 'flame', 'stars', 'gear', 'robot']);

// own: your own picture in a corner of the screen, or a preview while you pick
// a decoration; it always moves (decoMotion.js).
// Colored initials as a picture: drawn behind a photo while it loads, so a
// slow connection shows who it is instead of an empty circle.
const initialsArt = (name) => {
  const text = initials(name).replace(/[<>&'"]/g, '');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='${colorFor(name)}'/><text x='50' y='50' dy='.35em' text-anchor='middle' font-family='system-ui,-apple-system,sans-serif' font-weight='700' font-size='40' fill='${inkFor(name)}'>${text}</text></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / cover no-repeat`;
};

export function Avatar({ name: saved, size = 26, photo, showOnline = false, decoration, decorationCustom, own = false }) {
  const people = usePeople();
  // A photo that wouldn't load: initials instead (an empty circle before).
  const [broken, setBroken] = useState('');
  // The current name, even for something saved before a rename.
  const name = people?.rename ? people.rename(saved || '') : saved;
  const got = photo || people?.photoOf(name);
  const src = got && got !== broken ? got : '';
  const deco = decoration ?? people?.profileOf(name)?.decoration ?? '';
  let pic = src ? (
    /\.gif(\?|$)|giphy\.com/i.test(src) ? (
      <GifAvatar src={src} name={name} size={size} />
    ) : (
      <img
        // A new photo is a new img: onLoad clears the initials behind it by
        // hand, and React wouldn't put them back for the next photo's load.
        key={src}
        className="avatar"
        src={src}
        alt={name}
        title={name}
        style={{ width: size, height: size, background: initialsArt(name || '') }}
        referrerPolicy="no-referrer"
        // Loaded: nothing behind it (a photo with see-through parts).
        onLoad={(e) => (e.currentTarget.style.background = 'transparent')}
        onError={() => setBroken(src)}
      />
    )
  ) : (
    <span className="avatar" title={name} style={{ width: size, height: size, background: colorFor(name), color: inkFor(name), fontSize: size * 0.4 }}>
      {initials(name)}
    </span>
  );
  const custom = deco === 'custom' ? (decorationCustom ?? people?.profileOf(name)?.decorationCustom) : null;
  if (custom) {
    pic = (
      <CustomDecoration size={size} custom={custom} own={own}>
        {pic}
      </CustomDecoration>
    );
  } else if (decorationById[deco]?.anim) {
    // Animated decorations; tiny avatars (under 24px) get just a matching ring.
    pic = (
      <span
        ref={watchDeco}
        data-deco-own={own ? '1' : undefined}
        className={`deco deco-anim deco-${deco}`}
        style={{ width: size, height: size, '--s': `${size}px` }}
      >
        {size >= 24 && <DecorationBehind id={deco} />}
        {pic}
        {size >= 24 && <AnimatedDecoration id={deco} small={size < 56} />}
      </span>
    );
  } else if (deco && deco !== 'custom' && decorationById[deco]) {
    const badge = size >= 24 && decorationById[deco].badge;
    pic = (
      <span
        ref={MOVING.has(deco) ? watchDeco : undefined}
        data-deco-own={own ? '1' : undefined}
        className={`deco deco-${deco}`}
        style={{ width: size, height: size, '--s': `${size}px` }}
      >
        {pic}
        {badge && <span className="deco-badge">{badge}</span>}
      </span>
    );
  }
  if (!showOnline) return pic;
  return (
    <span className="avatar-wrap" style={{ width: size, height: size }}>
      {pic}
      {people?.isOnline(name) && (
        <span className="online-dot" style={{ width: Math.max(8, size * 0.3), height: Math.max(8, size * 0.3) }} />
      )}
    </span>
  );
}

// A person's name in their chosen style (font, color, gradient), else their
// subteam color.
// A nameplate behind a row (members list, DMs): profile.nameplate is
// { id } for a preset, or { id: 'custom', colors: [a, b] }.
// Its art is a few layers that slide (shell.css); how many depends on the plate.
const PLATE_LAYERS = { cyber: 2, ocean: 2, space: 4, sakura: 3 };
// live: the previews while choosing one, which always move.
export function Nameplate({ plate, live = false }) {
  if (!plate?.id) return null;
  const [a, b] = plate.colors || [];
  const layers = PLATE_LAYERS[plate.id] || 1;
  return (
    <span
      ref={watchDeco}
      data-deco-own={live ? '1' : undefined}
      className={`nameplate np-${plate.id}`}
      style={plate.id === 'custom' ? { '--np1': a || '#6366f1', '--np2': b || a || '#ec4899' } : undefined}
      aria-hidden="true"
    >
      {Array.from({ length: layers }, (_, i) => (
        <i key={i} className={i ? undefined : 'np-strip'} />
      ))}
    </span>
  );
}

// Pop-ups render at the end of <body>, outside the app's scrolling area:
// Safari on iPhone and iPad clips and misplaces fixed pop-ups that live
// inside a scrolling element (they ended up under the top bar or between
// the top bar and the tab bar).
// A text box for more than a few words: it grows with what you type (up to
// maxHeight, then scrolls), and Return makes a new line.
export const AutoTextarea = forwardRef(function AutoTextarea({ maxHeight = 220, className = '', value, ...props }, ref) {
  const inner = useRef(null);
  useImperativeHandle(ref, () => inner.current);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, maxHeight)}px`;
  }, [value, maxHeight]);
  return <textarea ref={inner} rows={1} value={value} className={`${className} auto-grow`} {...props} />;
});

export function Overlay({ children }) {
  return typeof document === 'undefined' ? children : createPortal(children, document.body);
}

// A person's name as everyone sees it. With a display name (3.12,
// shared/displayNames.js) it's the display name in their name style, and
// their real name right after it, smaller and gray: "Display (Real Name)".
// The real name is never left out. Plain text (titles, labels, aria) uses
// nameLabel / people.labelOf instead.
// Is a name's web font (Pixel, Comic and the like, from Google Fonts) here
// yet? Until it is, a name drawn in a gradient shows in one plain color:
// on a slow connection the gradient's see-through text, swapping fonts,
// could leave the name blank. Fonts on the device count as here.
const fontsSubscribe = (cb) => {
  const f = typeof document !== 'undefined' ? document.fonts : null;
  if (!f?.addEventListener) return () => {};
  f.addEventListener('loadingdone', cb);
  f.addEventListener('loadingerror', cb);
  return () => {
    f.removeEventListener('loadingdone', cb);
    f.removeEventListener('loadingerror', cb);
  };
};
function useFontHere(css) {
  const family = /^\s*("[^"]+"|'[^']+')/.exec(css || '')?.[1] || '';
  return useSyncExternalStore(
    fontsSubscribe,
    () => {
      if (!family || typeof document === 'undefined' || !document.fonts?.check) return true;
      try {
        return document.fonts.check(`16px ${family}`);
      } catch {
        return true;
      }
    },
    () => true,
  );
}
// nameProps, with the gradient left off while the name's font loads.
function useNameProps(profile, color, text, className) {
  const props = nameProps(profile, color, text, className);
  const here = useFontHere(props.style.fontFamily);
  if (here || props.style.color !== 'transparent') return props;
  const { backgroundImage, backgroundClip, WebkitBackgroundClip, backgroundSize, ...rest } = props.style;
  return { ...props, style: { ...rest, color: rest['--nglow'] || 'inherit' } };
}

export function DisplayName({ name: saved, className = '', as: Tag = 'span', real = true, ...rest }) {
  const people = usePeople();
  const name = people?.rename ? people.rename(saved || '') : saved;
  const { main, sub } = partsOf(people, name);
  const shown = useNameProps(people?.profileOf(name), people?.infoOf(name)?.color, main === name && !sub ? name : main, className);
  if (main === name && !sub)
    return (
      <Tag {...shown} {...rest}>
        {name}
      </Tag>
    );
  const label = sub ? `${main} (${sub})` : main;
  return (
    <span className="dn-pair" title={label}>
      <Tag {...shown} {...rest} aria-label={label}>
        {main}
      </Tag>
      {real && sub && <RealName name={sub} />}
    </span>
  );
}
// A name in parts by how this person likes names shown (4.0, Appearance →
// Names): { main, sub }. Without a people context: the display name first.
export function partsOf(people, name) {
  if (people?.partsOf) return people.partsOf(name);
  const display = people?.displayOf?.(name) || '';
  return display ? { main: display, sub: name, mainIsDisplay: true } : { main: name || '', sub: '', mainIsDisplay: false };
}
// The other name beside the main one: smaller and gray, in brackets.
export function RealName({ name }) {
  return <span className="real-name">({name})</span>;
}
// A name with its display name, as plain text: "Display (Real Name)", or the name.
export const nameLabel = (people, name) => (people?.labelOf ? people.labelOf(name) : people?.rename ? people.rename(name || '') : name || '');
// A name for a list row: the main name and, when there's one, the other one
// beside it in gray. No name style.
export function PlainName({ name: saved }) {
  const people = usePeople();
  const name = people?.rename ? people.rename(saved || '') : saved || '';
  const { main, sub } = partsOf(people, name);
  if (!sub) return main;
  return (
    <>
      {main} <RealName name={sub} />
    </>
  );
}

// Plain pictures, no profile decorations: rings and glows of different sizes
// made each stack overlap differently.
export function AvatarStack({ names = [], max = 3, size = 24 }) {
  if (!names.length) return <span className="muted small">Unassigned</span>;
  const shown = names.slice(0, max);
  return (
    <span className="avatar-stack" title={names.join(', ')}>
      {shown.map((n) => (
        <Avatar key={n} name={n} size={size} decoration="" />
      ))}
      {names.length > max && (
        <span className="avatar more" style={{ width: size, height: size }}>
          +{names.length - max}
        </span>
      )}
    </span>
  );
}

export function StatusDot({ status }) {
  return <span className="dot" style={{ background: statusById[status]?.color }} />;
}

export function StatusSelect({ value, onChange, compact }) {
  const s = statusById[value] || STATUSES[0];
  return (
    <label className={`status-select${compact ? ' compact' : ''}`} style={{ '--c': s.color }} onClick={(e) => e.stopPropagation()}>
      <StatusDot status={s.id} />
      <span>{compact ? s.short || s.label : s.label}</span>
      {!compact && (
        <span className="status-caret" aria-hidden="true">
          <Icon name="chevronDown" size={12} />
        </span>
      )}
      <select value={s.id} onChange={(e) => onChange(e.target.value)} aria-label="Status">
        {STATUSES.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PriorityBadge({ value }) {
  const p = priorityById[value];
  if (!p) return null;
  return <span className={`prio prio-${p.id}`}>{p.label}</span>;
}

export function PrioritySelect({ value, onChange }) {
  const p = priorityById[value] || PRIORITIES[2];
  return (
    <label className={`prio prio-${p.id} prio-select`} onClick={(e) => e.stopPropagation()}>
      {p.label}
      <select value={p.id} onChange={(e) => onChange(e.target.value)} aria-label="Priority">
        {PRIORITIES.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DueChip({ dueDate, status }) {
  const info = dueInfo(dueDate, status);
  if (!info) return null;
  return (
    <span className={`due due-${info.tone}`} title={info.title}>
      <CalendarIcon /> {info.label}
    </span>
  );
}

// Text input that edits locally and saves on blur / Enter, so live updates
// from teammates don't clobber what you're typing.
export function DraftInput({ value, onSave, multiline, className = '', placeholder, autoFocus, onKeyDown, ...rest }) {
  const [draft, setDraft] = useState(value ?? '');
  const focused = useRef(false);
  const cancelled = useRef(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!focused.current) setDraft(value ?? '');
  }, [value]);

  useEffect(() => {
    if (multiline && ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = ref.current.scrollHeight + 'px';
    }
  }, [draft, multiline]);

  const commit = () => {
    const next = multiline ? draft : draft.trim();
    if (next !== (value ?? '')) onSave(next);
  };
  const props = {
    ref,
    className: `draft ${className}`,
    value: draft,
    placeholder,
    autoFocus,
    onChange: (e) => setDraft(e.target.value),
    onFocus: () => (focused.current = true),
    onBlur: () => {
      focused.current = false;
      if (cancelled.current) cancelled.current = false;
      else commit();
    },
    // A caller's onKeyDown runs first (e.g. Enter saves a multi-line title);
    // Escape always undoes the edit.
    onKeyDown: (e) => {
      onKeyDown?.(e);
      if (e.key === 'Escape') {
        // With an edit to undo, Escape only undoes it (the panel stays open).
        if (draft !== (value ?? '')) e.stopPropagation();
        cancelled.current = true;
        setDraft(value ?? '');
        e.currentTarget.blur();
      } else if (e.defaultPrevented) return;
      else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.currentTarget.blur();
      }
    },
    onClick: (e) => e.stopPropagation(),
    ...rest,
  };
  return multiline ? <textarea rows={2} {...props} /> : <input {...props} />;
}

export function CalendarIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

export function CommentIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
    </svg>
  );
}

// Drawn instead of typed so they sit dead center: the ＋ and − characters
// have different metrics in every font.
export function PlusIcon({ size = 16 }) {
  return (
    <svg
      className="pm-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function MinusIcon({ size = 16 }) {
  return (
    <svg
      className="pm-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
