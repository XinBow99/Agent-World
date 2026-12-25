import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import v8 from 'node:v8';
import { World, TIDE } from '../src/cube/world.mjs'; import { readShape, CELL, SHELL, BRAIN } from '../src/cube/stuff.mjs'; import { compile, run, rec } from '../src/cube/tongue.mjs'; import { launch } from '../src/cube/craft.mjs'; import { idx } from '../src/cube/land.mjs'; import { TOOLS } from '../src/cube/chief.mjs'; import { serve } from '../src/cube/server.mjs';
/** An empty field with one tribe's nest, so that only what is put there happens. */
function field() { const w = new World(5); w.bodies.clear(); w.points = []; w.wall.fill(0); w.ground.fill(1); w.lm.fill(0); w.ln.fill(0); w.lp.fill(0); w.room(); w.wildOne = () => {}; w.lay = () => {}; w.r = () => 0.5; w.bare = true; const c = w.found('甲'); for (const b of [...w.bodies.values()]) if (!b.nest) w.bodies.delete(b.id); c.designs = {}; return [w, c]; }
const run_ = (w, s, stop) => { const fx = []; for (let k = 0; k < s * 5 && !stop?.(); k++) { w.tick(); fx.push(...w.out.fx.map((e) => [w.t, ...e])); w.out.fx = []; } return fx; };
const beast = (w, x, y, o = {}) => { const b = w.make({ kind: '獸', plan: readShape(['殼能殼', '能心能', '．能．']), x, y, dir: 3, ...o }); b.next = 1e9; return b; };
const teach = (w, c, name, o) => TOOLS.shell.run(w, c, { name, ...o }), gun = (w, c, x, y) => w.make({ c: c.id, kind: '手', role: '遠程', plan: readShape(['腦心能']), x, y, know: structuredClone(c.shells) });

