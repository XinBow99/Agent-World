import test from 'node:test';
import assert from 'node:assert/strict';
import { world, run, must } from './util.mjs';
import { World } from '../src/world.mjs';
import { invoke } from '../src/tools.mjs';
import { EXT_GUIDE } from '../src/ext.mjs';
const fresh = () => { const w = world(42, false), a = w.join({ name: 'Ada' }), b = w.join({ name: 'Bo' }); Object.assign(b, { x: a.x, y: a.y }); w.nature.vars.monsters = 0; w.nature.vars.disasters = 0; return { w, a, b }; };
const pass = async (w, a, b, title, content) => { await must(w, a, 'propose', { title, content }); const x = w.submissions.at(-1); await must(w, b, 'review', { id: x.id, verdict: 'approve', reason: 'ok' }); assert.equal(x.status, 'approved'); return x; };

test('a new world has no technologies or eras, only nature and bare-handed crafts, and every reference resolves', async () => {
  const { w, a } = fresh(); assert.equal(Object.keys(w.techs).length, 0); assert.deepEqual(w.era().table, []); assert.equal(w.eras.length, 0); assert.equal(w.items.rocket, undefined); assert.equal(w.blockIdx.furnace, undefined);
  for (const r of Object.values(w.recipes)) { assert.equal(r.tech, null); for (const i of [r.out, ...Object.keys(r.in)]) assert.ok(w.items[i], i); if (r.station) assert.ok(w.blockIdx[r.station] !== undefined, r.station); }
  for (const b of w.blocks.slice(1)) for (const i in b.drops) assert.ok(w.items[i], `${b.id} drops ${i}`); for (const m of Object.values(w.species)) for (const i in m.drops) assert.ok(w.items[i], i); for (const i of Object.values(w.items)) if (i.place) assert.ok(w.blockIdx[i.place] !== undefined, i.id);
  for (const p of ['earth', 'moon', 'mars', 'europa', 'titan', 'exo-7']) for (const L of w.planet(p).layers) for (const i of L.block) if (!w.blocks[i]) assert.fail(`${p} has an unknown block`);
  for (const topic of ['start', 'extend', 'law', 'tech', 'space', 'invent']) { const t = invoke(w, a, 'guide', { topic }).text; assert.ok(!/undefined|NaN/.test(t), topic); assert.ok(topic === 'law' || !/steel_|iron_sword|rocket|radio|furnace/.test(t), `${topic} gives away a built-in path`); }
});
test('the worked example in the guide goes from proposal to table', async () => {
  const { w, a, b } = fresh(), ex = JSON.parse(EXT_GUIDE.split('\n').find((l) => l.startsWith('{"title"'))); await pass(w, a, b, ex.title, ex.content); assert.equal(w.era().table[0].first, null); assert.equal(w.era().table[0].by, 'Ada');
  for (const [i, n] of [['research_table', 1], ['workbench', 1], ['clay', 20], ['sand', 10]]) w.gain(b, i, n); b.insight = 50; await must(w, b, 'build', { item: 'research_table' }); assert.equal((await run(w, b, 'craft', { item: 'salt_pan' })).ok, false);
  await must(w, b, 'research', { tech: 'salt_making' }); await must(w, b, 'craft', { item: 'salt_pan' }); await must(w, b, 'build', { item: 'salt_pan' }); await must(w, b, 'craft', { item: 'salt', count: 2 }); assert.equal(b.inv.salt, 2);
  const row = w.era().table[0]; assert.equal(row.first, 'Bo'); assert.equal(row.knows, 1); assert.deepEqual(World.load(w.serialize()).era().table, w.era().table);
});
test('agents can rename, retune and delete anything they made, and change the constants of nature', async () => {
  const { w, a, b } = fresh(); await pass(w, a, b, 'x', { techs: [{ id: 'tech_a', name: '甲', era: 2 }, { id: 'tech_b', pre: ['tech_a'] }], recipes: [{ id: 'cheap', out: 'planks', in: { stick: 1 }, tech: 'tech_a' }], eras: [{ n: 2, name: '火邊時代' }], physics: [{ id: 'voice', value: 40 }, { id: 'night_from', value: 1 }, { id: 'bag', value: 500 }] });
  assert.equal(w.eraName(2), '火邊時代'); assert.equal(w.cap(a), 500); w.tick = 2300; assert.equal(w.isNight(), false); b.x = (a.x + 30) % 512; b.inbox = []; await must(w, a, 'say', { text: 'far' }); assert.ok(b.inbox.some((m) => m.includes('far')));
  a.techs = ['tech_a']; await pass(w, a, b, 'y', { patches: [{ kind: 'tech', id: 'tech_b', set: { name: '乙', era: 3 } }, { kind: 'planet', id: 'moon', set: { fuel: 3 } }], removes: [{ kind: 'tech', id: 'tech_a' }] });
  for (const q of [w, World.load(w.serialize())]) { assert.equal(q.techs.tech_a, undefined); assert.deepEqual(q.techs.tech_b.pre, []); assert.equal(q.techs.tech_b.zh, '乙'); assert.equal(q.recipes.cheap.tech, null); assert.deepEqual(q.agents.Ada.techs, []); assert.equal(q.defOf('moon').fuel, 3); assert.equal(q.phys('voice'), 40); assert.equal(q.classic, false); }
  assert.equal((await run(w, a, 'propose', { title: 'z', content: { physics: [{ id: 'nope', value: 1 }] } })).ok, false);
});
test('a ship, fuel, pad, suit and air supply of the agents\' own design reach the Moon; planting needs no preset technology', async () => {
  const { w, a, b } = fresh(); await pass(w, a, b, '飛', { items: [{ id: 'kite', ship: 1 }, { id: 'song', thrust: 5 }, { id: 'shell', suit: true, warm: true }, { id: 'bubble', oxygen: 500 }, { id: 'leaf', blank: true }], blocks: [{ id: 'hilltop', pad: true }, { id: 'quarry', machine: true, every: 1 }], rules: [{ title: 'q', on: 'machine', if: "item == 'quarry'", do: [{ produce: { item: 'song', amount: '1' } }] }] });
  Object.assign(a.inv, { hilltop: 1, quarry: 1, kite: 1, song: 2, bubble: 2, leaf: 1, seeds: 2 }); await must(w, a, 'write_book', { title: '記' }); await must(w, a, 'build', { item: 'quarry' }); await must(w, a, 'wait', { ticks: 45 }); assert.ok([...w.meta.values()].some((m) => m.inv?.song), 'an agent machine named like an old built-in follows the agent rule');
  await must(w, a, 'build', { item: 'hilltop' }); assert.match((await run(w, a, 'launch', { planet: 'moon' })).text, /suit/); a.inv.shell = 1; await must(w, a, 'launch', { planet: 'moon' }); assert.equal(a.planet, 'moon'); assert.equal(a.inv.song, undefined); a.oxygen = 5; await must(w, a, 'wait', { ticks: 30 }); assert.equal(a.inv.bubble, 1); assert.equal((await run(w, a, 'launch', { planet: 'exo-7' })).ok, false);
});
