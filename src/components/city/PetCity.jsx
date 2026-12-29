import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from '../Waiting.jsx';
import {
  DOORS,
  KEY_NAMES,
  OPENS,
  PET_R,
  START,
  TODAY_AREA,
  TODAY_FOCUS,
  WALK_SPEED,
  WORLD,
  cameraFor,
  doorAt,
  doorOpens,
  doorStep,
  doorUnder,
  easeCamera,
  findPath,
  followPath,
  keyDir,
  newWanderer,
  setSnow,
  spin,
  stepMove,
  tapTarget,
  townFor,
  wanderStep,
  zoomFor,
} from '../../city.js';
import { fatLevelOf, fatScale, fatWiden, readFat } from '../../petFat.js';
import { animOn } from '../../motion.js';
import { useMarket } from '../../market.js';
import { isTouch, reducedMotion, useEscape } from '../../util.js';
import { CloseIcon, Overlay } from '../common.jsx';
import { PetWithGear } from '../PetGear.jsx';
import { PetSticker, PhotoPet, photoPetOf } from '../PetPhoto.jsx';
import { useParty } from '../PetPark.jsx';
import { PetGamesHost } from '../petgames/PetGamesCard.jsx';
import { Icon } from '../shell/icons.jsx';
import './city.css';
import CityArt, { CityLamps } from './CityArt.jsx';
import Snowfall from '../winter/Snowfall.jsx';
import { useWinter } from '../../winter.js';
import FoodShop from './FoodShop.jsx';
import { slimFat } from './fat.jsx';
import { setDraft } from '../../drafts.js';
import { ChessPiece } from '../chat/Chess.jsx';
import { BOARD_LIST, openGames } from '../chat/GamesPicker.jsx';
import { useV4 } from '../../controls.js';
import { CityNavContext } from '../../cityNav.js';

// Pet City (3.10): the park's field became a little town you walk around as
// your lead pet. The Arcade opens the Arcade (without 4.0, the pet games), the
// food shop the same pet items as Market, Pets, the Lab opens Shifts and the
// green house your own pet; everyone else's pets stroll around on their own
// (on your device: nobody's walking is sent anywhere). The map, bumping,
// way-finding and camera are in src/city.js.
//
// One requestAnimationFrame loop per city, and only while it's on screen,
// the tab is showing and nothing is open over it. Each frame moves the
// world and the pets with transforms (no React renders). The small card on
// Today has no loop at all.

const PET_SIZE = 80; // world units
const zOf = (y, fat = 0) => (fat > 0 ? 5000 : 0) + Math.round(y);
const CARD_PET = 132; // bigger on the small Today card, which is zoomed far out

// Everyone's pets, the best-known first (as the park had them).
function usePetList(market) {
  return useMemo(() => {
    const out = [];
    for (const owner of market.pets.keys()) market.petsOf(owner).forEach(({ pet, st }, i) => out.push({ key: `${owner}:${pet.adoptedAt}`, owner, pet, st, lead: i === 0 }));
    return out.sort((a, b) => b.st.level - a.st.level || a.owner.localeCompare(b.owner) || a.pet.adoptedAt - b.pet.adoptedAt);
  }, [market.pets, market.petsOf]);
}

// The fat levels of your own pets on this device; changes when any view
// feeds or slims one (city/fat.jsx tells everyone).
function useFatMap() {
  const [map, setMap] = useState(readFat);
  useEffect(() => {
    const read = () => setMap(readFat());
    window.addEventListener('pet-fat-change', read);
    window.addEventListener('storage', read);
    const t = setInterval(read, 5 * 60000);
    return () => {
      window.removeEventListener('pet-fat-change', read);
      window.removeEventListener('storage', read);
      clearInterval(t);
    };
  }, []);
  return map;
}

