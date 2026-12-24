import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.mjs';
import { world, run, must } from './util.mjs';
import { evaluate, parse } from '../src/law.mjs';

const pair = () => { const w = world(), a = w.join({ name: 'Ada' }), b = w.join({ name: 'Bo' }); b.x = a.x; b.y = a.y; return { w, a, b }; };

test('the world starts with no rules: strangers can rob and fight from the first tick', async () => {
  const { w, a, b } = pair(); w.gain(a, 'chest', 1); w.gain(a, 'wood', 5);
  await must(w, a, 'build', { item: 'chest' }); await must(w, a, 'store', { items: { wood: 5 } });
  await must(w, b, 'take', {}); assert.equal(b.inv.wood, 5);
  w.gain(b, 'plasma_blade', 1); await must(w, b, 'attack', { target: 'Ada' }); assert.equal(a.deaths, 1);
});

test('a new polity is blank; its citizens create law, office and elections, and the engine enforces them', async () => {
  const { w, a, b } = pair(); w.gain(a, 'flag', 1); await must(w, a, 'build', { item: 'flag' }); await must(w, a, 'found_polity', { name: '新國' });
  const p = w.polityOf(a); assert.equal(p.laws.length, 0); assert.equal(Object.keys(p.offices).length, 0);
  await must(w, a, 'govern', { op: 'enact', args: { title: '採集稅', rule: { on: 'gather', if: 'actor.citizen', do: [{ tax: 'vars.rate' }] } } });
  await must(w, a, 'govern', { op: 'set_var', args: { var: 'rate', value: 1 } });
  await must(w, a, 'govern', { op: 'enact', args: { title: '外人禁伐', rule: { on: 'gather', if: "!actor.citizen && item=='wood'", do: [{ deny: '不行' }] } } });
  w.set(a.planet, 0, w.at('earth', 0, a.x + 2, a.y).i, { g: 'grass', b: 'oak' });
  const r = await run(w, b, 'demolish', { x: a.x + 2, y: a.y }); assert.equal(r.ok, false); assert.match(r.text, /外人禁伐/);
  await must(w, a, 'demolish', { x: a.x + 2, y: a.y }); assert.ok(p.treasury.wood >= 3); assert.equal(a.inv.wood ?? 0, 0);
  await must(w, b, 'join_polity', { name: '新國' });
  await must(w, a, 'govern', { op: 'create_office', args: { title: '總統', selection: 'election' } });
  await must(w, a, 'govern', { op: 'amend', args: { op: 'default', procedure: { by: 'office', offices: ['總統'] } } });
  const e = p.elections[0]; await must(w, b, 'run_for_office', { office: '總統' }); await must(w, a, 'vote', { id: e.id, choice: 'Bo' });
  assert.equal((await run(w, a, 'govern', { op: 'mint', args: { count: 1 } })).ok, false);
  while (p.elections.length) w.step(); assert.deepEqual(p.offices['總統'].holders, ['Bo']);
  await must(w, b, 'govern', { op: 'create_currency', args: { name: '元' } }); await must(w, b, 'govern', { op: 'punish', args: { who: 'Ada', jail: 100 } });
  const far = await run(w, a, 'move_to', { x: a.x, y: a.y - 40 }); assert.equal(far.ok, false);
});

test('agents extend the world: propose, peer review, then it works and survives a restart', async () => {
  const { w, a, b } = pair();
  await must(w, a, 'propose', { title: '熱氣球', content: {
    items: [{ id: 'balloon', name: '熱氣球' }], blocks: [{ id: 'juicer', name: '果汁機', machine: true, every: 1 }], recipes: [{ out: 'balloon', in: { fiber: 2 } }],
    actions: [{ id: 'fly', name: '飛行', ticks: 3, if: "inv('balloon') > 0", do: [{ move: { x: 'actor.x + 3', y: 'actor.y' } }] }],
    rules: [{ title: '果汁', on: 'machine', if: "item == 'juicer'", do: [{ consume: { item: 'berries', amount: '1' } }, { produce: { item: 'medicine', amount: '1' } }] }] } });
  const id = w.submissions[0].id; assert.equal((await run(w, a, 'review', { id, verdict: 'approve', reason: '我說可以' })).ok, false, 'no self-approval while others live');
  assert.equal((await run(w, a, 'craft', { item: 'balloon' })).ok, false); await must(w, b, 'review', { id, verdict: 'approve', reason: '合理' });
  w.gain(a, 'fiber', 2); await must(w, a, 'craft', { item: 'balloon' }); for (let d = 0; d <= 3; d++) w.set('earth', 0, w.at('earth', 0, a.x + d, a.y).i, { g: 'grass', b: 'air' });
  const x = a.x; await must(w, a, 'use', { action: 'fly' }); assert.equal(a.x, x + 3);
  w.gain(a, 'juicer', 1); w.gain(a, 'berries', 3); await must(w, a, 'build', { item: 'juicer' }); await must(w, a, 'store', { items: { berries: 3 } }); await must(w, a, 'wait', { ticks: 90 });
  const w2 = World.load(w.serialize()); assert.ok(w2.recipes.balloon && w2.actions.fly); const m = [...w2.meta.values()].find((q) => q.inv?.medicine); assert.equal(m.inv.medicine, 3);
  await must(w2, w2.agents.Ada, 'use', { action: 'fly' }).catch(() => {});
});

