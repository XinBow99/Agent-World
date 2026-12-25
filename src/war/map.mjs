// The land of a strategy match. Nothing about it is fair on purpose: food grows in wet lowlands, iron sits in a few
// belts of hills, and the band where it is mild enough to farm drifts north and south over the years.
export const W = 120, H = 72;
export const T = { sea: 0, plain: 1, forest: 2, hill: 3, mountain: 4, desert: 5, water: 6, ditch: 7, ford: 8 }; // water: rivers and canals; ditch: dug but dry
export const T_ZH = ['海', '平原', '森林', '丘陵', '高山', '沙漠', '河渠', '乾溝', '淺灘'];
export const SLOW = [0, 1, 2, 2, 0, 1, 0, 4, 3]; // steps it takes to walk onto each
export const YEARS = 90; // rounds for the mild band to swing all the way north, south, and back

export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const grid = (seed) => { const r = rng(seed), g = Float32Array.from({ length: 4096 }, r); return (x, y) => g[(((y & 63) << 6) | (x & 63))]; };
const smooth = (t) => t * t * (3 - 2 * t);
/** Layered noise, 0 to 1. */
const noise = (seed, scale, octaves) => {
  const gs = Array.from({ length: octaves }, (_, i) => grid(seed + i * 101));
  return (x, y) => { let v = 0, amp = 1, tot = 0, f = 1 / scale; for (const g of gs) { const X = x * f, Y = y * f, i = Math.floor(X), j = Math.floor(Y), u = smooth(X - i), w = smooth(Y - j); v += amp * ((g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - w) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * w); tot += amp; amp *= 0.5; f *= 2; } return v / tot; };
};

