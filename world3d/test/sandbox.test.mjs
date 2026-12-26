import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from 'three';
import { Sandbox } from '../src/sandbox.mjs'; import { Stage } from '../web/stage.mjs';
const box = `const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), new THREE.MeshStandardMaterial({ color: 'tomato' })); m.name = 'lid'; m.position.y = 4; g.add(m); g.tick = (w) => { m.rotation.y += w.dt; w.state.n = (w.state.n ?? 0) + 1; }; g.use = (w) => { m.material.color.set('blue'); return 'hello ' + w.who; }; return g;`;
const B = (owner, id, code) => ({ owner, id, name: id, code, state: {}, place: [0, 0, 0, 0, 0, 0, 0, 0, 0] });
const run = (list) => ({ t: 1, seed: 1, fixed: [], fixedV: 1, moving: [], runs: list.map(([owner, id]) => ({ owner, slot: 1, list: [{ id, dt: 0.1, speed: 0, riders: [], place: [0, 0, 0, 0, 0, 0, 0, 0, 0] }] })) });

test('three.js written by an agent becomes a scene, moves, and answers', async () => {
  const s = new Sandbox(); try {
    const r = await s.ask('build', B('a', 't1', box)); assert.ok(r.ok, r.error); assert.deepEqual([r.tick, r.use, r.parts], [true, true, ['lid']]); assert.equal(r.shape.tris, 12); const st = new Stage(); st.put({ id: 't1', name: 'x', kind: 'thing', p: [5, 0, 0], r: [0, 0, 0], json: JSON.parse(r.shape.raw) }); assert.deepEqual(st.bounds('t1').getSize(new THREE.Vector3()).toArray().map(Math.round), [1, 2, 3]); assert.equal(Math.round(st.bounds('t1').min.y), 3, 'parts keep their places');
    const [o] = await s.ask('tick', run([['a', 't1']])); assert.equal(o.rows.length, 1); assert.equal(o.rows[0][0], 1); st.pose('t1', o.rows); assert.ok(st.ents.get('t1').nodes[1].rotation.y > 0.09); const u = await s.ask('use', { owner: 'a', id: 't1', who: 'Ada', text: '', place: [0, 0, 0, 0, 0, 0, 0, 0, 0] }); assert.equal(u.reply, 'hello Ada'); assert.equal(u.rows[0][12], 255); assert.equal(JSON.parse((await s.ask('states', { list: [['a', 't1']] })).t1).n, 1);
  } finally { await s.close(); }
});
test('code cannot reach the machine, run for ever or eat its memory, and others go on', async () => {
  const s = new Sandbox(); try {
    const v = (await s.ask('run', { owner: 'a', code: `return [typeof process, typeof require, typeof fetch, typeof WebAssembly, typeof setTimeout].join()` })).value; assert.equal(v, 'undefined,undefined,undefined,undefined,undefined'); assert.ok((await s.ask('run', { owner: 'a', code: `return import('node:fs').then ? 'p' : ''` })).logs);
    for (const [c, want] of [['for(;;){}', /跑太久/], ['const a=[]; for(;;) a.push(new Float32Array(1e6))', /記憶體|memory/i], ['return 5', /Object3D/], ['throw new Error("oops")', /oops/], ['return new THREE.Mesh(', /Syntax/]]) { const r = await s.ask('build', B('bad', 'x', c)); assert.equal(r.ok, false); assert.match(r.error, want); }
    assert.ok((await s.ask('build', B('bad', 'ok', box))).ok, 'the same cell still works'); await s.ask('build', B('slow', 'z', `const g = new THREE.Group(); g.tick = () => { for(;;){} }; return g;`)); await s.ask('build', B('good', 'y', box)); const t0 = performance.now(), out = await s.ask('tick', run([['slow', 'z'], ['good', 'y']])); assert.ok(performance.now() - t0 < 200); assert.match(out[0].error, /跑太久/); assert.equal(out[1].rows.length, 1);
  } finally { await s.close(); }
});
test('only shapes and colours of a bearable size get out', async () => {
  const s = new Sandbox(); try {
    const bad = async (code, want) => { const r = await s.ask('build', B('a', 'q', code)); assert.ok(r.ok, r.error); assert.equal(r.json, undefined); assert.match(r.bad, want); };
    await bad(`return new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial())`, /shader/); await bad(`return new THREE.AmbientLight()`, /AmbientLight/); await bad(`return new THREE.Mesh(new THREE.SphereGeometry(1, 220, 110), new THREE.MeshBasicMaterial())`, /面數太多|太大/); await bad(`const g = new THREE.Group(); for (let i = 0; i < 500; i++) g.add(new THREE.Object3D()); return g`, /零件太多/); await bad(`return new THREE.Mesh(new THREE.BoxGeometry(NaN, 1, 1), new THREE.MeshBasicMaterial())`, /NaN/);
    await bad(`const o = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); const j = o.toJSON(); j.geometries[0] = { uuid: j.geometries[0].uuid, type: 'SphereGeometry', widthSegments: 1e6 }; o.toJSON = () => j; return o`, /BufferGeometry/); await bad(`const t = new THREE.Texture(); const o = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: t })); const f = o.toJSON.bind(o); o.toJSON = () => { const j = f(); j.images = [{ uuid: 'x', url: 'https://example.com/a.png' }]; return j; }; return o`, /DataTexture/);
    const r = await s.ask('build', B('a', 'inst', `const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.DataTexture(new Uint8Array(16).fill(99), 2, 2) }), 50); for (let i = 0; i < 50; i++) m.setMatrixAt(i, new THREE.Matrix4().setPosition(i, 0, 0)); return m`)); assert.ok(r.ok, r.error); assert.equal(r.shape.tris, 600); const st = new Stage(); st.put({ id: 'i', kind: 'thing', p: [0, 0, 0], r: [0, 0, 0], json: JSON.parse(r.shape.raw) }); assert.equal(Math.round(st.bounds('i').max.x), 50);
  } finally { await s.close(); }
});
test('a worker that stops answering is replaced, and whoever was running is named', async () => {
  let who; const s = new Sandbox({ patience: 700, onLost: (w) => (who = w) }); try {
    await s.ask('build', B('evil', 'y', box)); const w = s.worker, slot = s.slot('evil'); s.worker.postMessage = () => { new Int32Array(s.busy)[0] = slot; }; // it hears nothing more
    const r = await s.ask('build', B('evil', 'z', box)); assert.equal(r.lost, true); assert.notEqual(s.worker, w); assert.equal(who, 'evil'); assert.ok((await s.ask('build', B('good', 'y', box))).ok);
  } finally { await s.close(); }
});
test('slow code has its turn less often but is never stopped for it, and misses no time', async () => {
  const { Sandbox } = await import('../src/sandbox.mjs'), box = new Sandbox({ seed: 7 }), P = [0, 0, 0, 0, 0, 0]; try { const slow = "const g = new THREE.Group(); g.tick = (w) => { state.n = (state.n ?? 0) + 1; state.t = (state.t ?? 0) + w.dt; const e = Date.now() + 12; while (Date.now() < e); }; return g;", quick = "const g = new THREE.Group(); g.tick = (w) => { state.n = (state.n ?? 0) + 1; }; return g;"; for (const [owner, id, code] of [['a', 's1', slow], ['a', 's2', slow], ['a', 's3', slow], ['b', 'q', quick]]) assert.ok((await box.ask('build', { owner, id, name: id, code, state: {}, place: P })).ok);
    const run = (id) => ({ id, dt: 0.1, speed: 0, riders: [], place: P }), bad = []; for (let i = 0; i < 30; i++) { const out = await box.ask('tick', { t: i / 10, seed: 7, fixed: '[]', gone: [], fixedV: 1, moving: '[]', runs: [{ owner: 'a', list: ['s1', 's2', 's3'].map(run) }, { owner: 'b', list: [run('q')] }] }); bad.push(...out.filter((o) => o.error)); } assert.deepEqual(bad, []); const s = await box.ask('states', { list: [['a', 's1'], ['a', 's2'], ['a', 's3'], ['b', 'q']] }); const q = (k) => JSON.parse(s[k]); assert.equal(q('q').n, 30); for (const k of ['s1', 's2', 's3']) { assert.ok(q(k).n >= 5, k + q(k).n); assert.ok(q(k).t > 2.4, k + q(k).t); } } finally { await box.close(); }
});
