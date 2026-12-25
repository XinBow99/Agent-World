// What a nation really has: shared things, a treasury that stands somewhere, a book of who owes what, and being told of it.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world, run, must } from './util.mjs'; import { World } from '../src/world.mjs'; import { DAY } from '../src/data.mjs';
const field = async ({ join = true } = {}) => {
  const w = world(42, false); w.awaken(); const [a, b, c] = ['Ada', 'Bob', 'Cat'].map((name) => w.join({ name })); w.nature.vars.monsters = w.nature.vars.disasters = 0; const X = a.x, Y = a.y; for (let dy = -25; dy <= 25; dy++) for (let dx = -25; dx <= 25; dx++) { const q = w.at('earth', 0, X + dx, Y + dy); if (q) w.set('earth', 0, q.i, { g: 'grass', b: 'air' }); } w.mobs = [];
  Object.assign(b, { x: X + 2, y: Y }); Object.assign(c, { x: X, y: Y + 9 }); const put = (dx, dy, id, meta = {}) => { const q = w.at('earth', 0, X + dx, Y + dy); w.set('earth', 0, q.i, { b: id, meta: { owner: 'Ada', ...(id === 'chest' && { inv: Object.create(null) }), ...meta } }); return q; };
  a.inv.flag = 1; await must(w, a, 'build', { item: 'flag', x: X + 1, y: Y + 1 }); const made = await must(w, a, 'found_polity', { name: 'P' }), p = w.polityOf(a); for (const o of [a, b, c]) o.inbox = []; if (join) await must(w, b, 'join_polity', { name: 'P' }); return { w, a, b, c, X, Y, put, p, made };
};
const gov = (w, a, op, args) => must(w, a, 'govern', { op, args });

