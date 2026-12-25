// Deterministic world generation. Same seed => same planet, so saves only store what agents changed.
import { GROUNDS, BLOCKS, BIOMES, PLANETS, SOL, EXO_FUEL } from './data.mjs';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(str) { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }

function noise3(seed) {
  const r = rng(seed), p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const P = new Uint8Array(512); for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10), L = (a, b, t) => a + t * (b - a);
  const g = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v); };
  return (x, y, z) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = f(x), v = f(y), w = f(z), A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, C = P[X + 1] + Y, CA = P[C] + Z, CB = P[C + 1] + Z;
    return L(L(L(g(P[AA], x, y, z), g(P[CA], x - 1, y, z), u), L(g(P[AB], x, y - 1, z), g(P[CB], x - 1, y - 1, z), u), v),
      L(L(g(P[AA + 1], x, y, z - 1), g(P[CA + 1], x - 1, y, z - 1), u), L(g(P[AB + 1], x, y - 1, z - 1), g(P[CB + 1], x - 1, y - 1, z - 1), u), v), w);
  };
}

export const G = Object.fromEntries(GROUNDS.map((g, i) => [g.id, i]));
export const BK = Object.fromEntries(BLOCKS.map((b, i) => [b.id, i]));
export const BI = Object.fromEntries(BIOMES.map((b, i) => [b.id, i]));

