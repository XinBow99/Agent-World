// Runs inside the sandbox, one for each agent, ahead of anything the agent wrote. Nothing here is trusted by the outside: what comes out is checked again.
import * as THREE from 'three'; import { land, hourOf } from 'land'; import { chunkOf, wildIn } from 'wild'; import { sky, weather } from 'sky';
const live = new Map(), R4 = (v) => Math.round(v * 1e4) / 1e4; let logs = [], ground = land(1), gone = new Set(), grown = new Map(), fixed = [], moving = [], clock = 0; const open = (v) => (typeof v === 'string' ? JSON.parse(v || '[]') : v);
globalThis.THREE = THREE; const print = (...a) => { if (logs.length < 40) logs.push(a.map((v) => { try { return typeof v === 'string' ? v : JSON.stringify(v) ?? String(v); } catch { return String(v); } }).join(' ').slice(0, 400)); };
globalThis.console = { log: print, info: print, warn: print, error: print, debug: print };
// Shapes leave as plain triangles rather than as "a sphere with this many segments".
THREE.BufferGeometry.prototype.toJSON = function () {
  const attributes = {}; for (const k of ['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight']) { const a = this.attributes[k]; if (!a) continue; const array = []; for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) array.push(R4(a.getComponent(i, c))); attributes[k] = { itemSize: a.itemSize, type: k === 'skinIndex' ? 'Uint16Array' : 'Float32Array', array, normalized: false }; }
  const n = attributes.position ? attributes.position.array.length / 3 : 0, data = { attributes }; if (this.index) data.index = { type: n > 65535 ? 'Uint32Array' : 'Uint16Array', array: Array.from(this.index.array) }; if (this.groups.length) data.groups = this.groups.map(({ start, count, materialIndex }) => ({ start, count, materialIndex }));
  return { metadata: { version: 4.7, type: 'BufferGeometry', generator: 'x' }, uuid: this.uuid, type: 'BufferGeometry', data };
};
const row = (o, i) => { const m = o.isLight ? o : Array.isArray(o.material) ? null : o.material, p = o.position, q = o.quaternion, s = o.scale; return [i, R4(p.x), R4(p.y), R4(p.z), R4(q.x), R4(q.y), R4(q.z), R4(q.w), R4(s.x), R4(s.y), R4(s.z), o.visible ? 1 : 0, m?.color ? m.color.getHex() : -1, m?.emissive ? m.emissive.getHex() : -1, m?.emissive ? R4(m.emissiveIntensity) : 0, o.isLight ? R4(o.intensity) : m ? R4(m.opacity) : 1]; };
const packed = (o) => { o.updateMatrixWorld(true); return o.toJSON(); }; // three writes out matrices, which are only as fresh as the last update
const listed = (o) => { const l = []; o.traverse((n) => l.push(n)); return l; };
const say = (e) => { const at = /(?:<anonymous>|<evalScript>|<input>|work):(\d+)/.exec(e?.stack ?? ''); return `${e?.name ?? 'Error'}: ${e?.message ?? e}${at ? `（第 ${Math.max(1, at[1] - 1)} 行附近）` : ''}`.slice(0, 500); };

