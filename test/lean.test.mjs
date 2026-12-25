import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { Lean } from '../src/lean.mjs'; import { MemoryBus } from '../src/bus.mjs'; import { Engine } from '../src/engine.mjs'; import { startGateway } from '../src/gateway.mjs';
/** What the page does with the frames it gets (web/app.js). */
const apply = (s, f) => { if (f.mobs) s.mobs = new Map(f.mobs.map((m) => [m[0], m])); for (const m of f.moved ?? []) s.mobs.set(m[0], m); for (const k of f.left ?? []) s.mobs.delete(k); for (const k of ['polities', 'ext', 'era', 'still', 'hazards', 'climate']) if (f[k] !== undefined) s[k] = f[k]; };
test('lean frames rebuild exactly what whole frames say', () => {
  const l = new Lean(), s = {}, full = {}; let seed = 7, big = 0, small = 0; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let t = 1; t <= 3000; t++) {
    const mobs = []; for (let i = 0; i < 30; i++) if ((t >> 4) + i & 3) mobs.push([i, 'deer', 'earth', 0, i, t + i >> 5, 0]);
    const f = { t, mobs, agents: [], events: [], hazards: t % 500 < 100 ? [{ x: rnd(3) }] : [], climate: { a: t >> 9 }, ...(t % 40 === 0 && { polities: [t >> 8], ext: { laws: 'x'.repeat(500) }, era: { n: t >> 10 }, still: [[t >> 7]] }) }, before = JSON.stringify(f), g = l.next(f); assert.equal(JSON.stringify(f), before, 'the frame itself is left alone');
    big += before.length; small += JSON.stringify(g).length; apply(s, g); for (const k of ['polities', 'ext', 'era', 'still', 'hazards', 'climate']) if (f[k] !== undefined) full[k] = f[k];
    assert.deepEqual([...s.mobs.values()].sort((a, b) => a[0] - b[0]), mobs); for (const k in full) assert.deepEqual(s[k], full[k], `${k} at ${t}`);
  } assert.ok(small < big / 3, `${small} of ${big}`);
  l.reset(); assert.ok(l.next({ t: 3001, mobs: [] }).mobs, 'after nobody watched, a whole frame again');
});
test('a viewer who arrives later starts from a whole frame, and shelves come one at a time', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-')), bus = new MemoryBus(), e = new Engine({ bus, dir, seed: 42, tickMs: 5 }); await e.start(); const s = await startGateway({ bus, port: 0 }), B = `http://localhost:${s.address().port}`;
  const read = async (q, n) => { const c = new AbortController(), r = await fetch(`${B}/api/stream${q}`, { signal: c.signal }), dec = new TextDecoder(), rd = r.body.getReader(); let b = '', out = []; while (out.length < n) { b += dec.decode((await rd.read()).value, { stream: true }); const parts = b.split('\n\n'); b = parts.pop(); out.push(...parts.filter((p) => p.startsWith('data: ')).map((p) => JSON.parse(p.slice(6)))); } return { out, stop: () => c.abort() }; };
  try {
    const a = await read('?lean=1', 5), b = await read('?lean=1', 5), old = await read('', 5); for (const v of [a, b]) { assert.ok(Array.isArray(v.out[0].mobs), 'whole first'); assert.ok(v.out.slice(1).some((f) => !f.mobs)); } assert.ok(old.out.every((f) => Array.isArray(f.mobs)), 'a page from before still gets whole frames'); for (const v of [a, b, old]) v.stop();
    const all = await (await fetch(`${B}/api/works`)).json(), one = await (await fetch(`${B}/api/works?shelf=notes`)).json(); assert.deepEqual(one.list, all.notes.list); assert.deepEqual(Object.keys(one.counts), ['tunes', 'books', 'signs', 'notes']); assert.equal(one.tunes, undefined);
    assert.equal((await (await fetch(`${B}/api/works?shelf=notes&v=${one.v}`)).json()).same, true); assert.equal((await fetch(`${B}/api/works?shelf=constructor`)).status, 404);
  } finally { s.closeAllConnections(); s.close(); await e.stop?.(); await bus.close?.(); }
});
