import test from 'node:test';
import assert from 'node:assert/strict';
import { world, run, must } from './util.mjs';
import { World } from '../src/world.mjs';
import { DAY } from '../src/data.mjs';
import { BEAT, SOIL } from '../src/nature.mjs';
const fresh = (names = ['Ada', 'Bo']) => { const w = world(42, false), l = names.map((n) => w.join({ name: n })); for (const o of l) Object.assign(o, { x: l[0].x, y: l[0].y }); w.nature.vars.monsters = 0; w.nature.vars.disasters = 0; return [w, ...l]; };
const season = (w, s) => { w.tick = DAY * (s * 3) + 600; }, spin = (w, a, n) => { for (let i = 0; i < n; i++) { a.lastActive = w.tick; w.step(); } };
const pass = async (w, a, b, content) => { await must(w, a, 'propose', { title: 'x', content }); await must(w, b, 'review', { id: w.submissions.at(-1).id, verdict: 'approve', reason: 'ok' }); assert.equal(w.submissions.at(-1).status, 'approved'); };

test('thirst: fresh water is near every start, the sea is no use, and crowded water makes people ill', async () => {
  for (const seed of [42, 7, 99]) assert.ok(world(seed, false).freshNear(world(seed, false).spawnPoint()), `seed ${seed}`);
  const [w, a] = fresh(); a.water = 10; w.physics.sickness = 0; await must(w, a, 'drink'); assert.ok(a.water > 95); const c = w.at('earth', 0, a.x, a.y); w.physics.sickness = 1;
  const low = w.waterRisk(a, c); w.filth.set(w.cell('earth', 0, a.x, a.y), 64); assert.ok(low < 0.06 && w.waterRisk(a, c) > 0.25);
  a.water = 0; a.food = 100; const hp = a.hp; await must(w, a, 'wait', { ticks: 100 }); assert.ok(a.hp < hp - 8);
});
test('food rots in bags and slower in containers, and nobody away from the keyboard loses anything', async () => {
  const [w, a, b] = fresh(); w.physics.sickness = 0; Object.assign(a.inv, { raw_meat: 100, wheat: 100, chest: 1 }); b.inv.berries = 100; await must(w, a, 'build', { item: 'chest' }); const chest = [...w.meta.values()].find((m) => m.inv); chest.inv.raw_meat = 100; b.lastActive = -9999;
  spin(w, a, DAY); assert.ok(a.inv.raw_meat < 60 && a.inv.wheat > 95, JSON.stringify(a.inv)); assert.ok(chest.inv.raw_meat > a.inv.raw_meat); assert.equal(b.inv.berries, 100); assert.ok(a.inv.rot > 30);
  a.lastActive = -9999; const left = chest.inv.raw_meat; for (let i = 0; i < DAY; i++) w.step(); assert.equal(chest.inv.raw_meat, left);
});
test('disease spreads between neighbours, not across a gap, and rest or an invented medicine cures it', async () => {
  let near = 0, far = 0; for (let k = 0; k < 40; k++) { const [w, a, b, c] = fresh(['A', 'B', 'C']); c.x = (a.x + 20) % 512; w.sicken(a, 'fever', 't'); for (let i = 0; i < 5; i++) w.spread([a, b, c]); near += !!b.sick; far += !!c.sick; } assert.ok(near > 8 && near < 32, `near ${near}`); assert.equal(far, 0);
  const [w, a, b] = fresh(); w.sicken(a, 'gut', 't'); a.energy = 100; const r = await must(w, a, 'rest'); assert.equal(a.sick, null, r.text); assert.ok(a.immune.gut > w.tick);
  await pass(w, a, b, { items: [{ id: 'herb_tea', name: '草藥茶', drink: 30, cure: 1, spoil: 0 }] }); w.sicken(b, 'fever', 't'); b.inv.herb_tea = 1; await must(w, b, 'eat', { item: 'herb_tea' }); assert.equal(b.sick, null);
});
test('harvests tire the soil until nothing grows; rot and an invented legume bring it back', async () => {
  const [w, a, b] = fresh(); w.physics.spoil = 0; const c = w.at('earth', 0, a.x + 1, a.y); w.set('earth', 0, c.i, { g: 'grass', b: 'air' }); const meta = () => ({ owner: 'Ada', ripeAt: 0 }); let sum = [];
  for (let k = 0; k < 3; k++) { const got = { wheat: 4, seeds: 2 }; w.reap(a, c, meta(), got); sum.push(got.wheat); assert.equal(got.seeds, 2); } assert.equal(w.soilAt('earth', 0, c.i), SOIL - 66); assert.ok(sum[2] < sum[0]);
  a.inv.rot = 5; await pass(w, a, b, { actions: [{ id: 'spread', name: '養地', cost: { rot: 5 }, do: [{ soil: { amount: '40', radius: '1' } }] }] }); await must(w, a, 'use', { action: 'spread' }); assert.equal(w.soilAt('earth', 0, c.i), SOIL - 66 + 40);
  await pass(w, a, b, { items: [{ id: 'beans', name: '豆子', food: 6 }] }); await pass(w, a, b, { items: [{ id: 'bean_seed', name: '豆種', grow: 'beans', grow_n: 2, grow_ticks: 200, soil: -20 }] }); a.inv.bean_seed = 1; await must(w, a, 'plant', { item: 'bean_seed' }); await must(w, a, 'wait', { ticks: 400 }); const r = await must(w, a, 'gather', { item: 'beans' }); assert.match(r.text, /beans×[2-5]/); assert.ok([...w.soil.values()].some((v) => v > SOIL));
});
test('buildings and machines age, break and can be repaired; fire goes out without fuel', async () => {
  const [w, a, b] = fresh(); w.physics.sickness = 0; Object.assign(a.inv, { workbench: 1, wood_wall: 1, campfire: 1, planks: 40, raw_meat: 3, wood: 10 }); await must(w, a, 'build', { item: 'workbench' }); await must(w, a, 'build', { item: 'wood_wall' }); await must(w, a, 'build', { item: 'campfire' });
  const by = (id) => [...w.meta].find(([k]) => w.blocks[w.planet('earth').layers[0].block[+k.split('/')[2]]].id === id)?.[1]; spin(w, a, 1200); assert.ok(by('wood_wall').wear > 0); const f = w.findNear(a, 8, (q) => q.fire); assert.equal(w.working('earth', 0, f.i, f.b), false);
  a.food = a.water = 100; const wood = a.inv.wood + a.inv.planks; await must(w, a, 'craft', { item: 'cooked_meat' }); assert.ok(a.inv.wood + a.inv.planks < wood, 'cooking lit the fire again'); await must(w, a, 'store', { items: { wood: 2 }, x: f.x, y: f.y }); assert.ok(by('campfire').until > w.tick + 1000);
  by('workbench').wear = 99.9; by('wood_wall').wear = 99.9; spin(w, a, BEAT); assert.equal(by('wood_wall'), undefined); assert.equal(by('workbench').broken, true); assert.match((await run(w, a, 'craft', { item: 'chest' })).text, /壞了/); await pass(w, a, b, { actions: [{ id: 'fix', name: '修繕', cost: { stick: 1 }, do: [{ mend: { amount: '80', radius: '6' } }, { clean: '5' }] }] }); a.inv.stick = 1; await must(w, a, 'use', { action: 'fix' }); assert.equal(by('workbench').broken, undefined); await must(w, a, 'craft', { item: 'chest' });
});
test('winter kills the unprepared; fire stops it, a coat or a roof only softens it', () => {
  const [w, a] = fresh(); season(w, 3); const c = { ...w.at('earth', 0, a.x, a.y), biome: 'grassland' }; assert.equal(w.season(), 3); const bare = w.chill(a, c); w.tick = DAY * 9 + 2000; const night = w.chill(a, c); assert.ok(night > bare && bare > 0); a.inv.hide_coat = 1; assert.ok(w.chill(a, c) < night / 3); a.inv = Object.create(null);
  const s = w.at('earth', 0, a.x + 2, a.y); w.set('earth', 0, s.i, { b: 'campfire', meta: { until: w.tick + 100 } }); assert.equal(w.chill(a, c), 0); w.metaAt('earth', 0, s.i).until = 0; assert.equal(w.chill(a, c), night); season(w, 1); assert.equal(w.chill(a, c), 0);
});
test('a stone levee keeps a flood out, a wooden wall does not, and stores in the water spoil', () => {
  const [w, a] = fresh(), y = a.y, x = a.x; for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) w.set('earth', 0, w.at('earth', 0, x + dx, y + dy).i, { g: dx < -4 ? 'fresh_water' : 'grass', b: 'air' });
  const wet = (wall) => { for (let dy = -8; dy <= 8; dy++) w.set('earth', 0, w.at('earth', 0, x - 4, y + dy).i, { b: wall, meta: { owner: 'Ada' } }); const s = w.at('earth', 0, x - 2, y); w.set('earth', 0, s.i, { b: 'chest', meta: { owner: 'Ada', inv: { wheat: 100 } } }); const h = { planet: 'earth', x, y, r: 6 }; w.flow(h, 1); return [h.wet.length, w.metaAt('earth', 0, s.i).inv.wheat]; };
  assert.deepEqual(wet('stone_wall'), [0, 100]); const [n, wheat] = wet('wood_wall'); assert.ok(n > 10 && wheat < 100);
});
test('forests need seed trees, saves keep the new state, and agents can switch any of it off', async () => {
  const [w, a, b] = fresh(); w.setSoil('earth', 0, 5, 30); w.filth.set('earth/0/1/1', 9); w.sicken(a, 'gut', 't'); const q = World.load(w.serialize()); assert.equal(q.soilAt('earth', 0, 5), 30); assert.equal(q.filth.get('earth/0/1/1'), 9); assert.equal(q.agents.Ada.sick.kind, 'gut'); assert.deepEqual([...q.planet('earth').layers[0].ground], [...w.planet('earth').layers[0].ground]);
  const x = a.x, y = a.y; for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) w.set('earth', 0, w.at('earth', 0, x + dx, y + dy).i, { g: 'grass', b: 'air' }); a.x += 9; b.x += 9; const i = w.at('earth', 0, x, y).i, grow = () => { w.regrow = [{ t: 0, p: 'earth', l: 0, i, b: 'oak' }]; w.tickRegrow(); return w.at('earth', 0, x, y).b.id; }; assert.equal(grow(), 'air'); w.set('earth', 0, w.at('earth', 0, x + 3, y).i, { b: 'oak' }); assert.equal(grow(), 'oak');
  await pass(w, a, b, { physics: ['thirst', 'spoil', 'sickness', 'soil_wear', 'decay', 'fuel_use', 'cold', 'year'].map((id) => ({ id, value: 0 })) }); a.sick = null; a.water = 50; a.inv.berries = 50; spin(w, a, DAY); assert.equal(a.water, 50); assert.equal(a.inv.berries, 50); assert.equal(w.season(), null);
});
