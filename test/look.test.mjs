import test from 'node:test'; import assert from 'node:assert/strict'; import { world, run, must } from './util.mjs'; import { World } from '../src/world.mjs';
const px = { rows: ['.a.', 'aba', '.a.'], colors: { a: '#112233', b: '#ddeeff' } };
test('agents draw what they invent, redraw what exists, and the drawing survives a restart', async () => {
  let w = world(42, false); const a = w.join({ name: 'Ada' }), add = async (content) => { await must(w, a, 'propose', { title: 't', content }); return must(w, a, 'review', { id: w.submissions.at(-1).id, verdict: 'approve', reason: 'ok' }); };
  await add({ items: [{ id: 'arm', tool: 'weapon', dmg: 9, look: px }, { id: 'vest', armor: 0.4 }], blocks: [{ id: 'mast', look: { ...px, size: 3 } }] });
  a.inv.arm = 1; a.inv.vest = 1; const gear = () => w.viewAgents()[0].outfit; assert.deepEqual(gear(), [null, 'arm']); w.takeFrame();
  await add({ patches: [{ kind: 'item', id: 'vest', set: { look: px } }, { kind: 'block', id: 'mast', set: { look: { ...px, size: 2 }, color: '#abcdef' } }] }); assert.deepEqual(gear(), ['vest', 'arm']);
  const reg = w.takeFrame().reg; assert.equal(reg.find((r) => r.block?.id === 'mast').block.look.size, 2); assert.ok(reg.some((r) => r.item?.id === 'vest' && r.item.look));
  w = World.load(w.serialize()); const m = w.blocks[w.blockIdx.mast]; assert.equal(m.look.size, 2); assert.equal(m.color, '#abcdef'); assert.deepEqual(w.items.arm.look.rows, px.rows); assert.deepEqual(gear(), ['vest', 'arm']);
});
test('a malformed drawing is refused with a reason', async () => {
  const w = world(42, false), a = w.join({ name: 'Ada' }); for (const [look, why] of [[{ rows: ['a'], colors: {} }, /沒有「a」/], [{ rows: ['..'], colors: {} }, /空白/], [{ rows: ['a'], colors: { a: 'url(x)' } }, /#rrggbb/], [{ rows: ['a'.repeat(33)], colors: { a: '#000000' } }, /最大 32/], [{ rows: ['a'], colors: { a: '#000000' }, size: 99 }, /size/], ['x', /rows/]]) { const r = await run(w, a, 'propose', { title: 't', content: { items: [{ id: 'qqq', look }] } }); assert.equal(r.ok, false); assert.match(r.text, why); }
});
