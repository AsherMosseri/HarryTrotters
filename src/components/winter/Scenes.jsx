import { memo, useId } from 'react';
import { lookById } from '../../../functions/shared/winter.js';

// The header scenes for the season's looks (4.0, src/winter.js): a night
// landscape behind Today's band, drawn by hand as one SVG per look in one
// style: flat fills, soft glows, no outlines, the team's navy night, snow lit
// by the moon in the distance and a dark ridge up front that the band's text
// sits on. 1600 x 100, anchored bottom right (xMaxYMax slice): a phone shows
// the right ~400 (the look's centerpiece), wider screens more of the hills.
//
//   Winter     pines on snowy hills, a crescent moon, stars
//   Christmas  a decorated tree with a gold star, presents, warm string lights
//   Hanukkah   a hanukkiah (eight lights in a row, the shamash raised in the
//              middle), dreidels, silver sparkles
//   Kwanzaa    a kinara (three red candles on the left, one black in the
//              middle, three green on the right) on a woven mat, fruit and corn
//   New Year   gold and silver fireworks, and the year
//
// No words or symbols beyond these; no characters. The year is the season's
// own (2027 for this winter).

const W = 1600;
const H = 100;

// A small seeded random, so the stars sit in the same places every time.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function starField(seed, n, { x0 = 0, x1 = W, y0 = 4, y1 = 56, avoid = [] } = {}) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; out.length < n && i < n * 6; i++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() ** 1.4 * (y1 - y0);
    const size = 0.5 + r() * 0.9;
    if (avoid.some(([ax, ay, ar]) => (x - ax) ** 2 + (y - ay) ** 2 < ar * ar)) continue;
    out.push({ x, y, size, o: 0.35 + r() * 0.55, big: r() > 0.9 });
  }
  return out;
}

function Stars({ list, color = '#fff' }) {
  return (
    <g fill={color}>
      {list.map((s, i) =>
        s.big ? (
          <path
            key={i}
            d={`M${s.x} ${s.y - 2.6 * s.size}Q${s.x} ${s.y} ${s.x + 2.6 * s.size} ${s.y}Q${s.x} ${s.y} ${s.x} ${s.y + 2.6 * s.size}Q${s.x} ${s.y} ${s.x - 2.6 * s.size} ${s.y}Q${s.x} ${s.y} ${s.x} ${s.y - 2.6 * s.size}Z`}
            opacity={Math.min(1, s.o + 0.2)}
          />
        ) : (
          <circle key={i} cx={s.x} cy={s.y} r={s.size * 0.7} opacity={s.o} />
        ),
      )}
    </g>
  );
}

// A pine in its own units (1 = its height), base center at (0, 0): three
// tiers that droop a little at the tips, and snow resting on each one.
const TIERS = [
  [-1, -0.62, 0.2],
  [-0.8, -0.36, 0.3],
  [-0.58, -0.1, 0.4],
];
const tierPath = ([top, bottom, half]) =>
  `M0 ${top}C${half * 0.35} ${top + (bottom - top) * 0.45} ${half * 0.7} ${bottom - 0.04} ${half} ${bottom}Q${half * 0.45} ${bottom - 0.05} 0 ${bottom - 0.02}Q${-half * 0.45} ${bottom - 0.05} ${-half} ${bottom}C${-half * 0.7} ${bottom - 0.04} ${-half * 0.35} ${top + (bottom - top) * 0.45} 0 ${top}Z`;
const snowLip = ([, bottom, half]) =>
  `M${-half * 0.98} ${bottom}Q${-half * 0.5} ${bottom - 0.07} 0 ${bottom - 0.045}Q${half * 0.5} ${bottom - 0.07} ${half * 0.98} ${bottom}Q${half * 0.6} ${bottom - 0.025} ${half * 0.3} ${bottom - 0.02}Q${half * 0.1} ${bottom + 0.02} ${-half * 0.12} ${bottom - 0.015}Q${-half * 0.55} ${bottom - 0.02} ${-half * 0.98} ${bottom}Z`;