test('a program can only count, look and call what it is given, and never runs on', () => {
  const go = (code, steps = 200) => { const got = [], mem = Object.create(null), r = run(compile(code, new Set(['self']), new Set(['go', 'foe'])), { self: rec({ x: 3 }) }, { go: (...a) => { got.push(a); }, foe: () => null }, mem, steps); return { got, mem, ...r }; };
  assert.deepEqual(go('let a = 2; while (a < 20) { a *= 2; } if (a > 30 || false) go(a, self.x); else go(0, 0); mem.n += 1;').got, [[32, 3]]); assert.equal(go('while (true) {}').short, true); assert.match(go('let f = foe();\ngo(f.x, 1);').slip, /第 2 行/); assert.equal(go('go(1 / 0, -5 % 3)').got[0][0], 0); assert.equal(go('go(mem.toString, 0)').got[0][0], 0); assert.match(go('go(self.constructor, 0)').slip, /沒有「.constructor」/);
  for (const bad of ['process.exit()', 'constructor()', 'go.call(1)', 'let x = `a`;', 'for (let i = 0; i < 3; i++) go(1, 1)', '(() => 1)()', 'self.x = 4', 'let self = 1', 'go(1', '['.repeat(500), '('.repeat(500), 'globalThis', 'x[0]']) assert.throws(() => go(bad), { name: 'Error' }, bad);
});
test('a shot that turns finds what one that flies straight does not, and pays for the turning', () => {
  const [w, c] = field(); teach(w, c, '直', { weight: 0.6, speed: 9, energy: 4 }); teach(w, c, '追', { weight: 0.6, speed: 9, energy: 4, code: 'let f = foe(10); if (f) turn(max(-25, min(25, aim(f.x, f.y))));' });
  const hit = (name) => { const b = beast(w, 90, 50), g = gun(w, c, 78, 50); g.next = 1e9; assert.ok(w.fire(g, name, 90, 44)); let least = 9; run_(w, 4, () => { for (const s of w.shots) least = Math.min(least, s.e); }); const r = b.hit > 0; w.bodies.delete(b.id); w.bodies.delete(g.id); return [r, least]; }; assert.deepEqual(hit('直'), [false, 4]); const [met, left] = hit('追'); assert.ok(met); assert.ok(left < 4);
});
test('splitting makes nothing out of nothing', () => {
  const [w, c] = field(); teach(w, c, '散', { weight: 2, speed: 8, energy: 12, code: 'if (self.gen == 0 && self.d > 2) split(6, 90);' }); const g = gun(w, c, 80, 50); g.next = 1e9; const e = g.e; w.fire(g, '散', 95, 50); assert.ok(Math.abs(e - g.e - launch(c.shells.散)) < 1e-6, 'it is paid for when it is thrown'); run_(w, 0.8); assert.equal(w.shots.length, 6); assert.ok(Math.abs(w.shots.reduce((s, k) => s + k.m, 0) - 2) < 1e-6); assert.ok(w.shots.reduce((s, k) => s + k.e, 0) <= 12 + 1e-6);
});
test('bricks do as they are written while they have energy for it, and are only bricks when they have none', () => {
  for (const [e, back] of [[15, true], [0, false]]) { const [w, c] = field(); c.power = 0; TOOLS.brick.run(w, c, { name: '鏡', base: '殼', code: "if (hit && hit.kind == 'shot') bounce();" }); const i = idx(90, 50); w.stand(i, SHELL, 1, { name: '鏡', prog: c.bricks.鏡.prog, know: {} }); w.room(); w.bricks.get(i).e = e; const b = beast(w, 80, 50); b.nest = true; w.crowd(); w.shoot({ x: 80, y: 50, c: 0, id: b.id, know: {}, brain: 0, ready: 0, pay: () => true, load() {} }, '石彈', 90, 50); const full = w.hp[i]; run_(w, 1.4); assert.equal(w.shots[0]?.c === 1, back); assert.equal(w.hp[i] === full, back); }
});
test('energy comes from holding ground beside a place, and stops when it moves', () => {
  const [w, c] = field(), p = { id: 1, m: CELL, x: 90, y: 50, left: 0, name: '那裡' }; w.points = [p]; w.draw(); const base = c.gain; for (const k of [0, 1, 2, 3]) w.stand(idx(89 + k, 51), CELL, 1); w.draw(); assert.ok(Math.abs(c.gain - base - 3) < 1e-9); assert.deepEqual(p.held, [1]); w.points = []; w.draw(); assert.equal(c.gain, base);
});
test('new teaching is only for those who come after', () => {
  const [w, c] = field(); const lesson = (say) => TOOLS.design.run(w, c, { name: '兵', rows: ['腦心能'], role: '近戰', code: `say('${say}'); stay();`, keep: 0 }); lesson('舊'); const born = () => w.make({ c: 1, kind: '兵', plan: c.designs.兵.plan, prog: c.designs.兵.prog, x: 90, y: 50, brave: 1 }), a = born(); lesson('新'); const b = born(); run_(w, 2); assert.equal(a.say, '舊'); assert.equal(b.say, '新');
});
test('those who are starving forget what they were taught', () => { const [w, c] = field(); TOOLS.design.run(w, c, { name: '兵', rows: ['心能'], code: 'stay();', keep: 0 }); const b = w.make({ c: 1, kind: '兵', plan: c.designs.兵.plan, prog: c.designs.兵.prog, x: 90, y: 50, e: 6 }); run_(w, 1.2); assert.notEqual(b.act?.do, 'stay'); });
test('trying things out says what they cost and which line is wrong, and changes nothing outside', () => {
  const [w, c] = field(), t = (o) => { c.tried = 0; return TOOLS.try.run(w, c, o); }; teach(w, c, '錯', { weight: 1, speed: 10, energy: 3, code: 'let f = foe(1);\nturn(aim(f.x, f.y));' }); TOOLS.brick.run(w, c, { name: '塔', base: '眼', code: "let f = foe(); if (f) fire('錯', f);" }); TOOLS.design.run(w, c, { name: '兵', rows: ['腦心能'], role: '遠程', code: "let f = foe(); if (f) { fire('錯', f); go(f.x, f.y); }", keep: 0 }); const was = [w.bodies.size, w.shots.length, w.t, c.power];
  assert.match(t({ name: '錯', target: '木樁' }), /每發要 7\.0 能量[\s\S]*第 2 行/); assert.match(t({ name: '塔' }), /五塊「塔」/); assert.match(t({ name: '兵', target: '衝來' }), /打 4 次/); assert.throws(() => t({ name: '兵', target: 'constructor' })); assert.deepEqual([w.bodies.size, w.shots.length, w.t, c.power], was);
});
test('what is cut off from the heart falls away and can be picked up', () => {
  const [w] = field(), b = beast(w, 90, 50, { plan: readShape(['能心能殼']) }); w.crowd(); w.hurt(b, b.plan.findIndex((p) => p[0] === 1), 99); assert.equal(b.hp.filter((h) => h > 0).length, 2); assert.ok([...w.lm].includes(SHELL));
});
test('shapes are checked', () => { for (const r of [['能能'], ['心．能'], ['心心'], ['心龍'], [], ['心' + '能'.repeat(9)]]) assert.throws(() => readShape(r), { name: 'Error' }); assert.throws(() => readShape(['心'], { heart: false })); });

