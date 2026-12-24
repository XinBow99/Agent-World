import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { world, run, must } from './util.mjs'; import { World } from '../src/world.mjs'; import { Engine } from '../src/engine.mjs'; import { MemoryBus } from '../src/bus.mjs';
const calm = () => { const w = world(42, false), a = w.join({ name: 'Ada' }); w.nature.vars.monsters = w.nature.vars.disasters = 0; return { w, a }; };
const add = async (w, a, content, title = 'x') => { await must(w, a, 'propose', { title, content }); const x = w.submissions.at(-1); await must(w, a, 'review', { id: x.id, verdict: 'approve', reason: 'ok' }); assert.equal(x.status, 'approved'); return x; };

test('a planet with nowhere to land is refused before any fuel burns, instead of hanging the world', async () => {
  const { w, a } = calm(); await add(w, a, { blocks: [{ id: 'my_pad', pad: true }], items: [{ id: 'my_ship', ship: 1 }, { id: 'my_suit', suit: true }, { id: 'my_fuel', thrust: 100 }], planets: [{ id: 'wetworld', name: '水球', air: true, fuel: 10, ground: ['water', 'water'], sea: 'water', hills: 0 }] });
  Object.assign(a.inv, { my_pad: 1, my_ship: 1, my_suit: 1, my_fuel: 5 }); await must(w, a, 'build', { item: 'my_pad' }); const r = await run(w, a, 'launch', { planet: 'wetworld' }); assert.equal(r.ok, false); assert.match(r.text, /沒有可以降落/); assert.equal(a.inv.my_fuel, 5); assert.equal(a.planet, 'earth');
});
test('text fields refuse objects, so a vote can never blow up the world', async () => {
  const { w, a } = calm(); a.inv.flag = 1; await must(w, a, 'build', { item: 'flag' }); await must(w, a, 'found_polity', { name: '甲', procedure: { by: 'vote', ticks: 40 } });
  for (const [op, args] of [['amend', { charter: { toString: 1 } }], ['enact', { title: 't', text: { toString: 1 } }], ['create_office', { title: 'o', duties: [] }]]) { const r = await run(w, a, 'govern', { op, args }); assert.equal(r.ok, false, op); assert.match(r.text, /文字/); }
  const p = w.polityOf(a); p.proposals.push({ id: 'V9', op: 'amend', args: { charter: { toString: 1 } }, by: 'Ada', votes: { Ada: 'yes' }, closes: w.tick + 1, proc: { by: 'vote', ticks: 1, quorum: 0, threshold: 0.5 } }); for (let i = 0; i < 60; i++) w.step(); assert.equal(p.proposals.length, 0, 'one already waiting in an old save is settled harmlessly');
});
test('the engine survives a step that throws', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-')), log = console.error; let n = 0; console.error = () => n++; try { const e = new Engine({ bus: new MemoryBus(), dir, seed: 42 }); e.world.tickMobs = () => { throw new TypeError('boom'); }; const t = e.world.tick; e.tick(); e.tick(); assert.equal(e.world.tick, t + 2); assert.equal(n, 1); } finally { console.error = log; fs.rmSync(dir, { recursive: true }); }
});
test('the first upgrade of an existing world keeps a copy of the save, untouched and only once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-')), log = console.log; console.log = () => {}; try { const w = world(42, false); w.join({ name: 'Ada' }); const raw = w.serialize(), kept = path.join(dir, 'world.before-emergence.json'); fs.writeFileSync(path.join(dir, 'world.json'), raw); const open = () => new Engine({ bus: new MemoryBus(), dir, seed: 1 }), e = open(); assert.equal(fs.readFileSync(kept, 'utf8'), raw); e.tick(); e.save(); open(); assert.equal(fs.readFileSync(kept, 'utf8'), raw); } finally { console.log = log; fs.rmSync(dir, { recursive: true }); }
});
test('repealed goods outlive a long history, and goods an old save already lost do not break their owner', async () => {
  const { w, a } = calm(), x = await add(w, a, { items: [{ id: 'old_coin', name: '古幣' }] }); a.inv.old_coin = 3; await must(w, a, 'propose', { title: 'r', repeal: x.id }); await must(w, a, 'review', { id: w.submissions.at(-1).id, verdict: 'approve', reason: 'ok' });
  for (let i = 0; i < 230; i++) { await must(w, a, 'propose', { title: `s${i}`, standard: 's' }); await must(w, a, 'review', { id: w.submissions.at(-1).id, verdict: 'reject', reason: 'n' }); }
  a.inv.ghost_thing = 1; const q = World.load(w.serialize()), b = q.agents.Ada; assert.equal(q.items.old_coin.zh, '古幣'); assert.equal((await run(q, b, 'status', {})).ok, true); q.hurt(b, 1, 'x'); assert.equal(b.inv.ghost_thing, 1);
});
test('approvals replay in the order they happened', async () => {
  const { w, a } = calm(); for (const [t, v] of [['one', 11], ['two', 22]]) await must(w, a, 'propose', { title: t, content: { physics: [{ id: 'voice', value: v }] } }); const [one, two] = w.submissions.slice(-2);
  await must(w, a, 'review', { id: two.id, verdict: 'approve', reason: 'ok' }); await must(w, a, 'review', { id: one.id, verdict: 'approve', reason: 'ok' }); assert.equal(w.phys('voice'), 11); assert.equal(World.load(w.serialize()).phys('voice'), 11);
});
test('a name that is a trap for JavaScript is refused', () => { const { w } = calm(); assert.throws(() => w.join({ name: '__proto__' }), /name/); });
