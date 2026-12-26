import test from 'node:test'
import assert from 'node:assert/strict'
import { Worker, MessageChannel } from 'node:worker_threads'
function run(code, reply = () => ({ value: {} }), args) {
  const flag = new SharedArrayBuffer(4), lock = new Int32Array(flag), { port1, port2 } = new MessageChannel(), asked = [], logs = []
  const w = new Worker(new URL('../src/cell.mjs', import.meta.url), { workerData: { code, args, flag, port: port2 }, transferList: [port2], env: {} })
  port1.on('message', m => { asked.push(m); port1.postMessage(reply(m)); Atomics.store(lock, 0, 1); Atomics.notify(lock, 0) })
  return new Promise((ok, no) => { w.on('error', no); w.on('message', m => { if (m.log) logs.push(m.log); if (m.done) { port1.close(); w.terminate(); ok({ ...m, asked, logs }) } }) })
}
test('loops call the hands in order', async () => {
  const r = await run('for (let i=0;i<3;i++) dig(i,0,0); log("hi",{a:1}); return args.n+1', undefined, { n: 4 })
  assert.deepEqual(r.asked.map(m => [m.op, m.a.x]), [['dig', 0], ['dig', 1], ['dig', 2]])
  assert.equal(r.value, 5); assert.deepEqual(r.logs, ['hi {"a":1}'])
})
test('nothing of the machine is in reach', async () => {
  const r = await run('return ["process","require","fetch","Worker","__send","setTimeout","std","os"].filter(k => k in globalThis)')
  assert.deepEqual(r.value, [])
  const e = await run('return dig.constructor("return typeof process")()'); assert.equal(e.value, 'undefined')
  assert.match((await run('return import("fs")')).error ?? 'none', /none|import/)
})
test('an endless loop is ended', { timeout: 15000 }, async () => {
  assert.match((await run('while(true){}')).error, /3 seconds/)
  assert.match((await run('while(true){try{while(true){}}catch(e){}}')).error, /3 seconds/)
})
test('memory is bounded', async () => { assert.ok((await run('let a=[];while(true)a.push(new Array(1e5).fill(1))')).error) })
test('a failed act is an error with its line; empty air is only false', async () => {
  const r = await run('\nplace(1,2,3,"stone")', () => ({ error: 'you have no stone' })); assert.match(r.error, /you have no stone.*line 2/)
  assert.equal((await run('return dig(1,2,3)', () => ({ error: 'nothing to dig there (air)' }))).value, false)
  assert.equal((await run('return place(1,2,3,"stone[a=b]")', () => ({ error: 'already stone there' }))).value, false)
})
test('the picture follows what was done', async () => {
  const r = await run('const a=block(1,0,0); dig(1,0,0); return [a, block(1,0,0), find("stone").length, block(99,0,0)]',
    m => m.op === 'scan' ? { value: { x: 0, y: 0, z: 0, r: 1, eye: [0.5, 0.5, 0.5], palette: ['air', 'stone[x=y]'], cells: '0*14 1*1 0*12' } } : { value: { near: [[1, 0, 0, 'air']] } })
  assert.deepEqual(r.value, ['stone', 'air', 0, null])
})
