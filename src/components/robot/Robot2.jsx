// The Robot page (4.0). One picture of the robot fills it; everything else is
// a button on its edge or a card beside it. The old page is ../RobotView.jsx,
// for people without 4.0, and both use the same robotVersions, robotPins and
// robotLayouts. The 3D part (robot/viewer.js) loads when there's a robot to show.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { PageTitle } from '../shell/ConnectionPill.jsx';
import PhotoViewer from '../PhotoViewer.jsx';
import { alertDialog, confirmDialog, promptDialog } from '../Dialogs.jsx';
import { reducedMotion, useEscape } from '../../util.js';
import { useSure } from '../../data/heard.js';
import { isOnline } from '../../connection.js';
import { guardPage, holdReload } from '../../leaveGuard.js';
import { undoable } from '../../undo.js';
import { useBack } from '../scout/backSteps.js';
import { settle } from '../scout/secondTap.js';
import '../scout/scout4.css';
import { DRAWN, changesOf, countWords, hasWords, isIn, isOpen, markersOf, movePart, movesOf, onlyThis, own, putAllBack, showPiece, sizeWords, startMoves, statePatch, undoMove, unsaved, waysOf } from '../../robot/robotLogic.js';
import { Panel, Tile, Trouble, Writing, dateOf } from './bits.jsx';
import { Ideas, MoveParts, News, OneSuggestion, PinRow, Pieces, Suggestions, wordsOf } from './panels.jsx';
import { SuggestForm, begun, emptySuggestion, photoOf, started } from './Suggest.jsx';
import { Upload } from './Upload.jsx';
import { loadViewer, useEngine, useRobotFile } from './load.js';
import { Safe } from './Safe.jsx';
import { dropUnsent, keepUnsent, useUnsent } from './unsent.js';
import './robot4.css';

export { loadViewer };

