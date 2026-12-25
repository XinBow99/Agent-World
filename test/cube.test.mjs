import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import v8 from 'node:v8';
import { World, TIDE } from '../src/cube/world.mjs'; import { readShape, FLESH, IRON, STONE, EMBER, WOOD, nature } from '../src/cube/stuff.mjs'; import { idx } from '../src/cube/land.mjs'; import { TOOLS } from '../src/cube/chief.mjs'; import { serve } from '../src/cube/server.mjs';
/** An empty field with one tribe's nest, so that only what is put there happens. */
function field() { const w = new World(5); w.bodies.clear(); w.points = []; w.wall.fill(0); w.ground.fill(1); w.lm.fill(0); w.ln.fill(0); w.lp.fill(0); w.room(); w.wildOne = () => {}; w.lay = () => {}; w.r = () => 0.5; const c = w.found('甲'); for (const b of [...w.bodies.values()]) if (!b.nest) w.bodies.delete(b.id); c.designs = {}; return [w, c]; }
const run = (w, s, stop) => { const fx = []; for (let k = 0; k < s * 5 && !stop?.(); k++) { w.tick(); fx.push(...w.out.fx.map((e) => [w.t, ...e])); w.out.fx = []; } return fx; };
const stand = (w, x, y, ...rows) => { for (const [a, b, m] of readShape(rows, { heart: false })) w.stand(idx(x + a, y + b), m, 1); w.room(); };
const beast = (w, x, y, o = {}) => { const b = w.make({ kind: '獸', plan: readShape(['鐵肉鐵', '肉心肉', '．肉．']), x, y, dir: 3, ...o }); b.next = 1e9; return b; };

test('an eye sets off what iron joins it to, however far, and nothing goes off without the iron', () => {
  for (const [row, went] of [['眼鐵鐵鐵焰', true], ['眼石鐵鐵焰', false]]) { const [w] = field(); stand(w, 90, 50, row); beast(w, 89, 54); const fx = run(w, 4); assert.equal(fx.some((e) => e[1] === 'b'), went, row); assert.equal(w.wall[idx(94, 50)] === EMBER, !went); }
});
test('a spring throws the whole row in front of it, and a clock in the row puts off what is behind', () => {
  const land = (row) => { const [w] = field(); stand(w, 90, 50, row); beast(w, 89, 54); const fx = run(w, 6), t = fx.find((e) => e[1] === 't'), b = fx.find((e) => e[1] === 'b'); assert.ok(t && b, row); return [t[2].length, b[0] - t[0]]; };
  const [n, soon] = land('眼簧焰石'), [m, late] = land('眼簧焰鐘'); assert.equal(n, 2); assert.equal(m, 2); assert.ok(late > soon + 1, `${late} > ${soon}`);
});
test('an ember against the heart is the end of whoever carries it', () => {
  const [w, c] = field(); const b = w.make({ c: c.id, kind: '傻', plan: readShape(['焰', '心', '肉']), x: 90, y: 50 }); w.crowd(); w.shock(b.x, b.y, b); assert.ok(!w.bodies.has(b.id)); assert.match(w.news.at(-1).text, /把自己炸死了/);
});
test('what is cut off from the heart falls away and can be picked up', () => {
  const [w] = field(), b = beast(w, 90, 50, { plan: readShape(['肉心肉鐵']) }); w.crowd(); const i = b.plan.findIndex((p) => p[0] === 1); w.hurt(b, i, 99); assert.equal(b.hp.filter((h) => h > 0).length, 2, 'the iron that hung on it went too'); assert.ok([...w.lm].includes(IRON));
});
test('light bodies cross water and heavy ones do not', () => { const at = (r) => nature(readShape(r).map((p) => p[2])).floats; assert.ok(at(['木木木', '肉心肉', '木木木'])); assert.ok(!at(['石', '心', '肉'])); });
test('shapes are checked', () => { for (const r of [['肉肉'], ['心．肉'], ['心心'], ['心龍'], [], ['心' + '肉'.repeat(9)]]) assert.throws(() => readShape(r), { name: 'Error' }); assert.throws(() => readShape(['心'], { heart: false })); });

test('a place is emptied block by block, and the tide lays others somewhere else', () => {
  const w = new World(7), c = w.found('甲'), p = w.points[0], was = w.points.map((q) => `${q.x},${q.y}`), i = [...w.lp].map((v, k) => (v === p.id ? k : -1)).filter((k) => k >= 0); assert.equal(i.reduce((s, k) => s + w.ln[k], 0), p.left); for (const k of i) while (w.lp[k] === p.id) w.take(k); assert.equal(p.left, 0);
  const stock = { ...c.stock }; w.tideAt = w.t; w.warned = true; w.second(); assert.notDeepEqual(w.points.map((q) => `${q.x},${q.y}`), was); assert.ok(w.points.every((q) => q.left > 0)); for (const m of [IRON, STONE, WOOD]) assert.ok(c.stock[m] <= stock[m] && c.stock[m] > 0, 'what is in the nest stays'); assert.ok(w.tideAt > w.t + TIDE - 2);
});
test('a tribe nobody leads gets by on its own, and the wild does not take over', () => { const w = new World(9), c = w.found('甲'); run(w, 420); const all = [...w.bodies.values()]; assert.ok(all.filter((b) => b.c === c.id).length >= 4); assert.ok(all.filter((b) => !b.c).length <= 72); assert.ok(new Set(all.filter((b) => !b.c).map((b) => b.kind)).size > 4); });
test('a call is heard, not obeyed: those who have lost heart stay where they are', () => {
  for (const [mood, goes] of [[0.9, true], [0.15, false]]) { const [w, c] = field(), n = w.nests(c.id)[0]; const b = w.make({ c: c.id, kind: '工', plan: readShape(['心肉']), x: n.x + 4, y: n.y, mood }); b.lazy = 0; const o = TOOLS.urge.run(w, c, { who: '工', do: '去', at: `${n.x + 15},${n.y}` }); assert.match(o, /看他們自己/); run(w, 4); assert.equal(b.act?.o !== undefined, goes); if (!goes) assert.match(TOOLS.look.run(w, c, {}), /不想聽/); }
});
test('wild things that keep being fed come over', () => { const [w, c] = field(), b = beast(w, 90, 50); b.next = 0; b.e = 40; for (let k = 0; k < 8; k++) w.drop(92, 50, FLESH, c.id); run(w, 40, () => b.c === c.id); assert.equal(b.c, c.id); });
test('a world put away and opened again goes on', () => { const w = new World(3); w.found('甲'); run(w, 30); const o = World.load(v8.deserialize(v8.serialize(w.save()))); assert.equal(o.bodies.size, w.bodies.size); run(o, 20); assert.ok(o.t > w.t + 19); });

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
