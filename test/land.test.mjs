// The shapes the map draws have to agree with who really holds the ground.
import test from 'node:test'; import assert from 'node:assert/strict'; import { lands, nameSpot } from '../web/land.js'; import { world } from './util.mjs';
const nation = (id, ...flags) => ({ id, name: id, claims: flags.map(([x, y, r = 14, planet = 'earth']) => ({ planet, x, y, r })) }), W = 200, H = 100, of = (...ps) => lands(ps, 'earth', W, H);
const area = (l) => l.loops.reduce((s, { pts }) => s + pts.reduce((t, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return t + x * v - u * y; }, 0) / 2, 0);
test('overlapping and touching claims of one nation make one shape with one outline', () => {
  const [one, ...rest] = of(nation('A', [50, 50], [55, 53], [60, 40], [89, 40])); assert.equal(rest.length, 0); assert.equal(one.loops.length, 1); assert.ok(!one.loops[0].open); assert.equal(area(one), one.size); assert.equal(of(nation('A', [50, 50]))[0].loops[0].pts.length, 4);
  assert.equal(of(nation('A', [30, 50], [90, 50])).length, 2, 'pieces apart stay apart'); assert.equal(of(nation('A', [50, 50, 14, 'moon'])).length, 0); const ring = of(nation('A', [20, 20, 2], [25, 20, 2], [30, 20, 2], [20, 25, 2], [30, 25, 2], [20, 30, 2], [25, 30, 2], [30, 30, 2])); assert.equal(ring.length, 1); assert.equal(ring[0].loops.length, 2, 'a hole has its own border'); assert.equal(area(ring[0]), ring[0].size);
  const corner = of(nation('A', [20, 20, 2], [25, 25, 2])); assert.equal(corner.length, 2); assert.ok(corner.every((l) => l.loops[0].pts.length === 4));
});
test('it holds across the seam, at the edges and right round the world', () => {
  const [s, ...more] = of(nation('A', [2, 50], [195, 50])); assert.equal(more.length, 0); assert.equal(s.loops.length, 1); assert.equal(s.loops[0].pts.length, 4); assert.equal(s.x1 - s.x0, 36); assert.equal(area(s), s.size); assert.equal(of(nation('A', [50, 3]))[0].size, 29 * 18);
  const belt = of(nation('A', ...Array.from({ length: 8 }, (_, i) => [i * 25, 50]))); assert.equal(belt.length, 1); assert.equal(belt[0].size, 200 * 29); assert.ok(belt[0].loops.length && belt[0].loops.every((l) => l.open));
});
test('the shapes say the same as the world does about whose ground it is', () => {
  const w = world(42, false), P = w.planet('earth'), ps = [nation('A', [100, 60], [110, 66]), nation('B', [118, 60], [92, 72]), nation('C', [105, 50])]; w.polities = Object.fromEntries(ps.map((p) => [p.id, p])); const mine = new Map(); for (const l of lands(ps, 'earth', P.w, P.h)) { assert.equal(area(l), l.size); for (const [y, runs] of l.rows) for (const [a, b] of runs) for (let x = a; x < b; x++) mine.set(`${x},${y}`, l.p.id); }
  for (let y = 30; y < 95; y++) for (let x = 70; x < 140; x++) assert.equal(mine.get(`${x},${y}`), w.polityAt('earth', x, y)?.id, `${x},${y}`);
});
test('the name sits on the top edge, or follows into view', () => {
  const [l] = of(nation('A', [50, 50], [60, 70])); assert.deepEqual(nameSpot(l, 0, 200, 0), { x: 50.5, y: 36, w: 29, edge: true }); const low = nameSpot(l, 50, 60, 66); assert.equal(low.y, 66); assert.equal(low.edge, true); assert.ok(low.x > 50 && low.x < 60); assert.equal(nameSpot(l, 100, 150, 0), null); assert.equal(nameSpot(l, 0, 200, 90), null);
});
