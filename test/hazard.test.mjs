import test from 'node:test';
import assert from 'node:assert/strict';
import { world, run, must } from './util.mjs';
import { World } from '../src/world.mjs';
import { DISASTERS } from '../src/hazard.mjs';
const calm = (seed = 42) => { const w = world(seed); w.nature.vars.monsters = 0; w.nature.vars.disasters = 0; return w; };
const pair = (d) => { const w = calm(), a = w.join({ name: 'Ada' }), b = w.join({ name: 'Bo' }); Object.assign(b, { x: (a.x + d) % 512, y: a.y }); a.inbox = []; b.inbox = []; a.heard = []; b.heard = []; return { w, a, b }; };
const wallIn = (w, a, item) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const c = w.at('earth', 0, a.x + dx, a.y + dy); w.set('earth', 0, c.i, Math.max(Math.abs(dx), Math.abs(dy)) === 2 ? { b: item, meta: { owner: a.name } } : { b: 'air' }); } };

test('voices are short; radio needs both ends; planets add delay; news is only what you saw', async () => {
  const { w, a, b } = pair(100); await must(w, a, 'say', { text: 'hello' }); assert.equal(b.inbox.length, 0); assert.equal((await run(w, a, 'say', { text: 'x', to: 'Bo' })).ok, false);
  assert.ok(!(await must(w, b, 'news', {})).text.includes('hello')); assert.ok((await must(w, a, 'news', {})).text.includes('hello'));
  a.inv.radio = 1; await must(w, a, 'say', { text: 'one way' }); assert.equal(b.inbox.length, 0, 'the listener needs a set too'); b.inv.radio = 1; await must(w, a, 'say', { text: 'both' }); assert.ok(b.inbox.some((m) => m.includes('both')));
  b.x = (a.x + 200) % 512; b.inbox = []; await must(w, a, 'say', { text: 'too far' }); assert.equal(b.inbox.length, 0);
  Object.assign(b, { planet: 'moon', x: 20, y: 20 }); const c = w.at('earth', 0, a.x + 1, a.y); w.set('earth', 0, c.i, { b: 'deep_antenna', meta: {} }); await run(w, a, 'say', { text: 'unpowered' }); w.blocks[w.blockIdx.deep_antenna] = { ...w.blocks[w.blockIdx.deep_antenna], demand: 0 };
  await must(w, a, 'say', { text: 'to the moon' }); assert.equal(b.inbox.length, 0); const w2 = World.load(w.serialize()); assert.equal(w2.mail.length, 1); for (let i = 0; i < 241; i++) w.step(); assert.ok(b.inbox.some((m) => m.includes('to the moon'))); assert.ok(!b.inbox.some((m) => m.includes('unpowered')));
});
test('a ghoul breaks wood but not stone', async () => {
  for (const [wall, falls] of [['wood_wall', true], ['stone_wall', false]]) {
    const w = calm(), a = w.join({ name: 'Ada' }); wallIn(w, a, wall); const c = w.at('earth', 0, a.x + 3, a.y); w.set('earth', 0, c.i, { b: 'air' }); w.mobs.push({ id: 1, kind: 'ghoul', planet: 'earth', layer: 0, x: c.x, y: c.y, hp: 9999 }); w.tick = 1700;
    const p = run(w, a, 'wait', { ticks: 500 }); await p; assert.equal(w.at('earth', 0, a.x + 2, a.y).b.id === 'air', falls, wall);
  }
});
test('every disaster runs its course, spares sleepers and containers, survives a restart', async () => {
  for (const kind of Object.keys(DISASTERS)) {
    let w = calm(7); let a = w.join({ name: 'Ada' }), z = w.join({ name: 'Zed' }); Object.assign(z, { x: a.x, y: a.y }); const c = w.at('earth', 0, a.x + 1, a.y); w.set('earth', 0, c.i, { b: 'chest', meta: { owner: 'Ada', inv: { wood: 5 } } });
    const h = w.startHazard(kind, 'earth', a.x, a.y); assert.ok(a.inbox.some((m) => m.includes(h.x))); w = World.load(w.serialize()); a = w.agents.Ada; z = w.agents.Zed; const p = run(w, a, 'wait', { ticks: 1200 }); await p; while (w.tick < h.end + 40 || (w.hazards.length && w.tick < h.end + 2400 * 3)) w.step(); // a swarm that eats well stays longer
    assert.equal(w.hazards.length, 0, kind); assert.equal(z.hp, 100, `${kind} hurt a sleeper`); assert.equal(w.metaAt('earth', 0, c.i).inv.wood, 5, kind); World.load(w.serialize());
  }
});
test('agents can rewrite nature', async () => {
  const w = world(), a = w.join({ name: 'Ada' }); await must(w, a, 'propose', { title: 'peace', content: { rules: [{ title: 'peace', on: 'day', do: [{ set: { var: 'monsters', value: '0' } }] }] } }); await must(w, a, 'review', { id: w.submissions[0].id, verdict: 'approve', reason: 'alone here' });
  assert.equal(w.rate('monsters'), 1); while (w.tick % 2400 !== 1) w.step(); assert.equal(w.rate('monsters'), 0);
});
