import { useLayoutEffect, useRef } from 'react';
import { clearOf } from '../toast.js';
import { Overlay } from './common.jsx';

// The message at the bottom ("Muted #parts" and Undo). Tapping it puts it
// away; its Undo stays good the whole time it's up, over a pop-up too.
export default function Toast({ toast, onClose }) {
  const ref = useRef(null);
  // A pop-up can open, close or change under it while it's up, so look again.
  useLayoutEffect(() => {
    const el = ref.current;
    let lift = 0;
    const place = () => {
      const top = [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getBoundingClientRect().height > 0).at(-1);
      const r = el.getBoundingClientRect();
      const at = { left: r.left, right: r.right, top: r.top + lift, bottom: r.bottom + lift };
      const next = top ? clearOf(at, [...top.querySelectorAll('.btn')].map((b) => b.getBoundingClientRect()).filter((b) => b.height > 0)) : 0;
      if (next === lift) return;
      lift = next;
      el.style.translate = lift ? `0 ${-lift}px` : '';
    };
    place();
    const t = setInterval(place, 150);
    return () => clearInterval(t);
  }, [toast]);
  return (
    <Overlay>
      <div className="toast" role="alert" ref={ref} onClick={onClose}>
        <span>{toast.text}</span>
        {toast.action && (
          <button
            className="toast-action"
            onClick={(e) => {
              e.stopPropagation();
              toast.undone = true;
              toast.action.run();
              onClose();
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
    </Overlay>
  );
}