const snowTop = ([top, bottom, half]) => `M0 ${top}C${-half * 0.2} ${top + (bottom - top) * 0.3} ${-half * 0.38} ${top + (bottom - top) * 0.55} ${-half * 0.5} ${top + (bottom - top) * 0.7}Q${-half * 0.15} ${top + (bottom - top) * 0.42} 0 ${top + 0.03}Z`;
function Pine({ x, y, h, fill, shade, snow = '#f1f6fc', tilt = 0 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${h})`}>
      <rect x="-0.035" y="-0.12" width="0.07" height="0.13" fill={shade} />
      {TIERS.map((t, i) => (
        <g key={i}>
          <path d={tierPath(t)} fill={fill} />
          <path d={`M0 ${t[0]}C${t[2] * 0.35} ${t[0] + (t[1] - t[0]) * 0.45} ${t[2] * 0.7} ${t[1] - 0.04} ${t[2]} ${t[1]}Q${t[2] * 0.45} ${t[1] - 0.05} 0 ${t[1] - 0.02}Z`} fill={shade} opacity="0.55" />
          <path d={snowLip(t)} fill={snow} />
          <path d={snowTop(t)} fill={snow} opacity="0.85" />
        </g>
      ))}
    </g>
  );
}

// The land: far hills, near snowy hills, and the dark ridge up front (the
// band's ground color, so the scene runs straight into the band below it).
function Land({ far, near, nearShade, ground, glow }) {
  return (
    <>
      <path d="M0 100V64C80 56 160 60 240 64S400 52 480 58S640 66 720 60S880 48 960 56S1120 64 1200 58S1340 46 1420 54S1540 60 1600 52V100Z" fill={far} />
      <path d="M0 100V80C100 72 200 74 300 79S480 86 560 80S720 68 820 74S980 84 1080 78S1220 66 1300 72S1380 82 1440 76S1540 64 1600 68V100Z" fill={near} />
      {/* blue shade in the hollows */}
      <path d="M0 100V88C100 84 200 85 300 87S480 92 560 89S720 82 820 85S980 91 1080 88S1220 82 1300 85S1380 90 1440 87S1540 80 1600 82V100Z" fill={nearShade} opacity="0.6" />
      <path d="M0 100V92C120 87 240 89 360 91S560 95 680 91S900 85 1020 89S1240 94 1340 90S1500 85 1600 88V100Z" fill={ground} />
      {/* moonlight along the ridge */}
      <path d="M0 92C120 87 240 89 360 91S560 95 680 91S900 85 1020 89S1240 94 1340 90S1500 85 1600 88" fill="none" stroke={glow} strokeWidth="0.9" opacity="0.5" />
    </>
  );
}

function Glow({ id, color }) {
  return (
    <radialGradient id={id}>
      <stop offset="0" stopColor={color} stopOpacity="0.85" />
      <stop offset="0.35" stopColor={color} stopOpacity="0.32" />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );
}
// A candle flame with its halo. g: the glow gradient's id.
function Flame({ x, y, s = 1, g }) {
  return (
    <g>
      <circle cx={x} cy={y - 2.5 * s} r={9 * s} fill={`url(#${g})`} />
      <path d={`M${x} ${y - 6.4 * s}C${x + 2.1 * s} ${y - 3.4 * s} ${x + 2 * s} ${y - 0.6 * s} ${x} ${y}C${x - 2 * s} ${y - 0.6 * s} ${x - 2.1 * s} ${y - 3.4 * s} ${x} ${y - 6.4 * s}Z`} fill="#ffb53d" />
      <path d={`M${x} ${y - 4.4 * s}C${x + 1 * s} ${y - 2.6 * s} ${x + 1 * s} ${y - 0.8 * s} ${x} ${y - 0.3 * s}C${x - 1 * s} ${y - 0.8 * s} ${x - 1 * s} ${y - 2.6 * s} ${x} ${y - 4.4 * s}Z`} fill="#fff4c2" />
    </g>
  );
}

