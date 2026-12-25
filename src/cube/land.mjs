import { rng } from '../war/map.mjs'; import { STONE } from './stuff.mjs';
export const W = 176, H = 104, N = W * H, G = { water: 0, grass: 1, sand: 2 };
export const idx = (x, y) => y * W + x, inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H, far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export { rng };
function noise(seed, scale) {
  const r = rng(seed), g = Float32Array.from({ length: 4096 }, () => r()), at = (x, y) => g[((x & 63) + (y & 63) * 64)], s = (t) => t * t * (3 - 2 * t);
  return (x, y) => { let v = 0, a = 1, t = 0, f = 1 / scale; for (let o = 0; o < 4; o++) { const X = x * f + o * 17, Y = y * f + o * 9, i = Math.floor(X), j = Math.floor(Y), u = s(X - i), w = s(Y - j); v += a * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w); t += a; a *= 0.5; f *= 2; } return v / t; };
}
/** Ground, and the rock that stands on it: rock is ordinary stone blocks, so it can be broken and carried off. */
export function makeLand(seed) {
  const a = noise(seed + 1, 26), b = noise(seed + 2, 20), c = noise(seed + 3, 16), ground = new Uint8Array(N), wall = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const e = Math.min(x, y, W - 1 - x, H - 1 - y), h = a(x, y) - (e < 6 ? (6 - e) * 0.05 : 0), i = idx(x, y); ground[i] = h < 0.37 ? G.water : b(x, y) > 0.43 ? G.grass : G.sand; if (h > 0.42 && c(x, y) > 0.67) wall[i] = STONE; }
  // One stretch of land holds everybody; whatever is cut off from it is reached by floating or by filling the water in.
  const seen = new Uint8Array(N); let main = []; for (let s = 0; s < N; s++) if (!seen[s] && ground[s] && !wall[s]) { const q = [s]; seen[s] = 1; for (let k = 0; k < q.length; k++) { const x = q[k] % W, y = (q[k] - x) / W; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = idx(x + u, y + v); if (inside(x + u, y + v) && !seen[n] && ground[n] && !wall[n]) { seen[n] = 1; q.push(n); } } } if (q.length > main.length) main = q; }
  return { ground, wall, main: Int32Array.from(main) };
}
