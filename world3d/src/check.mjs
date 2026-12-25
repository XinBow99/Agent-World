// What may leave the sandbox and reach every spectator's computer: shapes and colours, of a bearable size. No code, no addresses.
import { createHash } from 'node:crypto'; import { gzipSync } from 'node:zlib';
export const LIMIT = { json: 1_000_000, tris: 40_000, nodes: 400, span: 120, lights: 4, texels: 512 * 512 };
const OBJECTS = new Set(['Object3D', 'Group', 'Mesh', 'InstancedMesh', 'SkinnedMesh', 'Bone', 'Line', 'LineSegments', 'LineLoop', 'Points', 'Sprite', 'PointLight', 'SpotLight', 'LOD']);
const MATERIALS = new Set(['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshBasicMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial', 'MeshToonMaterial', 'MeshNormalMaterial', 'MeshMatcapMaterial', 'LineBasicMaterial', 'LineDashedMaterial', 'PointsMaterial', 'SpriteMaterial']);
const ARRAYS = new Set(['Float32Array', 'Uint16Array', 'Uint32Array', 'Uint8Array', 'Uint8ClampedArray', 'Int8Array', 'Int16Array', 'Int32Array']);
const no = (m) => { throw new Error(m); }, list = (v) => (Array.isArray(v) ? v : []), numbers = (a, what) => { if (!Array.isArray(a) || a.some((v) => typeof v !== 'number' || Math.abs(v) > 1e6)) no(`${what} 裡有不是數字或太大的值（NaN、Infinity？）`); };
const attribute = (a, what) => { if (!ARRAYS.has(a?.type) || !(a.itemSize >= 1 && a.itemSize <= 16)) no(`${what} 的格式不對`); numbers(a.array, what); return a.array.length / a.itemSize; };

/** Checks and trims in place. Returns the size of the thing, or throws what is wrong with it. */
export function check(j) {
  const size = JSON.stringify(j ?? null).length; if (size > LIMIT.json) no(`太大了：${size} 位元組，上限 ${LIMIT.json}。減少面數，或用 InstancedMesh`);
  if (!j?.object) no('沒有物件'); const geo = new Map(); let tris = 0, nodes = 0, lights = 0;
  for (const g of list(j.geometries)) { if (g?.type !== 'BufferGeometry' || !g.data?.attributes) no('幾何要是一般的 BufferGeometry'); const p = g.data.attributes.position, n = p ? attribute(p, 'position') : 0; for (const [k, a] of Object.entries(g.data.attributes)) if (attribute(a, k) < n) no(`${k} 的長度比頂點少`); const ix = g.data.index; if (ix) { if (!['Uint16Array', 'Uint32Array'].includes(ix.type)) no('index 的格式不對'); if (!list(ix.array).every((v) => Number.isInteger(v) && v >= 0 && v < n)) no('index 指到不存在的頂點'); } geo.set(g.uuid, (ix ? ix.array.length : n) / 3); delete g.userData; }
  for (const m of list(j.materials)) { if (!MATERIALS.has(m?.type)) no(`不支援 ${m?.type}；自訂 shader 會在每個觀眾的顯示卡上執行，所以不開放`); delete m.userData; }
  for (const i of list(j.images)) { const u = i?.url; if (!u || typeof u !== 'object' || Array.isArray(u) || !ARRAYS.has(u.type) || !(u.width > 0 && u.height > 0 && u.width * u.height <= LIMIT.texels)) no('貼圖只能用 DataTexture，最大 512×512'); numbers(u.data, '貼圖'); if (u.data.length < u.width * u.height) no('貼圖資料太短'); }
  (function walk(o, deep) {
    if (deep > 40) no('階層太深'); if (++nodes > LIMIT.nodes) no(`零件太多，上限 ${LIMIT.nodes} 個。用 InstancedMesh 或合併幾何`); if (!OBJECTS.has(o?.type)) no(`不能放 ${o?.type}；可以用的有 ${[...OBJECTS].join('、')}`);
    if (o.type.endsWith('Light')) { if (++lights > LIMIT.lights) no(`一個作品最多 ${LIMIT.lights} 盞燈`); o.castShadow = false; o.distance = Math.min(60, o.distance || 60); o.intensity = Math.min(500, Math.max(0, o.intensity || 0)); delete o.shadow; }
    let k = 1; if (o.type === 'InstancedMesh') { attribute(o.instanceMatrix, 'instanceMatrix'); k = o.count; if (!(Number.isInteger(k) && k >= 0 && k * 16 <= o.instanceMatrix.array.length)) no('InstancedMesh 的 count 不對'); if (o.instanceColor) attribute(o.instanceColor, 'instanceColor'); } if (o.type.includes('Mesh')) tris += (geo.get(o.geometry) ?? 0) * k;
    if (o.matrix) numbers(o.matrix, '位置'); delete o.userData; delete o.animations; for (const c of list(o.children)) walk(c, deep + 1);
  })(j.object, 0);
  if (tris > LIMIT.tris) no(`面數太多：${Math.round(tris)}，上限 ${LIMIT.tris}`); delete j.animations; delete j.skeletons; return { size, tris: Math.round(tris), nodes };
}
export const rowsOk = (rows) => Array.isArray(rows) && rows.length <= LIMIT.nodes && rows.every((r) => Array.isArray(r) && r.length === 16 && r.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 2 ** 24));

/** Checks a model and packs it for good: equal shapes are kept once, and equal models get the same name (`look`). Runs beside the sandbox, not in it. */
export function seal(j) {
  const { tris } = check(j), seen = new Map(), same = new Map(); if (j.geometries) j.geometries = j.geometries.filter((g) => { const k = JSON.stringify(g.data), u = seen.get(k); if (u === undefined) { seen.set(k, g.uuid); return true; } same.set(g.uuid, u); return false; });
  if (same.size) (function walk(o) { if (same.has(o.geometry)) o.geometry = same.get(o.geometry); for (const c of list(o.children)) walk(c); })(j.object);
  const ids = new Map(), raw = JSON.stringify(j).replace(/"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"/g, (u) => { let k = ids.get(u); if (!k) ids.set(u, (k = `"u${ids.size}"`)); return k; });
  return { look: createHash('sha256').update(raw).digest('hex').slice(0, 24), raw, zip: gzipSync(raw, { level: 5 }), size: raw.length, tris };
}
