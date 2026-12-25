import test from 'node:test';
import assert from 'node:assert/strict';
import { War, R } from '../src/war/world.mjs';
import { dist, idx, walkable, flow, T, W, H } from '../src/war/map.mjs';
import { play } from '../src/war/trial.mjs';

const calm = (o) => { const w = new War(o); w.nextHazard = Infinity; return w; }, squad = (w, id, name) => w.squads.find((s) => s.owner === id && s.name === name);

test('the same seed and the same orders give the same history', () => {
  const a = play(7, 60), b = play(7, 60); assert.deepEqual(a.w.log, b.w.log); assert.deepEqual(a.w.squads.map((s) => [s.owner, s.name, s.x, s.y, s.hp]), b.w.squads.map((s) => [s.owner, s.name, s.x, s.y, s.hp]));
});
test('a bad order is handed back and the others still count', () => {
  const w = calm({ seed: 3 }), b = w.step({ 國1: [{ do: 'nonsense' }, null, { do: 'move', squad: '沒有', x: 1, y: 1 }, { do: 'produce', unit: '__proto__' }, { do: 'standing', squad: '衛隊', rules: [{ if: 'secret > 1', do: 'attack' }] }, { do: 'give', to: '國2', food: -50 }, { do: 'produce', unit: 'soldier', count: 2 }] });
  assert.equal(b['國1'].length, 6); assert.equal(w.squads.filter((s) => s.owner === '國1' && s.kind === 'soldier').length, 2); assert.ok(w.nations['國2'].food >= 0);
});
test('a nation that sends nothing is passed over, and the rest go on', () => { const w = calm({ seed: 3 }); for (let i = 0; i < 5; i++) w.step({ 國2: [] }); assert.equal(w.round, 5); assert.ok(w.nations['國1'].alive); });
test('anyone may found a nation later, somewhere they did not choose', () => {
  const spots = [1, 2, 3].map((seed) => { const w = calm({ seed }); for (let i = 0; i < 10; i++) w.step(); const old = [...w.cities]; w.found('晚來'); const c = w.capital('晚來'); assert.ok(old.every((q) => dist(q, c) >= R.apart)); assert.ok(walkable(w.map.land[idx(c.x, c.y)])); assert.throws(() => w.found('晚來')); assert.throws(() => w.found('__proto__')); w.step({ 晚來: [{ do: 'produce', unit: 'worker' }] }); assert.ok(w.nations['晚來'].alive); return `${c.x},${c.y}`; }); assert.equal(new Set(spots).size, 3);
});
test('view shows other people only where one has eyes', () => {
  const w = calm({ seed: 3 }), v = w.view('國1'), e = w.eyes('國1'); assert.ok(v.others.every((o) => e.some(([q, r]) => dist(q, o) <= r))); assert.ok(!JSON.stringify(v.nations).includes('food')); const far = w.squads.find((s) => s.owner !== '國1' && !e.some(([q, r]) => dist(q, s) <= r)); assert.ok(far && !v.others.some((o) => o.x === far.x && o.y === far.y && o.name === far.name && o.owner === far.owner));
});
test('pulling a flag starves whoever stood beyond it', () => {
  const w = calm({ seed: 3 }), c = w.capital('國1'), s = squad(w, '國1', '衛隊'); w.nations['國1'].food = 1e5; Object.assign(s, { x: c.x + 15, y: c.y }); w.flags.push({ x: c.x + 14, y: c.y, owner: '國1' }); w.step(); assert.equal(s.hungry, 0);
  w.flags.length = 0; for (let i = 0; i <= R.ration; i++) w.step(); const hp = s.hp; w.step(); assert.ok(s.hungry > R.ration && s.hp < hp);
});
test('a taken city left unwatched rises, and brings its nation back', () => {
  const w = calm({ seed: 3 }), c = w.capital('國1'); w.squads = w.squads.filter((s) => s.owner !== '國1'); c.by = '國2'; w.fall(c); w.reckon(); assert.equal(w.nations['國1'].alive, false); for (let i = 0; i < R.unrest; i++) w.step(); assert.equal(c.owner, '國1'); assert.equal(w.nations['國1'].alive, true);
});
test('calamities are told of before they come', () => { const w = new War({ seed: 5 }); let seen = 0; for (let i = 0; i < 60; i++) { w.step(); for (const h of w.hazards) if (!h.on) { seen++; assert.ok(h.start > w.round); } } assert.ok(seen > 5); });
test('the world is won only when nobody else is left', () => { const w = calm({ seed: 3 }); assert.equal(w.winner(), null); for (const id of Object.keys(w.nations).slice(1)) w.nations[id].alive = false; assert.equal(w.winner(), '國1'); });
test('an earthquake brings up new ore, and spent mines are gone', () => {
  const w = calm({ seed: 3 }); for (const s of w.map.sites) if (s.kind === 'mine') s.left = 0; const c = w.capital('國1'); w.strike({ kind: 'quake', zh: '地震', x: c.x, y: c.y, r: 11 }); const m = w.map.sites.filter((s) => s.kind === 'mine'); assert.equal(m.length, 1); assert.ok(m[0].left > 0 && dist(m[0], c) <= 11);
});

