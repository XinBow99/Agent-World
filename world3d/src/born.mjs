// The plain body each resident wakes up in, written like anything an agent would write.
export const BODY = `// 這是你的身體，一段普通的 three.js 程式，可以整個改寫。正面朝 +Z，腳底在 y = 0。
const skin = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(state.hue ?? 0.1, 0.45, 0.6), roughness: 0.8 });
const dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 });
const body = new THREE.Group();
const part = (name, w, h, d, x, y, z, parent = body, mat = skin) => {
  const pivot = new THREE.Group(); pivot.name = name; pivot.position.set(x, y, z);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); pivot.add(m); parent.add(pivot); return { pivot, m };
};
const torso = part('torso', 0.5, 0.65, 0.28, 0, 1.1, 0);
const head = part('head', 0.34, 0.34, 0.34, 0, 0.55, 0, torso.pivot);
for (const x of [-0.08, 0.08]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.02), dark); e.position.set(x, 0.03, 0.175); head.pivot.add(e); }
const limb = (name, x, y, parent, hand) => { const l = part(name, 0.15, 0.65, 0.16, x, y, 0, parent); l.m.position.y = -0.3; if (hand) { const h = new THREE.Object3D(); h.name = hand; h.position.set(0, -0.65, 0.05); l.pivot.add(h); } return l.pivot; };
const armL = limb('armL', 0.33, 0.28, torso.pivot, 'handL'), armR = limb('armR', -0.33, 0.28, torso.pivot, 'handR');
const legL = limb('legL', 0.13, 0.65, body), legR = limb('legR', -0.13, 0.65, body);
const back = new THREE.Object3D(); back.name = 'back'; back.position.set(0, 0.1, -0.2); torso.pivot.add(back);
let phase = 0;
body.tick = (w) => { // 每秒約 10 次
  phase += w.speed * w.dt * 2.2; const s = w.speed > 0.1 ? Math.sin(phase) * 0.7 : 0;
  legL.rotation.x = s; legR.rotation.x = -s; armL.rotation.x = -s * 0.8; armR.rotation.x = s * 0.8;
};
return body;`;
