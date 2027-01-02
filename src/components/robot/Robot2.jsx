// The Robot page (4.0). One picture of the robot fills it; everything else is
// a button on its edge or a card beside it. The old page is ../RobotView.jsx,
// for people without 4.0, and both use the same robotVersions, robotPins and
// robotLayouts. The 3D part (robot/viewer.js) loads when there's a robot to show.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { PageTitle } from '../shell/ConnectionPill.jsx';
import PhotoViewer from '../PhotoViewer.jsx';
import { confirmDialog, promptDialog } from '../Dialogs.jsx';
import { reducedMotion, useEscape } from '../../util.js';
import { useSure } from '../../data/heard.js';
import { isOnline } from '../../connection.js';
import { guardPage } from '../../leaveGuard.js';
import { undoable } from '../../undo.js';
import { useBack } from '../scout/backSteps.js';
import { Flow, Head } from '../scout/pieces.jsx';
import '../scout/scout4.css';
import { changesOf, countWords, isOpen, markersOf, movePart, movesOf, onlyThis, putAllBack, savedMoves, showPiece, sizeWords, startMoves, statePatch, undoMove, unsaved } from '../../robot/robotLogic.js';
import { Panel, Tile, dateOf } from './bits.jsx';
import { Ideas, MoveParts, News, OneSuggestion, PinRow, Pieces, Suggestions, wordsOf } from './panels.jsx';
import { SuggestForm, emptySuggestion, photoOf, started } from './Suggest.jsx';
import { Upload } from './Upload.jsx';
import { loadViewer, useEngine, useRobotFile } from './load.js';
import './robot4.css';

export { loadViewer };

const TINT = { added: '#1faa59', moved: '#f59a0b', removed: '#e5484d' };
const HOME = [];
const NONE = new Set();

// One step for the phone's own back, for each card that's open.
function Step({ onBack }) {
  useBack(onBack);
  return null;
}

