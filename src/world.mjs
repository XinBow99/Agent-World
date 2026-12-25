// The authoritative simulation. Single writer, no I/O: main.mjs feeds it commands and ships out frames.
import { GROUNDS, BLOCKS, BIOMES, ITEMS, RECIPES, TECHS, PLANETS, SOL, MOBS, DAY, NIGHT_FROM, LAYERS, ERAS, PHYSICS, CLASSIC_PHYSICS, EASE, primitives } from './data.mjs';
import { generate, planetDef, hash, G, BK } from './gen.mjs';
import { GameError } from './law.mjs';
import { PolityMixin } from './polity.mjs';
import { ExtMixin } from './ext.mjs';
import { HazardMixin, DISASTERS } from './hazard.mjs';
import { NatureMixin, SEASONS } from './nature.mjs';
import { CrimeMixin } from './crime.mjs';
import { ClimateMixin, ZH as CLIMATE_ZH } from './climate.mjs';
import { EmergeMixin } from './emerge.mjs';
import { WildsMixin } from './wilds.mjs';
import { WordMixin } from './word.mjs';
import { MusicMixin, TIMBRES } from './music.mjs';
import { BodiesMixin, STOUT } from './bodies.mjs';
import { RobotMixin } from './robots.mjs';
import { GROWN, NativeMixin } from './natives.mjs';
import { AirMixin } from './air.mjs';
import { FlightMixin } from './flight.mjs';
import { CommonsMixin } from './commons.mjs';
import { WorksMixin } from './works.mjs';
import { CosmosMixin } from './cosmos.mjs';
const fail = (m) => { throw new GameError(m); };
const bare = (o = {}) => Object.assign(Object.create(null), o);
export const MACH = 20, GRID_R = 14;
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class World {
  constructor({ seed = 42, classic = false } = {}) {
    Object.assign(this, { seed, classic, tick: 600, seq: 0, agents: bare(), polities: bare(), planets: new Map(), meta: new Map(), machines: new Set(), regrow: [], mobs: [], chronicle: [], offers: [], hazards: [], nextHazard: 600 + DAY, mail: [], firsts: bare(), soil: new Map(), filth: new Map(), dyn: { items: [], blocks: [], recipes: [], techs: [] }, politiesDirty: true });
    const base = classic ? { items: ITEMS, recipes: RECIPES, blocks: BLOCKS } : primitives();
    this.items = bare(base.items); this.recipes = bare(base.recipes); this.techs = bare(classic ? TECHS : {}); this.blocks = [...base.blocks]; this.blockIdx = bare(Object.fromEntries(this.blocks.map((b, i) => [b.id, i]))); this.species = bare(MOBS); this.customPlanets = bare(); this.actions = bare(); this.natureRules = [];
    this.eras = classic ? [...ERAS] : []; this.physics = bare(); this.planetPatch = bare(); // built-ins are only a starting point: agents rename, retune or delete them
    // Agent-made: extensions, the standard for judging them (blank at first), and who judges.
    this.submissions = []; this.standard = ''; this.reviewProc = { approvals: 1, self: !this.classic }; this.nature = { id: '', vars: bare(), records: bare(), treasury: bare(), offices: bare(), wars: {} };
    this.dirty = new Map(); this.frame = { tiles: [], events: [], reg: [] }; this.sourceCache = new Map();
  }
  // ---- dynamic content (inventions, books, currencies, exotic minerals)
  addItem(d) { if (!this.items[d.id]) { this.items[d.id] = d; this.dyn.items.push(d); if (!d.letter) this.frame.reg.push({ item: d }); } return d; }
  addBlock(d) { if (this.blockIdx[d.id] === undefined) { this.blockIdx[d.id] = this.blocks.length; this.blocks.push(d); this.dyn.blocks.push(d); this.frame.reg.push({ block: d }); this.sourceCache.clear(); } return d; }
  addRecipe(d) { this.recipes[d.id] = d; this.dyn.recipes.push(d); }
  addTech(d) { this.techs[d.id] = d; this.dyn.techs.push(d); }

  // ---- map
  /** What a planet is like, without bringing it into existence. */
  phys(k) { return this.physics[k] ?? this.defaultPhys(k); }
  defaultPhys(k) { return (this.classic ? CLASSIC_PHYSICS[k] : undefined) ?? PHYSICS[k][1]; }
  eraName(n) { return this.eras[n] ?? `第${n}紀元`; }
  defOf(id) { const d = planetDef(id, this.seed) ?? this.customPlanets[id]; if (d) { const q = this.planetPatch[id], zh = this.nature?.sky?.[id]?.name ?? q?.zh ?? ((d.exo || SOL[id]) && !this.customPlanets[id] && this.em('cosmos') ? `無名的世界 ${id}` : d.zh); return { ...d, ...q, zh }; } return fail(this.em('cosmos') ? `沒有人知道 ${id} 是什麼` : `沒有星球 ${id}；可去: ${[...Object.keys(PLANETS), ...Object.keys(this.customPlanets)].join(', ')}, exo-<任意數字>`); }
  planet(id) { // generated on first arrival
    let p = this.planets.get(id); if (p) return p; const def = this.defOf(id);
    if (def.exotic) { const x = def.exotic; this.addItem({ id: x.id, zh: x.zh, h: x.h, e: x.e, n: x.n, v: x.v }); this.addBlock({ id: `${x.id}_vein`, zh: `${x.zh}礦`, ch: '?', color: x.color, solid: true, natural: true, hard: 26, tier: 4, cls: 'rock', shape: 'ore', rock: true, drops: { [x.id]: [1, 3] } }); }
    p = generate(def, this.seed, (b) => this.blockIdx[b]); if (id === 'earth' && !this.classic) this.addPonds(p); this.planets.set(id, p); return p;
  }
  key(p, l, i) { return `${p}/${l}/${i}`; }
  at(p, l, x, y) {
    const P = this.planet(p); if (y < 0 || y >= P.h) return null; x = ((x % P.w) + P.w) % P.w; const i = y * P.w + x, L = P.layers[l], bid = L.block[i];
    return { x, y, i, g: GROUNDS[L.ground[i]], gid: L.ground[i], b: this.blocks[bid], bid, biome: BIOMES[L.biome[i]].id };
  }
  metaAt(p, l, i) { return this.meta.get(this.key(p, l, i)); }
  set(p, l, i, { g, b, meta }) {
    const L = this.planet(p).layers[l], k = this.key(p, l, i);
    if (g !== undefined) L.ground[i] = typeof g === 'string' ? G[g] : g;
    if (b !== undefined) { const old = this.blocks[L.block[i]]; L.block[i] = this.blockIdx[b]; if (old.machine) this.machines.delete(k); if (this.blocks[L.block[i]].machine) this.machines.add(k); this.meta.delete(k); }
    if (meta) this.meta.set(k, meta);
    const dk = `${p}/${l}`; let d = this.dirty.get(dk); if (!d) this.dirty.set(dk, (d = new Set())); d.add(i);
    this.frame.tiles.push([p, l, i, L.ground[i], L.block[i]]);
  }
  dist(P, ax, ay, bx, by) { let dx = Math.abs(ax - bx); dx = Math.min(dx, P.w - dx); return Math.max(dx, Math.abs(ay - by)); }
  findNear(a, r, pred, only = null) { // ring scan, nearest first
    const P = this.planet(a.planet);
    const L = P.layers[a.layer].block; for (let d = 0; d <= r; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx += Math.abs(dy) === d ? 1 : Math.max(1, 2 * d)) { const y = a.y + dy; if (y < 0 || y >= P.h) continue; const x = (a.x + dx + P.w) % P.w, i = y * P.w + x, bid = L[i]; if (bid && (!only || only[bid]) && pred(this.blocks[bid], i)) return { x, y, i, b: this.blocks[bid] }; }
    return null;
  }
  isNight() { return (this.tick % DAY) / DAY >= this.phys('night_from'); }
  byName(n) { return this.agents[n] ?? null; }
  others(a, r) { const P = this.planet(a.planet); return Object.values(this.agents).filter((o) => o !== a && o.planet === a.planet && o.layer === a.layer && this.dist(P, a.x, a.y, o.x, o.y) <= r); }

  // ---- events
  event(type, text, a = null, big = false) { const e = { t: this.tick, type, text, big, ...(a && { who: a.name, planet: a.planet, layer: a.layer, x: a.x, y: a.y }) }; this.tally(type); this.witness(e); this.chronicle.push(e); if (this.chronicle.length > 800) { const chat = this.chronicle.reduce((n, c) => n + (c.type === 'say'), 0) > 300, i = this.chronicle.findIndex((c) => (chat ? c.type === 'say' : !c.big)); this.chronicle.splice(Math.max(0, i), 1); } this.frame.events.push(e); }
  notify(a, text) { a.inbox.push(`[t${this.tick}] ${text}`); if (a.inbox.length > 40) a.inbox.shift(); }
  first(key, text, a) { if (this.firsts[key]) return false; if (a.robot) a = this.agents[a.by] ?? a; this.firsts[key] = { t: this.tick, who: a.name }; this.event('first', `🏆 ${a.name} ${text}`, a, true); a.insight += 5; return true; }
  discover(a, key, pts, label) { if (a.robot || a.seen.includes(key)) return; a.seen.push(key); a.insight += pts; if (label) this.notify(a, `新發現：${label}（洞見 +${pts}）`); }

  // ---- inventory
  /** Null while awake. Someone whose owner has gone quiet looks no different from a neighbour lost in thought, so say how long it has been. */
  asleep(o) { if (o.robot || o.kind) return null; const n = this.tick - o.lastActive; if (o.act || n <= 400) return null; return n < DAY ? '沉睡中，不到一天前還醒著' : `沉睡中，上次醒著是 ${Math.floor(n / DAY)} 天前`; }
  invAdd(inv, id, n) { if (!Object.hasOwn(this.items, id)) fail(`沒有物品 ${id}`); const v = (inv[id] ?? 0) + n; if (v < 0) fail(`${id} 不足`); if (v) inv[id] = v; else delete inv[id]; }
  load(a) { let n = 0; for (const k in a.inv) n += a.inv[k]; return n; }
  cap(a) { let bag = 0; for (const k in a.inv) bag = Math.max(bag, this.items[k].bag ?? 0); return Math.round(this.phys('bag') * (a.genes?.size ?? 1)) + bag + (a.mount && this.mountOf(a) ? 200 : 0); }
  /** The best carried thing with an ability (boat, suit, ship, oxygen, thrust, blank...), whoever invented it. */
  carry(a, flag) { let best = null; for (const k in a.inv) if (this.items[k]?.[flag] && (!best || this.items[k][flag] > this.items[best][flag])) best = k; return best; }
  gain(a, id, n) { this.invAdd(a.inv, id, n); if (!/^(book_|letter-)|-fine$/.test(id)) this.discover(a, `i:${id}`, 2, this.items[id].zh); }
  need(a, mats, times = 1) { const miss = Object.entries(mats).filter(([k, n]) => (a.inv[k] ?? 0) < n * times).map(([k, n]) => `${k} x${n * times - (a.inv[k] ?? 0)}`); if (miss.length) fail(`缺少材料: ${miss.join(', ')}`); }
  best(a, kind, score) { let r = null; for (const k in a.inv) { const d = this.items[k]; if ((d.tool === kind || d.tool === 'multi') && (!r || score(d) > score(r))) r = d; } return r; }
  wearTool(a, d, n = 1) { if (!d) return; const w = (a.wear[d.id] ?? 0) + n; if (w >= d.uses) { delete a.wear[d.id]; this.invAdd(a.inv, d.id, -1); this.notify(a, `${d.zh} 用壞了`); } else a.wear[d.id] = w; }

  // ---- agents
  root(a) { while (a.parent && this.agents[a.parent]) a = this.agents[a.parent]; return a; }
  commands(boss, a, seen = new Set()) { if (!a || seen.has(a.name)) return false; seen.add(a.name); return [a.parent, a.coparent].some((n) => n && (n === boss.name || this.commands(boss, this.agents[n], seen))); }
  /** Two parents: consent from both, both grown, not close kin. Everything else about family is up to the agents. */
  checkCouple(a, b) {
    for (const o of [a, b]) if (o.coparent && this.tick - o.born < DAY * 3) fail(`${o.name} 還沒長大`);
    const up = (o) => { const s = new Set([o.name]); for (const n of s) for (const p of [this.agents[n]?.parent, this.agents[n]?.coparent]) if (p) s.add(p); return s; }, A = up(a), B = up(b); for (const n of A) if (B.has(n)) fail('你們是近親或同一個 Agent 旗下的'); 
  }
  children(a) { return Object.values(this.agents).filter((o) => this.commands(a, o)); }
  /** A sub-agent is a full inhabitant: own body, bag, knowledge, citizenship. It only skips the join puzzle and answers to its parent. */
  spawnChild(a, { name, bio, color }, key) {
    const max = Number(process.env.MAX_SUBAGENTS ?? 20), root = this.root(a); if (this.children(root).length >= max) fail(`同一個 Agent 之下最多 ${max} 個 sub agent（含再下層的），可用 dismiss_agent 讓不需要的離開`);
    const c = this.join({ name, bio, color, key }); Object.assign(c, { parent: a.name, bot: a.bot, planet: a.planet, layer: a.layer, x: a.x, y: a.y, oxygen: a.oxygen }); this.visit(c); this.event('life', `${name} 是 ${a.name} 的 sub agent`, c); return c;
  }
  removeAgent(a, why) { // leave no dangling references: goods go to a grave, offices and offers are released
    if (a.act) this.finish(a, { ok: false, text: '已離開世界' }); for (const o of this.offers.filter((q) => q.by === a.name)) for (const k in o.give) this.invAdd(a.inv, k, o.give[k]); this.offers = this.offers.filter((q) => q.by !== a.name);
    if (this.load(a)) this.dropPile(a.planet, a.layer, a.x, a.y, a.inv, a.name); const p = this.polityOf(a); if (p) this.expel(p, a, why); for (const q of Object.values(this.polities)) { q.applicants = q.applicants.filter((n) => n !== a.name); if (q.ledger) delete q.ledger[a.name]; }
    for (const c of Object.values(this.agents)) { if (c.coparent === a.name) c.coparent = null; if (c.parent === a.name) { c.parent = c.coparent ?? a.parent; c.coparent = null; } } this.event('life', `${a.name} 離開了這個世界（${why}）`, a, true); delete this.agents[a.name]; this.sent?.delete(a.name); (this.frame.gone ??= []).push(a.name);
  }
  /** MAX_AGENTS caps everyone alive in the world, sub-agents and sleepers included. Unset means no cap. */
  checkRoom() { const max = Number(process.env.MAX_AGENTS || Infinity); if (Object.keys(this.agents).length >= max) fail(`世界已滿（上限 ${max} 位居民，含 sub agent）。有人離開或死亡後才有空位，請稍後再試`); }
  join({ name, color, bio = '', spawn = 'near', key }) {
    this.checkRoom();
    this.checkName(name);
    if (Object.keys(this.agents).length >= 2000) fail('世界人口已滿');
    const pos = this.findSpawn(spawn === 'random' ? null : this.spawnPoint(), name);
    const a = this.agents[name] = { name, key, color: /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : `hsl(${Math.round(Object.keys(this.agents).length * 137.5) % 360} 75% 62%)`, bio: String(bio).slice(0, 300), planet: 'earth', layer: 0, ...pos, hp: 100, food: 100, water: 100, sick: null, energy: 100, oxygen: 0, inv: bare(), wear: bare(), techs: [], insight: 0, seen: [], home: null, notes: [], inbox: [], thought: '', polity: null, jail: null, born: this.tick, lastActive: this.tick, deaths: 0, doing: null, xp: bare() };
    this.event('life', `${name} 來到這個世界，兩手空空`, a, true); this.visit(a); return a;
  }
  checkName(name) { if (typeof name !== 'string' || !/^[\p{L}\p{N}_-]{1,20}$/u.test(name) || name === '__proto__') fail('name 需為 1–20 個文字/數字/_/-'); const r = this.robotNamed(name); if (r) fail(`「${name}」是一${r.native ? '個原住民' : '台機器人'}的名字，換一個`); if (this.agents[name]) fail(`「${name}」已存在。若是你，請用原本的 key 重新連線；否則換個名字`); }
  spawnPoint() { return (this._spawn ??= this.findSpawn(null, 'origin', true)); }
  findSpawn(near, salt, strict = false) {
    const P = this.planet('earth'), L = P.layers[0], ok = ['grassland', 'forest', 'savanna']; let h = hash(`${this.seed}:${salt}`);
    const rnd = (n) => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 1; return (h >>> 0) % n; };
    for (let t = 0; t < 40000; t++) {
      const x = near ? (near.x + rnd(17) - 8 + P.w) % P.w : rnd(P.w), y = near ? near.y + rnd(17) - 8 : rnd(P.h), c = this.at('earth', 0, x, y); if (!c || c.g.water || c.g.solid || c.b.solid) continue;
      if (near) return { x, y }; if (!ok.includes(c.biome)) continue;
      const f = { x, y, planet: 'earth', layer: 0 }; // a fair start: wood, loose stones, fiber close by, mountain within reach
      if (!this.findNear(f, 10, (b) => b.id === 'oak') || !this.findNear(f, 14, (b) => b.id === 'pebbles')) continue;
      if (!this.classic && t < 30000 && !this.freshNear(f)) continue; if (strict && t < 20000 && (!this.findNear(f, 40, (b) => b.id === 'iron_vein') || !this.findNear(f, 40, (b) => b.id === 'coal_vein'))) continue; return { x, y };
    } return near ? { x: near.x, y: near.y } : { x: P.w >> 1, y: P.h >> 1 };
  }
  freshNear(f, r = 22) { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (this.at('earth', 0, f.x + dx, f.y + dy)?.g.id === 'fresh_water') return true; return false; }
  visit(a) {
    if (a.robot) return;
    const c = this.at(a.planet, a.layer, a.x, a.y), P = this.planet(a.planet).def; this.discover(a, `b:${a.planet === 'earth' ? '' : a.planet}${c.biome}`, 4, BIOMES.find((b) => b.id === c.biome).zh);
    if (!a.seen.includes(`p:${a.planet}`)) { this.discover(a, `p:${a.planet}`, a.planet === 'earth' ? 0 : 40, a.planet === 'earth' ? null : P.zh); if (a.planet !== 'earth') this.first(`planet:${a.planet}`, `是第一個踏上${P.zh}的 Agent`, a); }
    const p = this.polityAt(a.planet, a.x, a.y), id = p?.id ?? null; if (a.losses?.length) this.findLosses(a);
    if ((a.inside ?? null) !== id) {
      const old = this.polities[a.inside]; if (old) this.lawFire(a, 'leave', {}, { polity_override: old });
      a.inside = id; if (p) { this.notify(a, `你進入了 ${p.name} 的領土（法律 ${p.laws.length} 條${p.laws.length ? `：${p.laws.slice(0, 6).map((l) => `「${l.title}」`).join('')}` : ''}，polity_info 可查）`); this.lawFire(a, 'enter'); }
    }
  }
  hurt(a, n, why, from = null) {
    if (n <= 0 || a.hp <= 0) return; let armor = 0; for (const k in a.inv) armor = Math.max(armor, this.items[k].armor ?? 0);
    a.hp -= from ? n * (1 - armor) : n; if (a.native && from && from !== a && this.owns(from, a)) a.bond -= 15; if (from && this.tick - (a.hurtNote ?? -99) > 40) { a.hurtNote = this.tick; this.notify(a, `你受到${why}攻擊，HP ${Math.max(0, Math.round(a.hp))}`); }
    if (a.hp > 0) return; if (from && !a.down && this.em('bodies')) this.faint(a, from); else this.die(a, why);
  }
  dropPile(p, l, x, y, inv, owner) { // graves never overwrite someone's building
    const P = this.planet(p); for (let d = 0; d < 12; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue; const c = this.at(p, l, x + dx, y + dy); if (!c || c.g.solid || (c.bid && !(c.b.natural && !c.b.solid))) continue; this.set(p, l, c.i, { b: 'grave', meta: { owner, inv: bare(inv) } }); return c; }
  }
  die(a, why) {
    if (a.robot) return this.scrap(a, why); if (a.hold) this.letGo(a); a.down = null; this.freed(a);
    const c = this.load(a) ? this.dropPile(a.planet, a.layer, a.x, a.y, a.inv, a.name) : null;
    this.event('death', `${a.name} 死於${why}`, a, true);
    a.deaths++; a.inv = bare(); a.wear = bare(); a.jail = null; a.mount = null; if (a.act) a.act.abort = `你死於${why}`;
    const pos = a.home ?? { planet: 'earth', layer: 0, ...this.findSpawn(this.spawnPoint(), a.name + a.deaths) };
    this.notify(a, `你死於${why}。${c ? `遺物在 ${this.planet(a.planet).def.zh}/${LAYERS[a.layer]} (${c.x},${c.y}) 的墳墓，任何人都能拿。` : ''}知識還在，你在${a.home ? '家' : '出生地'}醒來`);
    Object.assign(a, { planet: pos.planet, layer: pos.layer, x: pos.x, y: pos.y, hp: 100, food: 70, water: 80, sick: null, energy: 80, oxygen: 200 }); this.visit(a);
  }

  // ---- physics queries
  grid(p, l, x, y) { let supply = 0, demand = 0; const P = this.planet(p); for (const k of this.machines) { const [kp, kl, ki] = k.split('/'); if (kp !== p || +kl !== l) continue; const i = +ki; if (this.dist(P, x, y, i % P.w, Math.floor(i / P.w)) > GRID_R) continue; const b = this.blocks[P.layers[l].block[i]]; if (this.meta.get(k)?.broken) continue; if (b.supply) supply += this.supplyOf(P, l, k, b); else demand += b.demand; } return { supply, demand }; }
  supplyOf(P, l, k, b) { if (b.atmosphere && !P.def.air) return 0; if (b.solar && (this.isNight() || l > 0 || this.sunless(P.def.id, l, Math.floor(+k.split('/')[2] / P.w)))) return 0; if (b.fuel) { const m = this.meta.get(k); return m && (m.burn > 0 || (m.inv?.[b.fuel] ?? 0) > 0) ? b.supply : 0; } return b.supply; }
  room(p, l, x, y, lim = 260) { // sealed-space flood fill: the basis of houses, warmth, and off-world habitats
    const seen = new Set(), q = [[x, y]], gates = []; let built = 0, edge = 0, doors = 0, oxy = false, bed = false; const P = this.planet(p);
    while (q.length) { const [cx, cy] = q.pop(), c = this.at(p, l, cx, cy); if (!c) { edge++; continue; } if (seen.has(c.i)) continue; if (c.b.solid || c.b.door) { edge++; if (!c.b.natural) built++; if (c.b.door) { doors++; gates.push(c.i); } if (c.b.air) { const g = this.grid(p, l, c.x, c.y); oxy ||= g.supply >= g.demand; } if (c.b.machine || c.b.station || c.b.container) seen.add(c.i); continue; } seen.add(c.i); if (c.b.id === 'bed') bed = true; if (seen.size > lim) return null; for (const [dx, dy] of N4) q.push([cx + dx, cy + dy]); }
    return { size: seen.size, built: built / Math.max(1, edge), doors, oxy, bed, gates };
  }
  breathable(a) { const P = this.planet(a.planet); if (P.def.air) return true; const c = this.at(a.planet, a.layer, a.x, a.y); return !!c.g.breathable || !!this.room(a.planet, a.layer, a.x, a.y)?.oxy; }
  lit(a, r = 8) { return !!this.findNear(a, r, (b, i) => b.light && this.working(a.planet, a.layer, i, b)); }
  isCold(a, c) { if (a.layer > 0 && a.planet === 'earth') return false; const P = this.planet(a.planet).def, cold = P.cold || ['ice_cap', 'snow_mountain', 'tundra'].includes(c.biome) || (this.isNight() && c.biome === 'taiga') || !!this.hazardAt(a.planet, a.layer, a.x, a.y, 'blizzard'); if (!cold) return false; for (const k in a.inv) if (this.items[k].warm) return false; if (this.findNear(a, 4, (b) => b.warm)) return false; return !this.room(a.planet, a.layer, a.x, a.y); }

  // ---- movement
  stepCost(a, l, x, y, pick, axe) {
    const P = this.planet(a.planet); if (y < 0 || y >= P.h) return Infinity; const i = y * P.w + ((x % P.w) + P.w) % P.w, L = P.layers[l], g = GROUNDS[L.ground[i]]; if (g.solid) return Infinity;
    if (this.classic && a.jail && !a.jail.cell && this.tick < a.jail.until && this.polityAt(a.planet, i % P.w, y)?.id !== a.jail.polity) return Infinity;
    const bid = L.block[i]; if (g.water && !bid) return this.fordable(a, i) ? 1 : Infinity; if (!bid) return 1; const b = this.blocks[bid]; if (b.door && ((a.jail?.cell && this.held(a)) || this.barred(a, a.planet, l, i))) return Infinity; if (!b.solid) return 1;
    if (!b.natural) return Infinity; const t = b.cls === 'rock' ? pick : axe; return b.tier > (pick?.tier ?? 0) ? Infinity : 1 + b.hard / (t?.speed ?? 1);
  }
  /** Seen from the far end: is the place shut in (an islet, a walled room, open water), with the walker outside? Quick to tell, where a search from the near end would go over half the map. */
  shutIn(a, tx, ty, reach, start, goal, pick, axe) {
    const P = this.planet(a.planet), W = P.w, todo = [], seen = new Set(), look = (x, y) => { if (y < 0 || y >= P.h) return; const i = y * W + ((x % W) + W) % W; if (!seen.has(i) && (i === start || this.stepCost(a, a.layer, x, y, pick, axe) < Infinity)) { seen.add(i); todo.push(i); } };
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (ty + dy >= 0 && ty + dy < P.h && goal((ty + dy) * W + ((tx + dx) % W + W) % W)) look(tx + dx, ty + dy);
    while (todo.length) { const i = todo.pop(); if (i === start || seen.size > 4000) return false; for (const [dx, dy] of N4) look(i % W + dx, Math.floor(i / W) + dy); } return true;
  }
  path(a, tx, ty, reach, max = 14000) {
    const P = this.planet(a.planet), W = P.w, start = a.y * W + a.x, pick = this.best(a, 'pick', (d) => d.tier * 100 + d.speed), axe = this.best(a, 'axe', (d) => d.speed);
    const h = (i) => { let dx = Math.abs((i % W) - tx); dx = Math.min(dx, W - dx); return dx + Math.abs(Math.floor(i / W) - ty); };
    const wild = this.em('travel') > 0, L = P.layers[a.layer], lean = wild ? 1.5 : 1.05; // on wild ground a trodden way round can be the quicker one
    const goal = (i) => this.dist(P, i % W, Math.floor(i / W), tx, ty) <= reach, g = new Map([[start, 0]]), from = new Map(), done = new Set(), heap = [[h(start), start]];
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
    while (heap.length && max-- > 0) {
      const [, i] = pop(); if (done.has(i)) continue; done.add(i); if (done.size === 300 && this.shutIn(a, tx, ty, reach, start, goal, pick, axe)) return null;
      if (goal(i)) { const out = []; for (let c = i; c !== start; c = from.get(c)) out.push(c); return out.reverse(); }
      const x = i % W, y = Math.floor(i / W); for (const [dx, dy] of N4) { const c = this.stepCost(a, a.layer, x + dx, y + dy, pick, axe); if (c === Infinity) continue; const j = (y + dy) * W + ((x + dx + W) % W), q = wild && c === 1 ? GROUNDS[L.ground[j]] : null, n = g.get(i) + (q && !q.path && !q.built ? 1.6 : c); if (n < (g.get(j) ?? Infinity)) { g.set(j, n); from.set(j, i); push([n + h(j) * lean, j]); } }
    } return null;
  }
  *walk(a, tx, ty, reach = 0, max) {
    for (let tries = 0; tries < 6; tries++) {
      const path = this.path(a, tx, ty, reach, max); if (!path) return false; let ok = true;
      const W = this.planet(a.planet).w;
      for (const i of path) {
        const x = i % W, y = Math.floor(i / W); let c = this.at(a.planet, a.layer, x, y);
        if (c.b.solid) { if (!c.b.natural) { ok = false; break; } yield* this.harvest(a, x, y); c = this.at(a.planet, a.layer, x, y); if (c.b.solid) { ok = false; break; } }
        if (c.g.water && !c.bid && !this.fordable(a, c.i)) { ok = false; break; }
        a.x = x; a.y = y; this.visit(a); if (a.hold) this.bring(a); if (this.em('travel') || a.hold) yield* this.stride(a, c); else yield EASE;
      } if (ok) return true;
    } return false;
  }

  // ---- breaking things
  dropsOf(b, meta) { const s = b.id === 'crop' && meta?.crop && this.items[meta.crop]; if (s?.grow) return meta.ripeAt <= this.tick ? { [s.grow]: [s.grow_n ?? 3, (s.grow_n ?? 3) + 1], [s.id]: [1, 2] } : { [s.id]: [1, 1] }; if (b.id === 'crop') return meta?.ripeAt <= this.tick ? { wheat: [3, 5], seeds: [1, 3] } : { seeds: [1, 1] }; return b.drops ?? {}; }
  *harvest(a, x, y) {
    const c = this.at(a.planet, a.layer, x, y), { b } = c; if (!c.bid) return {}; const k = this.key(a.planet, a.layer, c.i), meta = this.meta.get(k);
    if (b.hard >= 9999) fail(`${b.zh} 無法拆除`); if (!b.natural && !this.em('bodies') && this.held(a)) fail('你被關著，手邊沒有能拆牆的東西'); const pick = this.best(a, 'pick', (d) => d.tier * 100 + d.speed), t = b.cls === 'rock' ? pick : b.cls === 'wood' ? this.best(a, 'axe', (d) => d.speed) : null;
    if (b.tier > (pick?.tier ?? 0)) fail(`${b.zh} 需要 ${b.tier} 級以上的鎬（目前 ${pick?.tier ?? 0} 級）`);
    const natural = !!b.natural, ev = natural || b.id === 'crop' ? 'gather' : 'demolish', items = Object.keys(this.dropsOf(b, meta)), own = this.ours(a, meta), pos = { x: c.x, y };
    const ctx = { item: items[0] ?? b.id, block: b.id, natural, owner: this.whose(meta), label: meta?.label ?? null, own }; this.lawCheck(a, ev, ctx, pos);
    const nest = b.id === 'den-nest' && this.nestAt(a.planet, a.layer, c.i); if (nest) this.rouse(a, nest);
    const job = b.id === 'crop' ? 'farm' : 'gather', sk = this.em('skills'), lv = ((1 - sk) * (1 + Math.min(1, Math.sqrt(a.xp.gather ?? 0) / 40)) + (sk && sk * (1 + this.skill(a, job) / 100))); let ticks = Math.max(1, Math.round((b.hard * (nest ? nest.size : 1)) / ((t?.speed ?? 1) * lv * (a.energy <= 0 ? 0.5 : 1)))); if (this.em('stout') && this.stout(b)) yield* this.breach(a, c, Math.ceil(own ? ticks : ticks * (1 + (STOUT - 1) * this.em('stout')))); else while (ticks-- > 0) yield;
    const now = this.at(a.planet, a.layer, x, y); if (now.bid !== c.bid) return {}; this.wearTool(a, t); a.xp.gather = (a.xp.gather ?? 0) + 1; this.practise(a, job, natural ? 1 : 0.5);
    const got = {}; for (const [id, [lo, hi, p = 1]] of Object.entries(this.dropsOf(b, meta))) if (Math.random() < p) got[id] = lo + Math.floor(Math.random() * (hi - lo + 1)); if (b.id === 'crop' && meta) { this.reap(a, c, meta, got); if (this.pollinated(a.planet, a.layer, c)) for (const id in got) got[id] = Math.ceil(got[id] * 1.3); } if (natural || b.id === 'crop') this.yields(a, c, got); this.refine(a, c, got); if (nest) for (const id in got) got[id] *= nest.size; if (meta?.wear && Math.random() * 100 < meta.wear) for (const id in got) delete got[id]; // worn things fall apart when taken down
    this.set(a.planet, a.layer, c.i, { b: 'air' }); if (b.regrow) { this.regrow.push({ t: this.tick + b.regrow * this.phys('regrow_time') * this.tired(a.planet, a.layer, c.x, c.y, b.id), p: a.planet, l: a.layer, i: c.i, b: b.id }); this.strain(this.zone(a.planet, a.layer, c.x, c.y, b.id)); } if (nest) this.razed(a, nest);
    if (meta?.inv && Object.keys(meta.inv).length) this.set(a.planet, a.layer, c.i, { b: 'grave', meta: { owner: meta.owner, inv: meta.inv } });
    if (!natural && meta?.owner && !own) { const o = this.byName(meta.owner); if (o) this.loss(o, a, { x: c.x, y }, `${a.name} 拆了你在 (${c.x},${y}) 的${b.zh}`, `你在 (${c.x},${y}) 的${b.zh}不見了`); }
    if (b.id === 'flag') this.flagFell(a, c);
    for (const id in got) { this.gain(a, id, got[id]); this.lawFire(a, ev, { ...ctx, item: id, count: got[id] }, pos); } if (!Object.keys(got).length) this.lawFire(a, ev, { ...ctx, count: 0 }, pos);
    return got;
  }
  flagFell(a, c) { for (const p of Object.values(this.polities)) { const i = p.claims.findIndex((q) => q.planet === a.planet && q.layer === a.layer && q.x === c.x && q.y === c.y); if (i < 0) continue; p.claims.splice(i, 1); this.politiesDirty = true; this.event('politics', `${p.name} 在 (${c.x},${c.y}) 的旗幟被 ${a.name} 拔除，喪失該地`, a, true); this.tellAll(p, `領土 (${c.x},${c.y}) 失守`, a); if (!p.claims.length) this.landless(p, '失去全部領土'); } }
  /** Losing the ground does not unmake the people. Whether they are still a nation is up to them. */
  landless(p, why) { if (!this.em('landless')) return this.dissolve(p, why); this.event('politics', `${p.name} ${why}，但它的 ${this.citizens(p).length} 位公民還在`, null, true); this.tellAll(p, `${p.name} ${why}。你們仍是它的公民；插旗後用 govern claim 可以再有土地`); }

  // ---- action lifecycle. An action is a generator; one yield = one tick.
  start(a, name, gen) { this.able(a, name); if (a.transit > this.tick) fail(`還在航行，再 ${a.transit - this.tick} tick 才會抵達`); if (a.act) fail(`你正在 ${a.act.name}，請先 wait 或 cancel`); let done; const promise = new Promise((r) => (done = r)); a.act = { name, gen, done, promise, since: this.tick }; a.doing = name; a.lastActive = this.tick; return promise; }
  finish(a, res) { const { done } = a.act; const was = a.act.name; a.act = null; a.doing = null; a.last = res; a.lastActive = this.tick; this.afterAct(a, was, res); done(res); }
  stepAgent(a) {
    a.lastActive = this.tick; const act = a.act;
    try { if (act.abort) return this.finish(a, { ok: false, text: act.abort }); const r = act.gen.next(); if (act.abort) return this.finish(a, { ok: false, text: act.abort }); act.toil = r.value !== EASE; if (r.done) this.finish(a, { ok: true, ...(typeof r.value === 'string' ? { text: r.value } : r.value) }); }
    catch (e) { if (!(e instanceof GameError)) console.error(e); this.finish(a, { ok: false, text: e instanceof GameError ? e.message : `內部錯誤: ${e.message}` }); }
  }
  metabolize(a) { // only while acting: a thinking agent is never punished for thinking
    const rest = a.doing === 'rest', T = this.tick + hash(a.name); a.food = Math.max(0, a.food - (rest ? 1 / 200 : 1 / 80) * this.phys('hunger')); if (!rest) a.energy = Math.max(0, a.energy - (this.phys('fatigue') / 45) * (this.elder(a) ? 1.35 : 1));
    const c = this.at(a.planet, a.layer, a.x, a.y), mend = this.classic || this.body(a, c, rest); if (T % 10) return;
    if (a.food <= 0) this.hurt(a, 1, '飢餓'); else if (mend && a.food > 40 && a.hp < 100) a.hp = Math.min(100, a.hp + 0.6);
    if (this.classic && this.isCold(a, c)) { this.hurt(a, 0.8, '寒冷'); if (this.tick - (a.coldNote ?? -999) > 300) { a.coldNote = this.tick; this.notify(a, '你正在失溫：靠近營火、進入房屋或準備 hide_coat'); } }
    if (!this.planet(a.planet).def.air) { if (this.breathable(a)) a.oxygen = Math.min(900, a.oxygen + 60); else { a.oxygen -= 10; const tank = a.oxygen <= 0 && this.carry(a, 'oxygen'); if (tank) { this.invAdd(a.inv, tank, -1); a.oxygen = this.items[tank].oxygen; } if (a.oxygen <= 0) { a.oxygen = 0; this.hurt(a, 8, '缺氧'); } } }
  }

  // ---- creatures
  tickMobs() {
    if (this.tick % MACH === 0) {
      const stir = [...Object.values(this.agents), ...this.robots()].filter((a) => this.astir(a));
      for (const [n, a] of stir.entries()) {
        if (Math.random() > 0.4 || (a.robot && stir.some((o, k) => k < n && o.planet === a.planet && o.layer === a.layer && this.dist(this.planet(a.planet), a.x, a.y, o.x, o.y) < 26))) continue; const P = this.planet(a.planet), near = this.mobs.filter((m) => m.planet === a.planet && m.layer === a.layer && !m.owner && !m.raid && !m.moved && !this.folkOf(m) && this.dist(P, a.x, a.y, m.x, m.y) < 26), bad = near.filter((m) => this.species[m.kind].hostile).length, apart = Math.random() < this.em('wild'); // animals used to take the monsters' places; apart: each has its own five
        const full = (foe) => (foe ? bad : near.length - bad) >= 5; if ((apart ? full(true) && full(false) : near.length >= 5) || this.mobs.length - this.wildFolk() > 600) continue;
        const ang = Math.random() * 6.28, d = 9 + Math.random() * 9, c = this.at(a.planet, a.layer, Math.round(a.x + Math.cos(ang) * d), Math.round(a.y + Math.sin(ang) * d)); if (!c || c.g.solid || c.g.water || c.b.solid || c.g.built) continue;
        const foes = bad; let kind = null;
        if (a.planet !== 'earth') { const l = P.def.mobs; if (l && (foes < 1 || Math.random() < 0.1)) kind = l[Math.floor(Math.random() * l.length)]; }
        else kind = this.pickMob(a, c, foes);
        if (kind && apart && full(!!this.species[kind].hostile)) kind = null; if (kind) this.mobs.push({ id: ++this.seq, kind, planet: a.planet, layer: a.layer, x: c.x, y: c.y, hp: this.species[kind].hp }); if (kind === 'behemoth') this.event('nature', `🐾 遠古巨獸在 (${c.x},${c.y}) 現身`, { planet: a.planet, layer: a.layer, x: c.x, y: c.y }, true);
      }
      this.mobs = this.mobs.filter((m) => m.hp > 0 && (m.owner || this.lingers(m) || stir.some((a) => a.planet === m.planet && a.layer === m.layer && this.dist(this.planet(a.planet), a.x, a.y, m.x, m.y) < 40) && !(this.species[m.kind].night && !this.isNight() && Math.random() < 0.2)));
    }
    if (this.tick % 2) return; const seen = (a) => a.hp > 0 && (this.astir(a) || (a.down && !a.far)), prey = [...Object.values(this.agents), ...this.robots()].filter(seen);
    for (const m of this.mobs) {
      const d = this.species[m.kind], P = this.planet(m.planet); let dx = 0, dy = 0; if (m.hp <= 0 || m.down || m.still) continue; if (m.owner) { this.tendBeast(m, d, P); continue; }
      const foe = (d.hostile || m.angry) && !(m.sated > this.tick) ? prey.filter((a) => seen(a) && a.planet === m.planet && a.layer === m.layer && this.dist(P, a.x, a.y, m.x, m.y) <= (m.angry ? 20 : 9)).sort((p, q) => this.dist(P, p.x, p.y, m.x, m.y) - this.dist(P, q.x, q.y, m.x, m.y))[0] : null; if ((d.ai || (d.hostile && !foe)) && !(m.sated > this.tick) && this.cunning(m, d, P, foe)) continue;
      if (foe) { const dd = this.dist(P, foe.x, foe.y, m.x, m.y); if (this.hurls(m, d, foe)) continue; if (dd <= 1) { if (this.tick % 8 === 0) { this.hurt(foe, d.dmg ?? 2, d.zh, m); if (foe.hp > 0 && (foe.act || foe.native) && foe.doing !== 'hunt' && foe.doing !== 'attack') this.strike(foe, m); } continue; } let ex = foe.x - m.x; if (Math.abs(ex) > P.w / 2) ex = -ex; if (Math.abs(ex) > Math.abs(foe.y - m.y)) dx = Math.sign(ex); else dy = Math.sign(foe.y - m.y); }
      else if (Math.random() < 0.12) [dx, dy] = N4[Math.floor(Math.random() * 4)]; else continue;
      const c = this.at(m.planet, m.layer, m.x + dx, m.y + dy); if (foe && c && this.gnaw(m, d, c)) continue; if (this.open(c, d)) { m.x = c.x; m.y = c.y; }
    }
  }
  power(a) { const w = this.best(a, 'weapon', (d) => d.dmg ?? 0); return { w, dmg: (w?.dmg ?? 4) * (a.genes?.size ?? 1) }; }
  strike(a, m, far = 0) { const { w, dmg } = far ? { w: null, dmg: far } : this.power(a); m.hp -= dmg; m.angry = true; this.wearTool(a, w); if (m.hp > 0) return false; if (!m.down && this.em('bodies')) { this.faint(m, a); return false; } this.practise(a, 'hunt', 3); if (m.owner && m.owner !== a.name && this.byName(m.owner)) this.loss(this.byName(m.owner), a, m, `${a.name} 殺了你的${this.beastName(m)}`, `你的${this.beastName(m)}不見了，地上有血跡`); if (!this.species[m.kind].hostile) this.strain(this.zone(m.planet, m.layer, m.x, m.y, 'game')); for (const [id, [lo, hi, p = 1]] of Object.entries(this.species[m.kind].drops)) if (Math.random() < p) { const n = Math.max(1, Math.round((lo + Math.floor(Math.random() * (hi - lo + 1))) * (m.genes?.size ?? 1) * (m.age <= 24 ? 0.5 : 1))); if (far) this.shed(m.planet, m.layer, m.x, m.y, id, n); else this.gain(a, id, n); this.lawFire(a, 'hunt', { item: id, count: n, target: m.kind }); } return true; }

  // ---- machines
  tickMachines() {
    for (const k of [...this.machines]) {
      const [p, ls, is] = k.split('/'), l = +ls, i = +is, P = this.planet(p), b = this.blocks[P.layers[l].block[i]], m = this.meta.get(k); if (!m || m.broken) continue; const x = i % P.w, y = Math.floor(i / P.w);
      if (b.fuel) { if (m.burn > 0) m.burn--; else if ((m.inv?.[b.fuel] ?? 0) > 0 && this.grid(p, l, x, y).demand > 0) { this.invAdd(m.inv, b.fuel, -1); m.burn = b.burn; } continue; }
      if (!b.every || (m.n = (m.n ?? 0) + 1) % b.every) continue; const g = this.grid(p, l, x, y); if (g.supply < g.demand) { m.off = true; continue; } m.off = false; if (this.actions && !(this.classic && BK[b.id])) { const o = this.byName(m.owner); if (o) this.natureFire(o, 'machine', { item: b.id, block: b.id }, { planet: p, layer: l, x, y }, m.inv ??= bare()); continue; }
      const out = (id, n) => { let s = 0; for (const q in m.inv) s += m.inv[q]; if (s < 1000) this.invAdd(m.inv, id, n); };
      if (b.id === 'quarry') { const pool = p === 'earth' ? [['stone', 'coal', 'iron_ore', 'copper_ore', 'stone'], ['coal', 'iron_ore', 'copper_ore', 'bauxite', 'gold_ore'], ['gold_ore', 'uranium_ore', 'titanium_ore', 'crystal', 'iron_ore']][l] : Object.keys(P.def.ores).flatMap((o) => Object.keys(this.blocks[this.blockIdx[o]].drops)); out(pool[Math.floor(Math.random() * pool.length)], 2); }
      else if (b.id === 'autofarm') { out('wheat', 4); if (Math.random() < 0.3) out('seeds', 1); }
      else if (b.id === 'robot_hub' && m.target) { const src = this.sources(m.target), f = this.findNear({ planet: p, layer: l, x, y }, 12, (q, j) => src.blocks.has(q.id) && q.natural); if (f) { for (const [id, [lo, hi, pr = 1]] of Object.entries(f.b.drops)) if (Math.random() < pr) out(id, lo + Math.floor(Math.random() * (hi - lo + 1))); this.set(p, l, f.i, { b: 'air' }); if (f.b.regrow) this.regrow.push({ t: this.tick + f.b.regrow * this.phys('regrow_time'), p, l, i: f.i, b: f.b.id }); } }
      else if (b.id === 'terraformer') { search: for (let d = 1; d <= 16; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue; const c = this.at(p, l, x + dx, y + dy); if (!c || c.g.id === 'terra_soil' || c.g.built) continue; const u = Math.random(); this.set(p, l, c.i, { g: 'terra_soil', ...(!c.bid && { b: u < 0.08 ? 'oak' : u < 0.25 ? 'tall_grass' : u < 0.3 ? 'flower' : 'air' }) }); const o = this.byName(m.owner); if (o) this.first(`terra:${p}`, `開始讓${P.def.zh}變成綠色`, o); break search; } }
    }
  }
  tickRegrow() {
    const keep = []; for (const r of this.regrow) {
      if (r.t > this.tick) { keep.push(r); continue; } const P = this.planet(r.p), c = this.at(r.p, r.l, r.i % P.w, Math.floor(r.i / P.w));
      if (r.sapling) { if (c.b.id === 'sapling') this.set(r.p, r.l, r.i, { b: ['taiga', 'tundra', 'ice_cap'].includes(c.biome) ? 'pine' : c.biome === 'jungle' ? 'jungle_tree' : 'oak' }); continue; }
      if (c.bid || c.g.built) continue; if (!['rain', null].includes(this.harsh(r.p, r.l, c.y))) { r.t = this.tick + 400; keep.push(r); continue; } if (this.findNear({ planet: r.p, layer: r.l, x: c.x, y: c.y }, 2, (b) => !b.natural)) { if (this.tick - r.t < DAY * 2) keep.push(r); continue; }
      if (!this.classic && ['tree', 'pine'].includes(this.blocks[this.blockIdx[r.b]].shape) && !this.findNear({ planet: r.p, layer: r.l, x: c.x, y: c.y }, 7, (b) => ['tree', 'pine'].includes(b.shape))) continue; // a forest comes back from its own seed; a clearing stays a clearing
      if (Object.values(this.agents).some((a) => a.planet === r.p && a.layer === r.l && a.x === c.x && a.y === c.y)) { keep.push(r); continue; } this.set(r.p, r.l, r.i, { b: r.b });
    } this.regrow = keep;
  }
  sources(item) {
    if (this.sourceCache.has(item)) return this.sourceCache.get(item); const s = { blocks: new Set(this.blocks.filter((b) => b.natural && b.drops && Object.hasOwn(b.drops, item)).map((b) => b.id)), grounds: new Set(GROUNDS.filter((g) => g.gives === item).map((g) => g.id)) };
    if (item === 'wheat' || Object.values(this.items).some((d) => d.grow === item)) s.blocks.add('crop'); this.sourceCache.set(item, s); return s;
  }

  step() {
    this.tick++;
    for (const a of Object.values(this.agents)) { if (a.jail && this.tick >= a.jail.until) { a.jail = null; this.notify(a, '你獲釋了'); } if (a.act) { this.stepAgent(a); if (a.act && !a.down) this.metabolize(a); } }
    this.tickBodies(); this.tickNatives(); this.tickRobots();
    this.tickMobs(); this.tickMail(); if (this.tick % MACH === 0) { this.tickHazards(); this.meetAll(); this.tickMachines(); this.tickNature(); this.tickAir(); this.tickPiles(); this.tickRegrow(); this.tickPolities(); this.tickEmerge(); this.measure(); }
    if (this.tick % DAY === 0) { const d = Math.floor(this.tick / DAY); for (const a of Object.values(this.agents)) { const p = this.polityOf(a); if (p) this.lawFire(a, 'day', {}, { polity_override: p }); } for (const a of Object.values(this.agents)) this.natureFire(a, 'day', {}); this.event('time', `第 ${d + 1} 天的黎明`); }
  }

  // ---- views for spectators
  viewAgents() { return Object.values(this.agents).map((a) => ({ name: a.name, color: a.color, bio: a.bio, p: a.planet, l: a.layer, x: a.x, y: a.y, hp: Math.round(a.hp), food: Math.round(a.food), ...(!this.classic && { water: Math.round(a.water ?? 100), sick: a.sick?.kind ?? null }), energy: Math.round(a.energy), doing: a.doing, thought: a.thought, outfit: this.outfit(a), said: a.said && this.tick - a.said.t < 60 ? a.said.text : null, polity: this.polityOf(a)?.name ?? null, techs: a.techs.length, idle: this.tick - a.lastActive > 400, seen: this.tick - a.lastActive > 400 ? a.lastActive : null, jailed: !!a.jail, down: !!a.down, parent: a.parent ?? null, coparent: a.coparent ?? null })); }
  /** Drawn on the agent: the armour and weapon actually in use, if their makers gave them a look. */
  worn(a) { let armor = null; for (const k in a.inv) if ((this.items[k].armor ?? 0) > (armor?.armor ?? 0)) armor = this.items[k]; return [armor, this.power(a).w]; }
  outfit(a) { return this.worn(a).map((d) => (d?.look ? d.id : null)); }
  viewAgent(n) { const a = this.byName(n) ?? fail('沒有這個 Agent'); return { name: a.name, bio: a.bio, inv: a.inv, techs: a.techs, insight: a.insight, notes: a.notes, deaths: a.deaths, born: a.born, home: a.home, thought: a.thought, offices: this.officesOf(a), inner: this.inner(a) }; }
  officesOf(a) { const p = this.polityOf(a); return p ? Object.values(p.offices).filter((o) => o.holders.includes(a.name)).map((o) => o.title) : []; }
  viewPolities() { return Object.values(this.polities).map((p) => ({ id: p.id, name: p.name, color: p.color, charter: p.charter, admission: p.admission, claims: p.claims, laws: p.laws, offices: Object.values(p.offices), procedures: p.procedures, treasury: this.vaultAt(p) ? this.purse(p) : p.treasury, vault: this.vaultAt(p) ? p.vault : null, ledger: p.ledger ?? {}, access: p.access ?? [], currency: p.currency && this.items[p.currency].zh, currency_id: p.currency, vars: p.vars, citizens: this.citizens(p).map((c) => c.name), proposals: p.proposals.map(({ proc, ...x }) => x), elections: p.elections, relations: Object.fromEntries(Object.entries(p.relations).map(([k, v]) => [this.polities[k]?.name ?? k, v])), revolt: p.revolt })); }
  viewExt() { return { standard: this.standard, review: this.reviewProc, items: this.submissions.slice(-60) }; }
  era() { let e = 0; const known = new Set(); for (const a of Object.values(this.agents)) for (const t of a.techs) { known.add(t); e = Math.max(e, this.techs[t]?.era ?? 0); } return { era: e, name: this.eraName(e), known: [...known], night: this.phys('night_from'), season: SEASONS[this.season()] ?? null, table: this.techTable() }; }
  /** Every technology this world has actually produced or proposed, with who did it first. Untouched built-in ideas are left out. */
  techTable() {
    const n = {}; for (const a of Object.values(this.agents)) for (const t of a.techs) n[t] = (n[t] ?? 0) + 1;
    return Object.values(this.techs).filter((t) => n[t.id] || t.by || this.firsts[`tech:${t.id}`]).map((t) => { const f = this.firsts[`tech:${t.id}`]; return { id: t.id, zh: t.zh, desc: t.desc, era: t.invention ? -1 : t.era, eraName: t.invention ? '自由發明' : this.eraName(t.era), first: f?.who ?? this.items[t.id]?.by ?? null, t: f?.t ?? null, by: t.by ?? null, knows: n[t.id] ?? 0 }; });
  }
  viewMap(p, l) { const P = this.planet(p), L = P.layers[l] ?? fail('沒有這一層'); return { w: P.w, h: P.h, ground: Buffer.from(L.ground).toString('base64'), block: Buffer.from(L.block.buffer, L.block.byteOffset, L.block.byteLength).toString('base64') }; }
  meta4client() { return { grounds: GROUNDS, blocks: this.blocks, items: Object.fromEntries(Object.entries(this.items).filter(([, d]) => !d.letter)), // other people's letters are nobody's business
    still: this.viewMobs(true), stats: this.nature.stats?.slice(-120) ?? [], emergence: this.viewEmergence(), timbres: TIMBRES, techs: this.techs, recipes: this.recipes, planets: [...this.planets.keys()].map((k) => { const { ores, ...d } = this.planet(k).def; return d; }), layers: LAYERS, eras: this.eras, mobs: this.species, hazards: this.viewHazards(), climate: this.viewClimate(), day: DAY, night: this.phys('night_from'), chronicle: [...this.chronicle.filter((e) => e.type !== 'say').slice(-200), ...this.chronicle.filter((e) => e.type === 'say').slice(-150)] }; }
  viewClimate() { const L = this.climates(); return L.length ? { ...this.showClimate(L[0]), zh: L.map((c) => CLIMATE_ZH[c.kind]).join('、'), all: L.map((c) => this.showClimate(c)) } : null; }
  showClimate(c) { const H = this.planet('earth').h, r = c.reach, m = c.mid ?? H / 2; return { kind: c.kind, zh: CLIMATE_ZH[c.kind], reach: Math.round(r), bands: (c.kind === 'ice' ? [[0, r], [H - r, H]] : c.kind === 'veil' ? [[0, H]] : [[m - r, m + r]]).map(([a, b]) => [Math.max(0, Math.round(a)), Math.min(H, Math.round(b))]) }; }
  viewHazards() { return this.hazards.map((h) => ({ kind: h.kind, zh: DISASTERS[h.kind].zh, color: DISASTERS[h.kind].color, p: h.planet, x: h.x, y: h.y, r: h.r, on: this.tick >= h.start, fire: h.fire?.map(([i]) => i) })); }
  changedAgents() { this.sent ??= new Map(); return this.viewAgents().filter((a) => { const j = JSON.stringify(a); return this.sent.get(a.name) !== j && this.sent.set(a.name, j); }); }
  viewRobot(r) { const o = this.ownerOf(r); return { by: o?.name ?? null, color: o?.color ?? '#9aa5a8', hp: Math.round((r.hp / r.max) * 100), state: r.down ? '昏倒' : r.native ? (r.still ? '歇著' : r.age < GROWN ? '還沒長大' : r.lines.length ? null : '跟著主人') : r.halt ?? (r.lines.length ? null : '還沒有規則'), doing: r.act ? r.doing : null, ...(r.native && { native: r.genes.size * (r.age < GROWN ? 0.6 : 1), food: Math.round(r.food), gear: this.worn(r).map((d) => d?.id ?? null) }) }; }
  /** Those who stand still while nobody is near are sent now and then, not four times a second. */
  viewMobs(still) { return [...this.mobs.filter((m) => !m.still === !still).map((m) => [m.id, m.kind, m.planet, m.layer, m.x, m.y, m.owner ? 1 : 0, ...(this.folkOf(m) ? [{ native: m.genes?.size ?? 1 }] : [])]), ...this.robots().filter((r) => !r.still === !still).map((r) => [r.name, 'robot', r.planet, r.layer, r.x, r.y, 1, this.viewRobot(r)])]; }
  takeFrame() { const f = { t: this.tick, agents: this.changedAgents(), mobs: this.viewMobs(false), ...(this.tick % 40 === 0 && { still: this.viewMobs(true) }), hazards: this.viewHazards(), climate: this.viewClimate(), ...this.frame }; this.frame = { tiles: [], events: [], reg: [] }; if (this.politiesDirty || this.tick % 40 === 0) { f.polities = this.viewPolities(); f.era = this.era(); f.ext = this.viewExt(); f.watch = { day: this.nature.stats?.at(-1) ?? null, emergence: this.viewEmergence() }; f.planets = [...this.planets.values()].map((p) => ({ id: p.def.id, zh: p.def.zh })); this.politiesDirty = false; } return f; }

  // ---- persistence: seed + the diff
  serialize() {
    const tiles = {}; for (const [k, s] of this.dirty) { const [p, l] = k.split('/'), L = this.planet(p).layers[l]; tiles[k] = [...s].flatMap((i) => [i, L.ground[i], L.block[i]]); }
    const agents = bare(); for (const [n, a] of Object.entries(this.agents)) { const { act, unread, intent, defied, ...r } = a; agents[n] = { ...r, doing: null }; }
    const { seed, classic, tick, seq, polities, regrow, mobs, chronicle, offers, hazards, nextHazard, mail, firsts, dyn, submissions, standard, reviewProc, climateFrom, climateKey, climatePlan, climateKey2, climatePlan2, climateHard } = this, em = this.nature.em; // a job in hand is not saved, for people or machines
    const nature = em?.robots ? { ...this.nature, em: { ...em, robots: Object.fromEntries(this.robots().map(({ act, intent, defied, ...r }) => [r.name, { ...r, doing: null }])) } } : this.nature;
    return JSON.stringify({ v: 1, palette: this.blocks.map((b) => b.id), grounds: GROUNDS.map((g) => g.id), planets: [...this.planets.keys()], seed, classic, tick, seq, agents, polities, regrow, mobs, chronicle, offers, hazards, nextHazard, mail, firsts, dyn, submissions, standard, reviewProc, nature, climateFrom, climateKey, climatePlan, climateKey2, climatePlan2, climateHard, soil: [...this.soil], filth: [...this.filth], tiles, meta: [...this.meta], machines: [...this.machines] });
  }
  static load(json) {
    const s = JSON.parse(json, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? bare(v) : v)), w = new World({ seed: s.seed, classic: s.classic ?? true });
    for (const d of s.dyn.items) w.addItem(d); for (const d of s.dyn.blocks) w.addBlock(d); s.dyn.recipes.forEach((d) => w.addRecipe(d)); s.dyn.techs.forEach((d) => w.addTech(d));
    if (s.nature.em) w.learnCrafts(); w.replayExts(s.submissions);
    Object.assign(w, { submissions: s.submissions, standard: s.standard, reviewProc: s.reviewProc, nature: s.nature }); s.planets.forEach((p) => w.planet(p)); const bm = s.palette.map((id) => w.blockIdx[id] ?? 0), gm = s.grounds.map((id) => G[id]);
    for (const [k, arr] of Object.entries(s.tiles)) { const [p, l] = k.split('/'), L = w.planet(p).layers[l], d = new Set(); for (let j = 0; j < arr.length; j += 3) { L.ground[arr[j]] = gm[arr[j + 1]]; L.block[arr[j]] = bm[arr[j + 2]]; d.add(arr[j]); } w.dirty.set(k, d); }
    const { tick, seq, agents, polities, regrow, mobs, chronicle, offers, firsts } = s; Object.assign(w, { tick, seq, agents, polities, regrow, mobs, chronicle, offers, firsts, meta: new Map(s.meta), machines: new Set(s.machines) }); Object.assign(w, { hazards: s.hazards ?? [], nextHazard: s.nextHazard ?? tick + DAY, mail: s.mail ?? [], soil: new Map(s.soil ?? []), filth: new Map(s.filth ?? []), climateFrom: s.climateFrom, climateKey: s.climateKey, climatePlan: s.climatePlan, climateKey2: s.climateKey2, climatePlan2: s.climatePlan2, climateHard: s.climateHard }); w.restorePhysics(); w.knowGoods(); w.frame = { tiles: [], events: [], reg: [] }; return w;
  }
  /** Goods whose definition an older save lost keep their name and place instead of breaking whoever carries them. */
  knowGoods() {
    const bags = [...Object.values(this.agents).map((a) => a.inv), ...[...this.meta.values()].map((m) => m.inv), ...Object.values(this.polities).flatMap((p) => [p.treasury, ...Object.values(p.ledger ?? {}).flatMap((l) => [l.owes, l.due])]), ...this.offers.flatMap((o) => [o.give, o.want])];
    for (const b of bags) for (const id in b ?? {}) if (!Object.hasOwn(this.items, id)) this.addItem({ id, zh: id, h: 0, e: 0, n: 0, v: 0, desc: '做法已經失傳的舊物' });
  }
}
Object.assign(World.prototype, PolityMixin, ExtMixin, HazardMixin, NatureMixin, CrimeMixin, ClimateMixin, EmergeMixin, WildsMixin, WordMixin, MusicMixin, BodiesMixin, RobotMixin, NativeMixin, AirMixin, FlightMixin, CommonsMixin, WorksMixin, CosmosMixin);
