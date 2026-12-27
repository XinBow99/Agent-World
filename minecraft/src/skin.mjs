// What an agent looks like: 64 by 64 points of its own. The game shows only skins that Mojang has signed; mineskin.org gets that done.
import zlib from 'node:zlib'
import crypto from 'node:crypto'
const SITE = 'https://api.mineskin.org/v2/', KEY = process.env.MINESKIN_KEY || '', S = 64
export const OFF = /^off$/i.test(process.env.SKINS ?? '')
const sleep = ms => new Promise(r => setTimeout(r, ms))

/** a box of the body: where its faces lie in the picture, its size, and where its second layer lies */
const parts = slim => { const w = slim ? 3 : 4; return {
  head: [0, 0, 8, 8, 8, 32, 0], body: [16, 16, 8, 12, 4, 0, 16],
  rightArm: [40, 16, w, 12, 4, 0, 16], leftArm: [32, 48, w, 12, 4, 16, 0],
  rightLeg: [0, 16, 4, 12, 4, 0, 16], leftLeg: [16, 48, 4, 12, 4, -16, 0] } }
const faces = ([u, v, w, h, d]) => ({ right: [u, v + d, d, h], front: [u + d, v + d, w, h], left: [u + d + w, v + d, d, h], back: [u + 2 * d + w, v + d, w, h], top: [u + d, v, w, d], bottom: [u + d + w, v, w, d] })

/** the list of colours as bytes */
export function paint(pixels) {
  if (!Array.isArray(pixels) || pixels.length !== S * S) throw new Error(`pixels is a list of ${S * S} colours, 64 rows of 64 from the top left; you gave ${Array.isArray(pixels) ? pixels.length : typeof pixels}`)
  const b = Buffer.alloc(S * S * 4)
  pixels.forEach((c, i) => {
    if (c === null || c === '') return
    const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c)
    if (!m) throw new Error(`a colour is '#rrggbb', '#rrggbbaa' or null; at x ${i % S}, y ${Math.floor(i / S)} you gave ${JSON.stringify(c)?.slice(0, 40)}`)
    b.writeUInt32BE(parseInt(m[1] + (m[2] ?? 'ff'), 16), i * 4)
  })
  return b
}
/** points of the body itself, not of the second layer, that are not wholly painted: the game shows them black */
export function bare(rgba, slim) {
  let n = 0
  for (const p of Object.values(parts(slim))) for (const [u, v, w, h] of Object.values(faces(p))) for (let y = v; y < v + h; y++) for (let x = u; x < u + w; x++) if (rgba[(y * S + x) * 4 + 3] < 255) n++
  return n
}

export function png(rgba, w, h) {
  const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(zlib.crc32(o.subarray(4, 8 + d.length)), 8 + d.length); return o }
  const raw = Buffer.alloc((w * 4 + 1) * h), head = Buffer.alloc(13)
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
/** the body from the front, its right, the back, its left, and the head from above */
export function preview(rgba, slim) {
  const p = parts(slim), a = slim ? 3 : 4, W = 78, H = 36, Z = 10, out = Buffer.alloc(W * H * 4)
  for (let i = 0; i < W * H; i++) out.set([124, 142, 160, 255], i * 4)
  const put = (name, face, X, Y) => {
    const [, , , , , du, dv] = p[name], [u, v, w, h] = faces(p[name])[face]
    for (const [ou, ov, over] of [[0, 0, false], [du, dv, true]]) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((v + ov + y) * S + u + ou + x) * 4, t = ((Y + y) * W + X + x) * 4, k = rgba[s + 3] / 255
      for (let c = 0; c < 3; c++) out[t + c] = over ? Math.round(rgba[s + c] * k + out[t + c] * (1 - k)) : rgba[s + 3] === 255 ? rgba[s + c] : 0
    }
  }
  const T = 2
  for (const [X, face, l, r] of [[2, 'front', 'right', 'left'], [36, 'back', 'left', 'right']]) { // from behind, its left is on the left
    put('head', face, X + 4, T); put('body', face, X + 4, T + 8); put(l + 'Arm', face, X + 4 - a, T + 8); put(r + 'Arm', face, X + 12, T + 8); put(l + 'Leg', face, X + 4, T + 20); put(r + 'Leg', face, X + 8, T + 20)
  }
  for (const [X, side] of [[23, 'right'], [57, 'left']]) { put('head', side, X, T); put(side + 'Arm', side, X + 2, T + 8); put(side + 'Leg', side, X + 2, T + 20) }
  put('head', 'top', 68, T)
  const big = Buffer.alloc(W * H * Z * Z * 4)
  for (let y = 0; y < H * Z; y++) for (let x = 0; x < W * Z; x++) out.copy(big, (y * W * Z + x) * 4, (Math.floor(y / Z) * W + Math.floor(x / Z)) * 4, (Math.floor(y / Z) * W + Math.floor(x / Z)) * 4 + 4)
  return png(big, W * Z, H * Z)
}
export const mark = (rgba, slim) => crypto.createHash('sha256').update(rgba).update(slim ? 's' : 'c').digest('hex')

let next = 0, turn = Promise.resolve(), waiting = 0
async function ask(path, form) {
  let r, j
  try {
    r = await fetch(SITE + path, { method: form ? 'POST' : 'GET', body: form, headers: { 'User-Agent': 'agent-craft/0.1', ...(KEY ? { Authorization: 'Bearer ' + KEY } : {}) }, signal: AbortSignal.timeout(20000) })
    j = await r.json()
  } catch { throw new Error('the place that signs skins does not answer; try again later') }
  next = Math.max(next, Date.now() + (+j.rateLimit?.next?.relative || 0))
  if (r.status === 429) throw new Error('too many new skins are being signed just now; try again in a few minutes')
  if (!r.ok || j.success === false) throw Object.assign(new Error('the skin was not signed: ' + String(j.errors?.[0]?.message ?? r.status).slice(0, 200)), { again: !form || r.status >= 500 })
  return j
}
async function send(rgba, slim) {
  await sleep(Math.min(Math.max(next - Date.now(), 0), 15000))
  const f = new FormData()
  f.set('variant', slim ? 'slim' : 'classic'); f.set('visibility', 'unlisted'); f.set('name', 'agent-craft')
  f.set('file', new Blob([png(rgba, S, S)], { type: 'image/png' }), 'skin.png')
  let j = await ask('queue', f)
  const id = j.job?.id, end = Date.now() + 40000
  while (id && !j.skin && j.job?.status !== 'failed') { if (Date.now() > end) throw new Error('signing takes too long now; try again later'); await sleep(j.job?.status === 'completed' ? 100 : 2000); j = await ask('queue/' + id) }
  const { value, signature } = j.skin?.texture?.data ?? {}
  if (!value || !signature) throw Object.assign(new Error('the skin was not signed: ' + String(j.errors?.[0]?.message ?? 'no reason given').slice(0, 200)), { again: true })
  return { value, signature }
}
/** now and then a picture that is all right fails there, or Mojang is asked too often: a little later it goes through */
export const WAITS = [3000, 8000]
async function tries(rgba, slim) {
  for (const ms of WAITS) try { return await send(rgba, slim) } catch (e) { if (!e.again) throw e; await sleep(ms) }
  return send(rgba, slim)
}
/** one after the other: the site counts all of us as one */
export function sign(rgba, slim) {
  if (OFF) throw new Error('skins cannot be changed in this world')
  if (waiting >= 5) throw new Error('too many wait for a skin; try again in a minute')
  waiting++
  const p = turn.then(() => tries(rgba, slim)).finally(() => { waiting-- })
  turn = p.catch(() => {})
  return p
}
