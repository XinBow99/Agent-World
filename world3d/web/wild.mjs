// What grows by itself. Nobody stores it: every side works out the same trees and stones for a stretch of land, and only what has been touched is remembered.
import { CHUNK } from './land.mjs'; import { climate, worldAt } from './sky.mjs';

function tree(THREE, state) {
  const h = state.h, pos = [], col = [], leaf = new THREE.Color().setHSL(0.27 + state.v * 0.08, 0.42, 0.26 + state.v * 0.08), bark = new THREE.Color(0x6b4a2f);
  const add = (g, c, x, y, z) => { const p = (g.index ? g.toNonIndexed() : g).attributes.position; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); col.push(c.r, c.g, c.b); } };
  add(new THREE.CylinderGeometry(0.025 * h, 0.05 * h, h * 0.5, 6, 1, true), bark, 0, h * 0.25, 0);
  const kind = state.kind; if (kind === 'cactus') { pos.length = col.length = 0; const g = new THREE.Color().setHSL(0.33, 0.35, 0.3 + state.v * 0.06); add(new THREE.CylinderGeometry(0.07 * h, 0.085 * h, h * 0.7, 8), g, 0, h * 0.35, 0); for (const s of [1, -1]) { const y = h * (s > 0 ? 0.3 : 0.4); add(new THREE.BoxGeometry(0.2 * h, 0.08 * h, 0.08 * h), g, s * 0.13 * h, y, 0); add(new THREE.CylinderGeometry(0.045 * h, 0.05 * h, h * 0.24, 7), g, s * 0.21 * h, y + h * 0.1, 0); } }
  else if (kind === 'palm') { add(new THREE.CylinderGeometry(0.022 * h, 0.03 * h, h * 0.45, 6, 1, true), bark, 0, h * 0.7, 0); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, g = new THREE.ConeGeometry(h * 0.07, h * 0.42, 4); g.scale(1, 1, 0.3); g.rotateZ(-1.95); g.translate(h * 0.19, 0, 0); g.rotateY(a); add(g, leaf, 0, h * 0.9, 0); } }
  else if (kind === 'acacia') { add(new THREE.CylinderGeometry(h * 0.42, h * 0.3, h * 0.1, 9), leaf.offsetHSL(-0.06, 0, 0.03), 0, h * 0.66, 0); add(new THREE.CylinderGeometry(h * 0.24, h * 0.3, h * 0.08, 8), leaf, h * 0.1, h * 0.75, 0); add(new THREE.CylinderGeometry(h * 0.02, h * 0.03, h * 0.2, 5), bark, 0, h * 0.56, 0); }
  else if (kind === 'jungle') { add(new THREE.CylinderGeometry(0.025 * h, 0.03 * h, h * 0.3, 6, 1, true), bark, 0, h * 0.6, 0); for (const [x, y, z, r] of [[0, 0.9, 0, 0.26], [0.2, 0.78, 0.05, 0.2], [-0.18, 0.8, -0.1, 0.21], [0.02, 0.74, 0.2, 0.17]]) add(new THREE.IcosahedronGeometry(h * r, 0), leaf, x * h, y * h, z * h); }
  else if (state.pine) for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(h * (0.28 - i * 0.06), h * 0.34, 7), leaf, 0, h * (0.45 + i * 0.2), 0);
  else for (const [x, y, z, r] of [[0, 0.68, 0, 0.27], [0.16, 0.56, 0.08, 0.19], [-0.14, 0.6, -0.1, 0.2]]) add(new THREE.IcosahedronGeometry(h * r, 0), leaf, x * h, y * h, z * h);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
}
function rock(THREE, state) {
  const s = state.s, m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.09, 0.05, 0.36 + state.v * 0.16), roughness: 1, flatShading: true }));
  m.scale.set(1, 0.65 + state.v * 0.3, 0.9); m.rotation.set(state.v, state.v * 6, 0); m.position.y = s * 0.3; const g = new THREE.Group(); g.add(m); return g;
}
const MAKE = { 樹: tree, 棕櫚: tree, 仙人掌: tree, 石頭: rock };
export const grow = (THREE, e) => MAKE[e.name](THREE, e.state);
/** The same thing as an agent would write it, to read and to rewrite. */
export const codeOf = (name) => `${MAKE[name].toString()}\nreturn ${MAKE[name].name}(THREE, state);`;
export const WILD = /^n(-?\d{1,6})_(-?\d{1,6})_(\d{1,2})$/;
export const chunkOf = (v) => Math.floor(v / CHUNK);

/** Everything wild in one square of land: [{ id, name, state, p, r }]. */
export function wildIn(land, cx, cz) {
  const out = []; for (let i = 0; i < 15; i++) {
    const r = (k) => land.rand(cx * 16 + i, cz, 70 + k), x = (cx + r(1)) * CHUNK, z = (cz + r(2)) * CHUNK, y = land.at(x, z), stone = i > 11, steep = Math.abs(land.at(x + 2, z) - y) + Math.abs(land.at(x, z + 2) - y); if (y < (stone ? 0.2 : 1.2) || Math.hypot(x, z) < 9) continue; if (!stone && worldAt(x)) continue; const c = stone ? null : climate(land, x, y, z), new_ = Math.min(Math.abs(x) - 900, 1e9) > 0 || z < -1500 || z > 6000; // where nobody has built, woods may be thicker than they were
    if (stone ? r(7) > 0.5 : steep > 2.4 || y > 34 || r(7) > land.noise(x / 75, z / 75, 8) * 1.25 * (new_ ? 1 + c.lush * 0.9 : 1) * (1 - c.dry * 0.82) * (1 - c.cold)) continue; const n = (v, d) => +v.toFixed(d), kind = stone || c.warm < 20.5 ? (c && c.dry > 0.6 && c.warm > 9 ? 'cactus' : null) : c.dry > 0.6 ? 'cactus' : y < 4 && c.wet > 0.35 ? 'palm' : c.wet > 0.66 ? 'jungle' : c.wet < 0.52 && r(8) < 0.8 ? 'acacia' : null;
    out.push({ id: `n${cx}_${cz}_${i}`, name: stone ? '石頭' : kind === 'cactus' ? '仙人掌' : kind === 'palm' ? '棕櫚' : '樹', state: stone ? { s: n(0.4 + r(3) ** 3 * 2.4, 2), v: n(r(4), 2) } : { h: n((3.2 + r(3) * 5) * (kind === 'jungle' ? 1.5 : kind === 'cactus' ? 0.6 : c.warm < 1 ? 0.5 : 1), 2), v: n(r(4), 2), pine: !kind && (c.warm < 9 || (c.warm < 20.5 && y > 8) || r(6) < 0.25 * (1 - c.hot)), ...(kind && { kind }) }, p: [n(x, 3), n(y, 3), n(z, 3)], r: [0, n(r(5) * 6.28, 3), 0] });
  } return out;
}
