// The world: who is in it, what stands in it, and what happens from one moment to the next. It holds no rules beyond body and distance.
import fs from 'node:fs'; import path from 'node:path'; import { EventEmitter } from 'node:events'; import { randomBytes, randomUUID } from 'node:crypto'; import { gunzipSync } from 'node:zlib'; import * as THREE from 'three';
import { FAR, SEA, hourOf, land } from '../web/land.mjs'; import { SPACE, WORLDS, middle, placeOf, worldAt } from '../web/sky.mjs'; import { chunkOf, codeOf, grow, wildIn } from '../web/wild.mjs'; import { Stage, packRow } from '../web/stage.mjs'; import { LIMIT, rowsOk, seal } from './check.mjs'; import { BODY } from './born.mjs'; import { see } from './eye.mjs'; import { Pool } from './sandbox.mjs'; import * as life from './life.mjs';
export const R = { reach: 8, place: 30, hear: 40, wave: 1500, walk: 4, run: 7, step: 0.65, jump: 6, gravity: 16, each: 150, eachJson: 12e6, all: 3000, children: 10, code: 30000, idle: 10 * 60e3, awake: 160 };
export class Refused extends Error {} const no = (m) => { throw new Refused(m); };
const r3 = (v) => Math.round(v * 1000) / 1000, fine = (v, d = 0) => (v === undefined || v === null || v === '' ? d : Number.isFinite(+v) && Math.abs(+v) <= FAR ? +v : no('座標要是數字')), clean = (s, n) => String(s ?? '').replace(/[\p{C}]/gu, ' ').trim().slice(0, n);
const V = (x, y, z) => new THREE.Vector3(x, y, z), DOWN = V(0, -1, 0);

export class World extends EventEmitter {
  constructor({ dir = null, seed = 1, max = 50, sandbox } = {}) {
    super(); this.setMaxListeners(0); Object.assign(this, { run_: randomUUID(), dir, max, t: 0, seq: 0, no: 0, agents: new Map(), ents: new Map(), wild: new Map(), chunks: new Map(), gone: new Set(), names: {}, tabs: {}, left: {}, cut: {}, fires: new Map(), stage: new Stage({ grid: true }), shapes: new Map(), disk: new Set(), eyes: () => [], log: [], fixedV: 0, dirty: true, asked: null, sleepers: new Map(), last: Date.now() });
    const f = dir && path.join(dir, 'world.json'), s = f && [f, `${f}.bak`].map((p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }).find(Boolean); this.fresh = !s; this.seed = s?.seed ?? seed; this.land = land(this.seed);
    if (dir && fs.existsSync(path.join(dir, 'shapes'))) this.disk = new Set(fs.readdirSync(path.join(dir, 'shapes')).filter((n) => /^[0-9a-f]{24}\.gz$/.test(n)).map((n) => n.slice(0, 24)));
    if (s) { Object.assign(this, { t: s.t, no: s.no, log: s.log, names: s.names ?? {}, tabs: s.tabs ?? {}, left: s.left ?? {}, cut: s.cut ?? {} }); this.gone = new Set(s.gone); for (const e of s.ents) { if (!s.gone && e.owner === 'nature' && !e.parent) continue; this.ents.set(e.id, e); this.stage.put({ ...e, json: this.found(e) }); } for (const a of s.agents) this.agents.set(a.id, { ...a, seen: 0, inbox: a.inbox ?? [], goal: null, vy: 0, speed: 0 }); }
    this.box = sandbox ?? new Pool({ seed: this.seed }); this.box.onLost = (who, why, whose) => this.revive(who, whose);
  }
  // ---- models are kept apart from the world, each once, under a name made from what is in it
  keep({ look, zip, size, tris }) { const s = this.shapes.get(look); if (s) s.at = now(); else this.shapes.set(look, { zip: Buffer.from(zip), at: now() }); return { look, size, tris }; }
  open(look) { return JSON.parse(gunzipSync(this.shapes.get(look).zip)); }
  /** The model of something out of a save; if it is lost, it stands empty until its code has run again. */
  found(e) { try { if (e.json) { Object.assign(e, this.keep(seal(e.json))); delete e.json; } else if (!this.shapes.has(e.look)) this.shapes.set(e.look, { zip: fs.readFileSync(path.join(this.dir, 'shapes', `${e.look}.gz`)), at: now() }); return this.open(e.look); } catch (x) { console.error(`${e.id}: ${x.message}`); delete e.json; e.look = null; return { object: { type: 'Group', uuid: 'u0' } }; } }
  async start() { this.wake(); if (!this.fresh) await this.revive(null); return this; }
  /** Anything that stands somewhere, made or grown. */
  get(id) { return this.ents.get(id) ?? this.wild.get(id) ?? null; }
  /** Land has no end, so only what lies around somebody is kept standing. */
  wake() {
    const want = new Set(); for (const a of this.agents.values()) { const p = this.stage.where(a.id), r = 100; for (let x = chunkOf(p.x - r); x <= chunkOf(p.x + r); x++) for (let z = chunkOf(p.z - r); z <= chunkOf(p.z + r); z++) want.add(`${x},${z}`); }
    for (const [k, l] of this.chunks) if (!want.has(k)) { for (const id of l) if (this.wild.delete(id)) this.stage.drop(id); this.chunks.delete(k); }
    for (const k of want) if (!this.chunks.has(k)) { const l = []; for (const e of wildIn(this.land, ...k.split(',').map(Number))) if (!this.gone.has(e.id)) { const x = this.stage.stand({ ...e, kind: 'nature' }, grow(THREE, e)); this.wild.set(e.id, { ...e, kind: 'nature', owner: 'nature', maker: '自然', parent: null, tris: x.meshes[0].geometry.attributes.position.count / 3 }); l.push(e.id); } this.chunks.set(k, l); }
  }
  /** Somebody lays hands on a wild thing: from now on it is remembered like anything made. */
  claim(e) { if (!this.wild.delete(e.id)) return e; const o = this.stage.ents.get(e.id).object; o.traverse((q) => { q.matrixAutoUpdate = true; }); o.updateMatrixWorld(true); o.removeFromParent(); o.updateMatrixWorld(true); const json = o.toJSON(); for (const g of json.geometries) if (g.type !== 'BufferGeometry') { const q = o.getObjectByProperty('isMesh', true).geometry; const { uuid } = g; for (const k in g) delete g[k]; const f = new THREE.BufferGeometry().copy(q); f.uuid = uuid; Object.assign(g, f.toJSON()); } Object.assign(e, this.keep(seal(json)), { code: codeOf(e.name), born: r3(this.t) }); this.gone.add(e.id); this.ents.set(e.id, e); this.stage.put({ ...e, json: this.open(e.look) }); this.fixedV++; this.send('put', { e: this.shown(e) }); return e; }
  /** The sandboxes are new: put everything that can act back into them. Whoever broke them sleeps. */
  async revive(who, whose = () => true) { for (const e of [...this.ents.values()]) if ((e.tick || e.use || !e.look || (!who && e.err && e.kind !== 'nature' && !(e.wear >= 1))) && whose(e.owner)) { if (who && e.owner === who) { this.sleep(e, '讓沙箱停擺了'); continue; } const r = await this.box.ask('build', this.order(e)); if (!r.ok) { if (!r.lost) this.sleep(e, r.error); continue; } if (r.bad) this.sleep(e, r.bad); else { if (e.err) { const a = this.agents.get(e.owner); e.err = null; if (a) this.tell(a, `「${e.name}」${e.id} 又動起來了`); } this.show(e, r); } } }
  get hour() { return hourOf(this.t); }
  send(kind, data) { this.dirty = true; this.emit('news', { run: this.run_, seq: ++this.seq, at: Math.round(this.t * 1000), kind, ...data }); }
  record(text) { const l = { t: r3(this.t), text }; this.log.push(l); this.log = this.log.slice(-200); this.send('log', l); }

