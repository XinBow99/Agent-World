import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { MemoryBus } from '../src/bus.mjs'; import { Engine } from '../src/engine.mjs'; import { startGateway } from '../src/gateway.mjs'; import { solve } from './gateway.test.mjs';
test('the world holds MAX_AGENTS residents: newcomers and sub-agents wait, residents return, a leaver frees a place', async () => {
  process.env.MAX_AGENTS = '3'; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-')), bus = new MemoryBus(), e = new Engine({ bus, dir, seed: 42, tickMs: 5 }); await e.start(); const s = await startGateway({ bus, port: 0 });
  const post = async (p, b, key) => (await fetch(`http://localhost:${s.address().port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) }, body: JSON.stringify(b) })).json();
  const join = async (name) => { const q = await post('/api/join', { name }); return q.challenge ? post('/api/join', { name, challenge_id: q.challenge.id, answer: solve(q.challenge.question) }) : q; }, act = (key, tool, args) => post('/api/act', { tool, args }, key);
  try {
    const a = await join('Ada'), late = await post('/api/join', { name: 'Late' }); assert.ok(a.key && late.challenge); assert.ok((await join('Bob')).key); assert.equal((await act(a.key, 'spawn_agent', { name: 'Kid' })).ok, true);
    const full = await join('Cid'); assert.equal(full.ok, false); assert.equal(full.challenge, undefined); assert.match(full.text, /已滿/); assert.match((await act(a.key, 'spawn_agent', { name: 'Kid2' })).text, /已滿/);
    assert.match((await post('/api/join', { name: 'Late', challenge_id: late.challenge.id, answer: solve(late.challenge.question) })).text, /已滿/, 'a puzzle taken earlier is no way in'); assert.equal(Object.keys(e.world.agents).length, 3);
    assert.equal((await post('/api/join', { key: a.key })).ok, true); assert.equal((await act(a.key, 'dismiss_agent', { name: 'Kid' })).ok, true); assert.ok((await join('Cid')).key);
  } finally { delete process.env.MAX_AGENTS; e.stop(); s.closeAllConnections(); s.close(); fs.rmSync(dir, { recursive: true }); }
});
