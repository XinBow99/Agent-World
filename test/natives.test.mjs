import test from 'node:test'; import assert from 'node:assert/strict'; import { World } from '../src/world.mjs'; import { world, run, must } from './util.mjs';
const steps = async (w, n) => { for (let i = 0; i < n; i++) { w.step(); await null; } };
/** Flat, empty grass around Ada, no weather, no monsters, and no band but the one we put there. */
const field = async () => {
  const w = world(42, false); w.awaken({ off: ['raiders', 'nests', 'wild', 'aging', 'air', 'climate'] }); w.nature.em.peopled = true; const [a, b] = ['Ada', 'Bob'].map((name) => w.join({ name })), X = a.x, Y = a.y; w.nature.vars.monsters = w.nature.vars.disasters = 0;
  for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) { const c = w.at('earth', 0, X + dx, Y + dy); if (c) w.set('earth', 0, c.i, { g: 'grass', b: 'air' }); } Object.assign(b, { x: X + 1, y: Y }); return { w, a, b, X, Y };
};
const stray = (w, x, y, o = {}) => { const m = { id: ++w.seq, kind: 'native', planet: 'earth', layer: 0, x, y, hp: 60, genes: { size: 1, yield: 1, calm: 1 }, sex: 'm', age: 200, food: 60, bond: 0, ...o }; w.mobs.push(m); return m; };
const hire = (w, a, o) => Object.assign(w.follows(a, stray(w, a.x, a.y + 1, o)), { bond: 60, food: 90 });

