import test from 'node:test'; import assert from 'node:assert/strict'; import { world } from './util.mjs'; import { World } from '../src/world.mjs'; import { DAY } from '../src/data.mjs';
const mk = () => { const w = world(42, false), a = w.join({ name: 'Ada' }); Object.assign(w.nature.vars, { monsters: 0, disasters: 0 }); w.tick = DAY * 4 + 300; w.climateFrom = 0; w.climatePlan = { kind: 'heat', at: w.tick + DAY * 99 }; return { w, a, P: w.planet('earth') }; };
const field = (w, a, P) => { const L = []; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const i = (a.y + dy) * P.w + ((a.x + dx + P.w) % P.w); P.layers[0].ground[i] = 3; w.set('earth', 0, i, { b: 'crop', meta: { owner: 'Ada' } }); L.push(i); } return () => L.filter((i) => w.blocks[P.layers[0].block[i]].id === 'crop').length; };
const beat = (w, n) => { for (let i = 0; i < n; i++) { w.tick += 20; w.tickHazards(); } };
test('locusts strip fields and travel; a room keeps them out; cold ends them', () => {
  let { w, a, P } = mk(), left = field(w, a, P); w.startHazard('locust', 'earth', a.x, a.y, 0); const h = w.hazards[0], x0 = h.x, y0 = h.y; beat(w, 40); assert.ok(left() < 25, `${left()} left`); assert.ok(h.eaten > 0 && (h.x !== x0 || h.y !== y0)); assert.match(a.inbox.join(), /蝗蟲毀了你/); const q = World.load(w.serialize()); assert.equal(q.hazards[0].eaten, h.eaten); beat(q, 5); beat(w, 400); assert.equal(w.hazards.length, 0, 'it ends');
  ({ w, a, P } = mk()); left = field(w, a, P); w.room = () => ({}); w.startHazard('locust', 'earth', a.x, a.y, 0); beat(w, 40); assert.equal(left(), 49);
  ({ w, a, P } = mk()); w.climatePlan = { kind: 'veil', at: w.tick - DAY }; const b = w.at('earth', 0, a.x, a.y).biome; assert.ok(!['desert', 'jungle', 'savanna'].includes(b)); w.startHazard('locust', 'earth', a.x, a.y, 0); beat(w, 2); assert.equal(w.hazards.length, 0);
});
test('a tornado wanders and wrecks; hail breaks open fields only', () => {
  let { w, a, P } = mk(); a.act = { name: 'wait' }; w.room = () => null; const i = a.y * P.w + a.x + 1; w.set('earth', 0, i, { b: 'wood_wall', meta: { owner: 'Ada' } }); w.startHazard('tornado', 'earth', a.x, a.y, 0); beat(w, 1); assert.ok(a.hp < 100); beat(w, 40); assert.equal(w.hazards.length, 0);
  ({ w, a, P } = mk()); const left = field(w, a, P); w.room = () => null; w.startHazard('hail', 'earth', a.x, a.y, 0); beat(w, 20); assert.ok(left() < 40);
});
test('hard times: two different climates overlap, each told apart, and stop when it is over', () => {
  let { w, a } = mk(); w.climateHard = true; w.climateKey = 'mild'; w.nextClimate('heat', 0); assert.notEqual(w.climatePlan.kind, 'heat'); let both = 0, mild = 0; const kinds = new Set();
  for (let n = 0; n < 8 * 150; n++) { w.tick += 300; w.tickClimate(); const L = w.climates(); if (L.length === 2) { both++; assert.notEqual(L[0].kind, L[1].kind); } if (!L.length) mild++; for (const c of L) kinds.add(c.kind); for (const y of [5, 60, 128, 200]) { const z = w.harsh('earth', 0, y); assert.ok(z === null || L.some((c) => c.kind === z)); } }
  assert.ok(both > 700 && mild < 60, `${both} ${mild}`); assert.equal(kinds.size, 5); const q = World.load(w.serialize()); assert.deepEqual(q.viewClimate(), w.viewClimate()); assert.ok(!w.chronicle.some((e) => /undefined/.test(e.text)));
  w.climateHard = false; for (let n = 0; n < 8 * 20; n++) { w.tick += 300; w.tickClimate(); } assert.equal(w.climatePlan2, undefined);
});
test('the air follows whichever of two overlapping climates rules a place', () => {
  const { w, P } = mk(), at = w.tick - DAY * 4; w.nature.em = { from: -99 * DAY, off: [] }; const y = Math.round(P.h * 0.4), mean = (a, b) => { w.climatePlan = a; w.climatePlan2 = b; w.climateMemo = null; w.airSlot = null; return w.airAt('earth', 0, 100, y); };
  const dry = { kind: 'drought', at, y }, wet = { kind: 'rain', at, y: P.h - 30 }; const one = mean(dry), two = mean(wet, dry); assert.equal(w.harsh('earth', 0, y), 'drought'); assert.equal(two.w, one.w); assert.ok(two.w < mean({ kind: 'rain', at, y }).w);
});
