// People who were here before anyone arrived. In the wild they are creatures like any other, and each is born different:
// size is strength and appetite, yield is quick hands, calm is how soon they trust. Feed one well enough and he follows
// you; from then on he has the same kind of body as a robot (robots.mjs), carries things and does what he was told line
// by line. What differs is what differs about people: he eats, he can be won over by someone else, he leaves when he is
// starved or beaten, he has children and he dies. He belongs to a person, not to a nation, and has no vote.
// Nothing about him moves while nobody is awake nearby, so being away starves no one and a crowd costs next to nothing.
import { DAY } from './data.mjs';
import { GameError } from './law.mjs';
const fail = (m) => { throw new GameError(m); }, rnd = (n) => Math.floor(Math.random() * n), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cap = () => Number(process.env.MAX_NATIVES ?? 300); // a limit for the server, wild and kept together
export const GROWN = 72, OLD = 24 * 60, NEAR = 40; // the first two in beats of 100 ticks spent near someone awake: three days, sixty days
const WIN = 50, QUIT = 15, TRUST = 0.35;
const SOUNDS = [...'阿巴卡達魯米娜薩塔烏諾庫莉瓦雅哈古索蒂摩'];

export const NativeMixin = {
  natives() { return this.robots().filter((r) => r.native); },
  folkOf(m) { return !!m.native || !!this.species[m.kind]?.folk; },
  wildFolk() { return this.mobs.reduce((n, m) => n + (this.folkOf(m) ? 1 : 0), 0); },
  peopled() { return this.natives().length + this.mobs.filter((m) => m.hp > 0 && this.folkOf(m)).length; },
  nativeName() { for (;;) { const n = Array.from({ length: 3 }, () => SOUNDS[rnd(SOUNDS.length)]).join(''); if (!this.agents[n] && !this.robotNamed(n)) return n; } },
  born() { const v = () => +(0.6 + Math.random() * 0.8).toFixed(2); return { size: v(), yield: v(), calm: v() }; },

  // ---- where they live: small bands on open ground, away from what others have built
  band(homes = this.haunts()) {
    const P = this.planet('earth'), d = this.species.native;
    for (let t = 0; t < 200; t++) {
      const x = rnd(P.w), y = rnd(P.h), c = this.at('earth', 0, x, y); if (!c || !d.biomes.includes(c.biome) || this.polityAt('earth', x, y) || homes.some((h) => this.dist(P, h.x, h.y, x, y) < 16)) continue; let put = 0;
      for (let k = 0, n = Math.min(3 + rnd(5), cap() - this.peopled()); k < 40 && put < n; k++) { const q = this.at('earth', 0, x + rnd(9) - 4, y + rnd(9) - 4); if (!this.open(q) || q.g.built) continue; const genes = this.born(); this.mobs.push({ id: ++this.seq, kind: 'native', planet: 'earth', layer: 0, x: q.x, y: q.y, hp: Math.round(d.hp * genes.size), genes, sex: Math.random() < 0.5 ? 'f' : 'm', age: GROWN + rnd(OLD / 2), food: 50 + rnd(40), bond: 0, still: true }); put++; }
      if (put) return put;
    } return 0;
  },
  tickNatives() {
    if (!this.em('natives')) return; const e = this.nature.em;
    if (!e.peopled) { e.peopled = true; const homes = this.haunts(); while (this.peopled() < cap() && this.band(homes)); } else if (this.tick % DAY === 0 && this.peopled() < cap()) this.band();
    if (this.tick % 10 === 0) { const up = Object.values(this.agents).filter((a) => !this.asleep(a)); for (const m of [...this.mobs, ...this.natives()]) if (this.folkOf(m)) { const P = this.planet(m.planet); m.still = !up.some((a) => a.planet === m.planet && a.layer === m.layer && this.dist(P, a.x, a.y, m.x, m.y) <= NEAR); if (m.native) m.polity = this.ownerOf(m)?.polity ?? null; } }
    for (const r of this.natives()) if (!r.still && !r.down && (this.tick + r.id * 2) % 100 === 0) this.livesOn(r);
  },

  // ---- won over, and lost again
  /** A meal from someone's hand; the better the food, the more it counts. From anyone but his own, it counts against whoever he follows now. */
  treat(a, m, item) {
    if (m.down) fail('他昏倒了，吃不下'); const v = this.items[item].food, k = v * TRUST * m.genes.calm, own = m.native && this.owns(a, m); m.food = Math.min(100, m.food + v); m.sated = this.tick + 300; m.angry = false;
    if (own) { m.bond = Math.min(100, m.bond + k); return `${m.name} 吃了 ${item}，飽 ${Math.round(m.food)}`; }
    if (!m.native) { m.bond = Math.min(100, m.bond + k); if (m.bond < WIN) return `${this.callOf(m)} 吃了你給的 ${item}。${m.bond > 35 ? '他不太怕你了' : m.bond > 15 ? '他還有點警戒' : '他很警戒'}（過一會兒才會再吃）`; const r = this.follows(a, m); return `他說他叫 ${r.name}，從現在起跟著你。用 robot {op:"program",name:"${r.name}"} 交代他做事，記得給他吃的`; }
    const o = this.ownerOf(m); m.bond -= k; if (m.bond >= QUIT) return `${m.name} 吃了你給的 ${item}，但他還是跟著 ${o?.name}`;
    if (o) this.loss(o, a, m, `${m.name} 跟 ${a.name} 走了`, `${m.name} 不見了`); Object.assign(m, { owner: a.name, keeper: this.root(a).name, by: a.name, trust: [], lines: [], rest: [], bond: WIN, polity: a.polity }); if (m.act) m.act.abort = '他換了要跟的人'; return `${m.name} 不跟 ${o?.name ?? '原來的人'} 了，現在跟著你`;
  },
  follows(a, m) {
    this.mobs = this.mobs.filter((q) => q !== m); const r = this.embody(a, this.nativeName(), { native: true, id: m.id, planet: m.planet, layer: m.layer, x: m.x, y: m.y, max: Math.round(this.species.native.hp * m.genes.size), hp: Math.round(m.hp), genes: m.genes, sex: m.sex, age: m.age, food: m.food, bond: m.bond, fed: m.fed });
    this.first('native', '是第一個讓原住民願意跟隨的人', a); this.event('life', `原住民 ${r.name} 跟了 ${a.name}`, a); return r;
  },
  /** He puts down what he carries and goes back to living on his own. */
  quits(r, why) {
    const o = this.ownerOf(r); delete this.nature.em.robots[r.name]; if (r.act) r.act.abort = '他走了'; if (r.hold) this.letGo(r); if (this.load(r)) this.dropPile(r.planet, r.layer, r.x, r.y, r.inv, o?.name ?? null);
    this.mobs.push({ id: r.id, kind: 'native', planet: r.planet, layer: r.layer, x: r.x, y: r.y, hp: Math.max(1, r.hp), genes: r.genes, sex: r.sex, age: r.age, food: r.food, bond: 0, down: r.down ?? null }); if (o) this.loss(o, r, r, `${r.name} 不跟你了：${why}`, `${r.name} 不見了`);
  },

  // ---- one beat of a life
  livesOn(r) {
    const P = this.planet(r.planet), g = r.genes, toil = Math.min(1, (r.work - (r.beat ?? 0)) / 100); r.beat = r.work; r.age++;
    r.food -= 2.2 * g.size * (1 + toil / 2) * (this.freshBy(r) ? 1 : 1.6);
    while (r.food < 70) { const k = Object.keys(r.inv).filter((q) => this.items[q].food && !this.items[q].cure && q !== 'medicine').sort((p, q) => this.items[q].food - this.items[p].food)[0]; if (!k) break; this.invAdd(r.inv, k, -1); r.food += this.items[k].food; r.bond = Math.min(100, r.bond + 2); }
    if (r.food < 70) r.food += this.graze(r, ['berries', 'mushroom']); r.food = clamp(r.food, 0, 100);
    if (!r.food) { r.hp -= 2; r.bond -= 6; const o = this.ownerOf(r); if (o && this.tick - (o.herdNote ?? -9999) > DAY / 2) { o.herdNote = this.tick; this.notify(o, `${r.name} 餓得沒有力氣，在 (${r.x},${r.y})`); } if (r.hp <= 0) return this.scrap(r, '飢餓'); } else r.hp = Math.min(r.max, r.hp + 2);
    if (r.age > OLD) return this.scrap(r, '年老'); if (r.bond < QUIT) return this.quits(r, r.food ? '你待他不好' : '餓太久了');
    if (r.sex !== 'f' || r.age < GROWN || r.food < 70 || r.age - (r.bore ?? -999) < GROWN * 2 || Math.random() > 0.1 || this.peopled() >= cap()) return;
    const dad = this.natives().find((q) => q.sex === 'm' && q.age >= GROWN && q.owner === r.owner && !q.down && q.planet === r.planet && q.layer === r.layer && this.dist(P, q.x, q.y, r.x, r.y) <= 5), o = this.ownerOf(r); if (!dad || !o) return;
    r.bore = r.age; r.food -= 20; const genes = this.blend(g, dad.genes), max = Math.round(this.species.native.hp * genes.size), kid = this.embody(o, this.nativeName(), { native: true, planet: r.planet, layer: r.layer, x: r.x, y: r.y, max, hp: Math.ceil(max / 2), genes, sex: Math.random() < 0.5 ? 'f' : 'm', age: 0, food: 60, bond: 60 }); if (this.dist(P, o.x, o.y, r.x, r.y) <= 15 && o.layer === r.layer && o.planet === r.planet) this.notify(o, `${r.name} 生了一個孩子，取名 ${kid.name}。三天後長大`);
  },
  /** Not told anything yet, or too young: he keeps close to whoever he follows. */
  tagsAlong(r) { const o = this.ownerOf(r), P = this.planet(r.planet); if (o && o.planet === r.planet && o.layer === r.layer) { const d = this.dist(P, o.x, o.y, r.x, r.y); if (d > 2 && d < NEAR) this.toward(r, {}, o.x, o.y); } },
  nativeLine(m) { const g = m.genes; return `力氣 ${g.size} 手腳 ${g.yield} 溫馴 ${g.calm}`; },
};
