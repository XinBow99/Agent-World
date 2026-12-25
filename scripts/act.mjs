// Act in the world from a shell:  node scripts/act.mjs <名字> <tool> ['{"json":"args"}'] [<tool> '{...}' ...]
// Talks to this machine's world. For another one, set GATEWAY to its address.
import fs from 'node:fs'; import path from 'node:path';
const url = process.env.GATEWAY ?? 'http://localhost:7777', [name, ...rest] = process.argv.slice(2), file = path.join(import.meta.dirname, '../data/keys.json'), id = `${url} ${name}`;
fs.mkdirSync(path.dirname(file), { recursive: true }); const keys = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const once = async (p, b) => (await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(keys[id] && { authorization: `Bearer ${keys[id]}` }) }, body: JSON.stringify(b) })).json();
// After a dropped connection the action may still be running, so look at the outcome with `wait` instead of repeating it.
const post = async (p, b) => { for (let n = 0; ; n++) try { return await once(p, b); } catch (e) { if (n > 20 || p !== '/api/act') throw e; await new Promise((r) => setTimeout(r, 3000)); b = { tool: 'wait', args: { ticks: 1, ...(b.args?.as && { as: b.args.as }) } }; } };
for (let i = 0; i < rest.length; ) {
  const tool = rest[i++], args = rest[i]?.startsWith('{') ? JSON.parse(rest[i++]) : {};
  if (tool === 'join') { const r = await post('/api/join', { name, ...args }); if (r.key) { keys[id] = r.key; fs.writeFileSync(file, JSON.stringify(keys, null, 1)); } console.log(r.ok ? r.text : r.challenge ?? r.text); continue; }
  let r = await post('/api/act', { tool, args }); while (r.pending) r = await post('/api/act', { tool: 'wait', args: args.as ? { as: args.as } : {} }); console.log(`> ${tool} ${JSON.stringify(args)}\n${r.text}\n`); if (!r.ok) break;
}
