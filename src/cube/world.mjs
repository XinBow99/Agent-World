import { M, HEART, FLESH, WOOD, STONE, IRON, GUM, MAGNET, SPRING, EMBER, EYE, CLOCK, DIRS, turn, nature, joined, count, drawShape, Refused } from './stuff.mjs';
import { W, H, N, G, idx, inside, far, rng, makeLand } from './land.mjs';
import { think, act } from './mind.mjs';
export const HZ = 5, DT = 1 / HZ, TIDE = 300, WILD = 70, MOST = 40, SITE = 60; // ticks a second; seconds between tides; wild ones, a tribe's bodies, blocks in one plan at most
const LAID = [[FLESH, 9, 26, 80], [WOOD, 5, 20, 60], [IRON, 4, 14, 45], [STONE, 2, 15, 40], [GUM, 2, 8, 22], [MAGNET, 2, 6, 16], [SPRING, 3, 8, 22], [EMBER, 3, 10, 26], [EYE, 2, 6, 14], [CLOCK, 2, 5, 12]]; // what, how many places, from, to
const SYL = '阿波咕嚕米諾塔奇莫拉卡斐多尼薩維烏里歐芭庫蘭索皮瓦帝娜普洛'.split('');

export class World {
  constructor(seed = 1) {
    Object.assign(this, { seed, t: 0, tick_: 0, next: 1, tide: 0, tideAt: TIDE, bodies: new Map(), tribes: new Map(), points: [], news: [], jobs: [], sites: new Map(), kinds: new Map(), letters: [] });
    Object.assign(this, makeLand(seed)); this.hp = new Float32Array(N); this.own = new Uint8Array(N); this.lm = new Uint8Array(N); this.ln = new Uint8Array(N); this.lp = new Uint16Array(N); this.lo = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (this.wall[i]) this.hp[i] = M[this.wall[i]].hard * 6;
    this.wake(seed); this.lay(); for (let n = 0; n < 34; n++) this.wildOne();
  }
  /** Things that are worked out again rather than saved. */
  wake(seed) { this.r = rng(seed); this.occ = new Int32Array(N); this.fields = new Map(); this.walls = 1; this.out = { cells: new Set(), fx: [], born: [], gone: [], say: [] }; this.room(); }
  static load(o) { const w = Object.assign(Object.create(World.prototype), o); w.wake(w.seed + w.tick_); w.crowd(); return w; }
  save() { const { r, occ, fields, out, clear, onNote, ...o } = this; return o; }

  // --- telling
  tell(text, o = {}) { const e = { t: Math.round(this.t), text, ...o }; this.news.push(e); if (this.news.length > 400) this.news.splice(0, 100); this.out.say.push(e); return e; }
  /** Something a tribe would notice; it can be what the agent asked to be woken by. */
  note(c, kind, text) { const q = this.tribes.get(c); if (!q) return; q.notes.push({ t: Math.round(this.t), kind, text }); if (q.notes.length > 120) { q.notes.splice(0, 40); q.read = Math.max(0, q.read - 40); } this.onNote?.(q, kind); }
  life(b, text) { b.story.push([Math.round(this.t), text]); if (b.story.length > 14) b.story.splice(1, 1); }
  whose(b) { return b.c ? `${this.tribes.get(b.c)?.name ?? '散了的族'}的${b.name}` : `野生的${b.kind}「${b.name}」`; }
  friend(a, b) { return a === b || (!!a && !!b && (this.tribes.get(a)?.friends ?? []).includes(b)); }