test('a place is emptied block by block, and the tide lays others somewhere else', () => {
  const w = new World(7), c = w.found('甲'), p = w.points[0], was = w.points.map((q) => `${q.x},${q.y}`), i = [...w.lp].map((v, k) => (v === p.id ? k : -1)).filter((k) => k >= 0); assert.equal(i.reduce((s, k) => s + w.ln[k], 0), p.left); for (const k of i) while (w.lp[k] === p.id) w.take(k); assert.equal(p.left, 0);
  const stock = { ...c.stock }; w.tideAt = w.t; w.warned = true; w.second(); assert.notDeepEqual(w.points.map((q) => `${q.x},${q.y}`), was); assert.ok(w.points.every((q) => q.left > 0)); for (const m of [SHELL, BRAIN]) assert.ok(c.stock[m] <= stock[m] && c.stock[m] > 0, 'what is in the nest stays'); assert.ok(w.tideAt > w.t + TIDE - 2);
});
test('a tribe nobody leads gets by on its own, and the wild does not take over', () => { const w = new World(9), c = w.found('甲'); run_(w, 420); const all = [...w.bodies.values()]; assert.ok(all.filter((b) => b.c === c.id).length >= 4); assert.ok(all.filter((b) => !b.c).length <= 72); assert.ok(new Set(all.filter((b) => !b.c).map((b) => b.kind)).size > 4); });
test('nobody begins, or stays, where they cannot stand', () => { for (const seed of [2, 5, 8]) { const w = new World(seed); w.found('甲'); w.found('乙'); for (const b of w.bodies.values()) if (b.c) assert.ok(w.fits(b, b.x, b.y, b.dir), `${seed} ${b.name}`); } });
test('a call is heard, not obeyed: those who have lost heart stay where they are', () => {
  for (const [mood, goes] of [[0.9, true], [0.15, false]]) { const [w, c] = field(), n = w.nests(c.id)[0]; const b = w.make({ c: c.id, kind: '工', plan: readShape(['心能']), x: n.x + 4, y: n.y, mood }); b.lazy = 0; const o = TOOLS.urge.run(w, c, { who: '工', do: '去', at: `${n.x + 15},${n.y}` }); assert.match(o, /看他們自己/); run_(w, 4); assert.equal(b.act?.o !== undefined, goes); if (!goes) assert.match(TOOLS.look.run(w, c, {}), /不想聽/); }
});
test('wild things that keep being fed come over', () => { const [w, c] = field(), b = beast(w, 90, 50); b.next = 0; b.e = 40; for (let k = 0; k < 8; k++) w.drop(92, 50, CELL, c.id); run_(w, 40, () => b.c === c.id); assert.equal(b.c, c.id); });
test('a world put away and opened again goes on', () => { const w = new World(3); w.found('甲'); run_(w, 30); const o = World.load(v8.deserialize(v8.serialize(w.save()))); assert.equal(o.bodies.size, w.bodies.size); run_(o, 20); assert.ok(o.t > w.t + 19); });

test('agents choose how long to be left alone and what wakes them; onlookers see late and see no keys', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cube-')), g = await serve({ dir, port: 0, seed: 4, delay: 30 }), at = `http://127.0.0.1:${g.port}`, call = (k) => async (t, a = {}) => { const r = await fetch(`${at}/api/${t}`, { method: 'POST', headers: { authorization: `Bearer ${k}` }, body: JSON.stringify(a) }); return [r.status, await r.json()]; };
  try {
    const no = call(''), [, one] = await no('join', { name: '一', tribe: '紅' }), [, two] = await no('join', { name: '二', tribe: '白' }), a = call(one.key), b = call(two.key); assert.equal((await no('look'))[0], 401); assert.equal((await no('join', { name: '三', tribe: '紅' }))[0], 400); assert.equal((await a('constructor'))[0], 404);
    assert.equal((await a('send', { to: '白', text: '嗨' }))[0], 400, 'they have not met'); g.world.tribes.get(1).met[2] = { t: 0, x: 1, y: 1 };
    const nap = b('rest', { seconds: 600, wake_on: ['letter'] }); await new Promise((r) => setTimeout(r, 150)); assert.equal((await a('send', { to: '白', text: '這裡有鐵' }))[0], 200); const [, up] = await nap; assert.deepEqual(up.woke, ['letter']); assert.match(up.happened, /紅來信：「這裡有鐵」/); assert.equal((await b('rest', { wake_on: ['nothing'] }))[0], 400);
    assert.ok((await a('say', { text: '秘密計畫' }))[1].ok); assert.doesNotMatch((await b('look'))[1].ok, /秘密計畫/);
    const r = await fetch(`${at}/api/watch`), rd = r.body.getReader(); let s = ''; const end = Date.now() + 1200; while (Date.now() < end) { const v = await Promise.race([rd.read(), new Promise((q) => setTimeout(q, 300, null))]); if (v?.value) s += Buffer.from(v.value).toString(); if (!v) break; } await rd.cancel(); assert.ok(!s.includes('data:'), 'thirty seconds behind, there is nothing to show yet'); 
    assert.ok(!fs.readFileSync(path.join(dir, 'world.bin')).includes(one.key), 'keys are not kept as they are');
  } finally { await g.stop(); }
  const again = await serve({ dir, port: 0, delay: 0 }); try { const [, o] = await (async () => { const r = await fetch(`http://127.0.0.1:${again.port}/api/health`); return [r.status, await r.json()]; })(); assert.ok(o.ok); assert.equal(again.world.tribes.size, 2); } finally { await again.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});
