// The parts of nature that push back: monsters that break in, disasters, and how far a voice carries.
// Only acting agents are ever hurt, so thinking stays free. Agents can retune both through world rules:
// vars.monsters and vars.disasters are multipliers (unset = 1, 0 = none).
import { DAY } from './data.mjs';
const MACH = 20, rnd = (n) => Math.floor(Math.random() * n), pick = (l) => l[rnd(l.length)];
const SOFT = new Set(['crop', 'sapling']), KEEP = new Set(['shaft', 'grave', 'loose-pile', 'flag', 'sign']);
/** Walls, doors and furniture-like solids. Containers, stations and machines survive, so nobody's goods vanish. */
export const breakable = (b) => !b.natural && !b.container && !b.machine && !b.station && !KEEP.has(b.id) && (b.solid || b.door);
const GREEN = (b) => SOFT.has(b.id) || (b.natural && b.cls === 'plant');
const burns = (b) => (b.natural && (b.cls === 'plant' || (b.cls === 'wood' && b.id !== 'cactus'))) || SOFT.has(b.id) || (breakable(b) && b.cls === 'wood');

/** warn: ticks of notice. last: ticks of danger. r: radius. */
export const DISASTERS = {
  storm: { zh: '暴風雨', r: 14, warn: 280, last: 400, color: '#5a7fa8', tip: '躲進房屋，作物可能被吹毀，雷擊會起火' },
  flood: { zh: '洪水', r: 14, warn: 280, last: 400, color: '#2f7fb0', tip: '離開水邊，低處的木造建物和作物會被沖走' },
  quake: { zh: '地震', r: 12, warn: 40, last: 20, color: '#8a6a4a', tip: '離開建築物；越堅固的材料越不容易倒' },
  wildfire: { zh: '山火', r: 16, warn: 60, last: 700, color: '#ff6a2a', tip: '遠離草木與木屋；石材、水和空地能擋火' },
  blizzard: { zh: '寒潮', r: 24, warn: 280, last: 900, color: '#d8ecf8', tip: '生火、進屋或穿 hide_coat' },
  drought: { zh: '乾旱', r: 22, warn: 480, last: 2400, color: '#d8a040', tip: '作物會枯死，水源變少又不乾淨。先存糧存水' },
  meteor: { zh: '隕石', r: 6, warn: 160, last: 20, color: '#ffd070', tip: '立刻離開落點 6 格；落下後會留下礦物' },
  locust: { zh: '蝗災', r: 9, warn: 240, last: 1800, color: '#a8b030', tip: '蝗群會移動，所到之處的作物、草木和露天身上的糧食都會被吃掉' },
  tornado: { zh: '龍捲風', r: 3, warn: 80, last: 600, color: '#8c93a8', tip: '它會到處移動，掃過的房屋和人都會被捲起' },
  hail: { zh: '冰雹', r: 13, warn: 120, last: 260, color: '#b8e0f0', tip: '露天的人和作物會被砸傷' },
};

