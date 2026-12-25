// What lives and lies outside the village: goods found in only a few places, finds that do not last, nests that grow,
// monsters with habits rather than just teeth, and animals that can be won over, kept, bred, stolen and ridden.
// Animals with an owner stand still while nobody is around, so being away never starves them.
import { DAY, GROUNDS } from './data.mjs';
import { hash, rng } from './gen.mjs';
import { GameError } from './law.mjs';
const fail = (m) => { throw new GameError(m); }, rnd = (n) => Math.floor(Math.random() * n), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DIRS = ['東', '東南', '南', '西南', '西', '西北', '北', '東北'], N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SITES = { 'salt-lick': ['desert', 'beach', 'savanna'], 'tin-vein': ['mountain', 'taiga', 'snow_mountain'], 'obsidian-flow': ['mountain', 'desert', 'snow_mountain'], 'bitter-herb': ['jungle', 'swamp', 'forest'] };
const FINDS = ['iron_vein', 'iron_vein', 'gold_vein', 'crystal_cluster', 'obsidian-flow', 'salt-lick', 'tin-vein', 'titanium_vein'];
export const HERD_MAX = 300, ADULT = 24; // ADULT in beats of 100 ticks: one day

export const WildsMixin = {
  bearing(P, ax, ay, bx, by) { let dx = bx - ax; if (dx > P.w / 2) dx -= P.w; else if (dx < -P.w / 2) dx += P.w; return DIRS[(Math.round(Math.atan2(by - ay, dx) / (Math.PI / 4)) + 8) % 8]; },
  /** Everywhere people have made theirs: homes, claims, buildings, and wherever they stand. */
  haunts() { const P = this.planet('earth'), l = Object.values(this.agents).filter((a) => a.planet === 'earth').flatMap((a) => [a, ...(a.home?.planet === 'earth' ? [a.home] : [])]), s = this.spawnPoint(); for (const [k, m] of this.meta) { if (!m.owner) continue; const [p, , i] = k.split('/'); if (p === 'earth') l.push({ x: i % P.w, y: Math.floor(i / P.w) }); } return [s, ...l]; },
  /** Lay a patch of something on wild, unowned ground. Returns the tiles used. */
  strew(id, x, y, r, share, roll = Math.random) {
    const out = []; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (dx * dx + dy * dy > r * r) continue; const c = this.at('earth', 0, x + dx, y + dy); if (!c || c.g.water || c.g.solid || c.g.built || (c.bid && !c.b.natural) || this.metaAt('earth', 0, c.i) || roll() > share) continue; this.set('earth', 0, c.i, { b: id }); out.push(c.i); } return out;
  },
  /** Once per world: two deposits of each special good, far from where people live and from one another. */
  layOut() {
    const e = this.nature.em, P = this.planet('earth'), r = rng(hash(`${this.seed}:sites`)), home = this.haunts(), far = (x, y, l, d) => l.every((q) => this.dist(P, x, y, q.x, q.y) >= d); e.sites = [];
    for (const [id, biomes] of Object.entries(SITES)) for (let n = 0; n < 2; n++) for (let t = 0; t < 6000; t++) {
      const x = Math.floor(r() * P.w), y = 6 + Math.floor(r() * (P.h - 12)), c = this.at('earth', 0, x, y), ease = 1 - t / 8000; if (!biomes.includes(c.biome) || !far(x, y, home, 45 * ease) || !far(x, y, e.sites, 60 * ease) || !far(x, y, e.sites.filter((s) => s.id === id), 130 * ease)) continue; if (this.strew(id, x, y, 6, 0.32, r).length < 8) continue; e.sites.push({ id, x, y }); break;
    }
    for (let n = 0, t = 0; n < 45 && t < 6000; t++) { const c = this.at('earth', 0, Math.floor(r() * P.w), Math.floor(r() * P.h)); if (!['forest', 'grassland'].includes(c.biome) || c.g.water || c.g.built || c.b.solid || this.metaAt('earth', 0, c.i)) continue; this.set('earth', 0, c.i, { b: 'bee-hive' }); n++; }
    for (let t = 0; t < 4000 && !e.horses; t++) { const c = this.at('earth', 0, Math.floor(r() * P.w), Math.floor(r() * P.h)); if (['grassland', 'savanna'].includes(c.biome) && far(c.x, c.y, home, 50 * (1 - t / 4000))) e.horses = { x: c.x, y: c.y }; }
  },

  // ---- finds that do not last. Only those nearby hear of them; what they tell others is their business
  tickRush() {
    const e = this.nature.em; if (!this.em('rush')) return; const P = this.planet('earth');
    if (e.find && this.tick >= e.find.until) { for (const i of e.find.tiles) { const c = this.at('earth', 0, i % P.w, Math.floor(i / P.w)); if (c.b.id === e.find.id) this.set('earth', 0, i, { b: 'air' }); } this.event('nature', `(${e.find.x},${e.find.y}) 一帶露出的礦又被土石埋住了`, { planet: 'earth', layer: 0, x: e.find.x, y: e.find.y }); e.find = null; }
    if (this.tick % (DAY / 2) || e.find || Math.random() > 0.3) return; const who = this.awake().filter((a) => a.planet === 'earth'); if (!who.length) return; const a = who[rnd(who.length)], homes = this.haunts();
    for (let t = 0; t < 60; t++) {
      const ang = Math.random() * 6.28, d = 35 + rnd(45), x = Math.round(a.x + Math.cos(ang) * d + P.w) % P.w, y = Math.round(a.y + Math.sin(ang) * d), c = this.at('earth', 0, x, y); if (!c || c.g.water || c.g.solid || homes.some((h) => this.dist(P, h.x, h.y, x, y) < 12)) continue;
      const id = FINDS[rnd(FINDS.length)], tiles = this.strew(id, x, y, 3, 0.45); if (tiles.length < 5) continue; e.find = { id, x, y, tiles, until: this.tick + Math.round(DAY * (1.5 + Math.random() * 1.5)) }; const zh = this.blocks[this.blockIdx[id]].zh;
      this.event('nature', `⛏ 山崩在 (${x},${y}) 露出了${zh}`, { planet: 'earth', layer: 0, x, y }, true); for (const o of who) if (o !== a && this.dist(P, o.x, o.y, x, y) <= 45) this.notify(o, `${this.bearing(P, o.x, o.y, x, y)}邊傳來轟隆聲，像是山塌了一塊`); this.notify(a, `你遠遠看見${this.bearing(P, a.x, a.y, x, y)}邊約 ${this.dist(P, a.x, a.y, x, y)} 格外的山坡塌了，露出${zh}。土石還在滑，過幾天大概又會被埋住`); return;
    }
  },

  // ---- nests
  nestAt(p, l, i) { return this.nature.em?.nests.find((n) => n.p === p && n.l === l && n.i === i) ?? null; },
  stores(a, r = 16) { const P = this.planet(a.planet); let n = 0; for (const [k, m] of this.meta) { if (!m.inv || !m.owner) continue; const [p, l, i] = k.split('/'); if (p === a.planet && +l === a.layer && this.dist(P, a.x, a.y, i % P.w, Math.floor(i / P.w)) <= r) for (const q in m.inv) n += m.inv[q]; } return n; },
  tickNests() {
    const e = this.nature.em, s = this.em('nests'); if (!s || this.tick % 300) return; const P = this.planet('earth'), live = this.awake().filter((a) => a.planet === 'earth' && a.layer === 0 && this.ageOf(a) >= 2);
    e.nests = e.nests.filter((n) => this.at(n.p, n.l, n.x, n.y).b.id === 'den-nest'); if (!live.length) return;
    for (const n of e.nests) if (this.tick - n.t >= DAY * 2 && n.size < 5) { n.size++; n.t = this.tick; if (n.size === 3) for (const a of live) if (this.dist(P, a.x, a.y, n.x, n.y) <= 70) this.notify(a, `夜裡${this.bearing(P, a.x, a.y, n.x, n.y)}邊的嚎叫聲變多了`); }
    if (this.isNight()) for (const n of e.nests) {
      const day = Math.floor(this.tick / DAY); if (n.size < 2 || n.raid === day || Math.random() > 0.4) continue; const prey = live.filter((a) => a.act && this.dist(P, a.x, a.y, n.x, n.y) <= 80).map((a) => [a, this.stores(a)]).sort((p, q) => q[1] - p[1])[0]; if (!prey) continue; n.raid = day; this.raid(n, prey[0], prey[1], s);
    }
    if (this.tick % DAY || live.length < 2 || e.nests.length >= Math.min(6, 1 + Math.floor(live.length / 4)) || Math.random() > 0.35 * this.rate('monsters')) return; const a = live[rnd(live.length)], homes = this.haunts();
    for (let t = 0; t < 80; t++) { const ang = Math.random() * 6.28, d = 28 + rnd(24), c = this.at('earth', 0, Math.round(a.x + Math.cos(ang) * d), Math.round(a.y + Math.sin(ang) * d)); if (!c || c.g.water || c.g.solid || c.g.built || (c.bid && !c.b.natural) || homes.some((h) => this.dist(P, h.x, h.y, c.x, c.y) < 16)) continue; this.set('earth', 0, c.i, { b: 'den-nest' }); e.nests.push({ p: 'earth', l: 0, i: c.i, x: c.x, y: c.y, size: 1, t: this.tick, born: this.tick }); this.event('nature', `🕳 怪物在 (${c.x},${c.y}) 築了巢`, { planet: 'earth', layer: 0, x: c.x, y: c.y }, true); return; }
  },
  /** The bigger the nest and the fuller the stores, the more of them come. */
  raid(n, a, stores, s = 1) {
    const P = this.planet('earth'), rate = this.rate('monsters'), k = Math.min(9, Math.round((n.size + Math.floor(Math.log2(1 + stores / 40))) * s * rate)); if (k < 1) return 0; let dx = n.x - a.x; if (dx > P.w / 2) dx -= P.w; else if (dx < -P.w / 2) dx += P.w; const d = Math.hypot(dx, n.y - a.y) || 1, kinds = ['pilfer-rat', 'ghoul', 'mole-beast', 'lamp-eater', 'ghoul']; let put = 0;
    for (let t = 0; t < 60 && put < k; t++) { const c = this.at('earth', 0, Math.round(a.x + (dx / d) * 17) + rnd(9) - 4, Math.round(a.y + ((n.y - a.y) / d) * 17) + rnd(9) - 4); if (!c || c.g.solid || c.g.water || c.b.solid) continue; const kind = kinds[rnd(kinds.length)]; this.mobs.push({ id: ++this.seq, kind, planet: 'earth', layer: 0, x: c.x, y: c.y, hp: this.species[kind].hp, raid: true }); put++; }
    if (put) { this.event('nature', `🐾 (${n.x},${n.y}) 的巢穴傾巢而出，襲擊 (${a.x},${a.y}) 一帶`, a, true); for (const o of [a, ...this.others(a, 30)]) this.notify(o, `🐾 ${this.bearing(P, o.x, o.y, n.x, n.y)}邊傳來成群的腳步聲，朝這裡來了`); } return put;
  },
  /** Whoever starts to break a nest open meets what lives in it. */
  rouse(a, n) { if (this.tick - (n.woke ?? -999) < 300) return; n.woke = this.tick; for (let k = 0; k < n.size; k++) { const [dx, dy] = N4[k % 4], c = this.at(n.p, n.l, n.x + dx * 2, n.y + dy * 2); if (c && !c.g.solid && !c.b.solid) this.mobs.push({ id: ++this.seq, kind: k % 3 === 2 ? 'mole-beast' : 'ghoul', planet: n.p, layer: n.l, x: c.x, y: c.y, hp: this.species.ghoul.hp, raid: true }); } this.notify(a, '巢裡的東西衝出來了！'); },
  razed(a, n) { const e = this.nature.em; e.nests = e.nests.filter((q) => q !== n); const by = [a, ...this.others(a, 10).filter((o) => o.act)]; this.event('nature', `🔥 ${by.map((o) => o.name).join('、')} 搗毀了 (${n.x},${n.y}) 的巢穴`, a, true); },

  // ---- game: herds move with the seasons, and hunted-out land stays empty for a while
  herdSpot() { const e = this.nature.em, P = this.planet('earth'), t = this.tick / DAY / Math.max(4, this.phys('year') || 12), h = hash(`${this.seed}:herd`); return e ? { x: Math.floor((h % P.w) + Math.sin(t * 6.283) * 60 + t * 40 + P.w * 4) % P.w, y: Math.round(P.h / 2 + Math.cos(t * 6.283) * P.h * 0.22) } : null; },
  gameHere(a, kind) {
    let p = 1; if (this.em('deplete')) p /= 1 + (this.em('deplete') * this.press(this.zone(a.planet, a.layer, a.x, a.y, 'game'))) / 4; if (this.em('beasts') && a.planet === 'earth') { const h = this.herdSpot(), d = this.dist(this.planet('earth'), a.x, a.y, h.x, h.y); if (kind === 'deer') p *= d < 35 ? 1 : 0.45; if (this.species[kind].band) { const b = this.nature.em.horses; if (!b || this.dist(this.planet('earth'), a.x, a.y, b.x, b.y) > 70) p = 0; } } else if (this.species[kind].band) p = 0; return p;
  },
  /** Fish gather in different waters each season; a stretch fished hard goes quiet. */
  fishAt(p, x, y) { const s = this.season() ?? 0, k = `${this.seed}:fish:${p}:${s}:${Math.floor(x / 32)}:${Math.floor(y / 32)}`; return (0.08 + ((hash(k) % 100) / 100) * 0.62) / (1 + this.press(this.zone(p, 0, x, y, 'fish')) / 10); },

  // ---- monsters with habits. Returns true when the habit used up this turn
  open(c, d = {}) { return !!c && !c.g.solid && !c.g.water && ((!c.b.solid && !c.b.door) || (c.b.door && d.ai === 'thief') || (d.ai === 'dig' && !c.b.natural && !c.g.built && !c.b.machine)); },
  toward(m, d, x, y, away = false) {
    const P = this.planet(m.planet); let ex = x - m.x; if (Math.abs(ex) > P.w / 2) ex = -ex; const ey = y - m.y, s = away ? -1 : 1, ways = Math.abs(ex) > Math.abs(ey) ? [[Math.sign(ex) * s, 0], [0, (Math.sign(ey) || 1) * s]] : [[0, Math.sign(ey) * s], [(Math.sign(ex) || 1) * s, 0]];
    for (const [dx, dy] of ways) { if (!dx && !dy) continue; const c = this.at(m.planet, m.layer, m.x + dx, m.y + dy); if (this.open(c, d)) { m.x = c.x; m.y = c.y; return true; } } return false;
  },
  guardsNear(m, r) { const P = this.planet(m.planet); return this.mobs.find((q) => q.owner && q.hp > 0 && q.planet === m.planet && q.layer === m.layer && this.species[q.kind].tame?.guard && this.dist(P, q.x, q.y, m.x, m.y) <= r); },
  cunning(m, d, P, foe) {
    if (d.ai === 'thief') {
      if (m.angry || this.guardsNear(m, 4)) { const g = this.guardsNear(m, 6) ?? foe; if (g) { this.toward(m, d, g.x, g.y, true); return true; } } if (m.full >= 3) { m.hp = 0; return true; }
      if (m.goal === undefined || this.tick % 100 < 2) m.goal = this.findNear(m, 14, (b, i) => (b.container && (b.keep ?? 0) < 0.5 && b.id !== 'grave' && Object.keys(this.metaAt(m.planet, m.layer, i)?.inv ?? {}).some((k) => this.items[k].food)) || (b.id === 'crop' && this.metaAt(m.planet, m.layer, i)?.ripeAt <= this.tick))?.i ?? null;
      if (m.goal === null) return !foe; const x = m.goal % P.w, y = Math.floor(m.goal / P.w); if (this.dist(P, m.x, m.y, x, y) > 1) { this.toward(m, d, x, y); return true; } if (this.tick % 20) return true;
      const c = this.at(m.planet, m.layer, x, y), meta = this.metaAt(m.planet, m.layer, c.i), id = Object.keys(meta?.inv ?? {}).find((k) => this.items[k].food), o = this.byName(meta?.owner ?? ''); m.full = (m.full ?? 0) + 1; m.goal = undefined; let what; if (id) { const n = Math.min(meta.inv[id], 2 + rnd(4)); this.invAdd(meta.inv, id, -n); what = `${this.items[id].zh}×${n}`; } else if (c.b.id === 'crop') { this.set(m.planet, m.layer, c.i, { b: 'air' }); what = '一株熟了的作物'; } else return true;
      if (o) { const near = o.planet === m.planet && o.layer === m.layer && this.dist(P, o.x, o.y, x, y) <= 8; if (near) this.notify(o, `🐀 偷糧鼠啃掉了 (${x},${y}) 的${what}`); else { (o.losses ??= []).push({ planet: m.planet, layer: m.layer, x, y, text: `(${x},${y}) 少了${what}，旁邊有啃過的碎屑` }); if (o.losses.length > 30) o.losses.shift(); } } return true;
    }
    if (d.ai === 'light' && !(foe && this.dist(P, foe.x, foe.y, m.x, m.y) <= 3)) {
      if (m.goal === undefined || this.tick % 60 < 2) m.goal = this.findNear(m, 20, (b, i) => b.light && !b.natural && this.working(m.planet, m.layer, i, b))?.i ?? null; if (m.goal === null) return false; const x = m.goal % P.w, y = Math.floor(m.goal / P.w); if (this.dist(P, m.x, m.y, x, y) > 1) return this.toward(m, d, x, y);
      const c = this.at(m.planet, m.layer, x, y), meta = this.metaAt(m.planet, m.layer, c.i); m.goal = undefined; if (c.b.fire && meta) meta.until = this.tick; else if (c.b.light && c.b.hard <= 4 && !c.b.natural) this.smash(m.planet, m.layer, c, d.zh); return true;
    }
    if (d.ai === 'stalk' && foe && m.hp < d.hp * 0.45) { this.toward(m, d, foe.x, foe.y, true); return true; } // it wants an easy meal, not a fight
    if (d.ai === 'stalk' && foe) { const alone = ![...this.others(foe, 6), ...this.robotsNear(foe, 6)].some((o) => this.astir(o)) && !this.guardsNear(foe, 6), dd = this.dist(P, foe.x, foe.y, m.x, m.y); if (alone) return false; if (dd < 8) this.toward(m, d, foe.x, foe.y, true); if (this.tick - (foe.stalked ?? -999) > 600) { foe.stalked = this.tick; this.notify(foe, '有東西在遠處跟著你們，沒有靠近'); } return true; }
    if (!foe && d.hostile && this.em('beasts')) { const prey = this.mobs.find((q) => q.owner && q.hp > 0 && q !== m && q.planet === m.planet && q.layer === m.layer && this.dist(P, q.x, q.y, m.x, m.y) <= 8); if (!prey) return false; if (this.dist(P, prey.x, prey.y, m.x, m.y) > 1) return this.toward(m, d, prey.x, prey.y); if (this.tick % 8 === 0) { prey.hp -= d.dmg ?? 2; if (prey.hp <= 0 && !prey.down && this.em('bodies')) this.faint(prey, m); else if (prey.hp <= 0) this.beastGone(prey, `被${d.zh}咬死了`); } return true; }
    return false;
  },

  // ---- kept animals
  /** Wild things used to vanish the moment everyone stopped to think, half-won friends included. Animals now stay while someone nearby is awake, and one that was fed remembers it for a day. */
  lingers(m) { if (this.folkOf(m)) return true; if (this.em('bodies') && (m.down || (m.moved && this.room(m.planet, m.layer, m.x, m.y)))) return true; if (!this.em('beasts')) return false; if (m.trust > 0 && this.tick - (m.sated ?? 0) < DAY) return true; const P = this.planet(m.planet); return !this.species[m.kind].hostile && Object.values(this.agents).some((a) => this.tick - a.lastActive < 400 && a.planet === m.planet && a.layer === m.layer && this.dist(P, a.x, a.y, m.x, m.y) < 40); },
  mountOf(a) { return a.mount ? this.mobs.find((m) => m.id === a.mount && m.hp > 0) ?? null : null; },
  beastName(m) { const d = this.species[m.kind]; return `${d.tame?.guard ? '馴狼' : d.zh}#${m.id}`; },
  beastGone(m, how) { const o = this.byName(m.owner ?? ''); m.hp = 0; if (o) { if (o.mount === m.id) o.mount = null; if (this.sees(o, m) || this.dist(this.planet(m.planet), o.x, o.y, m.x, m.y) <= 12) this.notify(o, `你的${this.beastName(m)}${how}`); else (o.losses ??= []).push({ planet: m.planet, layer: m.layer, x: m.x, y: m.y, text: `你的${this.beastName(m)}不見了` }); } },
  /** A mouthful from someone's hand. Trust grows with patience and temperament. */
  offer(a, m) {
    const t = this.species[m.kind].tame, own = m.owner; m.genes ??= { size: +(0.85 + Math.random() * 0.3).toFixed(2), yield: +(0.85 + Math.random() * 0.3).toFixed(2), calm: +(0.7 + Math.random() * 0.6).toFixed(2) }; m.sex ??= Math.random() < 0.5 ? 'f' : 'm'; m.food = Math.min(100, (m.food ?? 50) + 25); m.sated = this.tick + 300; m.angry = false;
    m.trust = Math.min(100, (m.trust ?? 0) + 14 * t.ease * m.genes.calm * (1 + this.skill(a, 'herd') / 100)); this.practise(a, 'herd', 2); if (own || m.trust < 50) return false; if (this.mobs.filter((q) => q.owner).length >= HERD_MAX) fail('世上養的動物已經太多了'); Object.assign(m, { owner: a.name, follow: a.name, age: m.age ?? ADULT }); this.first(`tame:${m.kind}`, `是第一個馴服${this.species[m.kind].zh}的人`, a); this.event('life', `${a.name} 馴服了一隻${this.species[m.kind].zh}`, a); return true;
  },
  tendBeast(m, d, P) {
    if (!this.near40(m)) return; if ((this.tick + m.id * 2) % 100 === 0) this.beastLife(m, d, P); if (m.hp <= 0) return; const o = this.byName(m.owner); if (o?.mount === m.id) { m.x = o.x; m.y = o.y; m.planet = o.planet; m.layer = o.layer; return; }
    if (d.tame?.guard) { const w = this.mobs.find((q) => !q.owner && q.hp > 0 && q.planet === m.planet && q.layer === m.layer && this.species[q.kind].hostile && !(q.sated > this.tick) && this.dist(P, q.x, q.y, m.x, m.y) <= 8); if (w) { if (this.dist(P, w.x, w.y, m.x, m.y) > 1) this.toward(m, d, w.x, w.y); else if (this.tick % 8 === 0) { w.hp -= 6 * (m.genes?.size ?? 1); if (w.hp <= 0 && !w.down && this.em('bodies')) this.faint(w, m); } return; } }
    const f = m.follow && this.byName(m.follow); if (f && f.planet === m.planet && f.layer === m.layer) { const dd = this.dist(P, f.x, f.y, m.x, m.y); if (dd > 2 && dd < 40) this.toward(m, d, f.x, f.y); return; } if (Math.random() < 0.08) { const [dx, dy] = N4[rnd(4)], c = this.at(m.planet, m.layer, m.x + dx, m.y + dy); if (this.open(c)) { m.x = c.x; m.y = c.y; } }
  },
  near40(m) { const P = this.planet(m.planet); return Object.values(this.agents).some((a) => (a.act || this.tick - a.lastActive < 100) && a.planet === m.planet && a.layer === m.layer && this.dist(P, a.x, a.y, m.x, m.y) <= 40); },
  /** Whatever it can eat within three steps, wild or sown. Returns how filling it was. */
  graze(m, eats) {
    const f = this.findNear(m, 3, (b, i) => (b.id === 'crop' && this.metaAt(m.planet, m.layer, i)?.ripeAt - 500 <= this.tick) || (b.natural && !b.solid && b.cls === 'plant' && Object.keys(b.drops).some((k) => eats.includes(k)))); if (!f) return 0; const c = this.at(m.planet, m.layer, f.x, f.y), who = this.byName(this.metaAt(m.planet, m.layer, f.i)?.owner ?? ''); const o = this.ownerOf(m), v = c.b.id === 'crop' ? 30 : 22; 
    this.set(m.planet, m.layer, f.i, { b: 'air' }); if (c.b.regrow) { this.strain(this.zone(m.planet, m.layer, c.x, c.y, c.b.id), 1); this.regrow.push({ t: this.tick + c.b.regrow * this.phys('regrow_time') * this.tired(m.planet, m.layer, c.x, c.y, c.b.id), p: m.planet, l: m.layer, i: f.i, b: c.b.id }); } if (who && o && who !== o) this.loss(who, o, c, `${o.name} 的${m.name ?? this.beastName(m)}吃掉了你在 (${c.x},${c.y}) 的作物`, `(${c.x},${c.y}) 的作物${m.name ? '被人吃掉了' : '被牲畜啃掉了，地上有蹄印'}`); return v;
  },
  beastLife(m, d, P) {
    const g = m.genes ??= { size: 1, yield: 1, calm: 1 }, eats = d.tame?.eats ?? []; m.age = (m.age ?? ADULT) + 1; m.food = (m.food ?? 60) - 2.2 * g.size * (this.freshBy(m) ? 1 : 1.6 * this.mix(() => 1, () => 1 + Math.max(0, this.airAt(m.planet, m.layer, m.x, m.y).t - 22) * 0.05)); const o = this.byName(m.owner);
    if (m.food < 70) m.food += this.graze(m, eats);
    if (m.food <= 0) { m.food = 0; m.hp -= 2; m.trust = (m.trust ?? 50) - 6; if (o && this.tick - (o.herdNote ?? -9999) > DAY / 2) { o.herdNote = this.tick; this.notify(o, `你的${this.beastName(m)}餓得皮包骨，在 (${m.x},${m.y})`); } if (m.hp <= 0) return this.beastGone(m, '餓死了'); if (m.trust < 15) { this.beastGone(m, '跑掉了'); m.hp = 5; m.owner = m.follow = null; return; } } else if (m.hp < d.hp) m.hp = Math.min(d.hp * g.size, m.hp + 1);
    if (m.food > 40) { m.milk = Math.min(4, (m.milk ?? 0) + (d.tame?.milk && m.sex === 'f' && m.age > ADULT ? 0.17 * g.yield : 0)); m.wool = Math.min(6, (m.wool ?? 0) + (d.tame?.wool && m.age > ADULT ? 0.12 * g.yield : 0)); }
    const here = this.at(m.planet, m.layer, m.x, m.y); if (here.g.soil && this.phys('soil_wear') > 0) this.setSoil(m.planet, m.layer, here.i, Math.min(100, this.soilAt(m.planet, m.layer, here.i) + 4)); const cell = this.cell(m.planet, m.layer, m.x, m.y); this.filth.set(cell, (this.filth.get(cell) ?? 0) + 0.25);
    if (m.age > ADULT * 45) return this.beastGone(m, '老死了');
    if (m.sex === 'f' && m.age > ADULT && m.food > 55 && m.age - (m.bred ?? -99) > ADULT && Math.random() < 0.3) { const kin = this.mobs.filter((q) => q.kind === m.kind && q.owner && q.hp > 0 && q.planet === m.planet && q.layer === m.layer && this.dist(P, q.x, q.y, m.x, m.y) <= 8), dad = kin.find((q) => q.sex === 'm' && q.age > ADULT && this.dist(P, q.x, q.y, m.x, m.y) <= 5); if (!dad || kin.length >= 14 || this.mobs.filter((q) => q.owner).length >= HERD_MAX) return; m.bred = m.age; m.food -= 20; this.mobs.push({ id: ++this.seq, kind: m.kind, planet: m.planet, layer: m.layer, x: m.x, y: m.y, hp: Math.ceil(d.hp / 2), owner: m.owner, trust: 60, food: 50, age: 0, sex: Math.random() < 0.5 ? 'f' : 'm', genes: this.blend(g, dad.genes) }); if (o) { this.practise(o, 'herd', 3); if (this.dist(P, o.x, o.y, m.x, m.y) <= 15) this.notify(o, `你的${this.beastName(m)}生了一隻小的`); } }
  },
  /** The young take after both parents, with a little chance. */
  blend(g, h = {}) { return Object.fromEntries(['size', 'yield', 'calm'].map((k) => [k, +clamp(((g[k] ?? 1) + (h[k] ?? 1)) / 2 + (Math.random() - 0.5) * 0.24, 0.4, 2.5).toFixed(2)])); },
  freshBy(m) { for (let dy = -10; dy <= 10; dy += 2) for (let dx = -10; dx <= 10; dx += 2) { const c = this.at(m.planet, m.layer, m.x + dx, m.y + dy); if (c && GROUNDS[c.gid].id === 'fresh_water') return true; } return false; },
  pollinated(p, l, c) { return this.em('beasts') > 0 && !!this.findNear({ planet: p, layer: l, x: c.x, y: c.y }, 7, (b) => b.id === 'bee-hive'); },
};
