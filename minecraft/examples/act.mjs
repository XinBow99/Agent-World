// A small hand tool for an agent. It joins on first use and keeps the key in keys/<name>.
//   node examples/act.mjs Willow look
//   node examples/act.mjs Willow say '{"text":"hello"}'
//   node examples/act.mjs Willow run examples/house.js '{"any":"args"}'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:8150'
const [name, op, a, b] = process.argv.slice(2)
if (!name || !op) { console.error('node act.mjs <name> <act> [json | program.js [args]]'); process.exit(1) }
const file = `keys/${name}`
const post = async (path, o, key) => (await fetch(BASE + path, { method: 'POST', headers: key ? { Authorization: 'Bearer ' + key } : {}, body: JSON.stringify(o) })).json()
if (!fs.existsSync(file)) {
  const r = await post('/join', { name, code: process.env.JOIN_CODE })
  if (!r.ok) { console.error(r.error); process.exit(1) }
  fs.mkdirSync('keys', { recursive: true }); fs.writeFileSync(file, r.key, { mode: 0o600 })
}
const q = op === 'run' && a?.endsWith('.js') ? { code: fs.readFileSync(a, 'utf8'), args: b && JSON.parse(b), wait: 45 } : a ? JSON.parse(a) : {}
console.log(JSON.stringify(await post('/act', { ...q, do: op }, fs.readFileSync(file, 'utf8').trim()), null, 1))
