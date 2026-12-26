// The scene as both sides hold it. The server measures and collides with it, the browser draws it.
import * as THREE from 'three';
const loader = new THREE.ObjectLoader();
/** One row per part that changed: index, position, quaternion, scale, visible, colour, glow, glow strength, opacity, light. */
export const ROW = 16;
const BASE = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, -1, -1, 0, 1];
/** Only what differs from before travels: index, which fields, their values. */
export function packRow(was, row) { was ??= BASE; let mask = 0; const out = [row[0], 0]; for (let k = 1; k < ROW; k++) if (row[k] !== was[k]) { mask |= 1 << k; out.push(row[k]); } out[1] = mask; return out; }
export function openRow(was, p) { const row = [...(was ?? BASE)]; row[0] = p[0]; for (let k = 1, i = 2; k < ROW; k++) if (p[1] & (1 << k)) row[k] = p[i++]; return row; }
const CELL = 8, spot = (i, j) => (i + 1048576) * 2097152 + j + 1048576;

export class Stage {
  constructor({ grid = false } = {}) { this.root = new THREE.Group(); this.grid = grid ? new Map() : null; this.moved = new Set(); this.ents = new Map(); this.kids = new Map(); }

  put(e) { return this.stand(e, loader.parse(e.json)); }
  stand(e, object) {
    const old = this.ents.get(e.id), held = this.held(e.id); if (old) { old.group.removeFromParent(); this.free(old); this.lift(old); }
    const group = new THREE.Group(), nodes = []; object.traverse((o) => nodes.push(o)); group.add(object); group.userData.id = e.id; group.matrixAutoUpdate = false; for (const o of nodes) { o.userData = { id: e.id, fixed: !o.matrixAutoUpdate }; if (o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; } } // worked out again only when something moves
    const x = { id: e.id, name: e.name, kind: e.kind, maker: e.maker, group, object, nodes, meshes: nodes.filter((o) => o.isMesh), parent: e.parent ?? null, box: new THREE.Box3(), stale: true }; this.ents.set(e.id, x);
    this.place(e.id, e.p, e.r); this.link(e.id, x.parent); for (const k of held) this.link(k.id, k.parent); return x;
  }
  free(x) { x.leave?.(); for (const o of [...x.nodes, ...(x.fused ?? [])]) { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose?.(); } } }
  held(id) { return [...(this.kids.get(id) ?? [])].map((k) => this.ents.get(k)).filter(Boolean); }
  /** The part of an object with this name, or the whole of it. */
  part(x, name) { return (name && x.nodes.find((o) => o.name === name)) || x.object; }
  link(id, parent) { const x = this.ents.get(id); if (!x) return; if (x.on !== parent?.id) { this.kids.get(x.on)?.delete(id); x.on = parent?.id; if (x.on) (this.kids.get(x.on) ?? this.kids.set(x.on, new Set()).get(x.on)).add(id); } x.parent = parent ?? null; const on = parent && this.ents.get(parent.id); (on ? this.part(on, parent.part) : this.root).add(x.group); this.touch(id); }
  place(id, p, r) { const x = this.ents.get(id); if (!x) return; x.group.position.set(...p); x.group.rotation.set(...r); x.group.updateMatrix(); this.touch(id); }
  drop(id) { const x = this.ents.get(id); if (!x) return; for (const k of this.held(id)) this.link(k.id, null); this.link(id, null); x.group.removeFromParent(); this.free(x); this.ents.delete(id); this.kids.delete(id); this.lift(x); this.moved.delete(id); }
  touch(id) { const x = this.ents.get(id); if (!x) return; x.stale = x.dirt = true; if (this.grid && x.kind !== 'body') this.moved.add(id); for (const k of this.kids.get(id) ?? []) this.touch(k); }

  pose(id, rows) { const x = this.ents.get(id); if (!x) return; for (const r of rows) { const o = x.nodes[r[0]]; if (o) { o.position.set(r[1], r[2], r[3]); o.quaternion.set(r[4], r[5], r[6], r[7]); o.scale.set(r[8], r[9], r[10]); if (!o.userData.fixed) o.updateMatrix(); this.paint(o, r); } } this.touch(id); }
  paint(o, r) { o.visible = o.isLight || !!r[11]; const m = o.isLight ? o : Array.isArray(o.material) ? null : o.material; if (r[12] >= 0) m?.color?.setHex(r[12]); if (m && !o.isLight) { if (r[13] >= 0) m.emissive?.setHex(r[13]); if (m.emissive) m.emissiveIntensity = r[14]; if (m.opacity !== r[15]) { m.opacity = r[15]; m.transparent = r[15] < 1; m.needsUpdate = true; } } else if (o.isLight) o.intensity = r[11] ? r[15] : 0; } // a light that is out still counts as one: adding and removing lights is dear

  // ---- what stands where (server only): squares of eight metres, brought up to date when somebody asks
  lift(x) { if (!this.grid) return; for (const k of x.cells ?? []) { const s = this.grid.get(k); s?.delete(x.id); if (s && !s.size) this.grid.delete(k); } x.cells = null; }
  /** Things whose box comes within `pad` of this point, seen from above. Bodies are not among them. */
  close(x, z, pad = 0) {
    for (const id of this.moved) { const e = this.ents.get(id); if (!e) continue; const b = this.bounds(id), at = [b.min.x, b.max.x, b.min.z, b.max.z].map((v) => Math.floor(v / CELL)), key = at.join(); if (e.cells && e.at === key) continue; this.lift(e); e.at = key; e.cells = []; for (let i = at[0]; i <= at[1]; i++) for (let j = at[2]; j <= at[3]; j++) { const k = spot(i, j); let s = this.grid.get(k); if (!s) this.grid.set(k, (s = new Set())); s.add(id); e.cells.push(k); } } this.moved.clear();
    const out = new Set(); for (let i = Math.floor((x - pad) / CELL); i <= Math.floor((x + pad) / CELL); i++) for (let j = Math.floor((z - pad) / CELL); j <= Math.floor((z + pad) / CELL); j++) for (const id of this.grid.get(spot(i, j)) ?? []) { const b = this.bounds(id); if (x >= b.min.x - pad && x <= b.max.x + pad && z >= b.min.z - pad && z <= b.max.z + pad) out.add(id); } return out;
  }

  /** Where it is and how much room it takes, in the world. */
  bounds(id) { const x = this.ents.get(id); if (x.stale) { x.group.updateWorldMatrix(true, false); x.box.makeEmpty(); x.object.updateMatrixWorld(true); const b = new THREE.Box3(); for (const o of x.nodes) if (o.geometry) { if (o.isInstancedMesh) { o.computeBoundingBox(); b.copy(o.boundingBox); } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.copy(o.geometry.boundingBox); } x.box.union(b.applyMatrix4(o.matrixWorld)); } if (x.box.isEmpty()) x.box.setFromCenterAndSize(this.where(id), new THREE.Vector3(0.1, 0.1, 0.1)); x.stale = false; } return x.box; }
  where(id) { const x = this.ents.get(id); x.group.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(x.group.matrixWorld); }
  turn(id) { const x = this.ents.get(id); x.group.updateWorldMatrix(true, false); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(x.group.matrixWorld)); }
  /** Is this one carried, at any remove, by that one? */
  under(id, top) { for (let x = this.ents.get(id), n = 0; x && n < 50; x = x.parent && this.ents.get(x.parent.id), n++) if (x.id === top) return true; return false; }
}
