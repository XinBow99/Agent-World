import test from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
process.env.MINESKIN_KEY = 'not-a-real-key'
const s = await import('../src/skin.mjs')
const all = c => Array(4096).fill(c)
/** the picture back as points; ours has no filters */
const read = b => { const w = b.readUInt32BE(16), n = b.readUInt32BE(33), raw = zlib.inflateSync(b.subarray(41, 41 + n)); return (x, y) => [...raw.subarray(y * (w * 4 + 1) + 1 + x * 4, y * (w * 4 + 1) + 5 + x * 4)] }

test('colours become bytes, and a wrong one is told by its place', () => {
  const p = all('#102030'); p[65] = '#11223344'; p[66] = null
  const b = s.paint(p)
  assert.deepEqual([...b.subarray(0, 4)], [16, 32, 48, 255]); assert.deepEqual([...b.subarray(260, 268)], [17, 34, 51, 68, 0, 0, 0, 0])
  p[70] = 'red'; assert.throws(() => s.paint(p), /at x 6, y 1 you gave "red"/)
  assert.throws(() => s.paint([1]), /4096/); assert.throws(() => s.paint(), /4096/)
})
test('what is not painted on the body is counted, the second layer is not', () => {
  assert.equal(s.bare(s.paint(all('#000000')), false), 0)
  assert.equal(s.bare(s.paint(all(null)), false), 384 + 352 + 224 * 4) // head, body, four limbs
  const p = all('#000000'); for (let y = 0; y < 16; y++) for (let x = 32; x < 64; x++) p[y * 64 + x] = null
  assert.equal(s.bare(s.paint(p), false), 0)
})
test('the preview shows the face in front, and the hat over it', () => {
  const p = all('#0000ff'); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (x >= 32 && y < 16) p[y * 64 + x] = null
  for (const v of [32, 48]) for (let y = v; y < v + 16; y++) for (let x = 0; x < 64; x++) if (v === 32 || x < 16 || x >= 48) p[y * 64 + x] = null
  p[8 * 64 + 8] = '#ff0000'; p[8 * 64 + 41] = '#00ff00' // the wearer's right brow, and one point of a hat beside it
  const at = read(s.preview(s.paint(p), false))
  assert.deepEqual(at(65, 25), [255, 0, 0, 255]); assert.deepEqual(at(75, 25), [0, 255, 0, 255]); assert.deepEqual(at(85, 25), [0, 0, 255, 255])
})
test('signing: waits for the job, sends the picture and the key, and tells neither key nor address when it fails', async t => {
  const calls = [], real = globalThis.fetch; t.after(() => { globalThis.fetch = real })
  const answers = [[202, { success: true, job: { id: 'j1', status: 'processing' } }], [200, { success: true, job: { id: 'j1', status: 'completed' }, skin: { texture: { data: { value: 'V', signature: 'S' } } } }], [429, { success: false }], [400, { success: false, errors: [{ message: 'bad image' }] }]]
  globalThis.fetch = async (url, o) => { calls.push([url, o]); const [status, j] = answers.shift(); return { status, ok: status < 300, json: async () => j } }
  const px = s.paint(all('#123456'))
  assert.deepEqual(await s.sign(px, true), { value: 'V', signature: 'S' })
  assert.equal(calls[0][1].headers.Authorization, 'Bearer not-a-real-key'); assert.equal(calls[0][1].body.get('variant'), 'slim'); assert.equal(calls[0][1].body.get('visibility'), 'unlisted'); assert.match(calls[1][0], /queue\/j1$/)
  await assert.rejects(s.sign(px, false), /in a few minutes/); await assert.rejects(s.sign(px, false), /bad image/)
  globalThis.fetch = async () => { throw new Error('getaddrinfo with not-a-real-key') }
  await assert.rejects(s.sign(px, false), e => /does not answer/.test(e.message) && !/key/.test(e.message))
})
test('a picture that fails there once is sent again, one that is refused is not', async t => {
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real }); let sent = 0, answers
  globalThis.fetch = async (url, o) => { if (o.method === 'POST') sent++; const [status, j] = answers.shift(); return { status, ok: status < 300, json: async () => j } }
  const job = [202, { success: true, job: { id: 'j', status: 'processing' } }], lost = [200, { success: false, job: { id: 'j', status: 'failed' }, errors: [{ message: 'Could not retrieve skin data' }] }], done = [200, { success: true, job: { id: 'j', status: 'completed' }, skin: { texture: { data: { value: 'V', signature: 'S' } } } }]
  const px = s.paint(all('#654321')); s.WAITS.fill(10)
  answers = [job, lost, job, done]; assert.deepEqual(await s.sign(px, false), { value: 'V', signature: 'S' }); assert.equal(sent, 2)
  answers = [job, lost, job, lost, job, done]; await s.sign(px, false); assert.equal(sent, 5)
  answers = [job, lost, job, lost, job, lost]; await assert.rejects(s.sign(px, false), /Could not retrieve/); assert.equal(sent, 8)
  answers = [[400, { success: false, errors: [{ message: 'bad image' }] }]]; await assert.rejects(s.sign(px, false), /bad image/); assert.equal(sent, 9)
})
test('two looks are told apart by the picture and by the arms', () => {
  const a = s.paint(all('#123456')), b = s.paint(all('#123457'))
  assert.equal(s.mark(a, false), s.mark(s.paint(all('#123456')), false)); assert.notEqual(s.mark(a, false), s.mark(b, false)); assert.notEqual(s.mark(a, false), s.mark(a, true))
})
