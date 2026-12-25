// The ground, the same for the server, the sandbox and the browser. A seed gives land and sea without end; each corner is worked out when somebody asks.
import { worldAt } from './sky.mjs';
export const CELL = 2, SEA = 0, CHUNK = 64, FAR = 1e6; // FAR: past this, numbers grow too coarse to stand on

export function land(seed = 1) {
  const memo = new Map();
  const rand = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k + seed * 31, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h = Math.imul(h ^ (h >>> 16), 2246822519); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const soft = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
  const noise = (x, z, k) => { const i = Math.floor(x), j = Math.floor(z), u = soft(x - i), v = soft(z - j); return mix(mix(rand(i, j, k), rand(i + 1, j, k), u), mix(rand(i, j + 1, k), rand(i + 1, j + 1, k), u), v); };
  /** Height at a corner of the grid. */
  function corner(i, j) {
    const key = (i + 1048576) * 2097152 + j + 1048576; let h = memo.get(key); if (h !== undefined) return h;
    const x = i * CELL, z = j * CELL, d = Math.hypot(x, z);
    if (worldAt(x)) { h = 8 + noise(x / 320, z / 320, 11) * 30 + noise(x / 70, z / 70, 12) * 7; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const p = Math.floor(x / 80) + a, q = Math.floor(z / 80) + b, r = 6 + rand(p, q, 13) ** 3 * 44, e = Math.hypot(x - (p + rand(p, q, 14)) * 80, z - (q + rand(p, q, 15)) * 80) / r; if (e < 1.35) h += r * (e < 1 ? (e * e - 1) * 0.28 + 0.06 : 0.06 * (1 - (e - 1) / 0.35)); } h = Math.max(1, h); if (memo.size > 400000) memo.clear(); memo.set(key, h); return h; } // other worlds: dust and craters
    h = noise(x / 90, z / 90, 1) * 22 + noise(x / 38, z / 38, 2) * 9 + noise(x / 14, z / 14, 3) * 2 - 9;
    const flat = Math.max(0, 1 - d / 45); if (flat) h = mix(h, 2.5 + noise(x / 20, z / 20, 4), soft(Math.min(1, flat * 1.6))); // an easy place to begin
    const out = soft(Math.min(1, Math.max(0, (d - 110) / 160))); if (out) h += out * ((noise(x / 520, z / 520, 5) - 0.42) * 52 + noise(x / 240, z / 240, 6) ** 4 * 95); // seas, continents and mountains further out
    h = Math.max(-14, h); if (memo.size > 400000) memo.clear(); memo.set(key, h); return h;
  }
  /** Height of the ground anywhere, exactly as the triangles are drawn. */
  function at(x, z) {
    const gx = x / CELL, gz = z / CELL, i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, b = corner(i + 1, j), c = corner(i, j + 1);
    if (u + v <= 1) { const a = corner(i, j); return a + (b - a) * u + (c - a) * v; } const d = corner(i + 1, j + 1); return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  return { seed, corner, at, rand, noise };
}
export const hourOf = (t) => (8 + t / 50) % 24; // a day is twenty minutes