const PINE = { fill: '#0b1a36', shade: '#06112a' };
// Pines along the hills: [x, y, h]. The right ones frame each centerpiece.
const PINES = [
  [70, 79, 26],
  [96, 79, 18],
  [300, 81, 22],
  [690, 76, 30],
  [718, 74, 20],
  [820, 76, 24],
  [1010, 82, 28],
  [1040, 81, 17],
  [1250, 72, 24],
  [1276, 74, 16],
];

// ---------- Winter ----------
function WinterArt({ uid }) {
  const stars = starField(7, 70, { avoid: [[1300, 26, 26]] });
  return (
    <>
      <defs>
        <radialGradient id={`${uid}moon`}>
          <stop offset="0" stopColor="#dce9fb" stopOpacity="0.3" />
          <stop offset="1" stopColor="#dce9fb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}snow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef4fb" />
          <stop offset="1" stopColor="#b9cbe3" />
        </linearGradient>
      </defs>
      <Stars list={stars} />
      <circle cx="1300" cy="28" r="34" fill={`url(#${uid}moon)`} />
      <path d="M1296 16a12.5 12.5 0 1 0 12.4 20.6a10.2 10.2 0 1 1 -12.4 -20.6Z" fill="#f3f7fd" />
      <Land far="#5c7cb0" near={`url(#${uid}snow)`} nearShade="#9db4d6" ground="#0d1f42" glow="#dce9fb" />
      {PINES.map(([x, y, h]) => (
        <Pine key={x} x={x} y={y} h={h} {...PINE} />
      ))}
      {/* The centerpiece: a stand of snowy pines on the right. */}
      <Pine x={1420} y={86} h={58} {...PINE} />
      <Pine x={1466} y={88} h={74} {...PINE} />
      <Pine x={1512} y={87} h={50} {...PINE} />
      <Pine x={1556} y={89} h={64} {...PINE} />
      <Pine x={1376} y={88} h={34} {...PINE} />
      {/* a snowdrift at their feet */}
      <path d="M1340 92C1380 84 1420 86 1450 88S1530 82 1600 86V92Z" fill="#eef4fb" opacity="0.9" />
    </>
  );
}

