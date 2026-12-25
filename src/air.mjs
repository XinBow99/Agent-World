// Every tile has a temperature and a humidity at every moment. People, beasts, machines, crops, food, ponds and ore-bearing ground
// all answer to the same two numbers, so what a place is good for follows from where it lies, not from its name.
// Generation always computed both to choose a biome; now they are kept. Nothing is saved: the same seed gives the same air.
import { DAY, GROUNDS } from './data.mjs';
import { hash } from './gen.mjs';
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** Degrees each kind is at ease in. Kinds not listed do not care, and those made by agents may say (feels). */
export const PERSON = [5, 33], MACHINE = [-30, 50], FEELS = { deer: [-14, 32], sheep: [-10, 29], boar: [-3, 36], lizard: [9, 50], wolf: [-28, 32], bear: [-26, 30], 'wild-horse': [-16, 36], 'pilfer-rat': [-12, 38], bog_horror: [4, 44], ice_lurker: [-200, 4] };
const COAT = 18, HARM = 0.06, FERTILE = 70;

export const AirMixin = {
  /** Fades from how a rule used to work to how it works now. */
  mix(old, now) { const s = this.em('air'); return (s < 1 ? (1 - s) * old() : 0) + (s > 0 ? s * now() : 0); },

  // ---- the open air. t: degrees now, mean: leaving out day and night, w: humidity 0–1
  airAt(p, l, x, y) {
    const P = this.planet(p), i = y * P.w + (((x % P.w) + P.w) % P.w), slot = Math.floor(this.tick / 20); if (this.airSlot !== slot) { this.airSlot = slot; this.airMemo = new Map(); }
    const k = `${p}/${l}/${i}`, was = this.airMemo.get(k); if (was) return was; const T0 = P.temp[i]; let mean, w = P.wet[i], swing = 0;
    if (l > 0) { mean = p === 'earth' ? (l === 1 ? 11 + (T0 - 15) * 0.15 : 26) : T0; if (p === 'earth') w = l === 1 ? 0.55 : 0.3; } // the ground evens everything out, and the deep is warm
    else {
      const lat = Math.abs(y / P.h - 0.5) * 2, year = this.phys('year'); mean = T0; if (year > 0 && P.def.air) { const s = Math.cos(6.2832 * (((this.tick / DAY) % year) / year - 0.375)); mean += s * (4 + 17 * lat); w -= s * 0.07; }
      const d = this.depth(p, l, y), kind = this.harsh(p, l, y);
      if (kind === 'ice') mean -= 12 + Math.min(35, d); else if (kind === 'heat') mean += 6 + 0.5 * Math.min(20, d); else if (kind === 'drought') { mean += 3; w -= 0.4; } else if (kind === 'rain') { mean -= 3; w += 0.4; } else if (kind === 'veil') mean -= 10; else if (this.glacial(p)) mean -= 8 * lat;
      if (this.hazardAt(p, l, x, y, 'blizzard')) mean -= 12; if (this.hazardAt(p, l, x, y, 'drought')) w -= 0.3; if (this.hazardAt(p, l, x, y, 'storm')) w += 0.3;
      if (P.def.air) swing = this.isNight() ? -4 - 6 * (1 - clamp(w)) : 4 * (1 - clamp(w)); /* dry air holds no warmth */ else if (P.def.swing) swing = this.isNight() ? -P.def.swing : P.def.swing;
    }
    const v = { t: mean + swing, mean, w: clamp(w) }; this.airMemo.set(k, v); return v;
  },
  /** Walls, a fire and water nearby, as felt at one spot. */
  sheltered(at, t, w = 0.5) {
    const roof = this.room(at.planet, at.layer, at.x, at.y); if (roof) t += (17 - t) * 0.4;
    if (t < 24 && this.findNear(at, 4, (b, i) => b.warm && this.working(at.planet, at.layer, i, b))) t += Math.min(24 - t, roof ? 24 : this.hazardAt(at.planet, at.layer, at.x, at.y, 'blizzard') ? 8 : 14);
    if (t > 26) { t += (w - 0.5) * 6; if (this.waterBy(at.planet, at.layer, at.x, at.y, 2)) t -= 5; } return t; // sweat does not dry in damp air
  },
  feelsOf(c) {
    if (c.kind) return this.species[c.kind].feels ?? FEELS[c.kind] ?? null; const base = c.robot && !c.native ? MACHINE : PERSON; let [lo, hi] = base;
    for (const k in c.inv) { const d = this.items[k]; if (d.suit) return [lo - 200, hi + 100]; if (d.warm) lo = Math.min(lo, base[0] - COAT); } return [lo, hi];
  },
  /** Harm per 10 ticks to any creature here, from being too cold or too hot. */
  exposure(c) {
    const f = this.feelsOf(c), a = this.airAt(c.planet, c.layer, c.x, c.y); if (!f || (a.t >= f[0] && a.t <= f[1] - 3)) return { cold: 0, hot: 0 };
    const t = this.sheltered(c, a.t, a.w), k = HARM * this.phys('cold'); return { cold: Math.max(0, f[0] - t) * k, hot: Math.max(0, t - f[1]) * k };
  },
  /** Beasts and machines, every 100 ticks. Wild ones simply move on; those that are kept, or cannot walk, bear it. */
  tickAir() {
    const s = this.em('air'); if (!s) return; const n = this.tick / 20;
    for (const m of this.mobs) {
      if ((n + m.id) % 5 || m.hp <= 0) continue; const kept = m.owner || m.moved || m.down; if (kept && !this.near40(m)) continue; const { cold, hot } = this.exposure(m), v = (cold + hot) * 10 * s; if (!v) continue;
      if (!kept) { if (!m.raid && Math.random() < 0.3) m.hp = 0; continue; } m.hp -= v; const o = this.byName(m.owner ?? ''); if (m.hp <= 0) this.beastGone(m, cold ? '凍死了' : '熱死了'); else if (o && this.tick - (o.airNote ?? -9999) > DAY / 2) { o.airNote = this.tick; this.notify(o, `你的${this.beastName(m)}${cold ? '冷得發抖' : '熱得喘不過氣'}，在 (${m.x},${m.y})`); }
    }
    if (n % 5 === 0) for (const r of this.robots()) { if (r.still) continue; const { cold, hot } = this.exposure(r); if (cold + hot) this.hurt(r, (cold + hot) * 10 * s, cold ? '低溫' : '高溫'); }
  },
  /** Would this kind choose to be here now? */
  atEase(kind, p, l, x, y) { const f = this.em('air') ? this.feelsOf({ kind }) : null; if (!f) return true; const { t } = this.airAt(p, l, x, y); return t >= f[0] && t <= f[1]; },

  // ---- what grows, and what kills it
  /** How many times longer growth takes than in mild, moist air. */
  growth(t, w, hardy = 0) { return Math.min(4, (1 + Math.max(0, 13 - 12 * hardy - t) * 0.11 + Math.max(0, t - 30) * 0.1 + Math.max(0, 0.35 - w) * 4 + Math.max(0, w - 0.9) * 2) * (t > 19 && w > 0.5 ? 0.85 : 1)); },
  growthAt(p, l, x, y, hardy) { const a = this.airAt(p, l, x, y); return this.growth(this.sheltered({ planet: p, layer: l, x, y }, a.mean), a.w + (this.waterBy(p, l, x, y, 3) ? 0.25 : 0), hardy); },
  /** Chance per beat that a planted thing dies here, and of what. */
  wither(p, l, c, m) {
    if (!this.planet(p).def.air) return [0, '']; const a = this.airAt(p, l, c.x, c.y), at = { planet: p, layer: l, x: c.x, y: c.y }, water = this.waterBy(p, l, c.x, c.y, 3); let t = this.sheltered(at, a.t), cover = 0;
    if (t < 8) { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const n = this.at(p, l, c.x + dx, c.y + dy); if (n?.b.insulate > cover && !this.metaAt(p, l, n.i)?.broken) cover = n.b.insulate; } t += cover * 12; }
    const dim = this.harsh(p, l, c.y) === 'veil' && !this.findNear(at, 4, (b, i) => b.light && this.working(p, l, i, b)) ? 0.05 : 0;
    const L = [[(1 - 14 * (this.items[m.crop]?.hardy ?? 0) - t) * 0.03, '低溫凍死'], [(t - 38) * 0.03, '酷熱曬死'], [a.w < 0.12 && !water ? 0.1 : 0, '乾旱枯死'], [a.w > 0.97 && !this.roofed(p, l, c.x, c.y) ? 0.08 : 0, '積水爛死'], [dim, '昏暗害死']].sort((q, r) => r[0] - q[0]);
    return [clamp(L[0][0]) * this.phys('frost'), L[0][1]];
  },
  /** How fertile untouched ground is. Cold soil stays thin, dry soil stays poor, and warm rain washes the good out of it. */
  virgin(p, l, i) { const s = l || p !== 'earth' ? 0 : this.em('air'); if (!s) return FERTILE; const P = this.planet(p), t = P.temp[i], w = P.wet[i]; return Math.round(FERTILE + s * (clamp(88 - 2.5 * Math.max(0, 10 - t) - 3 * Math.max(0, t - 20) * w - 60 * Math.max(0, 0.4 - w), 25, 95) - FERTILE)); },

  // ---- food, water and sickness
  /** Rot, relative to a mild day. Cold stops it, dry air slows it. */
  rotRate(p, l, x, y) { const { t, w } = this.airAt(p, l, x, y); return t < -2 ? 0.05 : Math.min(3, 2 ** ((t - 18) / 10) * (0.15 + 1.7 * w)); },
  /** Warm and damp is what sickness likes. */
  mug(p, l, x, y) { const { t, w } = this.airAt(p, l, x, y); return 1 + Math.max(0, w - 0.5) * (1 + Math.max(0, t - 12) / 6); },
  parched(p, l, c) { if (!this.em('air') || l) return false; const { mean, w } = this.airAt(p, l, c.x, c.y), v = (Math.max(0, 0.35 - w) * 150 + Math.max(0, mean - 32) * 3) * clamp((mean - 12) / 12) * this.em('air'); return hash(`${this.seed}:dry:${c.x >> 4}:${c.y >> 4}`) % 100 < Math.min(60, v); },
  /** Still water bears weight after a hard frost, the sea only after a harder one. */
  iced(p, l, i) { if (l || this.em('air') < 0.5) return false; const P = this.planet(p), g = GROUNDS[P.layers[l].ground[i]].id, lim = { fresh_water: -5, water: -12 }[g]; return lim !== undefined && this.airAt(p, l, i % P.w, Math.floor(i / P.w)).mean < lim; },
  /** No boat, no ice: only someone the thaw has caught out there may swim for it. */
  fordable(a, i) { if (this.carry(a, 'boat') || this.iced(a.planet, a.layer, i)) return true; if (!this.em('air')) return false; const P = this.planet(a.planet); return !!GROUNDS[P.layers[a.layer].ground[a.y * P.w + a.x]].water; },
  /** Weather that could not happen here does not. */
  likely(kinds, p, x, y) { if (this.em('air') < 0.5) return kinds; const { mean, w } = this.airAt(p, 0, x, y), l = kinds.filter((k) => (k !== 'blizzard' || mean < 8) && (k !== 'drought' || w < 0.7)); if (w < 0.3 && mean > 22 && kinds.includes('wildfire')) l.push('wildfire', 'wildfire'); return l.length ? l : kinds; },

  // ---- ore. The veins lie where they always did; how much is in them differs from one district to the next
  grade(p, l, x, y, id) { const s = this.em('air'); if (!s) return 1; const h = (hash(`${this.seed}:grade:${p}:${l}:${id}:${Math.floor(x / 40)}:${Math.floor(y / 40)}`) % 1000) / 1000; return 1 + s * (0.35 + 1.95 * h * h - 1); },
  refine(a, c, got) { if (!c.b.rock || !this.em('air')) return; const g = this.grade(a.planet, a.layer, c.x, c.y, c.b.id); for (const id in got) { const v = got[id] * g; got[id] = Math.floor(v) + (Math.random() < v % 1 ? 1 : 0); if (!got[id]) delete got[id]; } },
  gradeText(a, c) { if (!c.b.rock || !this.em('air')) return ''; const g = this.grade(a.planet, a.layer, c.x, c.y, c.b.id); return ` 品位 ${Math.round(g * 100)}%（${g < 0.6 ? '貧礦' : g < 1.3 ? '普通' : '富礦'}）`; },
  airText(a) { if (!this.em('air')) return ''; const { t, w } = this.airAt(a.planet, a.layer, a.x, a.y), f = this.sheltered(a, t, w); return ` 🌡${Math.round(t)}°${Math.abs(f - t) >= 2 ? `（這裡覺得 ${Math.round(f)}°）` : ''} 濕度 ${Math.round(w * 100)}%`; },
};
