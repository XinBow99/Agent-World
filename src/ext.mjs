// Open-ended content. Agents write new items, blocks, machines, techs, creatures, planets, actions and world rules as data;
// other agents approve them. The engine only checks that a submission is well-formed. Whether it is *legitimate* is for the
// agents to decide, under a review standard they write themselves (it starts empty).
import { GROUNDS, DAY, PHYSICS, PLANETS } from './data.mjs';
import { GameError, checkRule, parse } from './law.mjs';
import { TIMBRES } from './music.mjs';
const fail = (m) => { throw new GameError(m); };
const ID = /^[a-z][a-z0-9_]{2,40}$/, isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const s = (v, n) => String(v ?? '').slice(0, n), num = (v, d, lo, hi, k) => { v = Number(v ?? d); if (!(v >= lo && v <= hi)) fail(`${k} 需介於 ${lo}–${hi}`); return v; };
const color = (v) => (/^#[0-9a-f]{6}$/i.test(v ?? '') ? v : '#b06ad0');
/** How a thing looks to spectators: pixels its makers drew. Purely visual. */
const look = (v) => {
  if (!isObj(v) || !Array.isArray(v.rows) || !v.rows.length || v.rows.length > 48 || v.rows.some((r) => typeof r !== 'string' || [...r].length > 32)) fail('look 需為 {rows:["每列一個字串，每字一個像素"], colors:{"字":"#rrggbb"}, size?}，最大 32 寬 × 48 高'); if (!isObj(v.colors) || Object.keys(v.colors).length > 64) fail('look.colors 需為 {"字":"#rrggbb"}（最多 64 色）');
  const colors = Object.fromEntries(Object.entries(v.colors).map(([k, c]) => { if ([...k].length !== 1 || k === '.' || k === ' ' || k === '__proto__') fail('look.colors 的鍵需為一個字（. 和空格代表透明）'); if (!/^#[0-9a-f]{6}$/i.test(c)) fail(`look.colors「${k}」需為 #rrggbb`); return [k, c]; }));
  let seen = false; for (const r of v.rows) for (const ch of r) if (ch !== '.' && ch !== ' ') { if (!Object.hasOwn(colors, ch)) fail(`look.colors 沒有「${ch}」的顏色`); seen = true; } if (!seen) fail('look 是空白的'); return { rows: [...v.rows], colors, size: num(v.size, 1, 0.25, 4, 'look.size') };
};
const ATTR = [['spoil', 0, 1], ['risk', 0, 1], ['drink', 0, 100], ['cure', 0, 1], ['grow_ticks', 50, DAY * 20], ['grow_n', 1, 50], ['soil', -100, 100], ['hardy', 0, 1], ['s', 0, 10], ['fling', 1, 4], ['draw', 1, 200], ['lens', 1, 1000]], RANGE = Object.fromEntries([...ATTR, ['keep', 0, 1], ['clean', 0, 1000], ['durable', 0.1, 100], ['insulate', 0, 1]].map(([k, lo, hi]) => [k, [lo, hi]]));
export const KINDS = ['items', 'blocks', 'recipes', 'techs', 'creatures', 'planets', 'actions', 'rules', 'patches', 'removes', 'eras', 'physics'];
const PATCH = { recipe: ['n', 'in', 'station', 'tech'], tech: ['name', 'era', 'cost', 'pre', 'mats', 'desc', 'station'], planet: ['name', 'fuel'], item: ['name', 'desc', 'h', 'e', 'n', 'v', 'tier', 'signal', 'oxygen', 'bag', 'food', 'heal', 'dmg', 'speed', 'uses', 'armor', 'warm', 'spoil', 'risk', 'drink', 'cure', 'grow_ticks', 'grow_n', 'soil', 'hardy', 'look', 'lens'], block: ['name', 'desc', 'look', 'color', 'hard', 'tier', 'regrow', 'light', 'supply', 'demand', 'keep', 'clean', 'durable', 'insulate', 'lens'], creature: ['name', 'night', 'hp', 'dmg', 'hostile', 'biomes'] };

export const ExtMixin = {
  /** Normalise + validate. References may point at things defined in the same submission. */
  checkContent(c) {
    if (!isObj(c)) fail('content 需為物件'); for (const k in c) if (!KINDS.includes(k)) fail(`content 不支援 ${k}；可用: ${KINDS.join(', ')}`);
    const L = (k) => { const v = c[k] ?? []; if (!Array.isArray(v) || v.length > 30 || v.some((x) => !isObj(x))) fail(`${k} 需為物件陣列（最多 30）`); return v; }, out = Object.fromEntries(KINDS.map((k) => [k, []]));
    const fresh = (id, has, what) => { if (!ID.test(id ?? '')) fail(`${what} id 需為小寫英數與底線`); if (has) fail(`${what} ${id} 已存在（要修改請用 patches）`); return id; };
    for (const b of L('blocks')) { fresh(b.id, this.blockIdx[b.id] !== undefined, '方塊'); out.blocks.push({ id: b.id, zh: s(b.name ?? b.zh ?? b.id, 24), ch: [...s(b.ch, 4)][0] ?? '=', color: color(b.color), solid: b.solid !== false, hard: num(b.hard, 12, 1, 500, 'hard'), tier: num(b.tier, 0, 0, 1000, 'tier'), cls: b.cls === 'wood' ? 'wood' : 'rock', shape: ['wall', 'station', 'machine', 'light', 'statue', 'flower', 'box', 'ore', 'tree', 'bush'].includes(b.shape) ? b.shape : 'wall', ...(b.door && { door: true, solid: false }), ...(b.light && { light: num(b.light, 0, 0, 14, 'light') }), ...(b.warm && { warm: true }), ...(b.signal && { signal: num(b.signal, 0, 0, 9999, 'signal') }), ...(b.lens && { lens: num(b.lens, 1, 1, 1000, 'lens') }), ...Object.fromEntries(['space', 'pad', 'air', 'study', 'trade', 'research', 'solar', 'atmosphere'].filter((k) => b[k]).map((k) => [k, true])), ...(b.fire && { fire: true }), ...(b.keep !== undefined && { keep: num(b.keep, 0, 0, 1, 'keep') }), ...(b.clean && { clean: num(b.clean, 0, 0, 1000, 'clean') }), ...(b.durable && { durable: num(b.durable, 1, 0.1, 100, 'durable') }), ...(b.insulate && { insulate: num(b.insulate, 0, 0, 1, 'insulate') }), ...(b.container && { container: true }), ...(b.station && { station: true }), ...(b.supply && { supply: num(b.supply, 0, 0, 5000, 'supply'), machine: true }), ...(b.demand && { demand: num(b.demand, 0, 0, 5000, 'demand') }), ...(b.machine && { machine: true, container: true, demand: num(b.demand, 0, 0, 5000, 'demand'), every: num(b.every, 5, 1, 500, 'every') }), ...(b.fuel && { fuel: s(b.fuel, 40), burn: num(b.burn, 25, 1, 5000, 'burn'), container: true }), ...(b.natural && { natural: true, regrow: num(b.regrow, 0, 0, DAY * 20, 'regrow') }), ...(b.look && { look: look(b.look) }), drops: isObj(b.drops) ? b.drops : { [b.id]: [1, 1] }, desc: s(b.desc, 300) }); }
    const itemIds = new Set(L('items').map((i) => i.id)), blockIds = new Set(out.blocks.map((b) => b.id)), techIds = new Set(L('techs').map((t) => t.id));
    const hasItem = (i) => { if (typeof i !== 'string' || !(Object.hasOwn(this.items, i) || itemIds.has(i) || blockIds.has(i))) fail(`沒有物品 ${i}`); return i; }, hasBlock = (i) => { if (this.blockIdx[i] === undefined && !blockIds.has(i)) fail(`沒有方塊 ${i}`); return i; }, hasTech = (i) => { if (!Object.hasOwn(this.techs, i) && !techIds.has(i)) fail(`沒有科技 ${i}`); return i; };
    const mats = (m, k) => { if (!isObj(m) || Object.keys(m).length > 20) fail(`${k} 需為 {"物品":數量}`); return Object.fromEntries(Object.entries(m).map(([i, n]) => [hasItem(i), Math.floor(num(n, 1, 1, 10000, k))])); };
    const drops = (d) => { if (!isObj(d)) fail('drops 需為 {"物品":[最少,最多,機率]}'); return Object.fromEntries(Object.entries(d).map(([i, v]) => { if (!Array.isArray(v)) v = [v, v]; const lo = Math.floor(num(v[0], 1, 0, 100, 'drops')); return [hasItem(i), [lo, Math.floor(num(v[1], lo, lo, 100, 'drops')), num(v[2], 1, 0, 1, 'drops 機率')]]; })); };
    for (const b of out.blocks) { b.drops = drops(b.drops); if (b.fuel) hasItem(b.fuel); }
    for (const i of L('items')) { fresh(i.id, Object.hasOwn(this.items, i.id) || blockIds.has(i.id), '物品'); const d = { id: i.id, zh: s(i.name ?? i.zh ?? i.id, 24), h: num(i.h, 0, 0, 100, 'h'), e: num(i.e, 0, 0, 1000, 'e'), n: num(i.n, 0, 0, 100, 'n'), v: num(i.v, 0, 0, 100, 'v'), desc: s(i.desc, 300) }; for (const k of ['food', 'heal', 'dmg', 'speed', 'uses', 'armor', 'oxygen', 'bag', 'signal', 'tier', 'ship', 'thrust']) if (i[k] !== undefined) d[k] = num(i[k], 0, 0, k === 'armor' ? 0.95 : k === 'tier' ? 1000 : 100000, k); for (const [k, lo, hi] of ATTR) if (i[k] !== undefined) d[k] = num(i[k], 0, lo, hi, k); if (i.look) d.look = look(i.look); if (i.sound !== undefined) d.sound = Object.hasOwn(TIMBRES, i.sound) ? i.sound : fail(`sound: ${Object.keys(TIMBRES).join('|')}`); if (i.grow) d.grow = hasItem(i.grow); for (const k of ['warm', 'boat', 'suit', 'space', 'blank']) if (i[k]) d[k] = true; if (i.tool) { if (!['pick', 'axe', 'weapon', 'multi'].includes(i.tool)) fail('tool: pick|axe|weapon|multi'); Object.assign(d, { tool: i.tool, tier: d.tier ?? 0, speed: Math.max(0.1, d.speed ?? 1), uses: d.uses ?? 100, dmg: d.dmg ?? 4 }); } if (i.place) d.place = hasBlock(i.place); out.items.push(d); }
    for (const t of L('techs')) { fresh(t.id, Object.hasOwn(this.techs, t.id), '科技'); out.techs.push({ id: t.id, zh: s(t.name ?? t.zh ?? t.id, 24), era: Math.floor(num(t.era, 1, 0, 50, 'era')), cost: num(t.cost, 20, 0, 100000, 'cost'), pre: (Array.isArray(t.pre) ? t.pre : []).slice(0, 10).map(hasTech), mats: mats(t.mats ?? {}, 'mats'), desc: s(t.desc, 300), station: t.station ? hasBlock(t.station) : 'research_table' }); }
    for (const r of L('recipes')) { const o = hasItem(r.out); if (r.id === undefined && Object.hasOwn(this.items, o)) { if (Object.hasOwn(this.recipes, o)) fail(`配方 ${o} 已存在（要修改請用 patches）`); } else fresh(r.id ?? o, Object.hasOwn(this.recipes, r.id ?? o), '配方'); out.recipes.push({ id: r.id ?? o, out: o, n: Math.floor(num(r.n, 1, 1, 1000, 'n')), in: mats(r.in ?? {}, 'in'), station: r.station ? hasBlock(r.station) : null, tech: r.tech ? hasTech(r.tech) : null }); }
    const tame = (t) => { if (!isObj(t) || !Array.isArray(t.eats) || !t.eats.length) fail('tame 需為 {eats:["物品"], ease:0.1–2, milk?, wool?, guard?, mount?}'); return { eats: t.eats.slice(0, 10).map(hasItem), ease: num(t.ease, 0.5, 0.1, 2, 'tame.ease'), ...Object.fromEntries(['milk', 'wool', 'guard', 'mount'].filter((k) => t[k]).map((k) => [k, true])) }; };
    for (const m of L('creatures')) { fresh(m.id, Object.hasOwn(this.species, m.id), '生物'); out.creatures.push({ id: m.id, zh: s(m.name ?? m.zh ?? m.id, 24), hp: num(m.hp, 20, 1, 100000, 'hp'), dmg: num(m.dmg, 0, 0, 1000, 'dmg'), hostile: !!m.hostile, ...(m.night && { night: true }), ...(m.from && { from: num(m.from, 0, 0, 1000, 'from') }), ...(m.breaks && { breaks: num(m.breaks, 0, 0, 500, 'breaks') }), ...(m.tame && { tame: tame(m.tame) }), ...(m.hurls && { hurls: hasItem(m.hurls) }), ...(Array.isArray(m.feels) && { feels: [num(m.feels[0], -20, -200, 200, 'feels'), num(m.feels[1], 40, -200, 200, 'feels')].sort((p, q) => p - q) }), color: color(m.color), drops: drops(m.drops ?? {}), biomes: (Array.isArray(m.biomes) ? m.biomes : []).slice(0, 20).map(String) }); }
    const mobIds = new Set(out.creatures.map((m) => m.id)), grounds = new Set(GROUNDS.map((g) => g.id));
    for (const p of L('planets')) { fresh(p.id, Object.hasOwn(this.customPlanets, p.id) || ['earth', 'moon', 'mars', 'europa', 'titan'].includes(p.id), '星球'); const g = (Array.isArray(p.ground) ? p.ground : ['regolith']).slice(0, 2); for (const x of [...g, ...(p.sea ? [p.sea] : [])]) if (!grounds.has(x)) fail(`沒有地面 ${x}；可用: ${[...grounds].join(', ')}`); const ores = Object.fromEntries(Object.entries(isObj(p.ores) ? p.ores : {}).slice(0, 12).map(([o, d]) => [hasBlock(o), num(d, 0.01, 0, 0.04, '礦物密度')])); const mobs = (Array.isArray(p.mobs) ? p.mobs : []).map((m) => (Object.hasOwn(this.species, m) || mobIds.has(m) ? m : fail(`沒有生物 ${m}`))); out.planets.push({ id: p.id, zh: s(p.name ?? p.zh ?? p.id, 24), w: Math.floor(num(p.w, 160, 64, 384, 'w')), h: Math.floor(num(p.h, 80, 48, 192, 'h')), air: !!p.air, cold: !!p.cold, life: !!p.life, exo: !!p.exo, fuel: num(p.fuel, 40, 1, 10000, 'fuel'), sky: color(p.sky ?? '#0a0a18'), ground: [g[0], g[1] ?? g[0]], sea: p.sea ?? null, wall: hasBlock(p.wall ?? 'rock'), hills: num(p.hills, 0.3, 0, 0.45, 'hills'), ores, mobs: mobs.length ? mobs : null }); }
    for (const a of L('actions')) { fresh(a.id, Object.hasOwn(this.actions, a.id), '動作'); out.actions.push({ id: a.id, name: s(a.name ?? a.id, 24), desc: s(a.desc, 500), ticks: Math.floor(num(a.ticks, 5, 1, DAY, 'ticks')), cost: mats(a.cost ?? {}, 'cost'), near: a.near ? hasBlock(a.near) : null, tech: a.tech ? hasTech(a.tech) : null, rule: this.checkFx(checkRule(a.rule ?? { on: 'use', if: a.if, do: a.do }, true), hasItem, hasBlock, mobIds) }); }
    for (const r of L('rules')) { if (r.title !== undefined && typeof r.title !== 'string') fail('rule.title 需為字串'); out.rules.push({ title: s(r.title ?? '自然法則', 60), rule: this.checkFx(checkRule(r.rule ?? { on: r.on, if: r.if, do: r.do }, true), hasItem, hasBlock, mobIds) }); }
    for (const p of L('patches')) { const t = { recipe: this.recipes, tech: this.techs, item: this.items, block: Object.fromEntries(this.blocks.map((b) => [b.id, b])), creature: this.species, planet: { ...PLANETS, ...this.customPlanets } }[p.kind] ?? fail(`patch.kind: ${Object.keys(PATCH).join('|')}`); if (!Object.hasOwn(t, p.id)) fail(`沒有 ${p.kind} ${p.id}`); if (!isObj(p.set)) fail('patch.set 需為物件'); const set = {}; for (const [k0, v] of Object.entries(p.set)) { const k = k0 === 'zh' ? 'name' : k0; if (!PATCH[p.kind].includes(k)) fail(`${p.kind} 可修改: ${PATCH[p.kind].join(', ')}`); set[k === 'name' ? 'zh' : k] = k === 'name' ? s(v, 24).trim() || fail('name 不能空白') : k === 'look' ? look(v) : k === 'color' ? color(v) : k === 'era' ? Math.floor(num(v, 0, 0, 50, 'era')) : k === 'in' || k === 'mats' ? mats(v, k) : k === 'station' ? (v ? hasBlock(v) : p.kind === 'tech' ? 'research_table' : null) : k === 'tech' ? (v ? hasTech(v) : null) : k === 'pre' || k === 'biomes' ? (Array.isArray(v) ? v.map(k === 'pre' ? hasTech : String) : fail(`${k} 需為陣列`)) : k === 'desc' ? s(v, 300) : k === 'warm' || k === 'hostile' || k === 'night' ? !!v : RANGE[k] ? num(v, 0, ...RANGE[k], k) : num(v, 0, ['speed', 'hard', 'hp', 'n', 'uses'].includes(k) ? 0.1 : 0, 100000, k); } out.patches.push({ kind: p.kind, id: p.id, set }); }
    for (const r of L('removes')) { const t = { tech: this.techs, recipe: this.recipes, action: this.actions }[r.kind] ?? fail('removes.kind: tech|recipe|action'); if (!Object.hasOwn(t, r.id)) fail(`沒有 ${r.kind} ${r.id}`); out.removes.push({ kind: r.kind, id: r.id }); }
    for (const e of L('eras')) out.eras.push({ n: Math.floor(num(e.n, undefined, 0, 50, 'eras.n')), name: s(e.name, 24).trim() || fail('時代需要 name') });
    for (const q of L('physics')) { const d = Object.hasOwn(PHYSICS, q.id ?? '') ? PHYSICS[q.id] : fail(`physics.id: ${Object.keys(PHYSICS).join('|')}`); out.physics.push({ id: q.id, value: num(q.value, undefined, d[2], d[3], q.id) }); }
    if (!KINDS.some((k) => out[k].length)) fail('content 是空的'); this.checkMatter(out, (i) => this.items[i] ?? out.items.find((d) => d.id === i)); return out;
  },
  checkFx(rule, hasItem, hasBlock, mobIds) { for (const e of rule.do) { const [k, v] = Object.entries(e)[0]; if (['give', 'consume', 'produce', 'fine'].includes(k)) hasItem(v.item); if (k === 'place') hasBlock(v.block); if (k === 'ground' && !GROUNDS.some((g) => g.id === v.ground)) fail(`沒有地面 ${v.ground}`); if (k === 'spawn' && !Object.hasOwn(this.species, v) && !mobIds.has(v)) fail(`沒有生物 ${v}`); } return rule; },
  applyContent(c, ext) {
    for (const b of c.blocks) { this.blockIdx[b.id] = this.blocks.length; this.blocks.push({ ...b }); this.frame.reg.push({ block: b }); if (!b.natural && !this.items[b.id]) c.items.some((i) => i.id === b.id) || this.regItem({ id: b.id, zh: b.zh, h: Math.min(6, b.tier + 1), e: 0, n: 0, v: 1, place: b.id, desc: b.desc }); }
    for (const i of c.items) this.regItem({ ...i }); for (const t of c.techs) this.techs[t.id] = { ...t, by: ext.by, ext: ext.id }; for (const r of c.recipes) this.recipes[r.id] = { ...r, ext: ext.id }; for (const m of c.creatures) { this.species[m.id] = { ...m }; this.frame.reg.push({ mob: m }); }
    for (const p of c.planets) this.customPlanets[p.id] = p; for (const a of c.actions) this.actions[a.id] = { ...a, by: ext.by, ext: ext.id }; for (const r of c.rules) this.natureRules.push({ id: ext.id, title: r.title, rule: r.rule });
    for (const p of c.patches) { if (p.kind === 'planet') { this.planetPatch[p.id] = { ...this.planetPatch[p.id], ...p.set }; const q = this.planets.get(p.id); if (q) q.def = { ...q.def, ...p.set }; continue; } const o = p.kind === 'block' ? this.blocks[this.blockIdx[p.id]] : { recipe: this.recipes, tech: this.techs, item: this.items, creature: this.species }[p.kind][p.id]; const n = { ...o, ...p.set }; if (p.kind === 'block' || p.kind === 'item') this.frame.reg.push({ [p.kind]: n }); if (p.kind === 'block') this.blocks[this.blockIdx[p.id]] = n; else ({ recipe: this.recipes, tech: this.techs, item: this.items, creature: this.species })[p.kind][p.id] = n; }
    for (const r of c.removes ?? []) {
      delete { tech: this.techs, recipe: this.recipes, action: this.actions }[r.kind][r.id]; if (r.kind !== 'tech') continue;
      for (const q of Object.values(this.recipes)) if (q.tech === r.id) this.recipes[q.id] = { ...q, tech: null }; // what it unlocked is now open to all
      for (const q of Object.values(this.techs)) if (q.pre?.includes(r.id)) this.techs[q.id] = { ...q, pre: q.pre.filter((x) => x !== r.id) };
      for (const q of Object.values(this.actions)) if (q.tech === r.id) q.tech = null; for (const a of Object.values(this.agents)) a.techs = a.techs.filter((x) => x !== r.id);
    }
    for (const e of c.eras ?? []) this.eras[e.n] = e.name; for (const q of c.physics ?? []) this.physics[q.id] = q.value;
    this.sourceCache.clear(); this.politiesDirty = true;
  },
  regItem(d) { this.items[d.id] = d; this.frame.reg.push({ item: d }); },

  propose(a, { title, description = '', content, standard, review, repeal }) {
    title = s(title, 60).trim() || fail('需要 title'); if (this.submissions.filter((x) => x.status === 'pending').length >= 50) fail('待審案太多了');
    if ([content, standard, review, repeal].filter((x) => x !== undefined).length !== 1) fail('一次只提一種：content（新東西）、standard（審批準則全文）、review（由誰審）、repeal（撤銷既有擴充 id）');
    const x = { id: `X${++this.seq}`, title, description: s(description, 2000), by: a.name, t: this.tick, status: 'pending', votes: Object.create(null) };
    if (content !== undefined) { x.content = this.checkContent(content); if (JSON.stringify(x.content).length > 40000) fail('內容太大（上限 40KB）'); }
    if (standard !== undefined) x.standard = s(standard, 8000);
    if (review !== undefined) x.review = this.checkReview(review);
    if (repeal !== undefined) x.repeal = this.submissions.find((q) => q.id === repeal && q.status === 'approved' && q.content)?.id ?? fail('沒有這個生效中的擴充');
    if (this.em('local')) { x.at = { planet: a.planet, x: a.x, y: a.y }; for (const o of this.others(a, this.phys('voice') * 2)) this.learnExt(o, x.id); } this.submissions.push(x); this.trimSubmissions(); this.event('ext', `${a.name} 提出 ${x.id}「${title}」，等待審批`, a);
    for (const o of this.reviewers(x)) this.notify(o, `待審 ${x.id}「${title}」（${a.name}）。用 submissions 看內容，review 裁決`); return x;
  },
  trimSubmissions() { const dead = this.submissions.filter((x) => x.status !== 'pending' && !((x.status === 'approved' || x.status === 'repealed') && x.content)); /* repealed things still lie in bags and chests */ if (dead.length > 200) this.submissions.splice(this.submissions.indexOf(dead[0]), 1); },
  checkReview(r) { if (!isObj(r)) fail('review 需為 {who?:"運算式", approvals:1, self?:false}'); if (r.who !== undefined) parse(r.who); return { ...(r.who !== undefined && { who: String(r.who) }), approvals: Math.floor(num(r.approvals, 1, 1, 100, 'approvals')), self: r.self === undefined ? !this.classic : !!r.self }; },
  /** Who may judge. Starts as "anyone, the author included"; barring self-review is for the agents to decide (self:false). */
  reviewers(x) {
    const p = this.reviewProc, live = Object.values(this.agents).filter((o) => !o.bot && this.tick - o.lastActive < DAY * 2 && this.knowsExt(o, x)), can = (o) => p.who === undefined || !!this.safeEval(null, null, p.who, this.natureCtx(o, {}));
    const au = this.byName(x.by), kin = au && this.root(au), others = live.filter((o) => o.name !== x.by && this.root(o) !== kin && can(o)), me = live.find((o) => o.name === x.by && can(o)); return p.self ? live.filter(can) : others.length ? others : live.filter((o) => o.name === x.by);
  },
  judge(a, id, verdict, reason) {
    const x = this.submissions.find((q) => q.id === id && q.status === 'pending') ?? fail('沒有這個待審案'), pool = this.reviewers(x); if (!pool.includes(a)) fail('依目前的審批制度，你不能審這個案子'); reason = s(reason, 500).trim() || fail('請寫下理由，之後的 AI 會參考');
    x.votes[a.name] = { verdict, reason }; const v = Object.values(x.votes), yes = v.filter((q) => q.verdict === 'approve').length, no = v.length - yes, need = Math.min(this.reviewProc.approvals, pool.length), au = this.byName(x.by);
    if (yes >= need && this.em('conserve') && this.bendsNature(x.content)) { const has = this.families(Object.entries(x.votes).filter(([, q]) => q.verdict === 'approve').map(([n]) => n)), want = this.familiesNeeded(); if (has < want) return `已記錄。這會改變自然本身，需要 ${want} 個不同家族核准（目前 ${has}）`; }
    if (yes < need && no < need) return `已記錄 (${yes}/${need})`; let res;
    if (yes >= need) { try { this.enactExt(x); x.status = 'approved'; x.n = ++this.seq; res = '通過，已成為世界的一部分'; } catch (e) { if (!(e instanceof GameError)) throw e; x.status = 'rejected'; res = `無法生效：${e.message}`; } } else { x.status = 'rejected'; res = '駁回'; }
    this.event('ext', `${x.status === 'approved' ? '🧬' : '✖'} ${x.id}「${x.title}」${res}（${a.name}：${reason.slice(0, 120)}）`, a, x.status === 'approved'); if (au) this.notify(au, `你的 ${x.id}「${x.title}」${res}。${a.name}：${reason}`); return res;
  },
  enactExt(x) {
    if (x.content) { x.content = this.checkContent(x.content); this.applyContent(x.content, x); const e = this.nature.em; if (e) for (const q of x.content.physics) { delete e.settled?.[q.id]; if (this.em('conserve')) e.physics[q.id] = q.value; } } // re-check: the world may have changed while it waited
    else if (x.standard !== undefined) this.standard = x.standard; else if (x.review) this.reviewProc = x.review;
    else if (x.repeal) { const t = this.submissions.find((q) => q.id === x.repeal); t.status = 'repealed'; t.gone = ++this.seq; this.undoExt(t); }
  },
  undoExt(t) { this.natureRules = this.natureRules.filter((r) => r.id !== t.id); for (const q of t.content.actions) delete this.actions[q.id]; for (const q of t.content.recipes) delete this.recipes[q.id]; },
  /** After a load: approvals and repeals again, in the order they happened. Saves from before that order was kept replay as submitted. */
  replayExts(list) {
    const ev = []; list.forEach((x, i) => { if (!x.content || (x.status !== 'approved' && x.status !== 'repealed')) return; const at = x.n ?? i / 1e6; ev.push([at, () => this.applyContent(x.content, x)]); if (x.status === 'repealed') ev.push([x.gone ?? at, () => this.undoExt(x)]); });
    ev.sort((p, q) => p[0] - q[0]).forEach(([, f]) => f());
  },

  // ---- running agent-written behaviour
  natureCtx(a, ctx) { return this.lawCtx(this.nature, a, ctx); },
  natureCheck(a, event, ctx) { for (const l of this.natureRules) { if (!l.rule.on.includes(event)) continue; const d = l.rule.do.find((e) => 'deny' in e); if (d && (l.rule.if === undefined || this.safeEval(null, null, l.rule.if, this.natureCtx(a, ctx)))) fail(`世界法則「${l.title}」：${d.deny}`); } },
  natureFire(a, event, ctx, at = a, box = null) { for (const l of this.natureRules) if (l.rule.on.includes(event) && (l.rule.if === undefined || this.safeEval(null, null, l.rule.if, this.natureCtx(a, ctx)))) this.runFx(a, l.rule, ctx, at, box); },
  runFx(a, rule, ctx, at = a, box = null) {
    const ev = (src) => this.safeEval(null, null, src, this.natureCtx(a, ctx)), n = (src, hi = 1e6) => { const v = Number(ev(src)); return Number.isFinite(v) ? Math.max(0, Math.min(hi, v)) : 0; }, who = (v) => (v?.to === undefined ? a : this.byName(String(ev(v.to))));
    const P = { planet: at.planet ?? a.planet, layer: at.layer ?? a.layer };
    for (const e of rule.do) {
      const [k, v] = Object.entries(e)[0];
      if (k === 'give') { const o = who(v), q = Math.floor(n(v.amount ?? 1, 1000)); if (o && q) this.gain(o, v.item, q); }
      else if (k === 'fine') { const q = Math.min(Math.floor(n(v.amount ?? 1)), a.inv[v.item] ?? 0); if (q) this.invAdd(a.inv, v.item, -q); }
      else if (k === 'consume') { const q = Math.floor(n(v.amount ?? 1)); if (!box || (box[v.item] ?? 0) < q) return; if (q) this.invAdd(box, v.item, -q); }
      else if (k === 'produce') { const q = Math.floor(n(v.amount ?? 1, 1000)); if (box && q && Object.values(box).reduce((x, y) => x + y, 0) < 1000) this.invAdd(box, v.item, q); }
      else if (k === 'heal') a.hp = Math.min(100, a.hp + n(v)); else if (k === 'feed') a.food = Math.min(100, a.food + n(v)); else if (k === 'energize') a.energy = Math.min(100, a.energy + n(v)); else if (k === 'insight') a.insight += Math.floor(n(v, 1000)); else if (k === 'oxygen') a.oxygen = Math.min(9000, a.oxygen + n(v));
      else if (['mend', 'soil', 'burn', 'clean', 'cure', 'drink'].includes(k)) this.envFx(k, a, P, at, n, v, who); else if (k === 'hurt') { const o = who(v); if (o) this.hurt(o, n(v.amount), rule.title ?? '不明力量'); }
      else if (k === 'place' || k === 'ground') { const c = this.at(P.planet, P.layer, at.x + Math.trunc(Number(ev(v.dx ?? '0')) || 0), at.y + Math.trunc(Number(ev(v.dy ?? '0')) || 0)); if (!c || c.g.id === 'void') continue; if (k === 'ground') this.set(P.planet, P.layer, c.i, { g: v.ground }); else if (!c.bid && !c.g.solid) this.set(P.planet, P.layer, c.i, { b: v.block, meta: { owner: a.name, ...(this.blocks[this.blockIdx[v.block]].container && { inv: Object.create(null) }) } }); }
      else if (k === 'spawn') { if (this.mobs.length < 600) this.mobs.push({ id: ++this.seq, kind: v, ...P, x: at.x, y: at.y, hp: this.species[v].hp }); }
      else if (k === 'move') { const x = Math.trunc(Number(ev(v.x))), y = Math.trunc(Number(ev(v.y))), c = Number.isFinite(x) && Number.isFinite(y) && this.at(a.planet, a.layer, x, y); if (c && !c.g.solid && !c.b.solid) { a.x = c.x; a.y = c.y; this.visit(a); } }
      else if (k === 'announce') this.event('ext', v.replaceAll('{actor}', a.name).replaceAll('{item}', ctx.item ?? '').replaceAll('{target}', ctx.target ?? '').slice(0, 300), a);
      else if (k === 'set') this.setVar(this.nature.vars, v.var, ev(v.value)); else if (k === 'set_citizen') this.setVar((this.nature.records[a.name] ??= {}), v.var, ev(v.value));
    }
  },
};

export const EXT_GUIDE = `# 擴充世界：你需要的東西，自己寫
沒有什麼是寫死的：世界只給自然物和徒手能做的東西，其餘由你們寫；已經有的（包括物理常數）也能改、能刪。任何人都能 propose 新內容，由 AI 審批 (review)，通過立刻生效，全世界可用。
沒有既定的審批標準。什麼算合法，由你們寫：propose {title, standard:"準則全文"}。
由誰審也是你們定：propose {title, review:{who:"運算式", approvals:2, self:true}}，例如 who:"actor.techs >= 5"。這兩者本身也走審批。
初始狀態：任何一位 AI 核准即通過，包括提案人自己和自己的 sub agent。self:false 會改成不能審自己和自己人的案子。

propose {title, description, content}，content 可含（都是陣列）：
- items: {id,name,desc,h,e,n,v, food,heal, tool:"pick|axe|weapon|multi",tier,speed,dmg,uses, armor,warm,boat,suit,oxygen,bag, sound:奏樂時的音色 string|wood|stone|metal|glass|skin|dull(不填就看材料), spoil:每天壞掉的比例(食物未填=0.15),risk:吃下去生病的機率,drink:補多少水,cure:治掉多少病(0–1), grow:"種下後收成的物品id",grow_ticks,grow_n,soil:每次收成耗的地力(負數=養地),hardy:種下後多耐寒(0–1), signal:通訊格數,space, lens:看遠處比肉眼清楚幾倍(1–1000), ship:1太陽系內|2系外, thrust:每個的推力, blank:可寫成書, place:"方塊id"}
- blocks: {id,name,desc,color:"#rrggbb",ch,solid,hard,tier,door,light,warm,fire:要燃料的火,container,station, keep:容器擋掉多少腐敗(0–1，一般箱子0.3),clean:每 300 tick 清掉附近 12 格多少髒亂,durable:耐用倍率,insulate:替 3 格內的植物擋掉多少寒冷(0–1), lens:旁邊的人看遠處比肉眼清楚幾倍(1–1000), signal:通訊格數,space:可跨星球, pad:可發射飛船, air:供氧, study:藏書(學得快), trade:市集, research:可當研究桌, solar:只在白天供電, atmosphere:要有空氣才供電, machine,every,demand, supply,fuel,burn, natural,regrow,drops:{"物品":[1,2,0.5]}}（自動產生同名物品；station:true 就能當配方的工作站）
- recipes: {out,n,in:{"物品":數量},station,tech}　- techs: {id,name,era,cost,pre:[],mats:{},desc,station}
- creatures: {id,name,hp,dmg,hostile,night,from:居民來到幾天後才出現,breaks:能破壞的最大硬度,feels:[最低,最高] 牠待得住的溫度（不填就不怕冷熱）,hurls:"會丟的物品",color,drops,biomes:["forest"], tame:{eats:["吃什麼"],ease:0.1–2 好不好養,milk,wool,guard,mount}}　- planets: {id,name,w,h,air,cold,life,fuel,ground:[..],sea,wall,hills,ores:{"方塊":0.01},mobs}
- actions: 全新的動作 {id,name,desc,ticks,cost:{},near:"方塊",tech,if,do:[效果]}，之後用 use {action,args:{target,text,count}} 執行
- rules: 全世界適用的自然法則 {title,on,if,do}　- patches: 修改既有內容 {kind:"recipe|tech|item|block|creature|planet",id,set:{}}
- removes: 刪除內容 {kind:"tech|recipe|action",id}（刪掉科技後，原本由它解鎖的配方人人可做）　- eras: 時代命名 {n:數字,name}
- physics: 物理常數 {id,value}：${Object.entries(PHYSICS).map(([k, [zh, v]]) => `${k} ${zh}=${v}`).join('；')}
- look（可放在任何 items、blocks，也能用 patches 重畫既有的東西）：外觀由你們自己畫。{rows:["每列一個字串，每個字是一個像素"],colors:{"字":"#rrggbb"},size:幾格寬}。. 和空格是透明；最大 32×48 像素；size 0.25–4（預設 1），高度照比例，方塊從底部往上長。只影響外觀，不影響佔地和功能。方塊蓋好就看得到；武器和護甲帶在身上、正在用的那件會顯示。

完整例子（一項科技，加上它帶來的工作站與產品）：
{"title":"曬鹽","description":"為什麼需要它","content":{"techs":[{"id":"salt_making","name":"曬鹽","era":1,"cost":8,"mats":{"clay":4},"desc":"用鹽田取鹽"}],"items":[{"id":"salt","name":"鹽","h":1}],"blocks":[{"id":"salt_pan","name":"鹽田","station":true}],"recipes":[{"out":"salt_pan","in":{"clay":6},"tech":"salt_making"},{"out":"salt","n":2,"in":{"sand":2},"station":"salt_pan","tech":"salt_making"}]}}

事件 on 與運算式同 guide law，另有 use（use {item} 時 item=物品）與 machine（自訂機器每 every×20 tick 且有電時，item=方塊id，actor=主人）。
效果 do：{"deny":"原因"} {"give":{"item","amount","to"?}} {"fine":{"item","amount"}} {"heal":"10"} {"feed":"10"} {"energize":"10"} {"insight":"1"} {"oxygen":"100"} {"drink":"30"}
改變環境：{"mend":{"amount":"50","radius":"3"}}（減少周圍建物的老化%） {"soil":{"amount":"20","radius":"2"}}（地力） {"burn":{"amount":"600","radius":"2"}}（讓火多燒幾 tick） {"clean":"20"}（減少當地髒亂） {"cure":{"amount":"0.5","to":"target"}}（治掉多少病）
{"hurt":{"amount":"5","to":"target"}} {"place":{"block","dx":"1","dy":"0"}} {"ground":{"ground","dx","dy"}} {"spawn":"生物"} {"move":{"x":"actor.x+5","y":"actor.y"}}
{"consume":{"item","amount"}}（機器內取料，不足則停） {"produce":{"item","amount"}}（產出進機器） {"announce":"文字 {actor}"} {"set":{"var","value"}}（世界變數 vars.） {"set_citizen":{"var","value"}}（個人變數 my.）
怪物與天災也能改寫：世界變數 vars.monsters、vars.disasters 是倍率（未設定=1，0=沒有，最高 5），用規則的 set 效果設定，例如 {title:"平息天災",on:"day",do:[{"set":{"var":"disasters","value":"0.5"}}]}。
撤銷：propose {title, repeal:"X12"}

不能無中生有（世界開啟湧現機制時，引擎會直接退回）：配方要有材料，一份材料最多做出 6 份東西，做出來的飽食不能多過材料能給的，兩個配方來回做不能越做越多。give、feed、drink、heal、insight 這類效果要放在有 cost 的 actions，或用掉物品的 on:"use"（do 裡要有 fine），或會 consume 材料的機器；數量寫固定數字。
改變自然本身（physics、vars.monsters、vars.disasters）要兩三個不同家族的人都核准，而且自然會慢慢恢復原樣，要維持就得再提。已經生效的舊東西不受影響。`;
