// The everyday physics that make a civilization necessary: thirst, rot, disease, tired soil, wear, fire that needs fuel, winter.
// Every coefficient is a constant in PHYSICS that agents can retune or switch off (0) with content.physics.
// Bodies are only affected while acting, and food and buildings only age where someone is around: absence is never punished.
import { DAY, GROUNDS } from './data.mjs';
import { hash, G } from './gen.mjs';
import { GameError } from './law.mjs';
import { breakable } from './hazard.mjs';
const fail = (m) => { throw new GameError(m); };
export const BEAT = 300, SOIL = 70, POOR = 15, CELL = 12, SEASONS = ['春', '夏', '秋', '冬'];
const FROZEN = new Set(['ice_cap', 'snow_mountain', 'tundra']), WARM = new Set(['desert', 'savanna', 'jungle', 'ocean']), FUEL = { planks: 150, stick: 60 };
const NO_WEAR = new Set(['sign', 'flag', 'grave', 'loose-pile', 'shaft', 'crop', 'sapling']), ILL = { gut: '腸胃病', fever: '熱病' };
const some = (x) => Math.floor(x) + (Math.random() < x % 1 ? 1 : 0); // 2.3 → 2, sometimes 3

export const NatureMixin = {
  // ---- seasons
  /** 0 spring, 1 summer, 2 autumn, 3 winter; null when the year has no seasons. */
  season() { const y = this.phys('year'); return y > 0 ? Math.floor((((this.tick / DAY) % y) / y) * 4) % 4 : null; },
  seasonText() { const s = this.season(), y = this.phys('year'); if (s === null) return ''; const left = Math.ceil(((s + 1) * y) / 4 - ((this.tick / DAY) % y)); return `${SEASONS[s]}（再 ${left} 天入${SEASONS[(s + 1) % 4]}）`; },
  freezing(biome) { return FROZEN.has(biome) || (this.season() === 3 && !WARM.has(biome)); },
  /** Damage from cold per 10 acting ticks. Fire beats it, a warm coat or a roof only softens it. */
  chill(a, c) {
    if (a.layer > 0 && a.planet === 'earth') return 0; const winter = this.season() === 3 || this.glacial(a.planet), night = this.isNight(), storm = !!this.hazardAt(a.planet, a.layer, a.x, a.y, 'blizzard'), ice = this.harsh(a.planet, a.layer, a.y) === 'ice', deep = ice && this.depth(a.planet, a.layer, a.y) > 15; // that far in, no hearth keeps up
    let v = this.planet(a.planet).def.cold || FROZEN.has(c.biome) ? 1 : c.biome === 'taiga' && (night || winter) ? 1 : winter && !WARM.has(c.biome) ? (night ? 1 : 0.35) : 0; if (ice) v = night ? 4.5 : 3; if (storm) v += 1; if (!v) return 0;
    const roof = !!this.room(a.planet, a.layer, a.x, a.y); if (this.findNear(a, 4, (b, i) => b.warm && this.working(a.planet, a.layer, i, b))) { if (!deep && (ice ? roof && !storm : !storm || roof)) return 0; v *= deep ? 0.7 : 0.4; }
    if (this.carry(a, 'warm')) v *= deep ? 0.6 : 0.25; if (roof) v *= 0.3; return 0.8 * v * this.phys('cold');
  },

  // ---- fresh water: ponds inland. The sea is salt.
  addPonds(P) {
    const L = P.layers[0]; let h = hash(`${this.seed}:ponds`); const rnd = (n) => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 1; return (h >>> 0) % n; };
    for (let gy = 0; gy < P.h; gy += 20) for (let gx = 0; gx < P.w; gx += 20) {
      if (rnd(10) >= 7) continue; const x = gx + rnd(20), y = gy + rnd(20), r = 1 + rnd(3); if (y >= P.h || !GROUNDS[L.ground[y * P.w + x]].soil) continue;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (dx * dx + dy * dy > r * r + 1 || y + dy < 0 || y + dy >= P.h) continue; const i = (y + dy) * P.w + ((x + dx + P.w) % P.w); if (!GROUNDS[L.ground[i]].soil) continue; L.ground[i] = G.fresh_water; L.block[i] = 0; }
    }
  },

  // ---- fire and working order
  working(p, l, i, b) { const m = this.metaAt(p, l, i); return !m?.broken && !(b.fire && !b.natural && this.phys('fuel_use') > 0 && !((m?.until ?? 0) > this.tick)); },
  fuelOf(id) { const d = this.items[id]; return FUEL[id] ?? (d.e > 0 && !d.tool && !d.place ? d.e * 600 : 0); },
  /** New fires start with an hour's worth of tinder. */
  lightUp(m, b) { if (b.fire) m.until = this.tick + Math.round(900 / Math.max(0.01, this.phys('fuel_use'))); return m; },
  stoke(a, i, id, n) { const v = this.fuelOf(id); if (!v) fail(`${id} 燒不起來。可燃的有木頭、木板、木棍、煤，或能量 (e) 大於 0 的材料`); this.need(a, { [id]: n }); this.invAdd(a.inv, id, -n); const m = this.metaAt(a.planet, a.layer, i); m.until = Math.max(m.until ?? 0, this.tick) + Math.round((v * n) / Math.max(0.01, this.phys('fuel_use'))); return m.until - this.tick; },
  /** Working at a fire burns fuel. Takes the cheapest fuel carried when it runs low. */
  tend(a, f, ticks) {
    if (!f.b.fire || this.phys('fuel_use') <= 0) return; const m = this.metaAt(a.planet, a.layer, f.i); if (!m) return; const want = ticks * this.phys('fuel_use');
    while ((m.until ?? 0) - this.tick < want) { const id = Object.keys(a.inv).filter((k) => this.fuelOf(k) && k !== 'monster_core').sort((p, q) => this.fuelOf(p) - this.fuelOf(q))[0] ?? fail(`${f.b.zh}需要燃料。帶木頭、木板、木棍或煤來`); this.stoke(a, f.i, id, 1); } m.until -= Math.round(want);
  },

  // ---- soil
  soilAt(p, l, i) { return this.soil.get(this.key(p, l, i)) ?? this.virgin(p, l, i); },
  setSoil(p, l, i, v) { this.soil.set(this.key(p, l, i), Math.max(0, Math.min(100, v))); },
  growTicks(c, a, base, hardy = 0) { const v = this.phys('soil_wear') > 0 ? this.soilAt(a.planet, a.layer, c.i) : SOIL; return Math.round(base * (v < 40 ? 1.5 : 1) * this.mix(() => (this.season() === 3 && !WARM.has(c.biome) ? 2.5 : 1), () => this.growthAt(a.planet, a.layer, c.x, c.y, hardy))); },
  /** A ripe harvest scales with fertility, then takes from it (or gives back, for crops that feed the land). */
  reap(a, c, meta, got) {
    const w = this.phys('soil_wear'), d = this.items[meta.crop]; if (!w || !(meta.ripeAt <= this.tick)) return; const v = this.soilAt(a.planet, a.layer, c.i), main = d?.grow ?? 'wheat';
    if (got[main]) got[main] = Math.max(1, some(got[main] * Math.max(0.3, Math.min(1.4, v / SOIL)))); this.setSoil(a.planet, a.layer, c.i, v - (d?.soil ?? 22) * w);
    if (v - (d?.soil ?? 22) * w < POOR && this.tick - (a.soilNote ?? -999) > 600) { a.soilNote = this.tick; this.notify(a, `(${c.x},${c.y}) 一帶的地力快耗盡了`); }
  },

  // ---- hygiene and disease
  cell(p, l, x, y) { return `${p}/${l}/${Math.floor(x / CELL)}/${Math.floor(y / CELL)}`; },
  filthAt(a) { return this.filth.get(this.cell(a.planet, a.layer, a.x, a.y)) ?? 0; },
  sicken(a, kind, why) {
    if (a.sick || this.phys('sickness') <= 0) return false; if ((a.immune?.[kind] ?? 0) > this.tick && Math.random() < 0.85) return false;
    a.sick = { kind, left: 1800 }; this.notify(a, `你得了${ILL[kind]}（${why}）`); this.event('life', `${a.name} 得了${ILL[kind]}`, a); return true;
  },
  heal(a) { (a.immune ??= {})[a.sick.kind] = this.tick + DAY * 12; this.notify(a, `你的${ILL[a.sick.kind]}好了`); a.sick = null; },
  waterRisk(a, c) { const f = this.filth.get(this.cell(a.planet, a.layer, c.x, c.y)) ?? 0, bad = this.hazards.some((h) => (h.kind === 'flood' || h.kind === 'drought') && this.tick >= h.start && h.planet === a.planet && this.dist(this.planet(a.planet), c.x, c.y, h.x, h.y) <= h.r); return Math.min(0.6, (0.04 + f * 0.004) * (bad ? 2 : 1) * this.mix(() => 1, () => this.mug(a.planet, a.layer, c.x, c.y)) * this.phys('sickness')); },
  /** Effects of what was swallowed: water, risk of illness, cure. */
  ingest(a, d) {
    if (this.classic) return; a.water = Math.min(100, (a.water ?? 100) + (d.drink ?? 0));
    if (d.risk && Math.random() < d.risk * this.phys('sickness')) this.sicken(a, 'gut', `吃喝了${d.zh}`); if (d.cure && a.sick) { a.sick.left *= 1 - d.cure; if (a.sick.left < 60) this.heal(a); }
  },
  /** Runs inside metabolize, every acting tick. Returns false when the body is too poorly to mend. */
  body(a, c, rest) {
    const s = a.sick; a.water = Math.max(0, (a.water ?? 100) - ((rest ? 0.4 : 1) * (s?.kind === 'gut' ? 2 : 1) * this.mix(() => (this.season() === 1 ? 1.3 : 1) * ({ heat: 2.5, drought: 1.6 }[this.harsh(a.planet, a.layer, a.y)] ?? 1), () => 1 + Math.max(0, this.airAt(a.planet, a.layer, a.x, a.y).t - 22) * 0.05) * this.phys('thirst')) / 60);
    if (s) { s.left -= rest ? 3 : 1; if (s.kind === 'fever' && !rest) a.energy = Math.max(0, a.energy - 1 / 45); if (s.left <= 0) this.heal(a); }
    if ((this.tick + hash(a.name)) % 10) return true; let ok = true;
    if (a.water <= 0) { this.hurt(a, 1, '脫水'); ok = false; } else if (a.water < 20 && this.tick - (a.dryNote ?? -999) > 400) { a.dryNote = this.tick; this.notify(a, '你很渴'); }
    if (a.sick && !rest) { this.hurt(a, 0.35, ILL[a.sick.kind]); ok = false; }
    const air = this.em('air') ? this.exposure(a) : null, hot = this.mix(() => this.swelter(a), () => air.hot); if (hot > 0) { this.hurt(a, hot, '酷熱'); if (hot > 0.3) ok = false; if (this.tick - (a.hotNote ?? -999) > 300) { a.hotNote = this.tick; this.notify(a, '你快中暑了'); } }
    const cold = this.mix(() => this.chill(a, c), () => air.cold); if (cold > 0) { this.hurt(a, cold, '寒冷'); if (cold > 0.3) ok = false; if (this.tick - (a.coldNote ?? -999) > 300) { a.coldNote = this.tick; this.notify(a, '你正在失溫'); } } return ok;
  },

  // ---- the slow clock
  tickNature() {
    if (this.classic || this.tick % BEAT) return; this.tickClimate(); const live = Object.values(this.agents).filter((a) => a.act || this.tick - a.lastActive < BEAT), around = (p, l, x, y) => live.some((a) => a.planet === p && a.layer === l && this.dist(this.planet(p), a.x, a.y, x, y) <= 48);
    const add = (k, v) => this.filth.set(k, (this.filth.get(k) ?? 0) + v);
    for (const a of live) { this.findLosses(a); add(this.cell(a.planet, a.layer, a.x, a.y), 1.2); const n = this.rotIn(a.inv, this.mix(() => 1, () => this.rotRate(a.planet, a.layer, a.x, a.y))); if (n && this.tick - (a.rotNote ?? -9999) >= BEAT * 2) { a.rotNote = this.tick; this.notify(a, `背包裡有 ${n} 份食物壞掉了，變成腐敗物 (rot)`); } }
    this.ageThings(around, add); this.freezePlants(around);
    for (const [k, v] of this.filth) { const n = v * 0.85 - (this.drains?.get(k) ?? 0); if (n > 0.5) this.filth.set(k, n); else this.filth.delete(k); }
    this.spread(live); if (this.tick % DAY === 0) for (const [k, v] of this.soil) { const [p, l, i] = k.split('/'); if (this.blocks[this.planet(p).layers[l].block[i]].id === 'crop') continue; const full = this.virgin(p, +l, +i); if (v < full) this.soil.set(k, Math.min(full, v + 4)); if (this.soil.get(k) === full) this.soil.delete(k); }
  },
  /** Food turns to rot. `f` is how much of the normal rate applies. */
  rotIn(inv, f) { const r = this.phys('spoil') * f; if (!r) return 0; let n = 0; for (const k in inv) { const d = this.items[k], s = Math.min(0.99, (d.spoil ?? (d.food ? 0.15 : 0)) * r); if (!s) continue; const q = Math.min(inv[k], some(inv[k] * (1 - (1 - s) ** (BEAT / DAY)))); if (q) { this.invAdd(inv, k, -q); n += q; } } if (n) this.invAdd(inv, 'rot', n); return n; },
  ageThings(around, add) {
    const rate = this.phys('decay'), old = new Map(), gone = []; this.drains = new Map();
    for (const [k, m] of this.meta) {
      const [p, ls, is] = k.split('/'), l = +ls, i = +is, P = this.planet(p), b = this.blocks[P.layers[l].block[i]], x = i % P.w, y = Math.floor(i / P.w); if (!around(p, l, x, y)) continue;
      if (b.clean && !m.broken) { const c = this.cell(p, l, x, y); this.drains.set(c, (this.drains.get(c) ?? 0) + b.clean); }
      if (m.inv) { const biome = this.at(p, l, x, y).biome; this.rotIn(m.inv, (m.broken ? 1 : 1 - (b.keep ?? 0.3)) * this.mix(() => (this.freezing(biome) && l === 0 ? 0.4 : 1), () => this.rotRate(p, l, x, y))); if (m.inv.rot) add(this.cell(p, l, x, y), Math.min(4, m.inv.rot * 0.1)); }
      if (b.fire && m.until > this.tick && this.harsh(p, l, y) === 'ice') m.until = Math.max(this.tick, m.until - 2 * BEAT); // three times the fuel to keep the ice out
      if (b.fire && !b.natural && m.until > this.tick && this.harsh(p, l, y) === 'rain' && !this.roofed(p, l, x, y)) m.until = Math.max(this.tick, m.until - 4 * BEAT); // rain puts out an open fire
      if (!rate || b.natural || NO_WEAR.has(b.id) || m.broken) continue;
      const days = (b.machine ? 8 : b.station || b.container || b.fire ? 20 : b.cls === 'wood' ? 30 : 30 + b.hard * 2) * (b.durable ?? 1), rough = this.hazardAt(p, l, x, y) ? 5 : this.harsh(p, l, y) === 'rain' && b.cls === 'wood' ? 3 : this.season() === 3 && l === 0 ? 1.3 : 1;
      m.wear = (m.wear ?? 0) + (100 * rate * rough * BEAT) / DAY / days; if (m.wear >= 60 && m.owner) (old.get(m.owner) ?? old.set(m.owner, []).get(m.owner)).push([x, y, b.zh]); if (m.wear >= 100) gone.push([p, l, x, y]);
    }
    for (const [p, l, x, y] of gone) { const c = this.at(p, l, x, y); if (breakable(c.b)) this.smash(p, l, c, '年久失修'); else { const m = this.metaAt(p, l, c.i); m.wear = 100; m.broken = true; const o = this.byName(m.owner ?? ''); if (o) this.notify(o, `你在 (${x},${y}) 的${c.b.zh}壞了，不能用`); } }
    for (const [n, l] of old) { const o = this.byName(n); if (o && this.tick - (o.wearNote ?? -9999) >= DAY) { o.wearNote = this.tick; this.notify(o, `你有 ${l.length} 處建物快壞了，例如 (${l[0][0]},${l[0][1]}) 的${l[0][2]}`); } }
  },
  /** Chance per beat that winter kills a planted thing here. A working heat source beats the cold; a closed room, insulation or a hardy kind only softens it. */
  frostRisk(p, l, c, m) {
    const zone = this.harsh(p, l, c.y); if (zone === 'heat') return Math.min(1, 0.2 * (this.waterBy(p, l, c.x, c.y, 3) ? 0.2 : 1) * this.phys('frost'));
    if (zone === 'drought') return Math.min(1, (this.waterBy(p, l, c.x, c.y, 3) ? 0.02 : 0.15) * this.phys('frost')); if (zone === 'rain') return this.roofed(p, l, c.x, c.y) ? 0 : Math.min(1, 0.08 * this.phys('frost'));
    const dim = zone === 'veil' && !this.findNear({ planet: p, layer: l, x: c.x, y: c.y }, 4, (b, i) => b.light && this.working(p, l, i, b)) ? 0.05 * this.phys('frost') : 0; // too dark to grow
    if (l > 0 || (zone !== 'ice' && ((this.season() !== 3 && !this.glacial(p)) || WARM.has(c.biome))) || !this.planet(p).def.air) return Math.min(1, dim); const at = { planet: p, layer: l, x: c.x, y: c.y }; if (this.findNear(at, 4, (b, i) => b.warm && this.working(p, l, i, b))) return Math.min(1, dim);
    let v = (zone === 'ice' ? 0.7 : FROZEN.has(c.biome) || c.biome === 'taiga' ? 0.3 : this.isNight() ? 0.25 : 0.12) * (this.hazardAt(p, l, c.x, c.y, 'blizzard') ? 2 : 1) * this.phys('frost'); let cover = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const n = this.at(p, l, c.x + dx, c.y + dy); if (n?.b.insulate > cover && !this.metaAt(p, l, n.i)?.broken) cover = n.b.insulate; }
    if (this.room(p, l, c.x, c.y)) v *= 0.3; return Math.min(1, dim + v * (1 - cover) * (1 - (this.items[m.crop]?.hardy ?? 0)));
  },
  roofed(p, l, x, y) { return l > 0 || [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.room(p, l, x + dx, y + dy)); }, // a hearth fills its own tile, so look beside it too
  freezePlants(around) {
    if ((this.season() !== 3 && !this.climate() && !this.em('air')) || !this.phys('frost')) return; const dead = new Map();
    for (const [k, m] of [...this.meta]) {
      const [p, ls, is] = k.split('/'), l = +ls, i = +is, P = this.planet(p), b = this.blocks[P.layers[l].block[i]]; if (b.id !== 'crop' && b.id !== 'sapling') continue; const x = i % P.w, y = Math.floor(i / P.w); if (!around(p, l, x, y)) continue;
      const at = this.at(p, l, x, y), [risk, why] = this.em('air') ? this.wither(p, l, at, m) : [0]; if (Math.random() < this.mix(() => this.frostRisk(p, l, at, m), () => risk)) { this.set(p, l, i, { b: 'air' }); const d = dead.get(m.owner) ?? dead.set(m.owner, { n: 0, x, y, why: risk > 0 ? why : null }).get(m.owner); d.n++; }
    }
    for (const [n, d] of dead) { const o = this.byName(n ?? ''); if (o) this.notify(o, `${d.why ? d.why : this.harsh('earth', 0, d.y) === 'heat' ? '酷熱曬死' : { drought: '乾旱枯死', rain: '積水爛死', veil: '寒冷昏暗害死' }[this.harsh('earth', 0, d.y)] ?? '低溫凍死'}了你種的 ${d.n} 株植物，例如 (${d.x},${d.y})`); }
  },
  spread(live) {
    const s = this.phys('sickness') * (this.season() === 3 ? 1.5 : 1); if (!s) return; const damp = (a) => this.mix(() => (this.harsh(a.planet, a.layer, a.y) === 'rain' ? 2 : 1), () => this.mug(a.planet, a.layer, a.x, a.y)); const ill = live.filter((a) => a.sick?.kind === 'fever');
    for (const a of live) {
      if (a.sick) continue; const P = this.planet(a.planet), o = ill.find((q) => q !== a && q.planet === a.planet && q.layer === a.layer && this.dist(P, a.x, a.y, q.x, q.y) <= 3 && Math.random() < 0.12 * s * damp(a));
      if (o) this.sicken(a, 'fever', `在 ${o.name} 身邊被傳染`); else if (Math.random() < Math.max(0, this.filthAt(a) - 20) * 0.001 * s * damp(a)) this.sicken(a, 'fever', '這一帶人多又髒');
    }
  },

  // ---- what agent-written actions and machines can do to the environment. How, with what, and under what name is theirs to invent.
  envFx(k, a, P, at, n, v, who) {
    if (k === 'drink') { a.water = Math.min(100, (a.water ?? 100) + n(v)); return; } if (k === 'cure') { const o = who(v); if (o?.sick) { o.sick.left *= 1 - Math.min(1, n(v.amount)); if (o.sick.left < 60) this.heal(o); } return; }
    if (k === 'clean') { const c = this.cell(P.planet, P.layer, at.x, at.y); this.filth.set(c, Math.max(0, (this.filth.get(c) ?? 0) - n(v))); return; }
    const r = Math.floor(n(v.radius ?? 0, 12)), q = n(v.amount); for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const c = this.at(P.planet, P.layer, at.x + dx, at.y + dy); if (!c) continue; const m = this.metaAt(P.planet, P.layer, c.i);
      if (k === 'soil') { if (c.g.soil) this.setSoil(P.planet, P.layer, c.i, this.soilAt(P.planet, P.layer, c.i) + q); } else if (k === 'mend') { if (m?.wear && q) { m.wear = Math.max(0, m.wear - q); if (m.wear < 100) delete m.broken; } } else if (k === 'burn' && m && c.b.fire) m.until = Math.max(m.until ?? 0, this.tick) + q;
    }
  },
};