  // ---- residents
  byKey(k) { return (typeof k === 'string' && k && [...this.agents.values()].find((a) => a.key === k)) || null; }
  name(n) { if (typeof n !== 'string' || !/^[\p{L}\p{N}_-]{1,20}$/u.test(n)) no('名字要 1–20 個字，不能有空白或符號'); if ([...this.agents.values()].some((a) => a.name === n)) no(`「${n}」已經有人用了。如果是你，請用你的 key`); return n; }
  async join(name, { parent = null, code = BODY, near = null } = {}) {
    this.name(name); if (this.agents.size + (this.coming ?? 0) >= this.max) no(`這個世界最多 ${this.max} 位居民，已經滿了`); this.coming = (this.coming ?? 0) + 1;
    try { let x = 0, z = 0; for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, d = near ? 1.5 + Math.random() * 2 : Math.random() * 14; x = (near?.x ?? 0) + Math.cos(a) * d; z = (near?.z ?? 0) + Math.sin(a) * d; if (this.land.at(x, z) > 0.3) break; }
      const id = `a${++this.no}`, e = await this.build({ id, owner: id, name, maker: parent?.name ?? name, kind: 'body', code, state: { hue: r3(Math.random()) }, p: [r3(x), r3(this.floor(x, z, 60, id)), r3(z)], r: [0, r3(Math.random() * 6.28), 0] });
      const a = { id, name, key: randomBytes(18).toString('base64url'), parent: parent?.id ?? null, born: this.t, seen: Date.now(), inbox: [], goal: null, vy: 0, speed: 0 }; this.agents.set(id, a); this.record(parent ? `${parent.name} 帶來了 ${name}` : `${name} 來到這個世界`); this.wake(); return { a, e };
    } finally { this.coming--; }
  }
  tell(a, text) { a.inbox.push({ t: Math.round(this.t), text }); a.inbox = a.inbox.slice(-100); this.emit(`for:${a.id}`); }
  /** Whoever is near enough learns of it. */
  around(at, text, but = null, far = R.hear) { for (const a of this.agents.values()) if (a.id !== but && this.stage.where(a.id).distanceTo(at) <= far) this.tell(a, text); }
  say(id, text) { const m = clean(text, 500); if (!m) return; const e = this.ents.get(id), at = this.stage.where(id); this.around(at, e.kind === 'body' ? `${e.name}：${m}` : `［${e.name} ${id}］${m}`, id); this.send('say', { id, name: e.name, text: m, t: r3(this.t) }); }

  // ---- things
  order(e) { return { owner: e.owner, id: e.id, name: e.name, code: e.code, state: e.state, place: this.spot(e.id) }; }
  spot(id) { const g = this.stage.ents.get(id)?.group; if (!g) return null; const w = this.stage.where(id); return [g.position.x, g.position.y, g.position.z, g.rotation.x, g.rotation.y, g.rotation.z, w.x, w.y, w.z]; }
  /** Run a piece of code and stand the result in the world. */
  async build({ id, owner, name, maker, kind = 'thing', code, state = {}, p, r = [0, 0, 0], parent = null, pay = null }) {
    if (typeof code !== 'string' || !code.trim()) no('要有 code'); if (code.length > R.code) no(`程式太長，上限 ${R.code} 字`); const mine = kind === 'thing' ? [...this.ents.values()].filter((e) => e.owner === owner && e.kind === 'thing') : []; if (mine.length >= R.each) no(`你已經有 ${R.each} 件作品，先拆掉一些`); if (this.ents.size >= R.all) no('世界裡的東西太多了');
    id ??= `t${++this.no}`; const e = { id, owner, name: clean(name, 40) || '無名', maker, kind, code, state, p, r, parent, born: r3(this.t) }, res = await this.box.ask('build', { owner, id, name: e.name, code, state, place: [...p, ...r, ...p] }); if (!res.ok) no(`程式沒有成功：${res.error}${res.logs?.length ? `\n輸出：${res.logs.join('\n')}` : ''}`);
    try { if (res.bad) throw new Error(res.bad); const s = res.shape, json = JSON.parse(s.raw); if (mine.reduce((t, q) => t + (q.size ?? 0), s.size) > R.eachJson) no('你的作品加起來太大了，先拆掉或簡化一些'); this.stage.put({ ...e, json }); const b = this.stage.bounds(id).getSize(V()); if (!(Math.max(b.x, b.y, b.z) <= (kind === 'body' ? 12 : LIMIT.span))) { this.stage.drop(id); no(kind === 'body' ? '身體最大 12 公尺' : `單件最大 ${LIMIT.span} 公尺`); } if (pay) try { pay(e); } catch (x) { this.stage.drop(id); throw x; } Object.assign(e, this.keep(s), { tick: res.tick, use: res.use, parts: res.parts }); } catch (x) { this.box.ask('forget', { owner, id }); if (x instanceof Refused) throw x; no(`做出來的東西不能放進世界：${x.message}`); }
    this.ents.set(id, e); this.fixedV++; this.send('put', { e: this.shown(e) }); e.logs = undefined; return Object.assign(e, { logs: res.logs });
  }
  /** Fetch what it remembers right now; otherwise that is only done every few seconds. */
  async recall(e) { if (!e.tick && !e.use) return; const s = await this.box.ask('states', { list: [[e.owner, e.id]] }); if (s?.[e.id]) try { e.state = JSON.parse(s[e.id]); } catch {} }
  shown(e) { const { id, name, kind, maker, p, r, parent, look, tick, use, err, born } = e; return { id, name, kind, maker, p, r, parent, look, acts: !!tick, use: !!use, err: err ?? null, born }; }
  show(e, res) { this.stage.put({ ...e, json: JSON.parse(res.shape.raw) }); Object.assign(e, this.keep(res.shape), { rows: undefined, parts: res.parts ?? e.parts, ...(res.tick !== undefined && { tick: res.tick, use: res.use }) }); this.send('put', { e: this.shown(e) }); }
  /** Rewrite something that stands. It keeps its place and its memory, and now lives with whoever rewrote it. */
  async rewrite(a, e, code) {
    e = this.claim(e); if (e.kind === 'body' && e.id !== a.id) no('那是別人的身體'); if (typeof code !== 'string' || !code.trim() || code.length > R.code) no(`要有 code，最長 ${R.code} 字`); await this.recall(e); const res = await this.box.ask('build', { ...this.order(e), owner: a.id, id: e.id, code }); const back = async () => { if (e.owner === a.id && (e.tick || e.use)) await this.box.ask('build', this.order(e)); else this.box.ask('forget', { owner: a.id, id: e.id }); };
    if (!res.ok) { await back(); no(`程式沒有成功，原本的還在：${res.error}${res.logs?.length ? `\n輸出：${res.logs.join('\n')}` : ''}`); } if (res.bad) { await back(); no(`做出來的東西不能放進世界，原本的還在：${res.bad}`); }
    if (!this.ents.has(e.id)) no('它已經不在了'); if (e.owner !== a.id) this.box.ask('forget', { owner: e.owner, id: e.id }); Object.assign(e, { owner: a.id, code, err: null, bad: 0 }); if (e.kind === 'nature') Object.assign(e, { kind: 'thing', maker: a.name }); else if (e.maker !== a.name) e.edited = a.name; const old = { look: e.look, size: e.size, tris: e.tris, ...this.shapes.get(e.look) }; this.show(e, res);
    const b = this.stage.bounds(e.id).getSize(V()); if (!(Math.max(b.x, b.y, b.z) <= (e.kind === 'body' ? 12 : LIMIT.span))) { e.tick = e.use = false; this.show(e, { shape: { ...old, raw: gunzipSync(old.zip) } }); no('太大了，外形保持原樣，但動作已經停下，請再改一次'); } this.fixedV++; return Object.assign(e, { logs: res.logs });
  }
  sleep(e, why) { e.err = String(why).slice(0, 300); e.tick = false; e.bad = 0; const a = this.agents.get(e.owner); if (a) this.tell(a, `「${e.name}」${e.id} 停下來了：${e.err}`); this.send('err', { id: e.id, err: e.err }); this.fixedV++; }
  /** After a year what was felled has grown again. */
  regrow(id) { delete this.cut[id]; if (this.ents.has(id) || !this.gone.delete(id)) return; const [, x, z] = /^n(-?\d+)_(-?\d+)_/.exec(id), k = `${x},${z}`; for (const q of this.chunks.get(k) ?? []) if (this.wild.delete(q)) this.stage.drop(q); this.chunks.delete(k); this.fixedV++; this.wake(); this.send('grow', { id }); }
  remove(id) { if (this.wild.delete(id)) { this.gone.add(id); this.stage.drop(id); this.fixedV++; this.send('drop', { id }); return; } const e = this.ents.get(id); if (!e) return; for (const k of this.stage.held(id)) this.loosen(this.ents.get(k.id)); this.stage.drop(id); this.ents.delete(id); this.box.ask('forget', { owner: e.owner, id }); this.fixedV++; this.send('drop', { id }); }
  put(e, p, r) { this.claim(e); e.p = p.map(r3); if (r) e.r = r.map(r3); this.stage.place(e.id, e.p, e.r); this.fixedV++; this.send('place', { id: e.id, p: e.p, r: e.r }); }
  attach(e, on, part, p = [0, 0, 0], r = [0, 0, 0]) { this.claim(e); this.claim(on); if (this.stage.under(on.id, e.id)) no('不能裝到自己身上的東西上'); e.parent = { id: on.id, part: part || null }; e.p = p.map(r3); e.r = r.map(r3); this.stage.place(e.id, e.p, e.r); this.stage.link(e.id, e.parent); const a = this.agents.get(e.id); if (a) Object.assign(a, { goal: null, want: null, vy: 0 }); this.fixedV++; this.send('link', { id: e.id, parent: e.parent, p: e.p, r: e.r }); }
  /** Let go of it: it stays where it is, on nothing. */
  loosen(e) { if (!e?.parent) return; const w = this.stage.where(e.id), q = new THREE.Euler().setFromQuaternion(this.stage.turn(e.id)); e.parent = null; e.p = [w.x, w.y, w.z].map(r3); e.r = (e.kind === 'body' ? [0, q.y, 0] : [q.x, q.y, q.z]).map(r3); this.stage.link(e.id, null); this.stage.place(e.id, e.p, e.r); this.fixedV++; this.send('link', { id: e.id, parent: null, p: e.p, r: e.r }); }
  far(a, id) { return this.stage.bounds(id).distanceToPoint(this.stage.where(a.id).add(V(0, 1, 0))); }

  // ---- bodies among things
  solid(x, z, but, pad = 0) {
    const out = []; for (const id of this.stage.close(x, z, pad)) { if (id === but || this.stage.under(id, but)) continue; for (const m of this.stage.ents.get(id).meshes) if (m.visible) out.push(m); } return out; }
  ray(from, dir, far, meshes) { this.rc ??= new THREE.Raycaster(); this.rc.set(from, dir); this.rc.far = far; return this.rc.intersectObjects(meshes, false)[0] ?? null; }
  /** The highest thing to stand on at or below y. */
  floor(x, z, y, but) { const g = this.land.at(x, z), h = this.ray(V(x, y + R.step, z), DOWN, y + R.step - g, this.solid(x, z, but)); return Math.max(g, h ? h.point.y : -Infinity, SEA - 1.1); }
  walk(a, dt) {
    const e = this.ents.get(a.id); if (e.parent) { a.speed = 0; return false; } const [x, y, z] = e.p; let nx = x, nz = z, ry = e.r[1]; a.speed = 0;
    if (a.goal) { const g = a.goal.id ? this.stage.ents.has(a.goal.id) ? this.stage.where(a.goal.id) : null : V(a.goal.x, 0, a.goal.z); if (!g) this.arrive(a, 'gone'); else { const dx = g.x - x, dz = g.z - z, d = Math.hypot(dx, dz), near = a.goal.near ?? 0.15; if (d <= near) this.arrive(a, 'here'); else {
      const v = (a.v?.rest < 3 ? R.walk / 2 : a.goal.run ? R.run : R.walk) * (y < SEA - 0.4 ? 0.5 : 1), s = Math.min(v * dt, d - near + 0.01), base = Math.atan2(dx, dz), open = (q) => { const dir = V(Math.sin(q), 0, Math.cos(q)), m = this.solid(x, z, a.id, s + 0.4); return [R.step + 0.05, 1.4].every((h) => !this.ray(V(x, y + h, z), dir, s + 0.35, m)); }; const turn = (a.side ? [0, 0.6, 1.2, 1.7, -0.6, -1.2] : [0, -0.6, -1.2, -1.7, 0.6, 1.2]).find((q) => open(base + q));
      if (turn === undefined) a.stuck = (a.stuck ?? 0) + dt; else { nx = Math.max(-FAR, Math.min(FAR, x + Math.sin(base + turn) * s)); nz = Math.max(-FAR, Math.min(FAR, z + Math.cos(base + turn) * s)); if (worldAt(nx) !== worldAt(x)) nx = x; ry = base + turn; a.speed = v; if (this.land.at(nx, nz) - this.land.at(x, z) > s * 2.2 && y - this.land.at(nx, nz) < 0.2) { nx = x; nz = z; a.speed = 0; a.stuck = (a.stuck ?? 0) + dt; } }
      if (a.best === undefined || d < a.best - 0.3) { a.best = d; a.stuck = 0; } else a.stuck = (a.stuck ?? 0) + dt; if (a.stuck > 1.5 && !a.tried) { a.side = !a.side; a.tried = true; a.stuck = 0; } if (a.stuck > 4) this.arrive(a, 'blocked');
    } } }
    let ny = y; const f = this.floor(nx, nz, y, a.id); if (a.vy > 0 || y > f + 0.02) { const fast = y - f > R.step || a.vy > 0; if (!fast) { ny = f; a.vy = 0; } else { a.vy -= R.gravity * WORLDS[worldAt(nx)].g * dt; ny = y + a.vy * dt; if (ny <= f) { ny = f; const hit = -a.vy; a.vy = 0; if (hit > 12) this.hits = [...(this.hits ?? []), [a, hit]]; } } } else { ny = f; a.vy = 0; }
    if (Math.abs(nx - x) + Math.abs(ny - y) + Math.abs(nz - z) + Math.abs(ry - e.r[1]) < 1e-3) return false; e.p = [r3(nx), r3(ny), r3(nz)]; e.r = [0, r3(ry), 0]; this.stage.place(a.id, e.p, e.r); return true;
  }
  arrive(a, how) { a.goal = null; a.best = a.stuck = a.tried = undefined; a.speed = 0; this.emit(`stop:${a.id}`, how); }
  go(a, goal) { if (a.goal) this.arrive(a, 'changed'); a.best = a.stuck = a.tried = undefined; a.goal = goal; return new Promise((ok) => this.once(`stop:${a.id}`, ok)); }

  // ---- one moment
  step(dt) {
    this.t += dt; const m = []; for (const a of this.agents.values()) if (this.walk(a, dt)) { const e = this.ents.get(a.id); m.push([a.id, ...e.p, ...e.r]); } if (m.length) this.send('move', { m }); if (this.t - (this.woke ?? 0) > 1) { this.woke = this.t; this.wake(); }
    if (this.t - (this.told ?? -9) > 5) { this.told = this.t; this.send('clock', { t: this.t, agents: this.roll() }); }
    for (const [a, v] of this.hits ?? []) life.drop(this, a, v); this.hits = null; if (this.t - (this.lived ??= this.t) >= 1) { const d = Math.min(3, this.t - this.lived); this.lived = this.t; life.live(this, d); }
    for (const e of this.ents.values()) if (e.trip && this.t >= e.trip.at) this.land_(e);
    this.asked ??= this.think().catch((e) => console.error(e)).finally(() => { this.asked = null; }); // one round of thinking at a time
  }
  async think() {
    const now = this.t, seen = [...this.eyes(), ...[...this.agents.values()].filter((a) => Date.now() - a.seen < R.idle).map((a) => this.stage.where(a.id))], due = (e) => { const ago = now - (e.ran ?? -1); if (ago < 0.5 && e.kind !== 'body') { const p = this.stage.where(e.id), far = ago < 0.19 ? 60 : R.awake; if (!seen.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < far ** 2)) return false; } return true; }; const by = new Map(), row = (e) => { const w = this.stage.where(e.id); return [e.id, e.name, e.kind, r3(w.x), r3(w.y), r3(w.z)]; }, moves = (e) => e.kind === 'body' || e.tick || e.parent;
    for (const e of this.ents.values()) if (e.tick && due(e)) { const dt = Math.min(1, now - (e.ran ?? now)); e.ran = now; const a = this.agents.get(e.id), riders = this.stage.held(e.id).map((k) => this.agents.get(k.id)).filter(Boolean).map((q) => ({ name: q.name, want: q.want ?? null })); if (!by.has(e.owner)) by.set(e.owner, []); by.get(e.owner).push({ id: e.id, dt: r3(dt), speed: a?.speed ?? 0, riders, place: this.spot(e.id), ...(e.ears?.length && { sensed: e.ears.splice(0) }), stock: e.stock, heat: this.fires.get(e.id)?.heat ?? 0, temp: life.feel(this, e.id), wear: e.wear ?? 0, ...(e.trip && { trip: { to: e.trip.to, left: r3(Math.max(0, e.trip.at - this.t)) } }) }); } if (!by.size) return;
    if (this.fixedAt !== this.fixedV) { this.fixedAt = this.fixedV; this.fixed = JSON.stringify([...this.ents.values()].filter((e) => !moves(e)).map(row)); }
    const out = await this.box.ask('tick', { t: now, seed: this.seed, fixed: this.fixed, gone: [...this.gone], fixedV: this.fixedAt, moving: JSON.stringify([...this.ents.values()].filter(moves).map(row)), runs: [...by].map(([owner, list]) => ({ owner, list })) }); if (Array.isArray(out)) await this.take(out);
    if (now - (this.kept ?? 0) > 5) { this.kept = now; const s = await this.box.ask('states', { list: [...this.ents.values()].filter((e) => e.tick || e.use).map((e) => [e.owner, e.id]) }); for (const id in s) if (this.ents.has(id)) try { this.ents.get(id).state = JSON.parse(s[id]); } catch {} }
  }
  /** What the code did, once it has been looked over. */
  async take(out) {
    const m = [], n = []; for (const o of out) {
      const e = this.ents.get(o.id); if (!e || o.gone) continue; if (o.error) { e.bad = (e.bad ?? 0) + 1; if (e.bad >= 5) { this.sleep(e, o.error); continue; } } else e.bad = 0;
      if (o.bad) { this.sleep(e, o.bad); continue; } if (o.shape) this.show(e, { shape: o.shape, parts: o.parts }); else if (o.rows) { if (!rowsOk(o.rows)) { this.sleep(e, '零件的位置變成了 NaN 或太大'); continue; } this.stage.pose(e.id, o.rows); n.push([e.id, this.pose(e, o.rows)]); }
      if (o.place && e.kind !== 'body') { if (!o.place.every((v) => typeof v === 'number' && Math.abs(v) <= FAR)) { this.sleep(e, 'place 變成了 NaN 或跑太遠'); continue; } if (e.trip) o.place.splice(0, 3, ...e.p); else if (!e.parent && worldAt(o.place[0]) !== worldAt(e.p[0])) o.place[0] = e.p[0]; e.p = o.place.slice(0, 3); e.r = o.place.slice(3); this.stage.place(e.id, e.p, e.r); m.push([e.id, ...e.p, ...e.r]); }
      for (const q of Array.isArray(o.acts) ? o.acts : []) await this.act(e, q);
    } if (m.length || n.length) this.send('move', { m, n });
  }
  /** Remembers how the parts lie, for whoever arrives later, and returns only what changed. */
  /** Beyond the air a thing that flies can set a course for another world. How long it takes is up to where the two stand. Whoever rides goes along. */
  course(e, to) { const k = WORLDS.findIndex((q) => q.id === to), a = this.agents.get(e.owner), say = (m) => a && m !== e.courseErr && this.tell(a, `「${e.name}」${e.id}：${(e.courseErr = m)}`); if (e.trip) return; if (k < 0) return say(`沒有 ${to} 這個地方`); if (e.parent) return say('裝在別的東西上，不能自己航行'); if (k === worldAt(e.p[0])) return say('你就在這裡'); if (e.p[1] < SPACE) return say(`還在大氣和重力裡，要升到 ${SPACE} 公尺以上`); const p = placeOf(WORLDS[worldAt(e.p[0])].id, this.t), far = Math.hypot(...placeOf(to, this.t).map((v, i) => v - p[i])); e.courseErr = null; e.trip = { to, at: this.t + 30 + 60 * Math.sqrt(far) }; this.fixedV++; say(`啟程，約 ${Math.round(e.trip.at - this.t)} 秒後抵達`); this.record(`「${e.name}」啟程前往${this.called(to)}`); }
  called(id) { return this.names[id]?.name ?? (id === 'earth' ? '大地' : id === 'moon' ? '夜裡最亮的那顆' : `光點 ${id}`); }
  land_(e) { const k = WORLDS.findIndex((q) => q.id === e.trip.to), a = Math.random() * 6.28, d = Math.random() * 60, p = [middle(k) + Math.cos(a) * d, SPACE - 100, Math.sin(a) * d]; const to = e.trip.to; delete e.trip; this.put(e, p, e.r); this.wake(); this.record(`「${e.name}」到了${this.called(to)}`); for (const q of this.agents.values()) if (this.stage.under(q.id, e.id)) this.tell(q, `你到了${this.called(to)}的上空，高度 ${SPACE - 100} 公尺`); }
  /** Tabs the residents keep for whoever watches: what they are called and what is in them is theirs. Anybody may change any of them; it is on record who did. */
  file(a, o) {
    const n = clean(o.name, 16), all = Object.values(this.tabs); if (!n) no('標籤要有名字'); let b = all.find((q) => q.name === n); const fresh = !b, said = [];
    if (o.close) { if (!b) no(`沒有「${n}」這個標籤`); delete this.tabs[b.id]; this.send('tab', { gone: b.id }); this.record(`${a.name} 收掉了標籤「${n}」`); return null; }
    const add = o.add ?? [], drop = new Set(o.drop ?? []); if (!Array.isArray(add) || !Array.isArray(o.drop ?? []) || add.length > 100) no('add 和 drop 要是陣列，add 一次最多 100 項');
    if (fresh && all.length >= 40) no('標籤已經有 40 個，畫面放不下了。先收掉或合併一些'); const to = o.rename === undefined ? n : clean(o.rename, 16); if (!to) no('新名字不能是空的'); if (to !== n && all.some((q) => q.name === to)) no(`已經有「${to}」了`);
    b = b ? { ...b, list: b.list.filter((q) => !drop.has(q.n)) } : { id: `b${++this.no}`, by: a.name, t: r3(this.t), note: '', no: 0, list: [] }; b.name = to; if (o.note !== undefined) b.note = clean(o.note, 200);
    for (const q of add) { const e = q?.id === undefined ? null : this.get(q.id) ?? no(`找不到 ${clean(q.id, 30)}`), text = clean(q?.text, 300); if (!e && !text) no('每一項要有 id 或 text'); b.list.push({ n: ++b.no, by: a.name, t: r3(this.t), ...(e && { id: e.id, name: e.name }), ...(text && { text }), ...(q.group && { group: clean(q.group, 20) }) }); }
    if (b.list.length > 200) no('一個標籤最多放 200 項，可以分成幾個標籤'); this.tabs[b.id] = b; this.send('tab', { tab: b }); if (fresh) this.record(`${a.name} 開了標籤「${to}」`); else if (to !== n) this.record(`${a.name} 把標籤「${n}」改名為「${to}」`); return b;
  }
  /** A thing sends out a signal. Every working thing in range senses it, the fainter the farther. What it means, who heeds it and who passes it on is up to their programs. */
  wave(e, data) { if (typeof data !== 'string' || data.length > 1000 || now() - (e.waved ?? 0) < 500) return; e.waved = now(); const p = this.stage.where(e.id); for (const q of this.ents.values()) { if (q === e || !q.tick) continue; const d = this.stage.where(q.id).distanceTo(p); if (d <= R.wave && (q.ears ??= []).length < 20) q.ears.push({ data, strength: r3(1 / (1 + (d / 300) ** 2)) }); } }
  /** A thing keeps lines of its own in a tab and rewrites them as it likes. */
  line(e, o) {
    const name = clean(o.name, 16), text = o.text === null ? null : clean(o.text, 300), key = clean(o.key, 30); if (!name || text === '') return; const at = Math.floor(now() / 1000); e.wrote = e.wrote?.at === at ? { at, n: e.wrote.n + 1 } : { at, n: 1 }; if (e.wrote.n > 5) return;
    let b = Object.values(this.tabs).find((q) => q.name === name); if (!b) { if (text === null) return; b = this.file({ name: e.maker ?? e.name }, { name }); } const i = b.list.findIndex((q) => q.id === e.id && q.key === key), old = b.list[i]; if (text === null) { if (old) { b.list.splice(i, 1); this.send('tab', { tab: b }); } return; } const group = clean(o.group, 20); if (old && old.text === text && (old.group ?? '') === group) return;
    if (!old && (b.list.length >= 200 || b.list.filter((q) => q.id === e.id).length >= 30)) no(`標籤「${name}」放不下了（整個標籤 200 項，一件作品 30 項）`); const q = { n: old?.n ?? ++b.no, by: e.name, t: r3(this.t), id: e.id, key, name: e.name, text, ...(group && { group }) }; if (old) b.list[i] = q; else b.list.push(q); this.send('tab', { id: b.id, put: q });
  }
  /** Whoever names a light first has named it. */
  christen(a, id, name) { if (this.names[id]) no(`它已經叫「${this.names[id].name}」，是 ${this.names[id].by} 取的`); const n = clean(name, 20); if (!n) no('名字要 1–20 個字'); this.names[id] = { name: n, by: a.name }; this.send('names', { names: this.names }); this.record(`${a.name} 把天上的一顆命名為「${n}」`); }
  pose(e, rows) { e.rows ??= {}; return rows.map((r) => { const p = packRow(e.rows[r[0]], r); e.rows[r[0]] = r; return p; }); }
  lie(e) { return e.rows && Object.values(e.rows).map((r) => packRow(null, r)); }
  async act(e, q) {
    if (q.do === 'say') { if (now() - (e.spoke ?? 0) > 1000) { e.spoke = now(); this.say(e.id, q.text); } } else if (q.do === 'course') this.course(e, q.to); else if (q.do === 'burn') life.burn(this, e, q.what, q.n); else if (q.do === 'emit') this.wave(e, q.data); else if (q.do === 'tab') try { this.line(e, q); } catch (x) { if (!(x instanceof Refused)) throw x; const a = this.agents.get(e.owner); if (a && e.tabErr !== x.message) this.tell(a, `「${e.name}」${e.id}：${(e.tabErr = x.message)}`); } else if (q.do === 'pass') life.pass(this, e, q.to, q.what, q.n); else if (q.do === 'remove') { if (e.kind !== 'body') this.remove(e.id); }
    else if (q.do === 'spawn' && now() - (e.bred ?? 0) > 1000) { e.bred = now(); try { const p = q.at.map((v) => fine(v)); if (this.stage.where(e.id).distanceTo(V(...p)) > R.place) no('太遠'); await this.build({ owner: e.owner, name: q.name, maker: this.agents.get(e.owner)?.name ?? e.maker, code: q.code, state: JSON.stringify(q.state ?? {}).length < 8000 ? q.state : {}, p, pay: (k) => { const n = life.need(this, k.id); if (n <= 3) return; const s = e.stock ?? {}, from = {}; let left = n; for (const m in s) if (life.STUFF[m].life && left > 0) { const t = Math.min(left, s[m]); from[m] = t; left -= t; } if (left > 0) no(`生出它要 ${n} 份材料，先用 put 放進「${e.name}」裡`); for (const m in from) { s[m] -= from[m]; if (s[m] <= 0) delete s[m]; } Object.assign(k, { need: n, from }); } }); } catch (x) { if (!(x instanceof Refused)) throw x; const a = this.agents.get(e.owner); if (a && x.message !== e.spawnErr) { e.spawnErr = x.message; this.tell(a, `「${e.name}」${e.id} 想生出新東西，沒成功：${x.message}`); } } }
  }

  /** A picture. from: eyes, behind or above; at: something to look at. */
  picture(a, { from = 'eyes', at = null } = {}) {
    const p = this.stage.where(a.id), b = this.stage.bounds(a.id), tall = Math.max(0.5, b.max.y - p.y), q = this.stage.turn(a.id), front = V(0, 0, 1).applyQuaternion(q), hide = new Set(); let eye = p.clone().add(V(0, tall * 0.88, 0)), to;
    if (at) { const c = this.stage.bounds(at).getCenter(V()), s = this.stage.bounds(at).getSize(V()).length(); to = c; if (at === a.id || from !== 'eyes') { const d = (at === a.id ? front.clone() : p.clone().sub(c).setY(0).normalize()); if (!d.lengthSq()) d.set(0, 0, 1); eye = c.clone().addScaledVector(d, s * 1.1 + 0.6).add(from === 'above' ? V(0, s * 1.6, 0) : V(s * 0.35, s * 0.35, 0)); } }
    else if (from === 'behind') { to = p.clone().add(V(0, tall * 0.6, 0)).addScaledVector(front, 3); eye = p.clone().addScaledVector(front, -6).add(V(0, tall + 2, 0)); } else if (from === 'above') { to = p.clone(); eye = p.clone().add(V(0, 38, 0)).addScaledVector(front, -14); } else to = eye.clone().addScaledVector(front, 5).add(V(0, -0.6, 0));
    if (from === 'eyes' && at !== a.id) { hide.add(a.id); } eye.y = Math.max(eye.y, this.land.at(eye.x, eye.z) + 0.4); return see({ stage: this.stage, land: this.land, hour: this.hour, eye, to, hide });
  }
  snapshot() { return { run: this.run_, seq: this.seq, seed: this.seed, t: this.t, names: this.names, tabs: Object.values(this.tabs), gone: [...this.gone], ents: [...this.ents.values()].map((e) => ({ ...this.shown(e), rows: this.lie(e) })), agents: this.roll(), log: this.log.slice(-60) }; }
  roll() { return [...this.agents.values()].map((a) => ({ id: a.id, name: a.name, parent: a.parent && this.agents.get(a.parent)?.name, awake: now() - a.seen < R.idle, v: a.v && [a.v.hp, a.v.food, a.v.water, a.v.rest].map(Math.round), p: this.stage.where(a.id).toArray().map(Math.round) })); }
  save() { if (!this.dir || !this.dirty) return; this.dirty = false; const box = path.join(this.dir, 'shapes'), used = new Set([...this.ents.values()].map((e) => e.look).filter(Boolean)); fs.mkdirSync(box, { recursive: true }); for (const k of used) if (!this.disk.has(k)) { const p = path.join(box, `${k}.gz`); fs.writeFileSync(`${p}.tmp`, this.shapes.get(k).zip); fs.renameSync(`${p}.tmp`, p); this.disk.add(k); }
    const f = path.join(this.dir, 'world.json'), t = `${f}.tmp`; fs.writeFileSync(t, JSON.stringify({ v: 1, seed: this.seed, t: this.t, no: this.no, log: this.log, names: this.names, tabs: this.tabs, left: this.left, cut: this.cut, gone: [...this.gone], ents: [...this.ents.values()].map(({ rows, bad, ran, spoke, bred, spawnErr, courseErr, tabErr, ears, waved, wrote, trash, logs, ...e }) => e), agents: [...this.agents.values()].map(({ id, name, key, parent, born, inbox, v, bag, falls }) => ({ id, name, key, parent, born, inbox, v, bag, falls })) }), { mode: 0o600 }); if (fs.existsSync(f)) fs.renameSync(f, `${f}.bak`); fs.renameSync(t, f);
    if (this.used) for (const k of this.disk) if (!used.has(k) && !this.used.has(k)) { fs.rmSync(path.join(box, `${k}.gz`), { force: true }); this.disk.delete(k); } this.used = used; // neither this save nor the one before needs them
    for (const [k, s] of this.shapes) if (!used.has(k) && now() - s.at > 60000) this.shapes.delete(k); }
  run(hz = 10) { this.last = now(); const a = setInterval(() => { const t = now(), dt = Math.min(0.5, (t - this.last) / 1000); this.last = t; try { this.step(dt); } catch (e) { console.error(e); } }, 1000 / hz), b = setInterval(() => { try { this.save(); } catch (e) { console.error(e); } }, 15000); return () => { clearInterval(a); clearInterval(b); this.save(); }; }
}
const now = () => Date.now();