// ---------- the scene ----------
// mode: 'card' (Today: still, zoomed out), 'inline' (Market, Pets) or 'full'
// (the whole screen). onDoor(door) when your pet walks in a door (or you tap
// one you're standing at). paused: something is open over the city.
export function CityScene({ ev = null, mode = 'inline', onPick, onDoor, onOpen, doorName = (d) => d.name, paused = false, moving = 12, initial = 24 }) {
  const market = useMarket();
  const all = usePetList(market);
  const fatMap = useFatMap();
  const me = market.me;
  const card = mode === 'card';
  const [more, setMore] = useState(false);
  const root = useRef(null);
  const view = useRef(null);
  const world = useRef(null);
  const party = useParty(ev, root);
  const cap = card ? 10 : more ? all.length : initial;
  const lead = all.find((e) => e.owner === me && e.lead) || null;
  // You walk as your lead pet (on the small card it just stands there).
  const player = card ? null : lead;
  // Your pet first (it always shows), then the rest up to the cap.
  const shown = useMemo(() => {
    const rest = all.filter((e) => e !== lead);
    return lead ? [lead, ...rest.slice(0, cap - 1)] : rest.slice(0, cap);
  }, [all, lead, cap]);
  const size = card ? CARD_PET : PET_SIZE;

  // Snow in town (4.0 winter): for whoever has a seasonal look on, on their
  // own screen only. Falling snow on Medium and Full while things may move
  // (Full already snows over every screen). The snowman is only there then.
  const winter = useWinter();
  const snowy = winter.on;
  const falling = snowy && winter.deco.snowHeader && !winter.deco.snowAll;
  setSnow(snowy);

  // The live state, kept out of React so the loop never re-renders. Where
  // everyone stands is the town's (city.js townFor), so full screen, closing
  // it and coming back from a door's page find your pet where you left it.
  const sim = useRef(null);
  if (!sim.current) {
    const { me: at, pets } = card ? { me: { ...START, path: [], dir: 1, moving: false }, pets: new Map() } : townFor(me);
    sim.current = { me: at, pets, cam: null, keys: new Set(), z: 1, vw: 0, vh: 0, els: new Map(), run: false, last: 0, wake: null };
  }
  const s = sim.current;
  const playerKey = player?.key || null;
  // Each pet's element, for the loop to move (stable, so the pets' drawings
  // don't redraw when the page around them renders).
  const reg = useCallback((key, el) => (el ? s.els.set(key, el) : s.els.delete(key)), [s]);
  const onDoorRef = useRef(onDoor);
  onDoorRef.current = onDoor;

  // Each shown pet that isn't yours walks (the first `moving` of them).
  const walkers = useMemo(() => new Set(shown.filter((e) => e.key !== playerKey).slice(0, moving).map((e) => e.key)), [shown, playerKey, moving]);
  for (const e of shown) if (e.key !== playerKey && !s.pets.has(e.key)) s.pets.set(e.key, card ? newWanderer(e.key, TODAY_AREA, CARD_PET / PET_SIZE) : newWanderer(e.key));

  // Fat levels of your pets (0 for everyone else's: theirs look as usual).
  const fatOf = (e) => (e.owner === me ? fatLevelOf(e.pet.adoptedAt, fatMap) : 0);
  const fatRef = useRef({});
  fatRef.current = Object.fromEntries(shown.filter((e) => e.owner === me).map((e) => [e.key, fatOf(e)]));

  // Size of the view and the zoom (watched, for turning a phone or an iPad).
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox((b) => (Math.abs(b.w - r.width) < 1 && Math.abs(b.h - r.height) < 1 ? b : { w: r.width, h: r.height }));
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  s.vw = box.w;
  s.vh = box.h;
  s.z = zoomFor(box.w || 390, card, box.h || Infinity);

  // Draw one frame's worth of positions (also used once on every render).
  const place = useCallback(() => {
    const z = s.z;
    const w = world.current;
    if (!w || !s.vw) return;
    const focus = card ? TODAY_FOCUS : playerKey ? s.me : START;
    const want = cameraFor(focus.x, focus.y, s.vw, s.vh, z);
    if (!s.cam) s.cam = want;
    w.style.transform = `translate3d(${(-s.cam.x * z).toFixed(2)}px, ${(-s.cam.y * z).toFixed(2)}px, 0) scale(${z})`;
    for (const [key, el] of s.els) {
      const p = key === playerKey ? s.me : s.pets.get(key);
      if (!p) continue;
      const x = Math.round(p.x * 10) / 10;
      const y = Math.round(p.y * 10) / 10;
      if (el._x !== x || el._y !== y) {
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        el._x = x;
        el._y = y;
      }
      // Nearer pets in front; a fat pet of yours in front of everyone.
      const zi = zOf(y, fatRef.current[key]);
      if (el._zi !== zi) {
        el.style.zIndex = zi;
        el._zi = zi;
      }
      const dir = p.dir < 0 ? -1 : 1;
      if (el._dir !== dir) {
        el.dataset.dir = dir < 0 ? 'l' : 'r';
        el._dir = dir;
      }
      const walking = !!p.moving;
      if (el._walk !== walking) {
        el.classList.toggle('walking', walking);
        el._walk = walking;
      }
    }
  }, [s, card, playerKey]);

  // The loop.
  const visible = useRef(true);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const walkersRef = useRef(walkers);
  walkersRef.current = walkers;
  const tick = useCallback(
    (t) => {
      if (!s.run) return;
      const dt = Math.min(0.05, s.last ? (t - s.last) / 1000 : 0.016);
      s.last = t;
      // Read the settings now and then, not every frame.
      if (!s.flagsAt || t - s.flagsAt > 1000) {
        s.flagsAt = t;
        s.motion = animOn('move');
        s.reduce = reducedMotion();
      }
      const me = s.me;
      if (playerKey) {
        const { dx, dy } = keyDir(s.keys);
        if (dx || dy) {
          me.path = [];
          const m = stepMove(me.x, me.y, dx * WALK_SPEED * dt, dy * WALK_SPEED * dt);
          me.x = m.x;
          me.y = m.y;
          if (dx) me.dir = dx < 0 ? -1 : 1;
          me.moving = true;
        } else if (me.path.length) {
          const m = followPath(me, me.path, WALK_SPEED, dt);
          me.x = m.x;
          me.y = m.y;
          me.path = m.path;
          if (m.dir) me.dir = m.dir;
          me.moving = me.path.length > 0;
        } else me.moving = false;
        // Walked into a door: in you go (once, until you step away).
        const d = doorStep(me);
        if (d) {
          s.keys.clear();
          onDoorRef.current?.(d);
        }
      }
      let busy = !!(playerKey && (me.moving || s.keys.size));
      if (s.motion)
        for (const key of walkersRef.current) {
          const w = s.pets.get(key);
          if (w) wanderStep(w, dt);
          busy = true;
        }
      else for (const w of s.pets.values()) w.moving = false;
      const focus = playerKey ? me : START;
      const want = cameraFor(focus.x, focus.y, s.vw, s.vh, s.z);
      s.cam = easeCamera(s.cam || want, want, dt, s.reduce ? 0 : 7);
      if (s.cam.x !== want.x || s.cam.y !== want.y) busy = true;
      place();
      // Nothing moving: sleep until a tap or a key wakes it.
      if (!busy) {
        s.run = false;
        return;
      }
      s.raf = requestAnimationFrame(tick);
    },
    [s, playerKey, place],
  );
  const wake = useCallback(() => {
    if (card || s.run || !visible.current || pausedRef.current || document.hidden || !s.vw) return;
    s.run = true;
    s.last = 0;
    s.raf = requestAnimationFrame(tick);
  }, [card, s, tick]);
  s.wake = wake;
  const sleep = useCallback(() => {
    s.run = false;
    cancelAnimationFrame(s.raf);
  }, [s]);

  // Only while it's on screen and the tab is showing.
  useEffect(() => {
    if (card) return;
    const el = view.current;
    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([e]) => {
            visible.current = e.isIntersecting;
            if (visible.current) wake();
            else sleep();
          })
        : null;
    if (el && io) io.observe(el);
    const vis = () => (document.hidden ? sleep() : wake());
    document.addEventListener('visibilitychange', vis);
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', vis);
      sleep();
    };
  }, [card, wake, sleep]);
  useEffect(() => {
    if (paused) {
      s.keys.clear();
      sleep();
    } else wake();
  }, [paused, s, wake, sleep]);
  // Every render: put things where they are and get going again.
  useLayoutEffect(() => {
    if (card) s.cam = null;
    place();
    wake();
  });

  // ---------- taps ----------
  const toWorld = (cx, cy) => {
    const r = view.current.getBoundingClientRect();
    return { x: (s.cam?.x || 0) + (cx - r.left) / s.z, y: (s.cam?.y || 0) + (cy - r.top) / s.z };
  };
  const goTo = (pt) => {
    s.me.path = findPath(s.me, pt);
    wake();
  };
  // Through a door: straight in when your pet is at it (or you have no pet to
  // walk there), else your pet walks over and in.
  const enter = (d) => {
    if (playerKey && doorAt(s.me.x, s.me.y)?.id !== d.id) {
      s.me.door = null;
      goTo(d.stand);
      return;
    }
    s.me.path = [];
    s.me.door = d.id;
    onDoorRef.current?.(d);
  };
  // A tap on a pet: its card. Your own pet in front of a door doesn't take the
  // tap from the door behind it (a teammate's pet always opens its card).
  const pickRef = useRef(null);
  pickRef.current = (entry, ev) => {
    const p = entry.key === playerKey && ev?.detail > 0 ? toWorld(ev.clientX, ev.clientY) : null;
    const d = p && doorUnder(p.x, p.y);
    if (d) enter(d);
    else onPick?.(entry);
  };
  const pickPet = useCallback((entry, ev) => pickRef.current(entry, ev), []);
  const hold = useRef(null);
  const onPointerDown = (e) => {
    pressed.current = null;
    if (card || e.button > 0) return;
    if (e.target.closest('button, a, input')) return;
    const at = toWorld(e.clientX, e.clientY);
    const under = tapTarget(at.x, at.y).door;
    if (under && (!playerKey || doorAt(s.me.x, s.me.y)?.id === under.id)) pressed.current = { door: under.id };
    if (!playerKey) return;
    // Pressing on the city: keep the page from selecting or scrolling.
    if (mode === 'full') e.preventDefault();
    const hit = tapTarget(at.x, at.y);
    if (hit.door) {
      // Walk there and in; standing at it already, the tap goes in (onClick).
      if (doorAt(s.me.x, s.me.y)?.id !== hit.door.id) enter(hit.door);
      return;
    }
    if (hit.building) {
      const b = hit.building;
      goTo({ x: b.x + b.w / 2, y: b.y + b.h + PET_R + 4 });
      return;
    }
    goTo(hit.ground);
    hold.current = { id: e.pointerId, at: 0 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* not capturable */
    }
  };
  // A tap on a building whose door you're standing at, or with no pet to walk
  // there: straight in. (On the click, so scrolling the page over the town
  // never opens a door.)
  const pressed = useRef(null);
  const onClick = (e) => {
    if (card) {
      if (onOpen && !e.target.closest('button')) onOpen();
      return;
    }
    if (e.target.closest('button, a, input') || !pressed.current) return;
    const p = toWorld(e.clientX, e.clientY);
    const d = tapTarget(p.x, p.y).door;
    if (d && d.id === pressed.current.door) enter(d);
  };
  const onPointerMove = (e) => {
    // A mouse over something that opens gets the hand; the rest of the town
    // is only somewhere to walk.
    if (e.pointerType === 'mouse' && !card) {
      const p = toWorld(e.clientX, e.clientY);
      e.currentTarget.style.cursor = tapTarget(p.x, p.y).door ? 'pointer' : '';
    }
    const h = hold.current;
    if (!h || h.id !== e.pointerId) return;
    // Holding and dragging: follow the finger (a new way every so often).
    const now = performance.now();
    if (now - h.at < 110) return;
    h.at = now;
    const p = toWorld(e.clientX, e.clientY);
    const hit = tapTarget(p.x, p.y);
    if (hit.ground) goTo(hit.ground);
  };
  const onPointerUp = (e) => {
    if (hold.current?.id === e.pointerId) hold.current = null;
  };

  // ---------- keys ----------
  const onKey = useCallback(
    (e, down) => {
      const k = KEY_NAMES[e.key];
      if (!k || !playerKey || pausedRef.current) return false;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
      if (down) s.keys.add(k);
      else s.keys.delete(k);
      e.preventDefault();
      wake();
      return true;
    },
    [s, playerKey, wake],
  );
  // The whole screen listens everywhere; inline only while the city has focus.
  useEffect(() => {
    if (mode !== 'full') return;
    const down = (e) => onKey(e, true);
    const up = (e) => onKey(e, false);
    const blur = () => s.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [mode, onKey, s]);

  const top = ev ? Math.max(-1, ...Object.keys(ev.reached || {}).map(Number)) : -1;
  const last = ev?.tiers?.[top] || null;
  const myFat = player ? fatOf(player) : 0;
  const giantPx = player ? fatScale(myFat) * size * s.z : 0;
  const giant = box.w > 0 && giantPx >= Math.min(box.w, box.h) * 0.95;

  return (
    <div ref={root} className={`park city city-m-${mode}${party ? ' party' : ''}`} data-snow={snowy ? '' : undefined} role="group" aria-label="Pet City" style={{ '--iz': (1 / s.z).toFixed(3) }}>
      <div
        ref={view}
        className="city-view"
        tabIndex={card ? undefined : 0}
        aria-label={card ? undefined : playerKey ? `Pet City. Tap where ${player.pet.name} should go, or use the arrow keys.` : 'Pet City'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={mode === 'full' ? undefined : (e) => onKey(e, true)}
        onKeyUp={mode === 'full' ? undefined : (e) => onKey(e, false)}
        onBlur={mode === 'full' ? undefined : () => s.keys.clear()}
        onClick={onClick}
      >
        <div ref={world} className="city-world" style={{ width: WORLD.w, height: WORLD.h }}>
          <CityArt />
          <CityLamps />
          {shown.map((e, i) => {
            const mine = e.key === playerKey;
            const fat = fatOf(e);
            const fs = fat > 0 ? Math.min(fatScale(fat), (Math.max(box.w, box.h) * 1.6) / (size * s.z || 1)) : 1;
            return (
              <Sprite
                key={e.key}
                e={e}
                mine={mine}
                card={card}
                size={size}
                party={party}
                still={!mine && (card ? i >= 4 : true)}
                fat={fat}
                fs={Math.round(fs * 1000) / 1000}
                big={fs * size * s.z > Math.min(box.w || 1, box.h || 1) * 0.6}
                photo={photoPetOf(market, e.owner, e.pet, e.lead)}
                sticker={card ? null : (e.lead ? market.photos?.of(e.owner) : market.photos?.ofPet?.(e.owner, e.pet, false)) || null}
                onPick={pickPet}
                reg={reg}
              />
            );
          })}
          {/* Door signs you can tap (and that screen readers find). */}
          {!card &&
            DOORS.map((d) => (
              <button
                key={d.id}
                type="button"
                className="city-door"
                style={{ left: d.zone.x, top: d.zone.y - 70, width: d.zone.w, height: 78 }}
                aria-label={`Go in: ${doorName(d)}`}
                onClick={() => enter(d)}
              />
            ))}
        </div>
        {falling && <Snowfall className="city-snow" tone={winter.dark ? 'dark' : 'light'} density={0.5} count={48} speed={0.8} />}
      </div>
      {party && last && (
        <p className="park-banner" role="status">
          <Icon name="sparkle" size={16} /> {ev.title}: {last.label} reached
        </p>
      )}
      {!all.length && (
        <WhenSure of="?Pets" wait={null}>
          <p className="city-empty">No pets in town yet. Adopt one in Market, Pets.</p>
        </WhenSure>
      )}
      {!card && myFat > 0 && (
        <div className={`city-fat-pill${giant ? ' giant' : ''}`}>
          <span>{giant ? `${player.pet.name} is huge! Only you see it.` : `${player.pet.name} is extra round, only for you`}</span>
          <button className="btn small" onClick={() => slimFat(player.pet.adoptedAt)}>
            Slim down
          </button>
        </div>
      )}
      {!card && all.length > initial && (
        <button className="city-more text-btn" onClick={() => setMore(!more)}>
          {more ? 'Show fewer' : `Show everyone (${all.length - initial} more)`}
        </button>
      )}
    </div>
  );
}

// One pet in town. Memoized: the page re-renders often (clocks), and the
// pets' drawings only need to change when the pet does. Where it stands is
// set by the scene's loop (transform and z-index), not here.
const Sprite = memo(function Sprite({ e, mine, card, size, party, still, fat, fs, big, photo, sticker, onPick, reg }) {
  // A huge pet moves its middle (not its feet) to where it stands, so it
  // fills the view around you.
  const lift = fs > 1 ? Math.min(1, (fs - 1) / 5) * 0.46 * fs * size : 0;
  const drawn = <PetWithGear species={e.pet.species} mood={party ? 'happy' : e.st.mood} stage={e.st.stage} size={size} gear={e.pet.gear} still={still} chubby={e.st.chubby} />;
  const key = e.key;
  const ref = useCallback((el) => reg(key, el), [reg, key]);
  return (
    <button
      ref={ref}
      type="button"
      className={`city-pet${mine ? ' me' : ''}${big ? ' huge' : ''}`}
      style={{ '--ps': `${size}px`, '--pd': `${-(spin(key) % 40) / 10}s` }}
      onClick={(ev) => onPick(e, ev)}
      aria-label={`${e.pet.name}, ${e.owner}’s ${e.pet.species}, level ${e.st.level}${mine ? ' (you)' : ''}`}
    >
      <span className="city-shadow" aria-hidden="true" />
      <span className="city-body" style={fs > 1 ? { transform: `translateY(${lift.toFixed(1)}px) scale(${(fs * fatWiden(fat)).toFixed(3)}, ${fs.toFixed(3)})` } : undefined}>
        <span className="city-bob">
          <span className="city-face">
            {photo ? (
              <PhotoPet photo={photo} size={size} fallback={drawn} />
            ) : (
              <>
                {drawn}
                {sticker && <PetSticker photo={sticker} size={34} mini />}
              </>
            )}
          </span>
        </span>
      </span>
      {!card && !big && fs < 1.6 && <span className={`park-name${mine ? ' me' : ''}`}>{mine ? 'You' : e.pet.name}</span>}
    </button>
  );
});

// ---------- the city with its doors ----------
// The scene plus what its doors open: the pet games, the food shop and your own
// pet's card here in town, and the pages (the Arcade, its chat, Shifts,
// adopting) through CityNavContext, which brings you back. Also the quick
// buttons, so you can go straight in without walking.
export function PetCity({ ev, mode = 'inline', actor, balance, onPick, onFull, onClose, paused = false }) {
  const market = useMarket();
  const nav = useContext(CityNavContext);
  const four = useV4();
  const mine = market.petsOf(market.me);
  const [games, setGames] = useState(null);
  const [shop, setShop] = useState(false);
  const [door, setDoor] = useState(false);
  const [note, setNote] = useState('');
  // To a page of the app: full screen closes first (it's opened again when you
  // come back).
  const leave = (where, game) => {
    onClose?.();
    nav.go(where, { full: mode === 'full', game });
  };
  const open = (place) => {
    const what = doorOpens(place, nav || {});
    setNote('');
    if (what === 'arcade') return leave('arcade');
    if (what === 'chat') {
      // 3.11: the chat door opens on a little landing: #arcade, or a game.
      if (nav?.chat) setDoor(true);
      else setNote('The Arcade chat is off right now.');
      return;
    }
    if (what === 'lab') {
      if (nav?.lab) leave('lab');
      else setNote('Shifts is off right now.');
      return;
    }
    if (what === 'food') return setShop(true);
    if (what === 'home' && mine.length) return onPick?.({ key: `${market.me}:${mine[0].pet.adoptedAt}`, owner: market.me, pet: mine[0].pet, st: mine[0].st, lead: true });
    if (what === 'home' && nav?.adopt) return leave('adopt');
    if (!mine.length) return setNote(what === 'home' ? 'Adopt a pet in Market, Pets and this is its house.' : 'Adopt a pet in Market, Pets to play the pet games.');
    setGames({});
  };
  const onDoor = (d) => open(d.open);
  const doorName = (d) => OPENS[doorOpens(d.open, nav || {})];
  // Opened over the whole screen, or used on the Pets shelf (scrolling past
  // it there doesn't count): a day in Pet City.
  const { visitCity } = market;
  useEffect(() => {
    if (mode === 'full') visitCity?.();
  }, [mode, visitCity]);
  return (
    <div className={`city-wrap city-wrap-${mode}`} onClickCapture={() => visitCity?.()} onKeyDownCapture={(e) => KEY_NAMES[e.key] && visitCity?.()}>
      {mode === 'full' && (
        <div className="city-top">
          <h2>Pet City</h2>
          <span className="spacer" />
          <button className="icon-btn city-close" onClick={onClose} aria-label="Close Pet City">
            <CloseIcon />
          </button>
        </div>
      )}
      <CityScene ev={ev} mode={mode} onPick={onPick} onDoor={onDoor} doorName={doorName} paused={paused || !!games || shop || door} />
      <div className="city-bar">
        {/* With no pet the town stays at the start, and the green house is out of sight on a phone. */}
        <CityButtons open={open} adopt={mode === 'full' && !mine.length && !!nav?.adopt} arcade={!!nav?.arcade} chat={!!nav?.chat} />
        {onFull && (
          <button className="btn small" onClick={onFull}>
            <Icon name="expand" size={16} /> Full screen
          </button>
        )}
        <p className="muted small city-hint" role="status">
          {note || (mine.length ? `Tap or hold where to go${isTouch ? '' : ' (arrow keys and WASD work too)'}. Walk in a door to go in.` : <WhenSure of="?Pets">Adopt a pet to walk around town. The buttons work without one.</WhenSure>)}
        </p>
      </div>
      <PetGamesHost actor={actor} open={games} onClose={() => setGames(null)} />
      {shop && <FoodShop balance={balance} onClose={() => setShop(false)} />}
      {door && nav?.chat && (
        <ArcadeDoor
          four={four}
          onClose={() => setDoor(false)}
          onGo={(draft, game) => {
            setDoor(false);
            if (draft) setDraft('arcade', draft);
            leave('chat');
            // 3.15: a board game opens the games picker on it, in #arcade.
            if (game) openGames({ game });
          }}
        />
      )}
    </div>
  );
}

// The Arcade's chat door (3.11): straight into #arcade, or (3.15) into it with
// the board games picker open on the game you tapped (Trotbot or a teammate).
// The game starts on the server, like any game command.
// Without 4.0 (the board games came with it) it's the 3.11 door: chess only.
function ArcadeDoor({ onClose, onGo, four }) {
  useEscape(onClose);
  if (!four) return <ChessDoor onClose={onClose} onGo={onGo} />;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog city-door" role="dialog" aria-label={OPENS.chat} onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>{OPENS.chat}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">#arcade, the chat for games and coins. Go in, or pick a board game.</p>
          <button className="btn primary city-door-go" onClick={() => onGo('')}>
            <Icon name="hash" size={16} /> Go to the chat
          </button>
          <div className="city-door-chess">
            <span className="fun-cap">
              <ChessPiece p="N" size={16} /> Board games
            </span>
            <div className="city-door-games" role="group" aria-label="Board games">
              {BOARD_LIST.map(([game, icon, name]) => (
                <button key={game} type="button" className="btn small" onClick={() => onGo('', game)}>
                  <span aria-hidden="true">{icon}</span> {name}
                </button>
              ))}
            </div>
            <span className="muted tiny">Pick one to play Trotbot (just for fun) or a teammate (a bet is optional).</span>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

function ChessDoor({ onClose, onGo }) {
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog city-door" role="dialog" aria-label={OPENS.chat} onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>{OPENS.chat}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">#arcade, the chat for games and coins. Go in, or set up a chess game: it starts when you send it.</p>
          <button className="btn primary city-door-go" onClick={() => onGo('')}>
            <Icon name="hash" size={16} /> Go to the chat
          </button>
          <div className="city-door-chess">
            <span className="fun-cap">
              <ChessPiece p="N" size={16} /> Chess
            </span>
            <button className="btn" onClick={() => onGo('/chess @')}>
              With a teammate
            </button>
            <div className="city-door-bots" role="group" aria-label="Chess with Trotbot">
              {['easy', 'medium', 'hard'].map((lv) => (
                <button key={lv} className="btn small" onClick={() => onGo(`/chess @Trotbot ${lv}`)}>
                  Trotbot · {lv[0].toUpperCase() + lv.slice(1)}
                </button>
              ))}
            </div>
            <span className="muted tiny">A teammate game can have a bet; Trotbot games are just for fun.</span>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// One button for each place, by the name on its door. The pet games have their
// own (they were behind "Arcade" until it opened the Arcade).
function CityButtons({ open, adopt, arcade, chat }) {
  return (
    <span className="city-btns">
      {adopt && (
        <button className="btn small primary" onClick={() => open('home')}>
          <Icon name="plus" size={16} /> Adopt a pet
        </button>
      )}
      {[arcade && ['arcade', 'arcade'], ['games', arcade ? 'paw' : 'game'], ['food', 'food'], chat && ['chat', 'hash']].filter(Boolean).map(([id, icon]) => (
        <button key={id} className="btn small" onClick={() => open(id)}>
          <Icon name={icon} size={16} /> {OPENS[id]}
        </button>
      ))}
    </span>
  );
}

// ---------- the whole screen ----------
export function CityFull({ ev, actor, balance, onPick, onClose }) {
  useEscape(onClose);
  // No page scrolling under it.
  useEffect(() => {
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = was;
    };
  }, []);
  return (
    <Overlay>
      <div className="city-overlay" role="dialog" aria-label="Pet City">
        <PetCity
          ev={ev}
          mode="full"
          actor={actor}
          balance={balance}
          onPick={onPick}
          onClose={onClose}
        />
      </div>
    </Overlay>
  );
}