  // --- ground
  cell(i) { this.out.cells.add(i); }
  room() { // how far each cell is from the nearest thing standing, up to 4
    const c = this.clear = new Uint8Array(N).fill(4); const q = []; for (let i = 0; i < N; i++) if (this.wall[i]) { c[i] = 0; q.push(i); }
    for (const i of q) { if (c[i] >= 3) continue; const x = i % W, y = (i - x) / W; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if (inside(x + u, y + v)) { const n = i + u + v * W; if (c[n] > c[i] + 1) { c[n] = c[i] + 1; q.push(n); } } }
    this.fields.clear(); this.stale = false;
  }
  stand(i, m, own = 0) { this.wall[i] = m; this.hp[i] = M[m].hard * 6; this.own[i] = own; if (this.lm[i]) this.spill(i); this.stale = true; this.cell(i); }
  fall(i, loose = true) { const m = this.wall[i]; if (!m) return; this.wall[i] = 0; this.hp[i] = 0; this.own[i] = 0; this.stale = true; this.cell(i); if (loose) this.drop(i % W, Math.floor(i / W), m); }
  spill(i) { const m = this.lm[i], n = this.ln[i], o = this.lo[i]; this.lm[i] = this.ln[i] = this.lp[i] = 0; for (let k = 0; k < n; k++) this.drop(i % W, Math.floor(i / W), m, o); }
  /** Lays a loose block at the nearest cell that will take it. */
  drop(x, y, m, own = 0, point = 0) {
    for (let r = 0; r < 7; r++) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { if (Math.max(Math.abs(u), Math.abs(v)) !== r || !inside(x + u, y + v)) continue; const i = idx(x + u, y + v); if (this.wall[i] || !this.ground[i] || (this.lm[i] && (this.lm[i] !== m || this.ln[i] >= 4 || this.lp[i] !== point))) continue; this.lm[i] = m; this.ln[i]++; this.lp[i] = point; this.lo[i] = own; this.cell(i); return i; }
    return -1;
  }
  take(i) { const m = this.lm[i]; if (!m) return 0; const p = this.lp[i]; if (--this.ln[i] === 0) { this.lm[i] = 0; this.lp[i] = 0; this.lo[i] = 0; } this.cell(i); if (p) { const q = this.points.find((s) => s.id === p); if (q && --q.left === 0) { this.tell(`${q.name}被拿完了`, { x: q.x, y: q.y, kind: 'empty' }); for (const c of this.tribes.values()) if (c.known[p]) { delete c.known[p]; this.note(c.id, 'empty', `${q.name}被拿完了`); } } } return m; }
  bearing(x, y) { const u = x < W / 3 ? '西' : x > (2 * W) / 3 ? '東' : '', v = y < H / 3 ? '北' : y > (2 * H) / 3 ? '南' : ''; return u + v || '中央'; }
  call(name) { let n = 1, o = name; while (this.points.some((p) => p.name === o)) o = `${name}${++n}`; return o; }
  /** The tide: every place blocks can be gathered sinks, and others rise somewhere else with other amounts. */
  lay() {
    for (let i = 0; i < N; i++) if (this.lp[i]) { this.lm[i] = this.ln[i] = this.lp[i] = 0; this.cell(i); }
    this.points = []; for (const c of this.tribes.values()) c.known = {};
    const pick = () => { const i = this.main[Math.floor(this.r() * this.main.length)]; return { x: i % W, y: Math.floor(i / W) }; };
    for (const [m, n, lo, hi] of LAID) for (let k = 0; k < n; k++) { let p = pick(); for (let t = 0; t < 30 && (this.wall[idx(p.x, p.y)] || this.points.some((q) => far(p, q) < 11)); t++) p = pick(); const want = Math.floor(lo + this.r() * (hi - lo)), id = this.next++ % 60000 || this.next++; let left = 0; for (let j = 0; j < want; j++) if (this.drop(p.x, p.y, m, 0, id) >= 0) left++; if (left) this.points.push({ id, m, ...p, left, all: left, name: this.call(`${this.bearing(p.x, p.y)}${'邊'.repeat(this.bearing(p.x, p.y) !== '中央')}的${M[m].ch}堆`) }); }
    this.out.fx.push(['tide']); this.tide++;
  }

