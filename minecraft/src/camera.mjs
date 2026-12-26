// Asks the camera for a picture. There is one camera, so agents take turns.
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
