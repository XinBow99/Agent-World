// Everything solid in sight, handed to the graphics card in a few bundles instead of thousands of pieces. A piece keeps its own place in the world, so what moves costs no more than what stands.
import * as THREE from 'three';
const MAPS = ['map', 'normalMap', 'bumpMap', 'aoMap', 'lightMap', 'emissiveMap', 'alphaMap', 'roughnessMap', 'metalnessMap', 'envMap', 'gradientMap', 'matcap', 'specularMap', 'displacementMap', 'transmissionMap'];
/** What a material has in common with others: pieces of the same kind can share a bundle. Colour, gloss and glow travel with the points themselves. */
export function kind(m) {
  if (!m || Array.isArray(m) || m.transparent || m.opacity < 1 || m.alphaTest || m.wireframe || !m.color || MAPS.some((k) => m[k]) || m.transmission > 0) return null; const { uuid, name, color, metadata, ...k } = m.toJSON(), solid = m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial || m.isMeshLambertMaterial;
  if (solid) { for (const q of ['type', 'roughness', 'metalness', 'emissive', 'emissiveIntensity', 'flatShading', 'envMapIntensity', 'envMapRotation', 'reflectivity', 'refractionRatio', 'combine', 'vertexColors']) delete k[q]; return { key: `solid${JSON.stringify(k)}`, solid }; } delete k.vertexColors; return { key: JSON.stringify(k), solid: false, bare: !!m.isMeshBasicMaterial };
}
function dress(m, solid) {
  if (!solid) { const c = m.clone(); c.color.set(0xffffff); c.vertexColors = true; return c; } const c = new THREE.MeshStandardMaterial({ vertexColors: true, side: m.side, fog: m.fog, depthTest: m.depthTest, depthWrite: m.depthWrite, toneMapped: m.toneMapped }); c.customProgramCacheKey = () => 'crowd';
  c.onBeforeCompile = (s) => { s.vertexShader = `attribute vec2 surf; attribute vec3 glow; varying vec2 vSurf; varying vec3 vGlow;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf; vGlow = glow;')}`; s.fragmentShader = `varying vec2 vSurf; varying vec3 vGlow;\n${s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vGlow;')}`; }; return c;
}
const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Color();
/** Several meshes as one, seen from the part that carries them (`inv`). */
export function knit(list, inv, { solid, bare }) {
  let n = 0, t = 0; for (const o of list) { const G = o.geometry, k = G.index?.count ?? G.attributes.position.count; n += solid && o.material.flatShading ? k : G.attributes.position.count; t += k; } const pos = new Float32Array(n * 3), nor = bare ? null : new Float32Array(n * 3), col = new Float32Array(n * 3), surf = solid ? new Float32Array(n * 2) : null, glow = solid ? new Float32Array(n * 3) : null, ix = new Uint32Array(t); let v = 0, q = 0;
  for (const o of list) {
    const G = o.geometry, M = o.material, P = G.attributes.position, N = G.attributes.normal, C = M.vertexColors ? G.attributes.color : null, flat = solid && M.flatShading, k = G.index?.count ?? P.count, count = flat ? k : P.count, from = v; m.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(m); const turn = m.determinant() < 0, at = (i) => (G.index ? G.index.getX(i) : i);
    for (let i = 0; i < count; i++, v++) { const s = flat ? at(i) : i; p.fromBufferAttribute(P, s).applyMatrix4(m).toArray(pos, v * 3); if (nor && !flat) p.fromBufferAttribute(N, s).applyNormalMatrix(nm).toArray(nor, v * 3); c.copy(M.color); if (C) { c.r *= C.getX(s); c.g *= C.getY(s); c.b *= C.getZ(s); } c.toArray(col, v * 3); if (solid) { surf[v * 2] = M.roughness ?? 1; surf[v * 2 + 1] = M.metalness ?? 0; if (M.emissive) c.copy(M.emissive).multiplyScalar(M.emissiveIntensity).toArray(glow, v * 3); } }
    for (let i = 0; i + 2 < k; i += 3) { const l = flat ? [from + i, from + i + 1, from + i + 2] : [from + at(i), from + at(i + 1), from + at(i + 2)]; if (turn) [l[1], l[2]] = [l[2], l[1]]; ix[q] = l[0]; ix[q + 1] = l[1]; ix[q + 2] = l[2]; q += 3; if (flat) { p.fromArray(pos, l[0] * 3); a.fromArray(pos, l[1] * 3).sub(p); b.fromArray(pos, l[2] * 3).sub(p); a.cross(b).normalize(); for (const j of l) a.toArray(nor, j * 3); } }
  }
  const g = new THREE.BufferGeometry(), put = (name, l, s) => l && g.setAttribute(name, new THREE.BufferAttribute(l, s)); put('position', pos, 3); put('normal', nor, 3); put('color', col, 3); put('surf', surf, 2); put('glow', glow, 3); g.setIndex(new THREE.BufferAttribute(ix.subarray(0, q), 1)); g.computeBoundingSphere(); return g;
}
export class Crowd {
  constructor() { this.root = new THREE.Group(); this.pools = new Map(); }
  /** Takes a piece in; says no when it is too large to share. */
  add(k, g, like, id, matrix) {
    const n = g.attributes.position.count, t = g.index.count; if (!t || n > 60000 || t > 200000) return null; const l = this.pools.get(k.key) ?? this.pools.set(k.key, []).get(k.key); let o = l.find((q) => q.instanceCount < q.maxInstanceCount && q.unusedVertexCount >= n && q.unusedIndexCount >= t);
    if (!o && (o = l.find((q) => q.instanceCount < q.maxInstanceCount && q.userData.dead > 0 && q.userData.dead + q.unusedVertexCount >= n && q.userData.gone + q.unusedIndexCount >= t && q.userData.dead > q.userData.max * 0.25))) { o.optimize(); o.userData.dead = o.userData.gone = 0; }
    if (!o) { const max = l.length ? 100000 : Math.max(20000, n); o = new THREE.BatchedMesh(l.length ? 768 : 256, max, Math.max(t, max * 3), dress(like, k.solid)); o.userData = { ids: null, own: [], dead: 0, gone: 0, max }; o.sortObjects = false; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.matrixAutoUpdate = false; l.push(o); this.root.add(o); }
    const gi = o.addGeometry(g), i = o.addInstance(gi), s = g.boundingSphere; o.setMatrixAt(i, matrix); o.userData.own[i] = id; return { o, gi, i, n, t, r: s.radius, c: s.center.clone(), seen: true, key: k.key };
  }
  drop(u) { const { o } = u; o.deleteGeometry(u.gi); o.userData.dead += u.n; o.userData.gone += u.t; if (!o.instanceCount) { o.removeFromParent(); o.dispose(); o.material.dispose(); const l = this.pools.get(u.key); l.splice(l.indexOf(o), 1); } }
  see(u, on) { if (u.seen !== on) { u.seen = on; u.o.setVisibleAt(u.i, on); } }
  /** Before somebody points at something. */
  ready() { for (const o of this.root.children) o.computeBoundingSphere(); }
}
