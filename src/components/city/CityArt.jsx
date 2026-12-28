import { memo } from 'react';
import { AVENUE, BEDS, BENCHES, BUILDINGS, FOUNTAIN, LAMPS, OPENS, PLAZA, SIDE_DOORS, SNOWMAN, STREET, TREES, WALK, WORLD } from '../../city.js';

// The town itself, drawn once as one SVG (original art, in the app's soft
// style): grass, two streets with sidewalks and crossings, the plaza with
// its fountain, trees, and the buildings with their signs. Seen from above
// and a little to the south, so each building shows its roof and its front.
// Colors come from CSS (shell.css, .city): they follow light and dark and
// the team's colors. The positions come from src/city.js, so what you see is
// what you bump into.

const b = (id) => BUILDINGS.find((x) => x.id === id);
const range = (n) => [...Array(n).keys()];

function Shadow({ x, y, w, h }) {
  return <rect className="ca-shadow" x={x + 10} y={y + 14} width={w} height={h} rx="10" />;
}

// The front of a building: the lower part, with a little ledge on top.
function Front({ x, y, w, h, roofH, wall, roof, trim }) {
  const fy = y + roofH;
  return (
    <>
      <rect x={x} y={y} width={w} height={roofH + 6} rx="10" fill={roof} />
      <rect x={x + 6} y={y + 6} width={w - 12} height={roofH - 14} rx="7" fill={trim} opacity="0.35" />
      <rect x={x} y={fy} width={w} height={h - roofH} fill={wall} />
      <rect x={x - 4} y={fy - 4} width={w + 8} height="10" rx="4" fill={roof} />
      {/* Snow (4.0 winter, shown by .city[data-snow]): on the roof and the ledge. */}
      <path className="ca-roof-snow" d={`M${x + 4} ${y + 12} Q${x + 4} ${y + 4} ${x + 14} ${y + 4} H${x + w - 14} Q${x + w - 4} ${y + 4} ${x + w - 4} ${y + 12} V${y + roofH * 0.5} Q${x + w * 0.8} ${y + roofH * 0.6} ${x + w * 0.62} ${y + roofH * 0.5} T${x + w * 0.3} ${y + roofH * 0.52} T${x + 4} ${y + roofH * 0.46} Z`} />
      <rect className="ca-roof-snow" x={x - 4} y={fy - 8} width={w + 8} height="7" rx="3.5" />
      <rect className="ca-base" x={x} y={y + h - 8} width={w} height="8" />
    </>
  );
}

function Door({ x, bottom, w = 46, h = 62, color = '#5b3b2a', glass = false }) {
  return (
    <g>
      <rect x={x - w / 2 - 4} y={bottom - h - 4} width={w + 8} height={h + 4} rx="6" className="ca-frame" />
      <rect x={x - w / 2} y={bottom - h} width={w} height={h} rx="4" fill={glass ? 'none' : color} className={glass ? 'ca-glass' : undefined} />
      {glass && <line x1={x} y1={bottom - h} x2={x} y2={bottom} className="ca-frame-line" />}
      {!glass && <circle cx={x + w / 2 - 9} cy={bottom - h / 2} r="3" fill="#f3d27a" />}
      <rect x={x - w / 2 - 8} y={bottom - 4} width={w + 16} height="6" rx="2" className="ca-step" />
    </g>
  );
}

function Window({ x, y, w = 44, h = 34 }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="4" className="ca-frame" />
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx="2" className="ca-window" />
      <line x1={x + w / 2} y1={y + 3} x2={x + w / 2} y2={y + h - 3} className="ca-frame-line" />
    </g>
  );
}

function Sign({ x, y, w, h, text, fill, ink = '#fff', size = 30, children }) {
  return (
    <g>
      <rect x={x - w / 2} y={y} width={w} height={h} rx={h / 2.6} fill={fill} className="ca-sign" />
      {children}
      <text x={x + (children ? 16 : 0)} y={y + h / 2 + size * 0.36} textAnchor="middle" fontSize={size} fontWeight="850" fill={ink} letterSpacing="2">
        {text}
      </text>
    </g>
  );
}

