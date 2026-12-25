import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Hub, keys } from '../src/hub.mjs'; import { World } from '../src/world.mjs'; import { seal } from '../src/check.mjs'; import { openRow, packRow } from '../web/stage.mjs';
const viewer = () => { const got = []; return { got, writableLength: 0, write: (l) => { if (l.startsWith('data:')) got.push(JSON.parse(l.slice(6))); }, on() {}, destroy() {} }; };
const snap = (seq = 0, run = 'r') => ({ run, seq, seed: 1, t: seq / 10, gone: [], agents: [], log: [], ents: [{ id: 't1', kind: 'thing', name: 'a', p: [0, 0, 0], r: [0, 0, 0], look: null }, { id: 't2', kind: 'thing', name: 'b', p: [3000, 0, 0], r: [0, 0, 0], look: null }] });

test('a film keeps the moments that matter and nothing a straight line tells', () => {
  assert.equal(keys([0, 1, 2, 3, 4].map((t) => [t * 100, [t]]), [0.01]).length, 2); assert.deepEqual(keys([[0, [0]], [100, [1]], [200, [2]], [300, [1]], [400, [0]]], [0.01]).map((k) => k[0]), [0, 200, 400]); assert.equal(keys([[0, [1]], [100, [2]], [200, [2]]], [0]).length, 3);
  const row = [3, 1, 2, 3, 0, 0, 0, 1, 1, 1, 1, 1, 255, -1, 0, 1]; assert.deepEqual(openRow(null, packRow(null, row)), row); assert.equal(packRow(row, [...row]).length, 2);
});
test('viewers hear of what moves where they look, and all is fetched again after a gap', async () => {
  const at = (i) => [1, 0, i % 2, 0, 0, 0, 0, 1, 1, 1, 1, 1, -1, -1, 0, 1]; let n = 0; const h = await new Hub({ snapshot: async () => { n++; return snap(n === 1 ? 0 : 50); }, shape: async () => null }).start(), a = viewer(), b = viewer(); try {
    h.join(a); h.join(b); h.here(h.viewers.get(b).id, 3000, 0); assert.equal(b.got.at(-1).kind, 'sync'); assert.deepEqual(b.got.at(-1).m.map((m) => m[0]), ['t2']);
    for (let i = 1; i <= 5; i++) h.hear({ run: 'r', seq: i, at: i * 100, kind: 'move', m: [['t1', i, 0, 0, 0, 0, 0]], n: [['t2', [packRow(i > 1 ? at(i - 1) : null, at(i))]]] }); h.film(); const f = a.got.at(-1), g = b.got.at(-1); assert.equal(f.kind, 'film'); assert.equal(f.m.length, 1); assert.equal(f.n.length, 0); assert.equal(f.m[0].length, 3, 'two moments for a straight walk'); assert.deepEqual(f.m[0].at(-1), [500, 5, 0, 0, 0, 0, 0]); assert.equal(g.m.length, 0); assert.ok(g.n[0].length >= 5, JSON.stringify(g.n));
    h.hear({ run: 'r', seq: 9, at: 900, kind: 'log', t: 1, text: 'x' }); await new Promise((r) => setTimeout(r, 30)); assert.equal(n, 2); assert.equal(h.seq, 50); assert.equal(a.got.at(-1).kind, 'hello');
  } finally { h.close(); }
});
test('equal models are kept once; an old save is taken over; a lost model is made again from its code', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'g3d-')), code = "const g = new THREE.Group(); for (let i = 0; i < 3; i++) g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())); return g;"; let w = await new World({ dir, seed: 7 }).start(); try {
    const { a } = await w.join('Ada'), mk = () => w.build({ owner: a.id, name: 'x', maker: 'Ada', code, p: [5, 5, 5] }), e = await mk(), f = await mk(); assert.equal(e.look, f.look); assert.equal(w.open(e.look).geometries.length, 1); w.save(); await w.box.close(); const file = path.join(dir, 'world.json'), s = JSON.parse(fs.readFileSync(file)); assert.ok(!JSON.stringify(s.ents).includes('geometries'));
    const old = structuredClone(s); for (const q of old.ents) { q.json = w.open(q.look); delete q.look; } fs.writeFileSync(file, JSON.stringify(old)); fs.rmSync(path.join(dir, 'shapes'), { recursive: true }); w = await new World({ dir }).start(); assert.equal(w.ents.get(e.id).look, e.look); w.save(); await w.box.close();
    fs.rmSync(path.join(dir, 'shapes', `${e.look}.gz`)); w = await new World({ dir }).start(); assert.equal(w.ents.get(e.id).look, e.look, 'made again'); w.send('x', {}); w.remove(e.id); w.remove(f.id); w.save(); w.send('x', {}); w.save(); assert.ok(!fs.existsSync(path.join(dir, 'shapes', `${e.look}.gz`)), 'and swept when nothing needs it');
  } finally { await w.box.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