// an empty plain with sea along the west edge, so that shapes can be drawn on it
const flat = () => { const w = calm({ seed: 3 }); w.map.land.fill(T.plain); for (let y = 0; y < H; y++) w.map.land[idx(0, y)] = T.sea; w.map.springs = []; w.map.sites = []; w.cities = w.cities.slice(0, 2); Object.assign(w.cities[0], { x: 30, y: 30 }); Object.assign(w.cities[1], { x: 80, y: 30 }); w.squads = []; w.works.clear(); w.flags = []; for (const id of Object.keys(w.nations).slice(2)) w.nations[id].alive = false; for (const id of ['國1', '國2']) Object.assign(w.nations[id], { food: 1e5, iron: 1e5 }); w.look(); return w; };
const rounds = (w, n, o) => { let b = w.step(o); for (let i = 1; i < n; i++) w.step(); return b; };

test('a ditch stays dry until it reaches water, and drains again when cut off', () => {
  const w = flat(), l = w.map.land; for (let x = 3; x < 8; x++) l[idx(x, 10)] = T.ditch; flow(w.map); assert.equal(l[idx(5, 10)], T.ditch); l[idx(1, 10)] = l[idx(2, 10)] = T.ditch; flow(w.map); assert.equal(l[idx(7, 10)], T.water); l[idx(4, 10)] = T.plain; flow(w.map); assert.equal(l[idx(3, 10)], T.water); assert.equal(l[idx(7, 10)], T.ditch);
});
test('a canal dug to a city lets it build ships, and a moat keeps walkers out', () => {
  const w = flat(); Object.assign(w.cities[0], { x: 6, y: 30 }); w.addSquad('國1', 'worker', 12, { x: 3, y: 31 }, '河工'); assert.match(w.step({ 國1: [{ do: 'produce', unit: 'ship' }] })['國1'][0].error, /沒有水/);
  assert.deepEqual(rounds(w, 8, { 國1: [{ do: 'dig', squad: '河工', along: [[1, 30], [4, 30]] }] })['國1'], []); assert.equal(w.map.land[idx(4, 30)], T.water); assert.deepEqual(w.step({ 國1: [{ do: 'produce', unit: 'ship' }] })['國1'], []); assert.ok(w.squads.some((s) => s.kind === 'ship'));
  assert.equal(w.passable('soldier', idx(3, 30)), false); w.works.set(idx(3, 30), { kind: 'bridge', owner: '國1', hp: 200 }); assert.equal(w.passable('soldier', idx(3, 30)), true);
});
test('land can be made out of the sea, from the shore only', () => {
  const w = flat(); w.addSquad('國1', 'worker', 12, { x: 1, y: 30 }, '填海'); rounds(w, 3, { 國1: [{ do: 'fill', squad: '填海', x: 0, y: 30 }] }); assert.equal(w.map.land[idx(0, 30)], T.plain);
  for (let x = 0; x < 9; x++) for (let y = 48; y < 56; y++) w.map.land[idx(x, y)] = T.sea; const s = w.squads[0]; Object.assign(s, { x: 9, y: 52 }); w.step({ 國1: [{ do: 'fill', squad: '填海', x: 5, y: 52 }] }); assert.equal(w.map.land[idx(5, 52)], T.sea);
});
test('walls hold back a flood', () => { const w = flat(); for (let y = 0; y < H; y++) w.works.set(idx(2, y), { kind: 'wall', owner: '國1', hp: 400 }); const wet = w.spill({ x: 0, y: 30, r: 11 }, 5); assert.ok(wet.has(idx(1, 30))); assert.ok(!wet.has(idx(3, 30))); w.works.delete(idx(2, 30)); assert.ok(w.spill({ x: 0, y: 30, r: 11 }, 5).has(idx(3, 30))); });
test('ships carry people, and those aboard go down with the ship', () => {
  const w = flat(), v = w.addSquad('國1', 'ship', 2, { x: 0, y: 30 }, '艦隊'); w.addSquad('國1', 'soldier', 10, { x: 1, y: 30 }, '陸戰'); assert.deepEqual(w.step({ 國1: [{ do: 'board', squad: '陸戰', ship: '艦隊' }, { do: 'move', squad: '艦隊', x: 0, y: 45 }] })['國1'], []); const s = squad(w, '國1', '陸戰'); assert.equal(s.y, 45); assert.equal(v.y, 45);
  w.step({ 國1: [{ do: 'land', squad: '陸戰', x: 1, y: 45 }] }); assert.equal(s.x, 1); w.step({ 國1: [{ do: 'board', squad: '陸戰', ship: '艦隊' }] }); v.hp = 0; w.step(); assert.equal(squad(w, '國1', '陸戰'), undefined);
});
test('a letter reaches the one it was sent to and nobody else', () => {
  const w = calm({ seed: 3 }), b = w.step({ 國1: [{ do: 'say', to: '國2', text: '國3 打算打你' }, { do: 'say', to: '國1', text: 'x' }, { do: 'say', to: '國2', text: 'x'.repeat(501) }] }); assert.equal(b['國1'].length, 2); assert.deepEqual(w.view('國2').letters, [{ r: 1, from: '國1', text: '國3 打算打你' }]); for (const id of ['國1', '國3', '國4']) assert.ok(!JSON.stringify(w.view(id)).includes('打算打你')); assert.ok(!JSON.stringify(w.log).includes('打算打你'));
});
test('the figures for those who watch add up', () => { const w = calm({ seed: 3 }); w.step(); const s = w.stats(); assert.equal(s.length, 6); assert.ok(s.every((n) => n.land > 0 && n.workers === 4 && n.soldiers === 3)); assert.ok(s.reduce((t, n) => t + n.share, 0) <= 1); });
test('dividing a stack does not make it hit harder, but coming from more sides does', () => {
  const left = (sizes, at) => { const w = flat(); w.nations['國1'].hostile.add('國2'); w.addSquad('國2', 'worker', 40, { x: 50, y: 50 }, '靶'); sizes.forEach((n, i) => w.addSquad('國1', 'soldier', n, at[i % at.length], `隊${i}`)); w.fields = new Map(); w.tick = 1; w.gather(); w.fight(); return w.squads[0].hp; };
  const e = { x: 49, y: 50 }, one = left([24], [e]); assert.equal(left([8, 8, 8], [e]), one); assert.ok(left([8, 8, 8], [e, { x: 51, y: 50 }, { x: 50, y: 49 }]) < one);
});
test('a city ringed with water can still be reached by filling the moat', () => {
  const w = flat(), l = w.map.land; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Math.max(Math.abs(x), Math.abs(y)) === 2) l[idx(30 + x, 30 + y)] = T.ditch; w.map.springs = [idx(32, 30)]; flow(w.map); assert.equal(l[idx(28, 30)], T.water); w.addSquad('國2', 'soldier', 24, { x: 36, y: 30 }, '攻'); w.step({ 國2: [{ do: 'stance', to: '國1', as: 'hostile' }, { do: 'move', squad: '攻', x: 30, y: 30 }] }); assert.ok(w.view('國2').word.some((t) => t.includes('走不到'))); rounds(w, 1, { 國2: [{ do: 'fill', squad: '攻', x: 32, y: 30 }] }); assert.ok(walkable(l[idx(32, 30)])); rounds(w, 6, { 國2: [{ do: 'move', squad: '攻', x: 30, y: 30 }] }); assert.equal(w.cities.find((c) => c.x === 30).owner, '國2');
});
test('one thing after another: plant a flag, then work; and a new order sweeps the plan away', () => {
  const w = flat(); w.map.sites = [{ id: '礦1', kind: 'mine', x: 42, y: 30, left: 900 }]; w.nations['國1'].known.add('礦1'); w.addSquad('國1', 'worker', 2, { x: 31, y: 30 }, '工'); assert.deepEqual(w.step({ 國1: [{ do: 'build', squad: '工', what: 'flag', x: 42, y: 30 }, { do: 'work', squad: '工', site: '礦1', then: true }] })['國1'], []); w.step(); assert.equal(w.flags.length, 1); assert.equal(squad(w, '國1', '工').order.do, 'work'); assert.ok(w.nations['國1'].income.iron >= 12);
  assert.match(w.step({ 國1: [{ do: 'move', squad: '工', x: 30, y: 30, then: true }] })['國1'][0].error, /不會自己結束/); w.step({ 國1: [{ do: 'move', squad: '工', x: 41, y: 30 }] }); assert.equal(squad(w, '國1', '工').order, null, 'arrived, and free');
});
test('a flag cannot be sent into the mountains, and the nearest good place is named', () => { const w = flat(); w.map.land[idx(35, 30)] = T.mountain; w.addSquad('國1', 'worker', 2, { x: 31, y: 30 }, '工'); assert.match(w.step({ 國1: [{ do: 'build', squad: '工', what: 'flag', x: 35, y: 30 }] })['國1'][0].error, /高山.*最近能用的是 \(34,29\)/); });
test('settlers wait for what they lack, and a wall goes on past the tile it cannot reach', () => {
  const w = flat(), n = w.nations['國1']; Object.assign(n, { food: 0, iron: 100 }); w.addSquad('國1', 'worker', 4, { x: 45, y: 30 }, '移民'); w.step({ 國1: [{ do: 'build', squad: '移民', what: 'city', x: 45, y: 31 }] }); assert.match(n.word.at(-1), /等料中/); assert.equal(squad(w, '國1', '移民').order.do, 'build'); n.food = 500; w.step(); assert.equal(w.citiesOf('國1').length, 2);
  n.iron = 1000; for (const [x, y] of [[33, 27], [32, 26], [33, 26], [34, 26], [32, 27], [34, 27], [32, 28], [33, 28], [34, 28]]) w.map.land[idx(x, y)] = T.mountain; w.addSquad('國1', 'worker', 2, { x: 31, y: 30 }, '牆工'); w.step({ 國1: [{ do: 'build', squad: '牆工', what: 'wall', along: [[33, 27], [33, 32]] }] }); w.step(); assert.equal(w.works.get(idx(33, 32))?.kind, 'wall');
});
test('archers reach over a wall, and are nearly helpless once somebody stands next to them', () => {
  const hurt = (x) => { const w = flat(); w.nations['國1'].hostile.add('國2'); w.works.set(idx(51, 50), { kind: 'wall', owner: '國1', hp: 400 }); w.addSquad('國1', 'archer', 8, { x: 50, y: 50 }, '弓'); const t = w.addSquad('國2', 'soldier', 8, { x, y: 50 }, '敵'); w.tick = 1; w.gather(); w.fight(); return 800 - t.hp; };
  assert.ok(hurt(53) > 0); assert.equal(hurt(56), 0, 'out of reach'); assert.ok(hurt(51) < hurt(53) / 2, 'too close to shoot');
});
test('an engine breaks towers from out of their reach, but harms nobody and takes no city', () => {
  const w = flat(), i = idx(50, 50), s = w.addSquad('國1', 'siege', 3, { x: 57, y: 50 }, '械'); w.nations['國1'].hostile.add('國2'); w.nations['國2'].hostile.add('國1'); w.works.set(i, { kind: 'tower', owner: '國2', hp: 600 }); const t = w.addSquad('國2', 'worker', 5, { x: 56, y: 50 }, '工');
  for (w.tick = 1; w.tick < 50 && w.works.has(i); w.tick++) { w.gather(); w.fight(); } assert.ok(!w.works.has(i)); assert.equal(t.hp, 5 * R.unit.worker.hp); assert.equal(s.hp, 3 * R.unit.siege.hp);
  const c = w.addCity('國2', 50, 50); for (let k = 0; k < 400; k++) { w.gather(); w.fight(); } assert.equal(c.owner, '國2'); assert.ok(c.hp <= 150 && c.hp > 0);
});
