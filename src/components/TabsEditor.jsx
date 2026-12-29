import './you.css';
import { useV4 } from '../controls.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEscape } from '../util.js';
import { CloseIcon, Overlay } from './common.jsx';
import { TAB_ICONS } from './PhoneChrome.jsx';
import { Icon } from './shell/icons.jsx';

// Edit tabs: everyone puts the tabs in their own order (saved to their
// profile, so it follows them to every device). The owner (Asher) can also
// turn tabs off for the whole team.
export default function TabsEditor({ all, order, hidden, canHide, grouped = false, onSave, onClose }) {
  const four = useV4();
  useEscape(onClose);
  const [list, setList] = useState(order);
  const [off, setOff] = useState(new Set(hidden));
  // The names people see elsewhere: the board is the Tasks tab.
  const label = { ...Object.fromEntries(all), board: 'Tasks', runs: 'Match log' };
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
  };

  // Drag a row by its dots to move it (a swipe anywhere else scrolls the list,
  // and never moves a tab). The row follows the pointer and trades places with
  // a neighbor once it passes that neighbor's middle.
  const [dragging, setDragging] = useState(null);
  const rows = useRef({});
  const listRef = useRef(null);
  const grab = useRef({ offset: 0, top: 0 });
  const follow = (id) => {
    const el = rows.current[id];
    if (el) el.style.transform = `translateY(${grab.current.top - el.offsetTop}px)`;
  };
  const tops = useRef({});
  useLayoutEffect(() => {
    if (dragging) follow(dragging);
    // The rows that traded places slide over instead of jumping.
    for (const [id, el] of Object.entries(rows.current)) {
      if (!el) continue;
      const was = tops.current[id];
      tops.current[id] = el.offsetTop;
      if (id !== dragging && was !== undefined && was !== el.offsetTop && el.animate) {
        el.animate([{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
      }
    }
  }, [list, dragging]);
  const startDrag = (e, id) => {
    if (e.button > 0) return;
    const el = rows.current[id];
    grab.current = { offset: e.clientY - el.getBoundingClientRect().top, top: el.offsetTop };
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerY.current = e.clientY;
    setDragging(id);
  };
  const pointerY = useRef(0);
  const moveDrag = (e) => {
    pointerY.current = e.clientY;
    dragTo();
  };
  const dragTo = () => {
    if (!dragging) return;
    const el = rows.current[dragging];
    const top = pointerY.current - listRef.current.getBoundingClientRect().top - grab.current.offset;
    grab.current.top = top;
    const i = list.indexOf(dragging);
    const prev = rows.current[list[i - 1]];
    const next = rows.current[list[i + 1]];
    if (prev && top < prev.offsetTop + prev.offsetHeight / 2) move(i, -1);
    else if (next && top + el.offsetHeight > next.offsetTop + next.offsetHeight / 2) move(i, 1);
    else follow(dragging);
  };
  const endDrag = () => {
    if (!dragging) return;
    rows.current[dragging].style.transform = '';
    setDragging(null);
  };
  // The list is longer than a phone: held near the top or bottom, it scrolls.
  const dragNow = useRef(dragTo);
  dragNow.current = dragTo;
  useEffect(() => {
    if (!dragging) return undefined;
    const box = listRef.current.closest('.dialog');
    let frame = requestAnimationFrame(function step() {
      const { top, bottom } = box.getBoundingClientRect();
      const up = top + 110 - pointerY.current;
      const down = pointerY.current - (bottom - 130);
      const by = up > 0 ? -Math.min(12, up / 5) : down > 0 ? Math.min(12, down / 5) : 0;
      const was = box.scrollTop;
      if (by) box.scrollTop += by;
      if (box.scrollTop !== was) dragNow.current();
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [dragging]);
  const shown = list.filter((id) => !off.has(id));
  // Phones show Table inside the Tasks tab (when Board is on), not as a tab.
  const phoneTabs = shown.filter((id) => id !== 'table' || !shown.includes('board'));
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog tabs-editor" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Edit tabs">
          <div className="panel-head">
            <h2>Edit tabs</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            Drag a tab by its dots to move it. It’s just for you, on all your devices.{' '}
            {/* Not always the first four: Table can be among them, and has no button there. */}
            {four ? 'The marked ones are your phone’s tab bar.' : 'On a phone, your first four are the tab bar.'}
            {grouped && ' More keeps the rest in groups.'}
            {canHide && ' The switches turn a tab off for the whole team.'}
          </p>
          <ol className="tabs-list" ref={listRef}>
            {list.map((id, i) => (
              <li
                key={id}
                ref={(el) => (rows.current[id] = el)}
                className={`${off.has(id) ? 'off' : ''}${dragging === id ? ' dragging' : ''}`}
              >
                <span
                  className="tabs-grip"
                  role="button"
                  tabIndex={0}
                  onPointerDown={(e) => startDrag(e, id)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  aria-label={`Move ${label[id]} (use the up and down arrow keys)`}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                    e.preventDefault();
                    move(i, e.key === 'ArrowUp' ? -1 : 1);
                    requestAnimationFrame(() => rows.current[id]?.querySelector('.tabs-grip')?.focus());
                  }}
                >
                  ⠿
                </span>
                <span className="tabs-icon" aria-hidden="true">
                  <Icon name={TAB_ICONS[id]} size={18} />
                </span>
                <span className="grow">
                  {label[id]}
                  {phoneTabs.includes(id) && (phoneTabs.length <= 5 || phoneTabs.indexOf(id) < 4) && <span className="tabs-phone">phone tab bar</span>}
                </span>
                {canHide && (
                  <label className="switch" title={off.has(id) ? 'Off for everyone' : 'On for everyone'}>
                    <input
                      type="checkbox"
                      checked={!off.has(id)}
                      disabled={!off.has(id) && shown.length <= 1}
                      onChange={(e) => {
                        const next = new Set(off);
                        if (e.target.checked) next.delete(id);
                        else next.add(id);
                        setOff(next);
                      }}
                      aria-label={`Show ${label[id]} for the team`}
                    />
                    <span />
                  </label>
                )}
              </li>
            ))}
          </ol>
          <div className="row gap tabs-foot">
            <button className="link-btn small" onClick={() => setList(all.map(([id]) => id))}>
              Reset order
            </button>
            <span className="spacer" />
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                onSave(list, [...off]);
                onClose();
              }}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
