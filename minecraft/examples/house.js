// A 5x5 cottage: finds its own site, levels it, builds from what I carry.
const soft = b => b === 'air' || /grass$|fern|flower|dandelion|poppy|orchid|mushroom|vine|leaves|dead_bush|sapling|litter/.test(b) && b !== 'grass_block'
const me0 = me(), px = Math.floor(me0.x), pz = Math.floor(me0.z), py = Math.floor(me0.y)
const top = (x, z) => { for (let y = py + 6; y > py - 8; y--) { const b = block(x, y, z); if (b === null) return null; if (!soft(b)) return b === 'water' ? null : y } return null }
let best = null
for (let x = px - 10; x <= px + 5; x++) for (let z = pz - 10; z <= pz + 5; z++) {
  const h = []; let bad = 0
  for (let a = 0; a < 5; a++) for (let c = -1; c < 5; c++) { const t = top(x + a, z + c); t === null ? bad++ : h.push(t) }
  if (bad > 4) continue
  h.sort((a, b) => a - b); const m = h[h.length >> 1]
  const cost = bad * 3 + h.reduce((s, v) => s + Math.abs(v - m), 0) + (block(x, m + 1, z) === 'crafting_table' ? 9 : 0)
  if (!best || cost < best.cost) best = { x, z, y: m, cost }
}
if (!best) throw new Error('no site here')
const { x: X, y: Y, z: Z } = best; log('site', best)
try { walk(X + 2, Y + 1, Z - 3, 2) } catch (e) { log(e.message) }
const more = Math.min(200 - count('oak_planks'), 4 * (count('oak_log') - 12)); if (more > 0) craft('oak_planks', more)
if (!find('crafting_table').some(t => Math.hypot(t.x - X, t.z - Z) < 5)) {
  craft('crafting_table'); const q = me(), qx = Math.floor(q.x), qy = Math.floor(q.y), qz = Math.floor(q.z); let ok
  for (const [a, c, y] of [[-1,0,0],[1,0,0],[0,-1,0],[-1,0,-1],[1,0,-1],[0,-1,-1],[-1,0,1],[1,0,1]]) { try { if (ok = place(qx+a, qy+y, qz+c, 'crafting_table')) break } catch (e) {} }
}
craft('oak_stairs', 28); craft('oak_door'); craft('oak_fence', 3)
log('bag', me().bag)
const put1 = (x, y, z, ...names) => { for (const n of names) if (count(n.split('[')[0])) { try { return place(x, y, z, n) } catch (e) { log(x, y, z, n, e.message); return } } log('ran out of', names[0]) }
// clear and level
for (let y = Y + 6; y > Y; y--) for (let a = -1; a < 6; a++) for (let c = -1; c < 6; c++) { const b = block(X + a, y, Z + c); if (b && b !== 'air' && b !== 'crafting_table') try { dig(X + a, y, Z + c) } catch (e) {} }
for (let a = 0; a < 5; a++) for (let c = 0; c < 5; c++) {
  const edge = a % 4 === 0 || c % 4 === 0
  if (soft(block(X + a, Y - 1, Z + c)) || block(X + a, Y - 1, Z + c) === 'water') put1(X + a, Y - 1, Z + c, 'dirt')
  const f = edge ? 'cobblestone' : 'diorite'
  if (block(X + a, Y, Z + c) !== f) { dig(X + a, Y, Z + c); put1(X + a, Y, Z + c, f, 'andesite') }
}
// walls: log corners, planks, a door to the north, a window in each other side
for (let y = 1; y <= 3; y++) for (let a = 0; a < 5; a++) for (let c = 0; c < 5; c++) {
  const ea = a % 4 === 0, ec = c % 4 === 0; if (!ea && !ec) continue
  if (c === 0 && a === 2 && y < 3) continue
  if (y === 2 && ((ea && c === 2) || (c === 4 && a === 2))) { put1(X + a, Y + y, Z + c, 'oak_fence'); continue }
  put1(X + a, Y + y, Z + c, ea && ec ? 'oak_log' : 'oak_planks')
}
put1(X + 2, Y + 1, Z, 'oak_door[facing=south]')
// roof: ridge runs north-south
for (let c = 0; c < 5; c++) {
  for (const a of [0, 1]) { put1(X + a, Y + 4 + a, Z + c, 'oak_stairs[facing=east]'); put1(X + 4 - a, Y + 4 + a, Z + c, 'oak_stairs[facing=west]')
    if (a === 0 && c % 4 === 0) for (let i = 1; i < 4; i++) put1(X + i, Y + 4, Z + c, 'oak_planks') }
  put1(X + 2, Y + 5, Z + c, 'oak_planks')
}
return { site: best, left: me().bag }