function Arcade() {
  const { x, y, w, h, door } = b('arcade');
  const roofH = 118;
  const bottom = y + h;
  const side = SIDE_DOORS[0].x;
  return (
    <g className="ca-bld">
      <Shadow x={x} y={y} w={w} h={h} />
      <Front x={x} y={y} w={w} h={h} roofH={roofH} wall="#6c4bd1" roof="#3d2a7d" trim="#b8a4ff" />
      {/* Roof: vents and a satellite dish. */}
      <rect x={x + 30} y={y + 24} width="54" height="34" rx="6" fill="#55409e" />
      <rect x={x + 96} y={y + 24} width="54" height="34" rx="6" fill="#55409e" />
      <circle cx={x + w - 58} cy={y + 46} r="20" fill="#cfc4ff" />
      <circle cx={x + w - 58} cy={y + 46} r="6" fill="#7d68d8" />
      {/* The big sign on the roof edge. */}
      <Sign x={x + w / 2 - 20} y={y + roofH - 52} w={250} h={58} text="ARCADE" fill="#2a1b5c" ink="#ffe36e" size={34}>
        <g transform={`translate(${x + w / 2 - 128}, ${y + roofH - 38})`}>
          <rect x="0" y="12" width="30" height="16" rx="5" fill="#ff6fb1" />
          <rect x="13" y="0" width="4" height="14" fill="#ffe36e" />
          <circle cx="15" cy="0" r="6" fill="#ff6fb1" />
        </g>
      </Sign>
      {/* Marquee lights along the ledge. */}
      {range(18).map((i) => (
        <circle key={i} className={`ca-bulb${i % 2 ? ' alt' : ''}`} cx={x + 14 + i * ((w - 28) / 17)} cy={y + roofH + 12} r="4.5" />
      ))}
      {/* Windows with game cabinets inside. */}
      {[x + 34, x + 98, x + 252].map((wx, i) => (
        <g key={i}>
          <rect x={wx} y={y + roofH + 34} width="58" height="58" rx="5" className="ca-frame" />
          <rect x={wx + 4} y={y + roofH + 38} width="50" height="50" rx="3" fill="#24184f" />
          <rect x={wx + 12} y={y + roofH + 50} width="14" height="34" rx="2" fill={['#ff6fb1', '#4fd1c5', '#ffe36e'][i]} />
          <rect x={wx + 32} y={y + roofH + 50} width="14" height="34" rx="2" fill={['#4fd1c5', '#ffe36e', '#ff6fb1'][i]} />
          <rect x={wx + 14} y={y + roofH + 53} width="10" height="8" rx="1" fill="#e9fffb" opacity="0.85" />
          <rect x={wx + 34} y={y + roofH + 53} width="10" height="8" rx="1" fill="#e9fffb" opacity="0.85" />
        </g>
      ))}
      <Door x={door} bottom={bottom - 6} w={60} h={70} glass />
      {/* The side door to the Arcade chat (#arcade). */}
      <rect x={side - 47} y={y + roofH + 24} width="94" height="26" rx="9" fill="#2a1b5c" className="ca-sign" />
      <text x={side} y={y + roofH + 42} textAnchor="middle" fontSize="14" fontWeight="800" fill="#7ff3e4">
        {OPENS.chat}
      </text>
      <Door x={side} bottom={bottom - 6} w={40} h={58} color="#2a1b5c" />
    </g>
  );
}

