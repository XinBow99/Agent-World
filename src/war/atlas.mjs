// How the map is drawn, like a page of an atlas. Nothing here needs Node: the server makes PNGs with it (paint.mjs) and the
// watchers' page draws the same signs on a canvas, so what agents see and what people see is one picture.
import { W, H, T } from './map.mjs';
export const S = 12, L = 34, U = 28, E = 12, PW = L + W * S + E, PH = U + H * S + E; // pixels to a tile, and the frame around
/** Nations take these in the order they were founded. */
export const COLORS = [['紅', 200, 38, 40], ['藍', 40, 84, 190], ['橘', 236, 124, 22], ['紫', 128, 58, 176], ['粉紅', 232, 92, 160], ['墨綠', 12, 88, 66], ['黑', 44, 44, 52], ['白', 238, 236, 226], ['棕', 112, 58, 26], ['黃', 244, 206, 28]];
export const INK = [38, 30, 26], PAPER = [233, 218, 184], CREAM = [255, 250, 236], STONE = [178, 172, 160], WOOD = [134, 92, 52], RIVER = [84, 152, 196], BANK = [54, 98, 132];
const GROUND = { [T.plain]: [184, 200, 124], [T.forest]: [134, 168, 96], [T.hill]: [196, 176, 122], [T.mountain]: [164, 150, 132], [T.desert]: [232, 208, 146] }, RISE = { [T.sea]: 0, [T.plain]: 1, [T.forest]: 1.15, [T.desert]: 1, [T.hill]: 2, [T.mountain]: 3.4 };
const hash = (x, y, k = 0) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, k) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hash(a, b, k) * (1 - s) + hash(a + 1, b, k) * s) * (1 - t) + (hash(a, b + 1, k) * (1 - s) + hash(a + 1, b + 1, k) * s) * t; };
const shade = (c, f) => c.map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
const DIGIT = [[7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1], [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 1, 1, 1], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7]];

