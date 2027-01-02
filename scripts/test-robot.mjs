// The Robot page's rules (4.0): suggestions and their states, pins and ideas
// saved by the old page, moving parts with undo, what changed between two
// versions, the list of pieces, and reading a file. node scripts/test-robot.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CHANGE_WORDS, changesOf, farWords, hiddenIn, isOpen, markersOf, movePart, movedCount, movesOf, onlyThis, pieceRows, putAllBack, savedMoves, showPiece, sizeWords, sortPins, startMoves, stateLabel, stateOf, statePatch, STATES, undoMove, unsaved } from '../src/robot/robotLogic.js';
import { analyzeModel, diffModels } from '../src/robot/model.js';
import { buildSampleRobot } from '../src/robot/sampleRobot.js';
import { openRobot, readRobot } from '../src/robot/bigModel.js';
import { bigRobot } from './robot-model.mjs';
import { backSteps } from '../src/components/scout/backSteps.js';
import { guardPage, heldBack } from '../src/leaveGuard.js';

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
  assert.equal(unsaved(putAllBack(startMoves({ A: at(1) }))), true);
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
  assert.equal(farWords(c[1].by), '2 in up');
  assert.equal(c[0].count, 3);
});
await test('the other way around, it’s gone and it moved down', () => {
  const c = changesOf(diffModels(v2, v1), v1.nodes, v2.nodes);
  assert.deepEqual(c.map((x) => [CHANGE_WORDS[x.kind], x.name]), [['Moved', 'Intake'], ['Gone', 'Claw']]);
  assert.equal(farWords(c[0].by), '2 in down');
});
await test('the same version has no changes', () => assert.deepEqual(changesOf(diffModels(v1, v1), v1.nodes, v1.nodes), []));
await test('how far, in words', () => {
  const IN = 0.0254;
  assert.equal(farWords([0.5 * IN, 0, 0]), '½ in right');
  assert.equal(farWords([0, 0, -1.5 * IN]), '1½ in forward');
  assert.equal(farWords([0, 0.1 * IN, 0]), 'a little up');
  assert.equal(farWords([3 * IN, 4 * IN, 0]), '5 in');
  assert.equal(farWords([0, -20 * IN, 0]), '20 in down');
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
  assert.equal(farWords(c[0].by), '1 in up');
  a.dispose();
  assert.equal(a.packs.length + a.atoms.length, 0);
});
await test('a file that isn’t a robot says so', async () => {
  await assert.rejects(readRobot(new TextEncoder().encode('hello there').buffer), (e) => e.code === 'unreadable');
});

/* ---------- leaving ---------- */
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

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
