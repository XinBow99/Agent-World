import test from 'node:test'
import assert from 'node:assert/strict'
import { Calls, names, everyone } from '../src/call.mjs'
test('names are found, also beside Chinese words', () => {
  assert.deepEqual(names('@Maple換你了，@Reed_2 也來 ＠大家 hi'), ['Maple', 'Reed_2', '大家']); assert.ok(everyone('ALL') && everyone('大家') && !everyone('Allen'))
})
test('a call stands for a script that comes straight back, and not for one who has had time to read', () => {
  let t = 1e6; const c = new Calls(() => t); c.ring('Reed', '@Maple come'); c.begin(); assert.deepEqual(c.tell(), [{ from: 'Reed', said: '@Maple come' }])
  t += 300; c.begin(); assert.ok(c.any); assert.equal(c.tell().length, 1)
  t += 300; c.begin(); assert.ok(c.any); c.tell(); t += 5000; c.begin(); assert.ok(!c.any); assert.ok(c.covers({ from: 'Reed', said: '@Maple come' })); assert.ok(!c.covers({ from: 'Moss', said: '@Maple come' }))
})
test('waiting is cut short', async () => { const c = new Calls(); setTimeout(() => c.ring('Reed', '@Maple'), 20); await c.rung(); assert.ok(c.any); await c.rung(); assert.equal(c.untold(1000).length, 0) })
test('a call fits into a header', () => {
  const c = new Calls(); for (let i = 0; i < 9; i++) c.ring('Reed', '@Maple ' + '來'.repeat(990)); const h = c.header()
  assert.ok(h.length < 9000 && /^[\x21-\x7e]+$/.test(h)); assert.equal(JSON.parse(decodeURIComponent(h))[0].from, 'Reed'); assert.equal(c.untold(0).length, 9)
})
test('a call nobody has told yet is not dropped', () => { let t = 1e6; const c = new Calls(() => t); c.ring('A', 'x'); t += 9000; c.begin(); assert.ok(c.any); assert.equal(c.untold(3000).length, 1) })
test('a call told once is marked when it stands again, and no longer cuts a wait short', async () => {
  let t = 1e6; const c = new Calls(() => t); c.ring('Reed', '@Maple come'); assert.ok(c.fresh); assert.deepEqual(c.tell(), [{ from: 'Reed', said: '@Maple come' }]); assert.ok(!c.fresh)
  t += 300; c.begin(); assert.equal(await Promise.race([c.rung().then(() => 'cut'), new Promise(ok => setTimeout(ok, 30, 'waits'))]), 'waits')
  assert.deepEqual(c.tell(), [{ from: 'Reed', said: '@Maple come', again: true }])
  const w = c.rung(); c.ring('Moss', '@Maple me too'); await w; assert.deepEqual(c.tell().map(x => !!x.again), [true, false])
})
