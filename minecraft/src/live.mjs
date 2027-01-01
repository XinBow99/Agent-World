// What is said and what happens, in both worlds, kept for the page /live where people look in on them.
const MOST = 3000, PAGE = 300, CHUNKS = 20000
const ROUGH = 8 // blocks: the page shows about where somebody is, not the very block
const REST = ['wait', 'heard', 'say', 'look', 'info', 'scan', 'find', 'sky', 'blocks', 'survey', 'board', 'photo', 'readAt'] // who does no more than this leaves the work to others
const MOBS = { zombie: '殭屍', husk: '屍殼', drowned: '沉屍', zombie_villager: '殭屍村民', skeleton: '骷髏', stray: '流浪者', bogged: '沼骸', wither_skeleton: '凋零骷髏', creeper: '苦力怕', spider: '蜘蛛', cave_spider: '洞穴蜘蛛', enderman: '終界使者', witch: '女巫', slime: '史萊姆', phantom: '夜魅', pillager: '掠奪者', vindicator: '衛道士', evoker: '喚魔者', ravager: '劫毀獸', vex: '惱鬼', silverfish: '蠹魚', blaze: '烈焰使者', ghast: '地獄幽靈', magma_cube: '岩漿立方怪', piglin: '豬布林', zombified_piglin: '殭屍化豬布林', hoglin: '豬布獸', guardian: '深海守衛', warden: '伏守者', iron_golem: '鐵巨人', wolf: '狼', bee: '蜜蜂', goat: '山羊', llama: '駱馬', polar_bear: '北極熊', tnt: 'TNT', arrow: '箭' }
/** how somebody died, by what the game calls it: %1 is who, %2 by whom, %3 with what */
const DEATHS = { mob: '被 %2 打死了', player: '被 %2 打死了', arrow: '被 %2 射死了', trident: '被 %2 用三叉戟刺死了', fireball: '被 %2 的火球燒死了', thrown: '被 %2 砸死了', indirectMagic: '被 %2 用魔法害死了', sonic_boom: '被 %2 的音波震死了', sting: '被 %2 螫死了', thorns: '打 %2 時反被刺死了',
  'explosion.player': '被 %2 炸死了', explosion: '被炸死了', fall: '摔死了', outOfWorld: '掉出了世界', drown: '淹死了', starve: '餓死了', freeze: '凍死了', lava: '掉進岩漿了', inFire: '被火燒死了', onFire: '被燒死了', campfire: '踩到營火燒死了', hotFloor: '踩到岩漿塊燙死了', inWall: '在牆裡悶死了', cramming: '被擠死了', cactus: '被仙人掌刺死了', sweetBerryBush: '被甜莓叢刺死了', lightningBolt: '被雷劈死了', magic: '被魔法害死了', wither: '凋零而死', anvil: '被鐵砧砸死了', fallingBlock: '被掉下來的方塊砸死了', stalagmite: '摔在石筍上死了', fallingStalactite: '被鐘乳石刺死了', flyIntoWall: '撞牆死了', dryout: '脫水死了', generic: '死了' }
