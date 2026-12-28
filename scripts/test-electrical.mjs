// The electrical diagram's layout rules: the port list, how wires are routed,
// and Tidy up (which moves parts and never touches the wiring).
//   node scripts/test-electrical.mjs
import { registerHooks } from 'node:module';
import { checks } from './assert.mjs';

// electrical.js imports the hub photos; Node just needs a name for them.
registerHooks({
  load: (url, context, next) =>
    url.endsWith('.webp') ? { format: 'module', source: `export default ${JSON.stringify(url)}`, shortCircuit: true } : next(url, context),
});
const { defaultDiagram, KINDS, PART_TYPES, ADDABLE, partSize } = await import('../src/electrical.js');
const { portLists, tidyParts, wireRoutes, crossings } = await import('../src/electricalLayout.js');
const { eq, ok, done } = checks();

const rowsOf = (d, hub) => portLists(d.parts, d.wires).find((l) => l.hub.id === hub).rows.map((r) => `${r.port}: ${r.to}`);
const overlaps = (parts) => {
  const boxes = parts.map((p) => ({ ...p, ...partSize(p) }));
  return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id}/${b.id}`));
};
const strip = (parts) => parts.map(({ x, y, side, ...rest }) => rest);

// --- the port list says what the data says
const d = defaultDiagram();
eq(rowsOf(d, 'ch')[2], 'Motor 0: Front Left Wheel', 'Control Hub motor 0 is the front left wheel');
eq(
  rowsOf(d, 'ch'),
  [
    'XT30 power: Power switch',
    'XT30 power: Expansion Hub, XT30 power',
    'Motor 0: Front Left Wheel',
    'Motor 1: Front Right Wheel',
    'Motor 2: Back Left Wheel',
    'Motor 3: Back Right Wheel',
    'Servo 0: Windmill',
    'Servo 1: Left intake',
    'RS485: Expansion Hub, RS485',
  ],
  'Control Hub list, in port order',
);
eq(rowsOf(d, 'eh').length, 5, 'Expansion Hub lists its five wires');
const twice = { parts: d.parts, wires: [...d.wires, { id: 'extra', from: ['fr', 'enc'], to: ['ch', 'm0'] }] };
eq(rowsOf(twice, 'ch').filter((r) => r.startsWith('Motor 0')), ['Motor 0: Front Left Wheel', 'Motor 0: Front Right Wheel'], 'two wires saved on one port: the list shows both, like the drawing');
ok(portLists(twice.parts, twice.wires)[0].rows.some((r) => r.mismatch && r.to === 'Front Right Wheel'), 'a wire in the wrong kind of port is marked');
eq(rowsOf({ parts: d.parts, wires: [{ id: 'gone', from: ['nobody', 'pwr'], to: ['ch', 'm0'] }] }, 'ch'), [], 'a wire to a part that’s gone isn’t listed (it isn’t drawn either)');
eq(portLists(d.parts, d.wires).flatMap((l) => l.rows).filter((r) => r.wire === 'w3').length, 2, 'the wire between the hubs is on both hubs’ lists');

// --- colors: every kind can be told apart
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const kinds = Object.entries(KINDS);
for (const [i, [a, ka]] of kinds.entries())
  for (const [b, kb] of kinds.slice(i + 1)) ok(far(ka.inner, kb.inner) + far(ka.outer, kb.outer) > 90, `${a} and ${b} wires don’t look the same`, [ka, kb]);
for (const t of ADDABLE) ok(!!(PART_TYPES[t].hub || PART_TYPES[t].icon), `${t} has its own icon`);
eq(new Set(ADDABLE.filter((t) => !PART_TYPES[t].hub).map((t) => PART_TYPES[t].icon)).size, ADDABLE.filter((t) => !PART_TYPES[t].hub).length, 'no two parts share an icon');

// --- Tidy up
const check = (name, dia) => {
  const before = JSON.stringify(dia);
  const parts = tidyParts(dia.parts, dia.wires);
  eq(JSON.stringify(dia), before, `${name}: tidying changes nothing it was given`);
  eq(strip(parts), strip(dia.parts), `${name}: same parts, same order; only where they sit changed`);
  eq(overlaps(parts), [], `${name}: no part covers another`);
  eq(crossings(parts, dia.wires, wireRoutes(parts, dia.wires)), 0, `${name}: no wires cross`);
  eq(tidyParts(parts, dia.wires), parts, `${name}: tidying a tidy diagram changes nothing`);
  ok(parts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), `${name}: every part has a place`);
  return parts;
};
check('our drawing', d);
ok(crossings(d.parts, d.wires, wireRoutes(d.parts, d.wires)) <= crossings(d.parts, d.wires, new Map()), 'routing never adds a crossing');

const mixed = { parts: d.parts.map((p, i) => ({ ...p, x: ((i * 379) % 900) - 200, y: ((i * 631) % 1200) - 100, ...(p.side ? { side: ['left', 'top', 'bottom'][i % 3] } : {}) })), wires: d.wires };
ok(crossings(mixed.parts, mixed.wires, new Map()) > 3, 'the scrambled one starts with crossed wires');
check('a scrambled diagram', mixed);

// A full robot: encoders, six servos, sensors on both hubs, a camera, a note and a spare.
const dev = (id, type, i, extra = {}) => ({ id, type, x: (i * 137) % 700, y: (i * 211) % 900, label: id, side: 'right', ...extra });
const big = {
  parts: [
    ...d.parts.filter((p) => !['wm', 'li', 'ri'].includes(p.id)),
    ...[0, 1, 2, 3, 4, 5].map((i) => dev(`servo${i}`, 'servo', i)),
    ...[0, 1, 2].map((i) => dev(`eservo${i}`, 'servo', i + 6)),
    dev('color', 'i2cSensor', 9),
    dev('dist', 'i2cSensor', 10),
    dev('touch', 'digitalSensor', 11),
    dev('pot', 'analogSensor', 12),
    dev('podL', 'odometry', 13),
    dev('podR', 'odometry', 14),
    dev('cam', 'camera', 15),
    dev('spare', 'motor', 16),
    { id: 'note', type: 'text', x: 150, y: 120, label: '', text: 'Check the fuse', size: 18 },
  ],
  wires: [
    ...d.wires.filter((w) => !['w8', 'w9', 'w12'].includes(w.id)),
    ...[0, 1, 2, 3, 4, 5].map((i) => ({ id: `s${i}`, from: [`servo${i}`, 'sig'], to: ['ch', `s${5 - i}`] })),
    ...[0, 1, 2].map((i) => ({ id: `es${i}`, from: ['eh', `s${i}`], to: [`eservo${i}`, 'sig'], color: '#22c55e' })),
    { id: 'x1', from: ['fl', 'enc'], to: ['ch', 'e0'] },
    { id: 'x2', from: ['color', 'i2c'], to: ['ch', 'i2c1'] },
    { id: 'x3', from: ['dist', 'i2c'], to: ['ch', 'i2c3'] },
    { id: 'x4', from: ['touch', 'dig'], to: ['eh', 'd01'] },
    { id: 'x5', from: ['pot', 'ana'], to: ['eh', 'a01'] },
    { id: 'x6', from: ['podL', 'enc'], to: ['eh', 'e2'] },
    { id: 'x7', from: ['podR', 'enc'], to: ['eh', 'e3'] },
    { id: 'x8', from: ['cam', 'usb'], to: ['ch', 'usb'] },
  ],
};
check('a full robot', big);
const loose = [dev('a', 'motor', 1), dev('b', 'motor', 1), { id: 't', type: 'text', x: 5, y: 5, text: 'hi' }];
eq(overlaps(tidyParts(loose, [])), [], 'no hub: the loose parts still come apart');
eq(tidyParts([], []), [], 'an empty diagram stays empty');
done();
