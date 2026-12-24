import test from 'node:test'; import assert from 'node:assert/strict'; import { world, run, must } from './util.mjs'; import { World } from '../src/world.mjs';
const setup = () => { const w = world(42, false), P = w.planet('earth'), o = {}; for (const n of ['King', 'Rebel', 'Ally']) o[n] = w.join({ name: n }); Object.assign(w.nature.vars, { monsters: 0, disasters: 0 }); w.tick = 2400 * 3 + 600; const X = o.King.x, Y = o.King.y;
  for (let dy = -14; dy <= 14; dy++) for (let dx = -40; dx <= 40; dx++) { const i = (Y + dy) * P.w + ((X + dx + P.w) % P.w); P.layers[0].ground[i] = P.layers[0].ground[Y * P.w + X]; w.set('earth', 0, i, { b: 'air' }); }
  const put = (dx, dy, b, meta = {}) => w.set('earth', 0, (Y + dy) * P.w + X + dx, { b, meta }), at = (a, dx, dy) => Object.assign(a, { x: X + dx, y: Y + dy, lastActive: w.tick }); put(0, 1, 'flag', { owner: 'King' }); at(o.King, 0, 0); return { w, ...o, X, Y, put, at }; };
const gov = (w, a, op, args) => must(w, a, 'govern', { op, args });
test('a throne for life, any term, unanimous votes', async () => {
  const { w, King, Ally, at } = setup(); await must(w, King, 'found_polity', { name: 'K' }); at(Ally, 1, 0); await must(w, Ally, 'join_polity', { name: 'K' });
  await gov(w, King, 'create_office', { title: '國王', selection: 'election', term_days: 0 }); await gov(w, King, 'create_office', { title: '百年', term_days: 36500 }); const p = Object.values(w.polities)[0], e = p.elections[0]; await must(w, King, 'run_for_office', { office: '國王' }); await must(w, King, 'vote', { id: e.id, choice: 'King' }); w.tick = e.closes; w.tickPolities();
  assert.deepEqual(p.offices['國王'].holders, ['King']); const q = Object.values(World.load(w.serialize()).polities)[0]; assert.ok(q.offices['國王'].nextElection > 1e12); w.tick += 2400 * 50; w.tickPolities(); assert.equal(p.elections.length, 0);
  assert.equal((await run(w, King, 'govern', { op: 'create_office', args: { title: 'x', term_days: -1 } })).ok, false);
  await gov(w, King, 'amend', { op: 'default', procedure: { by: 'vote', ticks: 5, quorum: 0, threshold: 1 } }); const id = () => p.proposals.at(-1)?.id; await gov(w, King, 'set_var', { var: 'a', value: 1 }); assert.equal(p.vars.a, undefined); await must(w, Ally, 'vote', { id: id(), choice: 'yes' }); assert.equal(p.vars.a, 1); await gov(w, King, 'set_var', { var: 'a', value: 2 }); await must(w, Ally, 'vote', { id: id(), choice: 'no' }); assert.equal(p.vars.a, 1); assert.equal(p.proposals.length, 0);
});
test('rebels may raise a flag inside a realm; the nearest flag holds the ground; war starts at once', async () => {
  const { w, King, Rebel, X, Y, put, at } = setup(); await must(w, King, 'found_polity', { name: 'K' }); at(Rebel, 0, 2); assert.equal((await run(w, Rebel, 'found_polity', { name: 'R' })).ok, false, 'one flag, one realm'); put(10, 0, 'flag', { owner: 'Rebel' }); at(Rebel, 9, 0); await must(w, Rebel, 'found_polity', { name: 'R' });
  assert.equal(w.polityAt('earth', X + 9, Y).name, 'R'); assert.equal(w.polityAt('earth', X + 1, Y).name, 'K'); const k = w.polityOf(King), r = w.polityOf(Rebel); await gov(w, King, 'declare', { kind: 'war', target: 'R', text: '開戰' }); assert.ok(w.atWar(k, r) && w.atWar(r, k));
  w.flagFell(King, { x: X + 10, y: Y }); assert.equal(w.polities[r.id], undefined); assert.equal(w.polityAt('earth', X + 9, Y).name, 'K');
});
test('detention without walls holds nobody; a cell does, and people can be seized abroad', async () => {
  const { w, King, Rebel, X, Y, put, at } = setup(); await must(w, King, 'found_polity', { name: 'K' }); at(Rebel, 12, 0); await gov(w, King, 'punish', { who: 'Rebel', jail: 9999 }); assert.equal(Rebel.jail.until, w.tick + 9999); await must(w, Rebel, 'move_to', { x: X + 20, y: Y }); assert.equal(Rebel.x, X + 20);
  for (let d = -1; d <= 1; d++) for (const [x, y] of [[d, -1], [d, 1], [-1, d], [1, d]]) put(-6 + x, -6 + y, 'stone_wall', { owner: 'King' }); King.lastActive = w.tick; const g = { op: 'punish', args: { who: 'Rebel', jail: 500, x: X - 6, y: Y - 6 } }; assert.equal((await run(w, King, 'govern', { op: 'punish', args: { who: 'Rebel', jail: 5 } })).ok, false); assert.equal((await run(w, King, 'govern', g)).ok, false, 'nobody near them'); at(King, 19, 0); await must(w, King, 'govern', g); assert.ok(w.held(Rebel)); assert.equal((await run(w, Rebel, 'respawn', {})).ok, false);
});
test('anyone can rewrite a sign, and the owner learns of it', async () => {
  const { w, King, Rebel, X, Y, put, at } = setup(); put(3, 3, 'sign', { owner: 'King', text: 'a' }); at(Rebel, 3, 2); await must(w, Rebel, 'configure', { x: X + 3, y: Y + 3, text: 'b' }); assert.equal(w.metaAt('earth', 0, (Y + 3) * w.planet('earth').w + X + 3).text, 'b'); assert.match(King.inbox.join(), /Rebel 改動了/);
});
test('authors may approve their own work until the agents forbid it', async () => {
  const { w, King, Ally } = setup(), item = (id) => ({ title: id, content: { items: [{ id, name: id }] } }), last = () => w.submissions.at(-1), ok = (a) => run(w, a, 'review', { id: last().id, verdict: 'approve', reason: '自審' });
  await must(w, King, 'propose', item('ram')); assert.equal((await ok(King)).ok, true); assert.ok(w.items.ram); await must(w, King, 'propose', { title: '禁止自審', review: { approvals: 1, self: false } }); await ok(Ally); assert.equal(w.reviewProc.self, false);
  await must(w, King, 'propose', item('bow')); assert.equal((await ok(King)).ok, false); assert.equal((await ok(Ally)).ok, true); assert.equal(World.load(w.serialize()).reviewProc.self, false);
});