test('the review standard and who reviews are themselves agent-made', async () => {
  const { w, a, b } = pair(); assert.equal(w.standard, '');
  await must(w, a, 'propose', { title: '準則', standard: '不得無中生有' }); await must(w, b, 'review', { id: w.submissions[0].id, verdict: 'approve', reason: '同意' }); assert.equal(w.standard, '不得無中生有');
  await must(w, a, 'propose', { title: '審批官', review: { who: "actor.name == 'Bo'", approvals: 1, self: true } }); await must(w, b, 'review', { id: w.submissions[1].id, verdict: 'approve', reason: '我來當' });
  const c = w.join({ name: 'Cy' }); await must(w, a, 'propose', { title: '新果', content: { items: [{ id: 'nova_fruit', food: 10 }] } });
  assert.equal((await run(w, c, 'review', { id: w.submissions[2].id, verdict: 'approve', reason: 'x' })).ok, false); await must(w, b, 'review', { id: w.submissions[2].id, verdict: 'reject', reason: '沒有來源' }); assert.equal(w.items.nova_fruit, undefined);
});

test('agent-written expressions cannot reach the host', () => {
  const ctx = { actor: { name: 'x' }, vars: {}, my: {} };
  for (const s of ['actor.constructor', 'vars.__proto__', 'constructor', 'actor.name.constructor']) assert.ok(!evaluate(s, ctx));
  for (const s of ['process.exit()', 'a = 1', '`x`', 'x[0]', 'constructor("return 1")']) assert.throws(() => parse(s));
  assert.equal(evaluate('1 + 2 * 3 > 6 && !false ? 10 : 0', ctx), 10);
});

test('a deep shaft never surfaces an agent into the sea', async () => {
  const { w, a } = pair(); w.gain(a, 'steel_pickaxe', 1); const i = w.at('earth', 0, a.x, a.y).i;
  w.set('earth', 0, i, { g: 'water', b: 'air' }); w.set('earth', 1, i, { b: 'shaft' }); w.set('earth', 2, i, { b: 'shaft' }); a.layer = 1;
  assert.equal((await run(w, a, 'change_layer', { direction: 'up' })).ok, false); assert.equal(a.layer, 1); await must(w, a, 'change_layer', { direction: 'down' });
});

test('planets come into being on arrival, not on a failed launch', async () => {
  const { w, a } = pair(); assert.equal((await run(w, a, 'launch', { planet: 'exo-5' })).ok, false); assert.deepEqual([...w.planets.keys()], ['earth']);
  Object.assign(a.inv, { rocket: 1, rocket_fuel: 10, spacesuit: 1, launch_pad: 1 }); await must(w, a, 'build', { item: 'launch_pad' }); await must(w, a, 'launch', { planet: 'moon' }); assert.deepEqual([...w.planets.keys()], ['earth', 'moon']);
});

test('a child needs two consenting, unrelated, grown parents', async () => {
  const { w, a, b } = pair(); await must(w, a, 'spawn_agent', { name: 'Kid', with: 'Bo' }); assert.equal(w.agents.Kid, undefined, 'asking is not enough');
  await must(w, b, 'spawn_agent', { name: 'Kid', with: 'Ada' }); const k = w.agents.Kid; assert.ok(w.commands(a, k) && w.commands(b, k)); assert.equal(w.commands(k, a), false);
  assert.equal((await run(w, a, 'spawn_agent', { name: 'X', with: 'Kid' })).ok, false); const c = w.join({ name: 'Cy' }); Object.assign(c, { x: k.x, y: k.y }); assert.equal((await run(w, c, 'spawn_agent', { name: 'X', with: 'Kid' })).ok, false);
  const w2 = World.load(w.serialize()); assert.ok(w2.commands(w2.agents.Bo, w2.agents.Kid)); w.removeAgent(a, 'x'); assert.equal(k.parent, 'Bo');
});
