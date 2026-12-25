// Scripted nations, for finding out whether one way of playing always wins. They only use what view() shows them.
import { dist, W, H, walkable, sailable, idx } from './map.mjs';
import { R } from './world.mjs';

// workers: how many to want per city; strike: soldiers wanted before marching; towers: per city; cities: how many to found; raid: go for flags; bows: archers for every soldier
export const STYLES = {
  rush: { zh: '速攻', workers: 5, strike: 10, towers: 0, cities: 1, ratio: 1.0 },
  turtle: { zh: '龜守', workers: 10, strike: 45, towers: 4, cities: 2, ratio: 2.2, bows: 0.8, moat: true },
  expand: { zh: '擴張', workers: 9, strike: 26, towers: 1, cities: 6, ratio: 1.5, bows: 0.3 },
  raid: { zh: '偷襲', workers: 8, strike: 14, towers: 1, cities: 3, ratio: 1.3, raid: true },
  nomad: { zh: '遷徙', workers: 8, strike: 24, towers: 0, cities: 4, ratio: 1.5, move: true },
  navy: { zh: '海軍', workers: 8, strike: 20, towers: 1, cities: 3, ratio: 1.5, ships: 5, bows: 0.3 },
};

/** map is the live one: the lie of the land is no secret, only who stands on it. */
export function brain(style, map) {
  const S = STYLES[style], mem = { towns: new Map(), banners: new Map(), foe: null, n: 0 };
  return (v) => {
    const out = [], say = (o) => out.push(o); let { food, iron } = v; const mine = v.cities, cap = mine[0], near = (l, p) => [...l].sort((a, b) => dist(a, p) - dist(b, p))[0];
    for (const [k, t] of mem.towns) if (t.r < v.round - 60) mem.towns.delete(k); for (const t of v.towns) mem.towns.set(t.name, { ...t, r: v.round }); for (const c of mine) mem.towns.delete(c.name);
    const bad = (p, soon = 4) => v.hazards.find((h) => dist(h, p) <= h.r && h.start <= v.round + soon), W_ = v.squads.filter((s) => s.kind === 'worker'), A = v.squads.filter((s) => s.kind === 'soldier' && !s.aboard), B = v.squads.filter((s) => s.kind === 'archer' && !s.aboard), E = v.squads.filter((s) => s.kind === 'siege'), F = v.squads.filter((s) => s.kind === 'ship');
    const flee = (s) => { const h = bad(s); if (!h) return false; for (let r = h.r + 1; r < h.r + 14; r += 3) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const x = h.x + a * r, y = h.y + b * r; if (x >= 0 && y >= 0 && x < W && y < H && walkable(map.land[idx(x, y)]) && map.on.has(idx(x, y)) && !bad({ x, y })) { if (dist(s, { x, y }) < 24) { say({ do: 'move', squad: s.name, x, y }); return true; } } } return false; };
    const threat = v.others.filter((o) => ['soldier', 'archer', 'ship'].includes(o.kind) && v.hostile.includes(o.owner));

    if (mine.length > 1 && v.round % 10 === 0 && food > 90) { const worth = (c) => v.sites.filter((q) => dist(q, c) <= 9).reduce((t, q) => t + q.soon, 0), b = [...mine].sort((p, q) => worth(q) - worth(p))[0]; if (!b.unrest && worth(b) > worth(cap) * 1.5) { say({ do: 'capital', city: b.name }); food -= 40; } }
    // scouts wander
    for (const s of v.squads.filter((q) => q.kind === 'scout')) if (!s.order || v.round % 9 === 0) { const k = (mem.n = (mem.n * 1103515245 + 12345 + s.x * 7 + s.y) & 0x7fffffff), on = [...map.on], i = on[k % on.length]; say({ do: 'move', squad: s.name, x: i % W, y: Math.floor(i / W) }); }
    if (!v.squads.some((s) => s.kind === 'scout') && cap && food >= 60 && v.round % 6 === 0) { say({ do: 'produce', unit: 'scout', count: 1 }); food -= 15; }

    // workers: dodge, settle, claim, work
    const room = new Map(v.sites.map((s) => [s.id, R.slots])); for (const s of W_) if (s.site) room.set(s.site, (room.get(s.site) ?? 0) - s.n);
    const heads = W_.reduce((n, s) => n + s.n, 0), foodies = W_.filter((s) => v.sites.find((q) => q.id === s.site)?.kind === 'farm').reduce((n, s) => n + s.n, 0); const barren = cap && v.round > 6 && v.sites.filter((q) => q.kind === 'farm' && q.linked && q.soon >= 3).length < 2; // the land is failing: go where it will be mild
    let settle = food >= v.cityCost.food + (barren ? 0 : 30) && iron >= v.cityCost.iron && (mine.length < S.cities || (barren && mine.length < S.cities + 3)) && v.round > 6, flags = 0, towers = v.works.filter((w) => w.owner === v.id && w.kind === 'tower').length;
    let needFood = v.income ? v.income.food < v.eat + 12 : true;
    for (const s of W_) {
      if (flee(s)) continue; const at = v.sites.find((q) => q.id === s.site); if (['build', 'dig', 'fill'].includes(s.order)) continue;
      if ((settle || !cap) && s.n >= 3) {
        let best = null; for (const q of v.sites) if (q.kind === 'farm' && !bad(q, 8) && [...mine, ...mem.towns.values()].every((c) => dist(c, q) >= R.apart + 1)) { const g = v.sites.filter((o) => dist(o, q) <= 8).reduce((t, o) => t + (o.kind === 'mine' ? 5 : Math.max(o.soon, S.move ? 0 : o.gives)), 0) - dist(q, s) * 0.5; if (!best || g > best.g) best = { g, x: q.x, y: q.y }; }
        if (best) { say({ do: 'build', squad: s.name, what: 'city', x: best.x, y: best.y }); settle = false; food -= v.cityCost.food; iron -= v.cityCost.iron; continue; }
      }
      if (towers < S.towers * mine.length && iron >= 60 && food > 50 && cap) { const c = mine[towers % mine.length], p = [[1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [0, 2], [-2, 0], [0, -2]].map(([a, b]) => ({ x: c.x + a, y: c.y + b })).find((q) => q.x >= 0 && q.y >= 0 && q.x < W && q.y < H && map.on.has(idx(q.x, q.y)) && !v.works.some((w) => w.x === q.x && w.y === q.y)); if (p && dist(s, c) < 14) { say({ do: 'build', squad: s.name, what: 'tower', ...p }); towers++; iron -= 40; food -= 20; continue; } }
      if (S.moat && cap && !mem.moat && towers >= 2 && heads >= 8 && dist(s, cap) < 12) { // a ring of ditch with one way in; if water is near it fills by itself
        const ring = []; for (let k = -2; k < 2; k++) ring.push([k, -2]); for (let k = -2; k < 2; k++) ring.push([2, k]); for (let k = 2; k > -2; k--) ring.push([k, 2]); for (let k = 2; k > -1; k--) ring.push([-2, k]); const along = ring.map(([a, b]) => [cap.x + a, cap.y + b]).filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H); mem.moat = true; say({ do: 'dig', squad: s.name, along }); continue;
      }
      if (at && at.linked && !bad(at, 0) && at.gives >= (at.kind === 'mine' ? 1 : 2.5) && !(needFood && at.kind === 'mine' && foodies < heads * 0.4)) continue;
      const score = (q) => ((q.kind === 'mine' ? (needFood ? 1.5 : 5) : needFood ? q.gives : q.gives * 0.6) * Math.min(s.n, room.get(q.id))) / (8 + dist(q, s)), ok = v.sites.filter((q) => room.get(q.id) > 0 && !bad(q) && q.gives > 1.5), go = ok.filter((q) => q.linked).sort((a, b) => score(b) - score(a))[0], far = ok.filter((q) => !q.linked && [...mine, ...v.flags.filter((f) => f.linked)].some((c) => dist(c, q) <= R.link)).sort((a, b) => score(b) - score(a))[0];
      if (far && food >= 15 && flags < 2 && (!go || score(far) > score(go) * 1.3)) { say({ do: 'build', squad: s.name, what: 'flag', x: far.x, y: far.y }); flags++; food -= 10; continue; }
      if (go) { say({ do: 'work', squad: s.name, site: go.id }); room.set(go.id, room.get(go.id) - s.n); } else if (cap && !s.order && dist(s, cap) > 3) say({ do: 'move', squad: s.name, x: cap.x, y: cap.y });
    }

    // armies: a guard at home, one field army, garrisons for what was taken
    const total = A.reduce((n, s) => n + s.n, 0), used = new Set();
    for (const c of mine) if (c.needs) { let have = A.filter((s) => dist(s, c) <= 2 && !used.has(s.name)); let sum = 0; for (const s of have) { if (sum >= c.needs) break; if (s.n > c.needs + 4 && sum === 0) { say({ do: 'split', squad: s.name, count: c.needs, name: `守${c.name}${v.round}` }); say({ do: 'stop', squad: `守${c.name}${v.round}` }); s.n -= c.needs; sum = c.needs; } else { used.add(s.name); say({ do: 'stop', squad: s.name }); sum += s.n; } } }
    const free = A.filter((s) => !used.has(s.name)), army = [...free].sort((a, b) => b.n - a.n)[0];
    for (const s of [...A, ...B, ...E]) if (flee(s)) used.add(s.name);
    const raided = threat.filter((t) => mine.some((c) => dist(c, t) <= 9)).sort((a, b) => b.n - a.n)[0];
    if (army && !used.has(army.name)) {
      for (const s of free) if (s !== army && !used.has(s.name) && s.name !== '衛隊') { if (dist(s, army) <= 2) { say({ do: 'merge', squad: s.name, into: army.name }); army.n += s.n; used.add(s.name); } else if (army.order !== 'move' || dist(s, army) < 8) say({ do: 'move', squad: s.name, x: army.x, y: army.y }); }
      const guns = E.filter((s) => dist(s, army) <= 10).reduce((n, s) => n + s.n, 0); army.n += Math.round(0.6 * B.filter((s) => dist(s, army) <= 6).reduce((n, s) => n + s.n, 0)); // bows and engines that march with it
      for (const s of [...B, ...E]) if (!used.has(s.name) && dist(s, army) > (s.kind === 'siege' ? 3 : 1)) say({ do: 'move', squad: s.name, x: army.x, y: army.y });
      const guess = (t) => 6 + v.others.filter((o) => o.owner === t.owner && (o.kind === 'soldier' || o.kind === 'archer') && dist(o, t) <= 6).reduce((n, o) => n + o.n, 0) * S.ratio + v.works.filter((w) => w.owner === t.owner && w.kind === 'tower' && dist(w, t) <= 6).length * (guns >= 2 ? 3 : 7);
      if (raided && raided.n * 0.7 <= army.n) say({ do: 'move', squad: army.name, x: raided.x, y: raided.y });
      else if (army.hungry > 3 && cap) { const c = near(mine, army); say({ do: 'move', squad: army.name, x: c.x, y: c.y }); }
      else if (army.n >= S.strike || (army.n >= S.strike * 0.5 && army.order === 'move' && mem.foe)) {
        const goals = S.raid && v.round % 24 < 14 && v.banners.length ? v.banners : [...mem.towns.values()], t = goals.map((g) => ({ g, s: guess(g) + dist(g, army) * 0.35 })).filter((q) => army.n >= guess(q.g)).sort((a, b) => a.s - b.s)[0]?.g;
        if (t) { mem.foe = t.owner; say({ do: 'stance', to: t.owner, as: 'hostile' }); say({ do: 'move', squad: army.name, x: t.x, y: t.y }); } else if (cap && army.order !== 'move') { mem.foe = null; if (dist(army, cap) > 5) say({ do: 'move', squad: army.name, x: cap.x, y: cap.y }); }
      } else if (cap && dist(army, cap) > 5 && army.order !== 'move') say({ do: 'move', squad: army.name, x: cap.x, y: cap.y });
      say({ do: 'standing', squad: army.name, rules: [{ if: `enemy_near > size * ${S.ratio * 2}`, do: 'retreat' }, { if: 'enemy_near > 0', do: 'attack' }] });
    }

    // a fleet: batter a city by the water, then put people ashore
    const wetBy = (p, r) => { for (let y = p.y - r; y <= p.y + r; y++) for (let x = p.x - r; x <= p.x + r; x++) if (x >= 0 && y >= 0 && x < W && y < H && sailable(map.land[idx(x, y)])) return { x, y }; return null; }, port = S.ships && mine.find((c) => !c.needs && wetBy(c, 2)), fleet = [...F].sort((a, b) => b.n - a.n)[0], men = v.squads.find((s) => fleet && s.aboard === fleet.name);
    if (fleet) {
      for (const f of F) if (f !== fleet && dist(f, fleet) <= 2) say({ do: 'merge', squad: f.name, into: fleet.name }); const goal = [...mem.towns.values()].filter((t) => wetBy(t, 3) && !(mem.shun?.[t.name] > v.round)).sort((a, b) => dist(a, fleet) - dist(b, fleet))[0];
      if (!men && port && fleet.n >= S.ships) { const c = A.find((s) => !used.has(s.name) && s.n >= 8 && dist(s, fleet) <= 2) ?? null; if (c) { if (c.n > fleet.n * 5) { say({ do: 'split', squad: c.name, count: fleet.n * 5, name: `陸戰${v.round}` }); say({ do: 'board', squad: `陸戰${v.round}`, ship: fleet.name }); } else { say({ do: 'board', squad: c.name, ship: fleet.name }); used.add(c.name); } } else if (dist(fleet, port) > 2) { const q = wetBy(port, 2); say({ do: 'move', squad: fleet.name, ...q }); } }
      else if (men && goal) { const seen = v.towns.find((t) => t.name === goal.name), q = wetBy(goal, 3); if (dist(fleet, goal) > 3 && q) { say({ do: 'stance', to: goal.owner, as: 'hostile' }); say({ do: 'move', squad: fleet.name, ...q }); if (fleet.order === null && mem.was === `${fleet.x},${fleet.y}`) (mem.shun ??= {})[goal.name] = v.round + 60; mem.was = `${fleet.x},${fleet.y}`; } else if (seen && seen.hp <= 320) { for (let k = 0, done = false; k < 25 && !done; k++) { const x = fleet.x - 2 + (k % 5), y = fleet.y - 2 + Math.floor(k / 5); if (x >= 0 && y >= 0 && x < W && y < H && walkable(map.land[idx(x, y)]) && dist({ x, y }, goal) <= 2) { say({ do: 'land', squad: men.name, x, y }); say({ do: 'move', squad: men.name, x: goal.x, y: goal.y }); done = true; } } } }
    }
    // what to raise
    const want = S.workers * Math.max(1, mine.length); let grow = heads < want && (heads < 6 || total >= Math.min(heads * 0.7, 30) || !threat.length);
    for (const c of mine) { if (c.unrest || bad(c, 3)) continue; let k = 0; if (grow && food >= 45) { k = Math.min(3, Math.floor((food - 10) / 30)); if (k) { say({ do: 'produce', city: c.name, unit: 'worker', count: k }); food -= 30 * k; } } else if (port === c && F.reduce((t, f) => t + f.n, 0) < S.ships && total >= 8 && food >= 50 && iron >= 30) { say({ do: 'produce', city: c.name, unit: 'ship', count: 1 }); food -= 40; iron -= 30; } else if ((v.income?.food ?? 30) > v.eat + 3 || food > 200) { k = Math.min(3, Math.floor(food / 22), Math.floor(iron / 10)); const bows = B.reduce((n, s) => n + s.n, 0), forts = v.works.some((w) => w.kind === 'tower' && w.owner !== v.id) || mem.forts; if (forts) mem.forts = true; if (forts && total >= 12 && E.reduce((n, s) => n + s.n, 0) < 3 && food >= 40 && iron >= 60) { say({ do: 'produce', city: c.name, unit: 'siege', count: 1 }); food -= 30; iron -= 40; } else if (S.bows && total >= 6 && bows < total * S.bows && k > 0) { k = Math.min(k, Math.floor(food / 25)); if (k > 0) { say({ do: 'produce', city: c.name, unit: 'archer', count: k }); food -= 25 * k; iron -= 5 * k; } } else if (k > 0) { say({ do: 'produce', city: c.name, unit: 'soldier', count: k }); food -= 20 * k; iron -= 10 * k; } } }
    return out;
  };
}
