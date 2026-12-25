// Who holds which ground, as shapes to draw. Many flags of one nation become one outline; where two nations' claims
// overlap the nearest flag holds the tile and the older one wins a tie, the same as polityAt in src/polity.mjs.
const mod = (a, n) => ((a % n) + n) % n;

/** One entry per connected piece, largest first: { p, size, x0, x1, loops: [{ pts, open }], rows: Map(y → [[from, to)…]) }. x runs on past the seam of the world. */
export function lands(polities, planet, W, H) {
  const held = new Map(), out = [];
  for (const p of polities) for (const c of p.claims) if (c.planet === planet) for (let y = Math.max(0, c.y - c.r); y <= Math.min(H - 1, c.y + c.r); y++) for (let x = c.x - c.r; x <= c.x + c.r; x++) {
    const k = y * W + mod(x, W), d = Math.max(Math.abs(x - c.x), Math.abs(y - c.y)), q = held.get(k); if (!q || d < q.d) held.set(k, { p, d });
  }
  const seen = new Set();
  for (const [k0, { p }] of held) {
    if (seen.has(k0)) continue; seen.add(k0); const tiles = [[k0 % W, Math.floor(k0 / W)]], same = (x, y) => y >= 0 && y < H && held.get(y * W + mod(x, W))?.p === p, edges = new Map(), cols = new Map(); let x0 = Infinity, x1 = -Infinity;
    const edge = (x, y, u, v) => { const k = `${x},${y}`; if (edges.has(k)) edges.get(k).push([u, v]); else edges.set(k, [[u, v]]); };
    for (let n = 0; n < tiles.length; n++) {
      const [x, y] = tiles[n]; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); if (cols.has(y)) cols.get(y).push(x); else cols.set(y, [x]);
      for (const [u, v] of [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]) { const k = v * W + mod(u, W); if (same(u, v) && !seen.has(k)) { seen.add(k); tiles.push([u, v]); } }
      if (!same(x, y - 1)) edge(x, y, x + 1, y); if (!same(x + 1, y)) edge(x + 1, y, x + 1, y + 1); if (!same(x, y + 1)) edge(x + 1, y + 1, x, y + 1); if (!same(x - 1, y)) edge(x, y + 1, x, y);
    }
    const loops = []; for (const [k, first] of edges) while (first.length) { // follow the border, keeping only its corners
      const start = k.split(',').map(Number), pts = [start]; let at = start, dir = null, next;
      while ((next = edges.get(`${at}`)) && next.length) {
        const i = next.length > 1 && dir ? Math.max(0, next.findIndex(([u, v]) => u - at[0] === -dir[1] && v - at[1] === dir[0])) : 0, to = next.splice(i, 1)[0], turn = [to[0] - at[0], to[1] - at[1]]; // two ways on: turn right, so corners that only touch stay apart
        if (dir && turn[0] === dir[0] && turn[1] === dir[1]) pts[pts.length - 1] = to; else pts.push(to); dir = turn; at = to; if (at[0] === start[0] && at[1] === start[1]) break;
      }
      const open = at[0] !== start[0] || at[1] !== start[1]; if (!open) { pts.pop(); const [a, b, z] = [pts[0], pts[1], pts.at(-1)]; if ((b[0] - a[0]) * (z[1] - a[1]) === (b[1] - a[1]) * (z[0] - a[0])) pts.shift(); } loops.push({ pts, open }); // open only when a nation reaches right round the world
    }
    const rows = new Map(); for (const [y, xs] of [...cols].sort((a, b) => a[0] - b[0])) { const runs = []; for (const x of xs.sort((a, b) => a - b)) if (runs.at(-1)?.[1] === x) runs.at(-1)[1]++; else runs.push([x, x + 1]); rows.set(y, runs); }
    out.push({ p, size: tiles.length, x0, x1, loops, rows });
  } return out.sort((a, b) => b.size - a.size);
}

/** Where to write the name: over the topmost stretch in view, so it stays readable when the top border is off screen. */
export function nameSpot(land, left, right, top) {
  let best = null; for (const [y, runs] of land.rows) { if (y + 1 <= top) continue; for (const [a, b] of runs) { const l = Math.max(a, left), r = Math.min(b, right); if (r > l && (!best || r - l > best.w)) best = { x: (l + r) / 2, y: Math.max(y, top), w: r - l, edge: y >= top }; } if (best) return best; } return null;
}
