import test from 'node:test';
import assert from 'node:assert/strict';
import { world, run, must } from './util.mjs';
import { World } from '../src/world.mjs';
import { DAY } from '../src/data.mjs';
import { generate } from '../src/gen.mjs';
const mk = (names = ['Ada']) => { const w = world(42, false); w.awaken(); w.climateFrom = null; w.nature.vars.monsters = 0; w.nature.vars.disasters = 0; return [w, ...names.map((name) => w.join({ name }))]; };
const when = (w, season, night = false) => { const y = w.phys('year'); w.tick = Math.floor((y * (season + 0.5)) / 4) * DAY + (night ? 2000 : 600); w.airSlot = null; };
/** A tile of this biome with nothing in reach that would change how it feels. */
const spot = (w, biome, ok = () => true) => { const P = w.planet('earth'); for (let i = 0; i < P.w * P.h; i += 3) { const c = w.at('earth', 0, i % P.w, Math.floor(i / P.w)); if (c.biome === biome && !c.bid && !c.g.water && ok(c) && !w.waterBy('earth', 0, c.x, c.y, 3) && !w.room('earth', 0, c.x, c.y)) return c; } throw new Error(biome); };
const clear = (w, X, Y, r = 3) => { for (let y = Y - r; y <= Y + r; y++) for (let x = X - r; x <= X + r; x++) w.set('earth', 0, w.at('earth', 0, x, y).i, { b: 'air' }); };

