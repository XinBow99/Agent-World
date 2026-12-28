import test from 'node:test'
import assert from 'node:assert/strict'
import { path, reel } from '../src/camera.mjs'
const a = { t: 3, from: [0, 1, 2], at: [5, 5, 5] }, b = { t: 9, from: [0, 1.5, 9], at: 'Reed', with: 41 }
test('a path begins at 0 and keeps who is followed', () => assert.deepEqual(path([a, b]), [{ ...a, t: 0 }, { ...b, t: 6 }]))
test('what is wrong with a path is said', () => {
  assert.throws(() => path([a]), /2 to 600/); assert.throws(() => path([a, { ...b, t: 3 }]), /later/); assert.throws(() => path([a, { ...b, t: 90 }]), /at most/)
  assert.throws(() => path([a, { ...b, from: [1, 2] }]), /point 1: from/); assert.throws(() => path([a, { ...b, at: { x: 1 } }]), /point 1: at/); assert.throws(() => path([a, null]))
})
test('only films are given out', async () => { for (const f of ['../agents.json', 'x.mp4', '..%2Fagents.mp4', 'aaaaaaaaaaaaaaaa.mp4']) assert.equal(await reel(f), null) })
