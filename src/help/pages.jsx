import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../components/shell/icons.jsx';

// What a list of pages is made of, shared by Help (Help4.jsx) and the owner's
// Controls (components/ControlsPage.jsx): a row, the search box, Back, and
// going into a page and back out. Their look is in help.css.

// One row's insides: an icon, its name, a small note on the right, and an arrow.
export const PageRow = ({ icon, title, note }) => (
  <>
    <span className="help-ic" aria-hidden="true">
      <Icon name={icon} size={18} />
    </span>
    <span className="grow">{title}</span>
    {note != null && <span className="muted small">{note}</span>}
    <Icon name="chevron" size={18} className="help-chev" />
  </>
);

export const SearchBox = ({ value, onChange, placeholder, label }) => (
  <label className="help-search">
    <Icon name="search" size={18} />
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} enterKeyHint="search" autoComplete="off" />
  </label>
);

export const BackButton = ({ pages, to }) => (
  <button ref={pages.backRef} type="button" className="icon-btn help-back" onClick={pages.back} aria-label={`Back to ${to}`}>
    <Icon name="chevron" size={22} />
  </button>
);

// The pages open now, outermost first ([] is the list). A page opens at its top
// with Back focused; back puts the one under it where it was, on the row you
// came from ([data-page="its id"]).
export function usePages() {
  const [path, setPath] = useState([]);
  const scroll = useRef(null);
  const backRef = useRef(null);
  const tops = useRef([]);
  const now = useRef(path);
  now.current = path;
  const was = useRef(path);
  const open = useCallback((id) => {
    tops.current[now.current.length] = scroll.current?.scrollTop || 0;
    setPath((p) => [...p, id]);
  }, []);
  const back = useCallback(() => setPath((p) => p.slice(0, -1)), []);
  useLayoutEffect(() => {
    const from = was.current;
    was.current = path;
    if (from === path || !scroll.current) return;
    const deeper = path.length > from.length;
    scroll.current.scrollTop = deeper ? 0 : tops.current[path.length] || 0;
    (deeper ? backRef.current : scroll.current.querySelector(`[data-page="${from[path.length]}"]`))?.focus({ preventScroll: true });
  }, [path]);
  return { path, page: path.at(-1) || '', open, back, scroll, backRef };
}