const SEEN = 'robot-version'; // the version you had open (today's page keeps it there too)
const newId = () => `rb${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const TINT = { added: '#1faa59', moved: '#f59a0b', removed: '#e5484d' };
const HOME = [];
// Somebody is typing, or the keyboard is still up after it (keyboard.js).
const TEXT = 'textarea, input:not([type=range], [type=file], [type=checkbox], [type=radio]), [contenteditable=true]';
const typing = () => !!document.activeElement?.matches(TEXT) || /\bkb-(open|bar|strip)\b/.test(document.documentElement.className);
const NONE = new Set();

// One step for the phone's own back, for each card that's open.
function Step({ onBack }) {
  useBack(onBack);
  return null;
}

// Which version is open is kept out here, so the page can break and still start
// over on another one.
export default function Robot2(props) {
  const { robot: data, actor, api, phone } = props;
  const versions = useMemo(() => [...data.versions].sort((a, b) => (b.at || 0) - (a.at || 0)), [data.versions]);
  const [versionId, setVersionId] = useState(() => {
    try {
      return localStorage.getItem(SEEN) || '';
    } catch {
      return '';
    }
  });
  // What was being written or moved when it broke isn't lost (unsent.js).
  const draft = useRef(null);
  const [kept, setKept] = useState('');
  const onBroke = () => {
    const d = draft.current;
    draft.current = null;
    const words = begun(d?.form) && d.card;
    const moves = d?.moving && d.version && unsaved(d.M);
    if (words) keepUnsent({ id: newId(), uid: actor.uid, kind: 'pin', at: Date.now(), form: d.form, shot: d.shot, card: d.card, versionId: d.version?.id || '' });
    if (moves) keepUnsent({ id: newId(), uid: actor.uid, kind: 'idea', at: Date.now(), name: d.idea || 'What you moved', versionId: d.version.id, transforms: d.M.now, hidden: [...d.hidden] });
    setKept(words ? 'The suggestion you were writing is kept under Suggestions.' : moves ? 'What you moved is kept under Saved ideas.' : '');
  };
  return (
    <Safe versions={versions} versionId={versionId} onVersion={setVersionId} onBroke={onBroke} kept={kept} phone={phone} onUpload={api.uploadRobotVersion}>
      <Page {...props} versions={versions} versionId={versionId} setVersionId={setVersionId} draft={draft} />
    </Safe>
  );
}

function Page({ robot: data, versions, versionId, setVersionId, draft, tasks, parts, actor, rename, api, phone, ask, onOpenTask, onOpenPart, onMakeTask }) {
  const sure = useSure(['?Robot']);
  const isManager = !!actor.admin;
  const version = versions.find((v) => v.id === versionId) || versions[0] || null;
  const [otherId, setOtherId] = useState('');
  const other = versions.find((v) => v.id === otherId && v.id !== version?.id) || versions[versions.indexOf(version) + 1] || versions.find((v) => v.id !== version?.id) || null;

  /* ---------- what's open ----------
     stack: the cards, the one you see last. Back takes one off; X, all. */
  const [stack, setStack] = useState(HOME);
  const top = stack[stack.length - 1] || null;
  const mode = top?.mode || '';
  const within = (m) => stack.some((s) => s.mode === m);
  const moving = within('move');
  const [M, setM] = useState(startMoves);
  const [how, setHow] = useState('move');
  const [idea, setIdea] = useState('');
  const beforeMove = useRef(null); // what was hidden before moving parts
  const [form, setForm] = useState(null);
  const [shot, setShot] = useState(null); // the picture to draw on
  const session = useRef(0); // one time of moving parts around
  const now = useRef({});

  const [pull, setPull] = useState(0);
  const [hidden, setHidden] = useState(NONE);
  const [clear, setClear] = useState(NONE);
  const [search, setSearch] = useState('');
  const [openGroups, setOpenGroups] = useState(NONE);
  const [newsTab, setNewsTab] = useState('new');
  const [which, setWhich] = useState('new');
  const [picked, setPicked] = useState(null); // a line in What's new
  const [adding, setAdding] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [pics, setPics] = useState({}); // drawings on their way up: { url, state, blob }

  const unsent = useUnsent(actor.uid);
  const [broke, setBroke] = useState(null);

  /* ---------- the 3D part ---------- */
  const [engine, engineError, retryEngine] = useEngine(!!version);
  const can = useMemo(() => !engine || engine.canDo3D(), [engine]);
  const host = useRef(null);
  const stage = useRef(null);
  const low = useRef(null);
  const topBar = useRef(null);
  const panel = useRef(null);
  const viewer = useRef(null);
  const [ready, setReady] = useState(0); // which picture is up (0: none)
  const made = useRef(0);
  const [lost, setLost] = useState(''); // '', 'wait', 'gone'
  const [again, setAgain] = useState(0);
  // How much room there is: side (the cards go beside the robot), short (a
  // phone on its side: everything goes beside it), roomy (and the slider too).
  // The keyboard takes room too, but never changes any of these: typing is on
  // then (tight: next to none is left), for how the box you're in looks.
  const [room, setRoom] = useState('');
  const side = room.includes('side');
  const short = room.includes('short');
  const tiny = room.includes('tiny');
  const main = useRobotFile(can ? engine : null, version, () => viewer.current?.setRobot(null));
  const old = useRobotFile(can && main.robot && within('new') && newsTab === 'new' ? engine : null, other, () => viewer.current?.setOther(null));
  const robot = main.robot;
  const nodes = robot?.nodes;
  const has = (k) => !!nodes?.has(k);
  const nameOf = (key) => nodes?.get(key)?.name || (key || '').split('/').pop().replace(/\s*<\d+>|#+\d+$/g, '') || 'The robot';
  now.current = { stack, M, form, hidden, version, versions, idea, pins: data.pins };
  draft.current = { form, shot, card: top?.mode === 'suggest' ? top : null, M, moving, version, hidden, idea };
  if (broke) throw broke; // Safe.jsx has the rest

  const on = useRef({}); // the newest handlers, for the picture to call
  useEffect(() => {
    if (!engine || !can || !host.current) return undefined;
    // A new canvas each time: one that gave its picture back can't get another.
    const canvas = document.createElement('canvas');
    canvas.className = 'rb-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'The robot in 3D. Arrow keys turn it. Use Pieces to pick one from a list.');
    host.current.append(canvas);
    let v;
    try {
      v = engine.createViewer(canvas, {
        onTap: (hit, at) => on.current.tap(hit, at),
        onFrame: () => on.current.frame(),
        onMove: (key, at) => setM((m) => movePart(m, key, at)),
        onLost: () => setLost('wait'),
        onBack: () => setLost(''),
        onTrouble: setBroke,
        calm: reducedMotion,
      });
    } catch (e) {
      console.warn('3D', e);
      canvas.remove();
      setLost('gone');
      return undefined;
    }
    canvas.__robot = v; // scripts/check-robot.mjs
    const key = (e) => {
      const k = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, 0.18], ArrowDown: [0, -0.18] }[e.key];
      if (k) v.turn(...k);
      else if (e.key === '+' || e.key === '=') v.zoom(1.25);
      else if (e.key === '-') v.zoom(0.8);
      else return;
      e.preventDefault();
    };
    canvas.addEventListener('keydown', key);
    viewer.current = v;
    fitWas.current = '';
    setLost('');
    setReady((made.current += 1));
    return () => {
      viewer.current = null;
      canvas.removeEventListener('keydown', key);
      canvas.__robot = null;
      try {
        v.dispose();
      } catch (e) {
        console.warn('3D', e);
      }
      canvas.remove();
      setReady(0);
    };
  }, [engine, can, again]);
  // The phone took the picture away (many apps open) and hasn't given it back.
  useEffect(() => {
    if (lost !== 'wait') return undefined;
    const t = setTimeout(() => setLost('gone'), 4000);
    return () => clearTimeout(t);
  }, [lost]);

  // Put the robots in the picture, then say what to show.
  useLayoutEffect(() => {
    if (ready && robot) viewer.current?.setRobot(robot);
  }, [ready, robot]);
  useLayoutEffect(() => {
    if (ready) viewer.current?.setOther(old.robot);
  }, [ready, old.robot]);
  // Stay on the version you're looking at when a newer one comes in.
  useEffect(() => {
    if (!robot || !version) return;
    setVersionId(version.id);
    try {
      localStorage.setItem(SEEN, version.id);
    } catch {} // eslint-disable-line no-empty
  }, [robot, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const changes = useMemo(() => {
    if (!robot || !old.robot || !engine) return null;
    return changesOf(engine.diffModels(old.robot, robot), robot.nodes, old.robot.nodes);
  }, [engine, robot, old.robot]);

  const newsOn = mode === 'new' && newsTab === 'new' && !!changes;
  const shows = newsOn ? (which === 'both' && !side ? 'new' : which) : 'new';
  const wasNews = useRef('');
  const pin = mode === 'pin' ? data.pins.find((p) => p.id === top.id) : null;
  const sel = top?.key || '';
  useLayoutEffect(() => {
    const v = viewer.current;
    if (!v || !ready || !robot) return;
    const css = getComputedStyle(stage.current);
    const ink = (n) => css.getPropertyValue(`--rb-${n}`).trim();
    const glow = ink('glow') || '#3b82f6';
    const s = { glow, paint: ['x', 'y', 'z', 'held', 'edge', 'mid'].map(ink), which: shows, hidden, clear, explode: moving || pin ? 0 : pull / 100 };
    if ((mode === 'piece' || mode === 'suggest') && has(sel)) Object.assign(s, { solo: sel, ghost: mode === 'piece' && !!top.ghost });
    else if (moving) Object.assign(s, { lit: sel, handles: mode === 'move' && sel ? how : '' });
    else if (pin && has(pin.key)) Object.assign(s, { lit: pin.key, look: pin.key, around: 0.3, hidden: showPiece(nodes, hidden, pin.key) });
    let slide = false;
    if (newsOn) {
      const of = (...kinds) => Object.fromEntries(changes.filter((c) => kinds.includes(c.kind)).map((c) => [c.key, TINT[c.kind]]));
      s.tint = of('added', 'moved');
      s.tintOld = of('removed', 'moved');
      s.from = Object.fromEntries(changes.filter((c) => c.by).map((c) => [c.key, c.by.map((x) => -x)]));
      if (picked) Object.assign(s, { lit: picked.key, look: picked.key, litOld: picked.kind === 'removed' || shows === 'old', glow: TINT[picked.kind] });
      const id = `${version.id} ${other?.id} ${shows}`;
      slide = shows === 'new' && wasNews.current !== id;
      wasNews.current = id;
    } else wasNews.current = '';
    v.show(s, { slide: slide || undefined });
  }, [ready, robot, old.robot, mode, sel, top?.ghost, how, moving, pull, hidden, clear, newsOn, changes, shows, picked, pin?.id, pin?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const movedYet = useRef(false);
  useLayoutEffect(() => {
    if (!ready || !robot) return;
    if (!movedYet.current && !moving) return;
    movedYet.current = true;
    viewer.current?.setMoves(M.now);
  }, [ready, robot, M.now, moving]);

  // The robot keeps to the room the cards leave it.
  const fitWas = useRef('');
  const kept = useRef({ room: '', width: 0, height: 0, typed: 0, later: 0 }); // as it is without the keyboard
  useEffect(() => () => clearTimeout(kept.current.later), []);
  const fit = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const s = el.getBoundingClientRect();
    if (s.width < 2 || s.height < 2) return;
    const k = kept.current;
    if (typing()) {
      k.typed = Date.now();
      clearTimeout(k.later);
      k.later = setTimeout(() => fitNow.current(), 1100);
    }
    const up = Date.now() - k.typed < 1000;
    if (!up || k.width !== s.width) {
      // (Turned with the keyboard up: the page under it counts.)
      const h = s.height + (up && window.visualViewport ? Math.max(0, window.innerHeight - window.visualViewport.height) : 0);
      const short2 = h < 360 && s.width >= 460;
      const side2 = short2 || s.width >= 900 || (s.width > h * 1.15 && s.width >= (h < 560 ? 560 : 760));
      k.room = [side2 && 'side', short2 && 'short', s.width >= 1000 && 'roomy', !side2 && h < 560 && 'tiny', ((!side2 && h < 430) || (short2 && h < 330)) && 'mini', h < 480 && 'low'].filter(Boolean).join(' ');
      k.width = s.width;
      k.height = h;
    }
    const less = up && k.height - s.height > 100;
    setRoom(`${k.room}${less ? ` typing${s.height < 260 ? ' tight' : ''}` : ''}`);
    const short2 = k.room.includes('short');
    const side2 = k.room.includes('side');
    const box = (x) => (x ? x.getBoundingClientRect() : null);
    const bar = box(topBar.current);
    // (Written beside the robot, it's over the page: bits.jsx Writing.)
    const w = panel.current?.closest('.rb-flow');
    if (w) {
      const vv = window.visualViewport;
      const [t2, h2] = less ? [(vv?.offsetTop || 0) + 8, (vv?.height || window.innerHeight) - 16] : [s.top + (short2 ? 8 : 14), s.height - (short2 ? 16 : 28)];
      for (const [n, x] of [['t', t2], ['h', h2], ['r', window.innerWidth - s.right + (short2 ? 8 : 14)]]) w.style.setProperty(`--rb-${n}`, `${Math.round(x)}px`);
      w.classList.toggle('tight', up && (vv?.height || window.innerHeight) < 300);
    }
    const p = w?.matches('.sq-flow') ? null : box(panel.current);
    const d = box(low.current);
    const pad = { t: bar && bar.height && bar.bottom > s.top + 2 && bar.top < s.bottom ? Math.round(bar.bottom - s.top + 6) : 12, r: 0, b: 12, l: 0 };
    if (p && p.width < s.width * 0.7 && p.right > s.right - 40 && p.height > 0) pad.r = Math.round(s.right - p.left + 6);
    else if (p) pad.b = Math.round(Math.min(s.height * 0.68, s.bottom - p.top + 4));
    if (d?.height && short2) pad.r = Math.max(pad.r, Math.round(s.right - d.left + 6));
    else if (d?.height && d.top - s.top < 30 && !side2) pad.t = Math.round(d.bottom - s.top + 8);
    else if (d?.height) pad.b = Math.max(pad.b, Math.round(Math.min(s.height * 0.5, s.bottom - d.top + 4)));
    el.style.setProperty('--rb-t', `${pad.t}px`);
    const key = JSON.stringify([s.width, s.height, pad, devicePixelRatio]);
    if (!viewer.current || fitWas.current === key) return;
    fitWas.current = key;
    viewer.current.size(Math.round(s.width), Math.round(s.height), pad);
  }, []);
  const fitNow = useRef(fit);
  fitNow.current = fit;
  useLayoutEffect(fit);
  useEffect(() => {
    const ro = new ResizeObserver(fit);
    for (const el of [stage.current, low.current, topBar.current, panel.current]) el && ro.observe(el);
    return () => ro.disconnect();
  }, [fit, mode, ready, side]);

  /* ---------- getting around ---------- */
  // A question: asked once, however often Back is tapped, and a double tap on
  // what opened it or on its answer is one tap (secondTap.js).
  const asking = useRef({});
  const named = useRef(''); // an idea's name that didn't save, to start from
  const once = (id, question) =>
    (asking.current[id] ||= (async () => {
      settle();
      const a = await question();
      settle();
      return a;
    })().finally(() => delete asking.current[id]));
  const endMove = () => {
    session.current += 1;
    named.current = '';
    setM(startMoves());
    setIdea('');
    if (beforeMove.current) setHidden(beforeMove.current);
    beforeMove.current = null;
  };
  const save = () =>
    once('name', async () => {
      const mine = session.current;
      const name = (await promptDialog({ title: 'Name this idea', body: 'Everyone on the team can open it. The real robot doesn’t change.', initial: named.current, placeholder: 'Like: intake lower', okLabel: 'Save', maxLength: 80 }))?.trim();
      const { M: m, hidden: h, version: v } = now.current;
      if (!name || !v || session.current !== mine) return false;
      const was = m.saved;
      named.current = '';
      setM((s) => ({ ...s, saved: m.now }));
      setIdea(name);
      // (Offline it waits on this device and sends later, so this isn't waited for.)
      sendIdea({ versionId: v.id, name, transforms: m.now, hidden: [...h] }, () => {
        // Turned down while you're still at it: not saved, like before.
        if (session.current !== mine || !viewer.current) return false;
        setM((s) => ({ ...s, saved: was }));
        setIdea('');
        named.current = name;
        return true;
      });
      return true;
    });
  const sendIdea = async (what, still) => {
    if ((await api.saveRobotLayout(what)) !== false) return;
    await new Promise((r) => setTimeout(r)); // (once the page has left moving, if it is)
    const here = still?.();
    const id = newId();
    if (!here) keepUnsent({ id, uid: actor.uid, kind: 'idea', at: Date.now(), ...what });
    undoable({
      text: here ? `${what.name} didn’t save. What you moved is still here.` : `${what.name} didn’t save. It’s kept under Saved ideas.`,
      label: 'Try again',
      undo: () => {
        if (here && viewer.current) return save();
        dropUnsent(id);
        sendIdea(what);
      },
    });
  };
  const askMoves = async () => {
    if (!unsaved(now.current.M)) return true;
    const mine = session.current;
    const a = await once('moves', () => confirmDialog({ title: 'Save what you moved?', body: 'You can save it as an idea. The real robot never changes.', okLabel: 'Save it', altLabel: 'Don’t save', altLast: true, cancelLabel: 'Keep moving' }));
    if (a === 'alt' || session.current !== mine) return true;
    return a ? save() : false;
  };
  const askWords = async () => !begun(now.current.form) || once('words', () => confirmDialog({ title: 'Throw this suggestion away?', okLabel: 'Throw it away', cancelLabel: 'Keep writing', danger: true }));
  // Every way from one card to another comes through here.
  const to = async (next) => {
    const s = now.current;
    const inMove = (x) => x.some((c) => c.mode === 'move');
    if (s.stack.some((c) => c.mode === 'suggest') && !next.some((c) => c.mode === 'suggest') && !(await askWords())) return false;
    if (inMove(s.stack) && !inMove(next)) {
      if (!(await askMoves())) return false;
      endMove();
    }
    if (!next.some((c) => c.mode === 'suggest')) setForm(null);
    setPicked(null);
    setStack(next);
    settle();
    return true;
  };
  const go = (card, push = false) => to(push ? [...now.current.stack, card] : [card]);
  const back = () => to(now.current.stack.slice(0, -1));
  const close = () => to(HOME);
  const toggle = (m) => (mode === m ? close() : go({ mode: m }));
  const openPiece = (key, spot, push) => {
    if (!has(key)) return;
    setHidden((h) => showPiece(nodes, h, key));
    go({ mode: 'piece', key, spot }, push);
  };
  const startMoving = async (key = '') => {
    if (now.current.stack.some((c) => c.mode === 'move')) return;
    if (!(await go({ mode: 'move', key }))) return;
    beforeMove.current = now.current.hidden;
    session.current += 1;
    setHow('move');
  };
  const putSel = (key) => setStack((s) => s.map((c) => (c.mode === 'move' ? { ...c, key } : c)).filter((c) => c.mode !== 'pick'));
  const openMark = (m) => (m.ids.length === 1 ? openPin(m.ids[0], mode === 'list') : openPiece(m.key, null, mode === 'list'));
  const openPin = (id, push) => go({ mode: 'pin', id }, push);

  on.current.tap = (hit, xy) => {
    const key = hit?.key;
    // A suggestion's marker under the finger. (The markers let touches through,
    // so turning the robot can start on one.)
    if (showMarks && xy) {
      const near = marks.map((m) => [m, viewer.current.at(m.key, m.point)]).filter(([, a]) => a.on && Math.hypot(a.x - xy[0], a.y - xy[1]) < 22).sort((a, b) => Math.hypot(a[1].x - xy[0], a[1].y - xy[1]) - Math.hypot(b[1].x - xy[0], b[1].y - xy[1]))[0];
      if (near) return openMark(near[0]);
    }
    if (mode === 'suggest' || mode === 'pick' || mode === 'ideas') return;
    if (mode === 'move') return putSel(key || '');
    if (mode === 'piece') return hit ? undefined : back();
    if (mode === 'new') {
      if (!key || !changes) return;
      const c = changes.find((x) => (x.kind === 'removed') === hit.old || x.kind === 'moved' ? isIn((hit.old ? old.robot : robot)?.nodes, key, x.key) : false);
      if (c) pickChange(c);
      return;
    }
    if (key) openPiece(key, { key, point: viewer.current.spotOf(key, hit) }, mode === 'list' || mode === 'pieces' || mode === 'pin');
  };
  const pickChange = (c) => {
    setPicked((p) => (p?.key === c.key && p.kind === c.kind ? null : c));
    if (c.kind === 'removed' && which === 'new') setWhich('old');
    if (c.kind === 'added' && which === 'old') setWhich('new');
    viewer.current?.face(c.key);
  };
  useEscape(back, stack.length > 0);

  // Leaving the page with something that isn't saved.
  const dirty = (moving && unsaved(M)) || begun(form);
  const close1 = useRef(null);
  close1.current = close;
  useEffect(() => {
    if (!dirty) return undefined;
    const stop = guardPage('robot', async (leave) => {
      if (!(await close1.current())) return;
      stop();
      leave();
    });
    const free = holdReload();
    return () => {
      stop();
      free();
    };
  }, [dirty]);

  // Somebody deleted the version you were on: what you moved on it can't go
  // onto another one. What you were writing can.
  const had = useRef(null);
  useEffect(() => {
    const was = had.current;
    if (robot && version) had.current = version;
    if (!was || versions.some((v) => v.id === was.id)) return;
    if (!robot) had.current = null;
    const s = now.current;
    const moved = s.stack.some((c) => c.mode === 'move');
    const words = begun(s.form);
    if (moved) endMove();
    if (!words && (moved || !versions.length)) setStack(HOME);
    if (!moved && !words) return;
    const next = versions[0]?.name;
    alertDialog({
      title: `${was.name} was deleted`,
      body: words
        ? next
          ? `Somebody deleted this version while you were writing. Your suggestion is still here, and goes with ${next} if you send it.`
          : 'Somebody deleted this version while you were writing. There’s no other version to send your suggestion to, so copy your words if you want to keep them.'
        : unsaved(s.M)
          ? 'Somebody deleted this version while you were moving its parts, so what you moved is gone too.'
          : 'Somebody deleted this version while you were moving its parts.',
    });
  }, [versions, robot, version]); // eslint-disable-line react-hooks/exhaustive-deps

  // Another version: what was open for a piece it doesn't have closes.
  const wanted = useRef(null); // an idea to open once its version is up
  useEffect(() => {
    if (!robot) return;
    setStack((s) => (!begun(now.current.form) && s.some((c) => c.key && !robot.nodes.has(c.key)) ? HOME : s));
    setHidden((h) => (h.size ? new Set([...h].filter((k) => robot.nodes.has(k))) : h));
    setClear((h) => (h.size ? new Set([...h].filter((k) => robot.nodes.has(k))) : h));
    const l = wanted.current;
    wanted.current = null;
    if (l && l.versionId === version.id) putIdea(l);
  }, [robot]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickVersion = (id) => {
    if (id === version?.id) return;
    setPicked(null);
    // In What’s new the two swap; anywhere else it's against the one before it.
    if (mode !== 'new' || newsTab !== 'new') setOtherId('');
    else if (id === other?.id) setOtherId(version.id);
    setVersionId(id);
  };
  const putIdea = (l) => {
    const moves = movesOf(l, (k) => robot.nodes.has(k));
    beforeMove.current ||= hidden;
    session.current += 1;
    // (One that didn't save still isn't.)
    setM(l.kind ? { ...startMoves(moves), saved: {} } : startMoves(moves));
    setIdea(l.kind ? '' : l.name);
    named.current = l.kind ? l.name : '';
    if (l.kind) dropUnsent(l.id);
    setHidden(new Set((l.hidden || []).filter((k) => robot.nodes.has(k))));
    setStack([{ mode: 'move', key: '' }]);
  };
  const openIdea = async (l) => {
    if (!(await askMoves())) return;
    settle();
    if (l.versionId === version.id || !versions.some((v) => v.id === l.versionId)) return putIdea(l);
    wanted.current = l;
    session.current += 1;
    setM(startMoves());
    setVersionId(l.versionId);
  };

  // A screen somebody asked for (the tour, a link).
  const asked = useRef(0);
  useEffect(() => {
    if (!ask || !robot || asked.current === ask.n) return;
    asked.current = ask.n;
    if (ask.tab === 'move') startMoving();
    else if (['pieces', 'list', 'new'].includes(ask.tab)) go({ mode: ask.tab });
  }, [ask, robot]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- suggestions ---------- */
  const mine = useMemo(() => data.pins.filter((p) => p.versionId === version?.id), [data.pins, version?.id]);
  const openCount = mine.filter(isOpen).length;
  const marks = useMemo(() => (robot ? markersOf(mine).filter((m) => robot.nodes.has(m.key)) : []), [robot, mine]);
  const showMarks = !lost && (mode === '' || mode === 'list' || mode === 'pieces');
  const markEls = useRef(new Map());
  const behind = useRef(0);
  on.current.frame = () => {
    const v = viewer.current;
    if (!v) return;
    for (const [k, el] of markEls.current) {
      const m = marks.find((x) => x.key === k);
      if (!m) continue;
      const p = v.at(k, m.point);
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      el.style.visibility = p.on ? 'visible' : 'hidden';
    }
    clearTimeout(behind.current);
    if (markEls.current.size) behind.current = setTimeout(() => {
      for (const [k, el] of markEls.current) el.classList.toggle('behind', !!viewer.current?.blocked(k, marks.find((x) => x.key === k)?.point));
    }, 140);
  };
  useEffect(() => () => clearTimeout(behind.current), []);
  useLayoutEffect(() => on.current.frame?.(), [marks, showMarks, ready]);
  // Turn to it.
  useEffect(() => {
    if (ready && pin && has(pin.key)) viewer.current?.face(pin.key, pin.point, Array.isArray(pin.view) ? pin.view : null);
  }, [ready, robot, pin?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const suggest = () => {
    let picture = null;
    try {
      viewer.current.settle();
      picture = viewer.current.picture();
    } catch (e) {
      console.warn('picture', e);
    }
    setShot(picture);
    setForm(emptySuggestion());
    go({ mode: 'suggest', key: top.key, spot: top.spot, view: viewer.current?.angle() }, true);
  };
  // Drawings that are up, and the suggestions that went away before theirs
  // was: 'undo' (Undo can still bring it back) or 'gone'. No file is left that
  // nothing points to.
  const sent = useRef(new Map());
  const left = useRef(new Map());
  const sendDrawing = async (id, blob, url) => {
    setPics((p) => ({ ...p, [id]: { url, blob, state: 'up' } }));
    const put = (state) => setPics((p) => ({ ...p, [id]: { url, blob, state } }));
    const without = () => {
      const a = left.current.get(id);
      if (a === 'gone' && sent.current.has(id)) {
        api.deleteScoutPhoto(sent.current.get(id));
        sent.current.delete(id);
      }
      return !!a;
    };
    try {
      if (!isOnline()) throw new Error('offline');
      if (!sent.current.has(id)) sent.current.set(id, await api.uploadRobotDrawing(blob));
      if (without()) return;
      await api.putRobotDrawing(id, sent.current.get(id));
      sent.current.delete(id);
      put('sent');
    } catch (e) {
      // Somebody else deleted it meanwhile.
      if (e?.code === 'not-found' && !left.current.has(id)) left.current.set(id, 'gone');
      if (without()) return;
      console.warn('drawing', e);
      put('failed');
      undoable({ text: 'The drawing didn’t send. Your words did.', label: 'Try again', undo: () => sendDrawing(id, blob, url) });
    }
  };
  const send = () => {
    const f = form;
    if (!started(f) || !version) return;
    const { key, spot, view } = top;
    const point = spot?.key === key ? spot.point : (has(key) && viewer.current?.spotOf(key)) || [0, 0, 0];
    // (One that didn't send before goes with the version it was about.)
    const vid = versions.some((v) => v.id === top.on) ? top.on : version.id;
    setForm(null);
    now.current.form = null;
    setStack([{ mode: 'list' }]);
    settle();
    sendWords({ id: newId(), uid: actor.uid, kind: 'pin', at: Date.now(), form: f, shot, card: { ...top, on: vid }, versionId: vid, point, view });
  };
  const sendWords = async (it) => {
    const { id, form: f, card, versionId: vid, point, view } = it;
    dropUnsent(id);
    left.current.delete(id);
    // (Offline it waits on this device and sends later, so this isn't waited for.)
    api.createRobotPin({ versionId: vid, key: card.key, point, text: f.text.trim() || DRAWN, taskId: f.taskId, partId: f.partId, ...(view ? { view } : {}), ...statePatch('todo') }, id).then((ok) => {
      if (ok !== false) return;
      left.current.set(id, 'gone');
      keepUnsent(it);
      const here = !!stage.current;
      undoable({
        text: here ? 'Your suggestion didn’t send. It’s still here.' : 'Your suggestion didn’t send. It’s kept on the Robot page, under Suggestions.',
        label: here ? 'Open it' : 'Try again',
        undo: () => (here && stage.current ? openUnsent(it) : sendWords({ ...it, id: newId() }, dropUnsent(id))),
      });
    });
    if (f.lines.length && it.shot) {
      const blob = await photoOf(it.shot, f.lines);
      if (blob && left.current.get(id) !== 'gone') sendDrawing(id, blob, URL.createObjectURL(blob));
    }
  };
  // One that didn't send, as it was.
  const openUnsent = async (it) => {
    if (!(await askWords()) || !(await to([{ mode: 'list' }, it.card]))) return;
    dropUnsent(it.id);
    setShot(it.shot);
    setForm(it.form);
  };
  const urls = useRef(pics);
  urls.current = pics;
  useEffect(() => () => Object.values(urls.current).forEach((p) => URL.revokeObjectURL(p.url)), []);

  const deletePin = async (p) => {
    await back();
    left.current.set(p.id, 'undo');
    const done = api.deleteRobotPin(p.id);
    const drawn = () => p.photo || sent.current.get(p.id);
    undoable({
      text: 'Suggestion deleted',
      undo: () => {
        left.current.delete(p.id);
        api.putBackRobotPin(drawn() ? { ...p, photo: drawn() } : p);
      },
      gone: async () => {
        if ((await done) === false) return left.current.delete(p.id);
        left.current.set(p.id, 'gone');
        const drawing = drawn();
        sent.current.delete(p.id);
        if (drawing?.path) api.deleteScoutPhoto(drawing);
      },
    });
  };
  const taskFor = async (p) => {
    const where = nameOf(p.key);
    const words = wordsOf(p);
    const id = await onMakeTask({ title: (hasWords(p) ? words : `${where}: see the drawing on the Robot page`).slice(0, 120), description: `From a suggestion on the Robot page.\nPiece: ${where}\nVersion: ${versions.find((v) => v.id === p.versionId)?.name || ''}${words.length > 120 ? `\n\n${words}` : ''}` });
    if (id) api.updateRobotPin(p.id, { taskId: id });
  };
  const deleteVersion = async (v) => {
    const pins = data.pins.filter((p) => p.versionId === v.id);
    const layouts = data.layouts.filter((l) => l.versionId === v.id);
    const with_ = [pins.length && countWords(pins.length, 'suggestion'), layouts.length && countWords(layouts.length, 'saved idea')].filter(Boolean).join(' and ');
    if (!(await once('delete', () => confirmDialog({ title: `Delete ${v.name}?`, body: `${with_ ? `Its ${with_} go too. ` : ''}This can’t be undone.`, okLabel: 'Delete', danger: true })))) return;
    if ((await api.deleteRobotVersion(v, pins, layouts)) === false) return;
    engine?.forgetFile(v.id);
    for (const p of pins) if (p.photo?.path) api.deleteScoutPhoto(p.photo);
  };
  const deleteIdea = (l) => {
    settle();
    if (l.kind) {
      dropUnsent(l.id);
      return undoable({ text: `${l.name} deleted`, undo: () => keepUnsent(l) });
    }
    api.deleteRobotLayout(l.id);
    undoable({ text: `${l.name} deleted`, undo: () => api.putBackRobotLayout(l) });
  };

  /* ---------- hiding ---------- */
  const flip = (set, key) => set((s) => {
    const n = new Set(s);
    if (!n.delete(key)) n.add(key);
    return n;
  });
  const hide = (key, yes) => setHidden((h) => (yes ? new Set([...h, key]) : showPiece(nodes, h, key)));
  const showAll = () => (setHidden(NONE), setClear(NONE));
  const away = hidden.size + clear.size;

  /* ---------- the page ---------- */
  const newest = versions[0]?.id === version?.id;
  const chips = [
    version && ['new', versions.length > 1 ? 'What’s new' : 'Versions', newest ? dateOf(version.at, true) : 'Older version', 'robot-new'],
    version && ['pieces', 'Pieces', '', 'robot-pieces'],
    version && ['list', 'Suggestions', '', 'robot-suggestions'],
  ].filter(Boolean);
  const frame = { onClose: close, onBack: stack.length > 1 ? back : null, box: (el) => (panel.current = el) };
  const quick = robot && !lost; // there's something to turn
  const pinVersion = pin && versions.find((v) => v.id === pin.versionId);
  const selName = sel ? nameOf(sel) : '';
  const piecePins = mode === 'piece' ? mine.filter((p) => p.key === sel) : [];
  const upName = mode === 'piece' && nodes?.get(sel)?.parent;
  const showDock = quick && (mode === '' || (room.includes('roomy') && !short && (mode === 'pieces' || mode === 'list')));
  const showViews = quick && mode !== 'piece' && mode !== 'suggest' && (mode === '' || (!short && !tiny && (mode === 'move' || side)));
  const error = engineError || main.error;
  const tab = (m) => mode === m || stack[0]?.mode === m;

  const sendBtn = (
    <button type="button" className="rb-btn main" disabled={!started(form) || !version} onClick={send}>
      Send it
    </button>
  );

  // The button that had the keyboard went away: go on from the card that's
  // open, or the robot, not from the top of the app.
  const focused = useRef(null);
  useEffect(() => {
    const el = focused.current;
    if (!el || el.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
    focused.current = null;
    (panel.current || stage.current?.querySelector('.rb-canvas') || topBar.current?.querySelector('button'))?.focus({ preventScroll: true });
  });

  const nudge = (way) => {
    const v = viewer.current;
    if (!v) return;
    const by = waysOf(...v.angle())[how][way];
    v.nudge(sel, { [how]: by.map((x) => x * (how === 'move' ? 0.5 : 15)) });
  };
  // A suggestion is written beside the robot, or over everything where that
  // would leave no room for the words.
  const beside = side && !room.includes('low');

  return (
    <main onFocus={(e) => (focused.current = e.target)} className={`content rb${room ? ` ${room}` : ''}${mode ? ` is-${mode}` : ''}${phone ? ' phone' : ''}`}>
      {stack.map((c, i) => (c.mode === 'suggest' ? null : <Step key={`${i} ${c.mode}`} onBack={back} />))}
      <div className="rb-top" ref={topBar}>
        <PageTitle>Robot</PageTitle>
        <div className="rb-tabs">
          {chips.map(([id, text, sub, tour]) => (
            <button key={id} type="button" className={`rb-tab${tab(id) ? ' on' : ''}`} aria-pressed={tab(id)} disabled={!robot && id !== 'new'} data-tour={tour} onClick={() => toggle(id)}>
              <span>
                {text}
                {sub && <small>{sub}</small>}
              </span>
              {id === 'list' && openCount > 0 && <i aria-label={`${openCount} open`}>{openCount}</i>}
            </button>
          ))}
        </div>
      </div>
      <div className="rb-stage" ref={stage}>
        <div className="rb-3d" ref={host} data-tour="robot-view" />
        {showMarks && quick && (
          <div className="rb-marks">
            {marks.map((m) => (
              <button
                key={m.key}
                type="button"
                className="rb-mark"
                style={{ visibility: 'hidden' }}
                ref={(el) => (el ? markEls.current.set(m.key, el) : markEls.current.delete(m.key))}
                aria-label={`${countWords(m.ids.length, 'suggestion')} on the ${nameOf(m.key)}`}
                onClick={() => openMark(m)}
              >
                <span>{m.ids.length}</span>
              </button>
            ))}
          </div>
        )}
        {quick && away > 0 && (mode === '' || mode === 'move') && (
          <button type="button" className="rb-tab rb-showall" onClick={showAll}>
            Show all pieces
          </button>
        )}
        {newsOn && shows === 'both' && (
          <>
            <p className="rb-which l">{other.name}</p>
            <p className="rb-which r">{version.name}</p>
          </>
        )}
        {quick && (showDock || showViews) && (
          <div className="rb-low" ref={low}>
            {showViews && (
              <div className="rb-views" role="group" aria-label="Turn the robot">
                {[
                  ['home', 'Reset'],
                  ['front', 'Front'],
                  ['side', 'Side'],
                  ['top', 'Top'],
                ].map(([id, text]) => (
                  <button key={id} type="button" onClick={() => viewer.current?.view(id)}>
                    {text}
                  </button>
                ))}
              </div>
            )}
            {showDock && (
              <div className="rb-dock">
                <label className="rb-pull" data-tour="robot-pull">
                  <span>Pull apart</span>
                  <input type="range" min="0" max="100" value={pull} style={{ '--at': `${pull}%` }} onChange={(e) => setPull(Number(e.target.value))} />
                </label>
                <button type="button" className="rb-btn main" data-tour="robot-move" onClick={() => startMoving()}>
                  <Icon name="move" size={20} /> Move parts around
                </button>
              </div>
            )}
          </div>
        )}

        {/* ---------- nothing to show yet ---------- */}
        {!version && sure && (
          <div className="rb-msg">
            <Icon name="robot" size={44} />
            <h2>No robot yet</h2>
            <p>Add the robot’s file from Onshape, and everyone can turn it, take it apart and suggest changes.</p>
            <button type="button" className="rb-btn main" onClick={() => setAdding(true)}>
              Add the robot
            </button>
          </div>
        )}
        {version && !robot && !error && can && <Loading progress={main.progress} name={version.name} />}
        {version && !can && (
          <div className="rb-msg" role="alert">
            <h2>This device can’t show 3D right now</h2>
            <p>Close some other tabs and reload, or open the Robot page on another device.</p>
            <button type="button" className="rb-btn main" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        )}
        {error && !robot && <Trouble error={error} isManager={isManager} onRetry={engineError ? retryEngine : main.retry} onVersions={versions.length > 1 ? () => (setNewsTab('versions'), go({ mode: 'new' })) : null} />}
        {robot && lost === 'gone' && (
          <div className="rb-msg over" role="alert">
            <h2>The picture stopped</h2>
            <p>Your device needed the memory for something else. Nothing you did is lost.</p>
            <button type="button" className="rb-btn main" onClick={() => setAgain((n) => n + 1)}>
              Show it again
            </button>
          </div>
        )}

        {/* ---------- the cards ---------- */}
        {mode === 'piece' && robot && (
          <Panel
            {...frame}
            label={selName}
            close="Put it back"
            sub={
              upName ? (
                <button type="button" className="rb-up" onClick={() => setStack((s) => [...s.slice(0, -1), { mode: 'piece', key: upName }])}>
                  Part of {nameOf(upName)}
                </button>
              ) : nodes.get(sel)?.kids.length ? (
                <p>{countWords(nodes.get(sel).kids.length, 'piece')} inside</p>
              ) : null
            }
          >
            <div className="rb-big">
              <button type="button" className="rb-btn main" onClick={suggest}>
                Suggest a change
              </button>
              <button type="button" className="rb-btn" onClick={() => startMoving(sel)}>
                Move it
              </button>
            </div>
            <div className="rb-tiles">
              <Tile icon="target" on={!!top.ghost} onClick={() => setStack((s) => [...s.slice(0, -1), { ...top, ghost: !top.ghost }])}>
                Where it goes
              </Tile>
              <Tile icon="eye" on={clear.has(sel)} onClick={() => (flip(setClear, sel), !clear.has(sel) && close())}>
                See through
              </Tile>
              <Tile icon="eyeOff" onClick={() => (hide(sel, true), close())}>
                Hide it
              </Tile>
              <Tile icon="search" onClick={() => (setHidden(onlyThis(nodes, sel)), close())}>
                Only this one
              </Tile>
            </div>
            {piecePins.map((p) => (
              <PinRow key={p.id} pin={p} name={linksOf(p, tasks, parts) || 'Suggestion'} rename={rename} pic={pics[p.id]?.url} onOpen={(id) => openPin(id, true)} />
            ))}
          </Panel>
        )}
        {(mode === 'pieces' || mode === 'pick') && robot && (
          <Pieces
            {...frame}
            title={mode === 'pick' ? 'Pick a part to move' : 'Pieces'}
            robot={robot}
            hidden={hidden}
            clear={clear}
            search={search}
            setSearch={setSearch}
            open={openGroups}
            setOpen={setOpenGroups}
            onPick={(key) => (mode === 'pick' ? (setHidden((h) => showPiece(nodes, h, key)), putSel(key)) : openPiece(key, null, true))}
            onHide={hide}
            onShowAll={showAll}
            away={away}
            {...(mode === 'pick' ? { onClose: back } : {})}
          />
        )}
        {mode === 'new' && version && (
          <News
            {...frame}
            tab={newsTab}
            setTab={(t) => (setNewsTab(t), setPicked(null))}
            versions={versions}
            version={version}
            other={other}
            onVersion={pickVersion}
            onOther={(id) => (setPicked(null), setOtherId(id))}
            changes={changes}
            error={old.error}
            onRetry={old.retry}
            which={which === 'both' && !side ? 'new' : which}
            setWhich={(w) => {
              setWhich(w);
              if (picked && w === (picked.kind === 'removed' ? 'new' : picked.kind === 'added' ? 'old' : '')) setPicked(null);
            }}
            wide={side}
            picked={picked && `${picked.kind} ${picked.key}`}
            onPick={pickChange}
            isManager={isManager}
            onAdd={() => setAdding(true)}
            onDelete={deleteVersion}
            rename={rename}
          />
        )}
        {mode === 'list' && version && (
          <Suggestions {...frame} unsent={unsent.filter((x) => x.kind === 'pin')} onUnsent={openUnsent} pins={data.pins} version={version} versions={versions} nameOf={(p) => nameOf(p.key)} rename={rename} pics={pics} onOpen={(id) => openPin(id, true)} onPieces={() => go({ mode: 'pieces' }, true)} />
        )}
        {pin && version && (
          <OneSuggestion
            {...frame}
            key={pin.id}
            pin={pin}
            name={nameOf(pin.key)}
            here={pin.versionId === version.id && has(pin.key)}
            missing={pin.versionId === version.id && !!robot && !has(pin.key)}
            versionName={pinVersion && pinVersion.id !== version.id ? pinVersion.name : ''}
            onVersion={() => pickVersion(pin.versionId)}
            task={tasks.find((t) => t.id === pin.taskId)}
            part={parts.find((p) => p.id === pin.partId)}
            tasks={tasks}
            parts={parts}
            onTask={onOpenTask}
            onPart={onOpenPart}
            onState={(s) => api.updateRobotPin(pin.id, statePatch(s))}
            onMakeTask={() => taskFor(pin)}
            onLink={(patch) => api.updateRobotPin(pin.id, patch)}
            canDelete={pin.byUid === actor.uid || isManager}
            onDelete={() => deletePin(pin)}
            onPiece={() => openPiece(pin.key, { key: pin.key, point: pin.point }, true)}
            rename={rename}
            pic={pics[pin.id]}
            onPhoto={setPhoto}
            onResend={() => sendDrawing(pin.id, pics[pin.id].blob, pics[pin.id].url)}
          />
        )}
        {mode === 'pin' && !pin && (
          <Panel {...frame} label="Suggestion">
            <p className="rb-none">Somebody deleted this one.</p>
          </Panel>
        )}
        {mode === 'move' && robot && (
          <MoveParts
            {...frame}
            name={selName}
            moved={!!own(M.now, sel)}
            small={tiny || short}
            mini={room.includes('mini')}
            M={M}
            how={how}
            setHow={setHow}
            onNudge={nudge}
            onBackOne={() => setM((m) => movePart(m, sel, null))}
            onUndo={() => setM(undoMove)}
            onAllBack={() => setM(putAllBack)}
            onSave={save}
            onIdeas={() => go({ mode: 'ideas' }, true)}
            ideas={data.layouts.length + unsent.filter((x) => x.kind === 'idea').length}
            onList={() => go({ mode: 'pick' }, true)}
            idea={idea}
          />
        )}
        {mode === 'ideas' && version && <Ideas {...frame} onClose={back} layouts={[...unsent.filter((x) => x.kind === 'idea'), ...data.layouts]} version={version} versions={versions} actor={actor} rename={rename} onOpen={openIdea} onDelete={deleteIdea} />}
      </div>

      {mode === 'suggest' && form && (
        <Writing beside={beside} box={frame.box} label="Suggest a change" sub={selName} onClose={back} foot={sendBtn}>
          <SuggestForm picture={shot} form={form} setForm={setForm} tasks={tasks} parts={parts} />
        </Writing>
      )}
      {adding && (
        <Upload
          first={!versions.length}
          load={loadViewer}
          onClose={(added) => {
            setAdding(false);
            if (added === true) (setVersionId(''), setOtherId(''));
          }}
          onUpload={api.uploadRobotVersion}
        />
      )}
      {photo && <PhotoViewer photos={[photo]} index={0} onIndex={() => {}} onClose={() => setPhoto(null)} />}
    </main>
  );
}

const linksOf = (p, tasks, parts) => [tasks.find((t) => t.id === p.taskId)?.title, parts.find((x) => x.id === p.partId)?.name].filter(Boolean).join(', ');

function Loading({ progress, name }) {
  const down = progress?.step === 'download';
  const pct = down ? (progress.total ? Math.min(99, Math.round((progress.got / progress.total) * 100)) : null) : progress ? Math.round(progress.part * 100) : null;
  return (
    <div className="rb-msg" role="status">
      <h2>{down ? 'Getting the robot' : 'Opening the robot'}</h2>
      <p>{down && progress.total ? `${sizeWords(progress.got)} of ${sizeWords(progress.total)}` : name}</p>
      <div className={`rb-bar${pct === null ? ' wait' : ''}`} role="progressbar" aria-label="Opening the robot" aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${pct ?? 30}%` }} />
      </div>
    </div>
  );
}