  // --- bodies
  name() { const p = () => SYL[Math.floor(this.r() * SYL.length)]; return p() + p() + (this.r() < 0.3 ? p() : ''); }
  make({ c = 0, kind, plan, x, y, e, ...o }) {
    const r = this.r, b = { id: this.next++, c, kind, name: this.name(), plan, hp: plan.map((p) => M[p[2]].hard * 3), x, y, dir: Math.floor(r() * 4), go: 0, bag: [], mood: 0.7, brave: r(), greedy: r(), lazy: r() * 0.7, curious: r(), fond: {}, born: this.t, story: [], act: null, say: '', next: this.t + r(), hit: 0, stuck: 0, dash: 0, last: 0, kills: 0, fed: 0, order: 0, ...o };
    this.feel(b); b.e = e ?? b.is.full * 0.75; this.bodies.set(b.id, b); this.out.born.push(b.id); return b;
  }
  /** What the parts it still has come to. */
  feel(b) { b.is = nature(b.plan.filter((_, i) => b.hp[i] > 0).map((p) => p[2])); b.r = Math.max(...b.plan.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))); b.fresh = true; }
  cells(b, x = b.x, y = b.y, d = b.dir) { const o = []; for (let i = 0; i < b.plan.length; i++) if (b.hp[i] > 0) { const p = b.plan[i], q = turn(p[0], p[1], d); o.push([x + q[0], y + q[1], i]); } return o; }
  fits(b, x, y, d) { for (const [u, v] of this.cells(b, x, y, d)) { if (!inside(u, v)) return false; const i = idx(u, v); if (this.wall[i]) return false; if (!this.ground[i] && !b.is.floats) return false; } return true; }
  crowd() { this.occ.fill(0); for (const b of this.bodies.values()) for (const [x, y] of this.cells(b)) if (inside(x, y)) this.occ[idx(x, y)] = b.id; }
  at(x, y) { return inside(x, y) ? this.bodies.get(this.occ[idx(x, y)]) : undefined; }
  put(b, x, y, d) { for (const [u, v] of this.cells(b)) if (inside(u, v) && this.occ[idx(u, v)] === b.id) this.occ[idx(u, v)] = 0; b.x = x; b.y = y; b.dir = d; for (const [u, v] of this.cells(b)) if (inside(u, v)) this.occ[idx(u, v)] = b.id; }
  hurt(b, i, n, by) {
    if (!this.bodies.has(b.id) || b.hp[i] <= 0) return; b.hp[i] -= n; b.hit = this.t; b.mood = Math.max(0, b.mood - 0.01);
    if (by && by.id !== b.id) b.foe = by.id; const [x, y] = this.where(b, i); this.out.fx.push(['h', x, y]);
    if (b.c && this.t - (b.cried ?? -99) > 20) { b.cried = this.t; this.note(b.c, 'hurt', `${b.name}（${b.kind}）在 (${b.x},${b.y}) 被${by ? this.whose(by) : '什麼東西'}打傷`); }
    if (b.hp[i] > 0) return; if (i === 0) return this.die(b, by === b ? '把自己炸死了' : by ? `被${this.whose(by)}殺死` : '被炸死', by === b ? null : by); this.lose(b, i);
    const keep = new Set(joined(b.plan, (j) => b.hp[j] > 0)); for (let j = 1; j < b.plan.length; j++) if (b.hp[j] > 0 && !keep.has(j)) this.lose(b, j); this.feel(b);
  }
  where(b, i) { const q = turn(b.plan[i][0], b.plan[i][1], b.dir); return [b.x + q[0], b.y + q[1]]; }
  lose(b, i, loose = true) { const [x, y] = this.where(b, i); b.hp[i] = 0; if (loose) this.drop(x, y, b.plan[i][2]); }
  die(b, why, by) {
    if (!this.bodies.delete(b.id)) return; for (const [x, y, i] of this.cells(b)) this.drop(x, y, i ? b.plan[i][2] : FLESH); for (const m of b.bag) this.drop(b.x, b.y, m); this.out.gone.push(b.id);
    if (by) { by.kills++; this.life(by, `殺死了${this.whose(b)}`); } const q = this.tribes.get(b.c); if (b.c || by?.c) this.tell(`${this.whose(b)}${why}`, { x: b.x, y: b.y, c: b.c, kind: 'death' });
    if (q) { this.note(b.c, 'death', `${b.name}（${b.kind}）在 (${b.x},${b.y}) ${why}`); for (const k of this.bodies.values()) if (k.c === b.c && far(k, b) < 12) k.mood = Math.max(0, k.mood - 0.06); }
    if (b.nest && q) { for (const [m, n] of Object.entries(q.stock)) if (this.nests(b.c).length === 0) { for (let k = 0; k < n; k++) this.drop(b.x, b.y, +m); q.stock[m] = 0; } this.tell(`${q.name}的巢被毀了`, { x: b.x, y: b.y, kind: 'fall', big: true }); }
    if (q && ![...this.bodies.values()].some((k) => k.c === b.c)) { q.over = Math.round(this.t); this.tell(`${q.name}一隻也不剩了`, { kind: 'end', big: true }); this.note(q.id, 'end', '你的族一隻也不剩了。你還能看，也能跟別人說話。'); }
  }
  nests(c) { return [...this.bodies.values()].filter((b) => b.c === c && b.nest); }
  wildOne() { const i = this.main[Math.floor(this.r() * this.main.length)], k = this.r() < 0.6 && this.kinds.size ? [...this.kinds.values()][Math.floor(this.r() * this.kinds.size)] : this.species(this.sprout(3 + Math.floor(this.r() * 4))); const b = this.make({ kind: k.name, plan: k.plan, x: i % W, y: Math.floor(i / W) }); if (!this.fits(b, b.x, b.y, b.dir)) { this.bodies.delete(b.id); this.out.born.pop(); } }
  species(plan) { const n = { name: `${this.name()}獸`, plan, t: Math.round(this.t) }; this.kinds.set(n.name, n); if (this.kinds.size > 60) for (const k of this.kinds.keys()) if (this.kinds.size > 40 && k !== n.name && ![...this.bodies.values()].some((b) => b.kind === k)) this.kinds.delete(k); return n; }
  /** A body of its own accord: one more part somewhere on the edge of what is there. */
  sprout(n, plan = [[0, 0, HEART]]) { plan = plan.map((p) => [...p]); const r = this.r; for (let t = 0; t < 40 && plan.length < n; t++) { const p = plan[Math.floor(r() * plan.length)], [a, b] = DIRS[Math.floor(r() * 4)], x = p[0] + a, y = p[1] + b; if (Math.abs(x) > 2 || Math.abs(y) > 2 || plan.some((q) => q[0] === x && q[1] === y)) continue; plan.push([x, y, r() < 0.55 ? FLESH : [WOOD, STONE, IRON, IRON, GUM, MAGNET, SPRING, EMBER, EYE, CLOCK][Math.floor(r() * 10)]]); } return plan; }
  split(b) { // the wild ones have young, and now and then the young are not quite like them
    let plan = b.plan, kind = b.kind; if (this.r() < 0.22) { plan = this.r() < 0.35 && plan.length > 3 ? plan.slice(0, -1) : this.sprout(Math.min(14, plan.length + 1), plan); kind = this.species(plan).name; this.tell(`野外出現了新的東西：${kind}`, { x: b.x, y: b.y, kind: 'species' }); }
    b.fed = 0; b.e *= 0.6; const k = this.make({ kind, plan, x: b.x, y: b.y, dir: b.dir, e: b.e }); this.life(k, `${b.name}生下了牠`); this.life(b, `生下了${k.name}`); this.out.fx.push(['n', b.x, b.y]);
  }

  // --- the tremor: how blocks set each other off
  /** Starts at a cell and passes outward. `b` is the body it runs through, or null for things that stand. */
  shock(x, y, b, from = null) {
    const get = (u, v) => { if (!inside(u, v)) return 0; if (!b) return this.wall[idx(u, v)]; const p = this.cells(b).find((c) => c[0] === u && c[1] === v); return p ? b.plan[p[2]][2] : 0; }, part = (u, v) => (b ? this.cells(b).find((c) => c[0] === u && c[1] === v)?.[2] ?? -1 : -1), seen = new Set([idx(x, y)]), q = [[x, y]], todo = []; if (from !== null) seen.add(from);
    for (const [u, v] of q) for (const [a, c] of DIRS) { const X = u + a, Y = v + c, i = inside(X, Y) ? idx(X, Y) : -1; if (i < 0 || seen.has(i)) continue; const m = get(X, Y); if (!m) continue; seen.add(i); if (m === IRON) q.push([X, Y]); else if (m > FLESH - 1) todo.push([m, X, Y, a, c, idx(u, v)]); if (seen.size > 90) break; }
    if (!todo.length) return false; this.out.fx.push(['z', q.map((p) => idx(p[0], p[1])).concat(todo.map((p) => idx(p[1], p[2])))]);
    const own = b ? b.c : this.own[idx(x, y)], src = { c: own, id: b?.id ?? 0, body: b };
    for (const [m, X, Y, a, c, f] of todo) { if (b && !this.bodies.has(b.id)) return true; if (get(X, Y) !== m) continue;
      if (m === SPRING) this.spring(X, Y, a, c, src, get); else if (m === CLOCK) this.wait(1.6, { do: 'shock', x: X, y: Y, b: b?.id ?? 0, from: f, i: part(X, Y), f: b ? part(f % W, Math.floor(f / W)) : -1 }); else if (m === FLESH) { if (b) b.dash = this.t + 1.2; } else this.burst(m, X, Y, src, b); }
    return true;
  }
  wait(s, j) { if (j.do === 'shock' && this.jobs.some((k) => k.do === 'shock' && k.b === j.b && (j.b ? k.i === j.i : k.x === j.x && k.y === j.y))) return; if (this.jobs.length < 400) this.jobs.push({ at: this.t + s, ...j }); }
  gone(x, y, b) { if (!b) return this.fall(idx(x, y), false); const p = this.cells(b).find((c) => c[0] === x && c[1] === y); if (p) { this.lose(b, p[2], false); this.feel(b); } }
  strange(src, b) { return b.id !== src.id && !(src.c && this.friend(src.c, b.c)); }
  /** What a block does when the tremor reaches it, wherever it happens to be. */
  burst(m, x, y, src, b = null) {
    if (m === EMBER) { this.gone(x, y, b); return this.boom(x, y, 2, src); }
    if (m === GUM) { this.out.fx.push(['g', x, y]); for (const k of this.near(x, y, 2)) if (this.strange(src, k)) k.stuck = this.t + 4; }
    if (m === MAGNET) { this.out.fx.push(['m', x, y]); for (const k of this.near(x, y, 7)) if (this.strange(src, k) && !k.nest) this.shove(k, Math.sign(x - k.x), Math.sign(y - k.y), Math.min(4, far(k, { x, y }) - 1 - k.r)); for (let v = -6; v <= 6; v++) for (let u = -6; u <= 6; u++) if ((Math.abs(u) > 1 || Math.abs(v) > 1) && inside(x + u, y + v)) { const i = idx(x + u, y + v), o = this.lo[i]; if (this.lm[i] && this.r() < 0.5) { const t = this.take(i); this.drop(x + Math.sign(u) * (Math.abs(u) >> 1), y + Math.sign(v) * (Math.abs(v) >> 1), t, o); } } }
  }
  near(x, y, r) { const o = []; for (const b of this.bodies.values()) if (Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) <= r + b.r && this.cells(b).some((c) => Math.max(Math.abs(c[0] - x), Math.abs(c[1] - y)) <= r)) o.push(b); return o; }
  /** Moves a body without its leave, until something stops it. */
  shove(b, a, c, n, over = false) { let x = b.x, y = b.y; const s = [x, y]; for (let k = 1; k <= n; k++) { const X = b.x + a * k, Y = b.y + c * k; if (this.fits(b, X, Y, b.dir)) { x = X; y = Y; } else if (!over) break; } if (x === s[0] && y === s[1]) return false; this.put(b, x, y, b.dir); b.jump = true; b.act = null; return true; }
  spring(x, y, a, c, src, get) {
    const row = []; for (let k = 1; k <= 4; k++) { const m = get(x + a * k, y + c * k); if (!m || m === HEART || m === EYE || (k === 1 && m === SPRING)) break; row.push(m); }
    if (row.length) { row.forEach((_, k) => this.gone(x + a * (k + 1), y + c * (k + 1), src.body)); return this.fling(row, x + a * row.length, y + c * row.length, a, c, src); }
    const o = this.at(x + a, y + c) ?? this.at(x + 2 * a, y + 2 * c); this.out.fx.push(['s', x, y]);
    if (o && this.strange(src, o)) { if (!o.nest && this.shove(o, a, c, Math.max(2, Math.round(18 / o.is.w)), true)) { this.hurt(o, 0, 1, src.body); o.stuck = this.t + 1; } return; }
    const i = inside(x + a, y + c) ? idx(x + a, y + c) : -1; if (i >= 0 && this.lm[i]) { const m = this.take(i); return this.fling([m], x + a, y + c, a, c, src); }
    if (src.body && !src.body.nest) this.shove(src.body, -a, -c, Math.max(2, Math.round(26 / src.body.is.w)), true); // nothing there to throw, so it is itself that goes
  }
  fling(row, x, y, a, c, src) {
    const w = row.reduce((s, m) => s + M[m].w, 0), n = Math.round(4 + 14 / (0.6 + w)); let X = x, Y = y, hit = null; const s = [x, y];
    for (let k = 0; k < n; k++) { const u = X + a, v = Y + c; if (!inside(u, v)) break; X = u; Y = v; const o = this.at(u, v); if (o && this.strange(src, o)) { hit = o; break; } if (this.wall[idx(u, v)]) break; }
    const hard = row.reduce((q, m) => q + M[m].hard, 0); this.out.fx.push(['t', row, s[0], s[1], X, Y]);
    if (hit) { const p = this.cells(hit).find((q) => q[0] === X && q[1] === Y); if (p) this.hurt(hit, p[2], hard * 0.8, src.body); } else if (this.wall[idx(X, Y)]) this.batter(idx(X, Y), hard);
    let late = 0.4; for (let k = row.length - 1; k >= 0; k--) { const m = row[k]; if (m === CLOCK) late += 1.6; if ([EMBER, GUM, MAGNET, SPRING].includes(m)) this.wait(late, { do: 'land', m, x: X, y: Y, c: src.c, id: src.id, a, k: c }); if (m !== EMBER) this.drop(X - a, Y - c, m, src.c); }
  }
  batter(i, n) { if (!this.wall[i]) return; this.hp[i] -= n; const x = i % W, y = (i - x) / W; this.out.fx.push(['k', x, y]); if (this.hp[i] <= 0) this.fall(i); }
  boom(x, y, r, src) {
    const q = [[x, y]], seen = new Set([idx(x, y)]); for (const [X, Y] of q) { this.out.fx.push(['b', X, Y, r]);
      for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { if (u * u + v * v > r * r + 1 || !inside(X + u, Y + v)) continue; const i = idx(X + u, Y + v), d = 10 - 2.6 * Math.hypot(u, v); if (this.wall[i] === EMBER) { this.fall(i, false); if (!seen.has(i)) { seen.add(i); q.push([X + u, Y + v]); } } else if (this.wall[i]) this.batter(i, d * 1.6); if (this.lm[i] === EMBER) { while (this.lm[i]) this.take(i); if (!seen.has(i)) { seen.add(i); q.push([X + u, Y + v]); } }
        const b = this.at(X + u, Y + v); if (!b) continue; const p = this.cells(b).find((c) => c[0] === X + u && c[1] === Y + v); if (!p) continue; if (b.plan[p[2]][2] === EMBER) { this.lose(b, p[2], false); this.feel(b); if (!seen.has(i)) { seen.add(i); q.push([X + u, Y + v]); } } else this.hurt(b, p[2], d, src.body); }
      if (q.length > 60) break; }
    if (q.length > 3) this.tell(`${this.bearing(x, y)}一連炸了 ${q.length} 下`, { x, y, kind: 'boom', big: q.length > 6 });
  }

  // --- time
  tick() {
    this.tick_++; this.t += DT; const { t } = this; if (this.stale) this.room(); this.crowd();
    if (this.jobs.length) { const due = this.jobs.filter((j) => j.at <= t); if (due.length) this.jobs = this.jobs.filter((j) => j.at > t); for (const j of due) if (j.do === 'land') { const src = { c: j.c, id: j.id, body: this.bodies.get(j.id) }; if (j.m === EMBER) this.boom(j.x, j.y, 2, src); else if (j.m === SPRING) { for (const k of this.near(j.x, j.y, 1)) if (this.strange(src, k) && !k.nest) this.shove(k, j.a, j.k, 4, true); this.out.fx.push(['s', j.x, j.y]); } else this.burst(j.m, j.x, j.y, src); } else { const b = this.bodies.get(j.b); if (j.b && !b) continue; if (!j.b && this.wall[idx(j.x, j.y)] !== CLOCK) continue; if (b) { if (!(b.hp[j.i] > 0)) continue; const [x, y] = this.where(b, j.i), f = j.f >= 0 ? this.where(b, j.f) : null; if (inside(x, y)) this.shock(x, y, b, f && inside(...f) ? idx(...f) : null); } else this.shock(j.x, j.y, null, j.from); } }
    if (this.tick_ % HZ === 0) this.second();
    for (const b of [...this.bodies.values()]) { if (!this.bodies.has(b.id)) continue; if (t >= b.next) { b.next = t + 0.7 + this.r() * 0.6; think(this, b); } act(this, b); }
  }
  second() {
    const { t } = this;
    if (t >= this.tideAt - 30 && !this.warned) { this.warned = true; this.tell('地面在微微震動，散落的方塊快要沉下去了', { kind: 'tide' }); for (const c of this.tribes.keys()) this.note(c, 'tide', '再三十秒左右，所有資源點會沉下去，換到別的地方'); }
    if (t >= this.tideAt) { this.tideAt = t + TIDE; this.warned = false; this.lay(); this.tell('大地換了一輪：舊的資源點沉了，新的在別處冒出來', { kind: 'tide', big: true }); for (const c of this.tribes.keys()) this.note(c, 'tide', '資源點全部換了地方，數量也不同了'); }
    let wild = 0; const kinds = {}; for (const b of this.bodies.values()) if (!b.c) { wild++; kinds[b.kind] = (kinds[b.kind] ?? 0) + 1; }
    for (const b of [...this.bodies.values()]) {
      if (!this.bodies.has(b.id)) continue; b.e -= b.nest ? 0 : 0.05 + b.is.w * 0.014; // living costs something, and more the heavier
      if (b.e <= 0) { this.die(b, '餓死了'); continue; }
      if (t - b.hit > 12) for (let i = 0; i < b.hp.length; i++) if (b.hp[i] > 0) b.hp[i] = Math.min(M[b.plan[i][2]].hard * 3, b.hp[i] + 0.15);
      if (!b.c && b.fed >= b.plan.length && b.e > b.is.full * 0.6 && wild < WILD && kinds[b.kind] < 14) { this.split(b); wild++; kinds[b.kind]++; } // a body is made of what has been eaten, and too many of one kind crowd each other out
      if (b.plan.some((p, i) => p[2] === EYE && b.hp[i] > 0) && t - (b.saw ?? 0) >= 1.5 && [...this.around(b.x, b.y, 7)].some((k) => this.strange({ c: b.c, id: b.id }, k) && (b.c || k.c || k.kind !== b.kind))) { b.saw = t; for (const [x, y, i] of this.cells(b)) if (b.plan[i][2] === EYE) { this.shock(x, y, b); if (!this.bodies.has(b.id)) break; } }
    }
    if (wild < 14) this.wildOne();
    for (let i = 0; i < N; i++) if (this.wall[i] === EYE) { const x = i % W, y = (i - x) / W; for (const k of this.around(x, y, 5)) if (this.strange({ c: this.own[i], id: 0 }, k)) { this.shock(x, y, null); break; } }
    for (const c of this.tribes.values()) this.grow(c);
    if (this.r() < 0.004) { const p = this.points[Math.floor(this.r() * this.points.length)]; if (p) { this.tell(`天上掉下一塊火石，砸在${p.name}附近`, { x: p.x, y: p.y, kind: 'sky', big: true }); this.boom(p.x + Math.floor(this.r() * 9) - 4, p.y + Math.floor(this.r() * 9) - 4, 4, { c: 0, id: 0 }); } }
  }
  *around(x, y, r) { for (const b of this.bodies.values()) if (Math.abs(b.x - x) <= r && Math.abs(b.y - y) <= r) yield b; }
  /** A nest brings up whatever its tribe has asked to keep, when it has the blocks. */
  grow(c) {
    const nests = this.nests(c.id); if (!nests.length) return; if (this.tick_ % (HZ * 15) === 0 && (c.stock[FLESH] ?? 0) < 12) c.stock[FLESH] = (c.stock[FLESH] ?? 0) + 1; // a rooted heart draws a little from the ground, so a tribe is not finished until its nest is
    for (const n of nests) { n.e = n.is.full; for (let i = 1; i < n.plan.length; i++) if (n.hp[i] <= 0 && this.t - n.hit > 10 && (c.stock[n.plan[i][2]] ?? 0) > 0 && this.r() < 0.2) { c.stock[n.plan[i][2]]--; n.hp[i] = M[n.plan[i][2]].hard * 3; this.feel(n); } }
    if (c.egg) { if (this.t < c.egg.at) return; const n = nests.find((q) => q.id === c.egg.nest) ?? nests[0], d = c.designs[c.egg.kind]; c.egg = null; if (d) { const b = this.make({ c: c.id, kind: d.name, plan: d.plan, x: n.x, y: n.y + n.r + 1 }); for (let k = 0; k < 30 && !this.fits(b, b.x, b.y, b.dir); k++) { b.x = n.x + Math.floor(this.r() * 9) - 4; b.y = n.y + Math.floor(this.r() * 9) - 4; } c.made++; d.made++; this.life(b, `在${c.name}的巢裡長出來`); this.out.fx.push(['n', b.x, b.y]); if (d.made === 1) this.tell(`${c.name}長出了第一隻「${d.name}」`, { x: b.x, y: b.y, c: c.id, kind: 'new', big: true, shape: drawShape(d.plan) }); this.note(c.id, 'born', `長出一隻${d.name}，叫${b.name}`); } return; }
    const mine = [...this.bodies.values()].filter((b) => b.c === c.id); if (mine.length >= MOST) return;
    for (const d of Object.values(c.designs).reverse()) { if (mine.filter((b) => b.kind === d.name).length >= d.keep) continue; const need = count(d.plan.map((p) => (p[2] === HEART ? FLESH : p[2]))); need[FLESH] = (need[FLESH] ?? 0) + 1; if (Object.entries(need).some(([m, n]) => (c.stock[m] ?? 0) < n)) continue; for (const [m, n] of Object.entries(need)) c.stock[m] -= n; c.egg = { kind: d.name, at: this.t + 3 + d.plan.length * 1.2, nest: nests[Math.floor(this.r() * nests.length)].id }; return; }
  }

  // --- tribes
  found(name) {
    let id = 1; while (this.tribes.has(id)) id++; if (id > 200) throw new Refused('世界滿了'); const others = [...this.bodies.values()].filter((b) => b.nest); let p = null;
    for (let gap = 40; !p && gap >= 0; gap -= 8) for (let k = 0; k < 80 && !p; k++) { const i = this.main[Math.floor(this.r() * this.main.length)], q = { x: i % W, y: Math.floor(i / W) }; if (this.clear[i] >= 3 && others.every((b) => far(b, q) >= gap)) p = q; }
    if (!p) throw new Refused('找不到落腳的地方'); const F = FLESH, S = STONE, nest = [[0, 0, HEART], [0, -1, F], [1, 0, F], [0, 1, F], [-1, 0, F], [1, -1, S], [1, 1, S], [-1, 1, S], [-1, -1, S]], small = [[0, 0, HEART], [0, 1, F], [1, 0, F], [0, -1, WOOD]], horn = [[0, 0, HEART], [0, 1, F], [1, 0, F], [-1, 0, F], [0, -1, IRON]];
    const c = { id, name, x: p.x, y: p.y, born: Math.round(this.t), stock: { [F]: 26, [WOOD]: 14, [S]: 12, [IRON]: 8, [GUM]: 3, [SPRING]: 3, [EMBER]: 3, [EYE]: 2, [CLOCK]: 1, [MAGNET]: 1 }, designs: { 小工: { name: '小工', plan: small, keep: 5, made: 4, t: 0 }, 守衛: { name: '守衛', plan: horn, keep: 2, made: 1, t: 0 } }, orders: [], notes: [], known: {}, met: {}, places: {}, friends: [], egg: null, made: 0, talk: [], over: 0, read: 0 };
    this.tribes.set(id, c); this.make({ c: id, kind: '巢', plan: nest, x: p.x, y: p.y, dir: 0, nest: true }); for (let k = 0; k < 4; k++) { const b = this.make({ c: id, kind: '小工', plan: small, x: p.x + (k % 2 ? 3 : -3), y: p.y + (k < 2 ? 3 : -3) }); this.life(b, `跟著${name}一起來到這裡`); }
    this.tell(`${name}在${this.bearing(p.x, p.y)}落了腳`, { x: p.x, y: p.y, c: id, kind: 'found', big: true }); return c;
  }
}
