// Pet Jam's settings (3.4), kept on this device: keys, touch, how the notes
// look and move, sound, timing and practice. cleanSettings makes anything
// read from storage safe to use (wrong types and out-of-range numbers go
// back to the defaults), so an old or broken save never breaks the game.

export const SETTINGS_KEY = 'pet-jam-settings-v1';

// Keys are KeyboardEvent.code values (the key's place on the keyboard, so
// it works the same on any layout and on an iPad's keyboard).
export const DEFAULT_KEYS = [
  ['KeyD', 'ArrowLeft'],
  ['KeyF', 'ArrowDown'],
  ['KeyJ', 'ArrowUp'],
  ['KeyK', 'ArrowRight'],
];
// These pause the song, so they can't be lane keys.
export const PAUSE_KEYS = ['Escape', 'Enter', 'NumpadEnter'];
export const RESERVED_KEYS = [...PAUSE_KEYS, 'Tab', 'MetaLeft', 'MetaRight'];

export const SKINS = [
  ['paws', 'Paws'],
  ['gears', 'Gears'],
  ['gems', 'Gems'],
  ['circles', 'Circles'],
  ['bolts', 'Bolts'],
];
// Lane colors, left to right. "Clear colors" is easy to tell apart with
// any kind of color blindness (the Okabe-Ito colors).
export const COLOR_PRESETS = [
  ['team', 'Team', ['#ffc23d', '#ff7d3a', '#4aa3ff', '#2fd3a7']],
  ['candy', 'Candy', ['#ff8fc7', '#ffd36e', '#8ee6ff', '#b9a2ff']],
  ['ocean', 'Ocean', ['#22c3d6', '#3a86ff', '#6be3c4', '#9db7ff']],
  ['sunset', 'Sunset', ['#ffb347', '#ff6f61', '#ffd56b', '#f78fb3']],
  ['clear', 'Clear colors', ['#d55e00', '#56b4e9', '#f0e442', '#0072b2']],
];

export const DEFAULTS = {
  keys: DEFAULT_KEYS,
  bigZones: false,
  speed: 2.2, // scroll speed: 1 slow to 4 fast
  downscroll: false,
  middlescroll: false,
  skin: 'paws',
  colorPreset: 'team',
  colors: COLOR_PRESETS[0][2],
  noteSize: 1,
  laneOpacity: 0.35,
  hitSound: true,
  hitVolume: 0.5,
  musicVolume: 0.8,
  ghostTap: true,
  offsetMs: 0,
  showAccuracy: true,
  showCounters: true,
  practice: false,
  practiceRate: 0.75,
  performance: false,
};

export const RANGES = {
  speed: [1, 4],
  noteSize: [0.7, 1.3],
  laneOpacity: [0, 1],
  hitVolume: [0, 1],
  musicVolume: [0, 1],
  offsetMs: [-300, 300],
  practiceRate: [0.5, 1],
};

const isCode = (k) => typeof k === 'string' && /^[A-Za-z0-9]{1,24}$/.test(k) && !RESERVED_KEYS.includes(k);
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

// Anything to a full, safe settings object.
export function cleanSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = { ...DEFAULTS };
  for (const k of ['bigZones', 'downscroll', 'middlescroll', 'hitSound', 'ghostTap', 'showAccuracy', 'showCounters', 'practice', 'performance'])
    if (typeof r[k] === 'boolean') out[k] = r[k];
  for (const [k, [lo, hi]] of Object.entries(RANGES)) if (typeof r[k] === 'number' && Number.isFinite(r[k])) out[k] = Math.max(lo, Math.min(hi, r[k]));
  out.offsetMs = Math.round(out.offsetMs);
  if (SKINS.some(([id]) => id === r.skin)) out.skin = r.skin;
  if (r.colorPreset === 'custom' || COLOR_PRESETS.some(([id]) => id === r.colorPreset)) out.colorPreset = r.colorPreset;
  const preset = COLOR_PRESETS.find(([id]) => id === out.colorPreset);
  if (preset) out.colors = preset[2];
  else out.colors = Array.isArray(r.colors) && r.colors.length === 4 && r.colors.every(isColor) ? r.colors.map((c) => c.toLowerCase()) : DEFAULTS.colors;
  // Keys: four lanes, two keys each (a missing one is empty, "").
  if (Array.isArray(r.keys) && r.keys.length === 4)
    out.keys = r.keys.map((pair, i) => {
      const p = Array.isArray(pair) ? pair : [];
      return [0, 1].map((j) => (p[j] === '' ? '' : isCode(p[j]) ? p[j] : DEFAULT_KEYS[i][j]));
    });
  return out;
}

// The Practice button after running out of steam is for that visit to the
// song: `visit` is on until the song is left, and the settings kept on the
// device stay as they were. (It used to save practice: true, which quietly
// turned Pet Jam, Beat Run, Beat Pads and Pit Drums all to practice, and
// practice runs don't count.) forVisit is what the game plays by;
// afterVisitChange splits what Settings gave back into the part to keep and
// whether the visit is still practice.
export const forVisit = (saved, visit) => (visit ? { ...saved, practice: true } : saved);
export function afterVisitChange(saved, visit, next) {
  if (visit && next.practice) return { saved: { ...next, practice: saved.practice }, visit: true };
  return { saved: next, visit: false };
}

export function readSettings(storage = globalThis.localStorage) {
  try {
    return cleanSettings(JSON.parse(storage?.getItem(SETTINGS_KEY) || 'null'));
  } catch {
    return cleanSettings(null);
  }
}
export function saveSettings(s, storage = globalThis.localStorage) {
  const clean = cleanSettings(s);
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(clean));
  } catch {
    /* storage unavailable: it still works for this visit */
  }
  return clean;
}

// Which lane a key is for (-1 for none).
export function laneOfKey(keys, code) {
  if (!code) return -1;
  for (let i = 0; i < keys.length; i++) if (keys[i].includes(code)) return i;
  return -1;
}

// Keys used in more than one place: a Set of codes.
export function conflictsOf(keys) {
  const seen = new Map();
  for (const pair of keys) for (const k of pair) if (k) seen.set(k, (seen.get(k) || 0) + 1);
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
}

// Binds lane `lane`, slot `slot` (0 or 1) to `code`. Returns { keys, note }:
// a pause key is refused (note says why); a key already used elsewhere is
// still bound, and conflictsOf shows both until one is changed.
export function bindKey(keys, lane, slot, code) {
  if (RESERVED_KEYS.includes(code)) return { keys, note: 'That key pauses the song. Pick another one.' };
  if (!isCode(code)) return { keys, note: 'That key can’t be used. Pick another one.' };
  const next = keys.map((p) => [...p]);
  next[lane][slot] = code;
  return { keys: next, note: conflictsOf(next).has(code) ? `${keyLabel(code)} is on two lanes now.` : '' };
}

// A key's name to show: D, Left arrow, Space, 4 (keypad)…
export function keyLabel(code) {
  if (!code) return '–';
  const named = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Space: 'Space',
    Semicolon: ';',
    Quote: '’',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    BracketLeft: '[',
    BracketRight: ']',
    Minus: '-',
    Equal: '=',
    Backquote: '`',
    ShiftLeft: 'Left Shift',
    ShiftRight: 'Right Shift',
    ControlLeft: 'Left Ctrl',
    ControlRight: 'Right Ctrl',
    AltLeft: 'Left Option',
    AltRight: 'Right Option',
    CapsLock: 'Caps',
    Backspace: 'Delete',
  };
  if (named[code]) return named[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `Pad ${code.slice(6)}`;
  return code;
}
