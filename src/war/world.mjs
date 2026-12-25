// One strategy match: nations, squads, cities and the calamities that move them. Pure rules, no clock and no network:
// step(orders) plays one round. The same seed and the same orders always give the same history.
import v8 from 'node:v8';
import { parse, evaluate, GameError } from '../law.mjs';
import { makeMap, starts, fertile, flow, walkable, sailable, around, idx, inside, dist, SLOW, T, T_ZH, W, H } from './map.mjs';

export const TICKS = 60; // moments in a round
export const R = {
  unit: { worker: { food: 30, iron: 0, every: 4, sight: 5, hp: 100 }, scout: { food: 15, iron: 0, every: 2, sight: 14, hp: 100 },
    soldier: { food: 20, iron: 10, every: 4, sight: 8, hp: 100, dmg: 4, front: 8, reach: 1 },
    archer: { food: 25, iron: 5, every: 4, sight: 8, hp: 60, dmg: 3, close: 1, front: 8, reach: 4 }, siege: { food: 30, iron: 40, every: 8, sight: 4, hp: 150, dmg: 6, front: 3, reach: 7 }, ship: { food: 40, iron: 30, every: 2, sight: 9, hp: 300, dmg: 8, front: 4, reach: 3, holds: 5 } },
  build: { wall: { food: 0, iron: 10, hp: 400 }, tower: { food: 20, iron: 40, hp: 600 }, bridge: { food: 0, iron: 8, hp: 200 }, flag: { food: 10, iron: 0 }, city: { food: 80, iron: 20, settlers: 3, more: 0.8 } },
  towerDmg: 12, towerRange: 6, cityHp: 1000, cityDmg: 16, cityRange: 3, perCity: 3,
  cityFood: 14, cityIron: 2, farm: 9, mine: 5, slots: 6, link: 16, supply: 8, upkeepFar: 40, ration: 5, starve: 10,
  apart: 10, unrest: 8, settle: 40, orders: 40,
};
const label = (v) => String(v ?? '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, 20);
const fail = (m) => { throw new GameError(m); }, whole = (v, lo, hi, what) => (Number.isInteger(v) && v >= lo && v <= hi ? v : fail(`${what} 要是 ${lo}–${hi} 的整數`));
export const RULE_DO = ['attack', 'hold', 'retreat', 'move'];
// Two verbs for the ground: take it down a level, or put it up one. [becomes, days of work for one worker]
const EARTH = { dig: { [T.ford]: [T.water, 2], [T.plain]: [T.ditch, 3], [T.desert]: [T.ditch, 3], [T.forest]: [T.ditch, 4], [T.hill]: [T.plain, 6], [T.mountain]: [T.hill, 24] }, fill: { [T.ditch]: [T.plain, 3], [T.ford]: [T.plain, 4], [T.water]: [T.plain, 6], [T.sea]: [T.plain, 9], [T.plain]: [T.hill, 8], [T.desert]: [T.hill, 8], [T.forest]: [T.hill, 8], [T.hill]: [T.mountain, 24] } };
// Who strikes at people, who counts as men under arms on foot, and how much earth each moves. Engines only break what was built.
const armed = (s) => s.kind === 'soldier' || s.kind === 'archer' || s.kind === 'ship', troop = (s) => s.kind === 'soldier' || s.kind === 'archer', LABOUR = { worker: 1, soldier: 0.5, archer: 0.5 };
const SENSES = ['size', 'loss', 'hungry', 'enemy_near', 'friend_near', 'round', 'danger'];

export class War {
  constructor({ seed = 1, nations = 6, names = [] } = {}) {
    Object.assign(this, { seed, round: 0, tick: 0, seq: 0, map: makeMap(seed), rs: (seed + 999) >>> 0, nations: {}, cities: [], flags: [], works: new Map(), dug: new Map(), squads: [], hazards: [], nextHazard: 6, log: [], mail: [] });
    starts(this.map, nations).forEach((p, i) => this.plant(names[i] ?? `國${i + 1}`, p)); this.look();
  }
  /** Everything here is plain data, luck included, so a world put away and taken out again goes on exactly as it would have. */
  static wake(data) { return Object.setPrototypeOf(data, War.prototype); }
  copy() { return War.wake(v8.deserialize(v8.serialize(this))); }
  rand() { this.rs = (this.rs + 0x6d2b79f5) >>> 0; const a = this.rs; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  plant(id, p) {
    this.nations[id] = { id, no: Object.keys(this.nations).length, food: 100, iron: 50, hostile: new Set(), alive: true, known: new Set(), since: this.round };
    this.addCity(id, p.x, p.y, `${id}都`); this.addSquad(id, 'worker', 4, p, '工一'); this.addSquad(id, 'scout', 1, p, '斥一'); this.addSquad(id, 'soldier', 3, p, '衛隊'); return this.nations[id];
  }
  /** Anyone may start a nation at any time. Nobody chooses where: any open ground with something to eat near by. */
  found(id) {
    id = String(id ?? '').trim(); if (!/^[\p{L}\p{N}_ -]{1,20}$/u.test(id)) fail('國名要 1–20 個字，不能有符號'); if (Object.hasOwn(this.nations, id) || id === '__proto__') fail(`已經有「${id}」這個國家`);
    const land = [...this.map.on], open = (p) => this.cities.every((c) => dist(c, p) >= R.apart) && !this.hazards.some((h) => dist(h, p) <= h.r) && walkable(this.map.land[idx(p.x, p.y)]) && !this.works.has(idx(p.x, p.y)) && this.squads.every((s) => dist(s, p) > 4), eat = (p) => this.map.sites.some((s) => dist(s, p) <= R.supply && this.yieldAt(s) >= 3 && s.kind === 'farm');
    for (let t = 0; t < 4000; t++) { const i = land[Math.floor(this.rand() * land.length)], p = { x: i % W, y: Math.floor(i / W) }; if (!open(p) || !eat(p)) continue; const n = this.plant(id, p); this.look(); this.note('new', `${id} 建國`, p, id); return n; } fail('世界上沒有空地了，可以加入現有的國家');
  }
  note(kind, text, at, who = null) { this.log.push({ r: this.round, kind, text, ...(at && { x: at.x, y: at.y }), ...(who && { who }) }); if (this.log.length > 4000) this.log.splice(0, 1000); }
  addCity(owner, x, y, name) { const c = { id: ++this.seq, name: name ?? `城${this.seq}`, x, y, owner, origin: owner, hp: R.cityHp, unrest: 0, held: 0 }; this.cities.push(c); return c; }
  addSquad(owner, kind, n, at, name) { const s = { id: ++this.seq, name: name ?? `${{ worker: '工', soldier: '軍', archer: '弓', siege: '械', scout: '斥', ship: '艦' }[kind]}${this.seq}`, owner, kind, hp: n * R.unit[kind].hp, top: n, x: at.x, y: at.y, order: null, rules: [], hungry: 0, path: null }; this.squads.push(s); return s; }
  size(s) { return Math.ceil(s.hp / R.unit[s.kind].hp); }
  citiesOf(n) { return this.cities.filter((c) => c.owner === n); }
  capital(n) { const c = this.citiesOf(n); return c.find((q) => q.id === this.nations[n].seat) ?? c[0] ?? null; } // the one they named, or else the oldest they still hold
  order() { return Object.values(this.nations).sort((a, b) => a.no - b.no).map((n) => n.id); } // as founded; colours go by it
  alive() { return Object.values(this.nations).filter((n) => n.alive); }
  hostile(a, b) { return a !== b && (this.nations[a].hostile.has(b) || this.nations[b].hostile.has(a)); }

  // ---- orders
  /** Each order stands or falls alone: a bad one is reported back and the rest still count. */
  apply(id, orders = []) {
    const n = this.nations[id], back = []; if (!n?.alive || !Array.isArray(orders)) return back;
    for (const o of orders.slice(0, R.orders)) try { const f = (Object.hasOwn(ORDERS, o?.do ?? '') && ORDERS[o.do]) || fail(`沒有「${o?.do}」這種命令；可用: ${Object.keys(ORDERS).join(', ')}`); this.plan(n, o, f); } catch (e) { if (!(e instanceof GameError)) throw e; back.push({ order: o, error: e.message }); }
    if (orders.length > R.orders) back.push({ error: `一回合最多 ${R.orders} 道命令，後面的沒有執行` }); return back;
  }
  /** An order takes the place of what the squad was doing, unless it is to come after (then: true). */
  plan(n, o, f) {
    const s = LASTING.includes(o.do) ? this.mine(n, o.squad) : null, was = s?.order, queue = s?.queue ?? [], after = s && o.then === true && was; if (after && [...queue, was].at(-1).do === 'work') fail(`${s.name} 正在採集，採集不會自己結束，後面排不到`); if (after && queue.length >= 8) fail('最多排 8 件事');
    f(this, n, o); if (after) { s.queue = [...queue, s.order]; s.order = was; } else if (s) s.queue = [];
  }
  mine(n, name) { return this.squads.find((s) => s.owner === n.id && s.name === name) ?? fail(`你沒有叫「${name}」的部隊`); }
  pay(n, food, iron) { if (n.food < food || n.iron < iron) fail(`不夠：需要 ${food} 糧、${iron} 鐵`); n.food -= food; n.iron -= iron; }

  // ---- a round
  step(orders = {}) {
    this.round++; this.made = {}; this.clash = {}; const back = {}; for (const id of Object.keys(this.nations)) back[id] = this.apply(id, orders[id]);
    this.began = this.squads.map((s) => ({ id: s.id, owner: s.owner, name: s.name, n: this.size(s) })); // who set out, for counting who came back
    this.fields = new Map(); for (this.tick = 0; this.tick < TICKS; this.tick++) { if (this.tick % 10 === 0) { this.gather(); for (const s of this.squads) this.think(s); } this.march(); this.fight(); this.toil(); this.squads = this.squads.filter((s) => s.hp > 0); this.crew(); }
    this.harvest(); this.loyalty(); this.calamity(); this.reckon(); this.look(); delete this.fields; delete this.close; return back;
  }
  /** Who could meet whom within the next ten moments, so that each moment need not compare everybody with everybody. */
  gather() {
    this.close = new Map(); const reach = (o, r) => { const l = this.squads.filter((s) => s.owner !== o.owner && !s.on && dist(s, o) <= r); if (l.length) this.close.set(o, l); };
    for (const s of this.squads) if (armed(s) && !s.on) reach(s, s.kind === 'soldier' ? 9 : 14); for (const c of this.cities) reach(c, 9); for (const [i, w] of this.works) if (w.kind === 'tower') { w.x = i % W; w.y = Math.floor(i / W); w.reach = R.towerRange + (this.map.land[i] === T.hill ? 2 : 0); reach(w, 14); }
  }
  near(s, r, ok) { return this.squads.filter((o) => o !== s && o.hp > 0 && !o.on && dist(o, s) <= r && ok(o)); }
  sense(s) {
    const foes = this.near(s, R.unit[s.kind].sight, (o) => armed(o) && this.hostile(s.owner, o.owner)), sum = (l) => l.reduce((v, o) => v + this.size(o), 0);
    return { size: this.size(s), loss: 1 - s.hp / (s.top * R.unit[s.kind].hp), hungry: s.hungry, enemy_near: sum(foes), friend_near: sum(this.near(s, 4, (o) => troop(o) && o.owner === s.owner)), round: this.round, danger: this.hazards.some((h) => dist(h, s) <= h.r) };
  }
  think(s) {
    if (!s.rules.length || s.hp <= 0 || s.on) return; const c = this.sense(s);
    for (const r of s.rules) if (evaluate(r.if, c)) {
      if (r.do === 'hold') s.path = null, s.halt = this.tick + 10; else if (r.do === 'retreat') { const h = this.haven(s); if (h) s.order = { do: 'move', x: h.x, y: h.y }; } else if (r.do === 'move') s.order = { do: 'move', x: r.x, y: r.y };
      else { const f = this.near(s, R.unit[s.kind].sight, (o) => this.hostile(s.owner, o.owner)).sort((a, b) => dist(a, s) - dist(b, s))[0]; if (f) s.chase = { x: f.x, y: f.y, until: this.tick + 10 }; } return;
    }
  }
  haven(s) { return this.citiesOf(s.owner).sort((a, b) => dist(a, s) - dist(b, s))[0] ?? null; }

  /** Can this kind be there? A bridge carries whoever walks and stops whoever sails. */
  passable(kind, i) { const t = this.map.land[i], w = this.works.get(i); return kind === 'ship' ? sailable(t) : walkable(t) || w?.kind === 'bridge'; }
  bars(kind, i, owner) { const w = this.works.get(i); return w && w.owner !== owner && (w.kind === 'bridge' ? kind === 'ship' : true) ? w : null; }
  /** Steps to a place, from everywhere; shared by all who go there this round. Other people's walls are slow, not shut. */
  field(owner, x, y, kind) {
    const sea = kind === 'ship', k = `${owner}/${x}/${y}/${sea}`; let f = this.fields.get(k); if (f) return f; f = new Int32Array(W * H).fill(-1); const at = idx(x, y), b = [[at]]; f[at] = 0;
    for (let d = 0; d < b.length; d++) for (const i of b[d] ?? []) { if (f[i] !== d) continue; for (const n of around(i)) { if (!this.passable(kind, n)) continue; const c = d + (sea ? 1 : SLOW[this.map.land[n]] || 1) + (this.bars(kind, n, owner) ? 25 : 0); if (f[n] < 0 || c < f[n]) { f[n] = c; (b[c] ??= []).push(n); } } }
    this.fields.set(k, f); return f;
  }
  goal(s) { if (s.chase && this.tick < s.chase.until) return s.chase; const o = s.order; return !o ? null : o.site ? o.site : o.tiles ? o.tiles[0] : o.x !== undefined ? o : null; }
  /** How many of these can strike from where they stand. A tile has room for only so many, however they are divided up. */
  line(s, used) { const k = `${s.owner}/${idx(s.x, s.y)}/${s.kind}`, had = used.get(k) ?? 0, n = Math.min(R.unit[s.kind].front - had, this.size(s)); used.set(k, had + n); return n * R.unit[s.kind].dmg; }
  march() {
    const used = new Map();
    for (const s of this.squads) {
      if (s.order?.do === 'move' && s.x === s.order.x && s.y === s.order.y) s.order = null; if (!s.order && s.queue?.length) s.order = s.queue.shift(); // there: on to the next thing
      const u = R.unit[s.kind]; if (this.tick % u.every || s.hp <= 0 || s.on || s.halt > this.tick) continue; const g = this.goal(s); if (!g || (s.x === g.x && s.y === g.y) || (g !== s.chase && s.order?.tiles && s.order.what !== 'city' && dist(s, g) <= 1)) continue; const foes = armed(s) ? this.foesAt(s) : []; if (foes.some((o) => dist(o, s) <= 1)) continue; // locked in battle
      const f = this.field(s.owner, g.x, g.y, s.kind), i = idx(s.x, s.y); if (f[i] < 0) { if (g !== s.chase) { if (s.order?.tiles?.length > 1) s.order.tiles.shift(); else s.order = null; this.tell(s, `走不到 (${g.x},${g.y})`); } s.chase = null; continue; } const to = around(i).filter((n) => f[n] >= 0 && this.passable(s.kind, n)).sort((a, b) => f[a] - f[b] || a - b)[0]; if (to === undefined || f[to] >= f[i]) continue;
      if (foes.length) { const near = foes.sort((a, b) => dist(a, s) - dist(b, s))[0]; if (dist({ x: to % W, y: Math.floor(to / W) }, near) <= dist(s, near)) continue; } // those who shoot keep their distance, or fall back
      if (s.aim && dist({ x: to % W, y: Math.floor(to / W) }, s.aim) <= dist(s, s.aim)) continue;
      const need = s.kind === 'ship' ? 1 : SLOW[this.map.land[to]] || 1; if ((s.slog = (s.slog ?? 0) + 1) < need) continue; s.slog = 0; const w = this.bars(s.kind, to, s.owner);
      if (w) { if (s.kind === 'soldier' || s.kind === 'ship') { this.nations[s.owner].hostile.add(w.owner); w.hp -= this.line(s, used) * u.every; if (w.hp <= 0) this.wreck(to); } continue; }
      s.x = to % W; s.y = (to - s.x) / W;
    }
  }
  tell(s, text) { const n = this.nations[s.owner]; n.word = [...(n.word ?? []), `${this.round}｜${s.name}: ${text}`].slice(-8); }
  /** A bridge that goes takes whoever stood on it over water. */
  wreck(i) { const w = this.works.get(i); this.works.delete(i); if (w?.kind === 'bridge') { this.fields?.clear(); for (const s of this.squads) if (s.kind !== 'ship' && !s.on && idx(s.x, s.y) === i && !walkable(this.map.land[i])) s.hp = 0; } }
  /** Whoever is aboard goes where the ship goes, down included. */
  crew() { if (!this.squads.some((s) => s.on)) return; const by = new Map(this.squads.map((s) => [s.id, s])); for (const s of this.squads) if (s.on) { const v = by.get(s.on); if (v) { s.x = v.x; s.y = v.y; } else s.hp = 0; } this.squads = this.squads.filter((s) => s.hp > 0); }
  aboard(v) { return this.squads.filter((s) => s.on === v.id).reduce((t, s) => t + this.size(s), 0); }
  reach(s) { return R.unit[s.kind].reach + (s.kind === 'archer' && this.map.land[idx(s.x, s.y)] === T.hill ? 1 : 0); }
  foesAt(s) { return (this.close.get(s) ?? []).filter((o) => o.hp > 0 && dist(o, s) <= this.reach(s) && this.hostile(s.owner, o.owner)); }
  fight() {
    const used = new Map(), hurt = new Map(), hit = (o, d) => hurt.set(o, (hurt.get(o) ?? 0) + d);
    for (const s of this.squads) {
      if (s.kind === 'siege') { this.batter(s, used, hit); continue; }
      if (!armed(s) || s.hp <= 0 || s.on) continue; const u = R.unit[s.kind], d = this.line(s, used), foes = this.foesAt(s).sort((a, b) => armed(b) - armed(a) || a.hp - b.hp); if (!d) continue;
      if (foes.length) { const t = this.map.land[idx(foes[0].x, foes[0].y)], w = this.works.get(idx(foes[0].x, foes[0].y)); hit(foes[0], (u.close && foes.some((o) => dist(o, s) <= 1) ? (d * u.close) / u.dmg : d) * (foes[0].kind === 'ship' ? 1 : t === T.hill || t === T.forest ? 0.75 : t === T.ditch || t === T.ford ? 1.4 : 1) * (w && w.kind !== 'bridge' ? 0.5 : 1)); continue; }
      const c = s.kind === 'archer' ? null : this.cities.find((q) => dist(q, s) <= u.reach && this.hostile(s.owner, q.owner)); if (c) { if (s.kind === 'soldier') { hit(c, d); c.by = s.owner; } else if (c.hp > 150) hit(c, d); continue; } // guns can batter a city, only people can take it
      const k = s.kind === 'ship' ? -1 : this.flags.findIndex((q) => dist(q, s) <= 1 && this.hostile(s.owner, q.owner)); if (k >= 0) { this.note('flag', `${s.owner} 拔掉 ${this.flags[k].owner} 的旗`, this.flags[k], s.owner); this.flags.splice(k, 1); }
      if (s.kind !== 'archer') for (const [i, w] of this.works) if (this.hostile(s.owner, w.owner) && w.kind === 'tower' && dist({ x: i % W, y: Math.floor(i / W) }, s) <= u.reach) { w.hp -= d; if (w.hp <= 0) this.wreck(i); break; }
    }
    const shoot = (o, at, range, d) => { const f = (this.close.get(o) ?? []).filter((s) => s.hp > 0 && dist(s, at) <= range && this.hostile(o.owner, s.owner)).sort((a, b) => armed(b) - armed(a) || dist(a, at) - dist(b, at))[0]; if (f) hit(f, d); };
    for (const w of this.works.values()) if (w.kind === 'tower' && this.close.has(w)) shoot(w, w, w.reach, R.towerDmg); for (const c of this.cities) shoot(c, c, R.cityRange, R.cityDmg);
    for (const [o, d] of hurt) { const c = ((this.clash ??= {})[`${o.x >> 2},${o.y >> 2}`] ??= { x: o.x, y: o.y, d: 0 }); c.d += d; o.hp -= d; if (o.origin !== undefined) { if (o.hp <= 0 && o.by) this.fall(o); else o.hp = Math.max(1, o.hp); } }
  }
  /** An engine stops where it can reach something built: towers first, then the city, then walls. It outranges a tower, unless that stands on a hill. */
  batter(s, used, hit) {
    if (s.hp <= 0 || s.on) return; const r = R.unit.siege.reach, at = [...this.works].filter(([, w]) => w.kind !== 'bridge' && this.hostile(s.owner, w.owner)).map(([i, w]) => ({ i, w, d: dist({ x: i % W, y: Math.floor(i / W) }, s) })).filter((q) => q.d <= r).sort((a, b) => (b.w.kind === 'tower') - (a.w.kind === 'tower') || a.d - b.d)[0], c = at?.w.kind === 'tower' ? null : this.cities.find((q) => q.hp > 150 && dist(q, s) <= r && this.hostile(s.owner, q.owner));
    s.aim = c ? { x: c.x, y: c.y } : at ? { x: at.i % W, y: Math.floor(at.i / W) } : null; if (c) hit(c, this.line(s, used)); else if (at) { at.w.hp -= this.line(s, used); if (at.w.hp <= 0) this.wreck(at.i); }
  }
  fall(c) { const was = c.owner; Object.assign(c, { owner: c.by, hp: R.cityHp * 0.3, unrest: 0, held: this.round }); this.cities.splice(this.cities.indexOf(c), 1); this.cities.push(c); this.note('city', `${c.by} 攻下 ${was} 的 ${c.name}`, c, c.by); }

  /** Those who have arrived do what they were sent to do, one tile after another. */
  toil() {
    for (const s of this.squads) {
      const o = s.order, p = o?.tiles?.[0]; if (!p || s.hp <= 0 || s.on || dist(s, p) > (o.what === 'city' ? 0 : 1)) continue;
      try { if (o.do === 'build') this.raise(s, o.what, p); else if (!this.shape(s, o.do, p)) continue; } catch (e) { if (!(e instanceof GameError)) throw e; if (!e.stop) this.tell(s, e.message); else { if (this.tick === TICKS - 1) this.tell(s, `等料中，${e.message}`); continue; } }
      o.tiles.shift(); if (!o.tiles.length) s.order = null;
    }
  }
  /** Every city one already holds makes the next one dearer. */
  cityCost(id) { const b = R.build.city, k = 1 + b.more * Math.max(0, this.citiesOf(id).length - 1); return { food: Math.round(b.food * k), iron: Math.round(b.iron * k) }; }
  raise(s, what, p) {
    const n = this.nations[s.owner], b = what === 'city' ? { ...R.build.city, ...this.cityCost(s.owner) } : R.build[what], i = idx(p.x, p.y), t = this.map.land[i], pay = () => { try { this.pay(n, b.food, b.iron); } catch (e) { e.stop = true; throw e; } };
    if (what === 'city') { if (this.size(s) < b.settlers) fail(`建城要 ${b.settlers} 名工人`); if (this.cities.some((c) => dist(c, p) < R.apart)) fail(`離別的城不到 ${R.apart} 格`); pay(); s.hp -= b.settlers * R.unit.worker.hp; const c = this.addCity(s.owner, p.x, p.y); this.note('settle', `${s.owner} 建立 ${c.name}`, c, s.owner); return; }
    if (what === 'flag') { if (!walkable(t)) fail('旗要插在地上'); pay(); this.flags.push({ x: p.x, y: p.y, owner: s.owner }); return; }
    if (this.works.has(i)) fail(`(${p.x},${p.y}) 已經有工事`); if (what === 'tower' && !walkable(t)) fail('塔要蓋在地上，可以先把水填起來'); if (what === 'bridge' && !sailable(t)) fail('橋要架在水上'); if (this.squads.some((q) => q.owner !== s.owner && !q.on && q.x === p.x && q.y === p.y)) fail(`(${p.x},${p.y}) 有別人在`);
    pay(); this.works.set(i, { kind: what, owner: s.owner, hp: b.hp }); if (what === 'bridge') this.fields.clear();
  }
  /** True once the tile has changed. Water then finds its own way. */
  shape(s, how, p) {
    const i = idx(p.x, p.y), t = this.map.land[i], [to, work] = EARTH[how][t] ?? fail(`(${p.x},${p.y}) 是${T_ZH[t]}，不能再${how === 'dig' ? '挖' : '填'}`), at = (q) => q.x === p.x && q.y === p.y; if (this.cities.some(at) || this.flags.some(at) || this.map.sites.some(at) || this.works.has(i)) fail(`(${p.x},${p.y}) 上面有東西`);
    if (this.squads.some((q) => q.owner !== s.owner && !q.on && at(q))) return false; if (t === T.sea && !around(i).some((n) => walkable(this.map.land[n]))) fail('填海要從岸邊開始');
    const k = `${how}/${i}`, done = (this.dug.get(k) ?? 0) + (this.size(s) * LABOUR[s.kind]) / TICKS; if (done < work) { this.dug.set(k, done); return false; }
    const next = around(i).find((n) => this.passable('worker', n)); for (const q of this.squads) if (at(q) && (q.kind === 'ship' ? !sailable(to) : !walkable(to))) { const out = q.kind === 'ship' ? around(i).find((n) => sailable(this.map.land[n])) : next; if (out === undefined) fail('會把自己人困住'); q.x = out % W; q.y = Math.floor(out / W); }
    this.dug.delete(k); this.map.land[i] = to; flow(this.map); this.fields.clear(); const n = this.nations[s.owner]; n.earth = (n.earth ?? 0) + 1; for (const q of this.squads) if (q.kind !== 'ship' && !q.on && !this.passable(q.kind, idx(q.x, q.y))) { const out = around(idx(q.x, q.y)).find((m) => this.passable(q.kind, m)); if (out !== undefined) { q.x = out % W; q.y = Math.floor(out / W); } } return true;
  }
  /** Cities and flags in a chain that starts at a city. Whatever hangs off a broken chain gets nothing. */
  net(id) { const out = this.citiesOf(id), left = this.flags.filter((f) => f.owner === id); for (let i = 0; i < out.length; i++) for (let k = left.length - 1; k >= 0; k--) if (dist(out[i], left[k]) <= R.link) out.push(...left.splice(k, 1)); return out; }
  supplied(net, at) { return net.some((q) => dist(q, at) <= R.supply); }
  touched(h, at) { return h.wet ? h.wet.has(idx(at.x, at.y)) : dist(h, at) <= h.r; }
  blight(at) { return this.hazards.some((h) => h.on && h.barren && this.touched(h, at)); }
  yieldAt(s, round = this.round) { return s.kind === 'farm' ? R.farm * fertile(this.map, s.x, s.y, round) : s.left > 0 ? R.mine : 0; }
  harvest() {
    const busy = new Map();
    for (const n of this.alive()) {
      const net = this.net(n.id), cap = this.capital(n.id); n.income = { food: 0, iron: 0 }; for (const c of this.citiesOf(n.id)) { if (!this.blight(c)) n.income.food += R.cityFood * Math.min(1, 0.2 + 1.3 * fertile(this.map, c.x, c.y, this.round)); n.income.iron += R.cityIron; if (!this.squads.some((s) => this.hostile(s.owner, n.id) && dist(s, c) <= 2)) c.hp = Math.min(R.cityHp, c.hp + 100); }
      for (const s of this.squads.filter((q) => q.owner === n.id && q.kind === 'worker' && q.order?.do === 'work')) {
        const p = s.order.site; if (s.x !== p.x || s.y !== p.y || !this.supplied(net, p) || this.blight(p)) continue; const used = busy.get(p.id) ?? 0, k = Math.min(this.size(s), R.slots - used); if (k <= 0) continue; busy.set(p.id, used + k); const y = k * this.yieldAt(p);
        if (p.kind === 'mine') { const got = Math.min(p.left, y); p.left -= got; n.income.iron += got; if (p.left <= 0) this.note('mine', `${p.id} 採完了`, p); } else n.income.food += y;
      }
      n.eat = 0; const own = this.squads.filter((q) => q.owner === n.id), fed = []; for (const s of own) if (this.supplied(net, s)) { fed.push(s); n.eat += this.size(s) * (1 + (cap ? dist(cap, s) / R.upkeepFar : 0)); } else s.hungry++;
      n.food += n.income.food - n.eat; n.iron += n.income.iron; const short = n.food < 0; n.food = Math.max(0, Math.round(n.food)); n.iron = Math.round(n.iron); for (const s of fed) s.hungry = short ? s.hungry + 1 : 0;
      for (const s of own) if (s.hungry > R.ration) s.hp -= this.size(s) * R.starve; else if (!s.hungry) s.hp = Math.min(this.size(s) * R.unit[s.kind].hp, s.hp + this.size(s) * 5);
    }
    this.squads = this.squads.filter((s) => s.hp > 0);
  }
  /** A taken city has to be watched, and the farther from the capital the more it takes; otherwise it goes back to its own. */
  watch(c) { const h = this.capital(c.owner); return 3 + Math.floor((h ? dist(h, c) : 0) / 12); }
  loyalty() {
    for (const c of [...this.cities]) {
      if (c.origin === c.owner) continue; if (this.round - c.held >= R.settle) { c.origin = c.owner; continue; } const g = this.squads.filter((s) => s.owner === c.owner && troop(s) && dist(s, c) <= 2).reduce((v, s) => v + this.size(s), 0);
      c.unrest = g >= this.watch(c) ? Math.max(0, c.unrest - 1) : c.unrest + 1; if (c.unrest < R.unrest) continue; const lord = c.owner, n = this.nations[c.origin]; Object.assign(c, { owner: c.origin, unrest: 0, hp: R.cityHp * 0.5 }); if (!n.alive) { n.alive = true; n.food = 60; n.iron = 20; this.note('back', `${n.id} 復國`, c, n.id); } n.hostile.add(lord); this.addSquad(n.id, 'soldier', 6, c, `義軍${this.seq}`); this.note('revolt', `${c.name} 反抗 ${lord}`, c, n.id);
    }
  }

  // ---- calamities: announced a few rounds ahead, so that whoever listens can leave
  calamity() {
    for (const h of this.hazards) if (!h.on && this.round >= h.start) { h.on = true; this.strike(h); } this.hazards = this.hazards.filter((h) => this.round < h.end);
    for (const h of this.hazards) if (h.on && h.bite) for (const s of this.squads) if (dist(s, h) <= h.r) s.hp -= s.hp * h.bite; this.squads = this.squads.filter((s) => s.hp > 20);
    if (this.round < this.nextHazard) return; this.nextHazard = this.round + 3 + Math.floor(this.rand() * 4);
    const kinds = Object.keys(HAZARDS), kind = kinds[Math.floor(this.rand() * kinds.length)], d = HAZARDS[kind], land = [...this.map.on], near = this.cities[Math.floor(this.rand() * this.cities.length)]; let at = null;
    for (let t = 0; t < 60 && !at; t++) { const i = land[Math.floor(this.rand() * land.length)], p = { x: i % W, y: Math.floor(i / W) }; if (d.where(this, p, i) && (this.rand() < 0.4 || !near || dist(p, near) <= d.r)) at = p; } if (!at) return;
    const start = this.round + 3; this.hazards.push({ kind, zh: d.zh, ...at, r: d.r, start, end: start + d.last, barren: !!d.barren, bite: d.bite ?? 0, on: false }); this.note('warn', `${d.zh}將在 ${start} 回合襲擊 (${at.x},${at.y}) 半徑 ${d.r} 格`, at);
  }
  strike(h) {
    const d = HAZARDS[h.kind]; if (d.spreads) h.wet = this.spill(h, d.spreads); const hit = (o) => this.touched(h, o); let dead = 0; this.note('hazard', `${h.zh}襲擊 (${h.x},${h.y})`, h);
    for (const s of this.squads) if (hit(s)) { const n = this.size(s); s.hp *= 1 - (d.kill ?? 0); dead += n - this.size(s); } this.squads = this.squads.filter((s) => s.hp > 20); if (dead) this.note('dead', `${h.zh}奪走 ${dead} 人`, h);
    if (d.ore) this.upheave(h);
    if (d.wreck) for (const [i, w] of this.works) if (hit({ x: i % W, y: Math.floor(i / W) }) && (w.hp -= w.hp * d.wreck + 60) <= 0) this.wreck(i);
    for (const c of [...this.cities]) if (d.city && hit(c) && (c.hp -= d.city * (1 - dist(c, h) / (h.r + 1))) <= 0) { this.cities.splice(this.cities.indexOf(c), 1); this.note('ruin', `${c.name} 毀於${h.zh}`, c, c.owner); }
  }
  /** What tears the ground open also brings ore up, so that the world never runs out of things to want. */
  upheave(h) {
    this.map.sites = this.map.sites.filter((s) => s.kind !== 'mine' || s.left > 0); if (this.map.sites.filter((s) => s.kind === 'mine').length >= 30) return; const near = [...this.map.on].map((i) => ({ x: i % W, y: Math.floor(i / W) })).filter((p) => dist(p, h) <= h.r && this.map.sites.every((s) => dist(s, p) >= 3)); if (!near.length) return;
    const p = near[Math.floor(this.rand() * near.length)], s = { id: `礦${31 + this.seq++}`, kind: 'mine', ...p, left: 500 + Math.floor(this.rand() * 1200) }; this.map.sites.push(s); this.note('ore', `${h.zh}翻出新礦脈 ${s.id}`, s);
  }
  /** Water rises out of its bed and runs over low ground, but not over walls or hills: a levee is anything in its way. */
  spill(h, steps) { let edge = []; const wet = new Set(); for (let i = 0; i < W * H; i++) if (sailable(this.map.land[i]) && dist({ x: i % W, y: Math.floor(i / W) }, h) <= h.r) edge.push(i); for (let k = 0; k < steps; k++) { const next = []; for (const i of edge) for (const n of around(i)) { const t = this.map.land[n]; if (wet.has(n) || sailable(t) || t === T.hill || t === T.mountain || this.works.get(n)?.kind === 'wall') continue; wet.add(n); next.push(n); } edge = next; } return wet; }
  reckon() { for (const n of this.alive()) if (!this.citiesOf(n.id).length && !this.squads.some((s) => s.owner === n.id && s.kind === 'worker' && this.size(s) >= R.build.city.settlers)) { n.alive = false; for (const s of this.squads) if (s.owner === n.id) s.hp = 0; this.squads = this.squads.filter((s) => s.hp > 0); this.flags = this.flags.filter((f) => f.owner !== n.id); for (const [i, w] of this.works) if (w.owner === n.id) this.wreck(i); this.note('fall', `${n.id} 滅亡`, null, n.id); } }
  /** The one who holds every city, once nobody else is left. */
  winner() { const a = this.alive(); return a.length === 1 ? a[0].id : null; }

  /** Every nation side by side, for those who watch from outside. Land belongs to the nearest city or linked flag within supply. */
  stats() {
    const alive = this.alive(), own = Object.fromEntries(alive.map((n) => [n.id, 0])), at = alive.flatMap((n) => this.net(n.id).map((q) => ({ x: q.x, y: q.y, id: n.id }))); let all = 0;
    for (let i = 0; i < W * H; i++) { if (!walkable(this.map.land[i])) continue; all++; const p = { x: i % W, y: Math.floor(i / W) }; let best = null, d = R.supply + 1; for (const q of at) { const k = dist(q, p); if (k < d) { d = k; best = q.id; } } if (best) own[best]++; }
    const count = (id, kind) => this.squads.filter((s) => s.owner === id && s.kind === kind).reduce((t, s) => t + this.size(s), 0);
    return Object.values(this.nations).map((n) => ({ id: n.id, alive: n.alive, land: own[n.id] ?? 0, share: (own[n.id] ?? 0) / all, cities: this.citiesOf(n.id).length, food: n.food, iron: n.iron, income: n.income ?? { food: 0, iron: 0 }, eat: Math.round(n.eat ?? 0), workers: count(n.id, 'worker'), soldiers: count(n.id, 'soldier'), archers: count(n.id, 'archer'), sieges: count(n.id, 'siege'), ships: count(n.id, 'ship'), scouts: count(n.id, 'scout'), works: [...this.works.values()].filter((w) => w.owner === n.id).length, earth: n.earth ?? 0 }));
  }
  /** All there is to see from above this round. For watchers, who get it late, and for the archive. */
  frame() {
    const { works, map } = this, spot = ({ x, y, owner }) => ({ x, y, owner });
    return { round: this.round, order: this.order(), land: Array.from(map.land, (t) => t.toString(36)).join(''), stats: this.stats(), cities: this.cities.map((c) => ({ ...spot(c), name: c.name, capital: c === this.capital(c.owner), hp: Math.round(c.hp), unrest: c.unrest })), flags: this.flags.map(spot), squads: this.squads.filter((s) => !s.on).map((s) => ({ ...spot(s), name: s.name, kind: s.kind, n: this.size(s) })), works: [...works].map(([i, w]) => ({ x: i % W, y: Math.floor(i / W), owner: w.owner, kind: w.kind })), sites: map.sites.map(({ id, kind, x, y, left }) => ({ id, kind, x, y, left })), hazards: this.hazards.map(({ kind, zh, x, y, r, start, end, on }) => ({ kind, zh, x, y, r, start, end, on })), log: this.log.filter((e) => e.r === this.round), fights: Object.values(this.clash ?? {}).map((c) => ({ ...c, d: Math.round(c.d) })) };
  }
  /** What this nation hears of the round just played: what everyone talks about, and whatever happened before its own eyes. */
  news(id) { const e = this.eyes(id), loud = ['new', 'city', 'revolt', 'back', 'fall', 'warn', 'hazard', 'ruin']; return this.log.filter((l) => l.r === this.round && (loud.includes(l.kind) || l.who === id || l.to === id || (l.kind !== 'give' && l.x !== undefined && e.some(([o, r]) => dist(o, l) <= r)))).map((l) => (l.kind === 'new' && l.who !== id && !e.some(([o, r]) => dist(o, l) <= r) ? { ...l, x: undefined, y: undefined } : l)); } // that a nation has risen is known; where, is for scouts to find
  // ---- what a nation can see
  eyes(id) { return [...this.squads.filter((s) => s.owner === id).map((s) => [s, R.unit[s.kind].sight + (this.map.land[idx(s.x, s.y)] === T.hill ? 3 : 0)]), ...this.citiesOf(id).map((c) => [c, 10]), ...this.flags.filter((f) => f.owner === id).map((f) => [f, 5]), ...[...this.works].filter(([, w]) => w.owner === id && w.kind === 'tower').map(([i]) => [{ x: i % W, y: Math.floor(i / W) }, 10])]; }
  look() { for (const n of this.alive()) { const e = this.eyes(n.id); for (const s of this.map.sites) if (!n.known.has(s.id) && e.some(([o, r]) => dist(o, s) <= r)) n.known.add(s.id); } }
  view(id) {
    const n = this.nations[id], e = this.eyes(id), see = (o) => e.some(([q, r]) => dist(q, o) <= r), net = this.net(id), man = (s) => ({ name: s.name, owner: s.owner, kind: s.kind, n: this.size(s), x: s.x, y: s.y, ...(s.on && { aboard: this.squads.find((v) => v.id === s.on)?.name }) });
    return {
      id, round: this.round, cityCost: this.cityCost(id), food: n.food, iron: n.iron, income: n.income ?? null, eat: n.eat ?? 0, hostile: [...n.hostile], word: n.word ?? [], letters: this.mail.filter((m) => m.to === id && m.r > this.round - 5).map(({ r, from, text }) => ({ r, from, text })),
      squads: this.squads.filter((s) => s.owner === id).map((s) => ({ ...man(s), order: s.order?.do ?? null, site: s.order?.site?.id ?? null, what: s.order?.what ?? null, to: s.order ? (({ x, y }) => ({ x, y }))(s.order.site ?? s.order.tiles?.[0] ?? s.order) : null, left: s.order?.tiles?.length ?? 0, rounds: EARTH[s.order?.do] ? Math.ceil(s.order.tiles.reduce((t, p) => t + (EARTH[s.order.do][this.map.land[idx(p.x, p.y)]]?.[1] ?? 0), 0) / (this.size(s) * LABOUR[s.kind])) : 0, next: (s.queue ?? []).map((q) => q.do), hungry: s.hungry, fed: this.supplied(net, s) })),
      cities: this.citiesOf(id).sort((a, b) => (b === this.capital(id)) - (a === this.capital(id))).map((c) => ({ name: c.name, x: c.x, y: c.y, hp: Math.round(c.hp), unrest: c.unrest, needs: c.origin === id ? 0 : this.watch(c) })), flags: this.flags.filter((f) => f.owner === id).map(({ x, y }) => ({ x, y, linked: net.some((q) => q.x === x && q.y === y) })),
      others: this.squads.filter((s) => s.owner !== id && !s.on && see(s)).map(man), towns: this.cities.filter((c) => c.owner !== id && see(c)).map((c) => ({ name: c.name, owner: c.owner, x: c.x, y: c.y, hp: Math.round(c.hp) })), banners: this.flags.filter((f) => f.owner !== id && see(f)).map(({ x, y, owner }) => ({ x, y, owner })),
      works: [...this.works].map(([i, w]) => ({ x: i % W, y: Math.floor(i / W), kind: w.kind, owner: w.owner, hp: Math.round(w.hp) })).filter((w) => w.owner === id || see(w)),
      sites: this.map.sites.filter((s) => n.known.has(s.id)).map((s) => ({ id: s.id, kind: s.kind, x: s.x, y: s.y, gives: Math.round(this.yieldAt(s) * 10) / 10, soon: Math.round(this.yieldAt(s, this.round + 12) * 10) / 10, ...(s.kind === 'mine' && { left: s.left }), linked: this.supplied(net, s) })),
      hazards: this.hazards.map(({ kind, zh, x, y, r, start, end, on }) => ({ kind, zh, x, y, r, start, end, on })), nations: Object.values(this.nations).map((q) => ({ id: q.id, alive: q.alive })),
    };
  }
}

const low = (w, i) => [T.plain, T.forest].includes(w.map.land[i]), coast = (w, p) => { for (let y = p.y - 3; y <= p.y + 3; y++) for (let x = p.x - 3; x <= p.x + 3; x++) if (inside(x, y) && [T.sea, T.water].includes(w.map.land[idx(x, y)])) return true; return false; }, hilly = (w, p) => { for (let y = p.y - 4; y <= p.y + 4; y++) for (let x = p.x - 4; x <= p.x + 4; x++) if (inside(x, y) && w.map.land[idx(x, y)] === T.mountain) return true; return false; };
// r: how far; last: rounds; kill: share lost when it strikes; bite: share lost every round; barren: nothing grows; city, wreck: harm to buildings
export const HAZARDS = {
  flood: { zh: '洪水', spreads: 5, r: 11, last: 8, kill: 0.35, barren: true, city: 1300, wreck: 0.3, where: (w, p, i) => low(w, i) && coast(w, p) },
  drought: { zh: '大旱', r: 18, last: 14, barren: true, where: (w, p, i) => w.map.land[i] !== T.hill },
  quake: { zh: '地震', r: 11, last: 1, kill: 0.15, city: 1700, wreck: 0.8, ore: true, where: (w, p) => hilly(w, p) || w.rand() < 0.4 },
  volcano: { zh: '火山爆發', r: 9, last: 30, kill: 0.6, bite: 0.1, barren: true, city: 3000, wreck: 1, ore: true, where: hilly },
  plague: { zh: '瘟疫', r: 8, last: 5, bite: 0.14, where: (w, p) => w.cities.some((c) => dist(c, p) <= 3) },
  freeze: { zh: '酷寒', r: 16, last: 7, bite: 0.07, barren: true, where: (w, p) => p.y < H * 0.35 || p.y > H * 0.65 },
};

const known = (n) => { if (!n || typeof n !== 'object') return; if (n.k === 'var' && !SENSES.includes(n.path[0])) fail(`部隊不知道什麼是 ${n.path[0]}；知道的: ${SENSES.join(', ')}`); for (const v of [n.a, n.b, n.c, ...(n.args ?? [])]) known(v); };
const at = (o) => ({ x: whole(o.x, 0, W - 1, 'x'), y: whole(o.y, 0, H - 1, 'y') }), spot = (w, o, kind = 'soldier') => { const p = at(o), i = idx(p.x, p.y); if (!w.passable(kind, i) && !(kind === 'ship' && around(i).some((n) => sailable(w.map.land[n])))) fail(`(${p.x},${p.y}) 是${T_ZH[w.map.land[i]]}，${kind === 'ship' ? '船到不了' : '走不過去'}${closest(w, p, kind)}`); return p; };
const closest = (w, p, kind) => { for (let r = 1; r <= 8; r++) for (let y = p.y - r; y <= p.y + r; y++) for (let x = p.x - r; x <= p.x + r; x++) if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) === r && inside(x, y) && w.passable(kind, idx(x, y))) return `；最近能用的是 (${x},${y})`; return ''; };
/** One tile, or every tile along a line through the given points: walls, moats and canals take whatever shape is drawn. */
const tiles = (o) => {
  if (o.along === undefined) return [at(o)]; if (!Array.isArray(o.along) || !o.along.length || o.along.length > 30) fail('along 要是 1–30 個 [x,y]'); const pts = o.along.map((p) => at({ x: p?.[0], y: p?.[1] })), out = [pts[0]];
  for (const q of pts.slice(1)) for (let c = out[out.length - 1]; c.x !== q.x || c.y !== q.y; ) { const dx = q.x - c.x, dy = q.y - c.y; c = Math.abs(dx) >= Math.abs(dy) ? { x: c.x + Math.sign(dx), y: c.y } : { x: c.x, y: c.y + Math.sign(dy) }; out.push(c); if (out.length > 80) fail('一道命令最多 80 格'); }
  return [...new Map(out.map((p) => [idx(p.x, p.y), p])).values()];
};
const ashore = (s) => (s.on ? fail(`${s.name} 在船上，先 land`) : s), earth = (how) => (w, n, o) => { const s = ashore(w.mine(n, o.squad)); if (!LABOUR[s.kind]) fail('要工人、步兵或弓兵才能動土'); s.order = { do: how, tiles: tiles(o) }; };
const LASTING = ['move', 'stop', 'work', 'build', 'dig', 'fill'];
export const ORDERS = {
  produce(w, n, o) {
    const u = Object.hasOwn(R.unit, o.unit ?? '') ? R.unit[o.unit] : fail(`unit 要是 ${Object.keys(R.unit).join('、')}`), k = whole(o.count ?? 1, 1, R.perCity, 'count'), c = (o.city ? w.citiesOf(n.id).find((q) => q.name === o.city) : w.capital(n.id)) ?? fail('你沒有這座城'); if (c.unrest) fail(`${c.name} 還在動盪，不肯出人`);
    if ((w.made[c.id] ?? 0) + k > R.perCity) fail(`${c.name} 一回合最多出 ${R.perCity} 人`); const s = o.squad ? w.squads.find((q) => q.owner === n.id && (q.name === o.squad || q.name === label(o.squad))) : null; if (s && s.kind !== o.unit) fail(`${o.squad} 不是同一種部隊`); if (s && dist(s, c) > 2) fail(`${o.squad} 不在 ${c.name} 旁邊`);
    let quay = c; if (o.unit === 'ship') { quay = null; for (let y = c.y - 2; y <= c.y + 2; y++) for (let x = c.x - 2; x <= c.x + 2; x++) if (!quay && inside(x, y) && sailable(w.map.land[idx(x, y)])) quay = { x, y }; if (!quay) fail(`${c.name} 2 格內沒有水，造不了船；可以挖水道過來`); }
    w.pay(n, u.food * k, u.iron * k); w.made[c.id] = (w.made[c.id] ?? 0) + k; if (s) { s.hp += k * u.hp; s.top = Math.max(s.top, w.size(s)); } else w.addSquad(n.id, o.unit, k, quay, label(o.squad) || undefined);
  },
  move(w, n, o) { const s = ashore(w.mine(n, o.squad)); s.order = { do: 'move', ...spot(w, o, s.kind) }; },
  stop(w, n, o) { w.mine(n, o.squad).order = null; },
  work(w, n, o) { const s = w.mine(n, o.squad); if (ashore(s).kind !== 'worker') fail('只有工人能採集'); const p = w.map.sites.find((q) => q.id === o.site && n.known.has(q.id)) ?? fail(`不知道哪裡是 ${o.site}`); s.order = { do: 'work', site: p }; },
  build(w, n, o) { const s = w.mine(n, o.squad); if (ashore(s).kind !== 'worker') fail('只有工人能蓋東西'); if (!Object.hasOwn(R.build, o.what ?? '')) fail('what 要是 wall、tower、bridge、flag 或 city'); const one = o.what === 'city' || o.what === 'flag', l = one ? [at(o)] : tiles(o); if (o.then !== true && o.what !== 'bridge' && o.what !== 'wall' && l.length === 1) spot(w, l[0]); s.order = { do: 'build', what: o.what, tiles: l }; },
  dig: earth('dig'), fill: earth('fill'),
  board(w, n, o) { const s = ashore(w.mine(n, o.squad)), v = w.mine(n, o.ship); if (v.kind !== 'ship' || s.kind === 'ship') fail('要讓人上船：squad 是人，ship 是船'); if (dist(s, v) > 2) fail(`${v.name} 不在 2 格內`); if (w.aboard(v) + w.size(s) > w.size(v) * R.unit.ship.holds) fail(`${v.name} 坐不下，每艘載 ${R.unit.ship.holds} 人`); s.on = v.id; s.order = null; s.x = v.x; s.y = v.y; },
  land(w, n, o) { const s = w.mine(n, o.squad); if (!s.on) fail(`${s.name} 不在船上`); const p = spot(w, o); if (dist(s, p) > 2) fail('只能在船邊 2 格內上岸'); s.on = undefined; Object.assign(s, p); },
  split(w, n, o) { const s = ashore(w.mine(n, o.squad)); if (s.kind === 'ship' && w.aboard(s)) fail('載著人不能拆隊'); const k = whole(o.count, 1, w.size(s) - 1, 'count'), name = label(o.name) || fail('要給新部隊一個名字 (name)'); if (w.squads.some((q) => q.owner === n.id && q.name === name)) fail(`已經有「${name}」了`); s.hp -= k * R.unit[s.kind].hp; s.top = w.size(s); if (s.hp <= 0) fail('人不夠'); Object.assign(w.addSquad(n.id, s.kind, k, s, name), { hungry: s.hungry }); },
  merge(w, n, o) { const s = ashore(w.mine(n, o.squad)), t = ashore(w.mine(n, o.into)); if (w.aboard(s)) fail(`${s.name} 載著人`); if (s === t || s.kind !== t.kind) fail('只能併入另一支同類的部隊'); if (dist(s, t) > 2) fail('兩支部隊要在 2 格內'); t.hp += s.hp; t.top = Math.max(t.top, w.size(t)); t.hungry = Math.max(t.hungry, s.hungry); w.squads.splice(w.squads.indexOf(s), 1); },
  standing(w, n, o) { const s = w.mine(n, o.squad); if (!Array.isArray(o.rules) || o.rules.length > 8) fail('rules 要是最多 8 條的清單'); s.rules = o.rules.map((r) => { if (!RULE_DO.includes(r?.do)) fail(`規則的 do 要是 ${RULE_DO.join('、')}`); known(parse(r.if)); evaluate(r.if, Object.fromEntries(SENSES.map((k) => [k, 1]))); return { if: String(r.if), do: r.do, ...(r.do === 'move' && spot(w, r)) }; }); },
  capital(w, n, o) { const c = w.citiesOf(n.id).find((q) => q.name === o.city) ?? fail('你沒有這座城'); if (c.unrest) fail(`${c.name} 還在動盪`); if (w.capital(n.id) === c) return; w.pay(n, 40, 0); n.seat = c.id; w.note('seat', `${n.id} 遷都 ${c.name}`, c, n.id); },
  stance(w, n, o) { if (!Object.hasOwn(w.nations, o.to ?? '') || o.to === n.id) fail(`沒有 ${o.to} 這個國家`); if (o.as === 'hostile') n.hostile.add(o.to); else if (o.as === 'neutral') n.hostile.delete(o.to); else fail('as 要是 hostile 或 neutral'); },
  /** The only way to speak to another nation. It arrives when the round is over, and nobody else learns of it. */
  say(w, n, o) { if (!Object.hasOwn(w.nations, o.to ?? '') || o.to === n.id || !w.nations[o.to].alive) fail(`不能傳訊給 ${o.to}`); const text = String(o.text ?? '').trim(); if (!text || text.length > 500) fail('text 要是 1–500 個字'); if (w.mail.filter((m) => m.r === w.round && m.from === n.id && m.to === o.to).length >= 3) fail('一回合最多傳 3 則給同一國'); w.mail.push({ r: w.round, from: n.id, to: o.to, text }); if (w.mail.length > 2000) w.mail.splice(0, 500); },
  give(w, n, o) { const t = Object.hasOwn(w.nations, o.to ?? '') ? w.nations[o.to] : null; if (!t?.alive || t === n) fail(`不能送給 ${o.to}`); const f = whole(o.food ?? 0, 0, 1e6, 'food'), i = whole(o.iron ?? 0, 0, 1e6, 'iron'); w.pay(n, f, i); t.food += f; t.iron += i; w.note('give', `${n.id} 送給 ${t.id} ${f} 糧、${i} 鐵`, null, n.id); w.log.at(-1).to = t.id; },
};
