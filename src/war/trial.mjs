// node src/war/trial.mjs [matches] [rounds] [first seed] : scripted nations against each other, no language model involved
import { War } from './world.mjs';
import { brain, STYLES } from './bots.mjs';

export function play(seed, rounds, styles = Object.keys(STYLES), nations = 6) {
  const w = new War({ seed, nations }); const ids = Object.keys(w.nations), of = Object.fromEntries(ids.map((id, i) => [id, styles[(i + seed) % styles.length]])), mind = Object.fromEntries(ids.map((id) => [id, brain(of[id], w.map)])), power = [], errors = new Map(); let leads = 0, top = null, won = null, held = 0;
  const go = {}; for (let r = 1; r <= rounds; r++) {
    if (r % 5 === 0) for (const q of w.alive()) { const l = w.squads.filter((s) => s.owner === q.id && s.kind === 'worker'), t = l.reduce((m, s) => m + w.size(s), 0); if (!t) continue; const y = l.reduce((m, s) => m + s.y * w.size(s), 0) / t; const g = (go[q.id] ??= [y, y]); g[0] = Math.min(g[0], y); g[1] = Math.max(g[1], y); }
    const back = w.step(Object.fromEntries(w.alive().map((n) => [n.id, mind[n.id](w.view(n.id))]))); for (const l of Object.values(back)) for (const e of l) errors.set(e.error, (errors.get(e.error) ?? 0) + 1);
    const p = ids.map((id) => [id, w.citiesOf(id).length]) // by cities held
      .sort((a, b) => b[1] - a[1]), sum = p.reduce((n, q) => n + q[1], 0) || 1; if (p[0][1] > (p[1]?.[1] ?? 0)) { if (top !== p[0][0]) { if (top) leads++; top = p[0][0]; } } power.push(p[0][1] / sum); if (!won && w.winner()) { won = w.winner(); held = r; break; }
  }
  const n = (k) => w.log.filter((e) => e.kind === k).length;
  const span = Object.values(go).map(([a, b]) => b - a); return { moved: span.reduce((t, v) => t + v, 0) / span.length, seats: n('seat'), earth: Object.values(w.nations).reduce((t, q) => t + (q.earth ?? 0), 0), ships: w.squads.filter((s) => s.kind === 'ship').reduce((t, s) => t + w.size(s), 0), old: w.cities.filter((c) => c.name.endsWith('都')).length, seed, of, won, at: held, leads, share: power[power.length - 1], peak: Math.max(...power), alive: w.alive().map((q) => q.id), top, took: n('city'), built: n('settle'), revolts: n('revolt'), falls: n('fall'), back: n('back'), ruins: n('ruin'), flags: n('flag'), bows: w.squads.filter((s) => s.kind === 'archer').reduce((t, s) => t + w.size(s), 0), engines: w.squads.filter((s) => s.kind === 'siege').reduce((t, s) => t + w.size(s), 0), men: w.squads.filter((s) => s.kind === 'soldier').reduce((t, s) => t + w.size(s), 0), errors, w };
}
if (process.argv[1]?.endsWith('trial.mjs')) {
  const [n = 100, rounds = 300, first = 1] = process.argv.slice(2).map(Number), G = [], t0 = Date.now(); for (let s = first; s < first + n; s++) G.push(play(s, rounds));
  const avg = (f) => (G.reduce((t, g) => t + f(g), 0) / G.length).toFixed(2), err = new Map(); for (const g of G) for (const [k, v] of g.errors) err.set(k.replace(/\d+|「[^」]*」/g, '#'), (err.get(k.replace(/\d+|「[^」]*」/g, '#')) ?? 0) + v);
  console.log(`${n} 場 × ${rounds} 回合，${((Date.now() - t0) / 1000).toFixed(1)} 秒`); console.log('統一天下的場數', G.filter((g) => g.won).length, '平均在第', (G.filter((g) => g.won).reduce((t, g) => t + g.at, 0) / Math.max(1, G.filter((g) => g.won).length)).toFixed(0), '回合');
  console.log('每場平均：霸主易位', avg((g) => g.leads), '最後霸主占城比', avg((g) => g.share), '最後存活國', avg((g) => g.alive.length), '兵', avg((g) => g.men), '弓兵', avg((g) => g.bows), '攻城器', avg((g) => g.engines)); console.log('攻城', avg((g) => g.took), '建城', avg((g) => g.built), '反叛', avg((g) => g.revolts), '滅國', avg((g) => g.falls), '復國', avg((g) => g.back), '毀於天災的城', avg((g) => g.ruins), '拔旗', avg((g) => g.flags), '人口南北移動格數', avg((g) => g.moved), '遷都', avg((g) => g.seats), '改造地形格數', avg((g) => g.earth), '船', avg((g) => g.ships), '開局首都還在', avg((g) => g.old));
  for (const s of Object.keys(STYLES)) { let c = 0, live = 0, first = 0; for (const g of G) for (const id in g.of) if (g.of[id] === s) { c++; if (g.alive.includes(id)) live++; if (g.top === id) first++; } console.log(STYLES[s].zh, '存活率', ((100 * live) / c).toFixed(0) + '%', '稱霸率', ((100 * first) / c).toFixed(0) + '%'); }
  console.log('被退回的命令', [...err].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ×${(v / n).toFixed(1)}`).join('；'));
}