function wildNear(c, r) { const out = []; for (let x = chunkOf(c.x - r); x <= chunkOf(c.x + r); x++) for (let z = chunkOf(c.z - r); z <= chunkOf(c.z + r); z++) { const k = `${x},${z}`; let l = grown.get(k); if (!l) { if (grown.size > 300) grown.clear(); grown.set(k, (l = wildIn(ground, x, z).map((e) => [e.id, e.name, 'nature', ...e.p]))); } for (const e of l) if (!gone.has(e[0])) out.push(e); } return out; }
class Hand { // what a piece of code can reach beyond three.js: `w`
  constructor(x) { this.x = x; Object.assign(this, { id: x.id, name: x.name, code: x.code, state: x.state, t: clock, dt: 0, hour: hourOf(clock), speed: 0, riders: [], trip: null, sensed: [], stock: {}, heat: 0, temp: 0, wear: 0, place: { position: new THREE.Vector3(), rotation: new THREE.Euler() }, world: new THREE.Vector3() }); Object.defineProperty(this, 'x', { enumerable: false }); }
  get object() { return this.x.object; }
  near(r = 20) { const c = this.world; r = Math.min(200, +r || 0); moving = open(moving); fixed = open(fixed); return [...moving, ...fixed, ...wildNear(c, Math.min(60, r))].filter((e) => e[0] !== this.id).map(([id, name, kind, x, y, z]) => ({ id, name, kind, x, y, z, d: Math.hypot(x - c.x, y - c.y, z - c.z) })).filter((e) => e.d <= r).sort((a, b) => a.d - b.d); }
  ground(x, z) { return ground.at(x, z); }
  get weather() { return weather(ground, clock, this.world.x, this.world.y, this.world.z); }
  sky() { return sky(clock, this.world.x, this.world.z).list.map((b) => ({ id: b.id, east: b.dir[0], up: b.dir[1], south: b.dir[2], far: b.far, size: b.size, mag: b.mag, lit: b.lit })); }
  burn(what, n = 1) { this.x.acts.push({ do: 'burn', what: String(what), n: +n }); }
  pass(to, what, n = 1) { this.x.acts.push({ do: 'pass', to: String(to), what: String(what), n: +n }); }
  emit(data) { this.x.acts.push({ do: 'emit', data: JSON.stringify(data) }); }
  tab(name, text, { key = '', group = '' } = {}) { this.x.acts.push({ do: 'tab', name: String(name), text: text === null || text === undefined ? null : String(text), key: String(key), group: String(group) }); }
  course(id) { this.x.acts.push({ do: 'course', to: String(id) }); }
  say(text) { this.x.acts.push({ do: 'say', text: String(text) }); }
  spawn(o = {}) { this.x.acts.push({ do: 'spawn', name: o.name === undefined ? this.name : String(o.name), code: o.code === undefined ? this.code : String(o.code), at: [o.x ?? this.world.x, o.y ?? this.world.y, o.z ?? this.world.z], state: o.state ?? {} }); }
  remove() { this.x.acts.push({ do: 'remove' }); }
  rebuild() { this.x.again = true; }
}
function make({ id, name, code, state, place }) {
  const x = { id, name, code, state: state ?? {}, acts: [], object: null, again: false, last: [] }; x.w = new Hand(x); setPlace(x, place); logs = [];
  try {
    const o = new Function('THREE', 'state', 'w', `${code}\n`)(THREE, x.state, x.w); if (!o?.isObject3D) throw new Error('程式最後要 return 一個 THREE.Object3D（例如 Mesh 或 Group）'); x.object = o; const l = listed(o); x.last = l.map(row); live.set(id, x);
    return { ok: true, json: packed(o), tick: typeof o.tick === 'function', use: typeof o.use === 'function', parts: [...new Set(l.map((n) => n.name).filter(Boolean))].slice(0, 60), logs };
  } catch (e) { return { ok: false, error: say(e), logs }; }
}
function setPlace(x, v) { if (!v) return; x.w.place.position.set(v[0], v[1], v[2]); x.w.place.rotation.set(v[3], v[4], v[5]); x.w.world.set(v[6], v[7], v[8]); x.was = v.slice(0, 6); }
function after(x) { // what changed
  const out = { id: x.id }, l = listed(x.object), rows = [], grew = x.again || l.length !== x.last.length; if (grew && clock - (x.redid ?? -1) < 0.5) x.again = true; // a new shape twice a second at most; it is not forgotten
  else if (grew) { x.again = false; x.redid = clock; x.last = l.map(row); out.json = packed(x.object); out.parts = [...new Set(l.map((n) => n.name).filter(Boolean))].slice(0, 60); }
  else for (let i = 0; i < l.length; i++) { const r = row(l[i], i), q = x.last[i]; for (let k = 1; k < 16; k++) if (r[k] !== q[k]) { rows.push(r); x.last[i] = r; break; } }
  if (rows.length) out.rows = rows; const p = x.w.place, now = [p.position.x, p.position.y, p.position.z, p.rotation.x, p.rotation.y, p.rotation.z]; if (now.some((v, i) => Math.abs(v - x.was[i]) > 1e-4)) out.place = now.map(R4); if (x.acts.length) { out.acts = x.acts.slice(0, 8); x.acts = []; } return out;
}
const host = {
  make, forget: ({ id }) => { live.delete(id); return live.size; },
  begin: (i, near) => { clock = i.t; if (i.fixed) { fixed = i.fixed; gone = new Set(i.gone); } moving = near; if (ground.seed !== i.seed) { ground = land(i.seed); grown.clear(); } return true; },
  tick: ({ id, dt, speed, riders, place, trip = null, sensed = [], stock = {}, heat = 0, temp = 0, wear = 0 }) => { const x = live.get(id); if (!x?.object) return { id, gone: true }; logs = []; setPlace(x, place); Object.assign(x.w, { t: clock, dt, hour: hourOf(clock), speed, riders, trip, sensed: sensed.map((q) => ({ data: JSON.parse(q.data), strength: q.strength })), stock, heat, temp, wear }); try { x.object.tick(x.w); return after(x); } catch (e) { return { ...after(x), error: say(e) }; } },
  use: ({ id, who, text, place, stock = {}, heat = 0, temp = 0, wear = 0 }) => { const x = live.get(id); if (!x?.object) return { id, gone: true }; logs = []; setPlace(x, place); Object.assign(x.w, { t: clock, hour: hourOf(clock), who, text, stock, heat, temp, wear }); try { const r = x.object.use(x.w); return { ...after(x), reply: r === undefined ? null : typeof r === 'string' ? r.slice(0, 1000) : JSON.stringify(r)?.slice(0, 1000), logs }; } catch (e) { return { ...after(x), error: say(e), logs }; } },
  state: ({ id }) => { const s = JSON.stringify(live.get(id)?.state ?? {}); return s.length <= 8000 ? s : null; },
  run: ({ code }) => { logs = []; try { const v = new Function('THREE', 'ground', code)(THREE, (x, z) => ground.at(x, z)); return { ok: true, value: (typeof v === 'string' ? v : JSON.stringify(v) ?? String(v)).slice(0, 4000), logs }; } catch (e) { return { ok: false, error: say(e), logs }; } },
};
globalThis.__host = (name, input, more) => JSON.stringify(host[name](JSON.parse(input), more));