// ---------- Christmas ----------
const BULBS = ['#ffcf5c', '#ff6a5c', '#7fe0a6', '#fff1c4', '#ffb05c'];
// Warm string lights draped across the top: swags of `span`, bulbs along each.
function StringLights({ uid, span = 100, from = 0, to = W, sag = 11, top = 3 }) {
  const swags = [];
  for (let x = from; x < to; x += span) swags.push(x);
  const bulbs = [];
  swags.forEach((x, k) => {
    for (const t of [0.17, 0.5, 0.83]) {
      const bx = x + span * t;
      const by = top + 4 * sag * t * (1 - t);
      bulbs.push({ x: bx, y: by, c: BULBS[(k * 3 + Math.round(t * 6)) % BULBS.length] });
    }
  });
  return (
    <g>
      <path d={swags.map((x) => `M${x} ${top}Q${x + span / 2} ${top + 2 * sag} ${x + span} ${top}`).join('')} fill="none" stroke="#1a2b24" strokeWidth="0.9" />
      {bulbs.map((b, i) => (
        <g key={i}>
          <circle cx={b.x} cy={b.y + 3.2} r="6.5" fill={`url(#${uid}b${BULBS.indexOf(b.c)})`} />
          <rect x={b.x - 1} y={b.y - 0.2} width="2" height="1.8" rx="0.4" fill="#3b4a42" />
          <ellipse cx={b.x} cy={b.y + 3.3} rx="1.7" ry="2.4" fill={b.c} />
          <ellipse cx={b.x - 0.5} cy={b.y + 2.6} rx="0.5" ry="0.8" fill="#fff" opacity="0.7" />
        </g>
      ))}
    </g>
  );
}
function ChristmasTree({ uid, x, y, h }) {
  // Tiers in tree units (1 = the height), like a pine but fuller.
  const tiers = [
    [-0.94, -0.64, 0.17],
    [-0.78, -0.44, 0.25],
    [-0.6, -0.22, 0.33],
    [-0.42, -0.06, 0.42],
  ];
  const ornaments = [
    [-0.1, -0.7, '#ff6a5c'],
    [0.1, -0.56, '#ffcf5c'],
    [-0.16, -0.48, '#7fc4ff'],
    [0.2, -0.36, '#ff6a5c'],
    [-0.04, -0.32, '#ffcf5c'],
    [-0.27, -0.26, '#ffcf5c'],
    [0.08, -0.17, '#7fc4ff'],
    [0.32, -0.12, '#ffcf5c'],
    [-0.22, -0.1, '#ff6a5c'],
  ];
  const lights = [
    [0, -0.84],
    [-0.08, -0.62],
    [0.13, -0.66],
    [-0.2, -0.38],
    [0.06, -0.44],
    [0.27, -0.26],
    [-0.12, -0.2],
    [0.18, -0.06],
    [-0.34, -0.08],
  ];
  return (
    <g transform={`translate(${x} ${y}) scale(${h})`}>
      <rect x="-0.04" y="-0.07" width="0.08" height="0.08" fill="#4a2d1a" />
      {tiers.map((t, i) => (
        <g key={i}>
          <path d={tierPath(t)} fill="#1e6b40" />
          <path d={`M0 ${t[0]}C${t[2] * 0.35} ${t[0] + (t[1] - t[0]) * 0.45} ${t[2] * 0.7} ${t[1] - 0.04} ${t[2]} ${t[1]}Q${t[2] * 0.45} ${t[1] - 0.05} 0 ${t[1] - 0.02}Z`} fill="#155230" />
          <path d={snowLip(t)} fill="#f3f6f2" opacity="0.9" />
        </g>
      ))}
      {/* a gold bead garland in two swoops */}
      <path d="M-0.2 -0.58Q0 -0.5 0.22 -0.6M-0.3 -0.33Q0.02 -0.22 0.33 -0.36M-0.38 -0.13Q0 -0.02 0.4 -0.15" fill="none" stroke="#e8be55" strokeWidth="0.012" strokeDasharray="0.006 0.014" strokeLinecap="round" />
      {lights.map(([lx, ly], i) => (
        <circle key={`l${i}`} cx={lx} cy={ly} r="0.05" fill={`url(#${uid}b3)`} />
      ))}
      {ornaments.map(([ox, oy, c], i) => (
        <g key={i}>
          <circle cx={ox} cy={oy} r="0.028" fill={c} />
          <circle cx={ox - 0.008} cy={oy - 0.009} r="0.008" fill="#fff" opacity="0.75" />
        </g>
      ))}
      {/* the star */}
      <circle cx="0" cy="-0.97" r="0.16" fill={`url(#${uid}b0)`} />
      <path d="M0 -1.045L0.019 -0.993L0.072 -0.992L0.03 -0.96L0.045 -0.908L0 -0.938L-0.045 -0.908L-0.03 -0.96L-0.072 -0.992L-0.019 -0.993Z" fill="#ffd45c" />
    </g>
  );
}
function Present({ x, y, w, h, box, ribbon }) {
  return (
    <g>
      <rect x={x} y={y - h} width={w} height={h} rx="1.4" fill={box} />
      <rect x={x} y={y - h} width={w} height={h * 0.22} rx="1.2" fill="#000" opacity="0.12" />
      <rect x={x + w / 2 - 1.3} y={y - h} width="2.6" height={h} fill={ribbon} />
      <rect x={x} y={y - h * 0.62} width={w} height="2.4" fill={ribbon} opacity="0.85" />
      <path d={`M${x + w / 2} ${y - h}c-4 -5 -8 -2 -5 1M${x + w / 2} ${y - h}c4 -5 8 -2 5 1`} fill="none" stroke={ribbon} strokeWidth="1.8" strokeLinecap="round" />
    </g>
  );
}
function ChristmasArt({ uid }) {
  const stars = starField(11, 46, { y0: 22, avoid: [[1460, 20, 40]] });
  return (
    <>
      <defs>
        {BULBS.map((c, i) => (
          <Glow key={c} id={`${uid}b${i}`} color={c} />
        ))}
        <linearGradient id={`${uid}snow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3f6f2" />
          <stop offset="1" stopColor="#c4d3c8" />
        </linearGradient>
      </defs>
      <Stars list={stars} />
      <Land far="#4d6f82" near={`url(#${uid}snow)`} nearShade="#a8bfb2" ground="#0f2e1f" glow="#f6e7b8" />
      {PINES.map(([x, y, h]) => (
        <Pine key={x} x={x} y={y} h={h} fill="#0c2a1c" shade="#071a11" snow="#f3f6f2" />
      ))}
      <Pine x={1560} y={88} h={44} fill="#0c2a1c" shade="#071a11" snow="#f3f6f2" />
      <Pine x={1340} y={88} h={36} fill="#0c2a1c" shade="#071a11" snow="#f3f6f2" />
      <ChristmasTree uid={uid} x={1460} y={92} h={86} />
      <Present x={1404} y={93} w={20} h={13} box="#c8343c" ribbon="#f2c14e" />
      <Present x={1490} y={93} w={15} h={17} box="#e0b341" ribbon="#b3242f" />
      <Present x={1424} y={93} w={14} h={9} box="#2f7d4a" ribbon="#f3f0e6" />
      <StringLights uid={uid} />
    </>
  );
}

// ---------- Hanukkah ----------
// A hanukkiah: eight lights in one row at the same height, four on each side,
// on arms that curve up from the stem, and the shamash (the helper candle) set
// apart, raised above them in the middle. All nine lit (the eighth night).
function Hanukkiah({ uid, x, y, s = 1 }) {
  const cup = -50; // the row of lights
  const arms = [11, 22, 33, 44];
  const candle = (cx, top, i) => (
    <g key={cx}>
      <rect x={cx - 1.8} y={top - 11} width="3.6" height="11" rx="0.9" fill={i % 2 ? '#e9eef8' : '#6f9bea'} />
      <rect x={cx - 1.8} y={top - 11} width="1.2" height="11" rx="0.6" fill="#fff" opacity="0.35" />
      <path d={`M${cx} ${top - 11}v-1.6`} stroke="#3a3a3a" strokeWidth="0.6" />
      <Flame x={cx} y={top - 12.4} s={0.95} g={`${uid}flame`} />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {/* base and stem */}
      <path d="M-15 0C-14 -4 -6 -6 -3.4 -9H3.4C6 -6 14 -4 15 0Z" fill="#aeb9cc" />
      <path d="M-15 0C-14 -4 -6 -6 -3.4 -9H0V0Z" fill="#c9d2e2" />
      <rect x="-2.6" y={cup - 13} width="5.2" height={-cup + 4} rx="1.6" fill="#b7c2d4" />
      <rect x="-2.6" y={cup - 13} width="2" height={-cup + 4} rx="1" fill="#dde4ef" />
      {/* the arms: half circles up to the row of lights */}
      {arms.map((r) => (
        <path key={r} d={`M${-r} ${cup}A${r} ${r} 0 0 0 ${r} ${cup}`} fill="none" stroke="#b7c2d4" strokeWidth="2.6" strokeLinecap="round" />
      ))}
      {arms.map((r) => (
        <path key={`h${r}`} d={`M${-r} ${cup}A${r} ${r} 0 0 0 0 ${cup + r}`} fill="none" stroke="#e3e9f2" strokeWidth="0.9" strokeLinecap="round" opacity="0.8" />
      ))}
      {/* cups */}
      {[...arms.map((r) => -r), ...arms].map((cx) => (
        <rect key={`c${cx}`} x={cx - 3.4} y={cup - 2.6} width="6.8" height="3" rx="1.2" fill="#c9d2e2" />
      ))}
      <rect x="-3.8" y={cup - 15.6} width="7.6" height="3.2" rx="1.2" fill="#dde4ef" />
      {[...arms.map((r) => -r).reverse(), ...arms].map((cx, i) => candle(cx, cup - 2.6, i))}
      {candle(0, cup - 15.6, 1)}
    </g>
  );
}
function Dreidel({ x, y, s = 1, body, side, tilt = 0 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${s})`}>
      <rect x="-1.1" y="-21" width="2.2" height="6" rx="1" fill={side} />
      <path d="M-7 -15H7V-5L0 3L-7 -5Z" fill={body} />
      <path d="M0 -15H7V-5L0 3Z" fill={side} />
      <path d="M-7 -10.5H7" stroke="#fff" strokeWidth="1.1" opacity="0.55" />
      <path d="M-5.6 -13.6V-6" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.4" />
    </g>
  );
}
function Sparkle({ x, y, r, fill = '#e3e9f2', o = 0.9 }) {
  return <path d={`M${x} ${y - r}Q${x + r * 0.16} ${y - r * 0.16} ${x + r} ${y}Q${x + r * 0.16} ${y + r * 0.16} ${x} ${y + r}Q${x - r * 0.16} ${y + r * 0.16} ${x - r} ${y}Q${x - r * 0.16} ${y - r * 0.16} ${x} ${y - r}Z`} fill={fill} opacity={o} />;
}
function HanukkahArt({ uid }) {
  const stars = starField(23, 60, { avoid: [[1470, 30, 60]] });
  return (
    <>
      <defs>
        <Glow id={`${uid}flame`} color="#ffd98a" />
        <radialGradient id={`${uid}halo`}>
          <stop offset="0" stopColor="#ffd98a" stopOpacity="0.32" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}snow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef2fa" />
          <stop offset="1" stopColor="#b8c4dc" />
        </linearGradient>
      </defs>
      <Stars list={stars} color="#dfe6f3" />
      {[[1200, 18, 4], [1290, 40, 3], [1350, 14, 3.4], [980, 22, 3.2], [760, 30, 2.8]].map(([x, y, r]) => (
        <Sparkle key={x} x={x} y={y} r={r} />
      ))}
      <Land far="#3c5ea8" near={`url(#${uid}snow)`} nearShade="#93a6cf" ground="#0c2160" glow="#e3e9f2" />
      {PINES.map(([x, y, h]) => (
        <Pine key={x} x={x} y={y} h={h} fill="#0a1a46" shade="#061131" snow="#eef2fa" />
      ))}
      <ellipse cx="1470" cy="44" rx="80" ry="46" fill={`url(#${uid}halo)`} />
      <Hanukkiah uid={uid} x={1470} y={93} s={1.12} />
      <Dreidel x={1380} y={92} s={0.95} body="#3d6fd6" side="#2a54b0" tilt={-12} />
      <Dreidel x={1556} y={92} s={0.8} body="#c9d2e2" side="#9aa7bd" tilt={10} />
    </>
  );
}

// ---------- Kwanzaa ----------
// A kinara: seven candles in a row on a wooden holder, three red on the left,
// one black in the middle, three green on the right; on a woven mat (mkeka),
// with fruit and an ear of corn beside it.
function Kinara({ uid, x, y, s = 1 }) {
  const xs = [-30, -20, -10, 0, 10, 20, 30];
  const colors = ['#c0392b', '#c0392b', '#c0392b', '#1d1d1d', '#2f8a4a', '#2f8a4a', '#2f8a4a'];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {/* the holder: a gentle arch on two feet */}
      <path d="M-36 -2C-36 -9 -30 -12 -24 -12H24C30 -12 36 -9 36 -2Z" fill="#6b3e1f" />
      <path d="M-36 -2C-36 -9 -30 -12 -24 -12H24C30 -12 36 -9 36 -2H28C28 -6 24 -7 20 -7H-20C-24 -7 -28 -6 -28 -2Z" fill="#8a5a33" />
      <rect x="-37" y="-2.4" width="10" height="2.6" rx="1" fill="#5a3218" />
      <rect x="27" y="-2.4" width="10" height="2.6" rx="1" fill="#5a3218" />
      {xs.map((cx) => (
        <rect key={`h${cx}`} x={cx - 3.2} y="-15" width="6.4" height="3.4" rx="1.2" fill="#a26a3c" />
      ))}
      {xs.map((cx, i) => (
        <g key={cx}>
          <rect x={cx - 2} y="-29" width="4" height="14" rx="1" fill={colors[i]} />
          <rect x={cx - 2} y="-29" width="1.3" height="14" rx="0.6" fill="#fff" opacity={i === 3 ? 0.18 : 0.3} />
          <path d={`M${cx} -29v-1.6`} stroke="#3a3a3a" strokeWidth="0.6" />
          <Flame x={cx} y={-30.6} s={0.95} g={`${uid}flame`} />
        </g>
      ))}
    </g>
  );
}
// The mat: woven stripes in red, black, green and gold, with a fringe.
function Mkeka({ x, y, w, h }) {
  const stripes = ['#c0392b', '#1d1d1d', '#2f8a4a', '#d9a62e', '#1d1d1d', '#c0392b', '#2f8a4a', '#1d1d1d', '#d9a62e'];
  const sw = w / stripes.length;
  const inset = 8; // the far edge is shorter (seen at an angle)
  return (
    <g>
      <defs>
        <clipPath id={`mk${x}`}>
          <path d={`M${x + inset} ${y - h}H${x + w - inset}L${x + w} ${y}H${x}Z`} />
        </clipPath>
      </defs>
      <g clipPath={`url(#mk${x})`}>
        {stripes.map((c, i) => (
          <rect key={i} x={x + i * sw} y={y - h} width={sw + 0.3} height={h} fill={c} />
        ))}
        {/* the weave: light crossing threads */}
        {[0.25, 0.5, 0.75].map((t) => (
          <path key={t} d={`M${x} ${y - h * t}H${x + w}`} stroke="#f4efe6" strokeWidth="0.7" strokeDasharray="2.2 2.2" opacity="0.45" />
        ))}
      </g>
      <path d={`M${x} ${y}H${x + w}`} stroke="#f4efe6" strokeWidth="1.2" strokeDasharray="0.8 1.6" opacity="0.8" />
    </g>
  );
}
function KwanzaaArt({ uid }) {
  const stars = starField(31, 56, { avoid: [[1460, 34, 56]] });
  return (
    <>
      <defs>
        <Glow id={`${uid}flame`} color="#ffcf7a" />
        <radialGradient id={`${uid}halo`}>
          <stop offset="0" stopColor="#ffcf7a" stopOpacity="0.3" />
          <stop offset="1" stopColor="#ffcf7a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}snow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4efe6" />
          <stop offset="1" stopColor="#d8c9b2" />
        </linearGradient>
      </defs>
      <Stars list={stars} color="#f6ead2" />
      <Land far="#5a4634" near={`url(#${uid}snow)`} nearShade="#b9a587" ground="#141414" glow="#f6ead2" />
      {PINES.map(([x, y, h]) => (
        <Pine key={x} x={x} y={y} h={h} fill="#122016" shade="#0a140d" snow="#f4efe6" />
      ))}
      <ellipse cx="1462" cy="56" rx="86" ry="40" fill={`url(#${uid}halo)`} />
      <Mkeka x={1384} y={96} w={156} h={9} />
      <Kinara uid={uid} x={1462} y={88} s={1.02} />
      {/* fruit: oranges, an apple and grapes, and an ear of corn */}
      <circle cx="1400" cy="84" r="5.4" fill="#f0912f" />
      <circle cx="1398.4" cy="82.4" r="1.4" fill="#ffd29a" opacity="0.7" />
      <circle cx="1410" cy="85.4" r="4.4" fill="#e27a24" />
      <circle cx="1391" cy="85.6" r="4" fill="#c0392b" />
      <path d="M1391 81.6q0.6 -2 2 -2.6" stroke="#4a2d1a" strokeWidth="0.8" fill="none" />
      {[[1418, 86], [1421.5, 86], [1419.8, 83.2], [1423, 83.4], [1421.4, 80.6]].map(([gx, gy]) => (
        <circle key={`${gx}${gy}`} cx={gx} cy={gy} r="1.9" fill="#7fb24a" />
      ))}
      <g transform="translate(1524 87) rotate(-62)">
        <path d="M-2 0C-6 -4 -7 -12 -3 -16" stroke="#7a9a3a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <ellipse cx="0" cy="-8" rx="3.4" ry="9" fill="#f2c14e" />
        {[-14, -11, -8, -5, -2].map((cy) => (
          <path key={cy} d={`M-2.6 ${cy}H2.6`} stroke="#d39b2a" strokeWidth="0.7" />
        ))}
        <path d="M2 0C6 -4 7 -12 3 -16" stroke="#8fb24a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </g>
    </>
  );
}

// ---------- New Year ----------
function Burst({ x, y, r, color, rays = 14, rot = 0 }) {
  const out = [];
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + rot;
    const c = Math.cos(a);
    const s = Math.sin(a);
    out.push(
      <g key={i}>
        <path d={`M${x + c * r * 0.3} ${y + s * r * 0.3}L${x + c * r * 0.82} ${y + s * r * 0.82}`} stroke={color} strokeWidth={r * 0.06} strokeLinecap="round" opacity="0.85" />
        <circle cx={x + c * r} cy={y + s * r} r={r * 0.055} fill={color} />
      </g>,
    );
  }
  return (
    <g>
      <circle cx={x} cy={y} r={r * 1.2} fill={color} opacity="0.08" />
      {out}
      <circle cx={x} cy={y} r={r * 0.09} fill="#fff8e0" />
    </g>
  );
}
function NewYearArt({ uid, year }) {
  const stars = starField(47, 64, { avoid: [[1400, 28, 50], [1520, 22, 40]] });
  return (
    <>
      <defs>
        <linearGradient id={`${uid}gold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0b8" />
          <stop offset="0.45" stopColor="#f0c75a" />
          <stop offset="1" stopColor="#b8862a" />
        </linearGradient>
        <linearGradient id={`${uid}snow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3efe2" />
          <stop offset="1" stopColor="#c9c3b2" />
        </linearGradient>
      </defs>
      <Stars list={stars} color="#f3efe2" />
      <Burst x={1400} y={28} r={21} color="#f0c75a" rays={16} />
      <Burst x={1520} y={20} r={15} color="#d6dce6" rays={12} rot={0.2} />
      <Burst x={1300} y={44} r={10} color="#e9b24a" rays={10} rot={0.1} />
      <Burst x={1590} y={46} r={9} color="#f0c75a" rays={10} rot={0.3} />
      <Burst x={1060} y={30} r={12} color="#d6dce6" rays={12} />
      <Burst x={720} y={24} r={10} color="#f0c75a" rays={10} rot={0.2} />
      <path d="M1400 92Q1396 70 1400 50M1520 92Q1524 64 1520 36" stroke="#f0c75a" strokeWidth="0.8" strokeDasharray="1.5 3" opacity="0.5" fill="none" />
      <Land far="#3a3646" near={`url(#${uid}snow)`} nearShade="#a39c8a" ground="#0b0b10" glow="#f3e3b0" />
      {PINES.map(([x, y, h]) => (
        <Pine key={x} x={x} y={y} h={h} fill="#111017" shade="#08080c" snow="#f3efe2" />
      ))}
      {year && (
        <text x="1588" y="86" textAnchor="end" fontSize="27" fontWeight="850" letterSpacing="1.5" fill={`url(#${uid}gold)`} stroke="#4a3610" strokeWidth="0.6" paintOrder="stroke" fontFamily="var(--display, system-ui), system-ui, sans-serif">
          {year}
        </text>
      )}
    </>
  );
}

const ART = { winter: WinterArt, christmas: ChristmasArt, hanukkah: HanukkahArt, kwanzaa: KwanzaaArt, newyear: NewYearArt };

// The scene for a look. Decorative only (aria-hidden).
function SeasonScene({ look, year, className = '' }) {
  const Art = ART[look];
  const uid = `ws${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (!Art) return null;
  return (
    <svg className={`ws-scene ${className}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
      <Art uid={uid} year={year} />
    </svg>
  );
}
export default memo(SeasonScene);

// The band's sky and ground for a look (CSS variables on the band).
export function sceneVars(look) {
  const l = lookById(look);
  if (!l) return undefined;
  return { '--ws-sky1': l.art.sky[0], '--ws-sky2': l.art.sky[1], '--ws-ground1': l.sidebar[0], '--ws-ground2': l.art.ground2 || l.sidebar[1] };
}
