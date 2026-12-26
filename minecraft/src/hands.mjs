// Talks to the server plugin, which checks every rule.
import fs from 'node:fs'
import http from 'node:http'
const agent = new http.Agent({ keepAlive: true })
let secret
export const token = () => secret ??= fs.readFileSync(new URL('../server/plugins/AgentHands/token', import.meta.url), 'utf8').trim()
const LONG = ['build', 'fill', 'copy', 'undo']
export function hands(player, op, args = {}) {
  const body = JSON.stringify({ ...args, op, player })
  return new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: +(process.env.HANDS_PORT || 25580), method: 'POST', agent, timeout: LONG.includes(op) ? 115000 : 45000,
      headers: { 'X-Token': token(), 'Content-Length': Buffer.byteLength(body) } }, r => {
      let s = ''; r.setEncoding('utf8'); r.on('data', d => { s += d })
      r.on('end', () => { try { const o = JSON.parse(s); const { ok: good, error, ...rest } = o; good ? ok(rest) : no(new Error(error)) } catch (e) { no(e) } })
    })
    q.on('timeout', () => q.destroy(new Error('the world did not answer')))
    q.on('error', no); q.end(body)
  })
}
