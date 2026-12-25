// The audience. It keeps a copy of how things stand, made from the world's news, and films it: twice a second everybody gets the key moments of what moved near where they look,
// and their browser works out what lies between. Nobody watching costs the world anything.
import { randomBytes } from 'node:crypto'; import zlib from 'node:zlib';
import { openRow, packRow } from '../web/stage.mjs'; import { WILD } from '../web/wild.mjs';
export const SIGHT = 650, REEL = 500;
const line = (e) => `data: ${JSON.stringify(e)}\n\n`, small = (e) => { const s = JSON.stringify(e); return s.length < 1500 ? `data: ${s}\n\n` : `data: {"z":"${zlib.deflateRawSync(s, { level: 5 }).toString('base64')}"}\n\n`; }, r3 = (v) => Math.round(v * 1000) / 1000, SLACK_P = [0.01, 0.01, 0.01, 0.01, 0.01, 0.01], SLACK_R = [9, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.005, 0.005, 0.005, 0, 0, 0, 0.02, 0.02];

/** Leaves out every moment that a straight line between its neighbours tells just as well. */
export function keys(l, slack) {
  const out = [l[0]]; for (let i = 0; i < l.length - 1;) { let j = i + 1; for (let k = i + 2; k < l.length; k++) { const [t0, a] = l[i], [t1, b] = l[k]; let ok = true; for (let q = i + 1; ok && q < k; q++) { const f = (l[q][0] - t0) / (t1 - t0 || 1), v = l[q][1]; for (let c = 0; c < v.length; c++) if (slack[c] === 0 ? v[c] !== a[c] : Math.abs(a[c] + (b[c] - a[c]) * f - v[c]) > slack[c]) { ok = false; break; } } if (!ok) break; j = k; } out.push(l[j]); i = j; } return out;
}
export class Hub {
  /** snapshot(): the world as it stands. shape(look): a packed model. */
  constructor({ snapshot, shape, onEyes = () => {} }) { Object.assign(this, { fetch: snapshot, shape, onEyes, run: null, seq: -1, queue: null, viewers: new Map(), tracks: new Map(), shown: new Map(), shot: null, t: 0, at: 0, from: 0 }); this.reel = setInterval(() => { try { this.film(); } catch (e) { console.error(e); } }, REEL); this.look = setInterval(() => this.onEyes(this.eyes()), 2000); this.reel.unref(); this.look.unref(); }
  eyes() { return [...this.viewers.values()].map(({ x, z }) => ({ x, z })); }
  async start() { this.queue = []; for (;;) try { const s = await this.fetch(); this.take(s); const q = this.queue; this.queue = null; this.tracks.clear(); this.all({ kind: 'hello', seq: this.seq }); for (const e of q) if (e.run === this.run && e.seq > this.seq) this.hear(e); return this; } catch (e) { if (this.closed) return this; console.error('觀看服務還拿不到世界：', e.message); await new Promise((r) => setTimeout(r, 1500)); } }
  take(s) { Object.assign(this, { run: s.run, seq: s.seq, seed: s.seed, t: s.t, at: s.t * 1000, from: s.t * 1000, gone: new Set(s.gone), agents: s.agents, names: s.names ?? {}, log: s.log, shot: null, ents: new Map(s.ents.map((e) => [e.id, { ...e, rows: new Map((e.rows ?? []).map((r) => [r[0], openRow(null, r)])) }])) }); }
  /** The world's news, in order. A gap means something was missed: then everything is fetched again. */
  hear(e) { if (this.queue) return void this.queue.push(e); if (e.run !== this.run || e.seq > this.seq + 1) { this.start(); this.queue.push(e); return; } if (e.seq <= this.seq) return; this.seq = e.seq; this.at = e.at ?? this.at; const { run, at, ...n } = e; this.ON[e.kind]?.call(this, e); if (e.kind === 'clock') n.watchers = this.viewers.size; if (e.kind !== 'move') this.all(n); }
  ON = {
    put({ e }) { this.cut(e.id); if (WILD.test(e.id)) this.gone.add(e.id); this.ents.set(e.id, { ...e, rows: new Map() }); }, drop({ id }) { this.cut(id); if (WILD.test(id)) this.gone.add(id); this.ents.delete(id); }, place({ id, p, r }) { this.cut(id, true); const e = this.ents.get(id); if (e) Object.assign(e, { p, r }); }, link({ id, parent, p, r }) { this.cut(id, true); const e = this.ents.get(id); if (e) Object.assign(e, { parent, p, r }); },
    err({ id, err }) { const e = this.ents.get(id); if (e) e.err = err; }, log({ t, text }) { this.log = [...this.log, { t, text }].slice(-60); }, names({ names }) { this.names = names; }, clock({ t, agents }) { this.t = t; this.agents = agents; },
    move({ m = [], n = [] }) { for (const [id, ...v] of m) { const e = this.ents.get(id); if (!e) continue; this.sample(id, null, [...e.p, ...e.r], v); e.p = v.slice(0, 3); e.r = v.slice(3); } for (const [id, rows] of n) { const e = this.ents.get(id); if (!e) continue; for (const q of rows) { const was = e.rows.get(q[0]), row = openRow(was, q); this.sample(id, q[0], was, row); e.rows.set(q[0], row); } } },
  };
  cut(id, place = false) { const t = this.tracks.get(id); if (place) t?.delete(null); else this.tracks.delete(id); }
  sample(id, part, was, v) { let t = this.tracks.get(id); if (!t) this.tracks.set(id, (t = new Map())); let l = t.get(part); if (!l) t.set(part, (l = was ? [[Math.max(this.from, this.at - 100), was]] : [])); const last = l.at(-1); if (last && this.at - last[0] > 160) l.push([this.at - 100, last[1]]); if (last && last[0] >= this.at) last[1] = v; else l.push([this.at, v]); }
  /** Where a thing is, or what carries it. */
  spot(id) { let e = this.ents.get(id); for (let n = 0; e?.parent && n < 50; n++) { const k = this.ents.get(e.parent.id); if (!k) break; e = k; } return e?.p; }
  film() {
    const from = this.from, tracks = this.tracks; this.from = this.at; if (!tracks.size || this.queue) return; this.tracks = new Map(); const shown = this.shown, next = (this.shown = new Map()); if (!this.viewers.size) return; const all = [], pick = (id, part, l, slack) => { const k = `${id}/${part}`, o = keys(l, slack); next.set(k, l.at(-1)[0]); if (o.length > 1 && o[0][0] - (shown.get(k) ?? -1e9) < 160) o.shift(); return o; }; // where the last film ended need not be told again
    for (const [id, t] of tracks) { const p = this.spot(id); if (!p) continue; const m = [], n = []; for (const [part, l] of t) if (part === null) m.push([id, ...pick(id, part, l, SLACK_P).map(([at, v]) => [Math.round(at - from), ...v.map(r3)])]); else { let was = null; n.push([id, part, ...pick(id, part, l, SLACK_R).map(([at, v]) => { const q = packRow(was, v); was = v; q[0] = Math.round(at - from); return q; })]); } all.push({ p, m, n }); }
    const made = new Map(); for (const [s, v] of this.viewers) { const x = Math.round(v.x / 64) * 64, z = Math.round(v.z / 64) * 64, k = `${x},${z}`; let l = made.get(k); if (l === undefined) { const m = [], n = []; for (const o of all) if (Math.abs(o.p[0] - x) < SIGHT && Math.abs(o.p[2] - z) < SIGHT) { m.push(...o.m); n.push(...o.n); } made.set(k, (l = m.length || n.length ? small({ kind: 'film', seq: this.seq, at: [from, this.at], m, n }) : null)); } if (l) this.tell(s, l); } // those looking at the same part share one message
  }
  tell(s, l) { if (s.writableLength > 2e7) s.destroy(); else s.write(l); } // someone too slow starts over
  all(e) { const l = line(e); for (const [s, v] of this.viewers) this.tell(s, e.kind === 'hello' ? line({ ...e, id: v.id }) : l); }
  join(s) { const v = { id: randomBytes(9).toString('base64url'), x: 0, z: 0 }; this.viewers.set(s, v); s.on('close', () => this.viewers.delete(s)); if (!this.queue) s.write(line({ kind: 'hello', seq: this.seq, id: v.id })); else s.write(': wait\n\n'); }
  /** Somebody looks elsewhere: tell them how things lie there, as far as they could not see it before. */
  here(id, x, z) { for (const [s, v] of this.viewers) if (v.id === id) { const m = [], n = [], in_ = (p, c) => Math.abs(p[0] - c.x) < SIGHT - 40 && Math.abs(p[2] - c.z) < SIGHT - 40, now = { x, z }; for (const e of this.ents?.values() ?? []) { const p = this.spot(e.id); if (!in_(p, now) || in_(p, v)) continue; m.push([e.id, ...e.p, ...e.r]); if (e.rows.size) n.push([e.id, this.lie(e)]); } v.x = x; v.z = z; if (m.length) this.tell(s, line({ kind: 'sync', seq: this.seq, m, n })); } }
  lie(e) { return [...e.rows.values()].map((r) => packRow(null, r)); }
  /** The whole of it, packed; a crowd arriving together shares one. */
  async picture(since) { if (this.queue) return null; if (!this.shot || this.shot.seq < since || Date.now() - this.shot.at > 5000) { const o = { seq: this.seq, seed: this.seed, t: this.at / 1000, gone: [...this.gone], ents: [...this.ents.values()].map((e) => ({ ...e, rows: e.rows.size ? this.lie(e) : undefined })), agents: this.agents, names: this.names, log: this.log }; this.shot = { seq: o.seq, at: Date.now(), zip: new Promise((ok, no) => zlib.gzip(JSON.stringify(o), { level: 4 }, (e, b) => (e ? no(e) : ok(b)))) }; } return this.shot.zip; }
  close() { this.closed = true; clearInterval(this.reel); clearInterval(this.look); for (const s of this.viewers.keys()) s.destroy(); }
}