test('founders and newcomers are told what a nation is, has and lets them do', async () => {
  const { w, a, b, c, p, made, put, X, Y } = await field(); for (const t of [made.text, b.inbox.join()]) for (const k of [/擋不住別人打你/, /dedicate/, /vault/, /donate/, /draw/, /全部政府行為/]) assert.match(t, k);
  a.inbox = []; b.inbox = []; await gov(w, a, 'enact', { title: '不偷', text: '別拿別人的' }); assert.match(b.inbox.join(), /新法律 L\d+「不偷」：別拿別人的/); assert.doesNotMatch(a.inbox.join(), /新法律/);
  put(3, 3, 'chest'); await gov(w, a, 'vault', { x: X + 3, y: Y + 3 }); assert.match(b.inbox.join(), /國庫現在是/); await gov(w, a, 'create_office', { title: '王' }); await gov(w, a, 'amend', { op: 'default', procedure: { by: 'office', offices: ['王'] } }); assert.match(w.brief(p, b), /能直接用 govern 做：沒有/); p.offices.王.holders = ['Ada']; b.inbox = []; await gov(w, a, 'appoint', { who: 'Bob', office: '王' }); assert.match(b.inbox.join(), /全部政府行為/);
  const mine = JSON.parse((await must(w, b, 'polity_info', {})).text), other = JSON.parse((await must(w, c, 'polity_info', { name: 'P' })).text); assert.ok(mine.brief && mine.vault); assert.equal(other.vault, undefined); assert.equal(other.ledger, undefined);
});
test('citizens of an older save are told once when it begins', async () => {
  const { w, a, b, c, p } = await field(); p.treasury.wood = 7; w.nature.em.told = w.nature.em.told.filter((k) => k !== 'commons'); for (const o of [a, b, c]) o.inbox = []; const q = World.load(w.serialize()); q.awaken(); q.announce(); q.announce(); const n = (o) => o.inbox.filter((t) => /國籍是名分/.test(t)).length;
  assert.deepEqual([n(q.agents.Ada), n(q.agents.Bob), n(q.agents.Cat)], [1, 1, 0]); assert.match(q.agents.Ada.inbox.join(), /之前存下的 wood×7/); assert.equal(q.polityOf(q.agents.Ada).treasury.wood, 7);
});
test('a shared wall is quick for every citizen and slow for the rest', async () => {
  const { w, a, b, c, X, Y, put } = await field(); for (const o of [b, c]) o.inv.stone_pickaxe = 3; const time = async (o, dx) => { Object.assign(o, { x: X + dx, y: Y - 4 }); const t = w.tick; await must(w, o, 'demolish', { x: X + dx, y: Y - 5 }); return w.tick - t; };
  for (const d of [0, 3, 6]) put(d, -5, 'stone_wall'); assert.ok(await time(b, 0) > 150, 'a private wall'); assert.equal((await run(w, b, 'dedicate', { x: X + 3, y: Y - 5 })).ok, false, 'not his to give'); assert.match((await must(w, a, 'dedicate', { x: X + 3, y: Y - 5, x2: X + 6, y2: Y - 5 })).text, /×2/); assert.match((await must(w, c, 'inspect', { x: X + 3, y: Y - 5 })).text, /歸 P 共有/);
  assert.ok(await time(b, 3) < 20); assert.ok(await time(c, 6) > 150); assert.match(a.inbox.join(), /牆.*不見了|拆了你在/);
});
test('a shared door lets citizens by, even one just joined, and nobody else', async () => {
  const { w, a, b, c, X, Y, put } = await field({ join: false }); const d = put(5, 5, 'door', { lock: 'x' }); assert.ok(w.barred(b, 'earth', 0, d.i)); await must(w, a, 'dedicate', { x: d.x, y: d.y }); assert.ok(w.barred(b, 'earth', 0, d.i)); await must(w, b, 'join_polity', { name: 'P' }); assert.ok(!w.barred(b, 'earth', 0, d.i)); assert.ok(w.barred(c, 'earth', 0, d.i)); await must(w, b, 'leave_polity', {}); assert.ok(w.barred(b, 'earth', 0, d.i));
});
test('the treasury is a chest: it takes in what was saved before, and anyone who gets there can empty it', async () => {
  const { w, a, b, c, X, Y, put, p } = await field(); p.treasury.wood = 9; a.inv.stone = 5; assert.match((await run(w, a, 'donate', { item: 'stone', count: 5 })).text, /沒有國庫/); assert.match((await run(w, a, 'govern', { op: 'spend', args: { to: 'Bob', item: 'wood', count: 1 } })).text, /沒有國庫/);
  put(3, 3, 'chest', { owner: 'Cat' }); assert.match((await run(w, a, 'govern', { op: 'vault', args: { x: X + 3, y: Y + 3 } })).text, /自己的箱子/); const box = put(4, 3, 'chest'); await gov(w, a, 'vault', { x: X + 4, y: Y + 3 }); assert.equal(w.purse(p).wood, 9); assert.deepEqual(Object.keys(p.treasury), []);
  Object.assign(a, { x: X - 12 }); assert.match((await run(w, a, 'donate', { item: 'stone', count: 5 })).text, /要到國庫/); Object.assign(a, { x: X + 3, y: Y + 4 }); await must(w, a, 'donate', { item: 'stone', count: 5 }); assert.equal(w.purse(p).stone, 5);
  const q = World.load(w.serialize()); q.awaken(); assert.equal(q.purse(q.polityOf(q.agents.Ada)).stone, 5); await must(w, c, 'take', { x: box.x, y: box.y, items: { wood: 9 } }); assert.equal(c.inv.wood, 9); assert.equal(w.purse(p).wood, undefined);
  b.inv.stone_axe = 1; await must(w, b, 'demolish', { x: box.x, y: box.y }); assert.equal(w.vaultAt(p), null); assert.deepEqual(Object.keys(w.purse(p)), []); assert.ok(w.viewPolities()); assert.equal(w.at('earth', 0, box.x, box.y).b.id, 'grave', 'what was inside lies there');
});
test('a grant waits at the treasury until someone comes for it', async () => {
  const { w, a, b, X, Y, put, p } = await field(); put(3, 3, 'chest', { inv: { wood: 6 } }); await gov(w, a, 'vault', { x: X + 3, y: Y + 3 }); b.x = X + 14; await gov(w, a, 'spend', { to: 'Bob', item: 'wood', count: 4 }); assert.equal(b.inv.wood, undefined); assert.equal(w.purse(p).wood, 6); assert.match((await run(w, b, 'draw', {})).text, /要到國庫/); assert.match((await must(w, b, 'status', {})).text, /可向 P 領 wood×4/);
  Object.assign(b, { x: X + 3, y: Y + 4 }); await must(w, b, 'draw', {}); assert.equal(b.inv.wood, 4); assert.equal(w.purse(p).wood, 2); assert.equal((await run(w, b, 'draw', {})).ok, false); await gov(w, a, 'spend', { to: 'Bob', item: 'wood', count: 2 }); assert.equal(b.inv.wood, 6, 'handed over on the spot');
  put(3, 3, 'chest', { inv: { wood: 1 }, pub: p.id }); await gov(w, a, 'enact', { title: '配給', rule: { on: 'day', do: [{ pay: { item: 'wood', amount: '5' } }] } }); Object.assign(b, { x: X + 14 }); for (let i = 0; i < 3; i++) w.lawFire(b, 'day', {}, { polity_override: p }); assert.equal(w.owed(p, 'Bob', 'wood', 'due'), 1, 'never promises more than there is');
});
test('a tax is only written down; paying, minding and forgiving are left to people', async () => {
  const { w, a, b, c, X, Y, put, p } = await field(); assert.match((await gov(w, a, 'enact', { title: '稅', rule: { on: 'gather', do: [{ tax: '1' }] } })).text, /還沒有國庫/); Object.assign(c, { x: X + 10, y: Y + 9 }); const cut = async () => { w.set('earth', 0, w.at('earth', 0, X + 11, Y + 9).i, { b: 'oak' }); const n = c.inv.wood ?? 0; await must(w, c, 'gather', { item: 'wood', count: 1 }); return c.inv.wood - n; };
  await cut(); assert.equal(w.owed(p, 'Cat'), 0, 'nowhere to pay it'); put(3, 3, 'chest'); await gov(w, a, 'vault', { x: X + 3, y: Y + 3 }); const n = await cut(); assert.equal(w.owed(p, 'Cat', 'wood'), n); assert.match((await must(w, c, 'status', {})).text, /欠 P /); assert.match(c.inbox.join(), /用 donate 交/);
  await gov(w, a, 'enact', { title: '欠稅', rule: { on: 'say', if: "owes('wood')>0 && owes()>0", do: [{ deny: '先交' }] } }); assert.match((await run(w, c, 'say', { text: 'hi' })).text, /先交/);
  Object.assign(c, { x: X + 3, y: Y + 4 }); c.inv.wood = n + 2; assert.match((await must(w, c, 'donate', { item: 'wood', count: n + 2 })).text, new RegExp(`抵了欠的 ${n}`)); assert.equal(w.owed(p, 'Cat', 'wood'), 0); assert.equal(w.purse(p).wood, n + 2); assert.ok((await run(w, c, 'say', { text: 'hi' })).ok);
  await gov(w, a, 'punish', { who: 'Cat', fine_item: 'stone', fine_count: 50, reason: 'x' }); assert.equal(w.owed(p, 'Cat', 'stone'), 50); await gov(w, a, 'pardon', { who: 'Cat' }); assert.equal(w.owed(p, 'Cat'), 0); w.knowGoods(); w.removeAgent(c, 'x'); assert.equal(p.ledger.Cat, undefined);
});
test('with the stage off everything is as it was', async () => {
  const { w, a, b, X, Y, p } = await field(); w.awaken({ off: ['commons'] }); a.inv.wood = 5; await must(w, a, 'donate', { item: 'wood', count: 5 }); b.x = X + 14; await gov(w, a, 'spend', { to: 'Bob', item: 'wood', count: 5 }); assert.equal(b.inv.wood, 5); assert.equal(w.brief(p, a), ''); assert.equal((await run(w, a, 'dedicate', { x: X, y: Y })).ok, false);
});