const FALLS = [[/^death\.fell\.(assist|finish)/, '被 %2 逼得摔死了'], [/^death\.fell\.accident\.(ladder|vines|weeping_vines|twisting_vines|scaffolding|other_climbable)/, '爬到一半摔死了'], [/^death\.fell/, '從高處摔死了']]
const mob = s => { const id = /^(?:entity|block)\.minecraft\.(\w+)$/.exec(s)?.[1]; return id ? MOBS[id] ?? id.replaceAll('_', ' ') : s }
/** a death in Chinese, without the name; null if nobody has put it into words here */
export function died({ key = '', args = [] }) {
  const k = key.replace(/^death\.attack\./, ''), by = args[1] !== undefined, said = FALLS.find(([re]) => re.test(key))?.[1] ?? (k === key ? null : DEATHS[k] ?? DEATHS[k.replace(/\.(player|item|item_used)$/, '')])
  if (!said || !said.includes('%2')) return said ?? null
  const who = by && mob(args[1]); return by ? said.replace(/ ?%2 ?/, () => /^[\x00-\x7f]/.test(who) ? ` ${who} ` : who) : null
}
export class Live {
  /** state: what save was given before; who: every name in the order they were first seen, which gives each a colour of their own for good */
  constructor({ state, save = () => {}, now = Date.now } = {}) { this.s = { n: 0, lines: [], who: [], seen: {}, ...state }; this.save = save; this.now = now; this.here = []; this.at = new Map(); this.due = false }
  add({ kind, who, world, text, at = this.now(), title, again, key, args }) {
    if (kind === 'death') text = died({ key, args }) ?? (text?.startsWith(who + ' ') ? text.slice(who.length + 1) : text)
    if (who) this.#met(who)
    this.s.lines.push({ n: ++this.s.n, at, kind, who, world, text, title, again }); if (this.s.lines.length > MOST) this.s.lines.splice(0, this.s.lines.length - MOST); this.due = true
  }
  #met(name) { if (!this.s.who.includes(name)) { this.s.who.push(name); this.due = true } }
  /** from the plugin: what is new, and who is here now */
  take({ news = [], here }) {
    for (const l of news) this.add(l); if (!here) return; const now = this.now(), gone = new Map(this.at); this.here = here; this.at = new Map()
    for (const p of here) { // since: when they last went somewhere or did something
      this.#met(p.name); this.s.seen[p.name] = now; const was = gone.get(p.name), same = was && was.world === p.world && (p.x === undefined || Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) < 2.5); this.at.set(p.name, same ? was : { world: p.world, x: p.x, y: p.y, z: p.z, since: now })
    }
  }
  /** an agent does something */
  did(name, op) { const a = this.at.get(name); if (a && !REST.includes(op)) a.since = this.now() }
  keep() { if (this.due) { this.due = false; this.save(this.s) } }
  #about({ name, world, agent, x, z, under }, where, doing) { return { name, world, agent, doing: agent ? doing(name) : undefined, still: Math.floor((this.now() - (this.at.get(name)?.since ?? this.now())) / 1000), ...(where && x !== undefined && { x: Math.round(x / ROUGH) * ROUGH, z: Math.round(z / ROUGH) * ROUGH, under }) } }
  /** who was here lately and is not now: [name, when] */
  #away() { const in_ = new Set(this.here.map(p => p.name)); return Object.entries(this.s.seen).filter(([n]) => !in_.has(n)).sort((a, b) => b[1] - a[1]).slice(0, 30) }
  /** lines after that one; without it the latest; before one, those that led to it. doing(name): what an agent is at */
  page({ after, before } = {}, doing = () => undefined, where = true) {
    const l = this.s.lines, lost = after > this.s.n // the page knows more than we do: our book was begun anew
    const lines = after >= 0 && !lost ? l.filter(x => x.n > after).slice(-MOST) : l.filter(x => !(before > 0) || x.n < before).slice(-PAGE)
    return { last: this.s.n, first: l[0]?.n ?? 0, lines, who: this.s.who, here: this.here.map(p => this.#about(p, where, doing)), away: where ? this.#away() : undefined, ...(lost && { anew: true }) }
  }
}
/** the land as far as anybody has been, as the plugin sees it from above: 64 bytes for a chunk, each the number of an ink */
export class Land {
  /** of: the names of the worlds; a map of others is thrown away */
  constructor({ state, of = '', save = () => {} } = {}) { this.s = state?.of === of ? state : { of, n: 0, inks: [], worlds: {} }; this.save = save; this.due = false }
  take({ inks, worlds = {} }) {
    if (inks) this.s.inks = inks; const n = this.s.n + 1
    for (const [w, l] of Object.entries(worlds)) { const all = this.s.worlds[w] ??= {}; for (const [k, d] of Object.entries(l)) if (all[k]?.[1] !== d) { delete all[k]; all[k] = [n, d]; this.s.n = n; this.due = true } for (const k of Object.keys(all).slice(0, -CHUNKS)) delete all[k] }
  }
  keep() { if (this.due) { this.due = false; this.save(this.s) } }
  /** what has changed since that number */
  page(world, after = 0) { const old = after > this.s.n, all = Object.hasOwn(this.s.worlds, world) ? this.s.worlds[world] : {}; return { n: this.s.n, inks: this.s.inks, chunks: Object.fromEntries(Object.entries(all).filter(([, [n]]) => old || n > after).map(([k, [, d]]) => [k, d])), ...(old && { anew: true }) } }
}
