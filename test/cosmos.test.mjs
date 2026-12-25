import test from 'node:test'; import assert from 'node:assert/strict'; import { world, run, must } from './util.mjs'; import { World } from '../src/world.mjs'; import { invoke } from '../src/tools.mjs'; import { DAY, SOL } from '../src/data.mjs';
const NIGHT = DAY - 300, fresh = () => { const w = world(42, false); w.awaken(); const a = w.join({ name: 'Ada' }), b = w.join({ name: 'Bo' }); Object.assign(b, { x: a.x, y: a.y }); w.nature.vars.monsters = w.nature.vars.disasters = 0; w.tick = DAY * 3 + NIGHT; w.openHeavens(); a.sky = b.sky = undefined; return { w, a, b }; };
const give = (w, a, id, d) => { w.addItem({ id, zh: id, h: 1, e: 1, n: 0, v: 0, ...d }); a.inv[id] = d.count ?? 1; }, rested = (a) => Object.assign(a, { hp: 100, food: 100, water: 100, energy: 100 });
const stars = (w, a, lens = 1) => w.heavens(a, lens).out.filter((g) => !g.sol);

test('the sky is the same for a seed, spreads evenly, and never lists what cannot be seen', async () => {
  const { w, a } = fresh(), q = world(42, false); assert.deepEqual(w.star(77), q.star(77)); assert.notDeepEqual(w.star(77), world(43, false).star(77));
  const { x, y } = w.starMap(); let near = 0, half = 0; for (let n = 1; n <= 999999; n++) { const d = Math.hypot(x[n], y[n]); assert.ok(d > 0.5 || (near += 100) < 0, `star ${n} sits on the sun`); if (d < 100) near++; if (d < 5000 / Math.SQRT2) half++; } assert.ok(near > 300 && near < 500, `${near} within 100`); assert.ok(Math.abs(half - 500000) < 5000);
  const r = await must(w, a, 'sky', {}); assert.match(r.text, /exo-\d+/); assert.ok(!/europa|titan/.test(r.text), 'too faint for bare eyes'); assert.ok(!/推力|光程/.test(r.text), 'a first look tells nothing about distance');
  assert.ok(!/exo-<|europa|titan|礦物 /.test(invoke(w, a, 'guide', { topic: 'space' }).text)); assert.match((await run(w, a, 'launch', { planet: 'nowhere' })).text, /沒有人知道/);
});
test('daylight, a roof and the ground overhead hide the stars', async () => {
  const { w, a } = fresh(); w.tick = DAY * 4 + 200; assert.match((await run(w, a, 'sky', {})).text, /天太亮/); w.tick = DAY * 4 + NIGHT; a.layer = 1; assert.match((await run(w, a, 'sky', {})).text, /地下/); a.layer = 0; assert.equal((await run(w, a, 'sky', {})).ok, true);
});
test('two looks a season apart give the distance, and better glass shows more', async () => {
  const { w, a } = fresh(), g = stars(w, a).sort((p, q) => p.d - q.d)[0]; assert.ok(g.d < 12, `${g.d}`); give(w, a, 'glass', { lens: Math.ceil(g.d) });
  const one = await must(w, a, 'sky', { op: 'watch', id: g.id }); assert.ok(!/推力/.test(one.text)); assert.match(one.text, /暗點/); assert.ok(!/空氣/.test(one.text)); assert.equal(w.nature.sky[g.id].by, 'Ada');
  w.tick += DAY * 3; rested(a); const two = await must(w, a, 'sky', { op: 'watch', id: g.id }); assert.match(two.text, /推力 \d+/); give(w, a, 'glass2', { lens: Math.ceil(g.d * 8) }); assert.match((await must(w, a, 'sky', { op: 'watch', id: g.id })).text, /空氣[\s\S]*硬度約/);
  const q = World.load(w.serialize()); assert.equal(q.agents.Ada.sky[g.id].d, 1); assert.equal(q.nature.sky[g.id].by, 'Ada');
});
test('names and places pass from person to person, not to everyone', async () => {
  const { w, a, b } = fresh(), g = stars(w, a)[0]; await must(w, a, 'sky', {}); await must(w, a, 'sky', { op: 'name', id: g.id, name: '燈塔' }); assert.equal(b.sky?.[g.id], undefined); assert.equal((await run(w, b, 'sky', { op: 'tell', id: g.id, to: 'Ada' })).ok, false);
  b.inbox = []; await must(w, a, 'sky', { op: 'tell', id: g.id, to: 'Bo' }); assert.equal(b.sky[g.id].name, '燈塔'); assert.ok(b.inbox.some((m) => m.includes('燈塔'))); assert.match((await must(w, b, 'sky', { op: 'chart' })).text, /燈塔/);
});
test('how far, how long and how much fuel follow from where things are', () => {
  const { w } = fresh(), F = [], T = []; for (let d = 0; d < 60; d += 2) { w.tick = d * DAY; const r = w.route('earth', 'mars'); F.push(r.fuel); T.push(r.ticks); assert.equal(Math.ceil(w.route('earth', 'moon').fuel), 10); } assert.ok(Math.max(...F) > Math.min(...F) * 1.3, 'the day of leaving matters'); assert.ok(Math.max(...T) > Math.min(...T) + 30);
  const { x, y } = w.starMap(), by = []; for (let n = 1; n < 999999 && by.length < 400; n++) if (Math.hypot(x[n], y[n]) < 100) by.push([Math.hypot(x[n], y[n]), w.route('earth', `exo-${n}`)]); by.sort((p, q) => p[0] - q[0]); for (let i = 1; i < by.length; i++) assert.ok(by[i][1].fuel >= by[i - 1][1].fuel - 1e-6); for (const [, r] of by) assert.ok(r.ticks <= DAY && r.ticks > 100);
  for (const [, r] of by.slice(0, 50)) assert.ok(Number.isFinite(r.fuel)); assert.ok(w.lightTicks('earth', 'exo-5') <= 2000); assert.ok(w.lightTicks('earth', 'moon') < w.lightTicks('earth', 'titan'));
});
test('a crossing takes its time, for everyone aboard, even if the world is reloaded on the way', async () => {
  const { w, a, b } = fresh(), g = stars(w, a).filter((s) => s.id.startsWith('exo-')).sort((p, q) => p.d - q.d)[0]; w.addBlock({ id: 'hill', zh: 'hill', pad: true, solid: true, hard: 1, tier: 0, drops: {} }); w.set('earth', 0, w.at('earth', 0, a.x + 1, a.y).i, { b: 'hill' });
  give(w, a, 'ship2', { ship: 2 }); give(w, a, 'push', { thrust: 5, count: 5 }); for (const o of [a, b]) give(w, o, 'shell', { suit: true, warm: true });
  assert.match((await run(w, a, 'launch', { planet: g.id })).text, /不知道它有多遠/); assert.equal(a.inv.push, 5); a.inv.push = 60; const way = w.route('earth', g.id), t0 = w.tick, p = invoke(w, a, 'launch', { planet: g.id, crew: ['Bo'] }); let done = null; p.then((r) => (done = r));
  while (b.planet === 'earth' && w.tick < t0 + 400) { w.step(); await null; } assert.equal(b.planet, g.id); assert.equal(done, null, 'still under way'); assert.match((await run(w, b, 'rest', {})).text, /還在航行/); const q = World.load(w.serialize()); assert.equal(q.agents.Bo.planet, g.id); assert.ok(q.agents.Bo.transit > q.tick);
  while (!done) { w.step(); await null; } assert.equal(done.ok, true, done.text); assert.ok(w.tick - t0 >= way.ticks - 5, `${w.tick - t0} of ${way.ticks}`); assert.ok(a.oxygen > 400 || w.defOf(g.id).air); assert.equal(a.inv.push, 60 - Math.ceil((way.fuel * 1.2) / 5)); assert.ok(a.sky[g.id].d); assert.ok(w.heavens(a, 1).out.some((s) => s.id === 'earth'), 'the home sun is a star from there');
});
test('a world with a history keeps what its people knew, and spectators learn no code that nobody has found', () => {
  const w = world(42, false); const a = w.join({ name: 'Old' }); w.tick = 9000; w.planet('exo-1'); w.awaken(); w.openHeavens(); for (const id of ['moon', 'mars', 'europa', 'titan', 'exo-1']) assert.equal(a.sky[id].d, 1, id); const n = a.inbox.length; w.openHeavens(); assert.equal(a.inbox.length, n, 'told once'); assert.equal(w.join({ name: 'New' }).sky, undefined);
  const v = JSON.stringify(w.viewSky()); assert.deepEqual([...new Set(v.match(/exo-\d+/g))], ['exo-1']); w.nature.em.off = ['cosmos']; assert.equal(w.viewSky().on, false); assert.equal(w.delay(a, a), 0);
});
test('looking up stays cheap however strong the glass', () => { const { w, a } = fresh(); w.starMap(); for (const lens of [1, 30, 1000]) for (const to of [undefined, 90]) { let best = Infinity; for (let i = 0; i < 4; i++) { const t = performance.now(); w.heavens(a, lens, to); best = Math.min(best, performance.now() - t); } assert.ok(best < 60, `${lens}/${to}: ${best} ms`); } });
test('the finder names a world, for everyone; anyone else only for themselves', async () => {
  const { w, a, b } = fresh(), g = stars(w, a).filter((s) => s.id.startsWith('exo-')).sort((p, q) => p.d - q.d)[0]; for (const o of [a, b]) give(w, o, 'glass', { lens: 20 }); assert.match((await must(w, a, 'sky', { op: 'watch', id: g.id })).text, /名字由你取/); assert.ok(!/名字由你取/.test((await must(w, b, 'sky', { op: 'watch', id: g.id })).text));
  await must(w, b, 'sky', { op: 'name', id: g.id, name: '乙星' }); assert.notEqual(w.defOf(g.id).zh, '乙星'); w.planet(g.id); await must(w, a, 'sky', { op: 'name', id: g.id, name: '故鄉二號' }); for (const q of [w, World.load(w.serialize())]) { assert.equal(q.defOf(g.id).zh, '故鄉二號'); assert.equal(q.planet(g.id).def.zh, '故鄉二號'); assert.equal(q.viewSky().known.find((k) => k.id === g.id).zh, '故鄉二號'); assert.equal(q.agents.Bo.sky[g.id].name, '乙星'); }
  await must(w, a, 'sky', { op: 'watch', id: 'moon' }); await must(w, a, 'sky', { op: 'name', id: 'moon', name: '玉盤' }); assert.equal(w.defOf('moon').zh, '月球', 'nobody is first to see the Moon');
});
test('the home sun has its real family, without names, and every world with ground can be stood on', async () => {
  const { w } = fresh(), F = w.family('sol'), P = F.map((id) => w.place(id)); assert.equal(F.filter((id, i) => P[i].host === id && w.place(id).size >= 0.5 && !SOL[id]?.comet).length, 8, 'eight planets'); assert.equal(F.length, 35);
  assert.deepEqual(Object.values(SOL).filter((d) => d.gas).map((d) => Math.round(d.r)), [5, 10, 19, 30]); for (const id of ['europa', 'titan']) assert.ok(w.gap(id, w.place(id).host).d <= 0.01, `${id} goes with what it circles`);
  for (const d of Object.values(SOL)) { assert.equal(w.defOf(d.id).zh, `無名的世界 ${d.id}`); if (d.gas) continue; const Q = w.planet(d.id); let free = 0; for (let i = 0; i < Q.w * Q.h; i++) { const c = w.at(d.id, 0, i % Q.w, Math.floor(i / Q.w)); assert.ok(c.b, d.id); if (!c.g.solid && !c.g.water && !c.b.solid) free++; } assert.ok(free > Q.w * Q.h * 0.15, `${d.id}: ${free}`); for (const o in d.ores) assert.ok(w.blockIdx[o] !== undefined, `${d.id} ${o}`); }
});
test('bare eyes find the bright wanderers, glass the rest; a comet comes and goes', async () => {
  const { w, a } = fresh(), local = (lens) => w.heavens(a, lens).out.filter((g) => g.sol).map((g) => g.id), bare = local(1); for (const r of [0.39, 0.72, 5.2, 9.5]) assert.ok(bare.some((id) => SOL[id]?.r === r), `${r} is bright`); assert.ok(!bare.some((id) => SOL[id]?.r >= 19)); assert.ok(local(4).length > bare.length + 5); assert.equal(local(200).length >= 32, true);
  const c = Object.values(SOL).find((d) => d.comet).id, R = []; for (let d = 0; d < 41; d++) R.push(w.place(c, d * DAY).r); assert.ok(Math.min(...R) < 3 && Math.max(...R) > 15); assert.ok(R.filter((r) => r < 3).length < 14, 'seldom near');
  const id = bare.find((k) => SOL[k]?.r === 0.72), seen = await must(w, a, 'sky', { op: 'watch', id }); assert.match(seen.text, /名字由你取/); await must(w, a, 'sky', { op: 'name', id, name: '晨光' }); assert.equal(w.defOf(id).zh, '晨光'); const v = w.viewSky(); assert.deepEqual([...new Set(JSON.stringify(v).match(/sol-\w\d/g))], [id], 'only what was found has a code'); assert.equal(v.sol.length, 35); assert.equal(v.found[0].by, 'Ada');
});
test('other suns have as many worlds as the seed says, some without ground', async () => {
  const { w, a } = fresh(), n = {}; let gas = 0; for (let i = 1; i <= 400; i++) { const F = w.family(`exo-${i}`); n[F.length] = (n[F.length] ?? 0) + 1; for (const id of F) { const d = w.defOf(id); assert.equal(d.id, id); if (d.gas) { gas++; assert.notEqual(id, `exo-${i}`); } } assert.throws(() => w.defOf(`exo-${i}-${F.length + 1}`)); } assert.deepEqual(Object.keys(n), ['1', '2', '3', '4', '5', '6', '7', '8']); assert.ok(gas > 200);
  const star = [...Array(400)].map((_, i) => `exo-${i + 1}`).find((s) => w.family(s).length > 3 && !w.defOf(`${s}-2`).gas), hop = w.route(star, `${star}-2`), home = w.route(star, 'earth'); assert.ok(hop.sol && hop.ticks < home.ticks); const g = stars(w, a).filter((s) => w.family(s.id).length > 1).sort((p, q) => p.d - q.d)[0]; give(w, a, 'glass', { lens: Math.ceil(g.d * 2) }); assert.match((await must(w, a, 'sky', { op: 'watch', id: g.id })).text, new RegExp(`別的暗點：${g.id}-2`)); assert.ok(a.sky[`${g.id}-2`]);
  Object.assign(a, { planet: star, x: 5, y: 5 }); w.planet(star); assert.ok(w.heavens(a, 50).out.some((q) => q.id === `${star}-2` && q.sol)); assert.equal(w.heavens(a, 50).out.filter((q) => q.id === star).length, 0);
  Object.assign(a, { planet: 'earth' }); give(w, a, 'ship2', { ship: 2 }); w.addBlock({ id: 'hill', zh: 'hill', pad: true, solid: true, hard: 1, tier: 0, drops: {} }); const p = w.spawnPoint(); Object.assign(a, { x: p.x, y: p.y }); w.set('earth', 0, w.at('earth', 0, a.x + 1, a.y).i, { b: 'hill' }); give(w, a, 'push', { thrust: 100, count: 9 }); give(w, a, 'shell', { suit: true }); const r = await run(w, a, 'launch', { planet: Object.values(SOL).find((d) => d.gas).id }); assert.match(r.text, /沒有可以降落/); assert.equal(a.inv.push, 9);
});