export const HazardMixin = {
  rate(k) { const v = this.nature.vars[k] ?? this.physics[k]; return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(5, v)) : 1; },
  ageOf(a) { return (this.tick - (a.born ?? this.ownerOf(a)?.born ?? this.tick)) / DAY; },
  indoors(a) { return a.layer > 0 || !!this.room(a.planet, a.layer, a.x, a.y); },
  smash(p, l, c, why) {
    const o = this.byName(this.metaAt(p, l, c.i)?.owner ?? ''); this.set(p, l, c.i, { b: 'air' });
    if (o && this.tick - (o.smashNote ?? -999) > 60) { o.smashNote = this.tick; if (o.planet === p && this.dist(this.planet(p), o.x, o.y, c.x, c.y) <= this.phys('sight')) this.notify(o, `${why}毀了你在 (${c.x},${c.y}) 的${c.b.zh}`); }
  },

  // ---- which creature shows up near an agent. Newcomers meet weaker ones.
  pickMob(a, c, foes) {
    const night = this.isNight(), age = this.ageOf(a), all = Object.entries(this.species).filter(([, d]) => !d.folk), weigh = (l) => { let t = l.reduce((s, [, d]) => s + (d.w ?? 1), 0) * Math.random(); for (const [k, d] of l) if ((t -= d.w ?? 1) <= 0) return k; return null; };
    const dark = !a.layer && night && this.lit({ ...a, x: c.x, y: c.y }), on = (d) => !d.em || Math.random() < this.em(d.em); // light keeps most things off, not the ones that dig, steal or come for the light itself
    const foe = (d) => d.hostile && on(d) && (!dark || ['dig', 'thief', 'light'].includes(d.ai)) && age >= (d.from ?? 0) && (a.layer ? d.layer?.includes(a.layer) : !d.layer && (d.night ? night : d.biomes?.includes(c.biome)) && (!d.night || !d.biomes || d.biomes.includes(c.biome)));
    const p = (a.layer ? 0.3 : night ? 0.35 + Math.min(0.35, age * 0.06) : 0.06) * this.rate('monsters'), pack = Math.min(5, 1 + Math.floor(age / 1.5)); // packs grow the longer someone has lived here
    if (foes < pack && Math.random() < p) { const k = weigh(all.filter(([k, d]) => foe(d) && this.atEase(k, a.planet, a.layer, c.x, c.y))); if (k) return k; }
    const k = a.layer ? null : weigh(all.filter(([k, d]) => !d.hostile && on(d) && d.biomes?.includes(c.biome) && this.atEase(k, a.planet, a.layer, c.x, c.y))); return k && Math.random() < this.gameHere(a, k) ? k : null;
  },
  /** A blocked monster works on the obstacle. Returns true while it is busy. */
  gnaw(m, d, c) {
    if (!d.breaks || !breakable(c.b) || c.b.hard > d.breaks) return false; if (m.at !== c.i) { m.at = c.i; m.dig = 0; }
    if (++m.dig < c.b.hard * 6) return true; m.at = null; this.smash(m.planet, m.layer, c, d.zh); return true;
  },

  // ---- disasters
  hazardAt(p, l, x, y, kind = null) { const P = this.planet(p); return this.hazards.find((h) => h.planet === p && (l === 0 || h.kind === 'quake') && (!kind || h.kind === kind) && this.tick >= h.start && this.dist(P, x, y, h.x, h.y) <= h.r) ?? null; },
  hazardText(a) { const P = this.planet(a.planet); return this.hazards.filter((h) => h.planet === a.planet && this.dist(P, a.x, a.y, h.x, h.y) <= h.r + 15).map((h) => { const d = DISASTERS[h.kind]; return `${d.zh} 中心(${h.x},${h.y}) 半徑${h.r}${this.tick < h.start ? `，${h.start - this.tick} tick 後來襲` : `，還有 ${Math.max(0, h.end - this.tick)} tick`}。${d.tip}`; }).join('；'); },
  startHazard(kind, planet, x, y, warn = DISASTERS[kind].warn) {
    const d = DISASTERS[kind], P = this.planet(planet), h = { id: ++this.seq, kind, planet, x: ((x % P.w) + P.w) % P.w, y: Math.max(0, Math.min(P.h - 1, y)), r: d.r, start: this.tick + warn, end: this.tick + warn + d.last }; this.hazards.push(h);
    this.event('nature', `⚠ ${d.zh}即將襲擊 ${P.def.zh} (${h.x},${h.y}) 一帶`, { planet, layer: 0, x: h.x, y: h.y }, true);
    for (const a of this.inHazard(h, 10)) this.notify(a, `⚠ ${d.zh}將在 ${warn} tick 後襲擊 (${h.x},${h.y}) 半徑 ${h.r} 格。${d.tip}`); return h;
  },
  inHazard(h, more = 0) { const P = this.planet(h.planet); return Object.values(this.agents).filter((a) => a.planet === h.planet && this.dist(P, a.x, a.y, h.x, h.y) <= h.r + more); },
  *tilesOf(h) { for (let dy = -h.r; dy <= h.r; dy++) for (let dx = -h.r; dx <= h.r; dx++) { const c = this.at(h.planet, 0, h.x + dx, h.y + dy); if (c) yield c; } },
  /** One tick of the hazard clock (every 20 world ticks). */
  tickHazards() {
    if (this.tick >= this.nextHazard) {
      const rate = this.rate('disasters'); this.nextHazard = this.tick + Math.round((DAY * (0.7 + Math.random())) / Math.max(0.2, rate) / (this.climate() ? 2 : 1) / (this.climateHard ? 2.5 : 1));
      const who = Object.values(this.agents).filter((a) => a.act && this.ageOf(a) >= 1); if (rate > 0 && who.length && this.hazards.length < (this.climateHard ? 10 : 4)) {
        const a = pick(who), P = this.planet(a.planet), x = a.x + rnd(25) - 12, y = Math.max(4, Math.min(P.h - 5, a.y + rnd(25) - 12)), here = { planet: a.planet, layer: 0, x: ((x % P.w) + P.w) % P.w, y }, kinds = ['quake', 'meteor'];
        if (P.def.air) { kinds.push('storm', 'storm', 'blizzard'); if (!this.classic) { kinds.push('hail', 'tornado'); if (!this.tooCold(here) && [...this.tilesOf({ ...here, r: 8 })].filter((c) => GREEN(c.b)).length > 8) kinds.push('locust', 'locust', ...(this.climateHard || ['heat', 'drought'].includes(this.harsh(a.planet, 0, y)) ? ['locust', 'locust', 'locust'] : [])); } if (this.findNear(here, 6, burns)) kinds.push('wildfire', 'wildfire'); if ([...this.tilesOf({ planet: a.planet, x, y, r: 8 })].some((c) => c.g.water)) kinds.push('flood', 'flood'); if (!this.classic) { const s = this.season(); kinds.push(...(s === 0 ? ['storm', 'flood'].filter((k) => kinds.includes(k)) : s === 1 ? ['drought', 'drought', 'drought', ...(kinds.includes('wildfire') ? ['wildfire'] : [])] : s === 2 ? ['drought', 'storm'] : s === 3 ? ['blizzard', 'blizzard', 'blizzard', 'blizzard'] : ['drought'])); const z = this.harsh(a.planet, 0, y); if (z) kinds.push(...(z === 'rain' ? ['storm', 'storm', 'storm', 'storm', ...(kinds.includes('flood') ? Array(6).fill('flood') : [])] : Array(z === 'veil' ? 3 : 8).fill(z === 'ice' || z === 'veil' ? 'blizzard' : 'drought')), ...(['heat', 'drought'].includes(z) && kinds.includes('wildfire') ? ['wildfire', 'wildfire', 'wildfire'] : [])); } }
        this.startHazard(pick(this.likely(kinds, a.planet, x, y)), a.planet, x, y);
      }
    }
    for (const h of this.hazards) if (this.tick >= h.start) this.runHazard(h);
    const over = this.hazards.filter((h) => this.tick >= h.end); if (over.length) { this.hazards = this.hazards.filter((h) => this.tick < h.end); for (const h of over) if (DISASTERS[h.kind].last > 20) this.event('nature', `${DISASTERS[h.kind].zh}平息了`, { planet: h.planet, layer: 0, x: h.x, y: h.y }); }
  },
  runHazard(h) {
    const d = DISASTERS[h.kind], fresh = !h.on, p = h.planet, P = this.planet(p), hit = this.inHazard(h).filter((a) => a.act), out = () => hit.filter((a) => !this.indoors(a)), hv = this.phys('havoc'); h.on = true;
    if (fresh) this.event('nature', `${h.force > 1 ? '強烈' : ''}${d.zh}襲擊 ${P.def.zh} (${h.x},${h.y}) 一帶`, { planet: p, layer: 0, x: h.x, y: h.y }, true);
    if (h.kind === 'storm') {
      for (const a of out()) { this.hurt(a, 1, d.zh); a.energy = Math.max(0, a.energy - 1); }
      const c = this.at(p, 0, h.x + rnd(2 * h.r + 1) - h.r, h.y + rnd(2 * h.r + 1) - h.r); if (c && burns(c.b) && Math.random() < 0.15) this.ignite(h, c); for (const q of this.tilesOf(h)) if (!this.classic && breakable(q.b) && q.b.cls === 'wood' && Math.random() < 0.0015 * hv) this.smash(p, 0, q, d.zh); else if (q.b.id === 'crop' && Math.random() < 0.02 * hv) this.set(p, 0, q.i, { b: 'air' }); this.burn(h);
    } else if (h.kind === 'flood') {
      if (fresh && !this.classic) this.flow(h, hv); else if (fresh) { h.wet = []; for (const c of this.tilesOf(h)) if (!c.g.water && !c.g.solid && [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([x, y]) => this.at(p, 0, c.x + x, c.y + y)?.g.water)) h.wet.push(c.i); }
      const wet = new Set(h.wet); for (const a of hit) if (a.layer === 0 && wet.has(a.y * P.w + a.x)) this.hurt(a, 2, d.zh);
      for (const i of h.wet) { const c = this.at(p, 0, i % P.w, Math.floor(i / P.w)); if (SOFT.has(c.b.id) ? Math.random() < 0.15 * hv : breakable(c.b) && c.b.cls === 'wood' && Math.random() < 0.012 * hv) this.smash(p, 0, c, d.zh); }
    } else if (h.kind === 'quake') {
      if (!fresh) return; for (const l of P.layers.keys()) for (let dy = -h.r; dy <= h.r; dy++) for (let dx = -h.r; dx <= h.r; dx++) { const c = this.at(p, l, h.x + dx, h.y + dy); if (c && breakable(c.b) && Math.random() < (1.6 * hv * (h.force ?? 1)) / c.b.hard) this.smash(p, l, c, d.zh); }
      for (const a of hit) this.hurt(a, (a.layer || this.indoors(a) ? 15 : 5) * (h.force ?? 1), d.zh); // force: how many times an ordinary quake
    } else if (h.kind === 'wildfire') {
      if (fresh) { const f = this.findNear({ planet: p, layer: 0, x: h.x, y: h.y }, 10, burns); if (f) this.ignite(h, f); } this.burn(h); if (!h.fire?.length) h.end = this.tick;
    } else if (h.kind === 'locust') this.swarm(h, hv, out()); else if (h.kind === 'tornado') this.twist(h, hv, hit); else if (h.kind === 'hail') {
      for (const a of out()) this.hurt(a, 2.5, d.zh); for (const c of this.tilesOf(h)) if (SOFT.has(c.b.id) && Math.random() < 0.08 * hv && !this.room(p, 0, c.x, c.y)) this.smash(p, 0, c, d.zh);
    } else if (h.kind === 'blizzard') { for (const c of this.tilesOf(h)) if (c.b.id === 'crop' && Math.random() < 0.006 * hv) this.set(p, 0, c.i, { b: 'air' }); } else if (h.kind === 'drought') { for (const c of this.tilesOf(h)) if (c.b.id === 'crop' && Math.random() < 0.003 * hv) this.smash(p, 0, c, d.zh); } // the cold itself is in isCold
    else if (h.kind === 'meteor') {
      if (!fresh) return; for (const a of hit) if (a.layer === 0) this.hurt(a, this.dist(P, a.x, a.y, h.x, h.y) <= 2 ? 60 : 15, d.zh);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const c = this.at(p, 0, h.x + dx, h.y + dy); if (!c || c.g.water || c.g.solid) continue; if (c.bid && (breakable(c.b) || SOFT.has(c.b.id))) this.smash(p, 0, c, d.zh); else if (c.b.natural) this.set(p, 0, c.i, { b: 'air' });
        const now = this.at(p, 0, c.x, c.y); if (!now.bid && !now.g.built && Math.random() < 0.35 && !Object.values(this.agents).some((a) => a.planet === p && a.layer === 0 && a.x === c.x && a.y === c.y)) this.set(p, 0, c.i, { b: pick(['iron_vein', 'iron_vein', 'gold_vein', 'crystal_cluster', 'titanium_vein']) });
      }
    }
  },
  tooCold(at) { const b = this.at(at.planet, 0, at.x, at.y).biome; return ['ice_cap', 'snow_mountain', 'tundra'].includes(b) || this.harsh(at.planet, 0, at.y) === 'ice' || ((this.season() === 3 || this.glacial(at.planet)) && !['desert', 'savanna', 'jungle'].includes(b)); },
  roam(h, step) { const P = this.planet(h.planet); h.x = (Math.round(h.x + h.dx * step) + P.w) % P.w; h.y = Math.round(h.y + h.dy * step); if (h.y < 4 || h.y > P.h - 5) { h.y = Math.max(4, Math.min(P.h - 5, h.y)); h.dy = -h.dy; } for (const a of this.inHazard(h, 12)) if (!(h.told ??= []).includes(a.name)) { h.told.push(a.name); this.notify(a, `⚠ ${DISASTERS[h.kind].zh}逼近，中心在 (${h.x},${h.y})`); } },
  /** Locusts strip an area bare, grow on it, and fly on towards whatever is green. Cold ends them, smoke keeps most away, a closed room keeps them out. */
  swarm(h, hv, open) {
    const p = h.planet, P = this.planet(p), zh = '蝗蟲'; if (this.tooCold(h)) { h.end = this.tick; return; } let ate = 0;
    for (const c of [...this.tilesOf(h)]) {
      if (!GREEN(c.b) || Math.random() > (SOFT.has(c.b.id) ? 0.1 : 0.05) * hv) continue; if (SOFT.has(c.b.id) && (this.room(p, 0, c.x, c.y) || (Math.random() < 0.8 && this.findNear({ planet: p, layer: 0, x: c.x, y: c.y }, 4, (b, i) => b.fire && this.working(p, 0, i, b))))) continue; ate++;
      if (c.b.natural) { this.set(p, 0, c.i, { b: 'air' }); if (c.b.regrow) this.regrow.push({ t: this.tick + c.b.regrow * this.phys('regrow_time'), p, l: 0, i: c.i, b: c.b.id }); } else this.smash(p, 0, c, zh);
    }
    for (const a of open) { let n = 0; for (const k in a.inv) if (this.items[k].food && Math.random() < 0.05) { const q = Math.ceil(a.inv[k] * 0.1); this.invAdd(a.inv, k, -q); n += q; } if (n) this.notify(a, `蝗蟲啃掉了你身上的 ${n} 份食物`); }
    h.eaten = (h.eaten ?? 0) + ate; h.r = Math.min(16, 9 + Math.floor(h.eaten / 60)); if (ate) h.end = Math.min(h.end + 6 * ate, h.start + DAY * 3);
    if (h.dx === undefined || (this.tick / MACH) % 8 < 1) { let best = -1; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) { let n = Math.random() * 6; for (const c of this.tilesOf({ planet: p, r: 6, x: Math.round(h.x + dx * (h.r + 4)), y: Math.round(h.y + dy * (h.r + 4)) })) if (GREEN(c.b)) n += SOFT.has(c.b.id) ? 4 : 1; if (n > best) { best = n; h.dx = dx; h.dy = dy; } } }
    if ((this.tick / MACH) % 2 < 1) this.roam(h, 1.5);
  },
  twist(h, hv, hit) {
    const p = h.planet; for (const c of [...this.tilesOf(h)]) if (breakable(c.b) || SOFT.has(c.b.id)) { if (Math.random() < Math.min(0.7, (3 * hv) / (c.b.hard || 3))) this.smash(p, 0, c, '龍捲風'); } else if (c.b.natural && ['wood', 'plant'].includes(c.b.cls) && Math.random() < 0.1) { this.set(p, 0, c.i, { b: 'air' }); if (c.b.regrow) this.regrow.push({ t: this.tick + c.b.regrow * this.phys('regrow_time'), p, l: 0, i: c.i, b: c.b.id }); }
    for (const a of hit) if (a.layer === 0) this.hurt(a, this.indoors(a) ? 4 : 9, '龍捲風'); if (h.dx === undefined || Math.random() < 0.15) { const t = Math.random() * 2 * Math.PI; h.dx = Math.cos(t); h.dy = Math.sin(t); } this.roam(h, 2);
  },
  /** Water spreads four tiles inland, around anything solid: walls in its way are a levee. Stores it reaches are spoiled and fires go out. */
  flow(h, hv) {
    const p = h.planet, seen = new Set(); let edge = []; h.wet = []; for (const c of this.tilesOf(h)) if (c.g.water) { seen.add(c.i); edge.push(c); }
    for (let n = 0; n < 4; n++) { const next = []; for (const c of edge) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = this.at(p, 0, c.x + dx, c.y + dy); if (!q || seen.has(q.i) || q.g.water || q.g.solid) continue; seen.add(q.i); if (q.b.solid && (q.b.natural || q.b.cls === 'rock')) continue; h.wet.push(q.i); next.push(q); } edge = next; }
    const P = this.planet(p); for (const i of h.wet) { const m = this.metaAt(p, 0, i); if (!m) continue; if (m.until) m.until = 0; if (m.inv) { let n = 0; for (const k in m.inv) if (this.items[k].food) { const q = Math.floor(m.inv[k] * Math.min(1, 0.3 * hv)); if (q) { this.invAdd(m.inv, k, -q); n += q; } } if (n) { this.invAdd(m.inv, 'rot', n); const o = this.byName(m.owner ?? ''); if (o) this.notify(o, `洪水泡壞了你在 (${i % P.w},${Math.floor(i / P.w)}) 存的 ${n} 份食物`); } } }
  },
  ignite(h, c) { (h.fire ??= []).push([c.i, 3]); },
  burn(h) { // each burning tile lasts a few beats, then is gone; natural growth returns in time
    if (!h.fire?.length) return; const p = h.planet, P = this.planet(p), lit = new Set(h.fire.map(([i]) => i)), next = [];
    for (const [i, left] of h.fire) {
      const c = this.at(p, 0, i % P.w, Math.floor(i / P.w)); if (!burns(c.b)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const n = this.at(p, 0, c.x + dx, c.y + dy); if (n && !lit.has(n.i) && burns(n.b) && this.dist(P, n.x, n.y, h.x, h.y) <= h.r && Math.random() < 0.05) { lit.add(n.i); next.push([n.i, 3]); } }
      for (const a of Object.values(this.agents)) if (a.act && a.planet === p && a.layer === 0 && this.dist(P, a.x, a.y, c.x, c.y) <= 1) this.hurt(a, 2, '火焰');
      if (left > 1) next.push([i, left - 1]); else if (c.b.natural) { this.set(p, 0, i, { b: 'air' }); if (c.b.regrow) this.regrow.push({ t: this.tick + c.b.regrow * this.phys('regrow_time'), p, l: 0, i, b: c.b.id }); } else this.smash(p, 0, c, '火焰');
    } h.fire = next;
  },

  // ---- information travels like everything else: a voice is short, further takes equipment, planets take time
  /** The best communicator an agent can use right now: carried, or a powered one within 6 tiles. */
  gear(a) {
    let range = 0, space = false; const use = (d) => { range = Math.max(range, d.signal ?? 0); space ||= !!d.space; };
    for (const k in a.inv) if (this.items[k].signal) use(this.items[k]);
    const P = this.planet(a.planet); for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const c = this.at(a.planet, a.layer, a.x + dx, a.y + dy); if (!c?.b.signal) continue; const g = c.b.demand ? this.grid(a.planet, a.layer, c.x, c.y) : null; if (!g || g.supply >= g.demand + c.b.demand) use(c.b); } return { range, space };
  },
  /** Ticks for a message from a to o, or null when it cannot get there. */
  delay(a, o, ga = this.gear(a)) {
    if (a.planet === o.planet) { const d = this.dist(this.planet(a.planet), a.x, a.y, o.x, o.y); if (a.layer === o.layer && d <= this.phys('voice')) return 0; return d <= ga.range && this.gear(o).range > 0 ? 0 : null; }
    return ga.space && this.gear(o).range > 0 ? this.em('cosmos') ? this.lightTicks(a.planet, o.planet) : (this.planet(a.planet).def.exo || this.planet(o.planet).def.exo ? DAY : 240) : null;
  },
  send(o, text, ticks = 0) { if (ticks > 0) this.mail.push({ t: this.tick + ticks, to: o.name, text }); else this.notify(o, text); },
  /** Official word: instant within reach, otherwise by courier at walking pace. */
  courier(from, o, text) { const d = this.delay(from, o); if (d === null && this.em('post')) return this.leaveWord(o, text, { by: from.name }); this.send(o, d ? `（延遲送達）${text}` : d === 0 ? text : `（信使送來）${text}`, d ?? (from.planet === o.planet ? this.dist(this.planet(o.planet), from.x, from.y, o.x, o.y) * 3 : DAY)); },
  tickMail() { if (!this.mail.length) return; const due = this.mail.filter((m) => m.t <= this.tick); if (!due.length) return; this.mail = this.mail.filter((m) => m.t > this.tick); for (const m of due) { const o = this.byName(m.to); if (o) this.notify(o, m.text); } },
  /** Everyone close enough to see it remembers it; nobody else hears about it by magic. */
  witness(e) { if (e.x === undefined) return; const P = this.planet(e.planet); for (const o of Object.values(this.agents)) if (o.name === e.who || (o.planet === e.planet && (o.layer === e.layer || e.type === 'nature') && this.dist(P, o.x, o.y, e.x, e.y) <= (e.type === 'say' ? this.phys('voice') : this.phys('sight')))) { (o.heard ??= []).push({ t: e.t, text: e.text, ...(e.big && { big: true }) }); if (o.heard.length > 80) o.heard.shift(); } },
  meetAll() { for (const a of Object.values(this.agents)) if (a.act) for (const o of this.others(a, this.phys('voice'))) { a.met ??= Object.create(null); a.met[o.name] = { t: this.tick, planet: o.planet, x: o.x, y: o.y }; } },
  knowsPolity(a, p) { return a.polity === p.id || p.claims.some((c) => c.planet === a.planet && this.dist(this.planet(a.planet), a.x, a.y, c.x, c.y) <= 60) || this.citizens(p).some((c) => a.met?.[c.name]); },
};