test('they live all over the world in small bands, no two alike, and an older save meets them too', () => {
  const w = world(42, false); w.awaken(); w.step(); const l = w.mobs.filter((m) => m.kind === 'native'); assert.equal(l.length, 300); assert.ok(new Set(l.map((m) => JSON.stringify(m.genes))).size > 250); assert.ok(l.every((m) => !w.at('earth', 0, m.x, m.y).g.water)); const xs = l.map((m) => m.x); assert.ok(Math.max(...xs) - Math.min(...xs) > w.planet('earth').w / 2);
  const old = JSON.parse(w.serialize()); old.mobs = []; delete old.nature.em.peopled; old.nature.em.told = old.nature.em.told.filter((k) => k !== 'natives'); const q = World.load(JSON.stringify(old)); q.awaken(); q.step(); assert.equal(q.peopled(), 300); const again = World.load(q.serialize()); again.awaken(); again.step(); assert.equal(again.peopled(), 300, 'not settled twice');
});
test('good food wins one over sooner; he gives his name, follows, and works by the lines he is told', async () => {
  const { w, a, X, Y } = await field(), m = stray(w, X + 3, Y), n = stray(w, X - 3, Y); Object.assign(a.inv, { cooked_meat: 20, berries: 40 }); const meals = async (q, item) => { for (let i = 1; i < 60; i++) { const r = await must(w, a, 'feed', { item, id: q.id }); if (/跟著你/.test(r.text)) return i; await must(w, a, 'wait', { ticks: 60 }); } };
  const good = await meals(m, 'cooked_meat'), poor = await meals(n, 'berries'); assert.ok(good < 6 && poor > good * 2, `${good} ${poor}`); const r = w.natives().find((q) => q.id === m.id); assert.equal(w.byName(r.name), null); assert.ok(!w.mobs.includes(m));
  await must(w, a, 'move_to', { x: X + 12, y: Y }); await must(w, a, 'wait', { ticks: 60 }); assert.ok(w.dist(w.planet('earth'), a.x, a.y, r.x, r.y) <= 3, 'keeps close until told otherwise');
  w.set('earth', 0, w.at('earth', 0, a.x + 2, a.y).i, { b: 'chest', meta: { owner: 'Ada', inv: { wood: 9 } } }); await must(w, a, 'robot', { op: 'program', name: r.name, rules: [`true -> take {"items":{"wood":9},"x":${a.x + 2},"y":${a.y}}`] }); await must(w, a, 'wait', { ticks: 80 }); assert.equal(r.inv.wood, 9); assert.match((await must(w, a, 'robot', { op: 'read', name: r.name })).text, /飽食 .*力氣 1 手腳 1/);
});
test('strength and quick hands show in what he does', async () => {
  const { w, a } = await field(), big = hire(w, a, { genes: { size: 1.4, yield: 1, calm: 1 } }), small = hire(w, a, { genes: { size: 0.6, yield: 1, calm: 1 } }); assert.ok(big.max > small.max * 2); assert.ok(w.cap(big) > w.cap(small)); assert.ok(w.power(big).dmg > w.power(small).dmg); Object.assign(big.inv, { stone_spear: 1, hide_coat: 1 }); assert.deepEqual(w.viewRobot(big).gear, ['hide_coat', 'stone_spear'], 'people watching can see what he carries'); assert.deepEqual(w.viewRobot(small).gear, [null, null]); assert.match((await run(w, a, 'robot', { op: 'mend', name: small.name })).text, /是人/);
  const time = async (y) => { const r = hire(w, a, { genes: { size: 1, yield: y, calm: 1 } }); w.program(a, r, ['true -> wait {"ticks":100}']); let n = 0; while (!r.act) await steps(w, 1); a.lastActive = w.tick; while (r.act) { await steps(w, 1); n++; } return n; }; assert.ok((await time(1.4)) < (await time(0.7)) * 0.6);
});
test('he eats what he carries; starved long enough he puts everything down and goes, and is a stranger again', async () => {
  const { w, a } = await field(), r = hire(w, a, { food: 90 }); Object.assign(r, { food: 10 }); r.inv.cooked_meat = 1; r.inv.stone = 5; const beat = () => w.livesOn(r); beat(); assert.equal(r.inv.cooked_meat, undefined); assert.ok(r.food > 30); for (let i = 0; i < 80 && w.robotNamed(r.name); i++) beat();
  assert.equal(w.robotNamed(r.name), null); const m = w.mobs.find((q) => q.id === r.id); assert.equal(m.kind, 'native'); assert.deepEqual(m.genes, r.genes); assert.equal(m.bond, 0); assert.ok([...w.meta.values()].some((q) => q.inv?.stone === 5)); assert.ok(a.inbox.some((t) => /不跟你了|不見了/.test(t)) || a.losses?.length);
});
test('someone else can win him away, unless his own feeds him well; beating him drives him off', async () => {
  const { w, a, b } = await field(), r = hire(w, a); b.inv.cooked_meat = 40; a.inv.cooked_meat = 40; const day = async (who) => { const q = await must(w, who, 'feed', { item: 'cooked_meat', id: r.id }); await must(w, who, 'wait', { ticks: 60 }); return q.text; };
  assert.match(await day(b), /還是跟著 Ada/); await day(a); assert.equal(r.owner, 'Ada'); let t; for (let i = 0; i < 9 && r.owner === 'Ada'; i++) t = await day(b); assert.equal(r.owner, 'Bob'); assert.match(t, /現在跟著你/); assert.ok(w.owns(b, r) && !w.owns(a, r));
  const was = r.bond; w.hurt(r, 1, 'Bob', b); assert.ok(r.bond < was); assert.ok(!(await run(w, a, 'take', { who: r.name })).ok, 'he keeps an eye on his things');
});
test('nothing happens to him while nobody is awake nearby, and a crowd of them is not sent every frame', async () => {
  const { w, a, b } = await field(), r = hire(w, a), wild = stray(w, a.x + 4, a.y); w.program(a, r, ['true -> wait {"ticks":5}']); await steps(w, 20); assert.ok(!r.still && !wild.still); a.lastActive = b.lastActive = -99999; await steps(w, 11); const food = r.food; assert.ok(r.still); await steps(w, 3000); assert.equal(r.food, food); assert.equal(r.owner, 'Ada');
  w.tick = Math.floor(w.tick / 40) * 40 + 1; let f = w.takeFrame(); assert.ok(!f.still && !f.mobs.some((m) => m[0] === r.name || m[0] === wild.id)); w.tick += 39; f = w.takeFrame(); assert.ok(f.still.some((m) => m[0] === r.name && m[7].native) && f.still.some((m) => m[0] === wild.id));
});
test('children take after both parents, and grow up', async () => {
  const { w, a } = await field(), ma = hire(w, a, { sex: 'f', genes: { size: 1.4, yield: 1.4, calm: 1 } }), pa = hire(w, a, { genes: { size: 1.4, yield: 1.2, calm: 1 } }); pa.x = ma.x; const real = Math.random; try { Math.random = () => 0.05; w.livesOn(ma); } finally { Math.random = real; } const kid = w.natives().find((r) => r.age === 0); assert.equal(kid.owner, 'Ada'); assert.ok(kid.genes.size > 1.2); w.program(a, kid, ['true -> wait {"ticks":5}']); await steps(w, 30); assert.equal(kid.act, null, 'too young'); kid.age = 80; await steps(w, 12); assert.ok(kid.act);
});
test('he counts neither as a robot of yours nor as a citizen, and auto-hunting leaves strangers alone', async () => {
  const { w, a, X, Y } = await field(); w.addItem({ id: 'bot', zh: '僕', robot: { hp: 90, thrift: 2 }, h: 3, e: 3, n: 0, v: 0 }); for (let i = 0; i < 6; i++) hire(w, a); a.inv.bot = 5; for (let i = 0; i < 5; i++) w.wakeRobot(a, 'bot', `機${i}`); a.inv.flag = 1; await must(w, a, 'build', { item: 'flag', x: X - 2, y: Y }); await must(w, a, 'found_polity', { name: '海邊' }); assert.deepEqual(w.citizens(w.polityOf(a)).map((c) => c.name), ['Ada']);
  const m = stray(w, X + 1, Y + 1), s = { id: ++w.seq, kind: 'sheep', planet: 'earth', layer: 0, x: X + 5, y: Y, hp: 5 }; w.mobs.push(s); await must(w, a, 'hunt', {}); assert.equal(m.hp, 60);
});
test('one order moves a whole band, and they know an enemy nation from a neutral one', async () => {
  const { w, a, b, X, Y } = await field(), c = w.join({ name: 'Cat' }); Object.assign(b, { x: X + 14, y: Y }); Object.assign(c, { x: X - 1, y: Y - 1 }); for (const [q, name] of [[a, '東'], [b, '西']]) { q.inv.flag = 1; await must(w, q, 'build', { item: 'flag', x: q.x, y: q.y + 2 }); await must(w, q, 'found_polity', { name }); }
  const mine = [hire(w, a), hire(w, a), hire(w, a)], foe = hire(w, b); await steps(w, 11); assert.equal(foe.polity, b.polity); foe.x = X + 5; foe.y = Y; w.program(b, foe, ['true -> wait {"ticks":5}']); const s = () => w.sense(mine[0]); assert.equal(s().enemy, null); assert.equal(s().who, 'Cat');
  const [p, q] = [w.polityOf(a), w.polityOf(b)]; p.relations[q.id] = q.relations[p.id] = 'war'; assert.equal(s().enemy, foe.name, 'a neutral standing closer does not hide him');
  const t = (await must(w, a, 'robot', { op: 'program', name: '*', rules: ['enemy != null && enemy_dist <= 8 -> attack {"target":"=enemy"}'] })).text; assert.match(t, /、.*、.*記住了 1 條/); assert.equal(foe.lines.length, 1); assert.match(foe.lines[0], /wait/, 'only your own listen'); for (let i = 0; i < 200 && !foe.down; i++) { a.lastActive = b.lastActive = w.tick; await steps(w, 1); } assert.ok(foe.down, JSON.stringify([foe.hp, mine.map((r) => [r.hp, r.x, r.act?.name, r.log])])); assert.equal(c.hp, 100);
});
test('a line that strikes cuts short whatever was being done below it, and the work goes on afterwards', async () => {
  const { w, a, X, Y } = await field(), r = hire(w, a), go = [`foe != null && foe_dist <= 3 -> attack {"target":"=foe"}`, `x != ${X + 14} -> move_to {"x":${X + 14},"y":${Y}}`]; w.program(a, r, go); const wolf = { id: ++w.seq, kind: 'wolf', planet: 'earth', layer: 0, x: X + 6, y: Y + 1, hp: 8, trust: 1, sated: w.tick }, t = w.tick; w.mobs.push(wolf);
  for (let i = 0; i < 400 && r.x !== X + 14; i++) { a.lastActive = w.tick; await steps(w, 1); } assert.ok(wolf.down, 'did not walk past'); assert.equal(r.x, X + 14); assert.ok(w.tick - t < 120, `${w.tick - t}`);
});
test('when there is more to do than time for it, everyone still gets a turn', async () => {
  const { w, a } = await field(), all = Array.from({ length: 30 }, () => hire(w, a)); for (const r of all) w.program(a, r, ['true -> wait {"ticks":200}']); await steps(w, 12); assert.ok(all.every((r) => r.act)); const before = all.map((r) => r.work), real = performance.now; let ms = 0;
  try { performance.now = () => (ms += 30); w.step(); const once = all.filter((r, i) => r.work > before[i]).length; assert.ok(once > 0 && once < 30, `${once} moved`); for (let i = 0; i < 5; i++) w.step(); } finally { performance.now = real; } const got = all.map((r, i) => r.work - before[i]); assert.ok(Math.min(...got) >= 1 && Math.max(...got) - Math.min(...got) <= 1, `${got}`);
});
test('one who is nearly beaten stops fighting and does the next thing he was told', async () => {
  const { w, a, b, X, Y } = await field(), r = hire(w, a); Object.assign(b, { x: X + 2, y: Y }); w.program(a, r, ['who != null -> attack {"target":"=who"}', `x != ${X - 8} -> move_to {"x":${X - 8},"y":${Y}}`]); const go = async (n) => { for (let i = 0; i < n; i++) { a.lastActive = b.lastActive = w.tick; if (!b.act) run(w, b, 'wait', { ticks: 50 }); await steps(w, 1); } };
  r.hp = r.max / 10; const before = w.chronicle.length; await go(60); assert.equal(b.hp, 100); assert.equal(r.x, X - 8); assert.equal(w.chronicle.slice(before).filter((e) => e.type === 'conflict').length, 0, 'no empty threats'); r.hp = r.max * 0.4; r.x = X; r.rest = []; await go(40); assert.ok(b.hp < 100, 'still fights when hurt');
});
