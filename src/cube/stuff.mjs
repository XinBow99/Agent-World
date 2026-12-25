// What the world is made of. Only four kinds of block besides the heart, each with one plain use, alive or in a wall.
// Everything clever is written by the agents, and is paid for in energy as it happens.
export const M = [null,
  { ch: '心', name: 'heart', w: 1, hard: 2, like: '活的東西都有一顆，也只有一顆。心壞了就死，全身散成一地方塊。' },
  { ch: '能', name: 'cell', w: 1, hard: 1, like: '存能量，也出力。身上越多跑得越快、能存越多；活的東西都靠吃它過日子。立在資源點旁邊，會替你的族抽能量。' },
  { ch: '殼', name: 'shell', w: 3, hard: 5, like: '硬，重。山上的石頭也是它。' },
  { ch: '腦', name: 'brain', w: 1, hard: 1, like: '讓程式一次能多想幾步。' },
  { ch: '眼', name: 'eye', w: 1, hard: 1, like: '看得更遠。' },
];
export const HEART = 1, CELL = 2, SHELL = 3, BRAIN = 4, EYE = 5;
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
  const n = count(ms), w = ms.reduce((s, m) => s + M[m].w, 0), cell = n[CELL] ?? 0, brain = n[BRAIN] ?? 0;
  return { w, cell, speed: cell ? Math.min(6, 0.6 + (7 * cell) / w) : 0.35, sight: 11 + 4 * Math.min(3, n[EYE] ?? 0), holds: 2, might: ms.reduce((s, m) => s + M[m].hard, 0) * (1 + cell * 0.25), full: 50 + 30 * cell, steps: 80 + 160 * brain };
}
