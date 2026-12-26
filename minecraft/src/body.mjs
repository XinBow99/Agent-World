// One agent's body: a real player on the server.
import mineflayer from 'mineflayer'
import pf from 'mineflayer-pathfinder'
import { hands } from './hands.mjs'
const { pathfinder, Movements, goals } = pf

export class Body {
  constructor(name) { this.name = name; this.heard = []; this.told = 0; this.ears = new Set(); this.bot = null; this.coming = null }
  /** what was said or happened, numbered, so that nothing is missed and nothing is told twice */
  hear(s) {
    const m = /^<(\w+)> ([^]*)$/.exec(s)
    if (m?.[1] === this.name) return
    this.heard.push({ n: ++this.told, ...(m ? { from: m[1], said: m[2] } : { event: s }) })
    if (this.heard.length > 100) this.heard.shift()
    if (m) for (const f of this.ears) f()
  }
  since(n) { return this.heard.filter(h => h.n > n).map(({ n, ...h }) => h) }
  /** until someone speaks, or the time is up */
  listen(sec) { return new Promise(ok => { const f = () => { clearTimeout(t); this.ears.delete(f); ok() }; const t = setTimeout(f, sec * 1000); this.ears.add(f) }) }
  /** come into the world, unless already there */
  come() {
    if (this.bot?.ready) return Promise.resolve()
    return this.coming ??= this.#enter().finally(() => { this.coming = null })
  }
  async #enter() {
    await hands(this.name, 'expect')
    const bot = mineflayer.createBot({ host: '127.0.0.1', port: +(process.env.MC_PORT || 25565), username: this.name, auth: 'offline', version: '1.21.11', hideErrors: true, checkTimeoutInterval: 60000 })
    this.bot = bot
    bot.loadPlugin(pathfinder)
    let hp = 20
    bot.on('messagestr', m => this.hear(m.slice(0, 300)))
    bot.on('health', () => { if (bot.health < hp - 0.5) this.hear(`(you were hurt: health ${bot.health.toFixed(1)})`); hp = bot.health })
    bot.on('death', () => this.hear('(you died; what you carried lies where you fell)'))
    // a body left to itself in deep water keeps its head up
    let afloat = false
    bot.on('physicsTick', () => {
      const under = !bot.pathfinder?.goal && bot.blockAt(bot.entity.position.offset(0, 1.4, 0))?.name === 'water'
      if (under !== afloat) { afloat = under; bot.setControlState('jump', under) }
    })
    bot.on('error', () => {})
    bot.on('end', () => { bot.ready = false; if (this.bot === bot) this.bot = null })
    await new Promise((ok, no) => {
      const t = setTimeout(() => { no(new Error('could not enter the world')); bot.end() }, 30000)
      bot.once('spawn', () => { clearTimeout(t); ok() })
      bot.once('kicked', r => { clearTimeout(t); no(new Error('turned away: ' + JSON.stringify(r).slice(0, 200))) })
      bot.once('end', r => { clearTimeout(t); no(new Error('could not enter the world: ' + r)) })
    })
    // The server holds a player to be 0.6000000238 wide. At exactly 0.6 every touch of a wall counts as clipping into it.
    bot.physics.playerHalfWidth = 0.30001
    const m = new Movements(bot)
    Object.assign(m, { canDig: false, allow1by1towers: false, allowParkour: false, scafoldingBlocks: [], maxDropDown: 3 })
    // an open door is a way through; the path finder takes every door for a wall
    const plain = m.getBlock.bind(m)
    m.getBlock = (...a) => {
      const b = plain(...a)
      if (/_(door|gate)$/.test(b.name ?? '') && [true, 'true'].includes(b.getProperties?.().open)) { b.safe = true; b.physical = false; b.height = b.position?.y ?? b.height }
      return b
    }
    bot.pathfinder.setMovements(m)
    bot.pathfinder.thinkTimeout = 6000
    await bot.waitForChunksToLoad()
    bot.ready = true
  }
  leave() { this.bot?.end(); this.bot = null }
  at() { const p = this.bot.entity.position; return { x: Math.floor(p.x), y: Math.floor(p.y + 0.01), z: Math.floor(p.z) } }
  async walk({ x, y, z, near = 1 }) {
    const n = [x, z, near].every(Number.isFinite) && (y === undefined || y === null || Number.isFinite(y))
    if (!n) throw new Error('walk(x, y, z) needs numbers')
    const goal = y == null ? new goals.GoalNearXZ(x, z, Math.max(near, 1)) : new goals.GoalNear(x, y, z, near)
    const bot = this.bot, began = Date.now()
    for (let tries = 0; ; tries++) {
      try {
        await this.#go(bot, goal, began)
        if (goal.isEnd(bot.entity.position.floored())) break
        throw new Error(tries < 2 ? 'stuck: stopped short' : 'no way through')
      } catch (e) {
        if (!this.bot) throw new Error('not in the world')
        if (/^stuck/.test(e.message) && tries < 6) { await this.#shove(bot, x, z, tries); if (this.bot) continue; throw new Error('not in the world') }
        const a = this.at()
        throw new Error(`could not get there (${String(e.message).slice(0, 80)}); you are at ${a.x},${a.y},${a.z}`)
      }
    }
    return this.at()
  }
  async #go(bot, goal, began) {
    let t, was = bot.entity.position.clone(), still = 0
    try {
      const stuck = new Promise((_, no) => { t = setInterval(() => {
        const p = bot.entity?.position
        if (!p || bot !== this.bot) return no(new Error('not in the world'))
        if (Date.now() - began > 90000) return no(new Error('it took too long'))
        if (p.distanceTo(was) > 0.7) { was = p.clone(); still = 0 } else if (bot.pathfinder.isMoving() && ++still >= 6) // thinking is not being stuck
          no(new Error('stuck: something holds or blocks you'))
      }, 500) })
      await Promise.race([bot.pathfinder.goto(goal), stuck])
    } finally { clearInterval(t); bot.pathfinder?.setGoal(null) }
  }
  /** stuck: push on, jumping, a little to one side each time */
  async #shove(bot, x, z, tries) {
    bot.clearControlStates()
    const p = bot.entity.position, side = [0, 0.6, -0.6, 1.2][tries % 4]
    await bot.look(Math.atan2(-(x + 0.5 - p.x), -(z + 0.5 - p.z)) + side, 0, true)
    bot.setControlState('forward', true); bot.setControlState('jump', true)
    await new Promise(r => setTimeout(r, 1200))
    bot.clearControlStates()
  }
  say(s) { this.bot.chat(String(s).replace(/[\r\n]+/g, ' ').replace(/^\/+/, '').slice(0, 240)) }
}