function FoodShop() {
  const { x, y, w, h, door } = b('food');
  const roofH = 100;
  const bottom = y + h;
  return (
    <g className="ca-bld">
      <Shadow x={x} y={y} w={w} h={h} />
      <Front x={x} y={y} w={w} h={h} roofH={roofH} wall="#fff1dc" roof="#c8553d" trim="#ffb59f" />
      {/* Chimney with a little steam. */}
      <rect x={x + w - 70} y={y + 10} width="30" height="42" rx="4" fill="#8c3a2a" />
      <circle className="ca-steam" cx={x + w - 55} cy={y - 2} r="9" />
      <circle className="ca-steam" cx={x + w - 46} cy={y - 16} r="7" />
      <Sign x={x + w / 2 - 10} y={y + 26} w={232} h={52} text="FOOD SHOP" fill="#fff8ec" ink="#a33a26" size={27}>
        <g transform={`translate(${x + w / 2 - 116}, ${y + 40})`}>
          <path d="M0 8 h28 a14 14 0 0 1 -28 0 z" fill="#f29e4c" />
          <circle cx="8" cy="5" r="4" fill="#7cc66b" />
          <circle cx="17" cy="3" r="4.5" fill="#e45b5b" />
        </g>
      </Sign>
      {/* Striped awning. */}
      {range(10).map((i) => (
        <path key={i} d={`M${x + 4 + i * ((w - 8) / 10)} ${y + roofH + 6} h${(w - 8) / 10} v26 a${(w - 8) / 20} 9 0 0 1 -${(w - 8) / 10} 0 z`} fill={i % 2 ? '#fff8ec' : '#e8674c'} />
      ))}
      {/* Display windows with fruit and a cake. */}
      {[x + 26, x + w - 26 - 92].map((wx, i) => (
        <g key={i}>
          <rect x={wx} y={y + roofH + 46} width="92" height="60" rx="5" className="ca-frame" />
          <rect x={wx + 4} y={y + roofH + 50} width="84" height="52" rx="3" className="ca-window" />
          {i === 0 ? (
            <>
              <circle cx={wx + 22} cy={y + roofH + 90} r="9" fill="#e45b5b" />
              <circle cx={wx + 40} cy={y + roofH + 92} r="8" fill="#f2b84c" />
              <circle cx={wx + 58} cy={y + roofH + 90} r="9" fill="#7cc66b" />
              <circle cx={wx + 72} cy={y + roofH + 93} r="6" fill="#b46ad9" />
            </>
          ) : (
            <>
              <rect x={wx + 24} y={y + roofH + 80} width="44" height="18" rx="3" fill="#f7c6d9" />
              <rect x={wx + 24} y={y + roofH + 76} width="44" height="6" rx="3" fill="#fff" />
              <circle cx={wx + 46} cy={y + roofH + 72} r="4" fill="#e45b5b" />
            </>
          )}
        </g>
      ))}
      <Door x={door} bottom={bottom - 6} w={50} h={66} color="#a33a26" />
    </g>
  );
}

function Lab() {
  const { x, y, w, h, door } = b('lab');
  const roofH = 104;
  const bottom = y + h;
  return (
    <g className="ca-bld">
      <Shadow x={x} y={y} w={w} h={h} />
      <Front x={x} y={y} w={w} h={h} roofH={roofH} wall="#d9e7f2" roof="#3f5d78" trim="#a9c6de" />
      {/* Solar panels. */}
      {range(4).map((i) => (
        <rect key={i} x={x + 24 + i * 46} y={y + 20} width="40" height="30" rx="3" fill="#24496b" stroke="#7fb2dc" strokeWidth="2" />
      ))}
      <line x1={x + w - 40} y1={y + 52} x2={x + w - 40} y2={y + 8} stroke="#24496b" strokeWidth="4" />
      <circle cx={x + w - 40} cy={y + 8} r="6" className="ca-blink" />
      <Sign x={x + w / 2} y={y + roofH - 46} w={190} h={46} text="LAB" fill="#24496b" ink="#ffffff" size={28}>
        <g transform={`translate(${x + w / 2 - 70}, ${y + roofH - 23})`}>
          <circle r="11" fill="none" stroke="#ffd166" strokeWidth="5" strokeDasharray="5 3.6" />
          <circle r="4" fill="#ffd166" />
        </g>
      </Sign>
      {/* Roll-up door with a robot peeking out, and a window. */}
      <rect x={x + 26} y={y + roofH + 22} width="120" height={h - roofH - 30} rx="4" fill="#9fb4c6" />
      {range(5).map((i) => (
        <line key={i} x1={x + 26} y1={y + roofH + 34 + i * 13} x2={x + 146} y2={y + roofH + 34 + i * 13} stroke="#7d93a6" strokeWidth="2" />
      ))}
      <rect x={x + 62} y={bottom - 30} width="48" height="22" rx="4" fill="#ff8f3d" />
      <circle cx={x + 72} cy={bottom - 8} r="5" fill="#333" />
      <circle cx={x + 100} cy={bottom - 8} r="5" fill="#333" />
      <Window x={x + w - 96} y={y + roofH + 26} w={64} h={40} />
      <Door x={door} bottom={bottom - 6} w={44} h={60} color="#24496b" />
    </g>
  );
}

