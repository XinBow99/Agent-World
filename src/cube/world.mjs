import { M, HEART, CELL, SHELL, BRAIN, EYE, DIRS, turn, nature, joined, count, drawShape, Refused } from './stuff.mjs';
import { W, H, N, G, idx, inside, far, rng, makeLand } from './land.mjs'; import { rec, Slip } from './tongue.mjs'; import { brick, shot, launch, SHOTS, BRICKS } from './craft.mjs';
import { think, act, find } from './mind.mjs';
export const HZ = 5, DT = 1 / HZ, TIDE = 300, WILD = 70, MOST = 40, SITE = 60; // ticks a second; seconds between tides; wild ones, a tribe's bodies, blocks in one plan at most
const LAID = [[CELL, 12, 26, 80], [SHELL, 5, 20, 60], [BRAIN, 5, 5, 14], [EYE, 4, 5, 12]]; // what, how many places, from, to
export const PLAIN = { m: 1, e: 0, v: 9, prog: 0 }; const shells = (o) => Object.values(o ?? {}).map((k) => k.prog);
const SYL = '阿波咕嚕米諾塔奇莫拉卡斐多尼薩維烏里歐芭庫蘭索皮瓦帝娜普洛'.split('');

export class World {
  constructor(seed = 1) {
    Object.assign(this, { seed, t: 0, tick_: 0, next: 1, tide: 0, tideAt: TIDE, bodies: new Map(), tribes: new Map(), points: [], news: [], shots: [], blasts: 0, sites: new Map(), kinds: new Map(), progs: new Map(), bricks: new Map() });
    Object.assign(this, makeLand(seed)); this.hp = new Float32Array(N); this.own = new Uint8Array(N); this.lm = new Uint8Array(N); this.ln = new Uint8Array(N); this.lp = new Uint16Array(N); this.lo = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (this.wall[i]) this.hp[i] = M[this.wall[i]].hard * 6;
    this.wake(seed); this.lay(); for (let n = 0; n < 34; n++) this.wildOne();
  }
  /** Bare ground with nobody on it, to try things out on. */
  static bare(seed = 1) { const w = Object.create(World.prototype); Object.assign(w, { seed, t: 0, tick_: 0, next: 1, tide: 0, tideAt: 1e9, bare: true, bodies: new Map(), tribes: new Map(), points: [], news: [], shots: [], blasts: 0, sites: new Map(), kinds: new Map(), progs: new Map(), bricks: new Map(), ground: new Uint8Array(N).fill(1), wall: new Uint8Array(N), main: new Int32Array([idx(80, 50)]), hp: new Float32Array(N), own: new Uint8Array(N), lm: new Uint8Array(N), ln: new Uint8Array(N), lp: new Uint16Array(N), lo: new Uint8Array(N) }); w.wake(seed); return w; }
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
  stand(i, m, own = 0, made = null) { this.bricks.delete(i); if (made?.prog && [...this.bricks.keys()].filter((k) => this.own[k] === own).length < BRICKS) this.bricks.set(i, { name: made.name, prog: made.prog, know: made.know, e: 0, sig: 0, next: 0, mem: Object.create(null), born: this.t }); this.wall[i] = m; this.hp[i] = M[m].hard * 6; this.own[i] = own; if (this.lm[i]) this.spill(i); this.stale = true; this.cell(i); }
  fall(i, loose = true) { const m = this.wall[i]; if (!m) return; this.bricks.delete(i); this.wall[i] = 0; this.hp[i] = 0; this.own[i] = 0; this.stale = true; this.cell(i); if (loose) this.drop(i % W, Math.floor(i / W), m); }
  spill(i) { const m = this.lm[i], n = this.ln[i], o = this.lo[i]; this.lm[i] = this.ln[i] = this.lp[i] = 0; for (let k = 0; k < n; k++) this.drop(i % W, Math.floor(i / W), m, o); }
  /** Lays a loose block at the nearest cell that will take it. */
  drop(x, y, m, own = 0, point = 0) {
    for (let r = 0; r < 7; r++) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { if (Math.max(Math.abs(u), Math.abs(v)) !== r || !inside(x + u, y + v)) continue; const i = idx(x + u, y + v); if (this.wall[i] || !this.ground[i] || (this.lm[i] && (this.lm[i] !== m || this.ln[i] >= 4 || this.lp[i] !== point))) continue; this.lm[i] = m; this.ln[i]++; this.lp[i] = point; this.lo[i] = own; this.cell(i); return i; }
    return -1;
  }
  take(i) { const m = this.lm[i]; if (!m) return 0; const p = this.lp[i]; if (--this.ln[i] === 0) { this.lm[i] = 0; this.lp[i] = 0; this.lo[i] = 0; } this.cell(i); if (p) { const q = this.points.find((s) => s.id === p); if (q && --q.left === 0) { this.tell(`${q.name}被拿完了`, { x: q.x, y: q.y, kind: 'empty' }); for (const c of this.tribes.values()) if (c.known[p]) { c.known[p].dry = true; this.note(c.id, 'empty', `${q.name}被拿完了`); } } } return m; }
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
    const r = this.r, b = { id: this.next++, c, kind, name: this.name(), role: '近戰', prog: 0, know: {}, mem: Object.create(null), plan, hp: plan.map((p) => M[p[2]].hard * 3), x, y, dir: Math.floor(r() * 4), go: 0, bag: [], mood: 0.7, brave: r(), greedy: r(), lazy: r() * 0.7, curious: r(), fond: {}, born: this.t, story: [], act: null, say: '', next: this.t + r(), hit: -99, dash: 0, kills: 0, fed: 0, order: 0, ...o };
    this.feel(b); b.e = e ?? b.is.full * 0.75; this.bodies.set(b.id, b); this.out.born.push(b.id); return b;
  }
  /** What the parts it still has come to. */
  feel(b) { b.is = nature(b.plan.filter((_, i) => b.hp[i] > 0).map((p) => p[2])); b.r = Math.max(...b.plan.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))); b.fresh = true; }
  cells(b, x = b.x, y = b.y, d = b.dir) { const o = []; for (let i = 0; i < b.plan.length; i++) if (b.hp[i] > 0) { const p = b.plan[i], q = turn(p[0], p[1], d); o.push([x + q[0], y + q[1], i]); } return o; }
  fits(b, x, y, d) { for (const [u, v] of this.cells(b, x, y, d)) { if (!inside(u, v)) return false; const i = idx(u, v); if (this.wall[i]) return false; if (!this.ground[i]) return false; } return true; }
  crowd() { this.occ.fill(0); for (const b of this.bodies.values()) for (const [x, y] of this.cells(b)) if (inside(x, y)) this.occ[idx(x, y)] = b.id; }
  at(x, y) { return inside(x, y) ? this.bodies.get(this.occ[idx(x, y)]) : undefined; }
  put(b, x, y, d) { for (const [u, v] of this.cells(b)) if (inside(u, v) && this.occ[idx(u, v)] === b.id) this.occ[idx(u, v)] = 0; if (x !== b.x || y !== b.y) { b.head = x > b.x ? 1 : x < b.x ? 3 : y > b.y ? 2 : 0; b.moved = this.t; } b.x = x; b.y = y; b.dir = d; for (const [u, v] of this.cells(b)) if (inside(u, v)) this.occ[idx(u, v)] = b.id; }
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
    if (!this.bodies.delete(b.id)) return; for (const [x, y, i] of this.cells(b)) this.drop(x, y, i ? b.plan[i][2] : CELL); for (const m of b.bag) this.drop(b.x, b.y, m); this.out.gone.push(b.id);
    if (by) { by.kills++; this.life(by, `殺死了${this.whose(b)}`); } const q = this.tribes.get(b.c); if (b.c || by?.c) this.tell(`${this.whose(b)}${why}`, { x: b.x, y: b.y, c: b.c, kind: 'death' });
    if (q) { this.note(b.c, 'death', `${b.name}（${b.kind}）在 (${b.x},${b.y}) ${why}`); for (const k of this.bodies.values()) if (k.c === b.c && far(k, b) < 12) k.mood = Math.max(0, k.mood - 0.06); }
    if (b.nest && q) { for (const [m, n] of Object.entries(q.stock)) if (this.nests(b.c).length === 0) { for (let k = 0; k < n; k++) this.drop(b.x, b.y, +m); q.stock[m] = 0; } this.tell(`${q.name}的巢被毀了`, { x: b.x, y: b.y, kind: 'fall', big: true }); }
    if (q && ![...this.bodies.values()].some((k) => k.c === b.c)) { q.over = Math.round(this.t); this.tell(`${q.name}一隻也不剩了`, { kind: 'end', big: true }); this.note(q.id, 'end', '你的族一隻也不剩了。你還能看，也能跟別人說話。'); }
  }
  nests(c) { return [...this.bodies.values()].filter((b) => b.c === c && b.nest); }
  wildOne() { const i = this.main[Math.floor(this.r() * this.main.length)], k = this.r() < 0.6 && this.kinds.size ? [...this.kinds.values()][Math.floor(this.r() * this.kinds.size)] : this.species(this.sprout(3 + Math.floor(this.r() * 4)), { role: this.r() < 0.3 ? '遠程' : '近戰' }); const b = this.make({ kind: k.name, plan: k.plan, role: k.role, prog: k.prog ?? 0, know: k.know ?? {}, x: i % W, y: Math.floor(i / W) }); if (!this.fits(b, b.x, b.y, b.dir)) { this.bodies.delete(b.id); this.out.born.pop(); } }
  species(plan, o) { const n = { name: `${this.name()}獸`, plan, ...o, t: Math.round(this.t) }; this.kinds.set(n.name, n); if (this.kinds.size > 60) for (const k of this.kinds.keys()) if (this.kinds.size > 40 && k !== n.name && ![...this.bodies.values()].some((b) => b.kind === k)) this.kinds.delete(k); return n; }
  /** A body of its own accord: one more part somewhere on the edge of what is there. */
  sprout(n, plan = [[0, 0, HEART]]) { plan = plan.map((p) => [...p]); const r = this.r; for (let t = 0; t < 40 && plan.length < n; t++) { const p = plan[Math.floor(r() * plan.length)], [a, b] = DIRS[Math.floor(r() * 4)], x = p[0] + a, y = p[1] + b; if (Math.abs(x) > 2 || Math.abs(y) > 2 || plan.some((q) => q[0] === x && q[1] === y)) continue; plan.push([x, y, r() < 0.55 ? CELL : [SHELL, SHELL, SHELL, BRAIN, EYE][Math.floor(r() * 5)]]); } return plan; }
  split(b) { // the wild ones have young, and now and then the young are not quite like them
    let plan = b.plan, kind = b.kind; if (this.r() < 0.22) { plan = this.r() < 0.35 && plan.length > 3 ? plan.slice(0, -1) : this.sprout(Math.min(14, plan.length + 1), plan); kind = this.species(plan, { role: b.role, prog: b.prog, know: b.know }).name; this.tell(`野外出現了新的東西：${kind}`, { x: b.x, y: b.y, kind: 'species' }); }
    b.fed = 0; b.e *= 0.6; const k = this.make({ kind, plan, role: b.role, prog: b.prog, know: b.know, x: b.x, y: b.y, dir: b.dir, e: b.e }); this.life(k, `${b.name}生下了牠`); this.life(b, `生下了${k.name}`); this.out.fx.push(['n', b.x, b.y]);
  }

  // --- what programs lead to
  might(b) { return b.is.might * (0.4 + 0.6 * (b.hp[0] / (M[HEART].hard * 3))) * (b.role === '遠程' ? 1.25 : 1); }
  speak(b, say) { if (b.say !== say) { b.say = say; b.said = true; } }
  ran(p, r) { p.runs++; if (r.short) p.short++; if (r.slip) { p.slip = r.slip; p.slips++; } }
  learnt(kind, name, code, c = 0) { const id = this.next++; this.progs.set(id, { id, c, kind, name, code, runs: 0, short: 0, slips: 0, slip: '' }); if (this.progs.size > 600) { const on = new Set([...this.bodies.values()].flatMap((b) => [b.prog, ...shells(b.know)]).concat([...this.kinds.values()].flatMap((k) => [k.prog, ...shells(k.know)]), [...this.bricks.values()].flatMap((q) => [q.prog, ...shells(q.know)]), [...this.tribes.values()].flatMap((q) => [...Object.values(q.designs).map((d) => d.prog), ...shells(q.shells), ...shells(q.bricks)]), this.shots.map((s) => s.prog))); for (const k of this.progs.keys()) if (!on.has(k) && k !== id) this.progs.delete(k); } return id; }
  find(x, y, R, ok) { return find(this, x, y, R, ok); }
  openNear(p) { return find(this, p.x, p.y, 8, (i) => this.ground[i] && this.clear[i] > 1) ?? p; }
  fire(b, name, x, y) { return this.shoot({ x: b.x, y: b.y, c: b.c, id: b.id, know: b.know, brain: b.plan.filter((p, i) => p[2] === BRAIN && b.hp[i] > 0).length, ready: b.loaded ?? 0, pay: (n) => (b.e > n + 4 ? ((b.e -= n), true) : false), load: (t) => { b.loaded = t; } }, name, x, y); }
  /** Throws one shot of a kind its thrower knows, if it is ready and can pay for it. */
  shoot(o, name, x, y) {
    const k = Object.hasOwn(o.know ?? {}, name) ? o.know[name] : name === '石彈' ? PLAIN : null; if (!k) throw new Slip(`不會射「${name}」。會的有：${[...Object.keys(o.know ?? {}), '石彈'].join('、')}`); if (this.t < o.ready || this.shots.length >= SHOTS) return false; const d = Math.hypot(x - o.x, y - o.y); if (d < 0.5 || !o.pay(launch(k))) return false;
    o.load(this.t + 0.5 + k.m * 0.25 + k.e * 0.04); this.shots.push({ id: this.next++, c: o.c, by: o.id, x: o.x, y: o.y, vx: ((x - o.x) / d) * k.v, vy: ((y - o.y) / d) * k.v, tx: x, ty: y, m: k.m, e: k.e, prog: k.prog, brain: o.brain, mem: Object.create(null), born: this.t, d: 0, gen: 0, path: [] }); this.out.fx.push(['f', o.x, o.y]); return true;
  }
  /** Every shot, four times a tick: it thinks, it moves, and it may meet something. */
  fly() {
    for (const s of this.shots) s.path = []; for (let k = 0; k < 4; k++) { const on = [], all = this.shots; this.shots = []; const meet = new Map();
      for (const s of all) { if (s.m <= 0) continue; s.sub = (k * DT) / 4; const now = this.shots.length; if (shot(this, s) === 'gone') { for (const n of this.shots.slice(now)) n.path = s.path.slice(); continue; } const ox = s.x, oy = s.y; s.x += (s.vx * DT) / 4; s.y += (s.vy * DT) / 4; s.d += Math.hypot(s.x - ox, s.y - oy); s.path.push(s.x, s.y); const X = Math.round(s.x), Y = Math.round(s.y); if (!inside(X, Y) || this.t - s.born > 8 || (Math.abs(s.vx) + Math.abs(s.vy) < 0.05 && !s.prog)) continue;
        const i = idx(X, Y), hard = s.m * Math.hypot(s.vx, s.vy) * 0.5, side = { x: Math.round(ox) !== X, y: Math.round(oy) !== Y }; if (!side.x && !side.y) side[Math.abs(s.vx) > Math.abs(s.vy) ? 'x' : 'y'] = true; const back = () => { s.x = ox; s.y = oy; };
        if (this.wall[i] && !(s.c && this.own[i] === s.c)) { const did = brick(this, i, rec({ kind: 'shot', dmg: hard, m: s.m, speed: Math.hypot(s.vx, s.vy), e: s.e }), s); if (did === 'bounce') { if (side.x) s.vx = -s.vx; if (side.y) s.vy = -s.vy; back(); s.c = this.own[i]; s.by = 0; s.born = this.t; this.out.fx.push(['x', X, Y]); on.push(s); continue; } if (!did) this.batter(i, hard); if (shot(this, s, { kind: 'wall', ...side }) === 'on') { back(); this.out.fx.push(['x', X, Y]); on.push(s); } continue; }
        const b = this.at(X, Y); if (b && this.strange({ c: s.c, id: s.by }, b)) { const p = this.cells(b).find((q) => q[0] === X && q[1] === Y); if (p) { this.hurt(b, p[2], hard, this.bodies.get(s.by)); if (shot(this, s, { kind: 'body', ...side }) === 'on') { back(); on.push(s); } continue; } }
        for (const n of [i, i - 1, i + 1, i - W, i + W]) { const o = meet.get(n); if (!o || o.m <= 0 || (s.c && this.friend(s.c, o.c)) || o.by === s.by || Math.hypot(o.x - s.x, o.y - s.y) > 0.8) continue; const q = Math.min(o.m, s.m); o.m -= q; s.m -= q; this.out.fx.push(['y', X, Y]); break; } // two shots that meet wear each other away
        if (s.m > 0.01) { on.push(s); meet.set(i, s); } }
      this.shots = on.filter((s) => s.m > 0.01).concat(this.shots); }
  }
  strange(src, b) { return b.id !== src.id && !(src.c && this.friend(src.c, b.c)); }
  /** Moves a body without its leave, until something stops it. */
  shove(b, a, c, n) { let x = b.x, y = b.y; const s = [x, y]; for (let k = 1; k <= n; k++) { const X = b.x + a * k, Y = b.y + c * k; if (!this.fits(b, X, Y, b.dir)) break; x = X; y = Y; } if (x === s[0] && y === s[1]) return false; this.put(b, x, y, b.dir); b.act = null; return true; }
  batter(i, n, kind = null) { if (!this.wall[i]) return; if (kind && brick(this, i, rec({ kind, dmg: n, m: 0, speed: 0, e: 0 }))) return; if (!this.wall[i]) return; this.hp[i] -= n; this.out.fx.push(['k', i % W, Math.floor(i / W)]); if (this.hp[i] <= 0) this.fall(i); }
  /** Lets go of energy all at once: how much there was says how wide and how hard. */
  boom(x, y, e, src) {
    if (e < 0.5) return; const r = Math.max(1, Math.min(4.5, Math.sqrt(e) * 0.6)), R = Math.ceil(r), by = this.bodies.get(src.id); this.out.fx.push(['b', x, y, +r.toFixed(1)]); this.blasts++;
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const d = Math.hypot(u, v); if (d > r || !inside(x + u, y + v)) continue; const n = e * 0.35 * (1 - d / (r + 1)), i = idx(x + u, y + v); if (this.wall[i]) this.batter(i, n, 'blast'); const b = this.at(x + u, y + v), p = b && this.cells(b).find((c) => c[0] === x + u && c[1] === y + v); if (p) this.hurt(b, p[2], n, by); }
  }

  // --- time
  tick() {
    this.tick_++; this.t += DT; const { t } = this; if (this.stale) this.room(); this.crowd();
    if (this.tick_ % HZ === 0) this.second();
    for (const b of [...this.bodies.values()]) { if (!this.bodies.has(b.id)) continue; if (t >= b.next) { b.next = t + 0.7 + this.r() * 0.6; think(this, b); } if (this.bodies.has(b.id)) act(this, b); }
    if (this.shots.length) this.fly();
    if (this.tick_ % 3 === 0 && this.bricks.size) { for (const q of this.bricks.values()) { q.sig = q.next; q.next = 0; } for (const i of [...this.bricks.keys()]) if (this.bricks.has(i)) brick(this, i); }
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
    }
    if (wild < 14 && !this.bare) this.wildOne();
    this.draw();
    for (const c of this.tribes.values()) this.grow(c);
    if (!this.bare && this.r() < 0.004) { const p = this.points[Math.floor(this.r() * this.points.length)]; if (p) { this.tell(`天上掉下一塊火石，砸在${p.name}附近`, { x: p.x, y: p.y, kind: 'sky', big: true }); this.boom(p.x + Math.floor(this.r() * 9) - 4, p.y + Math.floor(this.r() * 9) - 4, 60, { c: 0, id: 0 }); } }
  }
  /** Energy comes from holding ground: cells stood beside a place draw from it, shared among whoever has them there. */
  draw() {
    for (const c of this.tribes.values()) { c.gain = c.over ? 0 : 0.6 * Math.min(2, this.nests(c.id).length); c.store = 200; } // a rooted heart always finds a little
    for (let i = 0; i < N; i++) if (this.wall[i] === CELL && this.own[i]) { const c = this.tribes.get(this.own[i]); if (c) c.store += 20; }
    for (const p of this.points) { const n = {}; let all = 0; for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (inside(p.x + u, p.y + v)) { const i = idx(p.x + u, p.y + v); if (this.wall[i] === CELL && this.own[i]) { n[this.own[i]] = (n[this.own[i]] ?? 0) + 1; all++; } } p.held = Object.keys(n).map(Number); for (const [c, k] of Object.entries(n)) { const q = this.tribes.get(+c); if (q) q.gain += Math.min(k, (3 * k) / Math.max(3, all)); } }
    for (const c of this.tribes.values()) c.power = Math.min(c.store, c.power + c.gain); for (const [i, q] of this.bricks) { const c = this.tribes.get(this.own[i]), full = this.wall[i] === CELL ? 60 : 15; if (c && c.power > 15 && q.e < full) { const n = Math.min(2, full - q.e); q.e += n; c.power -= n; } }
  }
  *around(x, y, r) { for (const b of this.bodies.values()) if (Math.abs(b.x - x) <= r && Math.abs(b.y - y) <= r) yield b; }
  /** A nest brings up whatever its tribe has asked to keep, when it has the blocks. */
  grow(c) {
    const nests = this.nests(c.id); if (!nests.length) return; if ((c.stock[CELL] ?? 0) < 4 && c.power > 60) { c.power -= 40; c.stock[CELL] = (c.stock[CELL] ?? 0) + 1; } // energy can be set into cells, so a tribe is not finished until its nest is
    if (c.power < 40 && (c.stock[CELL] ?? 0) > 10) { c.stock[CELL]--; c.power += 25; } // and cells can be burnt for energy, at a loss
    for (const n of nests) { n.e = n.is.full; for (let i = 1; i < n.plan.length; i++) if (n.hp[i] <= 0 && this.t - n.hit > 10 && (c.stock[n.plan[i][2]] ?? 0) > 0 && this.r() < 0.2) { c.stock[n.plan[i][2]]--; n.hp[i] = M[n.plan[i][2]].hard * 3; this.feel(n); } }
    if (c.egg) { if (this.t < c.egg.at) return; const n = nests.find((q) => q.id === c.egg.nest) ?? nests[0], d = c.designs[c.egg.kind]; c.egg = null; if (d) { const b = this.make({ c: c.id, kind: d.name, plan: d.plan, role: d.role, prog: d.prog, know: structuredClone(c.shells), x: n.x, y: n.y + n.r + 1 }); for (let k = 0; k < 30 && !this.fits(b, b.x, b.y, b.dir); k++) { b.x = n.x + Math.floor(this.r() * 9) - 4; b.y = n.y + Math.floor(this.r() * 9) - 4; } c.made++; d.made++; this.life(b, `在${c.name}的巢裡長出來`); this.out.fx.push(['n', b.x, b.y]); if (d.made === 1) this.tell(`${c.name}長出了第一隻「${d.name}」`, { x: b.x, y: b.y, c: c.id, kind: 'new', big: true, shape: drawShape(d.plan) }); this.note(c.id, 'born', `長出一隻${d.name}，叫${b.name}`); } return; }
    const mine = [...this.bodies.values()].filter((b) => b.c === c.id); if (mine.length >= MOST) return;
    for (const d of Object.values(c.designs).reverse()) { if (mine.filter((b) => b.kind === d.name).length >= d.keep) continue; const need = count(d.plan.map((p) => (p[2] === HEART ? CELL : p[2]))); if (c.power < d.plan.length * 5 || Object.entries(need).some(([m, n]) => (c.stock[m] ?? 0) < n)) continue; for (const [m, n] of Object.entries(need)) c.stock[m] -= n; c.power -= d.plan.length * 5; c.egg = { kind: d.name, at: this.t + 3 + d.plan.length * 1.2, nest: nests[Math.floor(this.r() * nests.length)].id }; return; }
  }

  // --- tribes
  dry(p, r) { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (!inside(p.x + u, p.y + v) || !this.ground[idx(p.x + u, p.y + v)]) return false; return true; }
  /** Sets something that has ended up in water or rock down where it can stand. */
  settle(b) { if (this.fits(b, b.x, b.y, b.dir)) return true; for (let r = 1; r < 12; r++) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (Math.max(Math.abs(u), Math.abs(v)) === r && this.fits(b, b.x + u, b.y + v, b.dir)) { this.put(b, b.x + u, b.y + v, b.dir); return true; } return false; }
  found(name) {
    let id = 1; while (this.tribes.has(id)) id++; if (id > 200) throw new Refused('世界滿了'); const others = [...this.bodies.values()].filter((b) => b.nest); let p = null;
    for (let gap = 40; !p && gap >= 0; gap -= 8) for (let k = 0; k < 80 && !p; k++) { const i = this.main[Math.floor(this.r() * this.main.length)], q = { x: i % W, y: Math.floor(i / W) }; if (this.clear[i] >= 3 && this.dry(q, 4) && others.every((b) => far(b, q) >= gap)) p = q; }
    if (!p) throw new Refused('找不到落腳的地方'); const F = CELL, S = SHELL, nest = [[0, 0, HEART], [0, -1, F], [1, 0, F], [0, 1, F], [-1, 0, F], [1, -1, S], [1, 1, S], [-1, 1, S], [-1, -1, S]], small = [[0, 0, HEART], [0, 1, F], [1, 0, F]], horn = [[0, 0, HEART], [0, 1, F], [1, 0, F], [-1, 0, F], [0, -1, S]], sling = [[0, 0, HEART], [0, 1, F], [1, 0, F], [-1, 0, F], [0, -1, EYE]];
    const c = { id, name, x: p.x, y: p.y, born: Math.round(this.t), stock: { [F]: 40, [S]: 20, [BRAIN]: 4, [EYE]: 4 }, power: 200, gain: 0, store: 200, shells: {}, bricks: {}, designs: { 小工: { name: '小工', plan: small, role: '近戰', prog: 0, keep: 5, made: 4, t: 0 }, 守衛: { name: '守衛', plan: horn, role: '近戰', prog: 0, keep: 1, made: 1, t: 0 }, 射手: { name: '射手', plan: sling, role: '遠程', prog: 0, keep: 1, made: 1, t: 0 } }, orders: [], notes: [], known: {}, met: {}, places: {}, friends: [], egg: null, made: 0, talk: [], over: 0, read: 0 };
    this.tribes.set(id, c); this.make({ c: id, kind: '巢', plan: nest, x: p.x, y: p.y, dir: 0, nest: true }); for (let k = 0; k < 4; k++) { const b = this.make({ c: id, kind: '小工', plan: small, x: p.x + (k % 2 ? 3 : -3), y: p.y + (k < 2 ? 3 : -3) }); this.life(b, `跟著${name}一起來到這裡`); }
    this.tell(`${name}在${this.bearing(p.x, p.y)}落了腳`, { x: p.x, y: p.y, c: id, kind: 'found', big: true }); return c;
  }
}
