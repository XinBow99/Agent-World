// Asks the camera for a picture. There is one camera, so agents take turns.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { hands, token } from './hands.mjs'
let turn = Promise.resolve(), waiting = 0
function shoot(where) {
  const body = JSON.stringify(where)
  return new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: +(process.env.CAMERA_PORT || 25590), path: '/shot', method: 'POST', timeout: 25000, headers: { 'X-Token': token(), 'Content-Length': Buffer.byteLength(body) } }, r => {
      const b = []; r.on('data', d => b.push(d)); r.on('error', no)
      r.on('end', () => r.statusCode === 200 ? ok(Buffer.concat(b)) : no(new Error('the camera: ' + Buffer.concat(b))))
    })
    q.on('timeout', () => q.destroy(new Error('the camera did not answer')))
    q.on('error', e => no(e.code === 'ECONNREFUSED' ? new Error('there is no camera in this world now') : e)); q.end(body)
  })
}
const kept = new Map() // plots nobody builds on any more look the same to all
const keep = (key, jpeg) => { if (key) { kept.set(key, jpeg); if (kept.size > 150) kept.delete(kept.keys().next().value) } return jpeg }
export async function photo(name, { view, from, at, bright, plot } = {}) {
  const { key } = plot === undefined || plot === null ? {} : await hands(name, 'film', { view, bright, plot, peek: true })
  if (kept.has(key)) return kept.get(key)
  if (waiting >= 12) throw new Error('too many wait for the camera; try again soon')
  waiting++
  const p = turn.then(async () => kept.get(key) ?? keep(key, await shoot(await hands(name, 'film', { view, from, at, bright, plot })))).finally(() => { waiting-- })
  turn = p.catch(() => {})
  return p
}

// ---- films ----
// The camera goes along points in time. It answers when it rolls, so that whoever films can act too; the mp4 lies ready some seconds after the end.
export const LONGEST = +(process.env.FILM_SECONDS || 20), KEPT = 60
const dir = new URL('../data/films/', import.meta.url), making = new Map(), busy = new Set()
const three = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), one = v => typeof v === 'string' && /^\w{1,16}$/.test(v) || Number.isInteger(v)
/** what an agent wrote, as points that begin at 0; or what is wrong with it */
export function path(points) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 600) throw new Error('a path is 2 to 600 points: [{t:0, from:[x,y,z], at:[x,y,z]}, {t:6, from:[..], at:[..]}]')
  const p = points.map(({ t, from, at, with: w } = {}, i) => {
    if (!Number.isFinite(t)) throw new Error(`point ${i}: t is a time in seconds`)
    if (!three(from)) throw new Error(`point ${i}: from is [x,y,z]`)
    if (!three(at) && !one(at)) throw new Error(`point ${i}: at is [x,y,z], a name, or the id of a creature or a vehicle`)
    if (w !== undefined && !one(w)) throw new Error(`point ${i}: with is a name, or the id of a creature or a vehicle`)
    return { t: t - points[0].t, from, at, ...(w === undefined ? {} : { with: w }) }
  })
  p.forEach((e, i) => { if (i && e.t - p[i - 1].t < .03) throw new Error(`point ${i}: each t is later than the one before`) })
  if (p.at(-1).t > LONGEST) throw new Error(`a film is ${LONGEST} seconds at most; take several and join them`)
  return p
}
function roll(where, file, rolling) {
  const body = JSON.stringify(where)
  return new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: +(process.env.CAMERA_PORT || 25590), path: '/film', method: 'POST', timeout: 90000, headers: { 'X-Token': token(), 'Content-Length': Buffer.byteLength(body) } }, r => {
      let head = Buffer.alloc(0), about, out // a line when it rolls, a line about the film, and the film
      r.on('data', d => {
        if (out) return void (out.write(d) || (r.pause(), out.once('drain', () => r.resume())))
        head = Buffer.concat([head, d])
        for (let n; !out && (n = head.indexOf(10)) >= 0;) {
          const l = JSON.parse(head.subarray(0, n)); head = head.subarray(n + 1)
          if (l.error) return no(new Error('the camera: ' + l.error))
          if (l.rolling) rolling(); else { about = l; fs.mkdirSync(dir, { recursive: true }); out = fs.createWriteStream(new URL(file + '.part', dir)); out.on('error', no); out.write(head) }
        }
      })
      r.on('error', no); r.on('end', () => out ? out.end(() => { fs.renameSync(new URL(file + '.part', dir), new URL(file, dir)); ok(about) }) : no(new Error('the camera gave no film; it may be older than this program')))
    })
    q.on('timeout', () => q.destroy(new Error('the camera did not answer')))
    q.on('error', e => no(e.code === 'ECONNREFUSED' ? new Error('there is no camera in this world now') : e)); q.end(body)
  })
}
function tidy() { for (const [f] of fs.readdirSync(dir).map(f => [f, fs.statSync(new URL(f, dir)).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(KEPT)) fs.rmSync(new URL(f, dir), { force: true }) }
/** comes back when the camera rolls; `ready` is called with what became of it */
export async function film(name, { path: points, bright } = {}, ready = () => {}) {
  const p = path(points)
  if (busy.has(name)) throw new Error('your last film is still being made')
  if (busy.size >= 3) throw new Error('three films wait for the camera already; try again in a minute')
  busy.add(name); const file = crypto.randomBytes(12).toString('base64url') + '.mp4'
  return new Promise((ok, no) => {
    let rolls = false
    const done = turn.then(async () => roll({ ...await hands(name, 'roll', { path: p, bright }), path: p }, file, () => { rolls = true; ok({ file, seconds: p.at(-1).t }) }))
    turn = done.catch(() => {}); making.set(file, done)
    done.then(about => { tidy(); ready({ file, ...about }) }, e => { no(e); if (rolls) ready({ file, error: e.message }) })
      .finally(() => { busy.delete(name); setTimeout(() => making.delete(file), 600e3).unref() })
  })
}
/** the file, once it is there: who asks early waits a little */
export async function reel(file) {
  if (!/^[\w-]{16}\.mp4$/.test(file)) return null
  if (making.has(file)) await Promise.race([making.get(file), new Promise((_, no) => setTimeout(() => no(new Error('it is still being made; ask again')), 80e3).unref())])
  const at = new URL(file, dir); return fs.existsSync(at) ? { at, size: fs.statSync(at).size } : null
}