const HOUSE_LOOK = {
  house1: { wall: '#ffe7a8', roof: '#d9793d' },
  house2: { wall: '#cfeedd', roof: '#4e8f6b' },
  house3: { wall: '#f6d3e4', roof: '#a8557f' },
};
// A house you can go in (yours) has a door with a sign over it; the others are
// scenery: two windows and a hedge, and no door.
function House({ id }) {
  const { x, y, w, h, door } = b(id);
  const look = HOUSE_LOOK[id];
  const roofH = 70;
  const bottom = y + h;
  return (
    <g className="ca-bld">
      <Shadow x={x} y={y} w={w} h={h} />
      <rect x={x + 6} y={y + roofH - 4} width={w - 12} height={h - roofH + 4} fill={look.wall} />
      <path d={`M${x - 6} ${y + roofH + 4} L${x + 22} ${y} H${x + w - 22} L${x + w + 6} ${y + roofH + 4} Z`} fill={look.roof} />
      <path d={`M${x + 22} ${y} H${x + w - 22}`} stroke="#fff" strokeOpacity="0.35" strokeWidth="4" />
      <path className="ca-roof-snow" d={`M${x + 4} ${y + roofH * 0.62} L${x + 23} ${y + 2} H${x + w - 23} L${x + w - 4} ${y + roofH * 0.62} Q${x + w * 0.78} ${y + roofH * 0.74} ${x + w * 0.56} ${y + roofH * 0.62} T${x + w * 0.22} ${y + roofH * 0.66} Q${x + 12} ${y + roofH * 0.7} ${x + 4} ${y + roofH * 0.62} Z`} />
      <rect x={x + w - 44} y={y + 6} width="18" height="26" fill={look.roof} stroke="#0002" />
      <Window x={x + 16} y={y + roofH + 12} w={36} h={30} />
      {door ? (
        <>
          <Door x={door} bottom={bottom - 2} w={30} h={42} color={look.roof} />
          <rect x={door - 26} y={y + roofH + 5} width="52" height="18" rx="7" fill={look.roof} className="ca-sign" />
          <text x={door} y={y + roofH + 18.5} textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#fff">
            Home
          </text>
        </>
      ) : (
        <Window x={x + w - 52} y={y + roofH + 12} w={36} h={30} />
      )}
      <rect className="ca-base" x={x + 6} y={bottom - 6} width={w - 12} height="6" />
      {!door && range(6).map((i) => <circle key={i} className={i % 2 ? 'ca-tree2' : 'ca-tree'} cx={x + 22 + i * ((w - 44) / 5)} cy={bottom - 8} r="13" />)}
    </g>
  );
}

// Snow on a round treetop: the top of the circle, with a soft wavy edge.
function treeSnow(x, cy, R) {
  const lx = x - R * 0.94;
  const rx = x + R * 0.94;
  const ey = cy - R * 0.34;
  return `M${lx} ${ey} A${R} ${R} 0 0 1 ${rx} ${ey} Q${x + R * 0.62} ${cy - R * 0.14} ${x + R * 0.28} ${cy - R * 0.32} Q${x} ${cy - R * 0.14} ${x - R * 0.3} ${cy - R * 0.3} Q${x - R * 0.64} ${cy - R * 0.12} ${lx} ${ey} Z`;
}

function Tree({ x, y, r }) {
  return (
    <g>
      <ellipse className="ca-shadow" cx={x + 6} cy={y + 14} rx={r + 14} ry={r * 0.55} />
      <rect className="ca-trunk" x={x - 5} y={y - 6} width="10" height="20" rx="4" />
      <circle className="ca-tree" cx={x} cy={y - 24} r={r + 12} />
      <circle className="ca-tree2" cx={x - 9} cy={y - 32} r={r * 0.65} />
      <path className="ca-snow" d={treeSnow(x, y - 24, r + 12)} />
    </g>
  );
}

// The street lamps, each its own little drawing that stands among the pets
// (z-index by its foot, like theirs): in front of the building behind it, and
// a pet walking past goes behind the pole or in front of it.
export const CityLamps = memo(function CityLamps() {
  return LAMPS.map(({ x, y }) => (
    <svg key={`${x} ${y}`} className="city-art city-lamp" width="40" height="72" viewBox="-20 -70 40 72" style={{ left: x - 20, top: y - 70, zIndex: y }} aria-hidden="true" focusable="false">
      <rect className="ca-pole" x="-2.5" y="-50" width="5" height="50" rx="2" />
      <circle className="ca-glow" cx="0" cy="-52" r="16" />
      <circle className="ca-lamp" cx="0" cy="-52" r="7" />
    </svg>
  ));
});