test('the map itself is unchanged, and worlds without the stages keep the old rules', () => {
  const w = world(42, false), a = w.join({ name: 'A' }), c = spot(w, 'desert'); Object.assign(a, { x: c.x, y: c.y }); assert.equal(w.mix(() => 7, () => 9), 7); assert.equal(w.grade('earth', 1, 5, 5, 'iron_vein'), 1); assert.equal(w.virgin('earth', 0, c.i), 70); assert.equal(w.airText(a), ''); assert.equal(w.iced('earth', 0, 1), false); assert.equal(w.parched('earth', 0, c), false);
  const P = generate(w.defOf('earth'), 42, (b) => w.blockIdx[b]); assert.equal(P.temp.length, P.w * P.h); assert.ok([...P.temp, ...P.wet].every(Number.isFinite));
});
test('a rule that is setting in lies between the old one and the new', () => { const [w] = mk(); w.nature.em.from = w.tick - 4 * DAY; assert.ok(Math.abs(w.em('air') - 0.5) < 0.01); assert.equal(Math.round(w.mix(() => 0, () => 10)), 5); });
test('places differ: heat, damp, frost, soil and rot follow from where a tile lies', () => {
  const [w] = mk(), at = (b) => { const c = spot(w, b); return { c, ...w.airAt('earth', 0, c.x, c.y), rot: w.rotRate('earth', 0, c.x, c.y), soil: w.virgin('earth', 0, c.i) }; }; when(w, 1);
  const J = at('jungle'), D = at('desert'), T = at('tundra'), I = at('ice_cap'); assert.ok(D.t > 26 && J.t > 24 && T.t < 18 && I.t < T.t, JSON.stringify([D.t, J.t, T.t, I.t])); assert.ok(J.w > D.w + 0.15); assert.ok(J.rot > D.rot * 1.5 && D.rot > T.rot * 0.9); assert.ok(at('forest').soil > T.soil);
  const day = w.airAt('earth', 0, D.c.x, D.c.y).t; when(w, 1, true); assert.ok(day - w.airAt('earth', 0, D.c.x, D.c.y).t > 8, 'dry nights are cold'); when(w, 3); assert.ok(at('taiga').t < 0); assert.ok(w.growthAt('earth', 0, T.c.x, T.c.y, 0) > 2 * w.growthAt('earth', 0, J.c.x, J.c.y, 0)); assert.ok(w.airAt('earth', 1, T.c.x, T.c.y).t > 4, 'the ground keeps an even temperature');
});
test('cold and heat act on every creature by its own nature, and coats, walls and fires help', () => {
  const [w, a] = mk(), c = spot(w, 'tundra'); when(w, 3, true); clear(w, c.x, c.y); Object.assign(a, { x: c.x, y: c.y }); a.inv = Object.create(null); const bare = w.exposure(a).cold; assert.ok(bare > 0.5); a.inv.hide_coat = 1; const coat = w.exposure(a).cold; assert.ok(coat < bare); a.inv = Object.create(null);
  const put = (x, y, b, meta) => w.set('earth', 0, w.at('earth', 0, x, y).i, { b, meta }); put(c.x + 1, c.y, 'campfire', { until: w.tick + 9999 }); const fire = w.exposure(a).cold; assert.ok(fire < bare); for (let d = -2; d <= 2; d++) for (const [x, y] of [[d, -2], [d, 2], [-2, d], [2, d]]) put(c.x + x, c.y + y, 'stone_wall', {}); assert.equal(w.exposure(a).cold, 0, 'a warm house');
  const o = spot(w, 'tundra', (q) => Math.abs(q.x - c.x) > 40), m = (kind) => w.exposure({ kind, planet: 'earth', layer: 0, x: o.x, y: o.y, inv: {} }).cold; assert.ok(m('lizard') > m('sheep') && m('sheep') > m('wolf')); assert.equal(m('golem'), 0); assert.ok(!w.atEase('lizard', 'earth', 0, o.x, o.y));
});
test('kept beasts suffer the weather, wild ones move on, and nobody loses any while away', () => {
  const [w, a] = mk(), c = spot(w, 'tundra'); when(w, 3, true); clear(w, c.x, c.y); Object.assign(a, { x: c.x, y: c.y, lastActive: w.tick }); const m = (o) => { const q = { id: ++w.seq, kind: 'sheep', planet: 'earth', layer: 0, x: c.x + 1, y: c.y, hp: 12, ...o }; w.mobs.push(q); return q; }, mine = m({ owner: 'Ada' }), wild = m({}); a.lastActive = -9999; w.tick -= w.tick % 20; for (let i = 0; i < 5; i++, w.tick += 20) w.tickAir(); assert.equal(mine.hp, 12);
  for (let i = 0; i < 100 && (mine.hp > 0 || wild.hp > 0); i++, w.tick += 20) { a.lastActive = w.tick; w.tickAir(); } assert.ok(mine.hp <= 0 && wild.hp <= 0); assert.match(a.inbox.join(), /冷得發抖/); assert.match(a.inbox.join(), /凍死了/);
});
test('ice carries people, a thaw does not trap them, and dry ponds come back', async () => {
  const [w, a] = mk(), P = w.planet('earth'), ponds = []; for (let i = 0; i < P.w * P.h; i++) { const c = w.at('earth', 0, i % P.w, Math.floor(i / P.w)); if (c.g.id === 'fresh_water') ponds.push(c); } when(w, 3); const f = ponds.find((c) => w.iced('earth', 0, c.i)); assert.ok(f); assert.ok(w.fordable(a, f.i)); Object.assign(a, { x: f.x, y: f.y }); when(w, 1); assert.ok(!w.iced('earth', 0, f.i)); assert.ok(w.path(a, f.x + 6, f.y, 3), 'swims ashore'); const shore = spot(w, 'grassland'); Object.assign(a, { x: shore.x, y: shore.y }); assert.ok(!w.fordable(a, f.i));
  const dry = () => ponds.filter((c) => w.dried('earth', 0, c)).length, hot = dry(); when(w, 3); const cold = dry(); assert.ok(hot > cold && hot < ponds.length * 0.4, `${hot} ${cold} ${ponds.length}`);
});
test('the same ore is rich in one district and poor in another', async () => {
  const [w, a] = mk(), g = []; for (let x = 0; x < 512; x += 40) for (let y = 0; y < 240; y += 40) g.push(w.grade('earth', 0, x, y, 'iron_vein')); const mean = g.reduce((s, v) => s + v, 0) / g.length; assert.ok(Math.max(...g) > 1.8 && Math.min(...g) < 0.45 && mean > 0.75 && mean < 1.25, `${mean}`);
  const sum = (v) => { let n = 0; w.grade = () => v; for (let i = 0; i < 300; i++) { const got = { iron_ore: 2 }; w.refine(a, { b: { rock: true, id: 'iron_vein' }, x: 0, y: 0 }, got); n += got.iron_ore ?? 0; } delete w.grade; return n / 300; }; assert.ok(Math.abs(sum(0.4) - 0.8) < 0.15 && Math.abs(sum(2) - 4) < 0.01);
  const t = w.at('earth', 0, a.x + 1, a.y); w.set('earth', 0, t.i, { b: 'iron_vein' }); assert.match((await must(w, a, 'inspect', { x: t.x, y: t.y })).text, /品位 \d+%/); assert.match((await must(w, a, 'status', {})).text, /🌡-?\d+°.*濕度 \d+%/);
});
test('crops grow, wither and are watered by the same air; hardy kinds stand more', async () => {
  const [w, a] = mk(), c = spot(w, 'taiga'); when(w, 3, true); clear(w, c.x, c.y); const [risk, why] = w.wither('earth', 0, c, {}); assert.ok(risk > 0.1); assert.equal(why, '低溫凍死'); w.items.rye = { ...w.items.seeds, id: 'rye', hardy: 0.9 }; assert.ok(w.wither('earth', 0, c, { crop: 'rye' })[0] < risk); when(w, 1); assert.equal(w.wither('earth', 0, c, {})[0], 0);
  when(w, 0); const g = spot(w, 'grassland', (q) => w.planet('earth').wet[q.i] < 0.3 && !w.parched('earth', 0, { x: q.x + 2, y: q.y })), slow = w.growthAt('earth', 0, g.x, g.y, 0); w.set('earth', 0, w.at('earth', 0, g.x + 2, g.y).i, { g: 'fresh_water', b: 'air' }); w.airSlot = null; assert.ok(w.growthAt('earth', 0, g.x, g.y, 0) < slow, 'water nearby helps');
  const q = World.load(w.serialize()); q.awaken(); q.climateFrom = null; assert.equal(q.airAt('earth', 0, g.x, g.y).mean, w.airAt('earth', 0, g.x, g.y).mean); assert.ok(!w.serialize().includes('airMemo')); assert.ok(w.likely(['blizzard', 'storm'], 'earth', spot(w, 'jungle').x, spot(w, 'jungle').y).every((k) => k !== 'blizzard'));
});
