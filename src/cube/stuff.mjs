// What the world is made of. A block keeps the same nature whether it is part of something alive or stands in a wall:
// there are no recipes and no list of what may be
// built. Each block does one simple thing; what a thing is for comes from the order and the way they are put together.
export const M = [null,
  { ch: '心', name: 'heart', w: 1, hard: 2, like: '活的東西都有一顆，也只有一顆。心壞了就死，全身散成一地方塊。要出手的時候，心會向旁邊的方塊發出顫動。' },
  { ch: '肉', name: 'flesh', w: 1, hard: 1, like: '出力，也能吃。身上越多跑得越快、咬得越重。受到顫動會猛衝一下。立著或躺著的肉，誰餓了都想吃。' },
  { ch: '木', name: 'wood', w: 0.4, hard: 2, like: '輕。身上夠輕就能過水，彈出去也飛得遠。' },
  { ch: '石', name: 'stone', w: 3, hard: 5, like: '硬，重。' },
  { ch: '鐵', name: 'iron', w: 4, hard: 8, like: '最硬也最重。會把顫動傳給旁邊的方塊，一塊接一塊，多遠都傳得到。' },
  { ch: '膠', name: 'gum', w: 1, hard: 1, like: '黏。長在身上能多帶東西；立在地上，從旁邊過的都走不快。受到顫動就噴開，附近的陌生人會被黏住一會兒。' },
  { ch: '磁', name: 'magnet', w: 2, hard: 3, like: '受到顫動，就把附近的陌生人和散落的方塊往自己這裡拉。' },
  { ch: '簧', name: 'spring', w: 1, hard: 2, like: '受到顫動，就往顫動去的方向彈：那邊緊接著的一整排方塊（最多四塊）會一起飛出去，落地時每一塊都受到一次顫動；那邊站著別人，就把他彈飛；什麼都沒有，就把自己的身體往反方向彈開。' },
  { ch: '焰', name: 'ember', w: 1, hard: 1, like: '受到顫動就炸開，這一塊也就沒了。旁邊的焰會跟著炸。' },
  { ch: '眼', name: 'eye', w: 1, hard: 1, like: '看得更遠。陌生人靠近時，會自己發出顫動，不用誰下令。' },
  { ch: '鐘', name: 'clock', w: 1, hard: 2, like: '受到顫動，過一會兒才傳給旁邊其他的方塊。飛出去的一排裡，排在它後面的也會晚一會兒才發作。' },
];
export const HEART = 1, FLESH = 2, WOOD = 3, STONE = 4, IRON = 5, GUM = 6, MAGNET = 7, SPRING = 8, EMBER = 9, EYE = 10, CLOCK = 11;
export const of = (s) => M.findIndex((m) => m && (m.ch === s || m.name === s));
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const turn = (dx, dy, d) => (d === 0 ? [dx, dy] : d === 1 ? [-dy, dx] : d === 2 ? [-dx, -dy] : [dy, -dx]);
export class Refused extends Error {}

/** Rows of characters into parts around the heart. The top row is the front. */
export function readShape(rows, { heart = true, max = 24, side = 7 } = {}) {
  if (typeof rows === 'string') rows = rows.split(/[\n/]/);
  if (!Array.isArray(rows) || !rows.length || rows.length > side || rows.some((r) => typeof r !== 'string')) throw new Refused(`形狀要用一到 ${side} 列文字來畫，每個字是一塊，空格或「．」是空的`);
  const o = []; rows.forEach((r, y) => [...r].forEach((c, x) => { if (/[\s．。.·_　]/.test(c)) return; const m = of(c); if (m < 1) throw new Refused(`沒有「${c}」這種方塊。有的是：${M.slice(1).map((q) => q.ch).join('')}`); o.push([x, y, m]); }));
  if (!o.length) throw new Refused('什麼都沒畫'); if (o.length > max) throw new Refused(`最多 ${max} 塊`); if (Math.max(...o.map((p) => p[0])) - Math.min(...o.map((p) => p[0])) >= side) throw new Refused(`最寬 ${side} 塊`);
  const h = o.filter((p) => p[2] === HEART); if (!heart) { if (h.length) throw new Refused('心只長在活的東西上，不能拿來蓋'); return o; }
  if (h.length !== 1) throw new Refused('活的東西要有一顆心，也只能有一顆');
  const plan = [h[0], ...o.filter((p) => p !== h[0])].map(([x, y, m]) => [x - h[0][0], y - h[0][1], m]); if (joined(plan).length !== plan.length) throw new Refused('有方塊沒有跟心連在一起（只算上下左右相鄰）');
  return plan;
}
/** The indexes of the parts still joined to the heart. */
export function joined(plan, alive = () => true) {
  const at = new Map(plan.map((p, i) => [`${p[0]},${p[1]}`, i])), seen = new Set([0]); for (const i of seen) for (const [a, b] of DIRS) { const j = at.get(`${plan[i][0] + a},${plan[i][1] + b}`); if (j !== undefined && !seen.has(j) && alive(j)) seen.add(j); }
  return [...seen];
}
export const drawShape = (plan) => { const xs = plan.map((p) => p[0]), ys = plan.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), g = Array.from({ length: Math.max(...ys) - y0 + 1 }, () => Array(Math.max(...xs) - x0 + 1).fill('．')); for (const [x, y, m] of plan) g[y - y0][x - x0] = M[m].ch; return g.map((r) => r.join('')); };
export const count = (ms) => { const o = {}; for (const m of ms) o[m] = (o[m] ?? 0) + 1; return o; };
export const tell = (c) => Object.entries(c).filter(([, n]) => n > 0).map(([m, n]) => `${M[m].ch}${n}`).join(' ') || '沒有';
/** What a body of these parts comes to. */
export function nature(ms) {
  const n = count(ms), w = ms.reduce((s, m) => s + M[m].w, 0), flesh = n[FLESH] ?? 0;
  return { w, flesh, speed: flesh ? Math.min(6, 0.6 + (7 * flesh) / w) : 0.35, floats: w / ms.length <= 0.9, sight: 11 + 4 * Math.min(3, n[EYE] ?? 0), holds: 1 + 2 * (n[GUM] ?? 0), might: ms.reduce((s, m) => s + M[m].hard, 0) * (1 + flesh * 0.25), full: 60 + 20 * flesh };
}