export default function Robot2({ robot: data, tasks, parts, actor, rename, api, phone, ask, onOpenTask, onOpenPart, onMakeTask }) {
  const sure = useSure(['?Robot']);
  const isManager = !!actor.admin;
  const versions = useMemo(() => [...data.versions].sort((a, b) => (b.at || 0) - (a.at || 0)), [data.versions]);
  const [versionId, setVersionId] = useState('');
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
  const now = useRef({});
  now.current = { stack, M, form };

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
  const [room, setRoom] = useState('');
  const side = room.includes('side');
  const short = room.includes('short');
  const main = useRobotFile(can ? engine : null, version, () => viewer.current?.setRobot(null));
  const old = useRobotFile(can && main.robot && within('new') && newsTab === 'new' ? engine : null, other, () => viewer.current?.setOther(null));
  const robot = main.robot;
  const nodes = robot?.nodes;
  const has = (k) => !!nodes?.has(k);
  const nameOf = (key) => nodes?.get(key)?.name || (key || '').split('/').pop().replace(/\s*<\d+>|#\d+$/g, '') || 'The robot';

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
      v.dispose();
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
    if (robot && version) setVersionId(version.id);
  }, [robot, version]);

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
    const glow = getComputedStyle(stage.current).getPropertyValue('--rb-glow').trim() || '#3b82f6';
    const s = { glow, which: shows, hidden, clear, explode: moving || pin ? 0 : pull / 100 };
    if (mode === 'piece' || mode === 'suggest') Object.assign(s, { solo: sel, ghost: mode === 'piece' && !!top.ghost });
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
    if (!movedYet.current && !Object.keys(M.now).length) return;
    movedYet.current = true;
    viewer.current?.setMoves(M.now);
  }, [ready, robot, M.now]);

  // The robot keeps to the room the cards leave it.
  const fitWas = useRef('');
  const fit = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const s = el.getBoundingClientRect();
    if (s.width < 2 || s.height < 2) return;
    const short2 = s.height < 360 && s.width >= 460;
    const side2 = short2 || s.width >= 900 || (s.width > s.height * 1.15 && s.width >= (s.height < 560 ? 560 : 760));
    setRoom([side2 && 'side', short2 && 'short', s.width >= 1000 && 'roomy'].filter(Boolean).join(' '));
    const box = (x) => (x ? x.getBoundingClientRect() : null);
    const bar = box(topBar.current);
    const p = box(panel.current);
    const d = box(low.current);
    const pad = { t: bar && bar.height && bar.bottom > s.top + 2 && bar.top < s.bottom ? Math.round(bar.bottom - s.top + 6) : 12, r: 0, b: 12, l: 0 };
    if (p && p.width < s.width * 0.7 && p.right > s.right - 40 && p.height > 0) pad.r = Math.round(s.right - p.left + 6);
    else if (p) pad.b = Math.round(Math.min(s.height * 0.68, s.bottom - p.top + 4));
    if (d?.height && short2) pad.r = Math.max(pad.r, Math.round(s.right - d.left + 6));
    else if (d?.height && d.top - s.top < 30 && !side2) pad.t = Math.round(d.bottom - s.top + 8);
    else if (d?.height) pad.b = Math.max(pad.b, Math.round(Math.min(s.height * 0.5, s.bottom - d.top + 4)));
    const key = JSON.stringify([s.width, s.height, pad, devicePixelRatio]);
    if (!viewer.current || fitWas.current === key) return;
    fitWas.current = key;
    viewer.current.size(Math.round(s.width), Math.round(s.height), pad);
  }, []);
  useLayoutEffect(fit);
  useEffect(() => {
    const ro = new ResizeObserver(fit);
    for (const el of [stage.current, low.current, topBar.current, panel.current]) el && ro.observe(el);
    return () => ro.disconnect();
  }, [fit, mode, ready, side]);

  /* ---------- getting around ---------- */
  const endMove = () => {
    setM(startMoves());
    setIdea('');
    if (beforeMove.current) setHidden(beforeMove.current);
    beforeMove.current = null;
  };
  const save = async () => {
    const name = await promptDialog({ title: 'Name this idea', body: 'Everyone on the team can open it. The real robot doesn’t change.', initial: '', placeholder: 'Like: intake lower', okLabel: 'Save', maxLength: 80 });
    if (!name?.trim() || !version) return false;
    const m = now.current.M;
    api.saveRobotLayout({ versionId: version.id, name: name.trim(), transforms: m.now, hidden: [...hidden] });
    setM(savedMoves);
    setIdea(name.trim());
    return true;
  };
  const askMoves = async () => {
    if (!unsaved(now.current.M)) return true;
    const a = await confirmDialog({ title: 'Save what you moved?', body: 'You can save it as an idea. The real robot never changes.', okLabel: 'Save it', altLabel: 'Don’t save', cancelLabel: 'Keep moving' });
    if (a === 'alt') return true;
    return a ? save() : false;
  };
  // Every way from one card to another comes through here.
  const to = async (next) => {
    const s = now.current;
    const inMove = (x) => x.some((c) => c.mode === 'move');
    if (s.stack[s.stack.length - 1]?.mode === 'suggest' && !next.some((c) => c.mode === 'suggest') && started(s.form)) {
      if (!(await confirmDialog({ title: 'Throw this suggestion away?', okLabel: 'Throw it away', cancelLabel: 'Keep writing', danger: true }))) return false;
    }
    if (inMove(s.stack) && !inMove(next)) {
      if (!(await askMoves())) return false;
      endMove();
    }
    if (!next.some((c) => c.mode === 'suggest')) setForm(null);
    setPicked(null);
    setStack(next);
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
    beforeMove.current = hidden;
    setHow('move');
    setM(startMoves());
    await go({ mode: 'move', key });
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
      const c = changes.find((x) => (x.kind === 'removed') === hit.old || x.kind === 'moved' ? key === x.key || key.startsWith(`${x.key}/`) : false);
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
  const dirty = moving && unsaved(M);
  useEffect(() => {
    if (!dirty) return undefined;
    const stop = guardPage('robot', async (leave) => {
      if (!(await askMoves())) return;
      endMove();
      setStack(HOME);
      stop();
      leave();
    });
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      stop();
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  // Another version: what was open for a piece it doesn't have closes.
  const wanted = useRef(null); // an idea to open once its version is up
  useEffect(() => {
    if (!robot) return;
    setStack((s) => (s.some((c) => c.key && !robot.nodes.has(c.key)) ? HOME : s));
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
    setM(startMoves(moves));
    setIdea(l.name);
    setHidden(new Set((l.hidden || []).filter((k) => robot.nodes.has(k))));
    setStack([{ mode: 'move', key: '' }]);
  };
  const openIdea = async (l) => {
    if (!(await askMoves())) return;
    if (l.versionId === version.id || !versions.some((v) => v.id === l.versionId)) return putIdea(l);
    wanted.current = l;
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

  const [shot, setShot] = useState(null);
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
  const sendDrawing = async (id, blob, url) => {
    setPics((p) => ({ ...p, [id]: { url, blob, state: 'up' } }));
    const put = (state) => setPics((p) => ({ ...p, [id]: { url, blob, state } }));
    try {
      if (!isOnline()) throw new Error('offline');
      await api.sendRobotDrawing(id, blob);
      put('sent');
    } catch (e) {
      console.warn('drawing', e);
      put('failed');
      undoable({ text: 'The drawing didn’t send. Your words did.', label: 'Try again', undo: () => sendDrawing(id, blob, url) });
    }
  };
  const send = async () => {
    const f = form;
    const { key, spot, view } = top;
    const id = `rb${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const point = spot?.key === key ? spot.point : viewer.current?.spotOf(key) || [0, 0, 0];
    // (Offline it waits on this device and sends later, so this isn't waited for.)
    api.createRobotPin({ versionId: version.id, key, point, text: f.text.trim(), taskId: f.taskId, partId: f.partId, ...(view ? { view } : {}), ...statePatch('todo') }, id);
    setForm(null);
    now.current.form = null;
    setStack([{ mode: 'list' }]);
    if (f.lines.length && shot) {
      const blob = await photoOf(shot, f.lines);
      if (blob) sendDrawing(id, blob, URL.createObjectURL(blob));
    }
  };
  const urls = useRef(pics);
  urls.current = pics;
  useEffect(() => () => Object.values(urls.current).forEach((p) => URL.revokeObjectURL(p.url)), []);

  const deletePin = async (p) => {
    await back();
    api.deleteRobotPin(p.id);
    undoable({ text: 'Suggestion deleted', undo: () => api.putBackRobotPin(p), gone: () => p.photo?.path && api.deleteScoutPhoto(p.photo) });
  };
  const taskFor = async (p) => {
    const where = nameOf(p.key);
    const words = wordsOf(p);
    const id = await onMakeTask({ title: (p.text ? words : `${where}: see the drawing on the Robot page`).slice(0, 120), description: `From a suggestion on the Robot page.\nPiece: ${where}\nVersion: ${versions.find((v) => v.id === p.versionId)?.name || ''}${words.length > 120 ? `\n\n${words}` : ''}` });
    if (id) api.updateRobotPin(p.id, { taskId: id });
  };
  const deleteVersion = async (v) => {
    const pins = data.pins.filter((p) => p.versionId === v.id);
    const layouts = data.layouts.filter((l) => l.versionId === v.id);
    const with_ = [pins.length && countWords(pins.length, 'suggestion'), layouts.length && countWords(layouts.length, 'saved idea')].filter(Boolean).join(' and ');
    if (!(await confirmDialog({ title: `Delete ${v.name}?`, body: `${with_ ? `Its ${with_} go too. ` : ''}This can’t be undone.`, okLabel: 'Delete', danger: true }))) return;
    await api.deleteRobotVersion(v, pins, layouts);
    engine?.forgetFile(v.id);
    for (const p of pins) if (p.photo?.path) api.deleteScoutPhoto(p.photo);
  };
  const deleteIdea = (l) => {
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
  const showViews = quick && mode !== 'piece' && mode !== 'suggest' && (mode === '' || (!short && (mode === 'move' || side)));
  const error = engineError || main.error;
  const tab = (m) => mode === m || stack[0]?.mode === m;

  const suggestBody = form && <SuggestForm picture={shot} form={form} setForm={setForm} tasks={tasks} parts={parts} />;
  const sendBtn = (
    <button type="button" className="rb-btn main" disabled={!started(form)} onClick={send}>
      Send it
    </button>
  );

  return (
    <main className={`content rb${room ? ` ${room}` : ''}${mode ? ` is-${mode}` : ''}${phone ? ' phone' : ''}`}>
      {stack.map((c, i) => (c.mode === 'suggest' && !side ? null : <Step key={`${i} ${c.mode}`} onBack={back} />))}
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
        {mode === 'suggest' && side && (
          <Panel {...frame} label="Suggest a change" className="tall" close="Cancel" sub={<p>{selName}</p>} onClose={back} onBack={null} foot={sendBtn}>
            {suggestBody}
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
        {mode === 'list' && (
          <Suggestions {...frame} pins={data.pins} version={version} versions={versions} nameOf={(p) => nameOf(p.key)} rename={rename} pics={pics} onOpen={(id) => openPin(id, true)} onPieces={() => go({ mode: 'pieces' }, true)} />
        )}
        {pin && (
          <OneSuggestion
            {...frame}
            key={pin.id}
            pin={pin}
            name={nameOf(pin.key)}
            here={pin.versionId === version.id && has(pin.key)}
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
            moved={!!M.now[sel]}
            M={M}
            how={how}
            setHow={setHow}
            onNudge={(by) => viewer.current?.nudge(sel, by)}
            onBackOne={() => setM((m) => movePart(m, sel, null))}
            onUndo={() => setM(undoMove)}
            onAllBack={() => setM(putAllBack)}
            onSave={save}
            onIdeas={() => go({ mode: 'ideas' }, true)}
            ideas={data.layouts.length}
            onList={() => go({ mode: 'pick' }, true)}
            idea={idea}
          />
        )}
        {mode === 'ideas' && <Ideas {...frame} onClose={back} layouts={data.layouts} version={version} versions={versions} actor={actor} rename={rename} onOpen={openIdea} onDelete={deleteIdea} />}
      </div>

      {mode === 'suggest' && !side && form && (
        <Flow label="Suggest a change" className="rb-flow" onClose={back} head={<Head title="Suggest a change" sub={selName} onBack={back} />} foot={sendBtn}>
          {suggestBody}
        </Flow>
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

function Trouble({ error, isManager, onRetry, onVersions }) {
  const code = error.code;
  const [title, body] = {
    offline: ['You’re offline', 'This version isn’t on this device yet. It opens once you’re connected.'],
    'cut-off': ['The connection dropped', 'The robot was still coming in.'],
    gone: ['The file is missing', 'This version’s file isn’t there anymore.'],
    unreadable: ['This file couldn’t be opened', 'It may have been saved wrong. Export it again from Onshape as GLTF and add it as a new version.'],
    page: ['This didn’t load', 'The connection dropped while it was coming in.'],
    'download-blocked': ['The robot couldn’t download', isManager ? 'If your Wi-Fi is working, the robot’s storage needs a setting that’s turned on once. The steps are below.' : 'Check your Wi-Fi and try again. If it keeps happening, tell team management.'],
  }[code] || ['The robot couldn’t download', 'Check your connection and try again.'];
  return (
    <div className="rb-msg" role="alert">
      <h2>{title}</h2>
      <p>{body}</p>
      <div className="rb-acts">
        <button type="button" className="rb-btn main" onClick={onRetry}>
          Try again
        </button>
        {onVersions && (
          <button type="button" className="rb-btn" onClick={onVersions}>
            Pick another version
          </button>
        )}
      </div>
      {code === 'download-blocked' && isManager && (
        <details className="rb-steps-box">
          <summary>How to turn it on</summary>
          <p>Open console.cloud.google.com, pick the ftc-32313-tasks project, tap the Cloud Shell button (top right, the &gt;_ icon), then paste these two lines:</p>
          <pre className="code">
            {`echo '[{"origin":["https://ashermosseri.github.io","https://harrytrotters.vercel.app"],"method":["GET"],"maxAgeSeconds":3600}]' > cors.json
gcloud storage buckets update gs://ftc-32313-tasks.firebasestorage.app --cors-file=cors.json`}
          </pre>
          <p>Then reload this page.</p>
        </details>
      )}
    </div>
  );
}
