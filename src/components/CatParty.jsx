import { useEffect, useMemo } from 'react';
import { Overlay } from './common.jsx';
import robot from '../assets/robot-dance.webp';
import { useWinter } from '../winter.js';

// Easter egg: tap the team logo. It started as a dancing cat; now it's our robot.
const NOTES = ['♪', '♫', '♬', '♩', '♪', '♫'];

// 4.0: the party follows the look. A winter look brings its own colors,
// things falling (or fireworks going up), a caption and a snowy floor; any
// other color theme lights the party in its accent color.
const NEW_YEAR = () => {
  const d = new Date();
  return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
};
const THEMES = {
  winter: {
    bits: ['❄️', '❅', '❆', '❄️', '❅', '❆', '❄️', '❅'],
    fall: true,
    lights: ['#9cc2ee', '#eef4fb', '#3d7bd6', '#c9d8ea', '#7fb0e0', '#9cc2ee'],
    bg: '#0a1733',
    floor: '#eef4fb',
    caption: () => 'beep boop brrr ❄️',
  },
  christmas: {
    bits: ['🎁', '⭐', '🔔', '❄️', '🎄', '🍪', '⭐', '❄️'],
    fall: true,
    lights: ['#c8343c', '#ffd27a', '#2f7d4a', '#c8343c', '#d9a62e', '#2f7d4a', '#c8343c'],
    bg: '#0b1a2e',
    floor: '#f3f6f2',
    caption: () => 'jingle beep boop 🎄',
  },
  hanukkah: {
    bits: ['✡️', '🕎', '🪙', '✨', '✡️', '🪙', '✨', '🕯️'],
    fall: true,
    lights: ['#3d6fd6', '#ffd98a', '#b9c4d6', '#1f4fb0', '#eef2fa', '#3d6fd6'],
    bg: '#0a1a4a',
    floor: '#c9d2e2',
    caption: () => 'beep boop, happy Hanukkah 🕎',
  },
  kwanzaa: {
    bits: ['🕯️', '✨', '🌽', '🕯️', '✨', '🕯️', '🌽', '✨'],
    fall: true,
    lights: ['#c0392b', '#ffcf7a', '#2f8a4a', '#3b3b3b', '#c0392b', '#2f8a4a', '#c0392b'],
    bg: '#14100c',
    floor: '#d8c9b2',
    caption: () => 'beep boop, happy Kwanzaa 🕯️',
  },
  newyear: {
    bits: ['🎉', '✨', '🥳', '🎊', '🌟', '✨', '🎉', '🥂'],
    fall: false,
    burst: true,
    lights: ['#d4a72c', '#f5d27a', '#9aa4b1', '#ffffff', '#d4a72c', '#9aa4b1', '#d4a72c'],
    bg: '#07070c',
    caption: () => `beep boop, happy ${NEW_YEAR()} 🎉`,
  },
};

export default function CatParty({ onClose }) {
  const winter = useWinter();
  useEffect(() => {
    const t = setTimeout(onClose, 9000);
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const theme = (winter.four && winter.on && THEMES[winter.look]) || null;
  // Another color theme (4.0): its accent lights the party.
  const tinted = useMemo(() => winter.four && !theme && document.documentElement.hasAttribute('data-palette'), [winter.four, theme]);
  const bits = theme ? theme.bits : NOTES;
  const style = theme
    ? { '--party-bg': theme.bg, '--party-lights': `conic-gradient(from 0deg, ${theme.lights.join(', ')})` }
    : tinted
      ? {
          '--party-bg': 'color-mix(in srgb, var(--accent) 22%, #07070c)',
          '--party-lights':
            'conic-gradient(from 0deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #fff), color-mix(in srgb, var(--accent) 60%, #000), color-mix(in srgb, var(--accent) 70%, #ff4fd8), var(--accent))',
        }
      : undefined;
  const look = theme ? ` look-${winter.look}${theme.fall ? ' falling' : ''}${theme.burst ? ' bursting' : ''}` : tinted ? ' tinted' : '';

  return (
    <Overlay>
      <div className={`cat-party${look}`} style={style} onClick={onClose} role="dialog" aria-label="Dancing robot">
        <div className="cat-lights" />
        {bits.map((n, i) => (
          <span key={i} className="cat-note" style={{ '--i': i }}>
            {n}
          </span>
        ))}
        {theme?.floor && <div className="party-floor" style={{ '--floor': theme.floor }} aria-hidden="true" />}
        {/* The team's robot (a cut-out photo): it strafes side to side like on
            mecanum wheels, bops to the beat, and turns in place now and then. */}
        <div className="bot-route" aria-hidden="true">
          <div className="bot-bob">
            <img className="bot" src={robot} alt="" draggable="false" />
          </div>
          <div className="bot-shadow" />
        </div>
        <p className="cat-caption">{theme ? theme.caption() : 'beep boop beep 🎶'}</p>
        <p className="cat-hint">tap anywhere to stop the party</p>
      </div>
    </Overlay>
  );
}
