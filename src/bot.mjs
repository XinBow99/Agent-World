// A rule-based resident. No LLM: it exists to populate a demo world and to prove the starting tech tree is climbable.
// It uses exactly the same tools as every other agent: call(tool, args) => {ok, text, state}
export class Bot {
  constructor(call, content, { log = () => {}, name = 'bot' } = {}) { Object.assign(this, { call, c: content, log, name, base: null, stuck: 0 }); }
  async do(tool, args = {}) { let r = await this.call(tool, args); while (r.pending) r = await this.call('wait', {}); if (r.state) this.s = r.state; if (!r.ok) this.log(`${tool} ${JSON.stringify(args)} ✗ ${r.text}`); return r; }
  has(i) { return this.s.inv[i] ?? 0; }
  async upkeep() {
    if (this.s.food < 45) { let ate = await this.do('eat', { count: 4 }); if (!ate.ok && this.s.planet === 'earth') { await this.surface(); if (!(await this.do('gather', { item: 'berries', count: 12 })).ok) await this.do('hunt'); await this.do('eat', { count: 10 }); } }
    if (this.s.energy < 12) await this.do('rest'); if (this.s.hp < 40) await this.do('rest');
    if (this.s.load > this.s.cap - 70) await this.unload();
  }
  async unload(f = 1) { const keep = { stone: 60, wood: 30, planks: 40, fiber: 20, sapling: 0, seeds: 24, dirt: 0, flower: 4, mushroom: 6, hide: 8, berries: 15, raw_meat: 6, coal: 90, gold_ore: 12, copper_ore: 40, iron_ore: 60, bauxite: 60, ice: 12, uranium_ore: 8, titanium_ore: 60, crystal: 30, helium3: 30, regolith: 0 }; for (const [i, n] of Object.entries(this.s.inv)) { const k = Math.floor((keep[i] ?? (this.c.recipes[i] && !this.c.items[i]?.tool ? 60 : 1e9)) * f); if (n > k) await this.do('drop', { item: i, count: n - k }); } if (f > 0.2 && this.s.load > this.s.cap - 60) await this.unload(f / 2); }
  async surface() { while (this.s.layer > 0) { const r = await this.do('change_layer', { direction: 'up' }); if (!r.ok) await this.wander(6); } }
  async wander(d = 45) { const a = Math.random() * 6.28; return this.do('move_to', { x: Math.round(this.s.x + Math.cos(a) * d), y: Math.round(Math.min(230, Math.max(20, this.s.y + Math.sin(a) * d))) }); }
  async escape() { const { x, y } = this.s; for (let d = 1; d <= 5; d++) for (const [i, j] of [[d, 0], [-d, 0], [0, d], [0, -d]]) if (/牆/.test((await this.do('inspect', { x: x + i, y: y + j })).text)) return this.do('demolish', { x: x + i, y: y + j });
    if (this.base && this.s.layer === 0 && (await this.do('change_layer', { direction: 'down' })).ok) { await this.do('move_to', this.base); await this.surface(); } } // marooned: tunnel home
  async home() { if (this.base && this.s.planet === 'earth') { await this.surface(); if (Math.max(Math.abs(this.s.x - this.base.x), Math.abs(this.s.y - this.base.y)) > 9) { const r = await this.do('move_to', this.base); if (!r.ok) await this.escape(); } } }
  tier() { return Math.max(0, ...Object.keys(this.s.inv).map((i) => (['pick', 'multi'].includes(this.c.items[i]?.tool) ? this.c.items[i].tier : 0))); }
  async pickaxe(need) { const t = this.tier(); if (t >= need) return; for (const [k, id] of [[1, 'wooden_pickaxe'], [2, 'stone_pickaxe'], [3, 'iron_pickaxe'], [4, 'steel_pickaxe'], [5, 'laser_drill']]) if (k >= need) return this.obtain(id, 1); }
  async mine(item, n) { // find a source: here, then by survey, then deeper, then further
    const target = this.has(item) + n; let tries = 0;
    const tier = Math.min(...this.c.blocks.filter((b) => b.natural && b.drops?.[item]).map((b) => b.tier ?? 0), 9); if (tier < 9) await this.pickaxe(tier);
    const deepOnly = ['titanium_ore', 'uranium_ore'].includes(item) && this.s.planet === 'earth', under = ['gold_ore', 'bauxite', 'crude_oil', 'iron_ore', 'coal', 'copper_ore', 'crystal'].includes(item) && this.s.planet === 'earth';
    while (this.has(item) < target) {
      if (tries++ > 40) throw new Error(`找不到 ${item}`); await this.upkeep(); if (tier < 9) await this.pickaxe(tier);
      if (!deepOnly && !under && this.s.planet === 'earth' && !['stone', 'mushroom'].includes(item)) await this.surface();
      if (deepOnly) while (this.s.layer < 2) if (!(await this.do('change_layer', { direction: 'down' })).ok) await this.wander(8);
      if (item === 'raw_meat' || item === 'hide') { await this.surface(); if (!(await this.do('hunt')).ok) await this.wander(20); continue; }
      const r = await this.do('gather', { item, count: Math.min(60, target - this.has(item)) }); if (r.ok) continue; if (/背包滿/.test(r.text)) { await this.unload(); continue; }
      const s = await this.do('survey', { find: item }), f = s.data?.found?.find((q) => q.d > 10); if (f && (await this.do('move_to', { x: f.x, y: f.y })).ok) continue;
      if (under && this.s.layer < 2 && this.tier() >= this.s.layer + 1 && (await this.do('change_layer', { direction: 'down' })).ok) continue; if (!(await this.wander(30 + tries * 4)).ok && tries % 4 === 3) await this.escape();
    }
  }
  async station(id) { if (this.base) await this.home(); const f = await this.do('nearest', { block: id }); if (f.data) return; await this.obtain(id, 1); await this.home(); const r = await this.do('build', { item: id }); if (!r.ok) { await this.wander(4); await this.do('build', { item: id }); } this.base ??= { x: this.s.x, y: this.s.y }; }
  async obtain(item, n) { // recursive planning over the recipe graph
    while (this.has(item) < n) {
      const r = this.c.recipes[item]; if (!r) { await this.mine(item, n - this.has(item)); continue; } if (r.tech) await this.learn(r.tech);
      const runs = Math.min(Math.ceil((n - this.has(item)) / r.n), Math.max(1, Math.floor(100 / Math.max(...Object.values(r.in)))));
      if (r.station) await this.station(r.station);
      for (let k = 0; k < 4; k++) { for (const [i, q] of Object.entries(r.in)) if (this.has(i) < q * runs) await this.obtain(i, q * runs); if (Object.entries(r.in).every(([i, q]) => this.has(i) >= q * runs)) break; }
      if (r.station) await this.home(); const res = await this.do('craft', { item, count: runs * r.n }); if (!res.ok) await this.recover(res.text);
    }
  }
  async recover(t) { if (++this.stuck > 60) throw new Error(`卡住: ${t}`); const m = /附近沒有 (\w+)/.exec(t); if (/走不到/.test(t)) await this.escape(); if (/電力不足/.test(t)) { await this.obtain('windmill', 1); await this.home(); await this.do('build', { item: 'windmill' }); } else if (m) await this.station(m[1]); else await this.upkeep(); }
  async learn(id) {
    if (this.s.techs.includes(id)) return; const t = this.c.techs[id]; for (const p of t.pre) await this.learn(p); await this.station(t.station);
    while (!this.s.techs.includes(id)) { for (const [i, q] of Object.entries(t.mats)) await this.obtain(i, q); await this.home(); if (this.s.insight < t.cost) { await this.upkeep(); await this.do('study', { points: Math.min(40, t.cost - this.s.insight) }); continue; } const r = await this.do('research', { tech: id }); if (!r.ok) await this.recover(r.text); }
    this.log(`學會 ${t.zh}`);
  }
  async house() { await this.obtain('wood_wall', 18); await this.obtain('door', 1); await this.obtain('bed', 1); await this.home(); for (let i = 0; i < 6; i++) { const x = this.s.x + (i % 2 ? -10 : 3), y = this.s.y - 3 + i * 7; const r = await this.do('build', { rows: ['WWWWWW', 'W....W', 'W....W', 'W....W', 'WWDWWW'], legend: { W: 'wood_wall', D: 'door' }, x, y }); if (/🏠/.test(r.text)) { await this.do('build', { item: 'bed', x: x + 2, y: y + 1 }); await this.do('move_to', { x: x + 2, y: y + 2 }); await this.do('rest'); return; } await this.obtain('wood_wall', 18); await this.obtain('door', 1); if (i % 2) await this.wander(14); } }
  async fly(planet) { // round trip needs double fuel; oxygen for the stay
    const fuel = this.c.planets.find((p) => p.id === planet)?.fuel ?? 60; await this.station('launch_pad'); await this.obtain('rocket_fuel', fuel * 2 + 2); if (planet !== 'earth') { await this.obtain('spacesuit', 1); await this.obtain('oxygen_tank', 8); } if (!this.has('starship')) await this.obtain('rocket', 1); await this.home(); return this.do('launch', { planet });
  }
}
