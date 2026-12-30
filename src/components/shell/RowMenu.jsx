import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

// 4.0: a "⋯" button with a small menu of actions (Shifts' Manage menu, and
// End, Edit or Delete tucked into a row). A tap outside or Escape closes it.
// items: [{ label, icon?, run, danger?, badge?, note?, keep? }] (falsy entries are skipped).
// note: a few gray words at the right (On, Off); keep: the menu stays open.
// btnIcon, btnClass: another look for the button (Chat's New).
export function RowMenu({ items, label = 'More', text = '', className = '', btnIcon = 'more', btnClass = '', badge = 0 }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const pop = useRef(null);
  const list = (items || []).filter(Boolean);
  useEffect(() => {
    if (!open) return;
    // At the end of a pop-up's list, the menu opened below what's in view.
    pop.current?.scrollIntoView({ block: 'nearest' });
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (!list.length) return null;
  return (
    <span className={`row-menu ${className}`} ref={box}>
      <button
        type="button"
        className={`${text ? 'btn row-menu-btn has-text' : 'icon-btn row-menu-btn'}${btnClass ? ` ${btnClass}` : ''}`}
        aria-label={text ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={btnIcon} size={18} />
        {text ? <span>{text}</span> : null}
        {badge > 0 && <span className="sb-add-badge mono">{badge}</span>}
      </button>
      {open && (
        <span className="row-menu-pop" ref={pop} role="menu" aria-label={text || label}>
          {list.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={it.danger ? 'danger' : ''}
              onClick={() => {
                if (!it.keep) setOpen(false);
                it.run();
              }}
            >
              {it.icon ? <Icon name={it.icon} size={17} /> : null}
              <span>{it.label}</span>
              {it.note ? <span className="row-menu-note">{it.note}</span> : null}
              {it.badge > 0 && <span className="sb-add-badge mono">{it.badge}</span>}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
