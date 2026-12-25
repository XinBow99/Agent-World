// Agents have no screen, so the server draws what they would see: a small picture, in plain JavaScript.
import zlib from 'node:zlib'; import * as THREE from 'three'; import { CELL, SEA } from '../web/land.mjs';
const FAR = 130, NEAR = 0.15;

function png(w, h, rgb) {
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2; const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

/** A picture from `eye` towards `to`. hide: ids that are not to be drawn. Returns a PNG buffer. */
export function see({ stage, land, hour, eye, to, hide = new Set(), only = null, w = 480, h = 320, fov = 65 }) {
  const cam = new THREE.PerspectiveCamera(fov, w / h, NEAR, FAR); cam.position.copy(eye); cam.lookAt(to); cam.updateMatrixWorld(); const view = cam.matrixWorldInverse, f = cam.projectionMatrix.elements[5], fx = cam.projectionMatrix.elements[0];
  const day = Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI)), power = 0.42 + 0.4 * day, sun = new THREE.Vector3(Math.cos(((hour - 6) / 12) * Math.PI), Math.max(0.35, day), 0.35).normalize();
  const rgb = Buffer.alloc(w * h * 3), depth = new Float32Array(w * h).fill(Infinity), sky = new THREE.Color().setHSL(0.57, 0.4, 0.12 + 0.6 * day).multiplyScalar(255); for (let y = 0; y < h; y++) for (let x = 0, k = 1.12 - (y / h) * 0.24; x < w; x++) { const i = (y * w + x) * 3; rgb[i] = Math.min(255, sky.r * k); rgb[i + 1] = Math.min(255, sky.g * k); rgb[i + 2] = Math.min(255, sky.b * k); }
  let left = 220000; const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
  function fill(p, q, r, R, G, Bl) { // three points already on the screen, with depth
    const x0 = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]))), x1 = Math.min(w - 1, Math.floor(Math.max(p[0], q[0], r[0]))), y0 = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]))), y1 = Math.min(h - 1, Math.floor(Math.max(p[1], q[1], r[1]))), area = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); if (!area || x0 > x1) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const a = ((q[0] - x) * (r[1] - y) - (q[1] - y) * (r[0] - x)) / area, b = ((r[0] - x) * (p[1] - y) - (r[1] - y) * (p[0] - x)) / area, c = 1 - a - b; if (a < 0 || b < 0 || c < 0) continue; const z = 1 / (a * p[2] + b * q[2] + c * r[2]), i = y * w + x; if (z >= depth[i]) continue; depth[i] = z; const fog = Math.max(0, z / FAR - 0.35) * 0.9, k = 1 - Math.min(0.85, fog); rgb[i * 3] = R * k + sky.r * (1 - k); rgb[i * 3 + 1] = G * k + sky.g * (1 - k); rgb[i * 3 + 2] = Bl * k + sky.b * (1 - k); }
  }
  const screen = (v) => [(((v.x * fx) / -v.z) * 0.5 + 0.5) * w, (0.5 - ((v.y * f) / -v.z) * 0.5) * h, 1 / -v.z];
  function tri(a, b, c, col, glow) { // world space
    if (--left < 0) return; n.subVectors(b, a).cross(e.subVectors(c, a)).normalize(); const lit = Math.min(1.15, power + Math.abs(n.dot(sun)) * (0.25 + 0.35 * day)), R = Math.min(255, (col.r * lit + glow.r) * 255), G = Math.min(255, (col.g * lit + glow.g) * 255), Bl = Math.min(255, (col.b * lit + glow.b) * 255);
    const v = [a, b, c].map((p) => p.clone().applyMatrix4(view)), out = []; for (let i = 0; i < 3; i++) { const p = v[i], q = v[(i + 1) % 3], pi = p.z < -NEAR, qi = q.z < -NEAR; if (pi) out.push(p); if (pi !== qi) out.push(p.clone().lerp(q, (-NEAR - p.z) / (q.z - p.z))); } if (out.length < 3) return; const s = out.map(screen); for (let i = 2; i < s.length; i++) fill(s[0], s[i - 1], s[i], R, G, Bl);
  }
  const srgb = (c) => new THREE.Color().copy(c).convertLinearToSRGB(), black = new THREE.Color(0, 0, 0), look = new THREE.Vector3().subVectors(to, eye).normalize();
  if (!only) { // the ground, coarser far away
    const green = new THREE.Color(0.36, 0.5, 0.27), sand = new THREE.Color(0.76, 0.69, 0.5), stone = new THREE.Color(0.5, 0.49, 0.47), snow = new THREE.Color(0.9, 0.92, 0.94), sea = new THREE.Color(0.18, 0.4, 0.55), g = (x, z) => new THREE.Vector3(x, land.at(x, z), z);
    for (const [step, from, upto] of [[CELL, 0, 36], [CELL * 4, 32, FAR]]) for (let x = Math.floor((eye.x - upto) / step) * step; x < eye.x + upto; x += step) for (let z = Math.floor((eye.z - upto) / step) * step; z < eye.z + upto; z += step) {
      const dx = x + step / 2 - eye.x, dz = z + step / 2 - eye.z, d = Math.max(Math.abs(dx), Math.abs(dz)); if (d > upto || d < from || (d > 12 && dx * look.x + dz * look.z < -step)) continue;
      const a = g(x, z), b = g(x + step, z), c = g(x, z + step), q = g(x + step, z + step), y = (a.y + q.y) / 2, slope = Math.abs(a.y - q.y) / step, col = y < 0.9 ? sand : y > 34 ? snow : slope > 1.1 ? stone : green; tri(a, c, b, col, black); tri(b, c, q, col, black); if (Math.min(a.y, b.y, c.y, q.y) < SEA) { for (const p of [a, b, c, q]) p.y = SEA; tri(a, c, b, sea, black); tri(b, c, q, sea, black); }
    }
  }
  const mw = new THREE.Matrix4(), im = new THREE.Matrix4(), ball = new THREE.Sphere(), here = []; for (const x of stage.ents.values()) { if (hide.has(x.id) || (only && !only.has(x.id))) continue; stage.bounds(x.id).getBoundingSphere(ball); const d = ball.center.distanceTo(eye) - ball.radius; if (d < FAR && look.dot(e.subVectors(ball.center, eye)) > -ball.radius) here.push([d, x]); }
  for (const [, x] of here.sort((p, q) => p[0] - q[0])) for (const o of x.meshes) {
    let on = true; for (let q = o; q && on; q = q.parent) on = q.visible; const pos = o.geometry?.attributes.position; if (!on || !pos) continue; const mats = [o.material].flat(), ix = o.geometry.index, count = ix ? ix.count : pos.count, vc = mats[0]?.vertexColors && o.geometry.attributes.color;
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      mw.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(k, im); mw.multiply(im); } const tint = new THREE.Color(); if (o.instanceColor) o.getColorAt(k, tint);
      for (const g of mats.length > 1 && o.geometry.groups.length ? o.geometry.groups : [{ start: 0, count, materialIndex: 0 }]) { const m = mats[g.materialIndex ?? 0]; if (!m || m.opacity < 0.3) continue; const base = m.color ? m.color.clone().multiply(tint) : new THREE.Color(0.6, 0.6, 0.8), col = srgb(base), glow = m.emissive ? srgb(m.emissive.clone().multiplyScalar(Math.min(2, m.emissiveIntensity))) : m.isMeshBasicMaterial ? col.clone().multiplyScalar(0.5) : black;
        for (let i = g.start; i + 2 < Math.min(count, g.start + g.count); i += 3) { const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2; A.fromBufferAttribute(pos, a).applyMatrix4(mw); B.fromBufferAttribute(pos, b).applyMatrix4(mw); C.fromBufferAttribute(pos, c).applyMatrix4(mw); tri(A, B, C, vc ? srgb(new THREE.Color().fromBufferAttribute(vc, a).multiply(base)) : col, glow); } }
    }
  }
  return png(w, h, rgb);
}