/** A sheet of pixels and a few ways to draw on it, all with soft edges. */
export class Sheet {
  constructor(from) { this.b = from ? Uint8Array.from(from.b) : new Uint8Array(PW * PH * 3); }
  dot(x, y, c, a = 1) { if (x < 0 || y < 0 || x >= PW || y >= PH || a <= 0) return; const i = (y * PW + x) * 3; for (let k = 0; k < 3; k++) this.b[i + k] += (c[k] - this.b[i + k]) * Math.min(1, a); }
  shape(x0, y0, x1, y1, away, c, a = 1) { for (let y = Math.floor(y0) - 1; y <= y1 + 1; y++) for (let x = Math.floor(x0) - 1; x <= x1 + 1; x++) { const d = 0.5 - away(x + 0.5, y + 0.5); if (d > 0) this.dot(x, y, c, Math.min(1, d) * a); } return this; }
  disc(x, y, r, c, a) { return this.shape(x - r, y - r, x + r, y + r, (p, q) => Math.hypot(p - x, q - y) - r, c, a); }
  oval(x, y, rx, ry, c, a) { return this.shape(x - rx, y - ry, x + rx, y + ry, (p, q) => (Math.hypot((p - x) / rx, (q - y) / ry) - 1) * Math.min(rx, ry), c, a); }
  line(x1, y1, x2, y2, w, c, a) { const dx = x2 - x1, dy = y2 - y1, n = dx * dx + dy * dy || 1, r = w / 2; return this.shape(Math.min(x1, x2) - r, Math.min(y1, y2) - r, Math.max(x1, x2) + r, Math.max(y1, y2) + r, (p, q) => { const t = Math.max(0, Math.min(1, ((p - x1) * dx + (q - y1) * dy) / n)); return Math.hypot(p - x1 - dx * t, q - y1 - dy * t) - r; }, c, a); }
  path(l, w, c, a) { for (let i = 1; i < l.length; i++) this.line(...l[i - 1], ...l[i], w, c, a); return this; }
  box(x, y, w, h, c, a) { for (let q = Math.round(y); q < Math.round(y + h); q++) for (let p = Math.round(x); p < Math.round(x + w); p++) this.dot(p, q, c, a); return this; }
  poly(l, c, a) { const X = l.map((p) => p[0]), Y = l.map((p) => p[1]); return this.shape(Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y), (p, q) => { let d = Infinity, s = 1; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [ax, ay] = l[i], [bx, by] = l[j], ex = bx - ax, ey = by - ay, wx = p - ax, wy = q - ay, t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1))); d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2); const A = q >= ay, B = q < by, C = ex * wy > ey * wx; if ((A && B && C) || (!A && !B && !C)) s = -s; } return s * Math.sqrt(d); }, c, a); }
  solid(l, c, w = 1.6) { this.path([...l, l[0]], w + 1, INK); return this.poly(l, c); }
  num(n, x, y, c, k = 2) { [...String(n)].forEach((d, i) => DIGIT[d]?.forEach((bits, b) => { for (let a = 0; a < 3; a++) if (bits & (4 >> a)) this.box(x + (i * 4 + a) * k, y + b * k, k, k, c); })); return this; }
}
/** The same strokes on a browser's canvas. */
export class Pen {
  constructor(ctx) { this.g = ctx; ctx.lineCap = ctx.lineJoin = 'round'; }
  ink(c, a = 1) { this.g.fillStyle = this.g.strokeStyle = `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`; return this.g; }
  disc(x, y, r, c, a) { return this.oval(x, y, r, r, c, a); }
  oval(x, y, rx, ry, c, a) { const g = this.ink(c, a); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); return this; }
  line(x1, y1, x2, y2, w, c, a) { return this.path([[x1, y1], [x2, y2]], w, c, a); }
  path(l, w, c, a) { const g = this.ink(c, a); g.lineWidth = w; g.beginPath(); for (const [x, y] of l) g.lineTo(x, y); g.stroke(); return this; }
  box(x, y, w, h, c, a) { this.ink(c, a).fillRect(x, y, w, h); return this; }
  poly(l, c, a) { const g = this.ink(c, a); g.beginPath(); for (const [x, y] of l) g.lineTo(x, y); g.closePath(); g.fill(); return this; }
  solid(l, c, w = 1.6) { return this.path([...l, l[0]], w + 1, INK).poly(l, c); }
  num(n, x, y, c, k = 2) { const g = this.ink(c), t = String(n); g.font = `800 ${k * 6.2}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + t.length * 2 * k - k / 2, y + 2.8 * k); return this; }
}
export const px = (x) => L + x * S + S / 2, py = (y) => U + y * S + S / 2, at = (land, x, y) => land[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))], WET = [T.water, T.ford], CUT = [T.water, T.ford, T.ditch];

/** The ground itself, without anybody on it. */
export function ground(land) {
  const p = new Sheet(), base = Uint8Array.from(land), sea = new Float32Array(W * H).fill(9);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (CUT.includes(at(land, x, y))) { const n = {}; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const t = at(land, x + a, y + b); if (!CUT.includes(t) && t !== T.sea) n[t] = (n[t] ?? 0) + 1; } base[y * W + x] = Number(Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? T.plain); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (base[y * W + x] !== T.sea) sea[y * W + x] = 0; for (let k = 0; k < 6; k++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (x + a >= 0 && y + b >= 0 && x + a < W && y + b < H) sea[y * W + x] = Math.min(sea[y * W + x], sea[(y + b) * W + x + a] + 1);
  const soft = (f, x, y) => { const u = x / S - 0.5, v = y / S - 0.5, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b; return (f(a, b) * (1 - s) + f(a + 1, b) * s) * (1 - t) + (f(a, b + 1) * (1 - s) + f(a + 1, b + 1) * s) * t; }, rise = (a, b) => RISE[at(base, a, b)], deep = (a, b) => at(sea, a, b);
  const kind = new Uint8Array(W * S * H * S), G = W * S, K = H * S; for (let y = 0; y < K; y++) for (let x = 0; x < G; x++) kind[y * G + x] = at(base, Math.floor((x + (noise(x / 7, y / 7, 1) - 0.5) * 9) / S), Math.floor((y + (noise(x / 7, y / 7, 2) - 0.5) * 9) / S));
  const near = (x, y, r, wet) => { for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const q = x + a, w = y + b; if (q >= 0 && w >= 0 && q < G && w < K && (kind[w * G + q] === T.sea) === wet) return true; } return false; };
  for (let y = 0; y < K; y++) for (let x = 0; x < G; x++) {
    const t = kind[y * G + x]; let c; if (t === T.sea) { const d = soft(deep, x, y) + (noise(x / 20, y / 20, 3) - 0.5) * 0.9; c = d < 1.1 ? [142, 194, 204] : d < 2.2 ? [112, 172, 194] : d < 4 ? [86, 148, 180] : [70, 128, 164]; if (near(x, y, 2, false)) c = [214, 230, 222]; }
    else { const f = 1 + Math.max(-0.2, Math.min(0.2, (soft(rise, x + 5, y + 5) - soft(rise, x - 5, y - 5)) * 0.16)) + (Math.round(noise(x / 16, y / 16, 4) * 4) / 4 - 0.5) * 0.08; c = shade(GROUND[t], f); if (near(x, y, 1, true)) c = [96, 82, 58]; }
    p.dot(L + x, U + y, c);
  }
  for (const t of [T.ditch, null]) for (const pass of [0, 1]) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // ditches first, then living water over them
    const k = at(land, x, y); if (t === T.ditch ? k !== T.ditch : !WET.includes(k)) continue; const c = t === T.ditch ? [[84, 60, 38], [132, 100, 64]][pass] : [BANK, RIVER][pass], w = [9.5, 6.5][pass]; let any = false; for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const n = x + a < 0 || y + b < 0 || x + a >= W || y + b >= H ? -1 : at(land, x + a, y + b); if (CUT.includes(n) || (n === T.sea && t === null)) { any = true; p.line(px(x), py(y), px(x + a * (n === T.sea ? 0.9 : 0.5)), py(y + b * (n === T.sea ? 0.9 : 0.5)), w, c); } } if (!any) p.disc(px(x), py(y), w / 2 + 1, c);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = land[y * W + x], r = (k) => hash(x, y, k), X = px(x), Y = py(y);
    if (t === T.sea) { if (r(9) < 0.05 && sea[y * W + x] > 1) p.path([[X - 6, Y], [X - 3, Y - 2], [X, Y], [X + 3, Y - 2], [X + 6, Y]], 1.1, [206, 226, 228], 0.7); }
    else if (t === T.plain) { if (r(9) < 0.16) for (const a of [-3, 0, 3]) p.line(X + a, Y + 2, X + a * 1.4, Y - 2, 1, [134, 158, 84], 0.8); }
    else if (t === T.desert) { if (r(9) < 0.22) p.path([[X - 6, Y + 1], [X - 2, Y - 2], [X + 3, Y - 1], [X + 7, Y + 2]], 1.2, [190, 160, 98], 0.8); }
    else if (t === T.ford) for (const [a, b] of [[-3, -1], [1, 2], [4, -2]]) p.disc(X + a, Y + b, 1.8, INK, 0.6).disc(X + a, Y + b - 0.4, 1.4, [206, 200, 184]);
    else if (t === T.forest) for (let k = 0; k < 2; k++) { const a = X + (r(10 + k) - 0.5) * 10, b = Y + (k - 0.5) * 6, g = shade([72, 116, 60], 0.88 + r(20 + k) * 0.3); p.oval(a + 1.5, b + 4, 4.2, 1.7, INK, 0.25); if (r(30) < 0.5) p.poly([[a - 4.4, b + 3], [a, b - 7], [a + 4.4, b + 3]], shade(g, 0.62)).poly([[a - 3, b + 2], [a - 0.4, b - 5], [a + 1.6, b + 2]], g); else p.disc(a, b - 1.4, 4.4, shade(g, 0.62)).disc(a - 0.8, b - 2.2, 3.3, g); }
    else if (t === T.hill) { if (r(9) < 0.42) { const w = 6 + r(8) * 3; p.poly([[X - w, Y + 3], [X - w * 0.5, Y - 2.5], [X, Y - 4.5], [X + w * 0.5, Y - 2.5], [X + w, Y + 3]], [210, 190, 136], 0.9).path([[X - w, Y + 3], [X - w * 0.5, Y - 2.5], [X, Y - 4.5], [X + w * 0.5, Y - 2.5], [X + w, Y + 3]], 1.2, [134, 106, 66], 0.9); p.line(X + w * 0.45, Y - 1, X + w * 0.6, Y + 2, 1, [150, 122, 78], 0.8); } }
    else if (t === T.mountain && ((x + y) % 2 === 0 || r(9) < 0.25)) { const w = 9 + r(8) * 3, h = 13 + r(7) * 7, k = (r(6) - 0.5) * 4; p.poly([[X - w, Y + 6], [X + k, Y + 6 - h], [X + w, Y + 6]], INK, 0.9).poly([[X - w + 1.6, Y + 5.2], [X + k, Y + 7.6 - h], [X + k * 0.4, Y + 5.2]], [198, 188, 174]).poly([[X + k, Y + 7.6 - h], [X + w - 1.6, Y + 5.2], [X + k * 0.4, Y + 5.2]], [122, 110, 100]); if (h > 15) p.poly([[X + k, Y + 7.4 - h], [X + k - 3, Y + 12 - h], [X + k - 0.6, Y + 11 - h], [X + k + 1, Y + 13 - h], [X + k + 3, Y + 12 - h]], CREAM); }
  }
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (x < L || y < U || x >= L + G || y >= U + K) p.dot(x, y, shade(PAPER, 0.97 + noise(x / 9, y / 9, 5) * 0.06)); for (const o of [1, 5]) p.path([[L - o, U - o], [L + G + o, U - o], [L + G + o, U + K + o], [L - o, U + K + o], [L - o, U - o]], o === 1 ? 2 : 1, INK);
  for (let x = 0; x < W; x += 10) { const X = px(x); p.num(x, X - String(x).length * 4 + 1, 7, INK).line(X, U - 6, X, U, 2, INK); for (let y = U; y < U + K; y += 6) p.box(X, y, 1, 2, INK, 0.35); } for (let y = 0; y < H; y += 10) { const Y = py(y); p.num(y, 24 - String(y).length * 8, Y - 5, INK).line(L - 6, Y, L, Y, 2, INK); for (let x = L; x < L + G; x += 6) p.box(x, Y, 2, 1, INK, 0.35); }
  return p;
}

// What each kind carries, drawn white on its nation's colour, around (x, y)
const twice = (p, l, w) => { for (const s of l) p.path(s, w + 2.2, INK); for (const s of l) p.path(s, w, CREAM); };
const MARK = {
  soldier(p, x, y) { twice(p, [[[x - 5, y + 5], [x + 5, y - 6]], [[x + 5, y + 5], [x - 5, y - 6]], [[x - 6, y + 1], [x - 1, y + 5]], [[x + 6, y + 1], [x + 1, y + 5]]], 1.7); },
  archer(p, x, y) { twice(p, [[[x - 2, y - 7], [x + 3, y - 4], [x + 5, y], [x + 3, y + 4], [x - 2, y + 7]], [[x - 2, y - 7], [x - 2, y + 7]], [[x - 7, y], [x + 7, y]], [[x + 4, y - 3], [x + 7, y], [x + 4, y + 3]]], 1.4); },
  siege(p, x, y) { twice(p, [[[x - 6, y + 3], [x + 6, y + 3]], [[x - 4, y + 3], [x + 1, y - 2], [x + 4, y + 3]], [[x + 4, y + 2], [x - 5, y - 5]]], 1.6); for (const a of [-4, 4]) p.disc(x + a, y + 5, 3, INK).disc(x + a, y + 5, 1.8, CREAM); p.disc(x - 5, y - 6, 3, INK).disc(x - 5, y - 6, 2, CREAM); },
  ship(p, x, y) { p.solid([[x - 8, y + 2], [x + 8, y + 2], [x + 5, y + 7], [x - 5, y + 7]], CREAM, 0.8).line(x, y + 2, x, y - 8, 2, INK).solid([[x + 1.5, y - 7], [x + 7, y - 0.5], [x + 1.5, y - 0.5]], CREAM, 0.8).solid([[x - 1.5, y - 6], [x - 6, y - 0.5], [x - 1.5, y - 0.5]], CREAM, 0.8); },
  worker(p, x, y) { twice(p, [[[x - 4, y + 5], [x + 3, y - 3]], [[x - 2, y - 5], [x + 2, y - 4.5], [x + 5, y - 1.5], [x + 5.5, y + 2]]], 1.7); },
  scout(p, x, y) { p.solid([[x - 6, y], [x - 3, y - 3.4], [x, y - 4.3], [x + 3, y - 3.4], [x + 6, y], [x + 3, y + 3.4], [x, y + 4.3], [x - 3, y + 3.4]], CREAM, 0.6).disc(x, y, 2.4, INK); },
};
const HARM = { flood: [40, 110, 200], drought: [240, 190, 60], quake: [90, 70, 60], volcano: [220, 50, 20], plague: [110, 170, 40], freeze: [235, 245, 255] }, plate = (p, n, x, y) => { const w = String(n).length * 8; p.box(x - w / 2 - 3, y - 7, w + 5, 14, CREAM).box(x - w / 2 - 2, y - 6, w + 3, 12, INK).num(n, x - w / 2, y - 5, CREAM); };
const SIGN = { // a disaster shows by its own sign as well as its colour
  flood: (p, x, y) => { for (const b of [-6, 0, 6]) twice(p, [[[x - 12, y + b], [x - 6, y + b - 4], [x, y + b], [x + 6, y + b - 4], [x + 12, y + b]]], 2); }, drought: (p, x, y) => { for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; twice(p, [[[x + Math.cos(a) * 9, y + Math.sin(a) * 9], [x + Math.cos(a) * 14, y + Math.sin(a) * 14]]], 2); } p.disc(x, y, 7.5, INK).disc(x, y, 6, CREAM); }, quake: (p, x, y) => twice(p, [[[x - 13, y + 1], [x - 7, y - 1], [x - 4, y + 9], [x + 1, y - 11], [x + 5, y + 6], [x + 8, y], [x + 13, y + 1]]], 2.2),
  volcano: (p, x, y) => { p.solid([[x - 13, y + 9], [x - 4, y - 4], [x + 4, y - 4], [x + 13, y + 9]], [120, 60, 44]); twice(p, [[[x, y - 6], [x, y - 14]], [[x - 3, y - 6], [x - 8, y - 12]], [[x + 3, y - 6], [x + 8, y - 12]]], 2); }, plague: (p, x, y) => { p.disc(x, y - 2, 9.5, INK).disc(x, y - 2, 8, CREAM).box(x - 4, y + 4, 8, 6, INK).box(x - 3, y + 4, 6, 5, CREAM).disc(x - 3.4, y - 2, 2.4, INK).disc(x + 3.4, y - 2, 2.4, INK); }, freeze: (p, x, y) => { for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3, c = Math.cos(a) * 13, s = Math.sin(a) * 13; twice(p, [[[x - c, y - s], [x + c, y + s]]], 2); } },
};

/** Single things, around the middle of their tile, in a nation's colour t. */
export const THING = {
  farm(p, X, Y) { p.box(X - 7, Y - 6, 14, 12, [120, 86, 40]).box(X - 6, Y - 5, 12, 10, [236, 196, 72]); for (const a of [-4, -1, 2]) p.box(X + a, Y - 5, 1, 10, [168, 122, 40]); },
  mine(p, X, Y) { p.solid([[X - 7, Y + 5], [X - 5, Y - 2], [X, Y - 6], [X + 5, Y - 1], [X + 7, Y + 5]], [92, 92, 104], 0.8).poly([[X - 3, Y + 3], [X - 1, Y - 3], [X + 1, Y + 3]], [120, 214, 236]).poly([[X + 1, Y + 4], [X + 3.4, Y - 0.4], [X + 5, Y + 4]], [120, 214, 236]); },
  flag(p, X, Y, t) { p.oval(X + 2, Y + 5, 5, 2, INK, 0.3).line(X - 3, Y + 5, X - 3, Y - 14, 2.4, INK).solid([[X - 1.5, Y - 14], [X + 5, Y - 12.5], [X + 12, Y - 14.5], [X + 10, Y - 9.5], [X + 12, Y - 5], [X + 5, Y - 5], [X - 1.5, Y - 5.5]], t, 0.8); },
  tower(p, X, Y, t) { p.oval(X + 3, Y + 7, 9, 3, INK, 0.3).solid([[X - 5, Y + 7], [X - 4, Y - 7], [X + 4, Y - 7], [X + 5, Y + 7]], STONE, 1).solid([[X - 7, Y - 7], [X - 7, Y - 13], [X - 4, Y - 13], [X - 4, Y - 10], [X - 1.5, Y - 10], [X - 1.5, Y - 13], [X + 1.5, Y - 13], [X + 1.5, Y - 10], [X + 4, Y - 10], [X + 4, Y - 13], [X + 7, Y - 13], [X + 7, Y - 7]], STONE, 1).box(X - 2, Y - 4, 4, 9, t); },
  city(p, X, Y, t, no, capital) { // a walled town under its banner
    p.oval(X + 3, Y + 11, 20, 5, INK, 0.3); for (const [a, b, h] of [[-9, -4, 9], [8, -5, 10], [0, -8, 13]]) p.solid([[X + a - 6, Y + 6], [X + a - 6, Y + b], [X + a + 6, Y + b], [X + a + 6, Y + 6]], [236, 224, 196], 1).solid([[X + a - 8, Y + b], [X + a, Y + b - h * 0.7], [X + a + 8, Y + b]], t, 1);
    p.solid([[X - 18, Y + 12], [X - 18, Y], [X - 14, Y], [X - 14, Y + 3], [X - 9, Y + 3], [X - 9, Y], [X - 5, Y], [X - 5, Y + 3], [X + 5, Y + 3], [X + 5, Y], [X + 9, Y], [X + 9, Y + 3], [X + 14, Y + 3], [X + 14, Y], [X + 18, Y], [X + 18, Y + 12]], STONE, 1.2).solid([[X - 3.5, Y + 12], [X - 3.5, Y + 7], [X, Y + 4.5], [X + 3.5, Y + 7], [X + 3.5, Y + 12]], shade(WOOD, 0.7), 0.6);
    p.line(X, Y - 16, X, Y - 32, 2.4, INK).solid([[X + 1, Y - 33], [X + 17, Y - 33], [X + 17, Y - 19], [X + 1, Y - 19]], t, 1); const n = String(no); p.num(n, X + 9 - n.length * 4 + 1, Y - 31, t[0] + t[1] + t[2] > 480 ? INK : CREAM); if (capital) p.solid([[X - 14, Y - 21], [X - 16, Y - 31], [X - 11, Y - 26], [X - 8, Y - 33], [X - 5, Y - 26], [X, Y - 31], [X - 2, Y - 21]], [250, 208, 60], 1);
  },
  /** A counter: who, what kind, how many. */
  token(p, X, Y, t, kind, n) { const big = !['worker', 'scout'].includes(kind), r = big ? 12 : 9; p.disc(X + 1.5, Y + 2.5, r + 1.5, INK, 0.35).disc(X, Y, r + 1.5, INK).disc(X, Y, r + 0.2, CREAM).disc(X, Y, r - 1.2, t); MARK[kind]?.(p, X, Y); if (big) plate(p, n, X + 7, Y + 13); },
  sign(p, X, Y, kind) { p.disc(X + 2, Y + 3, 20, INK, 0.3).disc(X, Y, 20, INK).disc(X, Y, 18, shade(HARM[kind] ?? HARM.quake, 0.8)); (SIGN[kind] ?? SIGN.quake)(p, X, Y); },
};

/** land: tile kinds; order: nation ids as founded; the rest are lists of things with x, y and an owner. */
export function scenery(p, { land, order, cities = [], flags = [], works = [], sites = [], hazards = [] }) {
  const no = (id) => Math.max(0, order.indexOf(id)), tint = (id) => COLORS[no(id) % COLORS.length].slice(1);
  // whose land: nearest city or flag, as far as supply reaches
  const own = new Array(W * H).fill(null), seat = [...cities, ...flags]; if (seat.length) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (at(land, x, y) === T.sea) continue; let d = 9; for (const q of seat) { const k = Math.max(Math.abs(q.x - x), Math.abs(q.y - y)); if (k < d) { d = k; own[y * W + x] = q.owner; } } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = own[y * W + x]; if (o === null) continue; const c = tint(o), X = L + x * S, Y = U + y * S; p.box(X, Y, S, S, c, 0.13); for (const [a, b, u, v, w, h] of [[1, 0, S - 3, 0, 3, S], [-1, 0, 0, 0, 3, S], [0, 1, 0, S - 3, S, 3], [0, -1, 0, 0, S, 3]]) if (x + a >= 0 && x + a < W && y + b >= 0 && y + b < H && own[(y + b) * W + x + a] !== o && at(land, x + a, y + b) !== T.sea) p.box(X + u, Y + v, w, h, c, 0.75); }
  for (const h of hazards) { const c = HARM[h.kind] ?? HARM.quake, x0 = Math.max(L, L + (h.x - h.r) * S), y0 = Math.max(U, U + (h.y - h.r) * S), x1 = Math.min(L + W * S, L + (h.x + h.r + 1) * S), y1 = Math.min(U + H * S, U + (h.y + h.r + 1) * S); if (h.on) p.box(x0, y0, x1 - x0, y1 - y0, c, 0.17); for (let k = 0; k < Math.max(x1 - x0, y1 - y0); k++) if (h.on || k % 20 < 12) { if (k < x1 - x0) p.box(x0 + k, y0, 1, 4, c).box(x0 + k, y1 - 4, 1, 4, c); if (k < y1 - y0) p.box(x0, y0 + k, 4, 1, c).box(x1 - 4, y0 + k, 4, 1, c); } }
  for (const s of sites) { const X = px(s.x), Y = py(s.y); if (s.kind === 'farm') THING.farm(p, X, Y); else if (s.left > 0) THING.mine(p, X, Y); }
  const wall = new Set(works.filter((w) => w.kind !== 'bridge').map((w) => w.y * W + w.x));
  for (const w of works) { const X = px(w.x), Y = py(w.y); if (w.kind === 'bridge') { const flat = !CUT.includes(at(land, w.x - 1, w.y)) && at(land, w.x - 1, w.y) !== T.sea ? 1 : 0, k = (a, b) => (flat ? [X + a, Y + b] : [X + b, Y + a]); p.line(...k(-7, 0), ...k(7, 0), 9, INK).line(...k(-7, 0), ...k(7, 0), 7, WOOD); for (const a of [-5, -1, 3]) p.line(...k(a, -3), ...k(a, 3), 1, shade(WOOD, 0.6)); } else if (w.kind === 'wall') { for (const pass of [0, 1]) { const c = pass ? STONE : INK, t = pass ? 6 : 9; p.disc(X, Y, t / 2 + 0.5, c); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (wall.has((w.y + b) * W + w.x + a)) p.line(X, Y, X + (a * S) / 2, Y + (b * S) / 2, t, c); } p.disc(X, Y, 2.2, tint(w.owner)); } }
  for (const f of flags) THING.flag(p, px(f.x), py(f.y), tint(f.owner));
  for (const w of works) if (w.kind === 'tower') THING.tower(p, px(w.x), py(w.y), tint(w.owner));
  for (const c of [...cities].sort((a, b) => a.y - b.y)) THING.city(p, px(c.x), py(c.y), tint(c.owner), no(c.owner) + 1, c.capital);
}
/** Everybody afoot or afloat as counters: those of one kind on one tile as one, those who share a tile beside each other. */
export function counters(squads, cities) {
  const heap = new Map(), town = new Set(cities.map((c) => c.y * W + c.x)), out = []; for (const s of [...squads].filter((s) => !s.aboard).sort((a, b) => a.y - b.y || a.x - b.x)) { const k = s.y * W + s.x; heap.set(k, [...(heap.get(k) ?? []), s]); }
  for (const [k, all] of heap) { const by = new Map(); for (const s of all) { const q = `${s.owner}/${s.kind}`, b = by.get(q); if (b) { b.n += s.n; b.of.push(s); } else by.set(q, { owner: s.owner, kind: s.kind, n: s.n, of: [s] }); } const l = [...by.values()]; l.forEach((c, i) => out.push({ ...c, X: px(all[0].x) + (i - (l.length - 1) / 2) * 27, Y: py(all[0].y) + (town.has(k) ? 24 : 0) })); }
  return out;
}
export const signs = (p, hazards) => { for (const h of hazards) THING.sign(p, Math.max(L, L + (h.x - h.r) * S) + 26, Math.max(U, U + (h.y - h.r) * S) + 26, h.kind); }; // in the corner, off whoever stands inside