function Bench({ x, y }) {
  return (
    <g>
      <rect className="ca-bench" x={x} y={y} width="56" height="10" rx="3" />
      <rect className="ca-bench" x={x} y={y + 13} width="56" height="8" rx="3" />
      <rect className="ca-pole" x={x + 6} y={y + 21} width="5" height="8" />
      <rect className="ca-pole" x={x + 45} y={y + 21} width="5" height="8" />
    </g>
  );
}

const BED_COLORS = [
  ['#ff7aa8', '#ffd166', '#ffffff'],
  ['#9b8cff', '#ffd166', '#ff8f6b'],
  ['#ff7aa8', '#ffffff'],
];
function Flowers({ x, y, w, colors }) {
  return (
    <g>
      <rect className="ca-bed" x={x} y={y} width={w} height="22" rx="11" />
      {range(Math.floor(w / 16)).map((i) => (
        <circle key={i} cx={x + 10 + i * 16} cy={y + 11 + (i % 2 ? 3 : -3)} r="5" fill={colors[i % colors.length]} />
      ))}
    </g>
  );
}

// A snowman on the grass (4.0 winter only, shown by .city[data-snow]).
// Just decoration: pets walk around it.
function Snowman({ x, y }) {
  return (
    <g className="ca-snow-only">
      <ellipse className="ca-shadow" cx={x + 8} cy={y + 6} rx="30" ry="10" />
      <circle className="ca-snowball" cx={x} cy={y - 18} r="24" />
      <circle className="ca-snowball" cx={x} cy={y - 54} r="17" />
      <circle className="ca-snowball" cx={x} cy={y - 82} r="12" />
      <path d={`M${x - 15} ${y - 58} L${x - 36} ${y - 72} M${x - 28} ${y - 67} L${x - 32} ${y - 76} M${x + 15} ${y - 58} L${x + 36} ${y - 70} M${x + 29} ${y - 66} L${x + 35} ${y - 76}`} stroke="#6b4a32" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d={`M${x - 12} ${y - 70} Q${x} ${y - 64} ${x + 12} ${y - 70} L${x + 12} ${y - 66} Q${x} ${y - 60} ${x - 12} ${y - 66} Z`} fill="#d23c3c" />
      <path d={`M${x + 6} ${y - 66} L${x + 10} ${y - 52} L${x + 15} ${y - 53} L${x + 11} ${y - 66} Z`} fill="#b52f2f" />
      <circle cx={x - 4} cy={y - 86} r="1.8" fill="#2b2b2b" />
      <circle cx={x + 4} cy={y - 86} r="1.8" fill="#2b2b2b" />
      <path d={`M${x} ${y - 82} L${x + 11} ${y - 80} L${x} ${y - 79} Z`} fill="#f08a24" />
      {[-46, -38, -30].map((dy) => (
        <circle key={dy} cx={x} cy={y + dy} r="2" fill="#2b2b2b" />
      ))}
    </g>
  );
}

