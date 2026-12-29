import { Avatar } from './common.jsx';

// Pick people: every name in equal columns (they wrapped unevenly as loose
// chips), a tap picks or unpicks one. names, picked: arrays; label: what the
// picks mean ("Who went").
export default function NamePick({ names, picked, onToggle, label }) {
  return (
    <div className="name-pick" role="group" aria-label={label}>
      {names.map((n) => {
        const on = picked.includes(n);
        return (
          <button type="button" key={n} className={on ? 'on' : ''} aria-pressed={on} onClick={() => onToggle(n)}>
            <Avatar name={n} size={24} />
            <span>{n}</span>
          </button>
        );
      })}
    </div>
  );
}
