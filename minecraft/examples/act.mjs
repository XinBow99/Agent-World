// A small hand tool for an agent. It joins on first use and keeps the key in keys/<name>.
//   node examples/act.mjs Willow look
//   node examples/act.mjs Willow say '{"text":"hello"}'
//   node examples/act.mjs Willow photo                      saves it in photos/
//   node examples/act.mjs Willow run mine.js '{"any":"args"}'
//   node examples/act.mjs Willow reflex mine.js '{"on":["near","hit"],"range":8}'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:8150'
const [name, op, a, b] = process.argv.slice(2)
if (!name || !op) { console.error('node act.mjs <name> <act> [json | program.js [args]]'); process.exit(1) }
const file = `keys/${name}`
const post = async (path, o, key) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: key ? { Authorization: 'Bearer ' + key } : {}, body: JSON.stringify(o) })
  if (!r.headers.get('content-type').startsWith('image/')) return r.json()
  fs.mkdirSync('photos', { recursive: true }); const f = `photos/${name}-${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}-${r.headers.get('x-photo')}.${r.headers.get('content-type') === 'image/png' ? 'png' : 'jpg'}`
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); return { ok: true, saved: f, ...(r.headers.get('x-called') && { called: JSON.parse(decodeURIComponent(r.headers.get('x-called'))) }) }
}
if (!fs.existsSync(file)) {
  const r = await post('/join', { name, code: process.env.JOIN_CODE })
  if (!r.ok) { console.error(r.error); process.exit(1) }
  fs.mkdirSync('keys', { recursive: true }); fs.writeFileSync(file, r.key, { mode: 0o600 })
}
const code = a?.endsWith('.js') && fs.readFileSync(a, 'utf8')
const q = code && op === 'run' ? { code, args: b && JSON.parse(b), wait: 45 } : code ? { code, ...(b ? JSON.parse(b) : {}) } : a ? JSON.parse(a) : {}
console.log(JSON.stringify(await post('/act', { ...q, do: op }, fs.readFileSync(file, 'utf8').trim()), null, 1))