export const idx = (x, y) => y * W + x, inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export function makeMap(seed) {
  const r = rng(seed), high = noise(seed + 1, 22, 4), damp = noise(seed + 2, 18, 3), belt = noise(seed + 3, 26, 2);
  const land = new Uint8Array(W * H), wet = new Float32Array(W * H), tall = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const edge = Math.min(x, y, W - 1 - x, H - 1 - y), h = high(x, y) - (edge < 5 ? (5 - edge) * 0.06 : 0), d = damp(x, y), i = idx(x, y); wet[i] = d; tall[i] = h;
    land[i] = h < 0.37 ? T.sea : h > 0.68 ? T.mountain : h > 0.58 ? T.hill : d < 0.36 ? T.desert : d > 0.58 ? T.forest : T.plain;
  }
  const springs = rivers(land, tall, r);
  // The largest stretch of land that can be walked across: everybody starts on it.
  const seen = new Uint8Array(W * H); let main = [];
  for (let s = 0; s < W * H; s++) if (!seen[s] && walkable(land[s])) { const q = [s]; seen[s] = 1; for (let k = 0; k < q.length; k++) for (const n of around(q[k])) if (!seen[n] && walkable(land[n])) { seen[n] = 1; q.push(n); } if (q.length > main.length) main = q; }
  const on = new Set(main), sites = [], far = (x, y, d) => sites.every((s) => dist(s, { x, y }) >= d), pick = () => main[Math.floor(r() * main.length)];
  for (let n = 0; n < 6000 && sites.length < 80; n++) { const i = pick(), x = i % W, y = (i - x) / W; if (land[i] !== T.desert && land[i] !== T.hill && wet[i] > 0.4 && far(x, y, 4)) sites.push({ id: `農${sites.length + 1}`, kind: 'farm', x, y }); }
  let k = 0; for (let n = 0; n < 12000 && k < 30; n++) { const i = pick(), x = i % W, y = (i - x) / W; if ((land[i] === T.hill || land[i] === T.desert) && belt(x, y) > 0.56 && far(x, y, 3)) sites.push({ id: `礦${++k}`, kind: 'mine', x, y, left: 400 + Math.floor(r() * 1200) }); }
  return { seed, land, wet, sites, on, springs };
}
/** Rivers run from the hills down to the sea by the lowest way, with a shallow place to cross every so often. */
function rivers(land, tall, r) {
  const from = new Int32Array(W * H).fill(-2), len = new Int32Array(W * H), b = Array.from({ length: 1001 }, () => []), at = (i) => Math.min(1000, Math.floor(tall[i] * 1000)); for (let i = 0; i < W * H; i++) if (land[i] === T.sea) { from[i] = -1; b[0].push(i); }
  for (let l = 0; l <= 1000; l++) for (let k = 0; k < b[l].length; k++) { const i = b[l][k]; for (const n of around(i)) if (from[n] === -2) { from[n] = i; len[n] = len[i] + 1; b[Math.max(l, at(n))].push(n); } }
  const springs = [], hills = [...land.keys()].filter((i) => land[i] === T.hill && len[i] >= 16); for (let t = 0; t < 400 && springs.length < 8 && hills.length; t++) { const i = hills[Math.floor(r() * hills.length)], p = { x: i % W, y: Math.floor(i / W) }; if (land[i] !== T.hill || springs.some((s) => dist({ x: s % W, y: Math.floor(s / W) }, p) < 14)) continue; springs.push(i); let n = 3; for (let c = i; c >= 0 && land[c] !== T.sea && land[c] !== T.water && land[c] !== T.ford; c = from[c]) land[c] = land[c] !== T.mountain && ++n % 8 === 0 ? T.ford : T.water; }
  return springs;
}
export const walkable = (t) => t !== T.sea && t !== T.mountain && t !== T.water, sailable = (t) => t === T.sea || t === T.water || t === T.ford;
/** Water runs into every ditch that joins the sea or a spring, and leaves whatever has been cut off from both. */
export function flow(map) {
  const { land } = map, seen = new Uint8Array(W * H), q = [...map.springs.filter((i) => [T.water, T.ditch, T.ford].includes(land[i]))]; for (let i = 0; i < W * H; i++) if (land[i] === T.sea) q.push(i); for (const i of q) seen[i] = 1;
  for (let k = 0; k < q.length; k++) for (const n of around(q[k])) if (!seen[n] && (land[n] === T.water || land[n] === T.ditch || land[n] === T.ford)) { seen[n] = 1; q.push(n); }
  for (let i = 0; i < W * H; i++) if (land[i] === T.ditch && seen[i]) land[i] = T.water; else if (land[i] === T.water && !seen[i]) land[i] = T.ditch;
}
const watered = (map, x, y) => { for (let b = y - 2; b <= y + 2; b++) for (let a = x - 2; a <= x + 2; a++) if (inside(a, b) && map.land[idx(a, b)] === T.water) return true; return false; };
export function around(i) { const x = i % W, o = []; if (x > 0) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (i >= W) o.push(i - W); if (i < W * (H - 1)) o.push(i + W); return o; }

/** The latitude where it is mildest this round. */
export const mildest = (round) => H * (0.5 + 0.26 * Math.sin((2 * Math.PI * round) / YEARS));
/** 0 (nothing grows) to 1, by latitude, damp and ground. */
export function fertile(map, x, y, round) {
  const i = idx(x, y), t = map.land[i], d = (y - mildest(round)) / (H * 0.24), soil = t === T.plain ? 1 : t === T.forest ? 0.8 : t === T.hill ? 0.35 : 0.1;
  return Math.exp(-d * d) * soil * Math.min(1.15, map.wet[i] / 0.55 + (watered(map, x, y) ? 0.35 : 0)); // fresh water near by is worth a canal
}
/** Places to begin: apart from each other, with some food near. They are not equal. */
export function starts(map, n) {
  const r = rng(map.seed + 77), farms = map.sites.filter((s) => s.kind === 'farm'); let best = [];
  for (let gap = 34; gap >= 10 && best.length < n; gap -= 2) for (let t = 0; t < 30 && best.length < n; t++) { const o = []; for (const s of [...farms].sort(() => r() - 0.5)) if (o.length < n && o.every((q) => dist(q, s) >= gap) && farms.filter((f) => dist(f, s) <= 9 && fertile(map, f.x, f.y, 0) > 0.35).length >= 3) o.push(s); if (o.length > best.length) best = o; }
  return best.slice(0, n).map(({ x, y }) => ({ x, y }));
}
