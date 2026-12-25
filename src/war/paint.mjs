// The map as a PNG, for agents that can see. Made by hand, so nothing needs installing. The drawing itself is in atlas.mjs.
import zlib from 'node:zlib'; import { createHash } from 'node:crypto';
import { COLORS, CREAM, INK, L, PH, PW, S, Sheet, THING, U, counters, ground, scenery, signs } from './atlas.mjs';
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(zlib.crc32(b), b.length + 4); return o; };
/** Cut down to the nations' own colours and the commonest others, 256 in all, everything else to its nearest: a quarter of the size, and hardly to be told apart. */
function png(b) {
  const n = PW * PH, tone = new Uint16Array(n), many = new Uint32Array(32768); for (let i = 0; i < n; i++) many[(tone[i] = ((b[i * 3] >> 3) << 10) | ((b[i * 3 + 1] >> 3) << 5) | (b[i * 3 + 2] >> 3))]++;
  const used = [...many.keys()].filter((c) => many[c]).sort((a, b) => many[b] - many[a]), rgb = (c) => [c >> 10, (c >> 5) & 31, c & 31], own = [...COLORS.map((c) => c.slice(1)), CREAM, INK].map((c) => ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3)), top = [...new Set([...own, ...used])].slice(0, 256).map(rgb), to = new Uint8Array(32768); for (const c of used) { const [x, y, z] = rgb(c); let d = 1e9; for (let k = 0; k < top.length; k++) { const q = top[k], e = 3 * (q[0] - x) ** 2 + 4 * (q[1] - y) ** 2 + 2 * (q[2] - z) ** 2; if (e < d) { d = e; to[c] = k; if (!e) break; } } }
  const raw = Buffer.alloc((PW + 1) * PH); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) raw[y * (PW + 1) + x + 1] = to[tone[y * PW + x]];
  const head = Buffer.alloc(13); head.writeUInt32BE(PW, 0); head.writeUInt32BE(PH, 4); head[8] = 8; head[9] = 3; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(top.flatMap((q) => q.map((v) => (v << 3) | (v >> 2))))), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
const kept = new Map(); // the land is kept between calls; it seldom changes
const country = (land) => { const key = createHash('sha1').update(land).digest('base64'); let p = kept.get(key); if (!p) { p = ground(land); if (kept.size > 5) kept.delete(kept.keys().next().value); kept.set(key, p); } return new Sheet(p); };

export function paint({ box = null, squads = [], hazards = [], ...o }) {
  const p = country(o.land), tint = (id) => COLORS[Math.max(0, o.order.indexOf(id)) % COLORS.length].slice(1); scenery(p, { ...o, hazards }); for (const c of counters(squads, o.cities ?? [])) THING.token(p, c.X, c.Y, tint(c.owner), c.kind, c.n); signs(p, hazards);
  if (box) { const x = L + box.x * S, y = U + box.y * S, w = box.w * S, h = box.h * S; for (const [t, c] of [[4, INK], [2, CREAM]]) p.path([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], t, c); }
  return png(p.b);
}
export const legend = (order) => `圖片是整張地圖（字元地圖是白框裡的放大）。邊上的數字是座標，每 10 格一條虛線。\n各國：${order.map((id, i) => `${i + 1} ${id}（${COLORS[i % COLORS.length][0]}）`).join('、')}\n城=有城牆的房子，旗上的號碼是哪一國，皇冠是首都　色塊與色框=領土　小旗=旗　石塔=塔　石牆=牆　木板=橋\n棋子顏色是哪一國，圖案是兵種：交叉劍=步兵　弓箭=弓兵　投石車=攻城器　帆船=船　鎬=工人　眼睛=斥候，下面是人數\n金色田=農地　藍水晶=鐵礦　大圓徽=災害，實線框是進行中，虛線框是快來了`;
