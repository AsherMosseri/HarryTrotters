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
const { portLists, tidied, tidyParts, wireRoutes, crossings } = await import('../src/electricalLayout.js');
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

// What Tidy up offers: never more crossed wires than now, and nothing once it's kept.
const drawn = (parts, wires) => crossings(parts, wires, wireRoutes(parts, wires));
eq(tidied(check('our drawing, tidied', d), d.wires), null, 'a tidy diagram: nothing to offer');
ok(!!tidied(mixed.parts, mixed.wires), 'a scrambled one: something to offer');
eq(tidied([], []), null, 'an empty one: nothing');
{
  // One motor dragged onto the hub (the tidied drawing crosses no fewer wires): still worth tidying.
  const tidy = tidyParts(d.parts, d.wires);
  const hub = tidy.find((p) => p.id === 'ch');
  const messy = tidy.map((p) => (p.id === 'fl' ? { ...p, x: hub.x + 40, y: hub.y + 80 } : p));
  const next = tidied(messy, d.wires);
  ok(!!next && !overlaps(next.filter((p) => p.type !== 'text')).length, 'a part on top of a hub: tidying is offered, and takes it off');
}
{
  const both = [...d.wires, { id: 'q', from: ['fl', 'enc'], to: ['eh', 'e3'] }];
  const next = tidied(d.parts, both);
  ok(!next || drawn(next, both) <= drawn(d.parts, both), 'one motor on both hubs: no more crossings than before');
  eq(next && tidied(next, both), null, 'one motor on both hubs: a second press changes nothing');
}
{
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const at = () => ({ x: Math.round((rnd() - 0.5) * 2000), y: Math.round((rnd() - 0.5) * 2000) });
  const SIDES = ['left', 'right', 'top', 'bottom'];
  const devices = ADDABLE.filter((t) => !PART_TYPES[t].hub && PART_TYPES[t].ports?.length);
  // Our robot with some parts moved and up to eight more devices on free ports of either hub.
  const ours = () => {
    const parts = d.parts.map((p) => (rnd() < 0.5 ? { ...p, ...at() } : p));
    const wires = [...d.wires];
    const used = new Set(wires.flatMap((w) => [w.from.join(), w.to.join()]));
    for (let i = Math.floor(rnd() * 9); i > 0; i--) parts.push({ id: `n${i}`, type: pick(devices), label: `N${i}`, side: pick(SIDES), ...at() });
    const free = (kind) =>
      parts.flatMap((h) => (PART_TYPES[h.type].hub ? PART_TYPES[h.type].ports.filter((q) => q.kind === kind && !used.has(`${h.id},${q.id}`)).map((q) => [h.id, q.id]) : []));
    for (const p of parts)
      for (const port of PART_TYPES[p.type].hub ? [] : PART_TYPES[p.type].ports || []) {
        const to = !used.has(`${p.id},${port.id}`) && rnd() < 0.6 && pick(free(port.kind));
        if (!to) continue;
        used.add(to.join());
        wires.push({ id: `x${wires.length}`, from: [p.id, port.id], to });
      }
    return { parts, wires };
  };
  // Anything at all, plugged in anywhere.
  const anything = () => {
    const parts = Array.from({ length: Math.floor(rnd() * 14) }, (_, i) => {
      const type = pick(ADDABLE);
      return { id: `p${i}`, type, label: `P${i}`, ...at(), ...(rnd() < 0.5 && { side: pick(SIDES) }), ...(type === 'text' && { text: 'Two\nlines', size: 10 + Math.floor(rnd() * 38) }) };
    });
    const ported = parts.filter((p) => PART_TYPES[p.type].ports?.length);
    const wires = ported.length ? Array.from({ length: Math.floor(rnd() * parts.length * 1.5) }, (_, i) => ({ id: `w${i}`, from: endOf(pick(ported)), to: endOf(pick(ported)) })) : [];
    return { parts, wires };
  };
  const endOf = (p) => [p.id, pick(PART_TYPES[p.type].ports).id];
  const count = { offered: 0, more: 0, again: 0, wiring: 0, over: 0 };
  // MANY=10000 for a longer run.
  const many = Number(process.env.MANY) || 2000;
  for (let i = 0; i < many; i++) {
    const { parts, wires } = i % 2 ? ours() : anything();
    const was = JSON.stringify([parts, wires]);
    const next = tidied(parts, wires);
    if (JSON.stringify([parts, wires]) !== was) count.wiring++;
    if (!next) continue;
    count.offered++;
    if (JSON.stringify(strip(next)) !== JSON.stringify(strip(parts))) count.wiring++;
    const flat = (list) => overlaps(list.filter((p) => p.type !== 'text')).length;
    if (flat(next) >= flat(parts) && drawn(next, wires) > drawn(parts, wires)) count.more++;
    if (tidied(next, wires)) count.again++;
    if (overlaps(next.filter((p) => p.type !== 'text')).length) count.over++;
  }
  ok(count.offered > many / 2, 'thousands of made-up diagrams: most can be tidied', count);
  eq({ ...count, offered: 0 }, { offered: 0, more: 0, again: 0, wiring: 0, over: 0 }, 'never more crossings unless it gets parts off each other, nothing left to do after Keep, no part changed or covered');
}
done();