const SYL = ['ka', 'zor', 'eth', 'lu', 'mira', 'tan', 'vex', 'oph', 'ny', 'qua', 'sel', 'dra', 'io', 'rhen', 'ul', 'pha'];
export function exoDef(id, seed) {
  const r = rng(hash(`${seed}:${id}`)), pick = (a) => a[Math.floor(r() * a.length)];
  const cap = (s) => s[0].toUpperCase() + s.slice(1), word = (n) => cap(Array.from({ length: n }, () => pick(SYL)).join(''));
  const life = r() < 0.6, air = r() < 0.3, name = word(2 + Math.floor(r() * 2));
  const grounds = life ? ['alien_grass', 'alien_moss', 'dune'] : ['ash', 'mars_soil', 'regolith', 'ice_plain', 'dune'];
  const a = pick(grounds), exotic = `exo_${id.slice(4).replace('-', '_')}_mineral`, gas = /-\d+-/.test(id) && hash(`${seed}:gas:${id}`) % 10 < 3, hue = Math.floor(r() * 360);
  const ores = { [`${exotic}_vein`]: 0.008, xeno_vein: 0.008 + r() * 0.012, ruins: r() * 0.004 };
  for (const o of ['gold_vein', 'titanium_vein', 'crystal_cluster', 'helium3_pocket', 'uranium_vein', 'oil_seep']) if (r() < 0.55) ores[o] = 0.004 + r() * 0.025;
  return {
    id, zh: `系外行星 ${name}`, w: 192, h: 96, air, cold: r() < 0.5, life, fuel: EXO_FUEL, sky: `hsl(${hue} 40% 8%)`, exo: true, ...(gas && { gas }), wall: 'rock', hills: 0.2 + r() * 0.2,
    ground: [a, pick(grounds)], sea: r() < 0.5 ? pick(['water', 'methane_sea']) : null, ores, mobs: life ? ['xenobeast', 'grazer'] : null,
    // Every star has one mineral that exists nowhere else, with its own physical properties: raw material for inventions.
    exotic: { id: exotic, zh: `${name}晶`, h: 5 + Math.floor(r() * 9), e: Math.floor(r() * 45), n: r() < 0.2 ? Math.floor(r() * 50) : 0, v: Math.floor(r() * 25), color: `hsl(${hue} 80% 60%)` },
  };
}
export const mix = (n, s) => { let h = Math.imul(n + Math.imul(s, 0x27d4eb2d) + 0x5bd1e995, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** How many worlds circle a star, 1–8. The first shares the star's own code; the others add -2, -3... */
export const worldsOf = (n, seed) => 1 + Math.floor(mix(n, seed + 606) * 8);
export const exoAt = (id, seed) => { const m = /^exo-([1-9]\d{0,5})(?:-([2-8]))?$/.exec(id); if (!m) return null; const n = Number(m[1]), k = Number(m[2] ?? 1); return k <= worldsOf(n, seed) ? { n, k } : null; };
const own = (o, id) => (Object.hasOwn(o, id) ? o[id] : null);
export const planetDef = (id, seed) => own(PLANETS, id) ?? own(SOL, id) ?? (exoAt(id, seed) ? exoDef(id, seed) : null);

/** @returns {{def, w, h, layers: {ground:Uint8Array, block:Uint16Array, biome:Uint8Array}[]}} */
export function generate(def, seed, blockIndex) {
  const { w, h } = def, s = hash(`${seed}:${def.id}`), n = noise3(s), n2 = noise3(s + 1), n3 = noise3(s + 2), r = rng(s + 3);
  const R = w / (2 * Math.PI);
  const fbm = (fn, x, y, scale, oct = 4) => { // cylinder mapping: the map wraps east-west like a globe
    const a = (x / w) * 2 * Math.PI, cx = Math.cos(a) * R, cz = Math.sin(a) * R; let v = 0, amp = 1, f = 1 / scale, tot = 0;
    for (let o = 0; o < oct; o++) { v += amp * fn(cx * f + 100, y * f + 100, cz * f + 100); tot += amp; amp *= 0.5; f *= 2; } return v / tot;
  };
  const mk = () => ({ ground: new Uint8Array(w * h), block: new Uint16Array(w * h), biome: new Uint8Array(w * h) });
  const layers = [mk(), mk(), mk()], bk = (id) => blockIndex(id), warm = new Float32Array(w * h), wet = new Float32Array(w * h); // degrees and humidity in an average year, see air.mjs
  const vein = (x, y, table, z) => { // each ore has its own noise field so it forms veins, not dust
    let i = 0; for (const [id, dens] of Object.entries(table)) { const v = n3(x * 0.23 + i * 37.7 + z * 91, y * 0.23 + i * 11.3, i * 5.1 + z * 3.3); if (v > 0.62 - dens * 14 && r() < 0.65) return bk(id); i++; } return 0;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, L = layers[0], e = fbm(n, x, y, def.id === 'earth' ? 62 : 34, 5), m = fbm(n2, x, y, 48, 3), u = r();
    if (def.id === 'earth') {
      const lat = Math.abs(y / h - 0.5) * 2, temp = 1 - lat * 1.25 + fbm(n3, x, y, 40, 2) * 0.35 - Math.max(0, e) * 0.4;
      let g, b = 0, bi; warm[i] = temp * 40 - 5; wet[i] = e < -0.035 ? 0.75 : Math.max(0.03, Math.min(0.85, 0.45 + m * 1.6 - (m < 0 ? Math.max(0, warm[i] - 20) * 0.01 : 0)));
      if (e < -0.035) { bi = 'ocean'; g = e < -0.12 ? 'deep_water' : 'water'; if (temp < 0.0 && e > -0.16) { g = 'snow'; bi = 'ice_cap'; } }
      else if (e < 0.0) { bi = m > 0.12 ? 'swamp' : 'beach'; g = bi === 'swamp' ? 'swamp' : 'sand'; if (u < 0.05) b = temp > 0.4 ? 'palm' : 'pebbles'; if (bi === 'swamp') b = u < 0.08 ? 'oak' : u < 0.16 ? 'mushroom' : u < 0.3 ? 'tall_grass' : 0; }
      else if (e > 0.25) {
        bi = temp < 0.3 ? 'snow_mountain' : 'mountain'; g = 'rock_floor';
        b = e > 0.275 && fbm(n2, x, y, 9, 2) > -0.24 ? vein(x, y, { coal_vein: 0.016, iron_vein: 0.012, copper_vein: 0.012, bauxite_vein: 0.004, crystal_cluster: 0.002 }, 0) || 'rock' : u < 0.14 ? 'pebbles' : 0;
      }
      else if (temp < -0.02) { bi = 'ice_cap'; g = 'snow'; b = u < 0.03 ? 'ice_block' : 0; }
      else if (temp < 0.16) { bi = 'tundra'; g = 'tundra'; b = u < 0.03 ? 'pine' : u < 0.07 ? 'tall_grass' : u < 0.09 ? 'pebbles' : u < 0.1 ? 'berry_bush' : u < 0.103 ? 'oil_seep' : 0; }
      else if (temp < 0.38) { bi = 'taiga'; g = 'forest_floor'; b = u < 0.2 ? 'pine' : u < 0.25 ? 'tall_grass' : u < 0.27 ? 'mushroom' : u < 0.285 ? 'berry_bush' : u < 0.3 ? 'pebbles' : 0; }
      else if (temp > 0.62 && m < -0.02) { bi = 'desert'; g = 'sand'; b = u < 0.025 ? 'cactus' : u < 0.04 ? 'pebbles' : u < 0.046 ? 'oil_seep' : u < 0.0463 ? 'ruins' : 0; }
      else if (temp > 0.62 && m > 0.1) { bi = 'jungle'; g = 'jungle_floor'; b = u < 0.28 ? 'jungle_tree' : u < 0.4 ? 'tall_grass' : u < 0.43 ? 'berry_bush' : u < 0.45 ? 'mushroom' : u < 0.46 ? 'flower' : 0; }
      else if (temp > 0.62) { bi = 'savanna'; g = 'dry_grass'; b = u < 0.03 ? 'palm' : u < 0.2 ? 'tall_grass' : u < 0.215 ? 'pebbles' : 0; }
      else if (m > 0.02) { bi = 'forest'; g = 'forest_floor'; b = u < 0.2 ? 'oak' : u < 0.29 ? 'tall_grass' : u < 0.315 ? 'berry_bush' : u < 0.325 ? 'mushroom' : u < 0.34 ? 'flower' : u < 0.355 ? 'pebbles' : 0; }
      else { bi = 'grassland'; g = 'grass'; b = u < 0.025 ? 'oak' : u < 0.17 ? 'tall_grass' : u < 0.185 ? 'berry_bush' : u < 0.215 ? 'flower' : u < 0.235 ? 'pebbles' : 0; }
      L.ground[i] = G[g]; L.biome[i] = BI[bi]; L.block[i] = typeof b === 'string' ? bk(b) : b;
    } else {
      warm[i] = (def.temp ?? (def.cold ? -14 : 16)) - 10 * Math.abs(y / h - 0.5) * 2 - 6 * Math.max(0, e); wet[i] = def.air ? Math.max(0.03, Math.min(0.85, 0.42 + m * 2)) : 0;
      const sea = def.sea && e < -0.13, hill = e > 0.5 - def.hills - 0.12;
      L.biome[i] = BI[sea ? 'alien_sea' : hill ? 'highland' : 'lowland']; L.ground[i] = sea ? G[def.sea] : G[def.ground[m > 0.03 ? 1 : 0]];
      if (!sea) {
        const v = vein(x, y, def.ores, 0);
        L.block[i] = hill ? v || (fbm(n2, x, y, 8, 2) > -0.15 ? bk(def.wall) : 0) : v && u < 0.35 ? v : def.life && u < 0.09 ? bk(u < 0.04 ? 'alien_tree' : u < 0.06 ? 'alien_fruit_bush' : 'tall_grass') : u > 0.985 ? bk('pebbles') : 0;
      }
    }
    for (const z of [1, 2]) {
      const D = layers[z], cave = fbm(z === 1 ? n2 : n3, x, y, 13, 3), deep = z === 2;
      D.biome[i] = BI[deep ? 'deep' : 'underground']; D.ground[i] = G[deep ? 'deep_floor' : 'rock_floor'];
      if (deep && cave > 0.33) { D.ground[i] = G.lava; continue; }
      if (cave > 0.13) { D.block[i] = u < 0.03 ? bk('mushroom') : 0; continue; }
      const table = def.id === 'earth'
        ? deep ? { gold_vein: 0.012, uranium_vein: 0.009, titanium_vein: 0.009, crystal_cluster: 0.012, iron_vein: 0.012, coal_vein: 0.008, oil_seep: 0.006 }
          : { coal_vein: 0.018, iron_vein: 0.016, copper_vein: 0.015, bauxite_vein: 0.012, gold_vein: 0.006, oil_seep: 0.005 }
        : Object.fromEntries(Object.entries(def.ores).map(([k, v]) => [k, v * 1.4]));
      D.block[i] = vein(x, y, table, z) || bk(def.wall && def.wall !== 'rock' ? def.wall : deep ? 'deep_rock' : 'rock');
    }
  }
  return { def, w, h, layers, temp: warm, wet };
}
