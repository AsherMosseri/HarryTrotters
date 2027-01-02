// The Robot page's rules (4.0): suggestions and their states, pins and ideas
// saved by the old page, moving parts with undo, what changed between two
// versions, the list of pieces, and reading a file. node scripts/test-robot.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CHANGE_WORDS, DRAWN, changesOf, hasWords, hiddenIn, isIn, isOpen, markersOf, movePart, movedCount, movedWords, movesOf, onlyThis, pieceRows, putAllBack, savedMoves, showPiece, sizeWords, sortPins, startMoves, stateLabel, stateOf, statePatch, STATES, undoMove, unsaved, waysOf } from '../src/robot/robotLogic.js';
import { analyzeModel, diffModels } from '../src/robot/model.js';
import { buildSampleRobot } from '../src/robot/sampleRobot.js';
import { checkFile, openRobot, readRobot } from '../src/robot/bigModel.js';
import { bigRobot, smallRobot } from './robot-model.mjs';
import { backSteps } from '../src/components/scout/backSteps.js';
import { guardPage, guarded, heldBack, holdReload } from '../src/leaveGuard.js';

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n  ${e.message}`);
  }
}

/* ---------- suggestions ---------- */
await test('an old pin is To do, or Done', () => {
  assert.equal(stateOf({ resolved: false }), 'todo');
  assert.equal(stateOf({}), 'todo');
  assert.equal(stateOf({ resolved: true }), 'done');
});
await test('every state comes back as it was saved, and Done and Not doing are resolved', () => {
  for (const [id] of STATES) {
    assert.equal(stateOf(statePatch(id)), id);
    assert.equal(statePatch(id).resolved, id === 'done' || id === 'not');
    assert.equal(isOpen(statePatch(id)), id === 'todo' || id === 'doing');
  }
  assert.deepEqual(STATES.map(([id]) => stateLabel(id)), ['To do', 'Doing', 'Done', 'Not doing']);
});
await test('a pin changed on the old page wins', () => {
  assert.equal(stateOf({ ...statePatch('doing'), resolved: true }), 'done'); // resolved there
  assert.equal(stateOf({ ...statePatch('done'), resolved: false }), 'todo'); // opened again there
  assert.equal(stateOf({ ...statePatch('not'), resolved: false }), 'todo');
});
await test('the list: being done, then to do, then the rest, newest first', () => {
  const pins = [{ id: 'a', at: 1 }, { id: 'b', at: 9, resolved: true }, { id: 'c', at: 2, state: 'doing' }, { id: 'd', at: 5 }];
  assert.deepEqual(sortPins(pins).map((p) => p.id), ['c', 'd', 'a', 'b']);
  assert.equal(pins[0].id, 'a');
});
await test('one marker for each piece with something open', () => {
  const m = markersOf([{ id: '1', key: 'A', point: [1, 2, 3] }, { id: '2', key: 'A' }, { id: '3', key: 'B', resolved: true }]);
  assert.deepEqual(m, [{ key: 'A', point: [1, 2, 3], ids: ['1', '2'] }]);
});

/* ---------- moving parts ---------- */
const at = (x) => ({ p: [x, 0, 0], q: [0, 0, 0, 1] });
await test('move, undo, put one back, put all back', () => {
  let s = startMoves();
  s = movePart(s, 'A', at(1));
  s = movePart(s, 'A', at(2));
  s = movePart(s, 'B', at(3));
  assert.equal(movedCount(s), 2);
  s = undoMove(s);
  assert.deepEqual(s.now, { A: at(2) });
  s = movePart(s, 'A', null);
  assert.deepEqual(s.now, {});
  assert.equal(movePart(s, 'A', null), s);
  s = undoMove(s);
  assert.deepEqual(s.now, { A: at(2) });
  s = putAllBack(s);
  assert.equal(movedCount(s), 0);
  s = undoMove(undoMove(undoMove(s)));
  assert.deepEqual(s.now, {});
  assert.equal(undoMove(s), s);
  assert.equal(putAllBack(s), s);
});
await test('unsaved: only when it differs from what was saved', () => {
  let s = startMoves({ A: at(1) });
  assert.equal(unsaved(s), false);
  s = movePart(s, 'A', at(1.5));
  assert.equal(unsaved(s), true);
  assert.equal(unsaved(movePart(s, 'A', at(1))), false);
  assert.equal(unsaved(savedMoves(s)), false);
  assert.equal(unsaved(putAllBack(startMoves({ A: at(1) }))), false); // no moves, nothing to save
  assert.equal(unsaved(movePart(startMoves({ A: at(1), B: at(2) }), 'B', null)), true);
  assert.equal(unsaved(startMoves()), false);
});
await test('undo keeps the last 60', () => {
  let s = startMoves();
  for (let i = 1; i < 100; i++) s = movePart(s, 'A', at(i));
  assert.equal(s.past.length, 60);
});
await test('an idea from the old page opens, without the parts that are gone', () => {
  const old = { versionId: 'v', name: 'x', transforms: { A: at(1), Gone: at(2), Bad: null, NoTurn: { p: [1, 2, 3] } }, hidden: ['B'] };
  const m = movesOf(old, (k) => k !== 'Gone');
  assert.deepEqual(Object.keys(m), ['A', 'NoTurn']);
  assert.deepEqual(m.NoTurn.q, [0, 0, 0, 1]);
  assert.deepEqual(movesOf({}), {});
});

/* ---------- what changed ---------- */
const v1 = analyzeModel(buildSampleRobot(1));
const v2 = analyzeModel(buildSampleRobot(2));
await test('what changed: a new group is one line, and one that moved as one', () => {
  const c = changesOf(diffModels(v1, v2), v2.nodes, v1.nodes);
  assert.deepEqual(c.map((x) => [x.kind, x.name]), [['added', 'Claw'], ['moved', 'Intake']]);
  assert.equal(movedWords(c[1].by), 'Moved up 2 in');
  assert.equal(c[0].count, 3);
});
await test('the other way around, it’s gone and it moved down', () => {
  const c = changesOf(diffModels(v2, v1), v1.nodes, v2.nodes);
  assert.deepEqual(c.map((x) => [CHANGE_WORDS[x.kind], x.name]), [['Moved', 'Intake'], ['Gone', 'Claw']]);
  assert.equal(movedWords(c[0].by), 'Moved down 2 in');
});
await test('the same version has no changes', () => assert.deepEqual(changesOf(diffModels(v1, v1), v1.nodes, v1.nodes), []));
await test('how far, in words', () => {
  const IN = 0.0254;
  assert.equal(movedWords([0.5 * IN, 0, 0]), 'Moved ½ in to the robot’s right');
  assert.equal(movedWords([0, 0, -1.5 * IN]), 'Moved 1½ in toward the robot’s front');
  assert.equal(movedWords([0, 0.1 * IN, 0]), 'Moved up a little');
  assert.equal(movedWords([3 * IN, 4 * IN, 0]), 'Moved 5 in');
  assert.equal(movedWords([0, -20 * IN, 0]), 'Moved down 20 in');
});

/* ---------- which way the buttons go ---------- */
// Where something goes on the screen (right, up) and away from you.
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const seen = (yaw, pitch) => {
  const out = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up = [out[1] * right[2] - out[2] * right[1], out[2] * right[0] - out[0] * right[2], out[0] * right[1] - out[1] * right[0]];
  return { right: (v) => dot(v, right), up: (v) => dot(v, up), away: (v) => -dot(v, out) };
};
const views = [];
for (let y = -7; y <= 7; y += 0.13) for (const pitch of [-1.5, -0.9, -0.3, 0.06, 0.34, 0.7, 0.9, 1.53]) views.push([y, pitch]);
await test('Left goes left on the screen, however the robot is turned', () => {
  for (const [yaw, pitch] of views) {
    const { move } = waysOf(yaw, pitch);
    const s = seen(yaw, pitch);
    const say = `yaw ${yaw.toFixed(2)}, pitch ${pitch}`;
    assert.ok(s.right(move.left) < -0.7 && s.right(move.right) > 0.7, `Left and Right, ${say}`);
    for (const [a, b] of [['left', 'right'], ['up', 'down'], ['forward', 'back']]) assert.deepEqual(move[a], move[b].map((v) => -v || 0), `${a} and ${b}, ${say}`);
    for (const v of Object.values(move)) assert.equal(v.filter(Boolean).length, 1, `along one way, ${say}`);
    assert.deepEqual(move.up, [0, 1, 0]);
    if (Math.abs(pitch) > 0.8) assert.ok(s.up(move.forward) > 0.4, `Forward goes up the screen, ${say}`);
    else assert.ok(s.away(move.forward) > 0.3, `Forward goes away from you, ${say}`);
    assert.equal(new Set(['left', 'up', 'forward'].map((k) => move[k].findIndex(Boolean))).size, 3, `three different ways, ${say}`);
  }
});
await test('and Turn left, Tilt up and Roll left go by what you see', () => {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const [yaw, pitch] of views) {
    const { move, turn } = waysOf(yaw, pitch);
    const s = seen(yaw, pitch);
    const flat = Math.abs(pitch) > Math.PI / 4;
    const out = flat ? [0, Math.sign(pitch), 0] : move.back;
    const high = flat ? move.forward : move.up;
    // Turning about an axis sends a point v toward axis × v.
    if (flat) assert.ok(s.right(cross(turn.left, high)) < -0.6, 'seen from above, the far side goes left');
    else assert.ok(s.right(cross(turn.left, out)) < -0.6, 'the side you see goes left');
    assert.ok(s.up(cross(turn.up, out)) > 0.3, 'the side you see goes up');
    if (!flat) assert.ok(s.right(cross(turn.rollLeft, high)) < -0.6, 'the top goes left');
    for (const [a, b] of [['left', 'right'], ['up', 'down'], ['rollLeft', 'rollRight']]) assert.deepEqual(turn[a], turn[b].map((v) => -v || 0));
  }
});

/* ---------- the list ---------- */
const small = await openRobot({ sample: 2 });
await test('folded groups, open groups, and searching', () => {
  const rows = (o) => pieceRows(small.tree, { open: new Set(), ...o }).map((n) => n.name);
  assert.deepEqual(rows({}), ['Drivetrain', 'Electronics', 'Intake', 'Lift', 'Claw']);
  assert.equal(rows({ open: new Set(['Claw']) }).length, 8);
  assert.deepEqual(rows({ query: 'roller int' }), ['Intake Roller']);
  assert.deepEqual(rows({ query: 'zzz' }), []);
});
await test('only this one, hiding, and showing one again', () => {
  const only = onlyThis(small.nodes, 'Intake/Intake Roller');
  const seen = [...small.nodes.keys()].filter((k) => !hiddenIn(small.nodes, only, k));
  assert.deepEqual(seen, ['Intake', 'Intake/Intake Roller']);
  const group = onlyThis(small.nodes, 'Intake');
  assert.ok(!hiddenIn(small.nodes, group, 'Intake/Intake Roller') && hiddenIn(small.nodes, group, 'Lift/Lift Motor'));
  const back = showPiece(small.nodes, new Set(['Intake']), 'Intake/Intake Roller');
  assert.ok(!hiddenIn(small.nodes, back, 'Intake/Intake Roller') && hiddenIn(small.nodes, back, 'Intake/Intake Motor'));
  assert.deepEqual([...showPiece(small.nodes, new Set(['Lift']), 'Lift')], []);
});
await test('sizes in words', () => assert.deepEqual([sizeWords(900), sizeWords(2.34e6), sizeWords(51e6)], ['1 KB', '2.3 MB', '51 MB']));

/* ---------- reading and packing a robot ---------- */
await test('the same keys, places and sizes as the old page', () => {
  assert.deepEqual([...small.nodes.keys()], [...v2.nodes.keys()]);
  assert.equal(small.triangles, v2.triangles);
  for (const [k, n] of small.nodes) assert.ok(n.center.distanceTo(v2.nodes.get(k).center) < 1e-4, k);
});
await test('every group is one run of parts, and the packed points fill its box', () => {
  for (const n of small.nodes.values()) assert.ok(n.end > n.start, n.key);
  const n = small.nodes.get('Intake');
  const a = small.atoms[n.start];
  const pos = small.packs[a.pack].geometry.attributes.position.array;
  const idx = small.packs[a.pack].geometry.index.array;
  const b = new THREE.Box3();
  for (let i = a.i0; i < small.atoms[n.end - 1].i1; i++) b.expandByPoint(new THREE.Vector3().fromArray(pos, idx[i] * 3));
  assert.ok(b.min.distanceTo(n.box.min) < 1e-5 && b.max.distanceTo(n.box.max) < 1e-5);
});
await test('a file: read, packed, compared, let go', async () => {
  const buf = (o) => {
    const b = bigRobot({ parts: 60, triangles: 3000, groups: 6, ...o });
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const a = await readRobot(buf({}));
  const b = await readRobot(buf({ shift: 0.0254, drop: 1 }));
  assert.equal(a.tree.length, 66);
  assert.ok(a.atoms.some((x) => x.glass));
  const c = changesOf(diffModels(a, b), b.nodes, a.nodes);
  assert.deepEqual(c.map((x) => [x.kind, x.name, x.count]), [['moved', 'Group 3', 10], ['removed', 'Group 6', 10]]);
  assert.equal(movedWords(c[0].by), 'Moved up 1 in');
  a.dispose();
  assert.equal(a.packs.length + a.atoms.length, 0);
});
await test('a file that isn’t a robot says so', async () => {
  await assert.rejects(readRobot(new TextEncoder().encode('hello there').buffer), (e) => e.code === 'unreadable');
});

/* ---------- odd files ---------- */
const buffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const scene = (list) => {
  const node = ({ name, children = [], box, boxes, translation = [0, 0, 0] }) => {
    const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    const o = box ? mesh() : new THREE.Group();
    for (const _ of boxes || []) {
      const m = mesh();
      m.userData.face = true;
      o.add(m);
    }
    o.name = name;
    o.position.set(...translation);
    for (const i of children) o.add(node(list[i]));
    return o;
  };
  const root = new THREE.Group();
  root.add(node(list[0]));
  root.updateMatrixWorld(true);
  return root;
};
const B = [0, 0, 0, 0.1, 0.1, 0.1];
await test('a file that is one single part is one piece', async () => {
  for (const list of [[{ name: 'Everything', box: B }], [{ name: 'Robot', children: [1] }, { name: 'Everything', box: B }]]) {
    const r = await readRobot(buffer(smallRobot(list)));
    assert.equal(r.tree.length, 1);
    assert.equal(r.tree[0].name, 'Everything');
    assert.ok(r.atoms.length === 1 && r.atoms[0].node === r.order[0]);
    const m = await checkFile(new Blob([smallRobot(list)]));
    assert.deepEqual([m.parts, m.triangles], [1, 12]);
  }
});
await test('a part of several colors goes by its own name, at the top too', async () => {
  const one = await readRobot(buffer(smallRobot([{ name: 'Painted Plate', boxes: [B, [0, 0.1, 0, 0.1, 0.2, 0.1]] }])));
  assert.deepEqual(one.tree.map((n) => n.name), ['Painted Plate']);
  const two = await readRobot(buffer(smallRobot([{ name: 'R', children: [1, 2] }, { name: 'Painted Plate', boxes: [B, B] }, { name: 'Rail', box: B }])));
  assert.deepEqual(two.tree.map((n) => n.name), ['Painted Plate', 'Rail']);
  assert.ok(two.atoms.every((a) => a.node));
});
const slashes = [{ name: 'R', children: [1, 2] }, { name: 'Plate 1/4 in', box: B }, { name: 'Plate 1', box: B, translation: [1, 0, 0], children: [3] }, { name: '4 in', box: B, translation: [1, 0.2, 0] }];
await test('names with a slash don’t collide, and an old key finds the piece it always did', async () => {
  const r = await readRobot(buffer(smallRobot(slashes)));
  assert.equal(r.nodes.size, 3);
  assert.equal(r.tree.length, 3);
  for (const n of r.order) assert.equal(r.nodes.get(n.key), n);
  const before = analyzeModel(scene(slashes)); // today's page, and what was saved
  const now = analyzeModel(scene(slashes), { every: true });
  for (const [key, n] of before.nodes) assert.ok(now.nodes.get(key).center.distanceTo(n.center) < 1e-9, key);
  assert.ok(isIn(r.nodes, 'Plate 1/4 in', 'Plate 1') && ![...r.nodes.keys()].filter((k) => k.includes('##')).some((k) => isIn(r.nodes, k, 'Plate 1')));
});
await test('the same keys as today’s page for everything else', () => {
  for (const v of [1, 2]) assert.deepEqual([...analyzeModel(buildSampleRobot(v), { every: true }).nodes.keys()], [...analyzeModel(buildSampleRobot(v)).nodes.keys()]);
});
await test('a piece called constructor moves like any other', () => {
  let s = startMoves();
  assert.equal(movePart(s, 'constructor', null), s);
  for (const k of ['constructor', '__proto__']) {
    s = movePart(startMoves(), k, at(1));
    assert.ok(unsaved(s) && movedCount(s) === 1);
    const l = movesOf(JSON.parse(JSON.stringify({ transforms: s.now })));
    assert.deepEqual(Object.keys(l), [k]);
  }
});
await test('a drawing with no words has some for the old page', () => {
  assert.ok(DRAWN.length > 5 && !hasWords({ text: DRAWN }) && !hasWords({}) && hasWords({ text: 'Wider' }));
});

/* ---------- leaving ---------- */
await test('closing the app asks for as long as anything isn’t saved', () => {
  const on = new Set();
  globalThis.window = { addEventListener: (_, f) => on.add(f), removeEventListener: (_, f) => on.delete(f) };
  const [a, b] = [holdReload(), holdReload()];
  assert.ok(on.size === 1 && guarded());
  a();
  a();
  assert.ok(on.size === 1 && guarded());
  b();
  assert.ok(!on.size && !guarded());
  delete globalThis.window;
});
await test('another page waits for an answer; this one doesn’t', () => {
  let left = '';
  assert.equal(heldBack('chat', () => {}), false);
  const stop = guardPage('robot', (go) => go());
  assert.equal(heldBack('robot', () => (left = 'x')), false);
  assert.equal(heldBack('chat', () => (left = 'chat')), true);
  assert.equal(left, 'chat');
  stop();
  assert.equal(heldBack('chat', () => {}), false);
});
await test('back closes one card at a time, then leaves', async () => {
  const h = { state: {}, n: 0, pushState(s) { this.list = [...(this.list || [{}]).slice(0, this.n + 1), s]; this.n++; this.state = s; }, go(d) { this.n += d; this.state = this.list[this.n]; setTimeout(pop, 0); } };
  let pop;
  const steps = backSteps({ history: h, listen: (f) => (pop = f) });
  const wait = () => new Promise((r) => setTimeout(r, 70));
  const shut = [];
  const offs = ['list', 'piece'].map((name) => {
    const x = { back: () => (shut.push(name), off()) };
    const off = steps.add(x);
    return off;
  });
  await wait();
  assert.equal(h.n, 2);
  h.go(-1);
  await wait();
  assert.deepEqual(shut, ['piece']);
  h.go(-1);
  await wait();
  assert.deepEqual([shut, h.n, steps.size()], [['piece', 'list'], 0, 0]);
  assert.equal(offs.length, 2);
});

await test('two cards closed one after the other on a very slow phone never leave the app', async () => {
  // Ten times as fast: going back takes the browser 90 ms.
  for (const second of [20, 45, 65, 75, 95, 120, 170]) {
    const list = [{}];
    let n = 0;
    let least = 0;
    let pop;
    const h = { get state() { return list[Math.max(0, n)]; }, pushState: (s) => (list.splice(++n, 99, s)), replaceState: (s) => (list[n] = s), go: (d) => setTimeout(() => ((n += d), (least = Math.min(least, n)), pop()), 90) };
    const steps = backSteps({ history: h, listen: (f) => (pop = f), later: (f, ms) => setTimeout(f, ms / 10) });
    const offs = [1, 2].map(() => steps.add({ back: () => assert.fail('nobody went back') }));
    await new Promise((r) => setTimeout(r, 20));
    offs[1]();
    await new Promise((r) => setTimeout(r, second));
    offs[0]();
    await new Promise((r) => setTimeout(r, 700));
    assert.deepEqual([least, h.state.scout || 0], [0, 0], `${second}`);
  }
});

// uploadRobotVersion as it is in firebaseStore.js, with a pretend server where
// only team management may delete.
await test('stopping an upload never leaves a file without its version', async () => {
  const src = readFileSync(new URL('../src/data/firebaseStore.js', import.meta.url), 'utf8');
  const a = src.indexOf('  async uploadRobotVersion(');
  const body = `${src.slice(a, src.indexOf('\n  },\n', a)).replace('  async uploadRobotVersion(', 'async function up(')}\n}`;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const at of ['going up', 'up', 'saving']) {
    const docs = new Set();
    const files = new Set();
    const stop = new AbortController();
    const reached = (x) => x === at && stop.abort();
    const no = async () => {
      throw new Error('denied');
    };
    const env = {
      robotVersionsCol: 0, storage: 0, doc: () => ({ id: 'V' }), fileRef: (s, p) => p,
      uploadBytesResumable: (r) => {
        let fail, done;
        setTimeout(() => (files.add(r), done()), 20);
        return { cancel: () => files.size || fail(new Error('canceled')), on: (e, p, rej, res) => ([fail, done] = [rej, res], setTimeout(() => reached('going up'), 5)) };
      },
      getDownloadURL: async () => (reached('up'), await wait(5), 'u'),
      setDoc: async (r) => (reached('saving'), await wait(5), docs.add(r.id)),
      deleteDoc: no, deleteObject: no,
    };
    const up = new Function(...Object.keys(env), `return (${body})`)(...Object.values(env));
    const parts = [];
    await up({ name: 'x.glb', size: 1 }, {}, { name: 'A', uid: 'u' }, (x) => parts.push(x), stop.signal).catch(() => {});
    if (at === 'going up') assert.equal(docs.size, 0, at);
    else assert.deepEqual([files.size, docs.size, parts.at(-1)], [1, 1, 1], at);
  }
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