function CityArt() {
  const { w: W, h: H } = WORLD;
  const { y0, y1 } = STREET;
  const { x0, x1 } = AVENUE;
  const mid = (y0 + y1) / 2;
  const amid = (x0 + x1) / 2;
  const P = PLAZA;
  const F = FOUNTAIN;
  return (
    <svg className="city-art" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="ca-tiles" width="40" height="40" patternUnits="userSpaceOnUse">
          <rect width="40" height="40" className="ca-plaza" />
          <path d="M0 0 H40 M0 0 V40" className="ca-tile-line" />
          <rect x="20" y="20" width="20" height="20" className="ca-plaza2" />
        </pattern>
      </defs>
      <rect width={W} height={H} className="ca-grass" />
      {/* Soft patches in the grass. */}
      {[
        [220, 520, 90],
        [1150, 520, 70],
        [520, 1050, 80],
        [1100, 1060, 90],
        [600, 120, 60],
        [1340, 520, 60],
      ].map(([cx, cy, r], i) => (
        <ellipse key={i} className="ca-grass2" cx={cx} cy={cy - 80} rx={r} ry={r * 0.45} />
      ))}
      {/* Sidewalks, then the streets on top. */}
      <rect className="ca-walk" x="0" y={y0 - WALK} width={W} height={y1 - y0 + WALK * 2} />
      <rect className="ca-walk" x={x0 - WALK} y="0" width={x1 - x0 + WALK * 2} height={H} />
      <rect className="ca-road" x="0" y={y0} width={W} height={y1 - y0} />
      <rect className="ca-road" x={x0} y="0" width={x1 - x0} height={H} />
      <line className="ca-curb" x1="0" y1={y0} x2={x0} y2={y0} />
      <line className="ca-curb" x1={x1} y1={y0} x2={W} y2={y0} />
      <line className="ca-curb" x1="0" y1={y1} x2={x0} y2={y1} />
      <line className="ca-curb" x1={x1} y1={y1} x2={W} y2={y1} />
      <line className="ca-curb" x1={x0} y1="0" x2={x0} y2={y0} />
      <line className="ca-curb" x1={x1} y1="0" x2={x1} y2={y0} />
      <line className="ca-curb" x1={x0} y1={y1} x2={x0} y2={H} />
      <line className="ca-curb" x1={x1} y1={y1} x2={x1} y2={H} />
      {/* Lane lines, not through the crossing. */}
      <line className="ca-lane" x1="0" y1={mid} x2={x0 - 56} y2={mid} />
      <line className="ca-lane" x1={x1 + 56} y1={mid} x2={W} y2={mid} />
      <line className="ca-lane" x1={amid} y1="0" x2={amid} y2={y0 - 56} />
      <line className="ca-lane" x1={amid} y1={y1 + 56} x2={amid} y2={H} />
      {/* Crosswalks on all four sides. */}
      {range(5).map((i) => (
        <g key={i}>
          <rect className="ca-zebra" x={x0 - 48} y={y0 + 6 + i * 17} width="38" height="9" rx="2" />
          <rect className="ca-zebra" x={x1 + 10} y={y0 + 6 + i * 17} width="38" height="9" rx="2" />
          <rect className="ca-zebra" x={x0 + 6 + i * 17} y={y0 - 48} width="9" height="38" rx="2" />
          <rect className="ca-zebra" x={x0 + 6 + i * 17} y={y1 + 10} width="9" height="38" rx="2" />
        </g>
      ))}
      {/* Paths to the doors. */}
      {BUILDINGS.filter((q) => q.door).map((q) => (
        <rect key={q.id} className="ca-walk" x={q.door - 32} y={q.y + q.h - 4} width="64" height={q.id === 'lab' ? 0 : 34} rx={q.id === 'house2' ? 10 : 0} />
      ))}
      <rect className="ca-walk" x={SIDE_DOORS[0].x - 26} y={b('arcade').y + b('arcade').h - 4} width="52" height="34" />
      {/* The lab's path down to the street (its door faces south, so round the side). */}
      <rect className="ca-walk" x={b('lab').door - 32} y={b('lab').y + b('lab').h - 4} width="64" height="40" />
      <rect className="ca-walk" x={b('lab').x + b('lab').w + 4} y={b('lab').y - 20} width="34" height={b('lab').h + 60} rx="10" />
      <rect className="ca-walk" x={b('lab').door - 32} y={b('lab').y + b('lab').h + 20} width={b('lab').x + b('lab').w + 38 - (b('lab').door - 32)} height="34" rx="10" />
      {/* The plaza. */}
      <rect x={P.x} y={P.y} width={P.w} height={P.h} rx="46" fill="url(#ca-tiles)" className="ca-plaza-edge" />
      <circle className="ca-stone" cx={F.x} cy={F.y} r={F.r} />
      <circle className="ca-water" cx={F.x} cy={F.y} r={F.r - 14} />
      <circle className="ca-ripple" cx={F.x} cy={F.y} r={F.r - 30} />
      <circle className="ca-ripple" cx={F.x} cy={F.y} r={F.r - 44} />
      <circle className="ca-stone" cx={F.x} cy={F.y} r="14" />
      <circle className="ca-spray" cx={F.x} cy={F.y - 6} r="8" />
      {BENCHES.map((q) => (
        <Bench key={`${q.x} ${q.y}`} {...q} />
      ))}
      {BEDS.map((q, i) => (
        <Flowers key={i} {...q} colors={BED_COLORS[i]} />
      ))}
      <Arcade />
      <FoodShop />
      <Lab />
      <House id="house1" />
      <House id="house2" />
      <House id="house3" />
      {TREES.map((t, i) => (
        <Tree key={i} {...t} />
      ))}
      <Snowman {...SNOWMAN} />
    </svg>
  );
}

export default memo(CityArt);
